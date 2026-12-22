import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const DEMO_PGN = `[Event "Demo"]
[Site "Test"]
[Date "2026.01.01"]
[Round "-"]
[White "Blancas"]
[Black "Negras"]
[Result "*"]

1. e4 e5 2. Nf3 Nc6 *`;

const CHECKMATE_PGN = `[Event "Mate"]
[Site "Test"]
[Date "2026.01.01"]
[Round "-"]
[White "Blancas"]
[Black "Negras"]
[Result "0-1"]

1. f3 e5 2. g4 Qh4# 0-1`;

const EXPLORER_START = {
  white: 1000,
  draws: 500,
  black: 300,
  opening: { eco: 'C20', name: "King's Pawn Game" },
  moves: [
    { san: 'e4', uci: 'e2e4', white: 600, draws: 200, black: 200, opening: { eco: 'C20', name: "King's Pawn Game" } },
  ],
  topGames: [],
};

async function waitApp(page) {
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
}

test('Análisis: landing clara, partida actual y Cambiar partida', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);

  await page.evaluate(async () => {
    await window.ajedrezApp.startGame({
      mode: 'engine',
      color: 'w',
      levelId: 'intermedio',
      timeControlId: 'none',
    });
  });
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await page.evaluate(() => { window.ajedrezApp.views.game.maybeEngineMove = async () => {}; });
  await page.locator('#game-board .cb-square[data-square="e2"]').click();
  await page.locator('#game-board .cb-square[data-square="e4"]').click();
  await page.waitForFunction(() => window.ajedrezApp.activeGame?.ply === 1);
  await page.locator('[data-nav="home"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'home');

  await page.locator('[data-nav="analysis"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'analysis');
  await expect(page.locator('#analysis-empty')).toBeVisible();
  await expect(page.locator('#analysis-empty-current')).toBeEnabled();
  await expect(page.locator('#analysis-empty-import')).toBeVisible();
  await expect(page.locator('#analysis-empty-editor')).toContainText('Analizar posición');
  await expect(page.locator('#analysis-empty-history')).toContainText('Partidas históricas');
  await expect(page.locator('#analysis-change-game')).toBeHidden();
  await expect(page.locator('#analysis-recent .mini-game').first()).toBeVisible();

  await page.locator('#analysis-empty-current').click();
  await expect(page.locator('#analysis-content')).toBeVisible();
  await expect(page.locator('#analysis-change-game')).toBeVisible();
  await expect(page.locator('#analysis-progress')).toBeVisible();
  await expect(page.locator('#btn-analysis-run')).toContainText('Detener');

  await page.locator('#analysis-change-game').click();
  await expect(page.locator('#analysis-empty')).toBeVisible();
  await expect(page.locator('#analysis-change-game')).toBeHidden();

  await page.locator('#analysis-empty-history').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'catalog');
  await expect(page.locator('[data-catalog-category="historicas"]')).toHaveClass(/is-active/);
});

test('Análisis: flujo único automático, Detener, Recalcular por profundidad y guardado en Biblioteca', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  const settingsHasDepth = await page.evaluate(() => Boolean(document.getElementById('settings-depth')));
  expect(settingsHasDepth).toBe(false);

  await page.evaluate((pgn) => {
    const app = window.ajedrezApp;
    const view = app.views.analysis;
    view.depthKey = 'quick';
    view.depthSelect.value = 'quick';
    view.loadPgn(pgn, { title: 'Análisis rápido' });
    app.navigate('analysis');
  }, DEMO_PGN);
  await expect(page.locator('#analysis-content')).toBeVisible();
  await expect(page.locator('#btn-analysis-run')).toContainText('Detener');
  await expect(page.locator('#analysis-progress')).toBeVisible();
  await expect(page.locator('#analysis-save-status')).toContainText('Se guardará en Biblioteca');

  await page.locator('#btn-analysis-run').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.analysis.autoAnalysisPhase)).toBe('idle');
  await expect(page.locator('#btn-analysis-run')).toContainText('Recalcular');
  await expect(page.locator('#analysis-progress')).toBeHidden();

  await page.locator('#btn-analysis-run').click();
  await expect(page.locator('#btn-analysis-run')).toContainText('Detener');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.analysis.autoAnalysisPhase), { timeout: 45000 }).toBe('done');
  await expect(page.locator('#btn-analysis-run')).toBeDisabled();
  await expect(page.locator('#btn-analysis-run')).toContainText('Análisis completado');
  await expect(page.locator('#analysis-progress')).toBeHidden();
  await expect(page.locator('#analysis-save-status')).toContainText('Guardado en Biblioteca');

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.games.v1') ?? '[]'));
  expect(saved).toHaveLength(1);
  expect(saved[0].title).toBe('Análisis rápido');
  expect(saved[0].analysis.version).toBe(1);
  expect(saved[0].analysis.positions.filter(Boolean).length).toBeGreaterThan(1);

  await page.locator('#analysis-depth').selectOption('balanced');
  await expect(page.locator('#btn-analysis-run')).toBeEnabled();
  await expect(page.locator('#btn-analysis-run')).toContainText('Recalcular');
  await expect(page.locator('#analysis-depth')).toHaveValue('balanced');
  const storedSettings = await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.settings.v1') ?? '{}'));
  expect(storedSettings.analysisDepth).toBeUndefined();
});

