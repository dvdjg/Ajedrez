import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const explorerStart = {
  white: 1000,
  draws: 500,
  black: 300,
  opening: null,
  moves: [
    { san: 'e4', uci: 'e2e4', white: 600, draws: 200, black: 200, opening: { eco: 'B00', name: "King's Pawn Game" } },
  ],
  topGames: [],
};
const explorerAfterE4 = {
  white: 700,
  draws: 300,
  black: 200,
  opening: { eco: 'B00', name: "King's Pawn Game" },
  moves: [{ san: 'e5', uci: 'e7e5', white: 400, draws: 180, black: 120 }],
};

async function stubSpeech(page) {
  await page.evaluate(() => {
    window.__spoken = [];
    window.ajedrezApp.speak = async (text) => {
      window.__spoken.push(String(text ?? ''));
      return true;
    };
  });
}

test('Jugadas reales en la partida: la respuesta elegida anuncia la jugada', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.route('**/explorer.lichess.ovh/**', async (route) => {
    const fen = new URL(route.request().url()).searchParams.get('fen') ?? '';
    await route.fulfill({ json: fen.includes('4P3') ? explorerAfterE4 : explorerStart });
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await stubSpeech(page);
  await page.evaluate(() => {
    const analyst = {
      analyze: async (fen) => ({
        fen,
        depth: 16,
        scoreWhiteCp: 20,
        mateForWhite: null,
        bestSan: 'e4',
        bestMove: { from: 'e2', to: 'e4' },
        lines: [{ pvSan: ['e4', 'e5'], scoreWhiteCp: 20, mateForWhite: null, depth: 16 }],
      }),
    };
    window.ajedrezApp.views.game.ensureAnalyst = async () => analyst;
  });
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await page.evaluate(() => { window.ajedrezApp.views.game.maybeEngineMove = () => {}; });
  await page.locator('[data-game-tab="book"]').click();
  await expect(page.locator('#game-book-content .game-book-row')).toHaveCount(1);
  await page.locator('#game-book-content [data-book-play="e4"]').click();
  await expect.poll(() => page.evaluate(() => window.__spoken.some((text) => text.includes('Peón a e4'))), { timeout: 15000 }).toBe(true);
  const responseSpeech = await page.evaluate(() => window.__spoken.find((text) => text.includes('Peón a e4')) ?? '');
  expect(responseSpeech.length).toBeGreaterThan('Peón a e4'.length);
});

test('Análisis: el botón de voz del tutor anuncia la jugada antes del comentario', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await stubSpeech(page);
  await page.evaluate(() => {
    const app = window.ajedrezApp;
    const view = app.views.analysis;
    view.loadPgn('1. e4 e5 2. Nf3 Nc6', { title: 'Demo' });
    const analysis = (fen) => ({
      fen,
      depth: 12,
      scoreWhiteCp: 20,
      mateForWhite: null,
      bestSan: 'e4',
      bestMove: { from: 'e2', to: 'e4' },
      lines: [{ pvSan: ['e4', 'e5'], scoreWhiteCp: 20, mateForWhite: null, depth: 12 }],
    });
    view.analyses = view.timeline.positions.map((position) => analysis(position.fen));
    app.navigate('analysis');
    view.goTo(1, { tab: 'coach' });
  });
  const listen = page.locator('#analysis-coach .coach-listen').first();
  await expect(listen).toBeVisible();
  await listen.evaluate((element) => element.click());
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e4');
  expect((await page.evaluate(() => window.__spoken.at(-1) ?? '')).length).toBeGreaterThan('Peón a e4'.length);
});

