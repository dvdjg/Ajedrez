import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function capturedBars(page) {
  return page.evaluate(() => {
    const read = (selector) => [...document.querySelectorAll(`${selector} .captured img`)]
      .map((image) => (image.getAttribute('src') ?? '').split('/').pop());
    return {
      bottom: read('#player-bottom'),
      top: read('#player-top'),
      bottomMaterial: document.querySelector('#player-bottom .material-diff')?.textContent ?? '',
      topMaterial: document.querySelector('#player-top .material-diff')?.textContent ?? '',
    };
  });
}

test('Marcadores de capturas: el bando que captura recibe la pieza correcta y deshacer actualiza ambos marcadores', async ({ page }) => {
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
  await page.evaluate(async () => {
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
  });

  const play = async (from, to) => {
    await page.evaluate(({ from, to }) => {
      const view = window.ajedrezApp.views.game;
      const move = view.game.move({ from, to });
      if (!move) throw new Error(`Jugada ilegal ${from}${to}`);
      view.afterMove(move, { byEngine: move.color !== view.game.playerColor });
    }, { from, to });
  };

  await play('e2', 'e4');
  await play('d7', 'd5');
  await play('e4', 'd5');
  let bars = await capturedBars(page);
  expect(bars.bottom).toEqual(['bP.svg']);
  expect(bars.top).toEqual([]);
  expect(bars.bottomMaterial).toBe('+1');
  expect(bars.topMaterial).toBe('');

  await play('d8', 'd5');
  bars = await capturedBars(page);
  expect(bars.bottom).toEqual(['bP.svg']);
  expect(bars.top).toEqual(['wP.svg']);
  expect(bars.bottomMaterial).toBe('');
  expect(bars.topMaterial).toBe('');

  await play('b1', 'c3');
  await play('d5', 'd2');
  bars = await capturedBars(page);
  expect(bars.bottom).toEqual(['bP.svg']);
  expect(bars.top).toEqual(['wP.svg', 'wP.svg']);
  expect(bars.bottomMaterial).toBe('');
  expect(bars.topMaterial).toBe('+1');

  await page.locator('#btn-game-undo').click();
  await expect.poll(async () => (await capturedBars(page)).top).toHaveLength(1);
  bars = await capturedBars(page);
  expect(bars.bottom).toEqual(['bP.svg']);
  expect(bars.top).toEqual(['wP.svg']);
  expect(bars.bottomMaterial).toBe('');
  expect(bars.topMaterial).toBe('');
  await expect(page.locator('#game-board .cb-square[data-square="b1"]')).toHaveClass(/has-piece/);
  await expect(page.locator('#game-board .cb-square[data-square="d5"]')).toHaveClass(/has-piece/);

  await page.locator('#btn-game-undo').click();
  await expect.poll(async () => (await capturedBars(page)).bottom).toHaveLength(0);
  bars = await capturedBars(page);
  expect(bars.bottom).toEqual([]);
  expect(bars.top).toEqual([]);
  expect(await page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(2);
});

test('Análisis: los marcadores de capturas siguen al bando correcto al navegar por la línea', async ({ page }) => {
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
  await page.evaluate(() => {
    const app = window.ajedrezApp;
    const view = app.views.analysis;
    view.startAnalysisRun = () => {};
    app.navigate('analysis');
    view.loadPgn('1. e4 d5 2. exd5 Qxd5 3. Nc3 Qxd2+ *', { title: 'Capturas' });
    view.goTo(6, { animate: false, sequenceArrows: false });
  });
  const read = () => page.evaluate(() => {
    const collect = (selector) => [...document.querySelectorAll(`${selector} .captured img`)]
      .map((image) => (image.getAttribute('src') ?? '').split('/').pop());
    return {
      white: collect('#analysis-player-bottom'),
      black: collect('#analysis-player-top'),
    };
  });
  expect(await read()).toEqual({ white: ['bP.svg'], black: ['wP.svg', 'wP.svg'] });
  await page.evaluate(() => window.ajedrezApp.views.analysis.goTo(3, { animate: false, sequenceArrows: false }));
  expect(await read()).toEqual({ white: ['bP.svg'], black: [] });
  await page.evaluate(() => window.ajedrezApp.views.analysis.goTo(0, { animate: false, sequenceArrows: false }));
  expect(await read()).toEqual({ white: [], black: [] });
});
