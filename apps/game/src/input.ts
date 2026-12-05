import {
  FORMATIONS,
  DIRECT_LOOK,
  MORTAR,
  SoldierCondition,
  PRESENTATION,
  SOLDIER_STRIDE,
  STRUCTURE_KINDS,
  SoldierField,
  type RiskPolicy,
  type SquadKind,
  type Stance,
  type StructureKind,
  type Frame,
} from "@vazante/shared";
import { BuildTool } from "./build.ts";
import type { GameRenderer } from "@vazante/view3d";
import type { GameClient } from "./client.ts";
import {
  idleGesture,
  stepGesture,
  type Gesture,
  type TouchPoint,
} from "./touch-gestures.ts";

export interface BoxRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A right-drag shorter than this (pixels) is a plain click. */
const FACE_DRAG_PX = 14;
const PAN_SPEED_PX = 600; // CSS pixels per second
const DIRECT_SEND_MS = 50;

/** True when a living soldier in the frame stands inside the mortar's danger-close radius of a point. */
export function dangerCloseAt(f: Frame | null, x: number, y: number): boolean {
  if (!f) return false;
  const r2 = MORTAR.dangerCloseM * MORTAR.dangerCloseM;
  const s = f.soldiers;
  for (let o = 0; o < s.length; o += SOLDIER_STRIDE) {
    const c = s[o + SoldierField.Condition];
    if (c !== SoldierCondition.Ok && c !== SoldierCondition.Bitten) continue;
    const dx = s[o + SoldierField.X] - x;
    const dy = s[o + SoldierField.Y] - y;
    if (dx * dx + dy * dy <= r2) return true;
  }
  return false;
}

/**
 * Translates keyboard and mouse into camera moves (local) and commands (to the worker).
 * Camera changes never reach the simulation.
 */