test('Chess960: la interfaz normal de partida anuncia la jugada', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => {
    window.__spoken = [];
    window.ajedrezApp.speak = async (text) => { window.__spoken.push(String(text ?? '')); return true; };
  });
  await page.locator('#home-open-editor').click();
  const modal = page.locator('.modal-board-editor');
  await expect(modal).toBeVisible();
  await modal.locator('#editor-preset').selectOption('chess960');
  await page.waitForTimeout(350);
  expect(await page.evaluate(() => window.__spoken.length)).toBe(0);
  await modal.getByRole('button', { name: /Jugar desde aquí/ }).click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && window.ajedrezApp.views.game?.game?.chess960 && window.ajedrezApp.views.game.game.ply === 0);
  await expect.poll(() => page.evaluate(() => window.__spoken.find((text) => text.includes('Chess960')) ?? '')).toContain('Chess960');
  const intro = await page.evaluate(() => window.__spoken.find((text) => text.includes('Chess960')) ?? '');
  expect(intro).not.toContain('posición personalizada');
  expect(intro).not.toContain('enroque');
  await expect(page.locator('#game-mode-pill')).toHaveText('Chess960');
  await expect(page.locator('#game-diamond-badge')).toContainText('Partida Brillante');
  await page.evaluate(() => {
    window.ajedrezApp.views.game.maybeEngineMove = async () => {};
    window.__spoken = [];
  });
  const move = await page.evaluate(() => {
    const game = window.ajedrezApp.views.game.game;
    for (const file of 'abcdefgh') {
      const from = `${file}2`;
      const moves = game.legalMovesFrom(from).filter((item) => item.to.endsWith('3') || item.to.endsWith('4'));
      if (moves.length) return { from, to: moves[0].to };
    }
    return null;
  });
  expect(move).not.toBeNull();
  await page.locator(`#game-board .cb-square[data-square="${move.from}"]`).click();
  await page.locator(`#game-board .cb-square[data-square="${move.to}"]`).click();
  await expect.poll(() => page.evaluate((to) => window.__spoken.some((text) => text.includes(`Peón a ${to}`)), move.to)).toBe(true);
  const spoken = await page.evaluate(() => window.__spoken.find((text) => text.includes('Peón a ')) ?? '');
  expect(spoken.length).toBeGreaterThan(`Peón a ${move.to}`.length);
});

test('Partida: el botón de voz de una entrada del tutor anuncia la jugada', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({ version: 4, speechEnabled: false }));
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await stubSpeech(page);
  await page.locator('#game-board .cb-square[data-square="e2"]').click();
  await page.locator('#game-board .cb-square[data-square="e4"]').click();
  await page.waitForFunction(() => window.ajedrezApp.views.game.game.coachEntries?.some((entry) => entry.san === 'e4' && entry.text));
  await page.locator('[data-game-tab="coach"]').click();
  await page.locator('#coach-feed .coach-entry.is-player .coach-speak').first().click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e4');
  expect(await page.evaluate(() => window.__spoken.at(-1) ?? '')).not.toBe('Peón a e4.');
});


test('Chess960: el narrador amplía la explicación del enroque en nivel ampliado', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({ version: 4, language: 'es', commentaryLevel: 'extended' }));
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => {
    window.__spoken = [];
    window.ajedrezApp.speak = async (text) => { window.__spoken.push(String(text ?? '')); return true; };
  });
  await page.locator('#home-open-editor').click();
  const modal = page.locator('.modal-board-editor');
  await modal.locator('#editor-preset').selectOption('chess960');
  await modal.getByRole('button', { name: /Jugar desde aquí/ }).click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && window.ajedrezApp.views.game?.game?.chess960);
  await expect.poll(() => page.evaluate(() => window.__spoken.find((text) => text.includes('Chess960')) ?? '')).toContain('enroque');
  const intro = await page.evaluate(() => window.__spoken.find((text) => text.includes('Chess960')) ?? '');
  expect(intro).toContain('rey a g1 o c1');
  expect(intro).toContain('torre a f1 o d1');
});

