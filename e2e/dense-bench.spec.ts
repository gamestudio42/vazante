import { expect, test } from '@playwright/test';
import { isolateAnalytics, watchErrors, frame, stateHash } from './helpers.ts';
import type { FrameBenchResult } from '../apps/game/src/bench.ts';
import type { GameClient } from '../apps/game/src/client.ts';
import type { GameRenderer } from '../packages/view3d/src/renderer.ts';

test('dense benchmark uses worker agents and never approves software or short samples', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await isolateAnalytics(page);
  await page.goto('/?bench=dense&seconds=3');
  await page.waitForFunction(() => !!(window as unknown as { vazanteBench?: unknown }).vazanteBench, undefined, { timeout: 150_000 });
  const result = await page.evaluate(() => (window as unknown as { vazanteBench: FrameBenchResult }).vazanteBench);
  expect(result.zombies).toBe(6000);
  expect(result.seed).toBe(1);
  expect(result.dense?.minVisible).toBeGreaterThanOrEqual(5000);
  expect(result.dense?.status).toBe('invalid');
  expect(result.dense?.reasons).toContain('sample-too-short');
  expect(result.dense?.reasons).toContain('hardware-gpu-unverified');
  await page.evaluate(() => (window as unknown as { vazante: { client: GameClient } }).vazante.client.send({ type: 'set_speed', speed: 0 }));
  await expect.poll(async () => (await frame(page)).speed, { timeout: 30000 }).toBe(0);
  const hash = await stateHash(page);
  const counts = await page.evaluate(async () => {
    const view = (window as unknown as { vazante: { view: GameRenderer } }).vazante.view;
    view.measureAgents = true;
    view.rig.centerOn(0, 0);
    view.rig.span = view.rig.targetSpan = 30;
    await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    return { ...view.agentCounts };
  });
  expect(counts.onScreen).toBeLessThan(5000);
  expect(await stateHash(page)).toBe(hash);
  expect(errors).toEqual([]);
});
