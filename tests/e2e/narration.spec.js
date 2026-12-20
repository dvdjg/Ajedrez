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

test('Explorador de jugadas: la respuesta elegida y Escuchar anuncian la jugada', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.route('**/explorer.lichess.ovh/**', async (route) => {
    const fen = new URL(route.request().url()).searchParams.get('fen') ?? '';
    await route.fulfill({ json: fen.includes('4P3') ? explorerAfterE4 : explorerStart });
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#card-explorer').click();
  await expect(page.locator('#screen-explorer')).toHaveClass(/is-active/);
  await stubSpeech(page);

  await page.locator('#explorer-moves .explorer-node').first().click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e4.');
  expect(await page.evaluate(() => window.__spoken.at(-1) ?? '')).not.toBe('Peón a e4.');
  await page.locator('#explorer-listen').click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e4.');
  await expect(page.locator('#explorer-moves .explorer-node').first()).toContainText('e5');
  await page.locator('#explorer-moves .explorer-node').first().click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e5.');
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
  await listen.click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e4.');
  expect(await page.evaluate(() => window.__spoken.at(-1) ?? '')).not.toBe('Peón a e4.');
});

test('Chess960: al mover y al pulsar Escuchar se canta la jugada', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await stubSpeech(page);
  await page.locator('#card-c960').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'chess960' && Boolean(window.ajedrezApp.views.chess960?.pos));
  await page.evaluate(() => {
    const view = window.ajedrezApp.views.chess960;
    view.engineMove = () => {};
    view.colorChoice = 'w';
    view.newGame();
    view.applyUserMove('a2', 'a3');
  });
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a a3.');
  await expect(page.locator('#c960-listen')).toBeEnabled();
  await page.locator('#c960-listen').click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a a3.');
});

test('Partida: el botón de voz de una entrada del tutor anuncia la jugada', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({ speechEnabled: false }));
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
  await page.locator('#coach-feed .coach-speak').first().click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e4.');
  expect(await page.evaluate(() => window.__spoken.at(-1) ?? '')).not.toBe('Peón a e4.');
});
