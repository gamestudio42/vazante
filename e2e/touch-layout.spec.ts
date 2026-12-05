import { expect, test, type Page } from '@playwright/test';
import { isolateAnalytics, tick, watchErrors } from './helpers.ts';

type Box = { left: number; top: number; right: number; bottom: number; width: number; height: number };

const overlap = (a: Box | null, b: Box | null) =>
  !!a && !!b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

async function box(page: Page, selector: string): Promise<Box | null> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }, selector);
}

async function coarse(page: Page, width: number, height: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await cdp.send('Emulation.setEmulatedMedia', {
    media: 'screen',
    features: [
      { name: 'pointer', value: 'coarse' },
      { name: 'hover', value: 'none' },
    ],
  });
  await page.setViewportSize({ width, height });
}

test.beforeEach(async ({ page }) => isolateAnalytics(page));

test('touch menus, panels and direct control stay tappable', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    localStorage.setItem('vazante.settings', JSON.stringify({ tutorialSeen: true, locale: 'pt-BR', uiScale: 1 }));
  });

  await coarse(page, 863, 360);
  await page.goto('/?seed=3');
  await expect(page.getByRole('button', { name: 'Nova partida' })).toBeVisible({ timeout: 60_000 });
  const menu = await page.evaluate(() => {
    const version = document.querySelector('.menu-version')!.getBoundingClientRect();
    const survival = Array.from(document.querySelectorAll('.menu button')).find((b) => b.textContent?.includes('Sobreviv'))!.getBoundingClientRect();
    return {
      version: { top: version.top, bottom: version.bottom },
      survival: { top: survival.top, bottom: survival.bottom },
    };
  });
  expect(overlap(
    { ...menu.version, left: 0, right: 1, width: 1, height: menu.version.bottom - menu.version.top },
    { ...menu.survival, left: 0, right: 1, width: 1, height: menu.survival.bottom - menu.survival.top },
  )).toBe(false);
  expect(menu.version.top).toBeGreaterThanOrEqual(menu.survival.bottom - 1);

  await page.getByRole('button', { name: 'Nova partida' }).click();
  await expect(page.locator('.briefing h1')).toBeVisible();
  const title = await page.evaluate(() => {
    const h = document.querySelector('.briefing h1')!.getBoundingClientRect();
    return { top: h.top, bottom: h.bottom, text: document.querySelector('.briefing h1')!.textContent, scroll: document.querySelector('.briefing')!.scrollTop };
  });
  expect(title.text).toMatch(/Último Comboio/i);
  expect(title.scroll).toBe(0);
  expect(title.top).toBeGreaterThanOrEqual(0);
  expect(title.bottom).toBeLessThanOrEqual(360);

  await page.getByRole('checkbox', { name: 'Tutorial guiado' }).uncheck();
  await page.getByRole('button', { name: 'Começar' }).click();
  await expect.poll(() => tick(page), { timeout: 20_000 }).toBeGreaterThan(0);
  await page.keyboard.press('Shift');

  await coarse(page, 412, 839);
  await expect(page.getByRole('button', { name: 'Pausar' })).toBeVisible();
  const mini = await box(page, '.minimap .fold-toggle');
  const helpBtn = await box(page, '.cam-dock button[aria-label="Controles"]');
  const build = await box(page, '.build-toggle');
  const menuBtn = await box(page, '.hud-menu');
  const speed = await box(page, '.speed');
  expect(mini && helpBtn && mini.width >= 44 && mini.height >= 44).toBeTruthy();
  expect(overlap(mini, helpBtn)).toBe(false);
  expect(overlap(build, helpBtn)).toBe(false);
  expect(overlap(build, mini)).toBe(false);
  expect(overlap(menuBtn, speed)).toBe(false);
  await expect(page.locator('.topbar .helpkey')).toBeHidden();
  await expect(page.locator('.topbar .band')).toBeHidden();

  await page.getByRole('button', { name: 'Controles' }).click();
  const help = await box(page, '.help');
  const dock = await box(page, '.cam-dock');
  expect(overlap(help, dock)).toBe(false);
  expect(help!.right).toBeLessThanOrEqual(412);
  await page.getByRole('button', { name: 'Controles' }).click();

  await page.getByRole('button', { name: 'Pausar' }).click();
  await expect(page.getByRole('heading', { name: 'Pausado' })).toBeVisible();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', { name: 'Pausado' })).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Pausado' })).toBeVisible();
  await page.keyboard.press('Escape');

  await coarse(page, 863, 360);
  await expect(page.locator('.mission.panel')).toHaveClass(/fold-shut/);
  await expect(page.locator('.squads.panel').first()).toHaveClass(/fold-shut/);
  const left = await box(page, '.leftcol');
  const bottom = await box(page, '.bottomcol');
  expect(overlap(left, bottom)).toBe(false);
  const covered = await page.evaluate(() => {
    const map = document.querySelector('canvas.game')!.getBoundingClientRect();
    const blockers = ['.leftcol', '.bottomcol', '.topbar', '.cam-dock', '.minimap', '.hud-menu'];
    let blocked = 0;
    const step = 24;
    let samples = 0;
    for (let y = map.top + 8; y < map.bottom - 8; y += step) {
      for (let x = map.left + 8; x < map.right - 8; x += step) {
        samples += 1;
        const hit = document.elementFromPoint(x, y);
        if (hit && blockers.some((sel) => hit.closest(sel))) blocked += 1;
      }
    }
    return blocked / samples;
  });
  expect(covered).toBeLessThan(0.5);
  await page.getByRole('button', { name: 'Esquadrões' }).click();
  await page.locator('.squads.panel.fold-open .squad').first().click();
  await expect(page.locator('.selection b')).toHaveText(/Alfa/i);
  const rail = await box(page, '.leftcol');
  const bar = await box(page, '.bottomcol');
  const flyout = await box(page, '.squads.panel.fold-open .fold-body');
  expect(overlap(rail, bar)).toBe(false);
  expect(overlap(flyout, bar)).toBe(false);

  await coarse(page, 834, 1194);
  const ui = await page.evaluate(() => Number(getComputedStyle(document.documentElement).getPropertyValue('--ui')));
  expect(ui).toBeGreaterThanOrEqual(1);

  await coarse(page, 1138, 712);
  await expect(page.locator('.topbar .band')).toBeHidden();
  await expect(page.locator('.topbar .helpkey')).toBeHidden();
  await expect(page.locator('.fold-toggle')).toHaveCount(0);
  const districts = await box(page, '.districts');
  const column = await box(page, '.leftcol');
  const command = await box(page, '.bottomcol');
  expect(districts && column && command).toBeTruthy();
  expect(overlap(column, command)).toBe(false);
  const visibleBottom = Math.min(districts!.bottom, column!.bottom);
  expect(visibleBottom).toBeLessThanOrEqual(command!.top + 1);

  await page.locator('.squad').first().click();
  await expect(page.getByRole('button', { name: 'Assumir controle' })).toBeVisible();
  await expect(page.locator('.cmd.primary kbd')).toBeHidden();
  await page.getByRole('button', { name: 'Assumir controle' }).click();
  await expect.poll(async () => page.locator('.direct-touch button.fire').count()).toBe(1);
  await expect(page.locator('.minimap')).toHaveCount(0);
  const hint = await box(page, '.direct-hint-touch');
  const hp = await box(page, '.direct-hp');
  const fire = await box(page, '.direct-touch button.fire');
  expect(overlap(hint, hp)).toBe(false);
  expect(overlap(fire, hp)).toBe(false);
  expect(hint!.top).toBeGreaterThan(40);
  await coarse(page, 863, 360);
  const shortHp = await box(page, '.direct-hp');
  const shortHint = await box(page, '.direct-hint-touch');
  const shortFire = await box(page, '.direct-touch button.fire');
  expect(overlap(shortHint, shortHp)).toBe(false);
  expect(overlap(shortFire, shortHp)).toBe(false);
  const soldier = await page.evaluate(() => {
    const hintEl = document.querySelector('.direct-hint-touch')!.getBoundingClientRect();
    const cx = innerWidth / 2;
    const cy = innerHeight / 2;
    return hintEl.left < cx && hintEl.right > cx && hintEl.top < cy && hintEl.bottom > cy;
  });
  expect(soldier).toBe(false);

  expect(errors.filter((e) => !e.includes('NotSameOriginAfterDefaultedToSameOriginByCoep'))).toEqual([]);
});
