import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const PGN = `[Event "Prueba de pista"]
[Site "Ajedrez"]
[Date "2026.12.23"]
[Round "-"]
[White "Tú"]
[Black "Stockfish · Principiante"]
[Result "*"]

1. d4 d5 2. e3 e6 3. Nf3 Nf6 4. Bd3 c5 5. b3 b6 6. Bb2 Ba6 7. Nbd2 Bd6 8. Ne5 cxd4
9. exd4 h6 10. f4 Bb4 11. O-O Bxd3 12. cxd3 Bd6 13. Ndf3 Nh7 14. g3 O-O 15. a4 Qe8
16. Rc1 f6 17. Ng4 Nc6 18. Nh4 Ne7 19. Qe2 Kf7 20. Rce1 Qd7 21. Ne5+ fxe5 22. fxe5+ Ke8
23. Qh5+ Kd8 24. exd6 Qxd6 25. Rxf8+ Nxf8 26. Qf7 Kc7 27. Nf5 Qb4 28. Rc1+ Kd7
29. Bc3 Rc8 30. Bxb4 Rxc1+ 31. Kg2 exf5 32. Qxe7+ Kc8 33. Qxf8+ Kc7 34. Qd6+ Kc8
35. Qf8+ Kd7 36. Qd6+ Kc8 *`;

test('Pista: contempla repeticiones y evita Qf8+ cuando sería tablas teniendo ventaja', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await page.evaluate(async (pgn) => {
    const app = window.ajedrezApp;
    const { Game } = await import('/src/core/game.js');
    const view = app.views.game;
    view.startAnalysisPipeline = () => {};
    view.startBackgroundGameAnalysis = () => {};
    view.maybeEngineMove = async () => {};
    const game = Game.fromPgn(pgn, {
      mode: 'engine', playerColor: 'w', levelId: 'intermedio', rivalId: 'standard',
    });
    view.game = game;
    app.activeGame = game;
    view.viewActive = true;
    view.analysisEnabled = true;
    view.resultHandled = false;
    view.orientation = 'w';
    view.board.setOrientation('w', { animate: false });
    view.arrows = [];
    view.renderAll({ animate: false });
    window.__hintCapture = null;
    window.__hintSpeech = [];
    app.speak = async (text) => { window.__hintSpeech.push(String(text)); return true; };
    const originalEnsure = view.ensureAnalyst.bind(view);
    view.ensureAnalyst = async () => {
      const analyst = await originalEnsure();
      return {
        analyze: async (fen, options = {}) => {
          const result = await analyst.analyze(fen, options);
          window.__hintCapture = { fen, options, result, currentFen: game.fen };
          return result;
        },
      };
    };
  }, PGN);
  await page.locator('#btn-game-hint').click();
  await expect.poll(() => page.evaluate(() => Boolean(window.__hintCapture)), { timeout: 30000 }).toBe(true);
  const captured = await page.evaluate(() => ({
    currentFen: window.__hintCapture.currentFen,
    history: window.__hintCapture.options.history,
    bestMove: window.__hintCapture.result.bestMove,
    bestSan: window.__hintCapture.result.bestSan,
    arrows: window.ajedrezApp.views.game.arrows,
  }));
  expect(captured.currentFen).toContain(' w ');
  expect(captured.history?.fen).toContain('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq');
  expect(captured.history?.moves).toHaveLength(72);
  expect(captured.history?.moves.slice(0, 4)).toEqual(['d2d4', 'd7d5', 'e2e3', 'e7e6']);
  expect(captured.bestMove).not.toBeNull();
  expect(`${captured.bestMove.from}${captured.bestMove.to}`).not.toBe('d6f8');
  expect(captured.bestSan).not.toBe('Qf8+');
  expect(captured.arrows[0]).toMatchObject({ from: captured.bestMove.from, to: captured.bestMove.to });
  await expect.poll(() => page.evaluate(() => window.__hintSpeech.length)).toBe(1);
  const speech = await page.evaluate(() => window.__hintSpeech[0]);
  expect(speech).toMatch(/^Prueba .+\. .+/);
});

test('Pista: marca cada alternativa con una flecha temporal al nombrarla', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(async () => {
    const app = window.ajedrezApp;
    const { Game } = await import('/src/core/game.js');
    const view = app.views.game;
    view.startAnalysisPipeline = () => {};
    view.startBackgroundGameAnalysis = () => {};
    view.maybeEngineMove = async () => {};
    const game = new Game({ mode: 'engine', playerColor: 'w', levelId: 'intermedio', rivalId: 'standard' });
    view.game = game;
    app.activeGame = game;
    view.viewActive = true;
    view.analysisEnabled = true;
    view.resultHandled = false;
    view.orientation = 'w';
    view.board.setOrientation('w', { animate: false });
    view.arrows = [];
    view.renderAll({ animate: false });
    view.updateButtons?.();
    view.ensureAnalyst = async () => ({
      analyze: async (fen) => ({
        fen,
        turn: 'w',
        bestMove: { from: 'g1', to: 'f3' },
        bestSan: 'Nf3',
        bestUci: 'g1f3',
        scoreWhiteCp: 25,
        mateForWhite: null,
        top: { multipv: 1, scoreWhiteCp: 25, mateForWhite: null, pvSan: ['Nf3'] },
        lines: [
          { multipv: 1, scoreWhiteCp: 25, mateForWhite: null, pvSan: ['Nf3'] },
          { multipv: 2, scoreWhiteCp: 20, mateForWhite: null, pvSan: ['d4'] },
          { multipv: 3, scoreWhiteCp: 0, mateForWhite: null, pvSan: ['e4'] },
        ],
        depth: 12,
      }),
    });
    window.__hintSpeak = null;
    window.__resolveHintSpeech = null;
    app.speak = (text, options) => {
      window.__hintSpeak = { text, options };
      return new Promise((resolve) => { window.__resolveHintSpeech = resolve; });
    };
  });
  await page.evaluate(() => window.ajedrezApp.navigate('game'));
  await page.locator('#btn-game-hint').click();
  await expect.poll(() => page.evaluate(() => Boolean(window.__hintSpeak))).toBe(true);
  const cues = await page.evaluate(async () => {
    const { findSpeechCueIndices } = await import('/src/ui/speechSync.js');
    return findSpeechCueIndices(window.__hintSpeak.text, ['Peón a d4', 'Peón a e4']);
  });
  expect(cues).toHaveLength(2);
  expect(cues.every((cue) => Number.isFinite(cue))).toBe(true);
  const arrowState = () => page.evaluate(() => window.ajedrezApp.views.game.board.narrationArrows ?? []);
  expect(await arrowState()).toEqual([]);

  await page.evaluate((cue) => {
    const options = window.__hintSpeak.options;
    options.onStart?.();
    options.onBoundary?.({ charIndex: 0 });
    options.onBoundary?.({ charIndex: cue });
  }, cues[0]);
  await expect.poll(async () => (await arrowState())[0] ?? null).toEqual({ from: 'd2', to: 'd4' });
  await page.waitForTimeout(600);
  expect(await arrowState()).toEqual([]);

  await page.evaluate((cue) => {
    window.__hintSpeak.options.onBoundary?.({ charIndex: cue });
  }, cues[1]);
  await expect.poll(async () => (await arrowState())[0] ?? null).toEqual({ from: 'e2', to: 'e4' });
  await page.waitForTimeout(600);
  expect(await arrowState()).toEqual([]);
  await page.evaluate(() => window.__resolveHintSpeech?.(true));
});
