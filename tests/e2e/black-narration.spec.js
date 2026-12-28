import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('Partida con negras: el narrador solo habla de jugadas realizadas y no de alternativas ni respuestas futuras', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({
        version: 4,
        language: 'es',
        speechEnabled: true,
        sound: true,
        speechEngine: 'system',
        commentaryLevel: 'threats',
        showEval: false,
        preferredLevel: 'aprendiz',
        preferredTime: 'none',
      }));
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(async () => {
    const app = window.ajedrezApp;
    const view = app.views.game;
    window.__spoken = [];
    app.speak = async (text) => {
      window.__spoken.push(String(text));
      return true;
    };
    app.navigate('game');
    const fakeAnalyst = {
      analyze: async (fen) => ({
        fen,
        depth: 18,
        scoreWhiteCp: 20,
        mateForWhite: null,
        bestSan: 'd4',
        bestMove: { from: 'd2', to: 'd4' },
        lines: [
          { scoreWhiteCp: 20, depth: 18, pvSan: ['d4', 'd5'] },
          { scoreWhiteCp: -80, depth: 18, pvSan: ['Nf3', 'e5', 'Nc3'] },
        ],
      }),
    };
    app.ensurePlayEngine = async () => ({
      ready: true,
      search: async () => ({ move: { from: 'e2', to: 'e4' }, lines: [] }),
    });
    app.ensureAnalyst = async () => fakeAnalyst;
    app.ensureGameAnalyst = async () => fakeAnalyst;
    view.needsAnalysis = () => true;
    view.initializeEngine = async () => {};
    await view.startNew({ mode: 'engine', levelId: 'aprendiz', color: 'b', timeControlId: 'none' });
  });
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game?.ply), { timeout: 10000 }).toBe(1);
  await expect.poll(() => page.evaluate(() => window.__spoken.some((text) => /Peón a e4/.test(text))), { timeout: 10000 }).toBe(true);
  const state = await page.evaluate(() => {
    const view = window.ajedrezApp.views.game;
    return {
      playerColor: view.game?.playerColor,
      moves: view.game?.moveLog?.map((move) => move.san),
      spoken: window.__spoken,
    };
  });
  expect(state.playerColor).toBe('b');
  expect(state.moves).toEqual(['e4']);
  const afterEngineMove = state.spoken.slice(1).join(' ');
  expect(afterEngineMove).toMatch(/Peón a e4/);
  expect(afterEngineMove).not.toMatch(/Parece buena idea|A primera vista|Nf3|e5|d4/i);
  expect(afterEngineMove).not.toMatch(/Voy a responder|No crea amenazas inmediatas/i);
});
