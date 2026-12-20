import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const startData = {
  white: 1000,
  draws: 500,
  black: 300,
  opening: { eco: 'A40', name: "Queen's Pawn Game" },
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
    { san: 'e5', uci: 'e7e5', white: 400, draws: 180, black: 120 },
    { san: 'c5', uci: 'c7c5', white: 200, draws: 80, black: 50 },
  ],
  topGames: [{ id: 'def67890', white: { name: 'Player C' }, black: { name: 'Player D' }, year: 2024 }],
};

async function openBook(page, requested) {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.route('**/explorer.lichess.ovh/**', async (route) => {
    const url = new URL(route.request().url());
    requested?.push(url);
    const fen = url.searchParams.get('fen') ?? '';
    await route.fulfill({ json: fen.includes('4P3') ? afterE4Data : startData });
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await expect(page.locator('#card-explorer')).toHaveCount(0);
  await expect(page.locator('#screen-explorer')).toHaveCount(0);
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await page.locator('[data-game-tab="book"]').click();
  await expect(page.locator('#game-book-content .game-book-row')).toHaveCount(2);
  return page.locator('#game-book-content');
}

test('Jugadas reales integra el Explorador en la partida con enlaces a partidas reales', async ({ page }) => {
  const requested = [];
  const content = await openBook(page, requested);
  await expect(requested[0].searchParams.get('topGames')).toBe('3');
  await expect(page.locator('#game-book-opening')).toContainText("Queen's Pawn Game");
  const first = content.locator('.game-book-row').first();
  await expect(first).toContainText('e4');
  await expect(first).toContainText('56%');
  await expect(page.locator('#game-book-games')).toBeVisible();
  await expect(page.locator('#game-book-games .explorer-game-link')).toHaveAttribute('href', 'https://lichess.org/abc12345');
  await expect(page.locator('#game-book-games .explorer-game-link')).toContainText('Player A — Player B · 2025');

  await first.locator('.game-book-main').click();
  expect(await page.evaluate(() => window.ajedrezApp.views.game.arrows[0]?.to)).toBe('e4');
  await content.locator('[data-book-play="e4"]').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.moveLog[0]?.san)).toBe('e4');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.activeTab)).toBe('book');
  await expect(content.locator('.game-book-row').first()).toContainText('e5');
  await expect(page.locator('#game-book-games .explorer-game-link')).toHaveAttribute('href', 'https://lichess.org/def67890');
});

test('Jugadas reales evalúa la posición con Stockfish y muestra veredictos', async ({ page }) => {
  const content = await openBook(page);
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
  await page.locator('#game-book-evaluate').click();
  await expect(page.locator('#game-book-eval-summary')).toContainText('Stockfish');
  await expect(page.locator('#game-book-engine-lines')).toBeVisible();
  await expect(page.locator('#game-book-engine-status')).toContainText('Evaluación lista');
  await expect(content.locator('.explorer-verdict')).toHaveCount(2);
  await expect(content.locator('.explorer-node-eval')).toHaveCount(2);
});
