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
  await listen.click();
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
  await expect(page.locator('#game-diamond-badge')).toContainText('Partida Diamante');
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
