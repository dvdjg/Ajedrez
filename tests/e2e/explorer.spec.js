import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const startData = {
  white: 1000,
  draws: 500,
  black: 300,
  opening: null,
  moves: [
    { san: 'e4', uci: 'e2e4', white: 600, draws: 200, black: 200, opening: { eco: 'B00', name: "King's Pawn Game" } },
    { san: 'd4', uci: 'd2d4', white: 200, draws: 150, black: 150, opening: { eco: 'A40', name: "Queen's Pawn Game" } },
  ],
  topGames: [{ id: 'abc12345', white: { name: 'Player A' }, black: { name: 'Player B' }, year: 2025 }],
};
const afterE4Data = {
  white: 700,
  draws: 300,
  black: 200,
  opening: { eco: 'B00', name: "King's Pawn Game" },
  moves: [
    { san: 'Nf3', uci: 'g1f3', white: 400, draws: 180, black: 120 },
    { san: 'Nc3', uci: 'b1c3', white: 200, draws: 80, black: 50 },
  ],
};
const lichessData = {
  white: 5000,
  draws: 4000,
  black: 4500,
  opening: { eco: 'A10', name: 'English Opening' },
  moves: [{ san: 'c4', uci: 'c2c4', white: 2500, draws: 2000, black: 2200 }],
};

async function mockExplorer(page, requested) {
  await page.route('**/explorer.lichess.ovh/**', async (route) => {
    const url = new URL(route.request().url());
    requested.push(url);
    const fen = url.searchParams.get('fen') ?? '';
    if (url.pathname.startsWith('/lichess')) {
      await route.fulfill({ json: lichessData });
      return;
    }
    await route.fulfill({ json: fen.includes('4P3') ? afterE4Data : startData });
  });
}

async function openExplorer(page, requested) {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await mockExplorer(page, requested);
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#card-explorer').click();
  await expect(page.locator('#screen-explorer')).toHaveClass(/is-active/);
}

test('explorador en árbol: ramas, ruta, evaluación Stockfish y veredictos', async ({ page }) => {
  const requested = [];
  await openExplorer(page, requested);
  await expect(page.locator('#explorer-moves .explorer-node')).toHaveCount(2);
  const first = page.locator('#explorer-moves .explorer-node').first();
  await expect(first).toContainText('e4');
  await expect(first.locator('.explorer-node-share')).toHaveText('56%');
  await expect(first).toHaveClass(/is-mainline/);
  await expect(page.locator('#explorer-games')).toBeVisible();
  await expect(page.locator('.explorer-game-link')).toHaveAttribute('href', 'https://lichess.org/abc12345');
  await expect(page.locator('#explorer-path .explorer-path-node.is-active')).toContainText('Inicio');

  await first.click();
  await expect(page.locator('#explorer-moves .explorer-node')).toHaveCount(2);
  await expect(page.locator('#explorer-moves .explorer-node').first()).toContainText('Nf3');
  await expect(page.locator('#explorer-path .explorer-path-node')).toHaveCount(2);
  await expect(page.locator('#explorer-path .explorer-path-node.is-active')).toContainText('e4');

  await page.locator('#explorer-reset').click();
  await expect(page.locator('#explorer-moves .explorer-node')).toHaveCount(2);
  await page.evaluate(() => {
    window.ajedrezApp.ensureAnalyst = async () => ({
      analyze: async (fen) => {
        const scoreWhiteCp = fen.includes('4P3') ? 20 : fen.includes('3P4') ? -200 : 25;
        return {
          fen,
          depth: 16,
          scoreWhiteCp,
          mateForWhite: null,
          bestSan: 'e4',
          bestMove: { from: 'e2', to: 'e4' },
          lines: [{ pvSan: ['e4', 'e5'], scoreWhiteCp, mateForWhite: null, depth: 16 }],
        };
      },
    });
  });
  await page.locator('#explorer-evaluate').click();
  await expect(page.locator('#explorer-eval-summary')).toContainText('Stockfish');
  await expect(page.locator('#explorer-engine-lines')).toBeVisible();
  await expect(page.locator('#explorer-engine-status')).toContainText('Evaluación lista');
  await expect(page.locator('#explorer-moves .explorer-verdict')).toHaveCount(2);
  await expect(page.locator('#explorer-moves .explorer-node-eval')).toHaveCount(2);
});

test('pestaña Base durante la partida consulta respuestas, señala y permite jugar', async ({ page }) => {
  const requested = [];
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await mockExplorer(page, requested);
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await expect(page.locator('[data-game-tab="book"]')).toContainText('Jugadas reales');
  await page.locator('[data-game-tab="book"]').click();
  await expect(page.locator('#game-book-content .game-book-row')).toHaveCount(2);
  await expect(page.locator('#game-book-content .game-book-row').first()).toContainText('e4');
  await expect(page.locator('#game-book-content .game-book-row').first()).toContainText('56%');
  await page.locator('#game-book-content .game-book-row').first().locator('.game-book-main').click();
  expect(await page.evaluate(() => window.ajedrezApp.views.game.arrows[0]?.to)).toBe('e4');
  await page.locator('#game-book-content [data-book-play="e4"]').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.moveLog[0]?.san)).toBe('e4');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.activeTab)).toBe('book');
});