test('Partida: las amenazas solo se avisan en nivel Amenazas, sin repetir las mantenidas', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));

  const prepare = async (commentaryLevel, startFen) => {
    await page.evaluate(async ({ level, fen }) => {
      const app = window.ajedrezApp;
      window.__spoken = [];
      window.__resolveSpeak = null;
      app.updateSetting({ speechEnabled: false, narratePlayerMoves: true, commentaryLevel: level, showEval: false });
      app.activeGame = null;
      app.navigate('game');
      await app.views.game.startNew({ mode: 'engine', color: 'w', rivalId: 'standard', startFen: fen });
      app.views.game.maybeEngineMove = async () => {};
      app.getAnalystCached = () => null;
      app.ensureAnalyst = async () => ({
        analyze: async (fen) => ({
          fen, depth: 12, scoreWhiteCp: 20, mateForWhite: null, bestSan: 'Nf3',
          bestMove: { from: 'g1', to: 'f3' },
          lines: [{ pvSan: ['Nf3'], scoreWhiteCp: 20, mateForWhite: null, depth: 12 }],
        }),
      });
      app.speak = (text) => {
        window.__spoken.push(String(text ?? ''));
        return new Promise((resolve) => { window.__resolveSpeak = resolve; });
      };
      if (app.speech) app.speech.cancel = () => {};
      app.updateSetting({ speechEnabled: true });
    }, { level: commentaryLevel, fen: startFen });
  };

  const playWhite = async (from, to) => {
    await page.locator(`#game-board .cb-square[data-square="${from}"]`).click();
    await page.locator(`#game-board .cb-square[data-square="${to}"]`).click();
    await expect.poll(() => page.evaluate(() => window.__spoken.length)).toBeGreaterThan(0);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };

  const releaseSpeech = async () => {
    await page.evaluate(() => { window.__resolveSpeak?.(true); });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };

  const afterE4E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  const threatFen = '4k3/8/8/4p3/8/8/6P1/4K1N1 w - - 0 1';
  const maintainedFen = '4k3/8/8/4p3/8/5N2/P7/4K3 w - - 0 2';

  // En nivel Normal no hay aviso hablado ni marcas de amenaza.
  await prepare('normal', afterE4E5);
  await playWhite('g1', 'f3');
  expect(await page.evaluate(() => window.__spoken.at(-1) ?? '')).not.toMatch(/amenaza/i);
  await expect(page.locator('#game-board .cb-threat-mark')).toHaveCount(0);
  await page.evaluate(() => { window.__resolveSpeak?.(true); });

  // En jugadas de apertura no se anuncia si crea amenazas, ni siquiera en nivel Amenazas.
  await prepare('threats', afterE4E5);
  await playWhite('g1', 'f3');
  expect(await page.evaluate(() => window.__spoken.at(-1) ?? '')).not.toMatch(/amenaza/i);
  await expect(page.locator('#game-board .cb-threat-mark[data-square="e5"]')).toHaveCount(1);
  await releaseSpeech();

  // Fuera de la apertura se avisa de la nueva amenaza sobre e5 y se marca.
  await prepare('threats', threatFen);
  await playWhite('g1', 'f3');
  expect(await page.evaluate(() => window.__spoken.at(-1) ?? '')).toMatch(/amenaza.*e5/i);
  await expect(page.locator('#game-board .cb-threat-mark[data-square="e5"]')).toHaveCount(1);
  await releaseSpeech();
  await expect(page.locator('#game-board .cb-threat-mark[data-square="e5"]')).toHaveCount(1);
  await page.locator('#game-commentary-level').selectOption('normal');
  await expect(page.locator('#game-board .cb-threat-mark')).toHaveCount(0);
  await page.locator('#game-commentary-level').selectOption('threats');
  await expect(page.locator('#game-board .cb-threat-mark[data-square="e5"]')).toHaveCount(1);

  // Una amenaza que ya existía se marca, pero el narrador no dice que se haya creado.
  await prepare('threats', maintainedFen);
  await playWhite('a2', 'a3');
  const maintainedSpeech = await page.evaluate(() => window.__spoken.at(-1) ?? '');
  expect(maintainedSpeech).not.toMatch(/amenaza/i);
  await expect(page.locator('#game-board .cb-threat-mark[data-square="e5"]')).toHaveCount(1);
  await releaseSpeech();
  await expect(page.locator('#game-board .cb-threat-mark[data-square="e5"]')).toHaveCount(1);
});

