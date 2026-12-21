import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const DEMO_PGN = `[Event "Demo"]
[Site "Internet"]
[Date "2026.12.20"]
[Round "1"]
[White "Blancas"]
[Black "Negras"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0
`;

async function waitApp(page) {
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
}

async function clickBoardSquare(page, boardSelector, square) {
  await page.locator(boardSelector).evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
  const box = await page.locator(boardSelector).boundingBox();
  const file = 'abcdefgh'.indexOf(square[0]);
  const rank = Number(square[1]);
  const col = file;
  const row = 8 - rank;
  await page.mouse.click(
    box.x + ((col + 0.5) * box.width) / 8,
    box.y + ((row + 0.5) * box.height) / 8,
  );
}

async function dragBoardPoints(page, boardSelector, from, to, steps = 8) {
  await page.locator(boardSelector).evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
  const box = await page.locator(boardSelector).boundingBox();
  const sx = box.x + (from.x / 8) * box.width;
  const sy = box.y + (from.y / 8) * box.height;
  const ex = box.x + (to.x / 8) * box.width;
  const ey = box.y + (to.y / 8) * box.height;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(ex, ey, { steps });
  await page.mouse.up();
}

async function dragBoardSquares(page, boardSelector, fromSquare, toSquare, steps = 8) {
  const center = (square) => ({
    x: 'abcdefgh'.indexOf(square[0]) + 0.5,
    y: 8 - Number(square[1]) + 0.5,
  });
  await dragBoardPoints(page, boardSelector, center(fromSquare), center(toSquare), steps);
}

async function openDetails(page, id) {
  const details = page.locator(`#${id}`);
  if (!(await details.evaluate((el) => el.open))) {
    await details.locator('summary').click();
  }
}

