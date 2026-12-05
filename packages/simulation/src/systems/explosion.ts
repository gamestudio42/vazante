import { BUILDING, Blocked, CELL_SIZE, Ground } from '@vazante/shared';
import { isActiveSoldier, type World } from '../world.ts';
import { damageStructure } from './construction.ts';
import { killZombie } from './infected.ts';
import { killSoldier } from './lifecycle.ts';
import { addStress } from './morale.ts';

/** What one explosion does at its centre; every effect falls off linearly to the edge of `radiusM`. */
export interface Blast {
  readonly radiusM: number;
  readonly soldierDamage: number;
  readonly zombieDamage: number;
  readonly structureDamage: number;
  readonly stress: number;
  readonly noise: number;
  readonly noiseRadiusM: number;
  /** Absent: vehicles are not hurt. */
  readonly vehicleDamage?: number;
  /** Absent: buildings are not hurt. */
  readonly buildingDamage?: number;
}

function falloff(d2: number, radius: number): number {
  return Math.max(0, 1 - Math.sqrt(d2) / radius);
}

/**
 * An explosion at a point: noise, then soldiers, built structures, vehicles, buildings and last
 * the zombies. Soldiers it kills do not rise (GDD 4.4).
 */
export function explode(w: World, x: number, y: number, b: Blast): void {
  const R = b.radiusM;
  const r2 = R * R;
  w.grid.stampNoise(x, y, b.noise, b.noiseRadiusM);
  for (const s of w.soldiers) {
    if (!isActiveSoldier(s)) continue;
    const d2 = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d2 > r2) continue;
    const k = falloff(d2, R);
    const dmg = Math.round(b.soldierDamage * k);
    if (dmg <= 0) continue;
    s.hp -= dmg;
    s.stress = Math.min(100, s.stress + b.stress * k);
    w.emit({ type: 'soldier_hit', source: 0, target: s.id, x: s.x, y: s.y, value: dmg });
    if (s.hp <= 0) killSoldier(w, s, false);
  }
  for (const st of [...w.structures]) {
    const sx = w.grid.cellCenterX(st.cell);
    const sy = w.grid.cellCenterY(st.cell);
    const d2 = (sx - x) * (sx - x) + (sy - y) * (sy - y);
    if (d2 <= r2 && st.built) damageStructure(w, st, Math.round(b.structureDamage * falloff(d2, R)));
  }
  if (b.vehicleDamage) {
    for (const v of w.vehicles) {
      if (v.state === 'destroyed') continue;
      const d2 = (v.x - x) * (v.x - x) + (v.y - y) * (v.y - y);
      if (d2 > r2) continue;
      v.hp -= Math.round(b.vehicleDamage * falloff(d2, R));
      w.emit({ type: 'vehicle_hit', source: v.id, x: v.x, y: v.y });
    }
  }
  if (b.buildingDamage) damageBuildings(w, x, y, R, b.buildingDamage);
  // Collect first: killing changes the pool the hash walk reads.
  const hit: number[] = [];
  const z = w.zombies;
  w.forZombiesNear(x, y, R, (s) => {
    if (z.isAlive(s)) hit.push(s);
  });
  for (const s of hit) {
    if (!z.isAlive(s)) continue;
    const d2 = (z.x[s] - x) * (z.x[s] - x) + (z.y[s] - y) * (z.y[s] - y);
    z.hp[s] -= Math.round(b.zombieDamage * falloff(d2, R));
    if (z.hp[s] <= 0) killZombie(w, s, 0);
  }
}

/** A building's structural hit points (see BUILDING). */
export function buildingMaxHp(w: World, id: number): number {
  const b = w.buildings[id - 1];
  return (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1) * b.height * BUILDING.hpPerCellMetre;
}

