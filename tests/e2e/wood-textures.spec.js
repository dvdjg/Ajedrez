import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function waitApp(page) {
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
}

async function openSettings(page) {
  await page.locator('[data-nav="settings"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'settings');
}

async function previewBackgrounds(page) {
  return page.evaluate(() => {
    const light = document.querySelector('#settings-preview .cb-square.light');
    const dark = document.querySelector('#settings-preview .cb-square.dark');
    return {
      light: light ? getComputedStyle(light).backgroundImage : '',
      dark: dark ? getComputedStyle(dark).backgroundImage : '',
      lightSize: light ? getComputedStyle(light).backgroundSize : '',
    };
  });
}

test('Texturas de madera: se eligen por color, se previsualizan, persisten y llegan al tablero y al editor', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      if (sessionStorage.getItem('__wood_textures_init')) return;
      localStorage.clear();
      sessionStorage.setItem('__wood_textures_init', '1');
    } catch {}
  });
  await page.goto('/');
  await waitApp(page);
  await openSettings(page);

  const lightSelect = page.locator('#settings-wood-light');
  const darkSelect = page.locator('#settings-wood-dark');
  const grainSelect = page.locator('#settings-wood-grain');
  await expect(page.locator('#settings-wood-textures')).toBeVisible();
  await expect(lightSelect.locator('option')).toHaveText(['Ninguna', 'Roble', 'Nogal', 'Cerezo', 'Arce', 'Pino', 'Ébano']);
  await expect(darkSelect.locator('option')).toHaveText(['Ninguna', 'Roble', 'Nogal', 'Cerezo', 'Arce', 'Pino', 'Ébano']);
  await expect(grainSelect.locator('option')).toHaveText(['Horizontal', 'Vertical']);
  await expect(grainSelect).toHaveValue('horizontal');
  expect(await previewBackgrounds(page)).toMatchObject({ light: 'none', dark: 'none' });

  await lightSelect.selectOption('arce');
  await darkSelect.selectOption('nogal');
  const stored = await page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem('ajedrez.settings.v1') ?? '{}');
    return { woodLight: settings.woodLight, woodDark: settings.woodDark, woodGrain: settings.woodGrain };
  });
  expect(stored).toEqual({ woodLight: 'arce', woodDark: 'nogal', woodGrain: 'horizontal' });
  await expect.poll(async () => (await previewBackgrounds(page)).light).toContain('assets/textures/wood/arce.svg');
  await expect.poll(async () => (await previewBackgrounds(page)).dark).toContain('assets/textures/wood/nogal.svg');
  const preview = await previewBackgrounds(page);
  expect(preview.lightSize).toBe('800% 800%');

  await grainSelect.selectOption('vertical');
  await expect.poll(async () => (await previewBackgrounds(page)).light).toContain('assets/textures/wood/arce-vertical.svg');
  await expect.poll(async () => (await previewBackgrounds(page)).dark).toContain('assets/textures/wood/nogal-vertical.svg');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.settings.v1') ?? '{}').woodGrain)).toBe('vertical');

  await page.locator('[data-nav="home"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'home');
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  const gameStyles = await page.evaluate(() => {
    const light = document.querySelector('#game-board .cb-square.light');
    const dark = document.querySelector('#game-board .cb-square.dark');
    const a1 = document.querySelector('#game-board .cb-square[data-square="a1"]');
    const b1 = document.querySelector('#game-board .cb-square[data-square="b1"]');
    return {
      light: getComputedStyle(light).backgroundImage,
      dark: getComputedStyle(dark).backgroundImage,
      a1: getComputedStyle(a1).backgroundPosition,
      b1: getComputedStyle(b1).backgroundPosition,
    };
  });
  expect(gameStyles.light).toContain('assets/textures/wood/arce-vertical.svg');
  expect(gameStyles.dark).toContain('assets/textures/wood/nogal-vertical.svg');
  expect(gameStyles.a1).not.toBe(gameStyles.b1);

  await openSettings(page);
  await page.locator('#settings-wood-light').selectOption('none');
  await expect.poll(async () => (await previewBackgrounds(page)).light).toBe('none');
  await expect.poll(async () => (await previewBackgrounds(page)).dark).toContain('assets/textures/wood/nogal-vertical.svg');

  await page.reload();
  await waitApp(page);
  await openSettings(page);
  await expect(page.locator('#settings-wood-light')).toHaveValue('none');
  await expect(page.locator('#settings-wood-dark')).toHaveValue('nogal');
  await expect(page.locator('#settings-wood-grain')).toHaveValue('vertical');
  await expect.poll(async () => (await previewBackgrounds(page)).dark).toContain('assets/textures/wood/nogal-vertical.svg');

  await page.locator('[data-nav="home"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'home');
  await page.locator('#home-open-editor').click();
  const modal = page.locator('.modal-board-editor');
  await expect(modal).toBeVisible();
  const editorStyles = await page.evaluate(() => ({
    light: getComputedStyle(document.querySelector('.editor-square.light')).backgroundImage,
    dark: getComputedStyle(document.querySelector('.editor-square.dark')).backgroundImage,
  }));
  expect(editorStyles.light).toBe('none');
  expect(editorStyles.dark).toContain('assets/textures/wood/nogal-vertical.svg');
});
