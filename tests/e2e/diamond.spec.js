import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function waitApp(page) {
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
}

async function freshGame(page, options = {}) {
  await page.evaluate(async (opts) => {
    const app = window.ajedrezApp;
    app.updateSetting({ commentaryLevel: 'normal', preferredLevel: 'intermedio', preferredRival: 'standard' });
    app.navigate('game');
    await app.views.game.startNew({ mode: 'engine', color: 'w', rivalId: 'standard', ...opts });
  }, options);
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
}

async function diamondState(page) {
  return page.evaluate(() => ({
    diamond: window.ajedrezApp.views.game.game.diamond,
    reason: window.ajedrezApp.views.game.game.diamondLossReason,
    commentaryMax: window.ajedrezApp.views.game.game.commentaryMax,
  }));
}

test('Partida Brillante: se conserva limpia, se pierde con ayudas y se distingue en la biblioteca', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await expect(page.locator('#game-diamond-badge')).toContainText('Partida Brillante');
  await expect(page.locator('#game-diamond-help')).toContainText('Sin ayudas');
  await expect(page.locator('#game-level-select')).toHaveCount(0);
  await expect(page.locator('#game-rival-select option[value="standard:avanzado"]')).toHaveCount(1);

  // Antes de empezar no cuesta el diamante cambiar de rival ni de nivel de Stockfish.
  const initialSelection = await page.locator('#game-rival-select').inputValue();
  await page.locator('#game-rival-select').selectOption('garrulo');
  expect(await diamondState(page)).toEqual({ diamond: true, reason: '', commentaryMax: 'normal' });
  await expect(page.locator('#player-top')).toContainText('El Garrulo');
  await page.locator('#game-rival-select').selectOption(initialSelection);
  await page.locator('#game-rival-select').selectOption('standard:avanzado');
  await expect(page.locator('#game-level-pill')).toHaveText('Avanzado');
  expect(await diamondState(page)).toEqual({ diamond: true, reason: '', commentaryMax: 'normal' });
  await page.locator('#game-rival-select').selectOption(initialSelection);

  // Durante la partida, cambiar el nivel de Stockfish retira el premio.
  await page.evaluate(() => { window.ajedrezApp.views.game.maybeEngineMove = async () => {}; });
  await page.locator('#game-board .cb-square[data-square="e2"]').click();
  await page.locator('#game-board .cb-square[data-square="e4"]').click();
  await page.waitForFunction(() => window.ajedrezApp.views.game.game?.ply === 1);
  await page.locator('#game-rival-select').selectOption('standard:avanzado');
  await expect(page.locator('#game-level-pill')).toHaveText('Avanzado');
  await expect(page.locator('#game-diamond-badge')).toContainText('Sin Partida Brillante');
  await expect(page.locator('#game-diamond-help')).toContainText('Premio perdido: cambiar el nivel.');
  expect(await diamondState(page)).toEqual({ diamond: false, reason: 'level', commentaryMax: 'normal' });
  await page.evaluate(() => window.ajedrezApp.saveGame(window.ajedrezApp.activeGame));
  await page.locator('[data-nav="library"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'library');
  await expect(page.locator('.game-card .diamond-badge').first()).toContainText('Sin Partida Brillante · cambiar el nivel');
  await expect(page.locator('.game-card .game-card-commentary').first()).toContainText('Comentarios: Normal');

  // Una partida estándar sin ayudas conserva la insignia también al guardarse.
  await freshGame(page);
  await expect(page.locator('#game-diamond-badge')).toContainText('Partida Brillante');
  await page.evaluate(() => window.ajedrezApp.saveGame(window.ajedrezApp.activeGame));
  await page.locator('[data-nav="library"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'library');
  await expect(page.locator('.game-card .diamond-badge').first()).toContainText('Partida Brillante');
  await expect(page.locator('.game-card .diamond-badge').first()).toHaveAttribute('title', /posición estándar/);
  await expect(page.locator('.game-card .game-card-commentary').first()).toContainText('Comentarios: Normal');

  // Girar el tablero no es una ayuda: la insignia se conserva.
  await freshGame(page);
  await page.locator('#btn-game-flip').click();
  expect(await diamondState(page)).toEqual({ diamond: true, reason: '', commentaryMax: 'normal' });
  expect(await page.evaluate(() => window.ajedrezApp.views.game.orientation)).toBe('b');
  await expect(page.locator('#game-diamond-badge')).toContainText('Partida Brillante');
  await page.locator('#btn-game-flip').click();
  expect(await page.evaluate(() => window.ajedrezApp.views.game.orientation)).toBe('w');

  // Cambiar de rival en plena partida actualiza el oponente y retira la insignia.
  await freshGame(page);
  await page.evaluate(() => { window.ajedrezApp.views.game.maybeEngineMove = async () => {}; });
  await page.locator('#game-board .cb-square[data-square="e2"]').click();
  await page.locator('#game-board .cb-square[data-square="e4"]').click();
  await page.waitForFunction(() => window.ajedrezApp.views.game.game?.ply === 1);
  await page.locator('#game-rival-select').selectOption('garrulo');
  expect(await diamondState(page)).toEqual({ diamond: false, reason: 'rival', commentaryMax: 'normal' });
  await expect(page.locator('#player-top')).toContainText('El Garrulo');
  await expect(page.locator('#game-level-pill')).toContainText('El Garrulo');
  await expect(page.locator('#game-diamond-help')).toContainText('cambiar el rival');

  // Bajar el nivel de comentarios no pierde el diamante; subirlo sí, y se guarda el máximo.
  await freshGame(page);
  await page.locator('#game-commentary-level').selectOption('off');
  expect(await diamondState(page)).toEqual({ diamond: true, reason: '', commentaryMax: 'normal' });
  await expect(page.locator('#game-diamond-badge')).toContainText('Partida Brillante');

  await freshGame(page);
  await page.locator('#game-commentary-level').selectOption('threats');
  await expect(page.locator('#game-diamond-badge')).toContainText('Sin Partida Brillante');
  await expect(page.locator('#game-diamond-help')).toContainText('aumentar el nivel de comentarios');
  expect(await diamondState(page)).toEqual({ diamond: false, reason: 'commentary', commentaryMax: 'threats' });
  await page.locator('#game-commentary-level').selectOption('normal');
  expect(await diamondState(page)).toEqual({ diamond: false, reason: 'commentary', commentaryMax: 'threats' });
  await page.evaluate(() => window.ajedrezApp.saveGame(window.ajedrezApp.activeGame));
  await page.locator('[data-nav="library"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'library');
  await expect(page.locator('.game-card .game-card-commentary').first()).toContainText('Comentarios: Amenazas y debilidades');

  // Cada ayuda permitida retira la Partida Brillante con su motivo.
  await freshGame(page);
  await page.locator('[data-game-tab="book"]').click();
  expect(await diamondState(page)).toEqual({ diamond: false, reason: 'book', commentaryMax: 'normal' });

  await freshGame(page);
  await page.locator('#btn-game-editor').click();
  await page.locator('#inline-editor-cancel').click();
  expect(await diamondState(page)).toEqual({ diamond: false, reason: 'position', commentaryMax: 'normal' });

  await freshGame(page);
  await page.locator('#btn-game-hint').click();
  expect(await diamondState(page)).toEqual({ diamond: false, reason: 'hint', commentaryMax: 'normal' });

  await freshGame(page);
  await page.locator('#game-board .cb-square[data-square="e2"]').click();
  await page.locator('#game-board .cb-square[data-square="e4"]').click();
  await page.locator('#btn-game-undo').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(0);
  expect(await diamondState(page)).toEqual({ diamond: true, reason: '', commentaryMax: 'normal' });
  await expect(page.locator('#game-diamond-badge')).toContainText('Partida Brillante');

  await freshGame(page, { mode: 'engine', color: 'w', startFen: '7k/8/8/8/8/8/8/K7 w - - 0 1' });
  expect(await diamondState(page)).toEqual({ diamond: false, reason: 'customStart', commentaryMax: 'normal' });
  await expect(page.locator('#game-diamond-badge')).toContainText('Sin Partida Brillante');
});
