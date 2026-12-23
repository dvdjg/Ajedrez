import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function waitApp(page) {
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
}

test('Aprender: Recorrido permite línea principal, ramas en profundidad o en anchura', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await page.locator('#card-catalog').click();
  await page.locator('[data-catalog-category="clasicas"]').click();
  const select = page.locator('#catalog-traversal');
  await expect(select).toBeVisible();
  await expect(select.locator('option')).toHaveCount(3);
  await expect(select).toHaveValue('depth');

  const run = async (mode) => {
    await select.selectOption(mode);
    await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.catalog.traversalMode)).toBe(mode);
    return page.evaluate(async () => {
      const view = window.ajedrezApp.views.catalog;
      window.__texts = [];
      window.ajedrezApp.speak = async (text) => { window.__texts.push(String(text ?? '')); return true; };
      view.wait = () => Promise.resolve();
      view.selectItem('espanola');
      view.playing = true;
      view.playToken += 1;
      await view.runPlayback(view.playToken);
      return window.__texts;
    });
  };

  const main = await run('main');
  expect(main.some((text) => text.includes('Juegan las blancas: Alfil a b5.'))).toBe(true);
  expect(main.some((text) => text.includes('Aquí hay 2 alternativas.'))).toBe(false);
  expect(main.some((text) => text.startsWith('Con las negras, lo más jugado'))).toBe(false);

  const depth = await run('depth');
  expect(depth.some((text) => text.includes('Aquí hay 2 alternativas.'))).toBe(true);
  expect(depth.some((text) => text.startsWith('Con las negras, lo más jugado es Peón a a6. Después,'))).toBe(true);

  const breadth = await run('breadth');
  expect(breadth.some((text) => text.includes('Aquí hay 2 alternativas.'))).toBe(true);
  expect(breadth.some((text) => text === 'Con las negras, lo más jugado es Peón a a6.')).toBe(true);
  expect(breadth.some((text) => text.includes('Después, las blancas seguirían'))).toBe(false);

  // El selector sigue disponible y cambia el modo durante la reproducción.
  await page.evaluate(() => {
    const view = window.ajedrezApp.views.catalog;
    window.__resolveSpeech = null;
    window.ajedrezApp.speak = () => new Promise((resolve) => { window.__resolveSpeech = resolve; });
    view.selectItem('espanola');
    view.playing = true;
    view.playToken += 1;
    view.runPlayback(view.playToken);
  });
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.catalog.playing)).toBe(true);
  await expect(select).toBeEnabled();
  await select.selectOption('main');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.catalog.traversalMode)).toBe('main');
  await page.evaluate(() => {
    window.ajedrezApp.views.catalog.pause();
    window.__resolveSpeech?.(true);
  });
});

test('Zoom de página: control en cabecera y ajustes, persiste y no desborda', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await waitApp(page);
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.reload();
  await waitApp(page);
  const headerZoom = page.locator('#header-page-zoom');
  await expect(headerZoom).toBeVisible();
  await expect(headerZoom).toHaveValue('100');
  await expect(headerZoom.locator('option')).toHaveCount(6);
  expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).zoom))).toBeCloseTo(1, 2);

  await headerZoom.selectOption('125');
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.pageZoom)).toBe('125');
  expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).zoom))).toBeCloseTo(1.25, 2);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.settings.v1')).pageZoom)).toBe('125');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);

  await page.locator('.bottom-nav [data-nav="settings"]').click();
  const settingsZoom = page.locator('#settings-page-zoom');
  await expect(settingsZoom).toBeVisible();
  await expect(settingsZoom).toHaveValue('125');
  await settingsZoom.selectOption('150');
  await expect(headerZoom).toHaveValue('150');
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.pageZoom)).toBe('150');
  expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).zoom))).toBeCloseTo(1.5, 2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  const headerBounds = await page.locator('.app-header').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { right: r.right, width: innerWidth, top: r.top };
  });
  expect(headerBounds.right).toBeLessThanOrEqual(headerBounds.width + 1);
  expect(headerBounds.top).toBeLessThanOrEqual(1);

  await page.reload();
  await waitApp(page);
  await expect(page.locator('#header-page-zoom')).toHaveValue('150');
  expect(await page.evaluate(() => document.documentElement.dataset.pageZoom)).toBe('150');
  await page.setViewportSize({ width: 1280, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  await page.locator('#header-page-zoom').selectOption('80');
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.pageZoom)).toBe('80');
  expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).zoom))).toBeCloseTo(0.8, 2);
});
