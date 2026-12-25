import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function startGame(page, moves = []) {
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(async ({ moves }) => {
    const app = window.ajedrezApp;
    const view = app.views.game;
    view.initializeEngine = async () => {
      view.setEngineStatus('ready');
    };
    view.maybeEngineMove = async () => {};
    view.startAnalysisPipeline = () => {};
    app.navigate('game');
    await view.startNew({
      mode: 'engine',
      color: 'w',
      rivalId: 'standard',
      levelId: 'intermedio',
      timeControlId: 'none',
      tutorId: 'balanced',
    });
    for (const [from, to] of moves) {
      const move = view.game.move({ from, to });
      if (!move) throw new Error(`Jugada ilegal ${from}${to}`);
      view.afterMove(move, { byEngine: move.color !== view.game.playerColor });
    }
    if (view.viewActive && view.game?.isOver) view.handleGameOver();
  }, { moves });
}

async function storedGame(page, id) {
  return page.evaluate((gameId) => {
    const games = JSON.parse(localStorage.getItem('ajedrez.games.v1') ?? '[]');
    return games.find((game) => game.id === gameId) ?? null;
  }, id);
}

test('Guardar desde el tablero: guardar y seguir, actualizar la copia y abrirla en Análisis', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({
        version: 4,
        language: 'es',
        speechEnabled: false,
        commentaryLevel: 'off',
        showEval: false,
        sound: false,
      }));
    } catch {}
  });
  await startGame(page, [['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3'], ['b8', 'c6']]);
  const id = await page.evaluate(() => window.ajedrezApp.activeGame.id);

  await expect(page.locator('#btn-game-save')).toBeVisible();
  await expect(page.locator('#btn-game-save')).toContainText('Guardar');
  await page.locator('#btn-game-save').click();
  const dialog = page.locator('.modal-save-position');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Guarda una copia de la posición actual en Biblioteca');
  await expect(dialog.locator('#game-save-title')).toHaveAttribute('placeholder', 'Mi partida');
  await dialog.locator('#game-save-title').fill('Mi posición guardada');
  await dialog.getByRole('button', { name: 'Guardar y seguir jugando' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.toast').last()).toContainText('Posición guardada en tu biblioteca');

  let saved = await storedGame(page, id);
  expect(saved).toMatchObject({ id, title: 'Mi posición guardada', customTitle: true, moves: 4 });
  expect(saved.pgn).toContain('1. e4 e5 2. Nf3 Nc6');
  expect(await page.evaluate(() => window.ajedrezApp.currentScreen)).toBe('game');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(4);

  await page.evaluate(() => {
    const view = window.ajedrezApp.views.game;
    const move = view.game.move({ from: 'f1', to: 'b5' });
    view.afterMove(move, { byEngine: false });
  });
  await expect.poll(async () => (await storedGame(page, id))?.moves).toBe(5);
  saved = await storedGame(page, id);
  expect(saved.title).toBe('Mi posición guardada');
  expect(saved.pgn).toContain('Bb5');

  await page.locator('#btn-game-save').click();
  await expect(page.locator('#game-save-title')).toHaveValue('Mi posición guardada');
  await page.locator('.modal-save-position').getByRole('button', { name: 'Guardar y analizar' }).click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'analysis');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.analysis.timeline?.moves?.length ?? 0)).toBe(5);
  expect(await page.evaluate(() => window.ajedrezApp.views.analysis.title)).toBe('Mi posición guardada');
  saved = await storedGame(page, id);
  expect(saved).toMatchObject({ id, title: 'Mi posición guardada', moves: 5 });
});

test('Guardar y salir deja la posición en Biblioteca para retomarla después', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({
        version: 4,
        language: 'es',
        speechEnabled: false,
        commentaryLevel: 'off',
        showEval: false,
        sound: false,
      }));
    } catch {}
  });
  await startGame(page, [['e2', 'e4'], ['e7', 'e5']]);
  const id = await page.evaluate(() => window.ajedrezApp.activeGame.id);
  const expectedFen = await page.evaluate(() => window.ajedrezApp.activeGame.fen);

  await page.locator('#btn-game-save').click();
  await page.locator('#game-save-title').fill('Partida para luego');
  await page.locator('.modal-save-position').getByRole('button', { name: 'Guardar y salir' }).click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.currentScreen)).toBe('home');
  expect(await page.evaluate(() => window.ajedrezApp.activeGame)).toBeNull();
  await expect(page.locator('.toast').last()).toContainText('Partida guardada y cerrada');

  await page.locator('[data-nav="library"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'library');
  const card = page.locator('.game-card', { hasText: 'Partida para luego' }).first();
  await expect(card).toBeVisible();
  await expect(card).toContainText('1 jugada');
  await card.locator('[data-action="continue"]').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game?.fen)).toBe(expectedFen);
  expect(await page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(2);
  expect(await page.evaluate(() => window.ajedrezApp.views.game.game.title)).toBe('Partida para luego');
  await expect(page.locator('#player-bottom')).toBeVisible();
});
