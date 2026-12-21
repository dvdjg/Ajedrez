import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function waitApp(page) {
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
}

async function freshGame(page, options = { mode: 'engine', color: 'w' }) {
  await page.evaluate((opts) => window.ajedrezApp.startGame(opts), options);
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
}

async function diamondState(page) {
  return page.evaluate(() => ({
    diamond: window.ajedrezApp.views.game.game.diamond,
    reason: window.ajedrezApp.views.game.game.diamondLossReason,
  }));
}

test('Partida Diamante: se conserva limpia, se pierde con ayudas y se distingue en la biblioteca', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await expect(page.locator('#game-diamond-badge')).toContainText('Partida Diamante');
  await expect(page.locator('#game-diamond-help')).toContainText('Sin ayudas');

  // Cambiar el nivel durante la partida pierde el premio y actualiza la cabecera.
  await page.locator('#game-level-select').selectOption('avanzado');
  await expect(page.locator('#game-level-pill')).toHaveText('Avanzado');
  await expect(page.locator('#game-diamond-badge')).toContainText('Sin Partida Diamante');
  await expect(page.locator('#game-diamond-help')).toContainText('Premio perdido: cambiar el nivel.');
  expect(await diamondState(page)).toEqual({ diamond: false, reason: 'level' });
  await page.evaluate(() => window.ajedrezApp.saveGame(window.ajedrezApp.activeGame));
  await page.locator('[data-nav="library"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'library');
  await expect(page.locator('.game-card .diamond-badge').first()).toContainText('Sin Partida Diamante · cambiar el nivel');

  // Una partida estándar sin ayudas conserva la insignia también al guardarse.
  await freshGame(page);
  await expect(page.locator('#game-diamond-badge')).toContainText('Partida Diamante');
  await page.evaluate(() => window.ajedrezApp.saveGame(window.ajedrezApp.activeGame));
  await page.locator('[data-nav="library"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'library');
  await expect(page.locator('.game-card .diamond-badge').first()).toContainText('Partida Diamante');
  await expect(page.locator('.game-card .diamond-badge').first()).toHaveAttribute('title', /posición estándar/);

  // Cada ayuda permitida retira la Partida Diamante con su motivo.
  await freshGame(page);
  await page.locator('#btn-game-flip').click();
  expect(await diamondState(page)).toEqual({ diamond: false, reason: 'flip' });

  await freshGame(page);
  await page.locator('[data-game-tab="book"]').click();
  expect(await diamondState(page)).toEqual({ diamond: false, reason: 'book' });

  await freshGame(page);
  await page.locator('#btn-game-editor').click();
  await page.locator('#inline-editor-cancel').click();
  expect(await diamondState(page)).toEqual({ diamond: false, reason: 'position' });

  await freshGame(page);
  await page.locator('#btn-game-hint').click();
  expect(await diamondState(page)).toEqual({ diamond: false, reason: 'hint' });

  await freshGame(page);
  await page.locator('#game-board .cb-square[data-square="e2"]').click();
  await page.locator('#game-board .cb-square[data-square="e4"]').click();
  await page.locator('#btn-game-undo').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(0);
  expect(await diamondState(page)).toEqual({ diamond: true, reason: '' });
  await expect(page.locator('#game-diamond-badge')).toContainText('Partida Diamante');

  await freshGame(page, { mode: 'engine', color: 'w', startFen: '7k/8/8/8/8/8/8/K7 w - - 0 1' });
  expect(await diamondState(page)).toEqual({ diamond: false, reason: 'customStart' });
  await expect(page.locator('#game-diamond-badge')).toContainText('Sin Partida Diamante');
});
