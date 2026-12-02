import { expect, test } from '@playwright/test';
import type { GameClient } from '../apps/game/src/client.ts';
import type { GameRenderer } from '../packages/view3d/src/renderer.ts';
import { frame, startGame, stateHash, watchErrors } from './helpers.ts';

test('selected orders locate the current destination and clear after hold', async ({ page }, info) => {
  const errors = watchErrors(page);
  await startGame(page);
  await page.locator('.squad:not(.vehicle)').first().click();
  await page.evaluate(() => {
    const { client } = (window as unknown as { vazante: { client: GameClient } }).vazante;
    const q = client.state.frame!.squads[0];
    client.send({ type: 'move', squads: [q.id], to: { x: q.anchorX + 32, y: q.anchorY } });
    client.send({ type: 'move', squads: [q.id], to: { x: q.anchorX + 40, y: q.anchorY }, queue: true });
  });
  const button = page.locator('.order-destination');
  await expect(button).toContainText('1 na fila');
  await page.keyboard.press('Space');
  await expect.poll(async () => (await frame(page)).speed).toBe(0);
  const hash = await stateHash(page);
  await button.click();
  await expect(button).toContainText('Destino:');
  expect(await page.evaluate(() => {
    const { client, view } = (window as unknown as { vazante: { client: GameClient; view: GameRenderer } }).vazante;
    const order = client.state.frame!.squads[0].order;
    return order.kind === 'move' && view.rig.focusX === order.to.x && view.rig.focusY === order.to.y;
  })).toBe(true);
  expect(await stateHash(page)).toBe(hash);
  await page.screenshot({ path: info.outputPath('order-destination.png') });
  await page.setViewportSize({ width: 800, height: 450 });
  await expect(button).toBeInViewport();
  expect(await button.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('order-destination-small.png') });
  await page.evaluate(() => {
    const { client } = (window as unknown as { vazante: { client: GameClient } }).vazante;
    const q = client.state.frame!.squads[0];
    // Locating an order leaves selection and the authoritative destination intact.
    if (!client.state.selected.includes(q.id) || q.order.kind !== 'move') throw new Error('Selection or order changed');
    client.send({ type: 'hold', squads: [q.id] });
    client.send({ type: 'set_speed', speed: 1 });
  });
  await expect(button).toHaveCount(0);
  expect(errors).toEqual([]);
});
