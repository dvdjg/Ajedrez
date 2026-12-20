import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const startData = {
  white: 1000,
  draws: 500,
  black: 300,
  opening: null,
  moves: [{ san: 'e4', uci: 'e2e4', white: 600, draws: 200, black: 200, opening: { eco: 'B00', name: "King's Pawn Game" } }],
  topGames: [],
};

test('guardar una línea, practicarla con errores y programar el repaso', async ({ page }) => {
  const dueBefore = Date.now();
  await page.route('**/explorer.lichess.ovh/**', (route) => route.fulfill({ json: startData }));
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await page.evaluate(() => { window.ajedrezApp.views.game.maybeEngineMove = () => {}; });
  await page.locator('[data-game-tab="book"]').click();
  await expect(page.locator('#game-book-content .game-book-row')).toHaveCount(1);
  await page.locator('#game-book-content [data-book-play="e4"]').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.moveLog[0]?.san)).toBe('e4');
  await expect(page.locator('#game-book-save-line')).toBeEnabled();
  await page.locator('#game-book-save-line').click();
  const saveModal = page.locator('.modal-repertoire-save');
  await expect(saveModal).toBeVisible();
  await saveModal.locator('#repertoire-name').fill('Mi apertura italiana');
  await saveModal.locator('.btn-primary').click();
  await expect(saveModal).toBeHidden();

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.repertoire.v1') ?? '[]'));
  expect(stored).toHaveLength(1);
  expect(stored[0].name).toBe('Mi apertura italiana');
  expect(stored[0].moves).toEqual(['e4']);
  await expect(page.locator('#game-book-repertoire-due')).toBeVisible();
  await expect(page.locator('#game-book-repertoire-due')).toHaveText('1');

  await page.locator('#game-book-open-repertoire').click();
  const modal = page.locator('.modal-repertoire');
  await expect(modal).toBeVisible();
  await expect(modal.locator('.repertoire-item')).toHaveCount(1);
  await expect(modal).toContainText('Mi apertura italiana');
  await modal.locator('[data-repertoire-action="practice"]').click();
  const board = page.locator('#repertoire-board');
  await expect(board.locator('.cb-square')).toHaveCount(64);
  const square = (name) => board.locator(`.cb-square[data-square="${name}"]`);

  await square('d2').click();
  await square('d4').click();
  await expect(modal.locator('#repertoire-feedback')).toContainText('No es la jugada de esta línea');
  await square('e2').click();
  await square('e4').click();
  await expect(modal.locator('#repertoire-rating')).toBeVisible();
  await expect(modal.locator('#repertoire-prompt')).toContainText('Línea completada');
  await modal.locator('[data-repertoire-grade="good"]').click();
  await expect(modal.locator('.repertoire-item')).toHaveCount(1);

  const reviewed = await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.repertoire.v1') ?? '[]')[0]);
  expect(reviewed.reps).toBe(1);
  expect(reviewed.intervalDays).toBe(1);
  expect(reviewed.dueAt).toBeGreaterThan(dueBefore + 60 * 60 * 1000);
  await expect(modal).toContainText('Próximo repaso');
});