export class InputController {
  private keys = new Set<string>();
  private dragStart: { x: number; y: number } | null = null;
  private panning: { x: number; y: number } | null = null;
  private mouse = { x: 0, y: 0 };
  private directYaw = 0;
  private directPitch = 0;
  private directId: number | null = null;
  /** The simulation has acknowledged the current direct control (frames lag one or two ticks behind). */
  private directConfirmed = false;
  private fire = false;
  private reload = false;
  private lastDirectSend = 0;
  private lastDirectKey = "";
  box: BoxRect | null = null;
  /** Right-drag from the move target: the arrow of the direction the squads will face. */
  faceArrow: BoxRect | null = null;
  private rightStart: { x: number; y: number } | null = null;
  /** Route mode (the panel's Route button): right clicks add points, as with Shift held. */
  routeMode = false;
  /** The briefing teaches the controls; H brings the full list back. */
  helpVisible = false;
  buildMenuOpen = false;
  /** Picking the point for a mortar salvo (O): the next left click or tap calls it. */
  supportAiming = false;
  /** Local interaction receipt; the tutorial also checks the worker's resulting stance. */
  stanceChoice: { revision: number; squads: number[]; stance: Stance } | null = null;
  readonly build: BuildTool;
  /** Immediate audio feedback for player actions (wired to the audio director in main). */
  feedback: (kind: "select" | "order" | "stance" | "deny" | "toggle") => void =
    () => {};
  /** Mute toggle hook (N key). */
  onToggleMute: () => void = () => {};
  /** Esc with nothing to cancel (opens or closes the pause menu). */
  onEscape: () => void = () => {};
  onQuickSave: () => void = () => {};
  onQuickLoad: () => void = () => {};
  /** False while a menu covers the game: only Esc gets through. */
  enabled = true;
  /** On-screen stick. Stays at zero for mouse and keyboard, so those paths are unchanged. */
  private touchForward = 0;
  private touchStrafe = 0;
  private touchFire = false;
  private gesture: Gesture = idleGesture();
  /** Pan when the mouse touches the screen edge. */
  edgePan = false;
  mouseSensitivity: number = DIRECT_LOOK.defaultSensitivity;
  invertMouseY: boolean = DIRECT_LOOK.defaultInvertY;
  private mouseInside = false;
  private listeners = new Set<() => void>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly client: GameClient,
    private readonly view: GameRenderer,
  ) {
    this.build = new BuildTool(view.map);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("mouseup", this.onMouseUp);
    canvas.addEventListener("touchstart", this.onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", this.onTouchMove, { passive: false });
    canvas.addEventListener("touchend", this.onTouchEnd, { passive: false });
    canvas.addEventListener("touchcancel", this.onTouchEnd, { passive: false });
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("dblclick", this.onDblClick);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => {
      this.stopDirectInput();
      this.gesture = idleGesture();
      this.touchForward = 0;
      this.touchStrafe = 0;
      this.touchFire = false;
    });
    document.addEventListener("pointerlockchange", () => {
      if (document.pointerLockElement !== this.canvas) this.stopDirectInput();
      this.changed();
    });
    document.addEventListener("pointerlockerror", () => { this.stopDirectInput(); this.changed(); });
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.stopDirectInput(); });
    document.addEventListener("mouseleave", () => (this.mouseInside = false));
    document.addEventListener("mouseenter", () => (this.mouseInside = true));
    client.onFrame((f) => {
      // Leave only when the simulation drops control it had granted (soldier died, turned), not
      // in the ticks before it has seen the request.
      if (this.directId === null) return;
      if (f.directSoldier === this.directId) this.directConfirmed = true;
      else if (this.directConfirmed) this.leaveDirectLocal();
    });
  }

  get inDirect(): boolean {
    return this.directId !== null;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    for (const fn of this.listeners) fn();
  }

  private size(): { w: number; h: number } {
    const r = this.canvas.getBoundingClientRect();
    return { w: r.width, h: r.height };
  }

  /** Called every animation frame. */
  update(dtS: number, nowMs: number): void {
    const rig = this.view.rig;
    if (this.directId !== null) {
      this.updateDirect(nowMs);
      rig.direct = this.directCameraTarget();
      return;
    }
    rig.direct = null;
    if (!this.enabled) return;
    if (this.build.active) this.refreshGhost();
    let dx = 0;
    let dy = 0;
    if (this.edgePan && this.mouseInside && !this.panning && !this.dragStart) {
      const { w, h } = this.size();
      const m = 6;
      if (this.mouse.x <= m) dx -= 1;
      if (this.mouse.x >= w - m) dx += 1;
      if (this.mouse.y <= m) dy -= 1;
      if (this.mouse.y >= h - m) dy += 1;
    }
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) dy -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) dy += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) dx -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) dx += 1;
    if (dx || dy) {
      const mpp = rig.metresPerPixel(this.size().h);
      rig.pan(dx * PAN_SPEED_PX * dtS * mpp, dy * PAN_SPEED_PX * dtS * mpp);
    }
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (this.directId !== null) return;
    this.view.rig.zoom(Math.sign(e.deltaY));
  };

  private onMouseDown = (e: MouseEvent): void => {
    const r = this.canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (this.directId !== null) {
      if (!this.enabled) return;
      if (document.pointerLockElement !== this.canvas) {
        this.capturePointer();
        return; // Capturing the mouse is never also a shot.
      }
      if (e.button === 0) this.fire = true;
      return;
    }
    if (this.supportAiming && e.button !== 1) {
      if (e.button === 2) this.setSupportAiming(false);
      else this.callSupport(x, y);
      return;
    }
    if (this.build.active && e.button !== 1) {
      if (e.button === 2) this.setBuild(null);
      else {
        const p = this.groundAt(x, y);
        if (p) this.build.press(p.x, p.y);
        this.refreshGhost();
      }
      return;
    }
    if (e.button === 0) this.dragStart = { x, y };
    else if (e.button === 1) {
      e.preventDefault();
      this.panning = { x: e.clientX, y: e.clientY };
    } else if (e.button === 2) this.rightStart = { x, y };
  };

  private onMouseMove = (e: MouseEvent): void => {
    const r = this.canvas.getBoundingClientRect();
    this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
    this.mouseInside = true;
    if (this.directId !== null) {
      if (document.pointerLockElement === this.canvas && this.enabled) {
        const sensitivity = DIRECT_LOOK.radiansPerPixel * this.mouseSensitivity;
        this.directYaw += e.movementX * sensitivity;
        const pitchDelta = e.movementY * sensitivity * (this.invertMouseY ? -1 : 1);
        this.directPitch = Math.max(PRESENTATION.directCamera.minPitch, Math.min(PRESENTATION.directCamera.maxPitch, this.directPitch + pitchDelta));
      }
      return;
    }
    if (this.panning) {
      const mpp = this.view.rig.metresPerPixel(r.height);
      this.view.rig.pan(
        -(e.clientX - this.panning.x) * mpp,
        -(e.clientY - this.panning.y) * mpp,
      );
      this.panning = { x: e.clientX, y: e.clientY };
    }
    if (this.build.active) this.refreshGhost();
    if (this.supportAiming) this.refreshSupportAim();
    if (this.dragStart) {
      this.box = {
        x0: this.dragStart.x,
        y0: this.dragStart.y,
        x1: this.mouse.x,
        y1: this.mouse.y,
      };
      this.changed();
    }
    const rs = this.rightStart;
    if (rs && this.client.state.selected.length > 0) {
      const far =
        Math.hypot(this.mouse.x - rs.x, this.mouse.y - rs.y) >= FACE_DRAG_PX;
      if (far || this.faceArrow) {
        this.faceArrow = far
          ? { x0: rs.x, y0: rs.y, x1: this.mouse.x, y1: this.mouse.y }
          : null;
        this.changed();
      }
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.fire = false;
    if (e.button === 1) this.panning = null;
    if (e.button === 2 && this.rightStart) {
      const rs = this.rightStart;
      const arrow = this.faceArrow;
      this.rightStart = null;
      this.faceArrow = null;
      if (arrow) this.changed();
      if (this.directId !== null || this.build.active) return;
      const { w, h } = this.size();
      const a = arrow
        ? this.view.screenToGround(arrow.x0, arrow.y0, w, h)
        : null;
      const b = arrow
        ? this.view.screenToGround(arrow.x1, arrow.y1, w, h)
        : null;
      this.orderMove(
        rs.x,
        rs.y,
        a && b ? { x: b.x - a.x, y: b.y - a.y } : undefined,
        e.shiftKey || this.routeMode,
      );
      return;
    }
    if (e.button === 0 && this.build.active) {
      const cells = this.build.release();
      const kind = this.build.kind!;
      for (const c of cells)
        this.client.send({
          type: "build",
          kind,
          at: {
            x: (c.cx + 0.5) * this.view.map.cellSize,
            y: (c.cy + 0.5) * this.view.map.cellSize,
          },
        });
      this.feedback(cells.length ? "order" : "deny");
      if (!e.shiftKey && cells.length) this.setBuild(null);
      else this.refreshGhost();
      return;
    }
    if (e.button !== 0 || !this.dragStart || this.directId !== null) return;
    const { w, h } = this.size();
    const s = this.dragStart;
    const end = this.mouse;
    this.dragStart = null;
    this.box = null;
    let ids: number[];
    if (Math.abs(end.x - s.x) + Math.abs(end.y - s.y) < 6) {
      const id = this.view.pickSquad(end.x, end.y, w, h);
      ids = id === null ? [] : [id];
      if (id === null && !e.shiftKey) {
        const v = this.view.pickVehicle(end.x, end.y, w, h);
        if (v !== null) {
          this.selectVehicle(v);
          this.changed();
          return;
        }
        const st = this.structureUnderCursor();
        if (st && st.kind !== "command_post") {
          this.selectStructure(st.id);
          return;
        }
      }
    } else {
      ids = this.view.pickSquadsInRect(s.x, s.y, end.x, end.y, w, h);
    }
    if (e.shiftKey) ids = [...new Set([...this.client.state.selected, ...ids])];
    this.select(ids);
    this.changed();
  };

  private onDblClick = (): void => {
    const f = this.client.state.frame;
    const id = this.client.state.selected[0];
    const q = f?.squads.find((s) => s.id === id);
    if (q) this.view.rig.centerOn(q.anchorX, q.anchorY);
  };

  select(ids: number[]): void {
    if (ids.length && this.buildMenuOpen) this.setBuild(null);
    this.client.select(ids);
    this.view.selectedSquads = new Set(ids);
    if (ids.length) {
      this.view.vehicles.selected = null;
      this.feedback("select");
    }
  }

  selectStructure(id: number | null): void {
    if (id !== null && this.buildMenuOpen) this.setBuild(null);
    this.client.selectStructure(id);
    if (id !== null) {
      this.view.selectedSquads = new Set();
      this.view.vehicles.selected = null;
      this.feedback("select");
    }
    this.changed();
  }

  /**
   * Engineers repair `target` (a structure or a wreck), or the nearest job when it is 0. The
   * selected engineer squads go; with none selected, the engineer squad nearest the target.
   */
  repair(target = 0): void {
    const f = this.client.state.frame;
    if (!f) return;
    const live = f.squads.filter((q) => q.kind === "engineers" && q.alive > 0);
    let squads = live.filter((q) => this.client.state.selected.includes(q.id));
    if (squads.length === 0 && target !== 0) {
      const at = this.targetPos(f, target);
      const near = at && live.sort((a, b) => (a.anchorX - at.x) ** 2 + (a.anchorY - at.y) ** 2 - ((b.anchorX - at.x) ** 2 + (b.anchorY - at.y) ** 2))[0];
      squads = near ? [near] : [];
    }
    if (squads.length === 0) {
      this.feedback("deny");
      return;
    }
    for (const q of squads) this.client.send({ type: "repair", squad: q.id, target });
    this.feedback("order");
  }

  private targetPos(f: Frame, id: number): { x: number; y: number } | null {
    const st = f.structures.find((s) => s.id === id);
    if (st) return { x: (st.cx + 0.5) * this.view.map.cellSize, y: (st.cy + 0.5) * this.view.map.cellSize };
    const v = f.vehicles.find((x) => x.id === id);
    return v ? { x: v.x, y: v.y } : null;
  }

  /** Take a structure down (blueprints refund in full, finished ones half). */
  dismantle(id: number): void {
    this.client.send({ type: "demolish", structure: id });
    this.client.selectStructure(null);
    this.feedback("order");
    this.changed();
  }

  toggleGate(id: number): void {
    this.client.send({ type: "toggle_gate", structure: id });
    this.feedback("stance");
  }

  /** Buy a truck at the held railway station. */
  buyTruck(): void {
    this.client.send({ type: "buy_truck" });
    this.feedback("order");
  }

  selectVehicle(id: number | null): void {
    if (id !== null && this.buildMenuOpen) this.setBuild(null);
    this.client.selectVehicle(id);
    this.view.vehicles.selected = id;
    if (id !== null) {
      this.view.selectedSquads = new Set();
      this.feedback("select");
    }
    this.changed();
  }

  setVehiclePolicy(policy: RiskPolicy): void {
    const v = this.client.state.vehicle;
    if (v === null) return;
    this.client.send({ type: "set_policy", vehicle: v, policy });
    this.feedback("stance");
  }

  stopVehicle(): void {
    const v = this.client.state.vehicle;
    if (v === null) return;
    this.client.send({ type: "stop_vehicle", vehicle: v });
    this.feedback("stance");
  }

  loadVehicle(ammo: number, materials: number): void {
    const v = this.client.state.vehicle;
    if (v === null) return;
    this.client.send({ type: "load", vehicle: v, ammo, materials });
    this.feedback("order");
  }

  /** Make the selected truck follow a squad (null stops following). */
  escortSquad(squad: number | null): void {
    const v = this.client.state.vehicle;
    if (v === null) return;
    this.client.send({ type: "escort", vehicle: v, squad });
    this.feedback("order");
  }

  /** Pay the base's materials for a new squad at the railway station. */
  recruit(kind: SquadKind): void {
    this.client.send({ type: "recruit", kind });
    this.feedback("order");
  }

  /** Send the selected truck to a base or depot. */
  sendConvoy(to: number, policy: RiskPolicy): void {
    const v = this.client.state.vehicle;
    if (v === null) return;
    this.client.send({ type: "convoy", vehicle: v, to, policy });
    this.feedback("order");
  }

  /** Toggle route mode: while on, right clicks add points to the route. */
  toggleRouteMode(): void {
    this.routeMode = !this.routeMode;
    this.feedback("toggle");
    this.changed();
  }

  private orderMove(
    x: number,
    y: number,
    face?: { x: number; y: number },
    queue = false,
  ): void {
    const sel = this.client.state.selected;
    const { w, h } = this.size();
    const p = this.view.screenToGround(x, y, w, h);
    const veh = this.client.state.vehicle;
    if (sel.length === 0 && veh !== null && p) {
      // Right click on a base or depot sends the selected truck there with its current policy.
      const f = this.client.state.frame;
      const cs = this.view.map.cellSize;
      const site = f?.bases.find(
        (b) =>
          p.x >= b.x0 * cs &&
          p.x < (b.x1 + 1) * cs &&
          p.y >= b.y0 * cs &&
          p.y < (b.y1 + 1) * cs,
      );
      const v = f?.vehicles.find((x) => x.id === veh);
      if (!v) return;
      // On a squad: follow it. On a base or depot: deliver there. Anywhere else: drive to the road.
      const squad = this.view.pickSquad(x, y, w, h);
      if (squad !== null) {
        this.escortSquad(squad);
        return;
      }
      if (site && !queue) this.sendConvoy(site.id, v.policy);
      else {
        this.client.send({ type: "drive", vehicle: veh, to: p, queue });
        this.feedback("order");
      }
      this.view.markOrder(p.x, p.y);
      return;
    }
    if (sel.length === 0) return;
    if (!p) return;
    this.client.send({
      type: "move",
      squads: sel,
      to: p,
      ...(face ? { face } : {}),
      ...(queue ? { queue } : {}),
    });
    this.view.markOrder(p.x, p.y);
    this.feedback("order");
  }

  setStance(stance: Stance): void {
    const sel = this.client.state.selected;
    if (!sel.length) return;
    this.client.send({ type: "stance", squads: sel, stance });
    this.stanceChoice = { revision: (this.stanceChoice?.revision ?? 0) + 1, squads: [...sel], stance };
    this.feedback("stance");
  }

  cycleFormation(): void {
    const sel = this.client.state.selected;
    const f = this.client.state.frame;
    if (!sel.length || !f) return;
    const q = f.squads.find((s) => s.id === sel[0]);
    const next =
      FORMATIONS[
        (FORMATIONS.indexOf(q?.formation ?? "line") + 1) % FORMATIONS.length
      ];
    this.client.send({ type: "formation", squads: sel, formation: next });
    this.feedback("stance");
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLSelectElement
    )
      return;
    if (!this.enabled) {
      if (e.code === "Escape") this.onEscape();
      return;
    }
    if (this.directId !== null && document.pointerLockElement !== this.canvas && e.code !== "Tab" && e.code !== "Escape") return;
    this.keys.add(e.code);
    const rig = this.view.rig;
    switch (e.code) {
      case "Tab":
        e.preventDefault();
        this.toggleDirect();
        return;
      case "KeyR":
        if (this.directId !== null) this.reload = true;
        else this.toggleRouteMode();
        return;
    }
    if (this.directId !== null) return;
    switch (e.code) {
      case "Space":
        e.preventDefault();
        this.client.send({
          type: "set_speed",
          speed: this.client.state.frame?.speed === 0 ? 1 : 0,
        });
        break;
      case "F1":
      case "F2":
      case "F3":
        e.preventDefault();
        this.client.send({
          type: "set_speed",
          speed: e.code === "F1" ? 1 : e.code === "F2" ? 2 : 4,
        });
        break;
      case "KeyM":
        rig.toggleMap();
        break;
      case "KeyQ":
        rig.rotate(-1);
        break;
      case "KeyE":
        rig.rotate(1);
        break;
      case "KeyZ":
        this.setStance("hold");
        break;
      case "KeyT":
        this.setStance("suppress");
        break;
      case "KeyX":
        this.setStance("aggressive");
        break;
      case "KeyC":
        this.setStance("defensive");
        break;
      case "KeyV":
        this.setStance("withdraw");
        break;
      case "KeyF":
        this.cycleFormation();
        break;
      case "KeyB":
        this.toggleBuildMenu();
        break;
      case "KeyO":
        this.setSupportAiming(!this.supportAiming);
        break;
      case "Digit1":
      case "Digit2":
      case "Digit3":
      case "Digit4":
        this.setBuild(STRUCTURE_KINDS[Number(e.code.slice(5)) - 1]);
        break;
      case "Escape":
        if (this.supportAiming) this.setSupportAiming(false);
        else if (this.buildMenuOpen) this.setBuild(null);
        else if (this.client.state.vehicle !== null) this.selectVehicle(null);
        else if (this.client.state.structure !== null) this.selectStructure(null);
        else if (this.client.state.selected.length > 0) this.select([]);
        else this.onEscape();
        break;
      case "F5":
        e.preventDefault();
        this.onQuickSave();
        break;
      case "F9":
        e.preventDefault();
        this.onQuickLoad();
        break;
      case "KeyG":
      case "Delete":
      case "Backspace": {
        const st = this.structureUnderCursor();
        if (!st) break;
        if (e.code === "KeyG") {
          if (st.kind === "gate")
            this.client.send({ type: "toggle_gate", structure: st.id });
        } else this.client.send({ type: "demolish", structure: st.id });
        this.feedback("stance");
        break;
      }
      case "KeyN":
        this.onToggleMute();
        this.changed();
        break;
      case "KeyH":
        this.helpVisible = !this.helpVisible;
        this.changed();
        break;
      case "KeyK": {
        const { w, h } = this.size();
        const p = this.view.screenToGround(this.mouse.x, this.mouse.y, w, h);
        if (p) this.client.send({ type: "debug_spawn", at: p, count: 30 });
        break;
      }
      case "Home": {
        const a = this.client.state.alerts.find((x) => x.x !== undefined);
        if (a) rig.centerOn(a.x!, a.y!);
        break;
      }
    }
  };

  // ----- Fire support -----

  /** Why a salvo cannot be called now, or null when the mortar section is ready. */
  supportBlocked(): "no_support" | "support_empty" | "support_cooldown" | null {
    const sup = this.client.state.frame?.support;
    if (!sup) return "no_support";
    if (sup.salvos <= 0) return "support_empty";
    if (sup.readyIn > 0) return "support_cooldown";
    return null;
  }

  /** Start or stop picking the point for a salvo (O, or the Mortar button). */
  setSupportAiming(on: boolean): void {
    if (on && this.supportBlocked()) {
      this.feedback("deny");
      return;
    }
    if (on === this.supportAiming) return;
    if (on && this.buildMenuOpen) this.setBuild(null);
    this.supportAiming = on;
    this.refreshSupportAim();
    this.feedback("toggle");
    this.changed();
  }

  private refreshSupportAim(): void {
    const p = this.supportAiming ? this.groundAt(this.mouse.x, this.mouse.y) : null;
    this.view.setSupportAim(p ? { ...p, danger: dangerCloseAt(this.client.state.frame, p.x, p.y) } : null);
  }

  /** Call the salvo on the ground under a screen point; the section then reloads, so aiming ends. */
  private callSupport(x: number, y: number): void {
    const p = this.groundAt(x, y);
    if (!p) return;
    this.client.send({ type: "fire_support", at: p });
    this.feedback("order");
    this.setSupportAiming(false);
  }

  // ----- Construction -----

  toggleBuildMenu(): void {
    if (this.buildMenuOpen) this.setBuild(null);
    else {
      if (this.supportAiming) this.setSupportAiming(false);
      this.buildMenuOpen = true;
      this.feedback("toggle");
      this.changed();
    }
  }

  setBuild(kind: StructureKind | null): void {
    if (kind !== null && this.supportAiming) this.setSupportAiming(false);
    this.buildMenuOpen = kind !== null;
    if (kind === null) this.build.cancel();
    else this.build.begin(kind);
    this.feedback("toggle");
    this.refreshGhost();
    this.changed();
  }

  private groundAt(x: number, y: number): { x: number; y: number } | null {
    const { w, h } = this.size();
    return this.view.screenToGround(x, y, w, h);
  }

  private refreshGhost(): void {
    if (!this.build.active) {
      this.view.structures.setGhosts(null, []);
      return;
    }
    const p = this.groundAt(this.mouse.x, this.mouse.y);
    if (!p) return;
    const before = `${this.build.reason}:${this.build.cells.length}`;
    this.build.hover(p.x, p.y, this.client.state.frame);
    this.view.structures.setGhosts(this.build.kind, this.build.cells);
    if (`${this.build.reason}:${this.build.cells.length}` !== before)
      this.changed();
  }

  private structureUnderCursor() {
    const f = this.client.state.frame;
    const p = this.groundAt(this.mouse.x, this.mouse.y);
    if (!f || !p) return undefined;
    const { cx, cy } = this.build.cellOf(p.x, p.y);
    return f.structures.find((s) => s.cx === cx && s.cy === cy);
  }

  // ----- Direct control -----

  toggleDirect(): void {
    if (this.directId !== null) {
      this.client.send({ type: "set_direct_control", soldier: null });
      this.leaveDirectLocal();
      return;
    }
    const f = this.client.state.frame;
    const sel = this.client.state.selected;
    if (!f || sel.length === 0) {
      this.feedback("deny");
      return;
    }
    const q = f.squads.find((s) => s.id === sel[0]);
    if (!q) return;
    if (this.buildMenuOpen) this.setBuild(null);
    for (let i = 0; i < f.soldiers.length / SOLDIER_STRIDE; i++) {
      const o = i * SOLDIER_STRIDE;
      const id = f.soldiers[o + SoldierField.Id];
      const cond = f.soldiers[o + SoldierField.Condition];
      if (q.members.includes(id) && cond <= 1) {
        this.directId = id;
        this.directConfirmed = false;
        this.directPitch = 0;
        this.directYaw = Math.atan2(
          f.soldiers[o + SoldierField.FacingY],
          f.soldiers[o + SoldierField.FacingX],
        );
        this.client.send({ type: "set_direct_control", soldier: id });
        this.feedback("toggle");
        this.capturePointer();
        this.changed();
        return;
      }
    }
  }

  private capturePointer(): void {
    try { this.canvas.requestPointerLock?.()?.catch(() => { this.stopDirectInput(); this.changed(); }); }
    catch { this.stopDirectInput(); this.changed(); }
  }

  private stopDirectInput(): void {
    this.keys.clear();
    this.fire = this.touchFire = this.reload = false;
    this.touchForward = this.touchStrafe = 0;
    this.lastDirectKey = "";
    if (this.directId !== null) this.client.send({ type: "direct_input", soldier: this.directId,
      move: { x: 0, y: 0 }, aim: { x: Math.cos(this.directYaw), y: Math.sin(this.directYaw) }, fire: false, reload: false });
  }

  private leaveDirectLocal(): void {
    this.directId = null;
    this.fire = false;
    this.touchFire = false;
    this.touchForward = 0;
    this.touchStrafe = 0;
    this.view.rig.direct = null;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.changed();
  }

  private updateDirect(nowMs: number): void {
    if (!this.enabled) {
      if (this.lastDirectKey !== "" || this.keys.size || this.fire || this.touchFire || this.touchForward || this.touchStrafe || this.reload) this.stopDirectInput();
      return;
    }
    const fx = Math.cos(this.directYaw);
    const fy = Math.sin(this.directYaw);
    let f = 0;
    let s = 0;
    if (this.keys.has("KeyW")) f += 1;
    if (this.keys.has("KeyS")) f -= 1;
    if (this.keys.has("KeyD")) s += 1;
    if (this.keys.has("KeyA")) s -= 1;
    f += this.touchForward;
    s += this.touchStrafe;
    if (this.touchForward !== 0 || this.touchStrafe !== 0) {
      const mag = Math.hypot(f, s);
      if (mag > 1) {
        f /= mag;
        s /= mag;
      }
    }
    // Right of forward on the simulation plane (y points south).
    const mx = fx * f - fy * s;
    const my = fy * f + fx * s;
    const firing = this.fire || this.touchFire;
    const key = `${mx.toFixed(2)},${my.toFixed(2)},${fx.toFixed(3)},${fy.toFixed(3)},${firing},${this.reload}`;
    if (key !== this.lastDirectKey || nowMs - this.lastDirectSend > 250) {
      if (nowMs - this.lastDirectSend >= DIRECT_SEND_MS || this.reload) {
        this.client.send({
          type: "direct_input",
          soldier: this.directId!,
          move: { x: mx, y: my },
          aim: { x: fx, y: fy },
          fire: firing,
          reload: this.reload,
        });
        this.lastDirectKey = key;
        this.lastDirectSend = nowMs;
        this.reload = false;
      }
    }
  }

  private directCameraTarget(): { x: number; y: number; yaw: number; pitch: number } | null {
    const f = this.view.latest;
    if (!f || this.directId === null) return null;
    for (let i = 0; i < f.soldiers.length / SOLDIER_STRIDE; i++) {
      const o = i * SOLDIER_STRIDE;
      if (f.soldiers[o + SoldierField.Id] === this.directId) {
        const [x, y] = this.view.soldierPos(
          i,
          this.view.alpha(performance.now()),
        );
        return { x, y, yaw: this.directYaw, pitch: this.directPitch };
      }
    }
    return null;
  }

  // ----- Touch (mouse and keyboard handlers above are unchanged) -----

  setTouchMove(forward: number, strafe: number): void {
    this.touchForward = forward;
    this.touchStrafe = strafe;
  }

  setTouchFire(on: boolean): void {
    this.touchFire = on;
  }

  touchReload(): void {
    if (this.directId !== null) this.reload = true;
  }

  /** Quarter-turns and wheel notches, for the on-screen camera buttons. */
  nudgeCamera(yawSteps: number, zoomNotches: number): void {
    if (this.directId !== null || !this.enabled) return;
    if (yawSteps) this.view.rig.rotate(yawSteps);
    if (zoomNotches) this.view.rig.zoom(zoomNotches);
  }

  toggleHelp(): void {
    this.helpVisible = !this.helpVisible;
    this.changed();
  }

  private onTouchStart = (e: TouchEvent): void => {
    e.preventDefault();
    this.applyTouches(e.touches);
  };

  private onTouchMove = (e: TouchEvent): void => {
    e.preventDefault();
    this.applyTouches(e.touches);
  };

  private onTouchEnd = (e: TouchEvent): void => {
    e.preventDefault();
    this.applyTouches(e.touches);
  };

  private applyTouches(list: TouchList): void {
    if (!this.enabled) {
      this.gesture = idleGesture();
      return;
    }
    const points: TouchPoint[] = [];
    for (let i = 0; i < list.length; i++) {
      const t = list.item(i);
      if (t) points.push({ id: t.identifier, x: t.clientX, y: t.clientY });
    }
    if (points.length > 0) {
      const r = this.canvas.getBoundingClientRect();
      this.mouse = { x: points[0].x - r.left, y: points[0].y - r.top };
      this.mouseInside = true;
      if (this.build.active && this.directId === null) this.refreshGhost();
    }
    const next = stepGesture(this.gesture, points, this.directId !== null);
    this.gesture = next.state;
    for (const action of next.actions) {
      if (action.type === "pan") this.panPixels(action.dx, action.dy);
      else if (action.type === "pinch") {
        this.view.rig.zoomScale(action.scale);
        this.view.rig.rotateBy(action.rotate);
      } else if (action.type === "look") {
        this.directYaw += action.dx * DIRECT_LOOK.radiansPerPixel;
      } else this.onTouchTap(action.x, action.y);
    }
  }

  /** Same mapping as a middle-button drag: the ground follows the finger. */
  private panPixels(dx: number, dy: number): void {
    const mpp = this.view.rig.metresPerPixel(this.size().h);
    this.view.rig.pan(-dx * mpp, -dy * mpp);
  }

  /** Tap a unit to select it. Tap the ground to order the selection, queued while Route is on. */
  private onTouchTap(clientX: number, clientY: number): void {
    if (this.directId !== null) return;
    const r = this.canvas.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    this.mouse = { x, y };
    if (this.supportAiming) {
      this.callSupport(x, y);
      return;
    }
    if (this.build.active) {
      this.placeBuild(x, y);
      return;
    }
    const { w, h } = this.size();
    const id = this.view.pickSquad(x, y, w, h);
    if (id !== null) {
      this.select([id]);
      this.changed();
      return;
    }
    const vehicle = this.view.pickVehicle(x, y, w, h);
    if (vehicle !== null) {
      this.selectVehicle(vehicle);
      return;
    }
    const st = this.structureUnderCursor();
    if (st && st.kind !== "command_post") {
      this.selectStructure(st.id);
      return;
    }
    if (this.client.state.selected.length > 0 || this.client.state.vehicle !== null) {
      this.orderMove(x, y, undefined, this.routeMode);
    }
  }

  /** One cell, the touch equivalent of a left click in build mode. */
  private placeBuild(x: number, y: number): void {
    const p = this.groundAt(x, y);
    if (!p) return;
    this.build.press(p.x, p.y);
    this.build.hover(p.x, p.y, this.client.state.frame);
    const cells = this.build.release();
    const kind = this.build.kind!;
    for (const c of cells) {
      this.client.send({
        type: "build",
        kind,
        at: {
          x: (c.cx + 0.5) * this.view.map.cellSize,
          y: (c.cy + 0.5) * this.view.map.cellSize,
        },
      });
    }
    this.feedback(cells.length ? "order" : "deny");
    if (cells.length) this.setBuild(null);
    else this.refreshGhost();
  }
}
