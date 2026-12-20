import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function openEditor(page) {
  await page.route('**/explorer.lichess.ovh/**', async (route) => {
    await route.fulfill({ json: { white: 0, draws: 0, black: 0, moves: [], topGames: [] } });
  });
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#card-explorer').click();
  await page.locator('#explorer-editor').click();
  const modal = page.locator('.modal-board-editor');
  await expect(modal).toBeVisible();
  return modal;
}

const center = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

test('editor visual: casillas cuadradas, posiciones imposibles y aplicación', async ({ page }) => {
  const modal = await openEditor(page);
  await expect(modal.locator('.editor-square')).toHaveCount(64);
  await expect(modal.locator('.editor-palette-item')).toHaveCount(13);

  let box = await modal.locator('.editor-square').first().boundingBox();
  expect(Math.abs(box.width - box.height)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 480, height: 820 });
  await expect.poll(async () => {
    const current = await modal.locator('.editor-square').first().boundingBox();
    return Math.abs(current.width - current.height);
  }).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1280, height: 900 });

  await modal.locator('#editor-clear').click();
  await expect(modal.locator('[data-castle="K"]')).toBeEnabled();
  await modal.locator('.btn-primary').click();
  await expect(modal.locator('#editor-status')).toContainText('No se puede cargar para jugar o analizar');
  await expect(modal).toBeVisible();

  const place = async (piece, square) => {
    await modal.locator(`[data-editor-piece="${piece}"]`).click();
    await modal.locator(`[data-editor-square="${square}"]`).click();
  };
  await place('wK', 'e1');
  await place('bK', 'e2');
  await place('wQ', 'd1');
  await place('wQ', 'd2');
  await place('wQ', 'c1');
  const impossible = '8/8/8/8/8/8/3Qk3/2QQK3 w - - 0 1';
  await expect(modal.locator('#editor-fen-preview')).toHaveText(impossible);
  await modal.locator('.btn-primary').click();
  await expect(modal).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.explorer.chess.fen())).toBe(impossible);

  await page.locator('[data-nav="settings"]').first().click();
  await page.locator('#settings-open-editor').scrollIntoViewIfNeeded();
  await page.locator('#settings-open-editor').click();
  const settingsModal = page.locator('.modal-board-editor');
  await expect(settingsModal).toBeVisible();
  await settingsModal.locator('#editor-clear').click();
  await settingsModal.locator('[data-editor-piece="wK"]').click();
  await settingsModal.locator('[data-editor-square="a1"]').click();
  await settingsModal.locator('[data-editor-piece="bK"]').click();
  await settingsModal.locator('[data-editor-square="h8"]').click();
  await settingsModal.locator('.btn-primary').click();
  await expect(settingsModal).toBeHidden();
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.settings.v1') ?? '{}'));
  expect(settings.startPositionId).toBe('custom');
  expect(settings.customStartFen).toBe('7k/8/8/8/8/8/8/K7 w - - 0 1');
  await expect(page.locator('#settings-start-position')).toHaveValue('custom');
});