test('Análisis: Jugadas reales, filtros del informe y acciones desde la posición actual', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.route('**/explorer.lichess.ovh/**', async (route) => {
    await route.fulfill({ json: EXPLORER_START });
  });
  await page.goto('/');
  await waitApp(page);
  await page.evaluate((pgn) => {
    const app = window.ajedrezApp;
    const view = app.views.analysis;
    view.loadPgn(pgn, { title: 'Partida demo', playerColor: 'w' });
    app.navigate('analysis');
  }, DEMO_PGN);
  await expect(page.locator('#analysis-content')).toBeVisible();
  await page.locator('#btn-analysis-run').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.analysis.autoAnalysisPhase)).toBe('idle');

  await page.evaluate(() => {
    const view = window.ajedrezApp.views.analysis;
    const analysis = (fen, scoreWhiteCp = 0) => ({
      fen, depth: 18, scoreWhiteCp, mateForWhite: null, lines: [], bestSan: 'e4', bestMove: null,
    });
    view.analyses = view.timeline.positions.map((position, index) => analysis(position.fen, index * 10));
    view.qualities = [
      { key: 'blunder', symbol: '??', cpLoss: 300, bestSan: 'd4' },
      { key: 'mistake', symbol: '?', cpLoss: 140, bestSan: 'd5' },
      { key: 'best', symbol: '★', cpLoss: 0, bestSan: 'Nf3' },
      { key: 'best', symbol: '★', cpLoss: 0, bestSan: 'Nc6' },
    ];
    view.analysisComplete = true;
    view.analyzedDepthKey = view.depthKey;
    view.analysisDirty = false;
    view.renderReport();
    view.renderMoveList();
    view.updateReportFilters();
    view.updateAnalysisRunControls();
  });

  await expect(page.locator('#btn-analysis-run')).toBeDisabled();
  await expect(page.locator('#analysis-filters [data-report-filter="mine"]')).toBeEnabled();
  await expect(page.locator('#report-content .key-moment')).toHaveCount(4);
  await page.locator('#analysis-filters [data-report-filter="errors"]').click();
  await expect(page.locator('#report-content .report-section-title')).toHaveCount(1);
  await expect(page.locator('#report-content .key-moment')).toHaveCount(2);
  await page.locator('#analysis-filters [data-report-filter="mine"]').click();
  await expect(page.locator('#report-content .key-moment')).toHaveCount(2);
  await expect(page.locator('#report-content')).toContainText('2.');
  await page.locator('#analysis-filters [data-report-filter="all"]').click();
  await expect(page.locator('#report-content .key-moment')).toHaveCount(4);

  await page.locator('[data-analysis-tab="book"]').click();
  await expect(page.locator('#analysis-book-panel')).toBeVisible();
  await expect(page.locator('#analysis-book-content .game-book-row')).toHaveCount(1);
  await expect(page.locator('#analysis-book-opening')).toContainText("King's Pawn Game");

  await page.locator('[data-analysis-tab="moves"]').click();
  await page.locator('#analysis-move-list .move-btn').nth(1).click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.analysis.currentIndex)).toBe(2);
  await expect(page.locator('#btn-analysis-save-line')).toBeEnabled();
  await page.locator('#btn-analysis-save-line').click();
  const saveModal = page.locator('.modal-repertoire-save');
  await expect(saveModal).toBeVisible();
  await saveModal.locator('#repertoire-name').fill('Línea demo');
  await saveModal.locator('.modal-actions .btn-primary').click();
  await expect(saveModal).toBeHidden();
  const repertoire = await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.repertoire.v1') ?? '[]'));
  expect(repertoire).toHaveLength(1);
  expect(repertoire[0].name).toBe('Línea demo');
  expect(repertoire[0].moves).toEqual(['e4', 'e5']);

  const targetFen = await page.evaluate(() => window.ajedrezApp.views.analysis.timeline.positions[2].fen);
  await page.locator('#btn-analysis-play-position').click();
  await page.waitForFunction((fen) => {
    const app = window.ajedrezApp;
    return app.currentScreen === 'game' && app.activeGame?.startFen === fen && app.views.game?.game?.startFen === fen;
  }, targetFen);
  expect(await page.evaluate(() => window.ajedrezApp.activeGame.playerColor)).toBe('w');
});

test('Partida: al terminar se guarda el análisis con la partida en Biblioteca', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await page.evaluate(async (pgn) => {
    const { Game } = await import('/src/core/game.js');
    const app = window.ajedrezApp;
    const game = Game.fromPgn(pgn, { mode: 'engine', playerColor: 'b' });
    app.ensureGameAnalyst = async () => ({
      analyze: async (fen) => ({
        fen,
        depth: 18,
        scoreWhiteCp: 20,
        mateForWhite: null,
        bestSan: 'e4',
        bestMove: { from: 'e2', to: 'e4' },
        lines: [{ pvSan: ['e4'], scoreWhiteCp: 20, mateForWhite: null, depth: 18 }],
      }),
    });
    app.activeGame = game;
    const view = app.views.game;
    view.game = game;
    view.resultHandled = false;
    app.navigate('game');
    view.gameAnalysisPhase = 'idle';
    view.resetGameAnalysis();
    view.startBackgroundGameAnalysis();
    view.handleGameOver();
  }, CHECKMATE_PGN);
  await page.waitForFunction(() => window.ajedrezApp.views.game.gameAnalysisPhase === 'done');
  await page.waitForFunction(() => {
    const games = JSON.parse(localStorage.getItem('ajedrez.games.v1') ?? '[]');
    return games.some((game) => game.analysis?.version === 1);
  });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.games.v1') ?? '[]'));
  expect(saved.some((game) => game.analysis?.positions?.filter(Boolean).length > 1)).toBe(true);
});
