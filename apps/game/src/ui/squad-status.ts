import { SOLDIER_STRIDE, SoldierActivity, SoldierCondition, SoldierField, type Frame } from '@vazante/shared';
import { t } from '../i18n.ts';

/** Display priority only; these are observations, never orders or new combat rules. */
export const COMBAT_STATUS = ['panic', 'empty', 'bitten', 'reload'] as const;
export type CombatStatusKind = typeof COMBAT_STATUS[number];
export interface CombatStatus { kind: CombatStatusKind; count: number; total: number }

/** One pass over living soldiers. Ammo includes the magazine, as defined by the worker protocol. */
export function squadCombatStatuses(frame: Frame): Map<number, CombatStatus[]> {
  const counts = new Map(frame.squads.filter(q => q.alive > 0).map(q => [q.id,
    { total: 0, panic: 0, empty: 0, bitten: 0, reload: 0 }]));
  const s = frame.soldiers;
  for (let o = 0; o < s.length; o += SOLDIER_STRIDE) {
    const condition = s[o + SoldierField.Condition];
    if (condition !== SoldierCondition.Ok && condition !== SoldierCondition.Bitten) continue;
    const count = counts.get(s[o + SoldierField.Squad]);
    if (!count) continue;
    count.total++;
    if (s[o + SoldierField.Flags] & 1) count.panic++;
    if (s[o + SoldierField.Ammo] === 0) count.empty++;
    if (condition === SoldierCondition.Bitten) count.bitten++;
    if (s[o + SoldierField.Activity] === SoldierActivity.Reloading) count.reload++;
  }
  return new Map(Array.from(counts, ([id, count]) => [id, COMBAT_STATUS
    .filter(kind => count[kind] > 0)
    .map(kind => ({ kind, count: count[kind], total: count.total }))]));
}

export function combatStatusText(status: CombatStatus): string {
  return t(`squad.status.${status.kind}`).replace('{n}', String(status.count)).replace('{total}', String(status.total));
}
