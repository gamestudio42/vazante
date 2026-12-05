import { BLOATER, SCREAMER, TICK_HZ, ZombieKind, ZombieState } from '@vazante/shared';
import { isActiveSoldier, type World } from '../world.ts';
import { explode } from './explosion.ts';

/**
 * Every zombie death goes through here: the kill count, the event (value = kind, so the view can
 * leave the right corpse) and the Inchado burst, which can chain into other Inchados.
 */
export function killZombie(w: World, slot: number, source: number): void {
  const z = w.zombies;
  const x = z.x[slot];
  const y = z.y[slot];
  const kind = z.kind[slot];
  z.kill(slot);
  w.stats.zombiesKilled++;
  if (source) {
    const s = w.soldier(source);
    if (s) s.kills = (s.kills ?? 0) + 1;
  }
  w.emit({ type: 'zombie_killed', source, target: slot, x, y, value: kind });
  if (kind === ZombieKind.Bloater) burst(w, x, y);
}

function burst(w: World, x: number, y: number): void {
  w.emit({ type: 'zombie_burst', x, y });
  explode(w, x, y, BLOATER);
}

/**
 * Gritadores that have a soldier in sight scream every SCREAMER.everyS seconds (staggered by slot,
 * so no per-zombie timer is stored): the noise turns every wanderer within earshot into a chaser.
 */
export function stepInfected(w: World): void {
  const z = w.zombies;
  const period = SCREAMER.everyS * TICK_HZ;
  const r2 = SCREAMER.sightM * SCREAMER.sightM;
  for (let s = 0; s < z.highWater; s++) {
    if (!z.isAlive(s) || z.kind[s] !== ZombieKind.Screamer || (w.tick + s) % period !== 0) continue;
    if (z.state[s] === ZombieState.Wandering) continue;
    const x = z.x[s];
    const y = z.y[s];
    if (!w.soldiers.some((q) => isActiveSoldier(q) && (q.x - x) * (q.x - x) + (q.y - y) * (q.y - y) <= r2)) continue;
    w.grid.stampNoise(x, y, SCREAMER.noise, SCREAMER.radiusM);
    w.emit({ type: 'zombie_scream', source: s, x, y });
  }
}
