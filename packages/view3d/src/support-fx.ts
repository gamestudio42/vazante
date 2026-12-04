import * as THREE from 'three';
import { Ground, MORTAR, type MapInfo, type SupportView } from '@vazante/shared';
import { hash } from './cosmetic.ts';
import { toon } from './materials.ts';

const AIM_COLOR = 0xffb340;
const DANGER_COLOR = 0xff3b30;
const MAX_SHELLS = 32;

/**
 * Fire support on the ground: while the player picks a point, a ring the size of a shell's blast
 * and a faint danger-close ring; once called, a pulsing ring on every shell on its way.
 */
export class SupportMarkers {
  readonly group = new THREE.Group();
  private readonly aim: THREE.Mesh;
  private readonly danger: THREE.Mesh;
  private readonly shells: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();

  constructor() {
    const ring = new THREE.RingGeometry(0.9, 1, 48);
    ring.rotateX(-Math.PI / 2);
    // Drawn over everything: a salvo aimed at a building must not hide its rings behind the walls.
    const mat = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, depthTest: false, fog: false });
    this.aim = new THREE.Mesh(ring, mat(AIM_COLOR, 0.9));
    this.aim.scale.setScalar(MORTAR.radiusM + MORTAR.scatterM);
    this.danger = new THREE.Mesh(ring, mat(AIM_COLOR, 0.35));
    this.danger.scale.setScalar(MORTAR.dangerCloseM);
    this.shells = new THREE.InstancedMesh(ring, mat(DANGER_COLOR, 0.8), MAX_SHELLS);
    this.shells.count = 0;
    this.shells.frustumCulled = false;
    this.aim.visible = this.danger.visible = false;
    this.group.add(this.aim, this.danger, this.shells);
    this.group.position.y = 0.14;
    for (const o of [this.aim, this.danger, this.shells]) o.renderOrder = 10;
  }

  /** The point being aimed at, red when friendly soldiers stand inside the danger-close radius. */
  setAim(p: { x: number; y: number; danger: boolean } | null): void {
    this.aim.visible = this.danger.visible = p !== null;
    if (!p) return;
    this.aim.position.set(p.x, 0, p.y);
    this.danger.position.set(p.x, 0, p.y);
    const color = p.danger ? DANGER_COLOR : AIM_COLOR;
    (this.aim.material as THREE.MeshBasicMaterial).color.setHex(color);
    (this.danger.material as THREE.MeshBasicMaterial).color.setHex(color);
  }

  /** Shells on their way: each ring closes in on its point as the impact nears. */
  setShells(support: SupportView | undefined): void {
    const list = support?.shells ?? [];
    const n = Math.min(MAX_SHELLS, list.length);
    const delay = MORTAR.delayS * 10;
    for (let i = 0; i < n; i++) {
      const s = list[i];
      const k = Math.min(1, Math.max(0, s.inTicks / delay));
      const r = MORTAR.radiusM * (0.6 + 0.8 * k);
      this.m.makeScale(r, 1, r).setPosition(s.x, 0, s.y);
      this.shells.setMatrixAt(i, this.m);
    }
    this.shells.count = n;
    this.shells.instanceMatrix.needsUpdate = true;
  }

  update(t: number): void {
    (this.shells.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.35 * (0.5 + 0.5 * Math.sin(t * 10));
  }
}

/**
 * Buildings fallen into rubble: what stood on the footprint is hidden from the city's instanced
 * meshes and a heap of broken slabs takes its place, spilling onto the lots and sidewalks around.
 */
export class RubbleLayer {
  readonly group = new THREE.Group();
  private readonly done = new Set<number>();
  private readonly material = toon({ color: 0xffffff });
  private readonly box = new THREE.BoxGeometry(1, 1, 1);

  constructor(private readonly map: MapInfo, private readonly city: THREE.Object3D) {
    this.box.translate(0, 0.5, 0);
  }

  /** Bring down every listed building not yet down. Returns the ids that fell now. */
  sync(ids: readonly number[]): number[] {
    const fresh: number[] = [];
    for (const id of ids) {
      if (this.done.has(id)) continue;
      const b = this.map.buildings.find((x) => x.id === id);
      if (!b) continue;
      this.done.add(id);
      fresh.push(id);
      const cs = this.map.cellSize;
      this.hide(b.x0 * cs - 0.6, b.y0 * cs - 0.6, (b.x1 + 1) * cs + 0.6, (b.y1 + 1) * cs + 0.6);
      this.group.add(this.heap(b, cs));
    }
    return fresh;
  }

