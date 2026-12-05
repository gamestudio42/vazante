import { MORTAR, TICK_HZ, type Vec2 } from '@vazante/shared';
import type { Support } from '../entities.ts';
import { isActiveSoldier, type World } from '../world.ts';
import { explode } from './explosion.ts';

/** A full mortar section, as every scenario starts with. */
export function newSupport(salvos: number = MORTAR.salvos): Support {
  return { salvos, maxSalvos: salvos, readyAt: 0, shells: [] };
}

/** True when an active soldier stands inside the danger-close radius of a point. */
export function dangerClose(w: World, x: number, y: number): boolean {
  const r2 = MORTAR.dangerCloseM * MORTAR.dangerCloseM;
  return w.soldiers.some((s) => isActiveSoldier(s) && (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y) <= r2);
}

/**
 * Call a salvo on a point. Rejected without a section, without salvos, while the section is still
 * laying the last one, or off the map. Danger close is accepted, and flagged on the event.
 */
export function callSupport(w: World, at: Vec2): string | null {
  const sup = w.support;
  if (!sup) return 'no_support';
  if (sup.salvos <= 0) return 'support_empty';
  if (w.tick < sup.readyAt) return 'support_cooldown';
  if (!(at.x >= 0 && at.y >= 0 && at.x < w.grid.widthM && at.y < w.grid.heightM)) return 'out_of_bounds';
  sup.salvos--;
  sup.readyAt = w.tick + MORTAR.cooldownS * TICK_HZ;
  const first = w.tick + MORTAR.delayS * TICK_HZ;
  for (let i = 0; i < MORTAR.shells; i++) {
    // Scatter inside a disc, by rejection (no trigonometry in the simulation).
    let dx = 0;
    let dy = 0;
    do {
      dx = w.rng.range(-1, 1);
      dy = w.rng.range(-1, 1);
    } while (dx * dx + dy * dy > 1);
    const x = Math.min(w.grid.widthM - 0.01, Math.max(0, at.x + dx * MORTAR.scatterM));
    const y = Math.min(w.grid.heightM - 0.01, Math.max(0, at.y + dy * MORTAR.scatterM));
    sup.shells.push({ x, y, at: first + Math.round(i * MORTAR.spacingS * TICK_HZ) });
  }
  w.emit({ type: 'support_called', x: at.x, y: at.y, value: first - w.tick, reason: dangerClose(w, at.x, at.y) ? 'danger_close' : undefined });
  return null;
}

/** Land the shells due this tick, in the order they were called. */
export function stepSupport(w: World): void {
  const sup = w.support;
  if (!sup || sup.shells.length === 0) return;
  const due = sup.shells.filter((s) => s.at <= w.tick);
  if (due.length === 0) return;
  sup.shells = sup.shells.filter((s) => s.at > w.tick);
  for (const s of due) {
    w.emit({ type: 'shell_impact', x: s.x, y: s.y });
    explode(w, s.x, s.y, MORTAR);
  }
}
