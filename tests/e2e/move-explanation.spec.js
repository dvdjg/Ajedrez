import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function boot(page) {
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
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
}

test('Análisis: Explicar jugada muestra la idea, la mejor opción, el castigo del error y alternativas', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const app = window.ajedrezApp;
    const view = app.views.analysis;
    app.navigate('analysis');
    view.startAnalysisRun = () => {};
    view.autoAnalysisRunner.stop?.();
    view.requestScene = () => {};
    view.loadPgn('1. g4 e5 *');
    window.__spoken = [];
    app.speak = async (text) => {
      window.__spoken.push(String(text));
      return true;
    };
    const beforeFen = view.timeline.positions[0].fen;
    view.ensureAnalyst = async () => ({
      init: async () => {},
      analyze: async (fen) => {
        if (fen === beforeFen) {
          return {
            fen,
            scoreWhiteCp: 20,
            depth: 14,
            bestSan: 'Nf3',
            bestMove: { from: 'g1', to: 'f3' },
            lines: [
              { scoreWhiteCp: 20, depth: 14, pvSan: ['Nf3', 'd5'] },
              { scoreWhiteCp: 15, depth: 14, pvSan: ['e4', 'e5'] },
              { scoreWhiteCp: 10, depth: 14, pvSan: ['d4', 'd5'] },
            ],
          };
        }
        return {
          fen,
          scoreWhiteCp: -350,
          depth: 14,
          bestSan: 'e5',
          bestMove: { from: 'e7', to: 'e5' },
          lines: [{ scoreWhiteCp: -350, depth: 14, pvSan: ['e5', 'Nf3'] }],
        };
      },
    });
    view.goTo(1, { animate: false, sequenceArrows: false });
  });
  await expect(page.locator('#btn-analysis-explain-move')).toBeEnabled();
  await page.locator('#btn-analysis-explain-move').click();
  const panel = page.locator('.move-walkthrough-player');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.move-walkthrough-title')).toContainText('g4');
  await expect(panel.locator('.move-walkthrough-caption')).toContainText('Explicación terminada', { timeout: 20000 });
  const text = await panel.locator('.move-walkthrough-caption').innerText();
  expect(text).toContain('Vamos a explicar la jugada Peón a g4.');
  expect(text).toContain('error grave');
  expect(text).toContain('Stockfish prefería Caballo a f3');
  expect(text).toContain('El rival responde Peón a d5');
  expect(text).toContain('Ahí está el problema');
  expect(text).toContain('Otra opción que Stockfish considera es Peón a e4');
  const spoken = await page.evaluate(() => window.__spoken);
  expect(spoken.some((line) => /Stockfish prefería Caballo a f3/.test(line))).toBe(true);
  expect(spoken.some((line) => /error grave/.test(line))).toBe(true);
  await panel.locator('.move-walkthrough-return').click();
  await expect(panel).toHaveCount(0);
});

test('Lecciones: Explicar jugada adapta la explicación al contexto de la lección', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const app = window.ajedrezApp;
    app.navigate('catalog', { category: 'lecciones' });
    const lessons = app.views.catalog.lessonsView;
    window.__spoken = [];
    app.speak = async (text) => {
      window.__spoken.push(String(text));
      return true;
    };
    const branch = lessons.tree[0];
    window.__lessonBestSan = branch.san;
    app.ensureAnalyst = async () => ({
      init: async () => {},
      analyze: async (fen) => ({
        fen,
        scoreWhiteCp: 20,
        depth: 12,
        bestSan: window.__lessonBestSan,
        lines: [{ scoreWhiteCp: 20, depth: 12, pvSan: [window.__lessonBestSan] }],
      }),
    });
    lessons.playBranch(branch.san);
  });
  await expect(page.locator('#lessons-explain-move')).toBeEnabled();
  await page.locator('#lessons-explain-move').click();
  const panel = page.locator('.move-walkthrough-player');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.move-walkthrough-caption')).toContainText('Explicación terminada', { timeout: 20000 });
  const text = await panel.locator('.move-walkthrough-caption').innerText();
  expect(text).toContain('de esta lección');
  await panel.locator('.move-walkthrough-return').click();
  await expect(panel).toHaveCount(0);
});

test('Catálogo: Explicar jugada adapta la explicación a la ficha histórica', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const app = window.ajedrezApp;
    app.navigate('catalog', { category: 'historicas' });
    const catalog = app.views.catalog;
    const step = catalog.steps[catalog.stepIndex - 1];
    window.__catalogBestSan = step.san;
    window.__catalogFen = step.after;
    window.__spoken = [];
    app.speak = async (text) => {
      window.__spoken.push(String(text));
      return true;
    };
    app.ensureAnalyst = async () => ({
      init: async () => {},
      analyze: async (fen) => ({
        fen,
        scoreWhiteCp: 20,
        depth: 12,
        bestSan: window.__catalogBestSan,
        lines: [{ scoreWhiteCp: 20, depth: 12, pvSan: [window.__catalogBestSan] }],
      }),
    });
  });
  await expect(page.locator('#catalog-explain-move')).toBeEnabled();
  await page.locator('#catalog-explain-move').click();
  const panel = page.locator('.move-walkthrough-player');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.move-walkthrough-caption')).toContainText('Explicación terminada', { timeout: 20000 });
  const text = await panel.locator('.move-walkthrough-caption').innerText();
  expect(text).toContain('de este ejemplo');
  expect(text).toContain('Morphy');
  await panel.locator('.move-walkthrough-return').click();
  await expect(panel).toHaveCount(0);
});

test('Partida: Explicar jugada adapta la explicación a la partida y restaura la posición', async ({ page }) => {
  await boot(page);
  await page.evaluate(async () => {
    const app = window.ajedrezApp;
    app.navigate('game');
    const view = app.views.game;
    view.needsAnalysis = () => false;
    view.initializeEngine = async () => {};
    view.maybeEngineMove = async () => {};
    view.startAnalysisPipeline = () => {};
    await view.startNew({ mode: 'tutorial', levelId: 'intermedio', color: 'w', timeControlId: 'none' });
    window.__spoken = [];
    app.speak = async (text) => {
      window.__spoken.push(String(text));
      return true;
    };
    const first = view.game.move({ from: 'e2', to: 'e4' });
    view.afterMove(first, { byEngine: false });
    const second = view.game.move({ from: 'e7', to: 'e5' });
    view.afterMove(second, { byEngine: true });
    window.__gameBestSan = second.san;
    app.ensureAnalyst = async () => ({
      init: async () => {},
      analyze: async (fen) => ({
        fen,
        scoreWhiteCp: 20,
        depth: 12,
        bestSan: window.__gameBestSan,
        lines: [{ scoreWhiteCp: 20, depth: 12, pvSan: [window.__gameBestSan] }],
      }),
    });
  });
  await expect(page.locator('#btn-game-explain-move')).toBeEnabled();
  await page.locator('#btn-game-explain-move').click();
  const panel = page.locator('.move-walkthrough-player');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.move-walkthrough-caption')).toContainText('Explicación terminada', { timeout: 20000 });
  const text = await panel.locator('.move-walkthrough-caption').innerText();
  expect(text).toContain('de la partida');
  await panel.locator('.move-walkthrough-return').click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator('#btn-game-explain-move')).toBeEnabled();
});