  has(id: number): boolean {
    return this.done.has(id);
  }

  /** Collapse every instance of the city whose origin lies inside the rectangle (metres). */
  private hide(x0: number, z0: number, x1: number, z1: number): void {
    const m = new THREE.Matrix4();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    this.city.traverse((o) => {
      const mesh = o as THREE.InstancedMesh;
      if (!mesh.isInstancedMesh) return;
      let changed = false;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        const x = m.elements[12];
        const z = m.elements[14];
        if (x < x0 || x > x1 || z < z0 || z > z1) continue;
        mesh.setMatrixAt(i, zero);
        changed = true;
      }
      if (changed) mesh.instanceMatrix.needsUpdate = true;
    });
  }

  /** Slabs and chunks over the footprint, a few over the cells around it that are not street. */
  private heap(b: MapInfo['buildings'][number], cs: number): THREE.InstancedMesh {
    const wCells = b.x1 - b.x0 + 1;
    const hCells = b.y1 - b.y0 + 1;
    // Taller buildings leave more of themselves behind.
    const inside = wCells * hCells * 7 + Math.round(b.height);
    const spill = (wCells + hCells) * 4 + Math.round(b.height / 2);
    const mesh = new THREE.InstancedMesh(this.box, this.material, inside + spill);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `rubble-${b.id}`;
    const tones = [0x8f8b82, 0x7a746a, 0x9a8f7c, 0x6c665d, 0x8a6a58];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const c = new THREE.Color();
    const peak = Math.min(4.5, 1.2 + b.height * 0.12);
    const cx = ((b.x0 + b.x1 + 1) / 2) * cs;
    const cz = ((b.y0 + b.y1 + 1) / 2) * cs;
    const halfW = (wCells * cs) / 2;
    const halfH = (hCells * cs) / 2;
    let n = 0;
    const put = (x: number, z: number, h: number, r: number) => {
      const sx = 0.8 + ((r >>> 3) % 100) / 40;
      const sz = 0.6 + ((r >>> 9) % 100) / 45;
      const sy = Math.max(0.3, h);
      e.set((((r >>> 15) % 100) / 100 - 0.5) * 0.9, ((r >>> 5) % 628) / 100, (((r >>> 21) % 100) / 100 - 0.5) * 0.9);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(x, -0.25, z), q, new THREE.Vector3(sx, sy, sz));
      mesh.setMatrixAt(n, m);
      mesh.setColorAt(n, c.setHex(tones[r % tones.length]));
      n++;
    };
    for (let i = 0; i < inside; i++) {
      const r = hash(b.id * 7919 + i * 104729);
      const u = ((r % 1000) / 1000) * 2 - 1;
      const v = (((r >>> 10) % 1000) / 1000) * 2 - 1;
      // Highest in the middle of the footprint, sloping to the edges.
      const k = 1 - Math.max(Math.abs(u), Math.abs(v));
      put(cx + u * halfW, cz + v * halfH, peak * (0.35 + 0.65 * k) * (0.6 + ((r >>> 20) % 100) / 250), r);
    }
    const g = this.map.ground;
    for (let i = 0; i < spill; i++) {
      const r = hash(b.id * 3571 + i * 15485863);
      const side = r % 4;
      const along = ((r >>> 4) % 1000) / 1000;
      const out = 0.3 + (((r >>> 14) % 1000) / 1000) * 0.9;
      const x = side < 2 ? cx - halfW + along * halfW * 2 : side === 2 ? cx - halfW - out * cs : cx + halfW + out * cs;
      const z = side >= 2 ? cz - halfH + along * halfH * 2 : side === 0 ? cz - halfH - out * cs : cz + halfH + out * cs;
      const gx = Math.floor(x / cs);
      const gz = Math.floor(z / cs);
      const ground = gx >= 0 && gz >= 0 && gx < this.map.width && gz < this.map.height ? g[gz * this.map.width + gx] : Ground.Street;
      if (ground === Ground.Street || ground === Ground.Water) continue;
      put(x, z, 0.4 + ((r >>> 24) % 100) / 120, r);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    return mesh;
  }
}
