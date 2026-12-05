import { describe, expect, it } from 'vitest';
import { Blocked, CELL_SIZE, Ground, MORTAR, SoldierCondition, TICK_HZ, ZombieKind, ZombieState } from '@vazante/shared';
import { SimulationEngine, buildingMaxHp, newSupport } from '../src/index.ts';
import { addSquad, fieldEngine } from './helpers.ts';

const c = (cell: number) => (cell + 0.5) * CELL_SIZE;
const DELAY = MORTAR.delayS * TICK_HZ;
/** Long enough for every shell of a salvo to land. */
const SALVO = DELAY + Math.ceil(MORTAR.shells * MORTAR.spacingS * TICK_HZ) + 1;

function withSupport(cells = 64): SimulationEngine {
  const e = fieldEngine(1, cells);
  e.world.support = newSupport();
  return e;
}

function rejections(e: SimulationEngine): (string | undefined)[] {
  return e.frame(false).events.filter((x) => x.type === 'command_rejected').map((x) => x.reason);
}

/** A building of w×h cells and `height` metres with its top-left cell at (x0, y0), on a sidewalk ring. */
function addBuilding(e: SimulationEngine, x0: number, y0: number, wCells: number, hCells: number, height: number): number {
  const w = e.world;
  const id = w.buildings.length + 1;
  w.buildings.push({ id, x0, y0, x1: x0 + wCells - 1, y1: y0 + hCells - 1, height });
  for (let y = y0 - 1; y <= y0 + hCells; y++) {
    for (let x = x0 - 1; x <= x0 + wCells; x++) {
      const i = w.grid.idx(x, y);
      const inside = x >= x0 && x < x0 + wCells && y >= y0 && y < y0 + hCells;
      w.grid.ground[i] = inside ? Ground.Building : Ground.Sidewalk;
      if (inside) w.grid.buildingId[i] = id;
    }
  }
  return id;
}

