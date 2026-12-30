import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const FEN = '1q2r1k1/5n2/4p3/1r1p1p1N/3PP1pP/2P5/6P1/4QRK1 b - - 0 1';
const ANALYSIS = {
  bestMove: { from: 'd5', to: 'e4' },
  bestSan: 'dxe4',
  scoreWhiteCp: -430,
  lines: [
    { multipv: 1, scoreWhiteCp: -430, pvSan: ['dxe4', 'c4', 'Rb3', 'Qd2', 'e3'] },
    { multipv: 2, scoreWhiteCp: -403, pvSan: ['Kh8', 'e5', 'Rb7'] },
    { multipv: 3, scoreWhiteCp: -369, pvSan: ['Kf8', 'e5', 'Qa7'] },
  ],
};
const REPLY_ANALYSIS = {
  bestSan: 'Kg7',
  lines: [{ scoreWhiteCp: -475, pvSan: ['Kg7', 'Nh5+'] }],
};

test('Explicar pista: reproduce la línea, la respuesta incómoda y las alternativas, y vuelve a la posición', async ({ page }) => {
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
  await page.evaluate(async ({ fen, analysis, replyAnalysis }) => {
    const app = window.ajedrezApp;
    const view = app.views.game;
    app.navigate('game');
    view.initializeEngine = async () => {};
    view.maybeEngineMove = async () => {};
    view.startAnalysisPipeline = () => {};
    view.startBackgroundGameAnalysis = () => {};
    await view.startNew({
      mode: 'engine',
      color: 'b',
      rivalId: 'standard',
      levelId: 'intermedio',
      timeControlId: 'none',
      tutorId: 'balanced',
      startFen: fen,
    });
    window.__spoken = [];
    window.__analyzeCalls = [];
    app.speak = async (text, options = {}) => {
      window.__spoken.push(String(text));
      options?.onStart?.();
      options?.onBoundary?.({ charIndex: String(text ?? '').length });
      return true;
    };
    view.ensureAnalyst = async () => ({
      analyze: async (currentFen, options = {}) => {
        window.__analyzeCalls.push({ fen: currentFen, options });
        return currentFen === fen ? analysis : replyAnalysis;
      },
    });
  }, { fen: FEN, analysis: ANALYSIS, replyAnalysis: REPLY_ANALYSIS });

  await expect(page.locator('#btn-game-hint-explain')).toBeHidden();
  await page.locator('#btn-game-hint').click();
  await expect(page.locator('#btn-game-hint-explain')).toBeVisible();
  await expect(page.locator('#game-hint-walkthrough')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.lastHint?.mentionedAlternatives?.size ?? 0)).toBeGreaterThan(0);
  await page.evaluate(() => {
    window.__arrowLog = [];
    const layer = document.querySelector('#game-board .cb-narration-arrows');
    new MutationObserver(() => {
      for (const line of layer.querySelectorAll('line')) {
        const key = `${line.dataset.from}${line.dataset.to}`;
        if (window.__arrowLog.at(-1) !== key) window.__arrowLog.push(key);
      }
    }).observe(layer, { childList: true, subtree: true });
  });

  await page.locator('#btn-game-hint-explain').click();
  await expect(page.locator('#game-side-panel #game-hint-walkthrough')).toBeVisible();
  await expect(page.locator('#game-hint-walkthrough')).toBeVisible();
  await expect(page.locator('#hint-walkthrough-title')).toContainText('dxe4');
  const layout = await page.evaluate(() => {
    const board = document.getElementById('game-board').getBoundingClientRect();
    const panel = document.getElementById('game-side-panel').getBoundingClientRect();
    const sidePanel = document.getElementById('game-side-panel');
    return {
      besideBoard: panel.left >= board.right - 2,
      activeClass: sidePanel.classList.contains('is-hint-walkthrough'),
      overflow: getComputedStyle(sidePanel).overflow,
    };
  });
  expect(layout.besideBoard).toBe(true);
  expect(layout.activeClass).toBe(true);
  expect(layout.overflow).toBe('visible');
  await expect(page.locator('#btn-game-undo')).toBeDisabled();
  await expect(page.locator('#game-hint-walkthrough')).toContainText('Volver a la posición');

  await expect(page.locator('#hint-walkthrough-caption')).toContainText('Explicación terminada', { timeout: 25000 });
  const during = await page.evaluate(() => {
    const view = window.ajedrezApp.views.game;
    const caption = document.getElementById('hint-walkthrough-caption');
    return {
      spoken: [...window.__spoken],
      arrowLog: [...window.__arrowLog],
      analyzeCalls: window.__analyzeCalls.length,
      boardKing: view.board.pieces.get('g8'),
      boardKingF8: view.board.pieces.get('f8'),
      walkthrough: Boolean(view.hintWalkthrough),
      lines: [...caption.querySelectorAll('.hint-walkthrough-line')].map((line) => line.textContent),
      allVisible: caption.scrollHeight <= caption.clientHeight + 1,
    };
  });
  expect(during.lines.length).toBeGreaterThan(6);
  expect(during.lines[0]).toContain('Retomamos la pista que te acabo de dar');
  expect(during.lines.at(-1)).toContain('Explicación terminada');
  expect(during.allVisible).toBe(true);
  expect(during.walkthrough).toBe(true);
  expect(during.analyzeCalls).toBe(2);
  expect(during.arrowLog).toContain('g8h8');
  expect(during.arrowLog).toContain('e4e5');
  expect(during.arrowLog).toContain('g8f8');
  expect(during.spoken.some((text) => /Prueba Peón captura en e4/.test(text))).toBe(true);
  expect(during.spoken.some((text) => /Retomamos la pista que te acabo de dar: Peón captura en e4/.test(text))).toBe(true);
  expect(during.spoken.some((text) => /Otra posibilidad es que el rival juegue Caballo a f6/.test(text))).toBe(true);
  expect(during.spoken.some((text) => /defendida por la dama en b8/i.test(text))).toBe(true);
  expect(during.spoken.some((text) => /como ya vimos, está defendida por la dama en b8/i.test(text))).toBe(true);
  expect(during.spoken.some((text) => /Tú respondes Rey a g7/.test(text))).toBe(true);
  expect(during.spoken.some((text) => /No es que entregar la calidad compense el peón/.test(text))).toBe(true);
  expect(during.spoken.some((text) => /conservas una ventaja material de 3 puntos/.test(text))).toBe(true);
  expect(during.spoken.some((text) => /Aunque la dama salga de b8 para recapturar/.test(text))).toBe(true);
  expect(during.spoken.some((text) => /Volvemos a la alternativa que ya te mencioné: Rey a h8/.test(text))).toBe(true);
  expect(during.spoken.some((text) => /Otra opción que Stockfish considera es Rey a f8/.test(text))).toBe(true);
  expect(during.spoken.some((text) => /El rival respondería Peón a e5/.test(text))).toBe(true);
  // El tablero queda en la última alternativa hasta pulsar el tablero o el botón de volver.
  expect(during.boardKingF8).toBe('bK');
  expect(during.boardKing).toBeUndefined();

  await page.locator('#game-board .cb-square[data-square="e4"]').click();
  await expect(page.locator('#game-hint-walkthrough')).toBeHidden();
  const after = await page.evaluate(() => {
    const view = window.ajedrezApp.views.game;
    return {
      walkthrough: view.hintWalkthrough,
      fen: view.game.fen,
      boardKing: view.board.pieces.get('g8'),
      boardKingF8: view.board.pieces.get('f8'),
      undoDisabled: view.undoButton.disabled,
      hintDisabled: view.hintButton.disabled,
      explainHidden: view.hintExplainButton.hidden,
      arrows: view.board.narrationArrows ?? [],
      diamond: view.game.diamond,
      reason: view.game.diamondLossReason,
      sidePanelClass: document.getElementById('game-side-panel').classList.contains('is-hint-walkthrough'),
    };
  });
  expect(after.walkthrough).toBeNull();
  expect(after.sidePanelClass).toBe(false);
  expect(after.fen).toBe(FEN);
  expect(after.boardKing).toBe('bK');
  expect(after.boardKingF8).toBeUndefined();
  expect(after.undoDisabled).toBe(true);
  expect(after.hintDisabled).toBe(false);
  expect(after.explainHidden).toBe(false);
  expect(after.arrows).toEqual([]);
  expect(after.diamond).toBe(false);
  expect(after.reason).toBe('customStart');
});
