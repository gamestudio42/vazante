import { expect, test } from '@playwright/test';
import { SOLDIER_STRIDE, SoldierActivity, SoldierCondition, SoldierField } from '@vazante/shared';
import type { GameClient } from '../apps/game/src/client.ts';
import type { GameRenderer } from '../packages/view3d/src/renderer.ts';
import { frame, startGame, stateHash, watchErrors } from './helpers.ts';

type FixtureClient = Pick<GameClient, 'state'> & { update(patch: Partial<GameClient['state']>): void };
type Mode = 'mixed' | 'empty' | 'bitten' | 'reload' | 'healthy' | 'dead';

test('persistent combat status reports living counts, follows urgency and clears without changing the worker', async ({ page }, info) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await startGame(page);
  await page.keyboard.press('Space');
  await expect.poll(async () => (await frame(page)).speed).toBe(0);
  const before = await stateHash(page);
  await page.locator('.squad:not(.vehicle)').first().click();
  const id = await page.evaluate(({ field, condition, activity, stride }) => {
    const { client, view } = (window as unknown as { vazante: { client: FixtureClient; view: GameRenderer } }).vazante;
    const q = client.state.frame!.squads[0];
    const root = window as unknown as { statusFixture?: Mode; refreshStatus?: () => void };
    root.statusFixture = 'mixed';
    const update = client.update.bind(client);
    // Read-only HUD fixtures. Periodic worker frames must not erase the scenario under inspection.
    client.update = patch => {
      if (patch.frame) {
        const f = patch.frame, soldiers = f.soldiers.slice();
        let member = 0;
        for (let o = 0; o < soldiers.length; o += stride) {
          if (soldiers[o + field.Squad] !== q.id) continue;
          soldiers[o + field.Flags] = 0;
          soldiers[o + field.Condition] = root.statusFixture === 'dead' ? condition.Dead : condition.Ok;
          soldiers[o + field.Activity] = activity.Idle;
          soldiers[o + field.Magazine] = 10;
          soldiers[o + field.Ammo] = 40;
          if (member === 0) {
            if (root.statusFixture === 'mixed') soldiers[o + field.Flags] = 1;
            if (root.statusFixture === 'mixed' || root.statusFixture === 'bitten') soldiers[o + field.Condition] = condition.Bitten;
            if (root.statusFixture === 'mixed' || root.statusFixture === 'empty') {
              soldiers[o + field.Ammo] = soldiers[o + field.Magazine] = 0;
            }
            if (root.statusFixture === 'reload') {
              soldiers[o + field.Activity] = activity.Reloading;
              soldiers[o + field.Magazine] = 0;
            }
          }
          if (root.statusFixture === 'mixed' && member === 1) {
            soldiers[o + field.Activity] = activity.Reloading;
            soldiers[o + field.Magazine] = 0;
          }
          if (root.statusFixture === 'mixed' && member === 2) soldiers[o + field.Ammo] = soldiers[o + field.Magazine] = 0;
          member++;
        }
        patch = { ...patch, frame: { ...f, soldiers, squads: f.squads.map(s => s.id === q.id ? { ...s, alive: root.statusFixture === 'dead' ? 0 : 6 } : s) } };
      }
      update(patch);
    };
    root.refreshStatus = () => client.update({ frame: view.latest! });
    root.refreshStatus();
    view.rig.centerOn(q.anchorX, q.anchorY);
    view.rig.span = view.rig.targetSpan = 55;
    return q.id;
  }, { field: SoldierField, condition: SoldierCondition, activity: SoldierActivity, stride: SOLDIER_STRIDE });
  const card = page.locator('.squad:not(.vehicle)').first();
  const tag = page.locator(`.squad-label[data-squad-id="${id}"]`);
  await expect(card.locator('.combat-status')).toHaveText(['Pânico: 1/6', 'Sem munição: 2/6', 'Mordidos: 1/6', 'Recarregando: 1/6']);
  await expect(tag.locator('.combat-status')).toHaveText('Pânico: 1/6');
  await expect(page.locator('.squad:not(.vehicle)').nth(1).locator('.combat-status')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('combat-status.png') });
  await page.setViewportSize({ width: 800, height: 450 });
  await expect(tag).toBeVisible();
  const rect = await tag.boundingBox();
  expect(rect!.x).toBeGreaterThanOrEqual(0);
  expect(rect!.x + rect!.width).toBeLessThanOrEqual(800);
  expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.matches('canvas.game'), { x: rect!.x + rect!.width / 2, y: rect!.y + rect!.height / 2 })).toBe(true);
  await page.screenshot({ path: info.outputPath('combat-status-small.png') });
  for (const [mode, text] of [['empty', 'Sem munição: 1/6'], ['bitten', 'Mordidos: 1/6'], ['reload', 'Recarregando: 1/6']] as const) {
    await page.evaluate(mode => {
      const root = window as unknown as { statusFixture: Mode; refreshStatus: () => void };
      root.statusFixture = mode; root.refreshStatus();
    }, mode);
    await expect(card.locator('.combat-status')).toHaveText([text]);
    await expect(tag.locator('.combat-status')).toHaveText(text);
    expect(await stateHash(page)).toBe(before);
  }
  await page.evaluate(() => {
    const root = window as unknown as { statusFixture: Mode; refreshStatus: () => void };
    root.statusFixture = 'healthy'; root.refreshStatus();
  });
  await expect(card.locator('.combat-status')).toHaveCount(0);
  await expect(tag.locator('.combat-status')).toHaveCount(0);
  await expect(tag).toBeVisible();
  await page.evaluate(() => {
    const root = window as unknown as { statusFixture: Mode; refreshStatus: () => void };
    root.statusFixture = 'dead'; root.refreshStatus();
  });
  await expect(card.locator('.combat-status')).toHaveCount(0);
  await expect(tag).toHaveCount(0);
  expect(await stateHash(page)).toBe(before);
  expect(errors).toEqual([]);
});