test('estudio integrado sobre la partida: sigue la jugada, dibuja, varía, guarda escena y exporta', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await page.evaluate(() => {
    window.__copied = '';
    navigator.clipboard.writeText = async (value) => { window.__copied = String(value); };
    navigator.clipboard.readText = async () => window.__copied;
  });
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));

  await page.evaluate(() => window.ajedrezApp.updateSetting({ expandedGameTools: true }));
  await page.locator('#btn-game-stream').click();
  await expect(page.locator('#stream-palette')).toBeVisible();
  await expect(page.locator('#stream-source-label')).toContainText('Partida actual');
  await expect(page.locator('#game-board .stream-board-overlay')).toHaveCount(1);

  // Con la mano activa por defecto se sigue jugando sin cerrar la paleta.
  await page.locator('#game-board .cb-square[data-square="e2"]').click();
  await page.locator('#game-board .cb-square[data-square="e4"]').click();
  await page.waitForFunction(() => window.ajedrezApp.activeGame?.ply >= 2 && window.ajedrezApp.activeGame?.isHumanTurn, null, { timeout: 15000 });
  await expect.poll(() => page.evaluate(
    () => JSON.parse(localStorage.getItem('ajedrez.stream.live.v1')).baseFen === window.ajedrezApp.activeGame.fen,
  ), { timeout: 8000 }).toBe(true);
  const liveFen = await page.evaluate(() => window.ajedrezApp.activeGame.fen);

  const overlay = page.locator('#game-board .stream-board-overlay');
  await page.locator('[data-stream-tool="arrow"]').click();
  await dragBoardSquares(page, '#game-board', 'e2', 'e4');
  await expect(overlay.locator('.stream-ann-svg line')).toHaveCount(1);
  await expect(overlay.locator('.stream-ann-svg polygon')).toHaveCount(1);
  await dragBoardSquares(page, '#game-board', 'd2', 'd4');
  await expect(overlay.locator('.stream-ann-svg line')).toHaveCount(2);
  await page.locator('#stream-undo').click();
  await expect(overlay.locator('.stream-ann-svg line')).toHaveCount(1);
  await page.locator('#stream-redo').click();
  await expect(overlay.locator('.stream-ann-svg line')).toHaveCount(2);

  await page.locator('[data-stream-tool="circle"]').click();
  await expect(page.locator('[data-stream-tool="circle"]')).toHaveClass(/is-active/);
  await dragBoardPoints(page, '#game-board', { x: 3.2, y: 2.2 }, { x: 5.4, y: 4.6 });
  await expect(overlay.locator('.stream-ann-svg ellipse')).toHaveCount(1);
  await page.locator('[data-stream-tool="box"]').click();
  await dragBoardPoints(page, '#game-board', { x: 4.2, y: 0.6 }, { x: 6.2, y: 2.0 });
  await expect(overlay.locator('.stream-ann-svg rect')).toHaveCount(1);
  await page.locator('[data-stream-tool="line"]').click();
  await dragBoardPoints(page, '#game-board', { x: 1.2, y: 5.4 }, { x: 3.8, y: 6.6 });
  await expect(overlay.locator('.stream-ann-svg line[stroke-dasharray]')).toHaveCount(1);
  await page.locator('[data-stream-tool="pen"]').click();
  await dragBoardPoints(page, '#game-board', { x: 6.5, y: 5.2 }, { x: 7.4, y: 6.9 }, 12);
  await expect(overlay.locator('.stream-ann-svg polyline')).toHaveCount(1);
  await page.locator('[data-stream-tool="text"]').click();
  await page.locator('#stream-text-value').fill('¡Bomba!');
  await dragBoardPoints(page, '#game-board', { x: 3.5, y: 3.5 }, { x: 3.5, y: 3.5 }, 1);
  await expect(overlay.locator('.stream-text-mark')).toHaveText('¡Bomba!');

  await openDetails(page, 'stream-effects-details');
  await page.locator('[data-stream-effect="explosion"]').click();
  await expect(page.locator('[data-stream-effect="explosion"]')).toHaveClass(/is-active/);
  await expect(overlay.locator('.fx-explosion')).toHaveCount(0);
  await clickBoardSquare(page, '#game-board', 'e4');
  await expect(overlay.locator('.fx-explosion')).toHaveCount(1);
  await expect(page.locator('[data-stream-effect="explosion"]')).not.toHaveClass(/is-active/);
  await page.locator('#stream-hide').click();
  await expect(overlay).toHaveClass(/is-overlay-hidden/);
  await page.locator('#stream-hide').click();
  await expect(overlay).not.toHaveClass(/is-overlay-hidden/);

  // Variación sobre la jugada actual sin modificar la partida oficial.
  const legal = await page.evaluate(() => {
    const move = window.ajedrezApp.views.game.game.chess.moves({ verbose: true })[0];
    return move ? { from: move.from, to: move.to } : null;
  });
  expect(legal).toBeTruthy();
  await page.locator('[data-stream-tool="ghost"]').click();
  await clickBoardSquare(page, '#game-board', legal.from);
  await clickBoardSquare(page, '#game-board', legal.to);
  await expect(page.locator('#stream-ghost-label')).toContainText('Variación · jugada 1 de 1');
  expect(await page.evaluate(() => window.ajedrezApp.activeGame.fen)).toBe(liveFen);
  expect(await page.evaluate(() => Boolean(window.ajedrezApp.views.game.streamVariationFen))).toBe(true);
  await page.locator('#stream-ghost-prev').click();
  await expect(page.locator('#stream-ghost-label')).toContainText('Variación · jugada 0 de 1');
  expect(await page.evaluate(() => window.ajedrezApp.views.game.streamVariationFen)).toBeNull();
  await page.locator('#stream-ghost-next').click();
  await expect(page.locator('#stream-ghost-label')).toContainText('Variación · jugada 1 de 1');
  await page.locator('#stream-ghost-reset').click();
  await expect(page.locator('#stream-ghost-label')).toContainText('Sin variación');
  expect(await page.evaluate(() => window.ajedrezApp.views.game.streamVariationFen)).toBeNull();

  await openDetails(page, 'stream-poll-details');
  await page.locator('#stream-poll-question').fill('¿Mejor jugada?');
  await page.locator('#stream-poll-options').fill('Cf3\ne4');
  await page.locator('#stream-poll-apply').click();
  await expect(page.locator('.stream-poll-edit-row')).toHaveCount(2);
  await page.locator('[data-poll-vote="0"][data-poll-delta="1"]').click();
  await expect(page.locator('.stream-poll-edit-row').first()).toContainText('1 · 100%');

  await openDetails(page, 'stream-scenes-details');
  await page.locator('#stream-scene-name').fill('Apertura bomba');
  await page.locator('#stream-scene-save').click();
  await expect(page.locator('.stream-scene-item')).toHaveCount(1);
  await page.locator('#stream-clear').click();
  await expect(overlay.locator('.stream-ann-svg line')).toHaveCount(0);
  await expect(overlay.locator('.stream-ann-svg ellipse')).toHaveCount(0);
  await expect(overlay.locator('.stream-ann-svg polyline')).toHaveCount(0);
  await page.locator('[data-scene-load]').click();
  await expect(overlay.locator('.stream-ann-svg line')).toHaveCount(3);
  await expect(overlay.locator('.stream-ann-svg ellipse')).toHaveCount(1);
  await expect(overlay.locator('.stream-ann-svg rect')).toHaveCount(1);
  await expect(overlay.locator('.stream-ann-svg polyline')).toHaveCount(1);
  await expect(overlay.locator('.stream-text-mark')).toHaveText('¡Bomba!');

  await openDetails(page, 'stream-export-details');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#stream-export-png').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.png$/);

  await openDetails(page, 'stream-room-details');
  await page.locator('#stream-share-scene').click();
  await expect.poll(() => page.evaluate(() => window.__copied)).toContain('broadcast=1&scene=');
  const shareUrl = await page.evaluate(() => window.__copied);
  const shared = await context.newPage();
  await shared.goto(shareUrl);
  await shared.waitForSelector('#stream-broadcast-root .cb-square');
  await expect.poll(() => shared.locator('#stream-broadcast-root .stream-ann-svg line').count()).toBe(3);
  await expect(shared.locator('#stream-broadcast-root .stream-ann-svg ellipse')).toHaveCount(1);
  await expect(shared.locator('#stream-broadcast-root .stream-ann-svg rect')).toHaveCount(1);
  await expect(shared.locator('#stream-broadcast-root .stream-ann-svg polyline')).toHaveCount(1);
  await expect(shared.locator('#stream-broadcast-root .stream-text-mark')).toHaveText('¡Bomba!');
  await shared.close();

  await page.locator('#stream-close').click();
  await expect(page.locator('#stream-palette')).toHaveCount(0);
  await expect(page.locator('#game-board .stream-board-overlay')).toHaveCount(0);
});

