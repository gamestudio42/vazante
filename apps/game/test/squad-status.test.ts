import { afterEach, expect, test } from 'vitest';
import { SimulationEngine } from '@vazante/simulation';
import { SOLDIER_STRIDE, SoldierActivity, SoldierCondition, SoldierField } from '@vazante/shared';
import { LOCALES, setLocale } from '../src/i18n.ts';
import { combatStatusText, squadCombatStatuses } from '../src/ui/squad-status.ts';

afterEach(() => setLocale('pt-BR'));
const fixture = () => {
  const engine = SimulationEngine.create(1), frame = engine.frame();
  const id = frame.squads[0].id;
  const offsets: number[] = [];
  for (let i = 0; i < frame.soldiers.length; i += SOLDIER_STRIDE) if (frame.soldiers[i + SoldierField.Squad] === id) offsets.push(i);
  return { engine, frame, id, offsets };
};

test('a healthy squad has no warning, and an empty magazine with reserve ammo is not out of ammo', () => {
  const { frame, id, offsets: [a, b] } = fixture();
  expect(squadCombatStatuses(frame).get(id)).toEqual([]);
  frame.soldiers[a + SoldierField.Magazine] = 0;
  frame.soldiers[a + SoldierField.Ammo] = 30;
  frame.soldiers[a + SoldierField.Activity] = SoldierActivity.Reloading;
  frame.soldiers[b + SoldierField.Magazine] = 5;
  frame.soldiers[b + SoldierField.Ammo] = 5;
  expect(squadCombatStatuses(frame).get(id)).toEqual([{ kind: 'reload', count: 1, total: 6 }]);
  frame.soldiers[b + SoldierField.Magazine] = 0;
  frame.soldiers[b + SoldierField.Ammo] = 0;
  expect(squadCombatStatuses(frame).get(id)).toEqual([
    { kind: 'empty', count: 1, total: 6 }, { kind: 'reload', count: 1, total: 6 },
  ]);
});

test('concurrent conditions count independently and urgency is stable without leaking into another squad', () => {
  const { frame, id, offsets: [a, b] } = fixture();
  frame.soldiers[a + SoldierField.Flags] = 1;
  frame.soldiers[a + SoldierField.Condition] = SoldierCondition.Bitten;
  frame.soldiers[a + SoldierField.Ammo] = 0;
  frame.soldiers[b + SoldierField.Activity] = SoldierActivity.Reloading;
  frame.soldiers[b + SoldierField.Flags] = 2; // Cover is not panic.
  const before = frame.soldiers.slice();
  expect(squadCombatStatuses(frame).get(id)).toEqual([
    { kind: 'panic', count: 1, total: 6 }, { kind: 'empty', count: 1, total: 6 },
    { kind: 'bitten', count: 1, total: 6 }, { kind: 'reload', count: 1, total: 6 },
  ]);
  expect(squadCombatStatuses(frame).get(frame.squads[1].id)).toEqual([]);
  expect(frame.soldiers).toEqual(before);
});

test('dead and turned soldiers do not contribute to warnings or living denominators', () => {
  const { frame, id, offsets: [a, b, c] } = fixture();
  for (const [offset, condition] of [[a, SoldierCondition.Dead], [b, SoldierCondition.Turned]]) {
    frame.soldiers[offset + SoldierField.Condition] = condition;
    frame.soldiers[offset + SoldierField.Flags] = 1;
    frame.soldiers[offset + SoldierField.Ammo] = 0;
    frame.soldiers[offset + SoldierField.Activity] = SoldierActivity.Reloading;
  }
  frame.squads[0].alive = 4;
  frame.soldiers[c + SoldierField.Condition] = SoldierCondition.Bitten;
  expect(squadCombatStatuses(frame).get(id)).toEqual([{ kind: 'bitten', count: 1, total: 4 }]);
  frame.squads[0].alive = 0;
  expect(squadCombatStatuses(frame).has(id)).toBe(false);
});

test('the real worker frame starts and clears a reload without presentation changing the world hash', () => {
  const { engine, id } = fixture();
  const soldier = engine.world.soldiers.find(s => s.squad === id)!;
  soldier.mag = 0;
  soldier.ammo = 30;
  soldier.reloadT = 2;
  engine.tick();
  const before = engine.hashState();
  expect(squadCombatStatuses(engine.frame()).get(id)).toEqual([{ kind: 'reload', count: 1, total: 6 }]);
  expect(engine.hashState()).toBe(before);
  engine.tick();
  expect(squadCombatStatuses(engine.frame()).get(id)).toEqual([]);
});

test('every supported locale names each status with its living-soldier count', () => {
  const translations = ['Pânico', 'Panic', 'Pánico', 'Panique', 'Panik'];
  for (const [i, locale] of LOCALES.entries()) {
    setLocale(locale);
    expect(combatStatusText({ kind: 'panic', count: 1, total: 4 })).toContain(translations[i]);
    for (const kind of ['panic', 'empty', 'bitten', 'reload'] as const) {
      const text = combatStatusText({ kind, count: 1, total: 4 });
      expect(text).toContain('1/4');
      expect(text).not.toMatch(/squad\.status|\{n\}|\{total\}/);
    }
  }
});
