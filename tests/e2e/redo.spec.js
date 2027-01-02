import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function quietGame(page) {
  await page.evaluate(async () => {
    const app = window.ajedrezApp;
    const view = app.views.game;
    app.navigate('game');
    view.initializeEngine = async () => {};
    view.maybeEngineMove = async () => {};
    view.startAnalysisPipeline = () => {};
    view.startBackgroundGameAnalysis = () => {};
    await view.startNew({
      mode: 'engine',
      color: 'w',
      rivalId: 'standard',
      levelId: 'intermedio',
      timeControlId: 'none',
      tutorId: 'balanced',
    });
  });
}

async function playMoves(page, moves) {
  await page.evaluate((list) => {
    const view = window.ajedrezApp.views.game;
    for (const [from, to] of list) {
      const move = view.game.move({ from, to });
      if (!move) throw new Error(`Jugada ilegal ${from}${to}`);
      view.afterMove(move, { byEngine: move.color !== view.game.playerColor });
    }
  }, moves);
}

test.beforeEach(async ({ page }) => {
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
});

test('Deshacer muestra Rehacer, restaura la jugada y rehacer invalida la Partida Brillante', async ({ page }) => {
  await quietGame(page);
  await expect(page.locator('#btn-game-redo')).toBeHidden();
  await playMoves(page, [['e2', 'e4'], ['e7', 'e5']]);

  await page.locator('#btn-game-undo').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(0);
  await expect(page.locator('#btn-game-redo')).toBeVisible();
  await expect(page.locator('#btn-game-redo')).toBeEnabled();
  await expect(page.locator('#btn-game-redo')).toHaveAttribute('title', /2/);
  await expect(page.locator('#game-diamond-badge')).toContainText('Partida Brillante');
  await page.evaluate(() => {
    const view = window.ajedrezApp.views.game;
    window.__redoAnimations = [];
    const original = view.board.animateTransition.bind(view.board);
    view.board.animateTransition = (previous, next) => {
      window.__redoAnimations.push({ previous: [...previous.keys()], next: [...next.keys()] });
      return original(previous, next);
    };
  });

  await page.locator('#btn-game-redo').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(2);
  expect(await page.evaluate(() => window.__redoAnimations.length)).toBeGreaterThan(0);
  await expect(page.locator('#btn-game-redo')).toBeHidden();
  await expect(page.locator('#game-move-list')).toContainText('e4');
  await expect(page.locator('#game-move-list')).toContainText('e5');
  const state = await page.evaluate(() => {
    const view = window.ajedrezApp.views.game;
    return {
      diamond: view.game.diamond,
      reason: view.game.diamondLossReason,
      history: view.game.chess.history(),
    };
  });
  expect(state).toEqual({ diamond: false, reason: 'redo', history: ['e4', 'e5'] });
  await expect(page.locator('#game-diamond-badge')).toContainText('Sin Partida Brillante');
  await expect(page.locator('#game-diamond-help')).toContainText('rehacer');
});

test('Rehacer avanza por tandas deshechas y una jugada nueva borra la pila', async ({ page }) => {
  await quietGame(page);
  const line = [['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3'], ['b8', 'c6']];
  await playMoves(page, line);
  await page.locator('#btn-game-undo').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(2);
  await page.locator('#btn-game-undo').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(0);
  await expect(page.locator('#btn-game-redo')).toHaveAttribute('title', /4/);

  await page.locator('#btn-game-redo').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(2);
  await expect(page.locator('#btn-game-redo')).toBeVisible();
  await expect(page.locator('#btn-game-redo')).toHaveAttribute('title', /2/);
  await page.locator('#btn-game-redo').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(4);
  await expect(page.locator('#btn-game-redo')).toBeHidden();

  await page.locator('#btn-game-undo').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(2);
  await expect(page.locator('#btn-game-redo')).toBeVisible();
  await playMoves(page, [['f1', 'c4']]);
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(3);
  await expect(page.locator('#btn-game-redo')).toBeHidden();
  expect(await page.evaluate(() => window.ajedrezApp.views.game.game.chess.history())).toEqual([
    'e4', 'e5', 'Bc4',
  ]);
});

test('Deshacer y rehacer animan cada jugada en orden', async ({ page }) => {
  await quietGame(page);
  await playMoves(page, [['e2', 'e4'], ['e7', 'e5']]);
  await page.evaluate(() => {
    window.__historyAnims = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function patched(keyframes, options) {
      window.__historyAnims.push({
        piece: this.src?.split('/').pop() ?? '',
        at: performance.now(),
        first: keyframes?.[0]?.transform ?? '',
      });
      return original.call(this, keyframes, options);
    };
  });

  await page.locator('#btn-game-undo').click();
  await expect.poll(() => page.evaluate(() => window.__historyAnims.length)).toBeGreaterThanOrEqual(2);
  const undoAnims = await page.evaluate(() => window.__historyAnims);
  expect(undoAnims[0].piece).toBe('bP.svg');
  expect(undoAnims[1].piece).toBe('wP.svg');
  expect(undoAnims[1].at - undoAnims[0].at).toBeGreaterThan(120);
  await page.waitForTimeout(300);

  await page.evaluate(() => { window.__historyAnims = []; });
  await page.locator('#btn-game-redo').click();
  await expect.poll(() => page.evaluate(() => window.__historyAnims.length)).toBeGreaterThanOrEqual(2);
  const redoAnims = await page.evaluate(() => window.__historyAnims);
  expect(redoAnims[0].piece).toBe('wP.svg');
  expect(redoAnims[1].piece).toBe('bP.svg');
  expect(redoAnims[1].at - redoAnims[0].at).toBeGreaterThan(120);
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(2);
});
