import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const DEMO_PGN = `[Event "Clase"]
[Site "Ajedrez"]
[Date "2026.12.23"]
[Round "-"]
[White "Blancas"]
[Black "Negras"]
[Result "*"]

1. e4 e5 *`;

const PIN_PGN = `[Event "Clavada"]
[Site "Ajedrez"]
[Date "2026.12.23"]
[Round "-"]
[White "Blancas"]
[Black "Negras"]
[SetUp "1"]
[FEN "4k3/8/8/2b5/8/8/3N4/4K3 b - - 0 1"]
[Result "*"]

1... Bb4 *`;

const DISCOVERED_PGN = `[Event "Descubierto"]
[Site "Ajedrez"]
[Date "2026.12.23"]
[Round "-"]
[White "Blancas"]
[Black "Negras"]
[SetUp "1"]
[FEN "4k3/4q3/8/8/8/8/4N3/K3R3 w - - 0 1"]
[Result "*"]

1. Nd4 *`;

async function waitApp(page) {
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
}

async function loadAnalysis(page, pgn) {
  await page.evaluate((text) => {
    const app = window.ajedrezApp;
    const view = app.views.analysis;
    view.loadPgn(text, { title: 'Clase', playerColor: 'w' });
    if (view.isAnalysisRunning()) view.stopAnalysisRun();
    app.navigate('analysis');
  }, pgn);
  await expect(page.locator('#analysis-content')).toBeVisible();
  await page.locator('[data-analysis-tab="coach"]').click();
  await expect(page.locator('#analysis-narration-mode')).toBeVisible();
}

const analysis = (fen, bestMove = { from: 'g1', to: 'f3' }, bestSan = 'Nf3') => ({
  fen, depth: 18, scoreWhiteCp: 20, mateForWhite: null,
  bestMove, bestSan, lines: [{ pvSan: [bestSan], scoreWhiteCp: 20, mateForWhite: null, depth: 18 }],
});

test('Análisis: flechas azul y amarilla secuenciales durante la reproducción y modo sin narración', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await loadAnalysis(page, DEMO_PGN);
  await page.evaluate(() => {
    const view = window.ajedrezApp.views.analysis;
    window.__spoken = [];
    window.ajedrezApp.speak = async (text) => { window.__spoken.push(String(text ?? '')); return true; };
    view.analyses = view.timeline.positions.map((position) => ({
      fen: position.fen, depth: 18, scoreWhiteCp: 20, mateForWhite: null,
      bestSan: 'Nf3', bestMove: { from: 'g1', to: 'f3' }, lines: [],
    }));
    view.qualities = view.timeline.moves.map(() => ({ key: 'good', symbol: '✓', cpLoss: 5 }));
    view.analysisComplete = true;
    view.analyzedDepthKey = view.depthKey;
    view.analysisDirty = false;
    view.renderAll();
  });
  await page.locator('#analysis-narration-mode').selectOption('off');
  await expect(page.locator('#analysis-narration-mode')).toHaveValue('off');
  await page.locator('#btn-nav-play').click();
  await page.waitForFunction(() => window.ajedrezApp.views.analysis.currentIndex === 1);
  const early = await page.evaluate(() => window.ajedrezApp.views.analysis.board.currentArrows
    .map((arrow) => ({ from: arrow.from, to: arrow.to })));
  expect(early).toContainEqual({ from: 'e2', to: 'e4' });
  expect(early.some((arrow) => arrow.from === 'g1' && arrow.to === 'f3')).toBe(false);
  await expect.poll(() => page.evaluate(() => {
    const arrows = window.ajedrezApp.views.analysis.board.currentArrows;
    return arrows.some((arrow) => arrow.from === 'e2' && arrow.to === 'e4')
      && arrows.some((arrow) => arrow.from === 'g1' && arrow.to === 'f3');
  })).toBe(true);
  expect(await page.evaluate(() => window.__spoken)).toEqual([]);
  await page.locator('#btn-nav-play').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.analysis.playing)).toBe(false);
});

