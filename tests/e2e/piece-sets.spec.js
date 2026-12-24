import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function waitApp(page) {
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
}

async function openSettings(page) {
  await page.locator('[data-nav="settings"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'settings');
}

async function allOptionImagesLoaded(page) {
  return page.locator('#settings-pieces .piece-option img').evaluateAll((images) => (
    images.length === 28 && images.every((image) => image.complete && image.naturalWidth > 0)
  ));
}

test('Piezas: selector con los seis juegos nuevos, Monarchy WebP, persistencia, tablero y aviso de licencia', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      if (sessionStorage.getItem('__piece_sets_init')) return;
      localStorage.clear();
      sessionStorage.setItem('__piece_sets_init', '1');
    } catch {}
  });
  await page.goto('/');
  await waitApp(page);
  await openSettings(page);

  const options = page.locator('#settings-pieces .piece-option');
  await expect(options).toHaveCount(14);
  await expect(options.locator('span')).toHaveText([
    'Mérida', 'Clásicas', 'Modernas', 'RhosGFX', 'Firi', 'Spatial', 'Kiwen Suwi', 'MPchess',
    'Tatiana', 'Staunty', 'Monarchy', 'Governor', 'Gioco', 'Fresca',
  ]);
  await expect.poll(() => allOptionImagesLoaded(page)).toBe(true);

  const monarchy = page.locator('[data-pieces="monarchy"]');
  await expect(monarchy.locator('img').first()).toHaveAttribute('src', /assets\/pieces\/monarchy\/wN\.webp$/);
  await monarchy.click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.settings.v1') ?? '{}').pieceSet)).toBe('monarchy');
  await expect.poll(async () => page.locator('#settings-preview .cb-piece[data-piece="wN"]').first().evaluate((image) => ({
    src: image.getAttribute('src') ?? '',
    loaded: image.complete && image.naturalWidth > 0,
  }))).toMatchObject({ loaded: true });
  expect(await page.locator('#settings-preview .cb-piece[data-piece="wN"]').first().getAttribute('src')).toContain('/assets/pieces/monarchy/wN.webp');

  await page.reload();
  await waitApp(page);
  await openSettings(page);
  await expect(page.locator('[data-pieces="monarchy"]')).toHaveClass(/is-active/);
  await expect.poll(() => page.locator('#settings-preview .cb-piece[data-piece="wN"]').first().evaluate((image) => ({
    src: image.getAttribute('src') ?? '',
    loaded: image.complete && image.naturalWidth > 0,
  }))).toMatchObject({ loaded: true });

  await page.locator('#settings-licenses').click();
  const license = page.locator('.modal');
  await expect(license).toContainText('CC BY-NC-SA 4.0');
  await expect(license).toContainText('Governor (AGPLv3+)');
  await license.locator('.modal-close').click();

  await page.locator('[data-pieces="governor"]').click();
  await expect.poll(async () => page.locator('#settings-preview .cb-piece[data-piece="wN"]').first().getAttribute('src')).toContain('/assets/pieces/governor/wN.svg');
  await page.locator('[data-pieces="monarchy"]').click();

  await page.locator('[data-nav="home"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'home');
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  const boardKnight = page.locator('#game-board .cb-piece[data-piece="wN"]').first();
  await expect(boardKnight).toHaveAttribute('src', /assets\/pieces\/monarchy\/wN\.webp$/);
  await expect.poll(() => boardKnight.evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true);
});
