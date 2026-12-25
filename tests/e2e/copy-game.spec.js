import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function waitApp(page) {
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
}

async function clickBoardSquare(page, square) {
  const box = await page.locator('#game-board').boundingBox();
  const col = 'abcdefgh'.indexOf(square[0]);
  const row = 8 - Number(square[1]);
  await page.mouse.click(
    box.x + ((col + 0.5) * box.width) / 8,
    box.y + ((row + 0.5) * box.height) / 8,
  );
}

test('Copiar partida y recuperarla pegándola conserva todo salvo la Partida Brillante', async ({ page, context }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.goto('/');
  await waitApp(page);

  await page.evaluate(async () => {
    const app = window.ajedrezApp;
    app.updateSetting({ commentaryLevel: 'extended' });
    await app.startGame({
      mode: 'engine',
      color: 'w',
      levelId: 'avanzado',
      tutorId: 'tactical',
      rivalId: 'garrulo',
      timeControlId: '3-2',
    });
  });
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await page.evaluate(() => {
    window.__copiedText = '';
    navigator.clipboard.writeText = async (value) => { window.__copiedText = String(value); };
    window.ajedrezApp.views.game.maybeEngineMove = async () => {};
  });

  await page.locator('#game-board').evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
  await clickBoardSquare(page, 'e2');
  await clickBoardSquare(page, 'e4');
  await page.waitForFunction(() => window.ajedrezApp.views.game.game?.ply === 1);

  const before = await page.evaluate(() => {
    const game = window.ajedrezApp.views.game.game;
    game.title = 'Partida guardada para copiar';
    game.clocks = { w: 173400, b: 178900 };
    game.elapsed = { w: 6600, b: 1100 };
    game.coachEntries = [{
      ply: 0,
      san: 'e4',
      color: 'w',
      text: 'Comentario con ♙e4',
      bestSan: 'e4',
      quality: { key: 'best', symbol: '!' },
    }];
    const record = game.toRecord();
    return {
      id: record.id,
      fen: game.fen,
      ply: game.ply,
      clocks: record.clocks,
      elapsed: record.elapsed,
      timeControl: record.timeControl,
      mode: record.mode,
      levelId: record.levelId,
      playerColor: record.playerColor,
      tutorProfile: record.tutorProfile,
      rivalId: record.rivalId,
      commentaryMax: record.commentaryMax,
      title: record.title,
      coachEntries: record.coachEntries,
      startFen: record.startFen,
      diamond: record.diamond,
    };
  });
  expect(before.diamond).toBe(true);
  await expect(page.locator('#game-copy-btn')).toBeVisible();
  await expect(page.locator('#game-copy-btn')).toHaveAttribute('title', 'Copia la partida actual para recuperarla pegándola');
  await page.locator('#game-copy-btn').click();
  await expect.poll(() => page.evaluate(() => window.__copiedText.includes('[AjedrezEstado'))).toBe(true);
  await expect(page.locator('.toast').last()).toContainText('Partida copiada');
  const copied = await page.evaluate(() => window.__copiedText);

  await page.locator('[data-nav="home"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'home');
  await expect(page.locator('#home-paste-game')).toContainText('Pegar partida');
  await page.locator('#home-paste-game').click();
  await expect(page.locator('.modal-pgn')).toBeVisible();
  await expect(page.locator('.modal-pgn')).toContainText('Recuperar partida copiada');
  await page.locator('#pgn-textarea').fill(copied);
  await page.locator('.modal-pgn .modal-actions .btn-primary').click();

  await expect(page.locator('.modal-small')).toBeVisible();
  await page.locator('.modal-small .modal-actions .btn-primary').click();
  await page.waitForFunction((id) => {
    const game = window.ajedrezApp.views.game?.game;
    return window.ajedrezApp.currentScreen === 'game' && game && game.id !== id && game.ply === 1;
  }, before.id);

  const after = await page.evaluate(() => {
    const view = window.ajedrezApp.views.game;
    const game = view.game;
    view.stopTimer?.();
    game.pauseClock?.();
    const record = game.toRecord();
    return {
      id: record.id,
      fen: game.fen,
      ply: game.ply,
      clocks: record.clocks,
      elapsed: record.elapsed,
      timeControl: record.timeControl,
      mode: record.mode,
      levelId: record.levelId,
      playerColor: record.playerColor,
      tutorProfile: record.tutorProfile,
      rivalId: record.rivalId,
      commentaryMax: record.commentaryMax,
      title: record.title,
      coachEntries: record.coachEntries,
      startFen: record.startFen,
      diamond: record.diamond,
      diamondLossReason: record.diamondLossReason,
    };
  });

  expect(after.id).not.toBe(before.id);
  expect(after.fen).toBe(before.fen);
  expect(after.ply).toBe(before.ply);
  expect(after.mode).toBe(before.mode);
  expect(after.levelId).toBe(before.levelId);
  expect(after.playerColor).toBe(before.playerColor);
  expect(after.tutorProfile).toBe(before.tutorProfile);
  expect(after.rivalId).toBe(before.rivalId);
  expect(after.commentaryMax).toBe(before.commentaryMax);
  expect(after.title).toBe(before.title);
  expect(after.coachEntries).toEqual(before.coachEntries);
  expect(after.startFen).toBe(before.startFen);
  expect(after.timeControl.id).toBe(before.timeControl.id);
  expect(after.timeControl.initial).toBe(before.timeControl.initial);
  expect(after.timeControl.increment).toBe(before.timeControl.increment);
  expect(Math.abs(after.clocks.w - before.clocks.w)).toBeLessThan(3000);
  expect(Math.abs(after.clocks.b - before.clocks.b)).toBeLessThan(3000);
  expect(Math.abs(after.elapsed.w - before.elapsed.w)).toBeLessThan(3000);
  expect(Math.abs(after.elapsed.b - before.elapsed.b)).toBeLessThan(3000);
  expect(after.diamond).toBe(false);
  expect(after.diamondLossReason).toBe('restored');
  await expect(page.locator('#game-diamond-badge')).toContainText('Sin Partida Brillante');
  await expect(page.locator('#game-diamond-badge')).toHaveAttribute('title', /partida restaurada/);
  await expect(page.locator('#game-diamond-help')).toContainText('Premio perdido: partida restaurada.');
  expect(await page.evaluate(() => window.ajedrezApp.views.game.commentarySelect.value)).toBe('extended');
  await expect(page.locator('#game-commentary-level')).toHaveValue('extended');
});