test('Partida: movimientos rápidos no silencian al narrador y solo comenta la última', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({
        version: 4, speechEnabled: true, commentaryLevel: 'normal', narratePlayerMoves: true,
      }));
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await page.evaluate(() => {
    const app = window.ajedrezApp;
    const view = app.views.game;
    window.__spoken = [];
    window.__pendingAnalyses = [];
    app.speak = async (text) => { window.__spoken.push(String(text ?? '')); return true; };
    app.getAnalystCached = () => null;
    view.ensureAnalyst = async () => ({
      analyze: (fen) => new Promise((resolve) => {
        window.__pendingAnalyses.push({ fen, resolve });
      }),
    });
    view.startAnalysisPipeline = () => {};
    view.startBackgroundGameAnalysis = () => {};
    view.handleGameAnalysisState = () => {};
    view.renderGameAnalysis = () => {};
    view.maybeEngineMove = async () => {};
    view.analysisEnabled = true;
    view.annotated = new Set();
    const apply = (from, to, byEngine = false) => {
      const game = view.game;
      const move = game.move({ from, to });
      if (!move) throw new Error(`Movimiento inválido ${from}${to}`);
      view.afterMove(move, { byEngine });
      return { before: move.before, after: move.after, san: move.san };
    };
    window.__rapidMoves = [
      apply('e2', 'e4'),
      apply('e7', 'e5', true),
      apply('g1', 'f3'),
    ];
  });
  await page.waitForFunction(() => window.__pendingAnalyses.length >= 6);
  const latestSpeech = await page.evaluate(async () => {
    const view = window.ajedrezApp.views.game;
    const pending = window.__pendingAnalyses;
    const latest = window.__rapidMoves.at(-1);
    const analysis = (fen) => ({
      fen, depth: 12, scoreWhiteCp: 20, mateForWhite: null, bestSan: 'Nf3',
      bestMove: { from: 'g1', to: 'f3' },
      lines: [{ pvSan: ['Nf3'], scoreWhiteCp: 20, mateForWhite: null, depth: 12 }],
    });
    const resolveFor = (move) => {
      for (let index = pending.length - 1; index >= 0; index -= 1) {
        if (pending[index].fen === move.before || pending[index].fen === move.after) {
          pending[index].resolve(analysis(pending[index].fen));
          pending.splice(index, 1);
        }
      }
    };
    resolveFor(latest);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const first = [...window.__spoken];
    resolveFor(window.__rapidMoves[0]);
    resolveFor(window.__rapidMoves[1]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { first, after: [...window.__spoken] };
  });
  expect(latestSpeech.first.some((text) => /Caballo a f3/.test(text))).toBe(true);
  expect(latestSpeech.after).toEqual(latestSpeech.first);
  expect(latestSpeech.after).toHaveLength(1);
});

test('Partida: cambiar el nivel de comentarios no corta la voz ni bloquea la siguiente narración', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({
        version: 4, language: 'es', speechEnabled: true, commentaryLevel: 'normal', narratePlayerMoves: true, showEval: false,
      }));
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(async () => {
    const app = window.ajedrezApp;
    const { Game } = await import('/src/core/game.js');
    const view = app.views.game;
    app.navigate('game');
    const game = Game.fromPgn('[Event "Test"]\n\n1. e4 e5 2. Nf3 Nc6 *', {
      mode: 'engine', playerColor: 'w', levelId: 'intermedio', rivalId: 'standard',
    });
    view.game = game;
    app.activeGame = game;
    view.analysisEnabled = true;
    view.resultHandled = false;
    view.startAnalysisPipeline = () => {};
    view.startBackgroundGameAnalysis = () => {};
    view.maybeEngineMove = async () => {};
    view.annotated = new Set();
    app.getAnalystCached = () => null;
    view.ensureAnalyst = async () => ({
      analyze: async (fen) => ({
        fen, depth: 12, scoreWhiteCp: 20, mateForWhite: null, bestSan: 'Nf3',
        bestMove: { from: 'g1', to: 'f3' },
        lines: [{ pvSan: ['Nf3'], scoreWhiteCp: 20, mateForWhite: null, depth: 12 }],
      }),
    });
    window.__speaks = [];
    window.__cancels = 0;
    const originalCancel = app.speech.cancel.bind(app.speech);
    app.speech.cancel = () => {
      window.__cancels += 1;
      return originalCancel();
    };
    app.speech.speak = (text) => {
      window.__speaks.push(String(text ?? ''));
      return new Promise(() => {});
    };
    view.renderAll({ animate: false });
    const move = game.move({ from: 'f1', to: 'c4' });
    view.afterMove(move, { byEngine: false });
  });
  await expect.poll(() => page.evaluate(() => window.__speaks.length)).toBe(1);
  await page.evaluate(() => { window.__cancels = 0; });
  await page.locator('#game-commentary-level').selectOption('extended');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.settings.commentaryLevel)).toBe('extended');
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => ({ cancels: window.__cancels, speaks: window.__speaks.length }))).toEqual({ cancels: 0, speaks: 1 });
  await page.evaluate(() => {
    const view = window.ajedrezApp.views.game;
    const move = view.game.move({ from: 'g8', to: 'f6' });
    view.afterMove(move, { byEngine: true });
  });
  await expect.poll(() => page.evaluate(() => window.__speaks.length)).toBe(2);
  await page.evaluate(() => window.ajedrezApp.speech.cancel());
});