test('editor visual: arrastrar dentro, borrar fuera y crear desde la paleta', async ({ page }) => {
  const modal = await openEditor(page);
  const board = modal.locator('#editor-board');
  const square = (name) => modal.locator(`[data-editor-square="${name}"]`);
  const drag = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 });
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await page.mouse.up();
  };

  await drag(center(await square('d1').boundingBox()), center(await square('e4').boundingBox()));
  await expect(modal.locator('#editor-fen-preview')).toHaveText('rnbqkbnr/pppppppp/8/8/4Q3/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1');
  await expect(square('d1').locator('img')).toHaveCount(0);
  await expect(square('e4').locator('img')).toHaveAttribute('src', /wQ\.svg$/);

  const boardBox = await board.boundingBox();
  await drag(
    center(await square('e4').boundingBox()),
    { x: boardBox.x - 35, y: boardBox.y + boardBox.height / 2 },
  );
  await expect(modal.locator('#editor-fen-preview')).toHaveText('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1');
  await expect(square('e4').locator('img')).toHaveCount(0);

  await drag(
    center(await modal.locator('[data-editor-piece="bQ"]').boundingBox()),
    center(await square('c5').boundingBox()),
  );
  await expect(square('c5').locator('img')).toHaveAttribute('src', /bQ\.svg$/);
  await expect(modal.locator('#editor-fen-preview')).toHaveText('rnbqkbnr/pppppppp/8/2q5/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1');
});
test('Configurar posición está disponible en Inicio, Partida, Análisis y Sala online', async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));

  await page.locator('#home-open-editor').click();
  const homeModal = page.locator('.modal-board-editor');
  await expect(homeModal).toBeVisible();
  await homeModal.locator('#editor-clear').click();
  await homeModal.locator('[data-editor-piece="wK"]').click();
  await homeModal.locator('[data-editor-square="a1"]').click();
  await homeModal.locator('[data-editor-piece="bK"]').click();
  await homeModal.locator('[data-editor-square="h8"]').click();
  await homeModal.locator('.btn-primary').click();
  await expect(homeModal).toBeHidden();
  await expect.poll(() => page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem('ajedrez.settings.v1') ?? '{}');
    return settings.customStartFen;
  })).toBe('7k/8/8/8/8/8/8/K7 w - - 0 1');

  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.fen)).toBe('7k/8/8/8/8/8/8/K7 w - - 0 1');

  await page.locator('#btn-game-editor').click();
  await expect(page.locator('#inline-editor-bar')).toBeVisible();
  await expect(page.locator('.modal-board-editor')).toHaveCount(0);
  await page.locator('#inline-editor-cancel').click();
  await expect(page.locator('#inline-editor-bar')).toHaveCount(0);

  await page.locator('[data-nav="analysis"]').first().click();
  await page.locator('#analysis-empty-editor').click();
  const analysisModal = page.locator('.modal-board-editor');
  await expect(analysisModal).toBeVisible();
  await analysisModal.getByRole('button', { name: 'Cancelar' }).click();
  await expect(analysisModal).toBeHidden();

  await page.locator('[data-nav="home"]').first().click();
  await page.locator('#card-online').click();
  await page.locator('#online-open-editor').click();
  const onlineModal = page.locator('.modal-board-editor');
  await expect(onlineModal).toBeVisible();
  await onlineModal.getByRole('button', { name: 'Cancelar' }).click();
  await expect(onlineModal).toBeHidden();
});
test('dama extra: Stockfish avisa sin congelar la partida y admite la posición si falta un peón', async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));

  await page.locator('#home-open-editor').scrollIntoViewIfNeeded();
  await page.locator('#home-open-editor').click();
  const modal = page.locator('.modal-board-editor');
  await expect(modal).toBeVisible();
  await modal.locator('[data-editor-piece="wQ"]').click();
  await modal.locator('[data-editor-square="e4"]').click();
  await expect(modal.locator('#editor-fen-preview')).toHaveText('rnbqkbnr/pppppppp/8/8/4Q3/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');

  await modal.getByRole('button', { name: /Jugar desde aquí/ }).click();
  await expect(modal).toBeVisible();
  await expect(modal.locator('#editor-status')).toContainText('cada pieza extra');
  expect(await page.evaluate(() => window.ajedrezApp.currentScreen)).toBe('home');

  await modal.locator('[data-editor-piece="erase"]').click();
  await modal.locator('[data-editor-square="a2"]').click();
  await expect(modal.locator('#editor-fen-preview')).toHaveText('rnbqkbnr/pppppppp/8/8/4Q3/8/1PPPPPPP/RNBQKBNR w KQkq - 0 1');
  await modal.getByRole('button', { name: /Jugar desde aquí/ }).click();
  await expect(modal).toBeHidden();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.fen)).toBe('rnbqkbnr/pppppppp/8/8/4Q3/8/1PPPPPPP/RNBQKBNR w KQkq - 0 1');

  await page.locator('#game-board .cb-square[data-square="b2"]').click();
  await page.locator('#game-board .cb-square[data-square="b3"]').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(1);
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply), { timeout: 30000 }).toBeGreaterThanOrEqual(2);
  const state = await page.evaluate(() => ({
    over: window.ajedrezApp.views.game.game.isOver,
    busy: window.ajedrezApp.views.game.engineBusy,
    toast: document.querySelector('.toast')?.textContent ?? '',
  }));
  expect(state.over).toBe(false);
  expect(state.busy).toBe(false);
});