describe('fire support', () => {
  it('rejects calls without a section, while it reloads, off the map and once it is empty', () => {
    const bare = fieldEngine(1, 32);
    bare.enqueue({ type: 'fire_support', at: { x: 10, y: 10 } });
    bare.tick();
    expect(rejections(bare)).toEqual(['no_support']);

    const e = withSupport(32);
    e.enqueue({ type: 'fire_support', at: { x: -5, y: 10 } });
    e.enqueue({ type: 'fire_support', at: { x: 40, y: 40 } });
    e.enqueue({ type: 'fire_support', at: { x: 40, y: 40 } });
    e.tick();
    expect(rejections(e)).toEqual(['out_of_bounds', 'support_cooldown']);
    expect(e.world.support!.salvos).toBe(MORTAR.salvos - 1);

    e.world.support!.salvos = 0;
    e.world.support!.readyAt = 0;
    e.enqueue({ type: 'fire_support', at: { x: 40, y: 40 } });
    e.tick();
    expect(rejections(e)).toEqual(['support_empty']);
  });

  it('lands the salvo after the delay and kills the horde at the aim point', () => {
    const e = withSupport();
    const w = e.world;
    const slots: number[] = [];
    for (let i = 0; i < 6; i++) slots.push(w.zombies.spawn(c(30) + (i % 3), c(30) + Math.floor(i / 3), ZombieKind.Common, ZombieState.Wandering));
    e.enqueue({ type: 'fire_support', at: { x: c(30), y: c(30) } });
    e.tick();
    const called = e.frame(false);
    expect(called.events.find((x) => x.type === 'support_called')).toMatchObject({ value: DELAY, reason: undefined });
    expect(called.support!.shells).toHaveLength(MORTAR.shells);
    expect(called.support!.readyIn).toBeGreaterThan(0);
    e.runTicks(DELAY - 2);
    expect(slots.every((s) => w.zombies.isAlive(s))).toBe(true);
    e.runTicks(SALVO - DELAY + 1);
    const impacts = e.frame(false).events.filter((x) => x.type === 'shell_impact');
    expect(impacts).toHaveLength(MORTAR.shells);
    for (const i of impacts) expect((i.x! - c(30)) ** 2 + (i.y! - c(30)) ** 2).toBeLessThanOrEqual(MORTAR.scatterM ** 2 + 1e-6);
    expect(slots.filter((s) => w.zombies.isAlive(s)).length).toBeLessThan(2);
    expect(w.support!.shells).toEqual([]);
  });

  it('flags danger close, and soldiers it kills stay dead', () => {
    const e = withSupport();
    const w = e.world;
    const q = addSquad(e, 'slice', c(30), c(30));
    e.enqueue({ type: 'fire_support', at: { x: c(30), y: c(30) } });
    e.tick();
    expect(e.frame(false).events.find((x) => x.type === 'support_called')?.reason).toBe('danger_close');
    e.runTicks(SALVO);
    const dead = q.members.map((id) => w.soldier(id)!).filter((s) => s.condition === SoldierCondition.Dead);
    expect(dead.length).toBeGreaterThan(0);
    for (const s of dead) expect(s.riseAt).toBe(-1);
  });

  it('brings a small building down into rubble that opens the sight line and blocks the sidewalk', () => {
    const e = withSupport();
    const w = e.world;
    const id = addBuilding(e, 30, 30, 2, 2, 6);
    // A zombie on the sidewalk beside it, and the street beyond the sidewalk.
    const z = w.zombies.spawn(c(29), c(30), ZombieKind.Brute, ZombieState.Wandering);
    w.zombies.hp[z] = 100_000;
    const street = w.grid.idx(28, 30);
    w.grid.ground[street] = Ground.Street;
    expect(w.grid.lineOfSight(c(27), c(30.5), c(34), c(30.5))).toBe(false);
    const hp = buildingMaxHp(w, id);
    expect(hp).toBe(2 * 2 * 6 * 6);
    let salvos = 0;
    while (!w.collapsed?.includes(id) && salvos < MORTAR.salvos) {
      w.support!.readyAt = 0;
      e.enqueue({ type: 'fire_support', at: { x: c(31), y: c(31) } });
      // Keep the zombie on its sidewalk cell (it would wander off) until the debris lands.
      for (let t = 0; t < SALVO; t++) {
        if (w.zombies.isAlive(z)) {
          w.zombies.x[z] = c(29);
          w.zombies.y[z] = c(30);
        }
        e.tick();
      }
      salvos++;
    }
    expect(w.collapsed).toEqual([id]);
    expect(e.frame(false).collapsed).toEqual([id]);
    for (let y = 30; y <= 31; y++) {
      for (let x = 30; x <= 31; x++) {
        const i = w.grid.idx(x, y);
        expect(w.grid.ground[i]).toBe(Ground.Lot);
        expect(w.grid.blocked[i] & Blocked.Rubble).toBe(Blocked.Rubble);
      }
    }
    expect(w.grid.blocked[w.grid.idx(29, 30)] & Blocked.Rubble).toBe(Blocked.Rubble);
    expect(w.grid.blocked[street]).toBe(Blocked.None);
    expect(w.zombies.isAlive(z)).toBe(false);
    expect(w.grid.lineOfSight(c(27), c(30.5), c(34), c(30.5))).toBe(true);
    expect(w.buildingDamage?.has(id)).toBe(false);
  });

  it('a salvo in flight and a collapsed building survive save and load', () => {
    const e = withSupport();
    const id = addBuilding(e, 30, 30, 2, 2, 6);
    e.world.buildingDamage = new Map([[id, buildingMaxHp(e.world, id) - 1]]);
    e.enqueue({ type: 'fire_support', at: { x: c(31), y: c(31) } });
    e.runTicks(DELAY - 1);
    const saved = e.save();
    const loaded = SimulationEngine.load(saved);
    loaded.world.speed = 1;
    e.runTicks(SALVO);
    loaded.runTicks(SALVO);
    expect(e.world.collapsed).toEqual([id]);
    expect(loaded.hashState()).toBe(e.hashState());
  });
});