test('Análisis: modo clave explica el error, mejor alternativa y anima ida y vuelta de la variante', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await loadAnalysis(page, DEMO_PGN);
  await page.evaluate(() => {
    const view = window.ajedrezApp.views.analysis;
    window.__speech = [];
    window.ajedrezApp.speak = async (text) => {
      window.__speech.push(String(text ?? ''));
      return true;
    };
    const analysis = (fen, bestMove, bestSan) => ({
      fen, depth: 18, scoreWhiteCp: 20, mateForWhite: null,
      bestMove, bestSan, lines: [],
    });
    view.analyses = [
      analysis(view.timeline.positions[0].fen, { from: 'd2', to: 'd4' }, 'd4'),
      analysis(view.timeline.positions[1].fen, { from: 'e7', to: 'e5' }, 'e5'),
      analysis(view.timeline.positions[2].fen, { from: 'g1', to: 'f3' }, 'Nf3'),
    ];
    view.analyses[0].lines = [{ pvSan: ['d4', 'd5'], scoreWhiteCp: 20, mateForWhite: null, depth: 18 }];
    view.qualities = [
      { key: 'mistake', symbol: '?', cpLoss: 140, bestSan: 'd4' },
      { key: 'good', symbol: '✓', cpLoss: 5, bestSan: 'e5' },
    ];
    view.analysisComplete = true;
    view.analyzedDepthKey = view.depthKey;
    view.analysisDirty = false;
    window.__previewCalls = [];
    const originalPreview = view.renderPreview.bind(view);
    view.renderPreview = (options = {}) => {
      window.__previewCalls.push({
        step: view.preview?.step ?? null,
        reverse: Boolean(options.reverse),
        animate: options.animate !== false,
      });
      return originalPreview(options);
    };
    view.renderAll();
  });
  await page.locator('#analysis-narration-mode').selectOption('key');
  await page.locator('#btn-nav-play').click();
  await expect.poll(() => page.evaluate(() => window.__speech.length), { timeout: 10000 }).toBeGreaterThan(0);
  const speech = await page.evaluate(() => window.__speech[0] ?? '');
  expect(speech).toContain('Juegan las blancas');
  expect(speech).toMatch(/no vio una continuación más sólida/i);
  expect(speech).toMatch(/(Peón a d4|d4)/);
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.analysis.preview?.auto ?? false), { timeout: 10000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => {
    const v = window.ajedrezApp.views.analysis;
    return !v.playing && !v.preview && v.currentIndex === 2;
  }), { timeout: 20000 }).toBe(true);
  const result = await page.evaluate(() => ({
    speech: window.__speech,
    previewCalls: window.__previewCalls,
    currentIndex: window.ajedrezApp.views.analysis.currentIndex,
    preview: window.ajedrezApp.views.analysis.preview,
  }));
  expect(result.speech).toHaveLength(1);
  expect(result.currentIndex).toBe(2);
  expect(result.preview).toBeNull();
  const forward = result.previewCalls.filter((call) => call.animate && !call.reverse && call.step > 0);
  const reverse = result.previewCalls.filter((call) => call.animate && call.reverse);
  expect(forward.length).toBeGreaterThan(0);
  expect(reverse.length).toBeGreaterThan(0);
  const lastForward = result.previewCalls.lastIndexOf(forward.at(-1));
  const reverseAfterForward = result.previewCalls
    .slice(lastForward + 1)
    .filter((call) => call.animate && call.reverse);
  expect(reverseAfterForward.length).toBeGreaterThan(0);
  expect(reverseAfterForward.at(-1).step).toBe(0);
});

