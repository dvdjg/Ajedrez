import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function waitApp(page) {
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
}

test('partida normal: gráfica de análisis al final mientras la evaluación Stockfish está activa', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await expect(page.locator('#game-analysis-panel')).toBeVisible();
  await expect(page.locator('#game-analysis-status')).toContainText('Análisis');

  await page.locator('#game-commentary-level').selectOption('off');
  await page.locator('label.game-live-option:has(#game-show-eval) .switch').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.analysisEnabled)).toBe(false);
  await expect(page.locator('#game-analysis-panel')).toBeHidden();

  await page.locator('label.game-live-option:has(#game-show-eval) .switch').click();
  await expect(page.locator('#game-analysis-panel')).toBeVisible();
  await page.locator('#game-board .cb-square[data-square="e2"]').click();
  await page.locator('#game-board .cb-square[data-square="e4"]').click();
  await page.waitForFunction(() => window.ajedrezApp.views.game.game?.ply >= 2, null, { timeout: 30000 });
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.gameAnalyses.filter(Boolean).length), { timeout: 30000 }).toBeGreaterThanOrEqual(2);
  await expect(page.locator('#game-analysis-graph-empty')).toBeHidden();
  expect(await page.evaluate(() => document.getElementById('game-analysis-graph').width)).toBeGreaterThan(0);
  await expect(page.locator('#game-analysis-stats')).toContainText('Precisión');
});

test('partida cargada: análisis rápido de toda la partida y refinado en segundo plano', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await page.evaluate(() => {
    const app = window.ajedrezApp;
    app.navigate('game');
    const pgn = `[Event "Cargada"]
[Site "Test"]
[Date "2026.01.01"]
[Round "-"]
[White "Blancas"]
[Black "Negras"]
[Result "*"]

1. e4 e5 2. Nf3 Nc6 *`;
    void app.views.game.resume({
      id: 'loaded-analysis-game',
      pgn,
      mode: 'engine',
      playerColor: 'w',
      levelId: 'intermedio',
      rivalId: 'standard',
      tutorProfile: 'balanced',
      timeControl: { id: 'none', initial: null, increment: 0 },
      coachEntries: [],
      result: '*',
      moves: 4,
    });
  });
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && window.ajedrezApp.views.game?.game?.ply === 4 && window.ajedrezApp.views.game.loadedGame);
  await expect(page.locator('#game-analysis-panel')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.gameAnalyses.filter(Boolean).length), { timeout: 30000 }).toBe(5);
  await expect.poll(() => page.evaluate(() => Math.max(...window.ajedrezApp.views.game.gameAnalyses.map((item) => item?.depth ?? 0))), { timeout: 40000 }).toBeGreaterThanOrEqual(18);
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.gameAnalysisPhase), { timeout: 40000 }).toBe('done');
  await expect(page.locator('#game-analysis-status')).toHaveText('Análisis completado');
  await expect(page.locator('#game-analysis-graph-empty')).toBeHidden();
  await expect(page.locator('#game-analysis-stats')).toContainText('Precisión');
});


test('análisis: cargar un PGN ejecuta la pasada rápida completa y luego refina', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  const pgn = `[Event "Rapida"]
[Site "Test"]
[Date "2026.01.01"]
[Round "-"]
[White "Blancas"]
[Black "Negras"]
[Result "*"]

1. e4 e5 2. Nf3 Nc6 *`;
  await page.evaluate((text) => {
    const app = window.ajedrezApp;
    app.views.analysis.loadPgn(text, { title: 'Rapida' });
    app.navigate('analysis');
  }, pgn);
  await expect(page.locator('#analysis-content')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.analysis.analyses.filter(Boolean).length), { timeout: 30000 }).toBe(5);
  await expect(page.locator('#eval-graph-empty')).toBeHidden();
  await expect.poll(() => page.evaluate(() => Math.max(...window.ajedrezApp.views.analysis.analyses.map((item) => item?.depth ?? 0))), { timeout: 40000 }).toBeGreaterThanOrEqual(18);
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.analysis.autoAnalysisPhase), { timeout: 40000 }).toBe('done');
  await page.locator('[data-analysis-tab="moves"]').click();
  await page.locator('#analysis-move-list .move-btn').first().click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.analysis.board.currentArrows.some((arrow) => arrow.from === 'e2' && arrow.to === 'e4'))).toBe(true);
});