/** Damage every standing building within `radius` of a point, by its distance to the nearest wall. */
function damageBuildings(w: World, x: number, y: number, radius: number, damage: number): void {
  const g = w.grid;
  const r = Math.ceil(radius / CELL_SIZE);
  const cx = Math.floor(x / CELL_SIZE);
  const cy = Math.floor(y / CELL_SIZE);
  const ids: number[] = [];
  for (let yy = Math.max(0, cy - r); yy <= Math.min(g.height - 1, cy + r); yy++) {
    for (let xx = Math.max(0, cx - r); xx <= Math.min(g.width - 1, cx + r); xx++) {
      const c = g.idx(xx, yy);
      const id = g.buildingId[c];
      if (id > 0 && g.ground[c] === Ground.Building && !ids.includes(id)) ids.push(id);
    }
  }
  for (const id of ids) {
    const b = w.buildings[id - 1];
    const nx = Math.min(Math.max(x, b.x0 * CELL_SIZE), (b.x1 + 1) * CELL_SIZE);
    const ny = Math.min(Math.max(y, b.y0 * CELL_SIZE), (b.y1 + 1) * CELL_SIZE);
    const d2 = (nx - x) * (nx - x) + (ny - y) * (ny - y);
    const dmg = Math.round(damage * falloff(d2, radius));
    if (dmg <= 0) continue;
    const dealt = ((w.buildingDamage ??= new Map()).get(id) ?? 0) + dmg;
    w.buildingDamage.set(id, dealt);
    if (dealt >= buildingMaxHp(w, id)) collapseBuilding(w, id);
  }
}

/**
 * A building falls (GDD 4.8): its cells become rubble, which blocks movement but no longer blocks
 * sight, and the debris spills one cell onto the lots and sidewalks around it, never onto a street,
 * a base or a structure. Anyone on the rubble is crushed and does not rise.
 */
export function collapseBuilding(w: World, id: number): void {
  const g = w.grid;
  const b = w.buildings[id - 1];
  if (w.collapsed?.includes(id)) return;
  (w.collapsed ??= []).push(id);
  w.buildingDamage?.delete(id);
  const cells: number[] = [];
  for (let y = b.y0; y <= b.y1; y++) {
    for (let x = b.x0; x <= b.x1; x++) {
      const c = g.idx(x, y);
      g.ground[c] = Ground.Lot;
      g.blocked[c] |= Blocked.Rubble;
      cells.push(c);
    }
  }
  for (let y = b.y0 - 1; y <= b.y1 + 1; y++) {
    for (let x = b.x0 - 1; x <= b.x1 + 1; x++) {
      if ((x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) || !g.inBounds(x, y)) continue;
      const c = g.idx(x, y);
      const ground = g.ground[c];
      if (ground !== Ground.Sidewalk && ground !== Ground.Lot && ground !== Ground.Park) continue;
      if (g.structure[c] !== 0 || g.blocked[c] !== Blocked.None) continue;
      const px = (x + 0.5) * CELL_SIZE;
      const py = (y + 0.5) * CELL_SIZE;
      if (w.siteAt(px, py)) continue;
      g.blocked[c] |= Blocked.Rubble;
      cells.push(c);
    }
  }
  const crushed = new Set(cells);
  for (const s of w.soldiers) {
    if (isActiveSoldier(s) && crushed.has(g.cellAt(s.x, s.y))) killSoldier(w, s, false);
  }
  const z = w.zombies;
  for (let s = 0; s < z.highWater; s++) {
    if (z.isAlive(s) && crushed.has(g.cellAt(z.x[s], z.y[s]))) killZombie(w, s, 0);
  }
  const mx = ((b.x0 + b.x1 + 1) / 2) * CELL_SIZE;
  const my = ((b.y0 + b.y1 + 1) / 2) * CELL_SIZE;
  g.stampNoise(mx, my, BUILDING.noise, BUILDING.noiseRadiusM);
  const sr2 = BUILDING.stressRadiusM * BUILDING.stressRadiusM;
  for (const s of w.soldiers) {
    if (isActiveSoldier(s) && (s.x - mx) * (s.x - mx) + (s.y - my) * (s.y - my) <= sr2) addStress(s, BUILDING.stress);
  }
  w.flowDirty = true;
  w.emit({ type: 'building_collapsed', source: id, x: mx, y: my });
}