test('Análisis: modo completo muestra piezas amenazadas, también por descubierto', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await loadAnalysis(page, DISCOVERED_PGN);
  await page.evaluate(() => {
    const view = window.ajedrezApp.views.analysis;
    window.__speech = [];
    window.__resolveSpeech = null;
    window.ajedrezApp.speak = (text) => {
      window.__speech.push(String(text ?? ''));
      return new Promise((resolve) => { window.__resolveSpeech = resolve; });
    };
    view.qualities = [null];
    view.analyses = [null, null];
    view.analysisComplete = true;
    view.analyzedDepthKey = view.depthKey;
    view.analysisDirty = false;
    view.renderAll();
  });
  await page.locator('#analysis-narration-mode').selectOption('full');
  await page.locator('#btn-nav-play').click();
  await expect.poll(() => page.evaluate(() => window.__speech.length), { timeout: 10000 }).toBeGreaterThan(0);
  const speech = await page.evaluate(() => window.__speech[0] ?? '');
  expect(speech).toMatch(/amenaza/i);
  expect(speech).toMatch(/dama en e7/i);
  await expect(page.locator('#analysis-board .cb-threat-mark[data-square="e7"]')).toHaveCount(1);
  expect(await page.evaluate(() => window.ajedrezApp.views.analysis.activeThreatSquares)).toContain('e7');
  await page.evaluate(() => { window.__resolveSpeech?.(true); });
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.analysis.playing), { timeout: 10000 }).toBe(false);
});

test('Análisis: modo completo canta la clavada absoluta al rey', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await loadAnalysis(page, PIN_PGN);
  await page.evaluate(() => {
    const view = window.ajedrezApp.views.analysis;
    window.__speech = [];
    window.__resolveSpeech = null;
    window.ajedrezApp.speak = (text) => {
      window.__speech.push(String(text ?? ''));
      return new Promise((resolve) => { window.__resolveSpeech = resolve; });
    };
    view.qualities = [null];
    view.analyses = [null, null];
    view.analysisComplete = true;
    view.analyzedDepthKey = view.depthKey;
    view.analysisDirty = false;
    view.renderAll();
  });
  await page.locator('#analysis-narration-mode').selectOption('full');
  await page.locator('#btn-nav-play').click();
  await expect.poll(() => page.evaluate(() => window.__speech.length), { timeout: 10000 }).toBeGreaterThan(0);
  const speech = await page.evaluate(() => window.__speech[0] ?? '');
  expect(speech).toMatch(/clavada absoluta/i);
  expect(speech).toMatch(/caballo en d2/i);
  expect(speech).toMatch(/rey/i);
  await page.evaluate(() => { window.__resolveSpeech?.(true); });
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.analysis.playing), { timeout: 10000 }).toBe(false);
});

test('Análisis: en modo clave espera la clasificación, prepara la voz antes de mover y no avanza hasta terminar la locución', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await page.evaluate(() => {
    const view = window.ajedrezApp.views.analysis;
    view.startAnalysisRun = () => {};
    view.autoAnalysisRunner.stop();
    view.requestScene = () => {};
    view.analyzeIndex = async () => null;
    view.tryClassify = () => {};
    view.ensureAnalyst = () => new Promise(() => {});
  });
  await loadAnalysis(page, '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *');
  await page.evaluate(() => {
    const app = window.ajedrezApp;
    const view = app.views.analysis;
    window.clearTimeout(view.prepareNarrationTimer);
    view.prepareNarrationTimer = null;
    view.preparedNarrationKey = null;
    view.preparedNarrationPromise = null;
    view.analyses = view.timeline.positions.map((position) => ({
      fen: position.fen, depth: 18, scoreWhiteCp: 20, mateForWhite: null,
      bestSan: 'Nf3', bestMove: { from: 'g1', to: 'f3' }, lines: [],
    }));
    view.qualities = view.timeline.moves.map(() => null);
    view.analysisComplete = false;
    view.autoAnalysisPhase = 'quick';
    view.narrationMode = 'key';
    view.narrationSelect.value = 'key';
    window.__spoken = [];
    window.__prepareCalls = [];
    window.__resolvePrepare = null;
    window.__resolveSpeak = null;
    app.prepareSpeech = (text) => {
      window.__prepareCalls.push(String(text ?? ''));
      return new Promise((resolve) => { window.__resolvePrepare = resolve; });
    };
    app.speak = (text) => {
      window.__spoken.push(String(text ?? ''));
      return new Promise((resolve) => { window.__resolveSpeak = resolve; });
    };
    view.renderAll();
  });
  await page.locator('#btn-nav-play').click();
  await page.waitForTimeout(1700);
  expect(await page.evaluate(() => window.ajedrezApp.views.analysis.currentIndex)).toBe(0);
  expect(await page.evaluate(() => window.__prepareCalls.length)).toBe(0);

  await page.evaluate(() => {
    const view = window.ajedrezApp.views.analysis;
    view.qualities[0] = { key: 'best', symbol: '★', cpLoss: 0, bestSan: 'Nf3' };
  });
  await expect.poll(() => page.evaluate(() => window.__prepareCalls.length)).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.ajedrezApp.views.analysis.currentIndex)).toBe(0);
  expect(await page.evaluate(() => window.__spoken.length)).toBe(0);

  await page.evaluate(() => window.__resolvePrepare?.(true));
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.analysis.currentIndex)).toBe(1);
  await expect.poll(() => page.evaluate(() => window.__spoken.length)).toBe(1);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.ajedrezApp.views.analysis.currentIndex)).toBe(1);

  await page.evaluate(() => window.__resolveSpeak?.(true));
  await page.waitForTimeout(900);
  expect(await page.evaluate(() => window.ajedrezApp.views.analysis.currentIndex)).toBe(1);
  await page.evaluate(() => window.ajedrezApp.views.analysis.stopPlayback({ request: false }));
});

