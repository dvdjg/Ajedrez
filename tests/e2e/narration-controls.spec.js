import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('Narración visible sin abrir Comentarios en Análisis, Lecciones, Catálogo y Partida', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({
        version: 4,
        language: 'es',
        speechEnabled: true,
        sound: true,
        speechEngine: 'system',
        commentaryLevel: 'normal',
        showEval: false,
      }));
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));

  await page.evaluate(() => {
    const app = window.ajedrezApp;
    const view = app.views.analysis;
    app.navigate('analysis');
    view.startAnalysisRun = () => {};
    view.autoAnalysisRunner.stop?.();
    view.requestScene = () => {};
    view.ensureAnalyst = () => new Promise(() => {});
    view.loadPgn('1. e4 e5 *');
  });
  const analysisNarration = page.locator('#analysis-narration-mode');
  await expect(analysisNarration).toBeVisible();
  await expect(analysisNarration).toHaveValue('full');
  await analysisNarration.selectOption('key');
  await expect(analysisNarration).toHaveValue('key');
  await analysisNarration.selectOption('full');

  await page.evaluate(() => window.ajedrezApp.navigate('catalog', { category: 'lecciones' }));
  const lessonsNarration = page.locator('#lessons-narration-mode');
  await expect(lessonsNarration).toBeVisible();
  await expect(lessonsNarration).toHaveValue('full');
  await lessonsNarration.selectOption('off');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.settings.speechEnabled)).toBe(false);
  await lessonsNarration.selectOption('full');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.settings.speechEnabled)).toBe(true);

  await page.evaluate(() => window.ajedrezApp.navigate('catalog', { category: 'clasicas' }));
  const catalogNarration = page.locator('#catalog-narration-mode');
  await expect(catalogNarration).toBeVisible();
  await catalogNarration.selectOption('off');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.settings.speechEnabled)).toBe(false);
  await catalogNarration.selectOption('full');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.settings.speechEnabled)).toBe(true);

  await page.evaluate(async () => {
    const app = window.ajedrezApp;
    app.navigate('game');
    const view = app.views.game;
    view.needsAnalysis = () => false;
    view.initializeEngine = async () => {};
    view.maybeEngineMove = async () => {};
    view.startAnalysisPipeline = () => {};
    await view.startNew({ mode: 'tutorial', levelId: 'intermedio', color: 'w', timeControlId: 'none' });
  });
  const gameNarration = page.locator('#game-narration-mode');
  await expect(gameNarration).toBeVisible();
  await expect(gameNarration).toHaveValue('full');
  await gameNarration.selectOption('off');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.settings.speechEnabled)).toBe(false);
  await gameNarration.selectOption('full');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.settings.speechEnabled)).toBe(true);
});