test('estudio integrado: OBS, mando remoto y evaluación Stockfish siguen la partida', async ({ browser, page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await page.evaluate(() => window.ajedrezApp.updateSetting({ expandedGameTools: true }));
  await page.locator('#btn-game-stream').click();
  await expect(page.locator('#stream-palette')).toBeVisible();
  await page.locator('[data-stream-tool="arrow"]').click();
  await dragBoardSquares(page, '#game-board', 'e2', 'e4');

  await openDetails(page, 'stream-room-details');
  const obsUrl = await page.locator('#stream-obs-url').inputValue();
  const remoteUrl = await page.locator('#stream-remote-url').inputValue();
  await openDetails(page, 'stream-effects-details');

  const obsContext = await browser.newContext();
  const obsPage = await obsContext.newPage();
  await obsPage.goto(obsUrl);
  await obsPage.waitForSelector('#stream-broadcast-root .cb-square');
  await expect.poll(() => obsPage.locator('#stream-broadcast-root .stream-ann-svg line').count(), { timeout: 6000 }).toBeGreaterThan(0);
  await page.locator('[data-stream-effect="confetti"]').click();
  await expect(obsPage.locator('#stream-broadcast-root .fx-confetti')).toHaveCount(0);
  await clickBoardSquare(page, '#game-board', 'd4');
  await expect(obsPage.locator('#stream-broadcast-root .fx-confetti')).toHaveCount(1, { timeout: 5000 });
  await page.waitForFunction(() => {
    const el = document.querySelector('#stream-eval-pill strong');
    return el && el.textContent.trim() !== '—';
  }, null, { timeout: 20000 });
  await expect(page.locator('#game-board .stream-eval, #game-board .stream-eval-local')).toHaveCount(0);
  await expect(obsPage.locator('#stream-broadcast-root .stream-eval')).toHaveCount(0);

  const remoteContext = await browser.newContext();
  const remotePage = await remoteContext.newPage();
  await remotePage.goto(remoteUrl);
  await remotePage.waitForSelector('#remote-preview .cb-square');
  await expect(remotePage.locator('#remote-status')).toContainText('Conectado', { timeout: 6000 });
  await remotePage.locator('[data-remote-effect="explosion"]').click();
  await expect.poll(() => page.evaluate(
    () => JSON.parse(localStorage.getItem('ajedrez.stream.live.v1')).effect?.type,
  ), { timeout: 6000 }).toBe('explosion');
  await expect(page.locator('#game-board .stream-board-overlay .fx-explosion')).toHaveCount(1);
  await expect(obsPage.locator('#stream-broadcast-root .fx-explosion')).toHaveCount(1, { timeout: 5000 });
  await obsContext.close();
  await remoteContext.close();
});

test('repetición para grabar: importa PGN desde URL, navega, crea variaciones y muestra Stockfish en OBS', async ({ browser, page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.route('https://example.test/demo.pgn', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'text/plain; charset=utf-8',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: DEMO_PGN,
    });
  });
  await page.goto('/');
  await waitApp(page);
  await page.evaluate((pgn) => {
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input?.url ?? '';
      if (url.includes('example.test/demo.pgn')) {
        return Promise.resolve(new Response(pgn, {
          status: 200,
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
        }));
      }
      return realFetch(input, init);
    };
  }, DEMO_PGN);
  await page.locator('[data-nav="analysis"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'analysis');
  await page.locator('#analysis-empty-import').click();
  await page.locator('#pgn-url').fill('https://example.test/demo.pgn');
  await page.locator('#pgn-url-load').click();
  await expect(page.locator('#pgn-textarea')).toHaveValue(/1\. e4 e5/);
  await page.locator('.modal-backdrop button.btn-primary').click();
  await page.waitForFunction(() => window.ajedrezApp.views.analysis.timeline?.moves?.length === 6);

  await page.evaluate(() => window.ajedrezApp.updateSetting({ expandedGameTools: true }));
  await page.locator('#btn-analysis-stream').click();
  await expect(page.locator('#stream-palette')).toBeVisible();
  await expect(page.locator('#stream-source-label')).toContainText('Repetición · jugada 0 de 6');
  await expect(page.locator('#analysis-board .stream-board-overlay')).toHaveCount(1);

  await page.locator('#stream-replay-next').click();
  await expect(page.locator('#stream-source-label')).toContainText('Repetición · jugada 1 de 6');
  await expect.poll(() => page.evaluate(
    () => JSON.parse(localStorage.getItem('ajedrez.stream.live.v1')).baseFen
      === window.ajedrezApp.views.analysis.timeline.positions[1].fen,
  )).toBe(true);

  await openDetails(page, 'stream-room-details');
  const obsUrl = await page.locator('#stream-obs-url').inputValue();
  const obsContext = await browser.newContext();
  const obsPage = await obsContext.newPage();
  await obsPage.goto(obsUrl);
  await obsPage.waitForSelector('#stream-broadcast-root .cb-square');

  await page.locator('[data-stream-tool="ghost"]').click();
  await clickBoardSquare(page, '#analysis-board', 'e7');
  await clickBoardSquare(page, '#analysis-board', 'e5');
  await expect(page.locator('#stream-ghost-label')).toContainText('Variación · jugada 1 de 1');
  expect(await page.evaluate(() => window.ajedrezApp.views.analysis.currentIndex)).toBe(1);
  expect(await page.evaluate(() => Boolean(window.ajedrezApp.views.analysis.streamVariation?.fen))).toBe(true);
  await page.waitForFunction(() => {
    const el = document.querySelector('#stream-eval-pill strong');
    return el && el.textContent.trim() !== '—';
  }, null, { timeout: 20000 });
  await expect(page.locator('#analysis-board .stream-eval, #analysis-board .stream-eval-local')).toHaveCount(0);
  await expect(page.locator('#analysis-eval-text')).not.toHaveText('—');
  await expect(obsPage.locator('#stream-broadcast-root .stream-eval')).toHaveCount(0);

  await page.locator('#stream-ghost-prev').click();
  await expect(page.locator('#stream-ghost-label')).toContainText('Variación · jugada 0 de 1');
  expect(await page.evaluate(() => window.ajedrezApp.views.analysis.streamVariation)).toBeNull();
  await page.locator('#stream-ghost-next').click();
  await expect(page.locator('#stream-ghost-label')).toContainText('Variación · jugada 1 de 1');
  await page.locator('#stream-ghost-reset').click();
  await expect(page.locator('#stream-ghost-label')).toContainText('Sin variación');
  expect(await page.evaluate(() => window.ajedrezApp.views.analysis.streamVariation)).toBeNull();

  await page.locator('[data-stream-tool="ghost"]').click();
  await clickBoardSquare(page, '#analysis-board', 'e7');
  await clickBoardSquare(page, '#analysis-board', 'e5');
  await expect(page.locator('#stream-ghost-label')).toContainText('Variación · jugada 1 de 1');
  await page.locator('#stream-replay-next').click();
  await expect(page.locator('#stream-source-label')).toContainText('Repetición · jugada 2 de 6');
  await expect(page.locator('#stream-ghost-label')).toContainText('Sin variación');
  expect(await page.evaluate(() => window.ajedrezApp.views.analysis.streamVariation)).toBeNull();
  await obsContext.close();
});