test('Análisis: prepara el audio de la siguiente jugada mientras se reproduce la locución actual', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await page.evaluate(() => {
    const view = window.ajedrezApp.views.analysis;
    view.startAnalysisRun = () => {};
    view.autoAnalysisRunner.stop();
    view.requestScene = () => {};
    view.analyzeIndex = async () => null;
    view.tryClassify = () => {};
    view.ensureAnalyst = () => new Promise(() => {});
  });
  await loadAnalysis(page, '1. e4 e5 *');
  await page.evaluate(() => {
    const app = window.ajedrezApp;
    const view = app.views.analysis;
    window.clearTimeout(view.prepareNarrationTimer);
    view.prepareNarrationTimer = null;
    view.preparedNarrationKey = null;
    view.preparedNarrationPromise = null;
    view.analyses = view.timeline.positions.map((position) => ({
      fen: position.fen, depth: 18, scoreWhiteCp: 20, mateForWhite: null,
      bestSan: 'Nf3', bestMove: { from: 'g1', to: 'f3' }, lines: [],
    }));
    view.qualities = view.timeline.moves.map(() => ({ key: 'good', symbol: '✓', cpLoss: 5 }));
    view.analysisComplete = true;
    view.autoAnalysisPhase = 'idle';
    view.narrationMode = 'full';
    view.narrationSelect.value = 'full';
    window.__prepared = [];
    window.__spoken = [];
    window.__resolveSpeak = null;
    app.prepareSpeech = async (text) => {
      window.__prepared.push(String(text ?? ''));
      return true;
    };
    app.speak = (text) => {
      window.__spoken.push(String(text ?? ''));
      return new Promise((resolve) => { window.__resolveSpeak = resolve; });
    };
    view.renderAll();
  });
  await page.locator('#btn-nav-play').click();
  await expect.poll(() => page.evaluate(() => window.__spoken.length)).toBe(1);
  const firstSpeech = await page.evaluate(() => window.__spoken[0]);
  await expect.poll(() => page.evaluate(() => window.__prepared.some((text) => text !== window.__spoken[0] && /e5/.test(text)))).toBe(true);
  expect(await page.evaluate(() => window.__spoken.length)).toBe(1);
  expect(await page.evaluate(() => window.ajedrezApp.views.analysis.currentIndex)).toBe(1);
  expect(firstSpeech).toMatch(/e4/i);
  await page.evaluate(() => window.__resolveSpeak?.(true));
  await expect.poll(() => page.evaluate(() => window.__spoken.length), { timeout: 5000 }).toBeGreaterThan(1);
  await page.evaluate(() => window.ajedrezApp.views.analysis.stopPlayback({ request: false }));
});
