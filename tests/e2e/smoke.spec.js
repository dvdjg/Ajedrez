import { test, expect } from '@playwright/test';

async function startEngine(page) {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await page.locator('#game-board').scrollIntoViewIfNeeded();
}

const square = (page, name) => page.locator(`#game-board .cb-square[data-square="${name}"]`);
const gameState = (page) => page.evaluate(() => {
  const view = window.ajedrezApp.views.game;
  const game = view?.game;
  if (!game) return null;
  return {
    ply: game.ply,
    moves: game.moveLog.map((move) => move.san),
    busy: view.engineBusy,
    engineTurn: game.isEngineTurn,
    over: game.isOver,
    selected: view.board.selected,
  };
});

test('clic simple: seleccionar e2, ver destinos y jugar e4; el motor responde', async ({ page }) => {
  await startEngine(page);
  await square(page, 'e2').click();
  await expect(square(page, 'e2')).toHaveClass(/selected/);
  await expect(square(page, 'e4')).toHaveAttribute('data-target', '1');
  await square(page, 'e4').click();
  await expect.poll(async () => (await gameState(page)).moves[0]).toBe('e4');
  await expect.poll(async () => (await gameState(page)).ply, { timeout: 25000 }).toBeGreaterThanOrEqual(2);
  const state = await gameState(page);
  expect(state.moves[0]).toBe('e4');
  expect(state.busy).toBe(false);
  const clocks = page.locator('#screen-game .clock-pill');
  await expect(clocks).toHaveCount(2);
  for (let i = 0; i < 2; i += 1) {
    await expect(clocks.nth(i)).toBeVisible();
    await expect(clocks.nth(i)).toHaveClass(/is-countup/);
  }
});

test('segundo clic sobre la misma pieza cancela la selección', async ({ page }) => {
  await startEngine(page);
  await square(page, 'e2').click();
  await expect(square(page, 'e2')).toHaveClass(/selected/);
  await square(page, 'e2').click();
  await expect.poll(async () => (await gameState(page)).selected).toBeNull();
  await expect(square(page, 'e4')).not.toHaveAttribute('data-target', '1');
  expect((await gameState(page)).ply).toBe(0);
});

test('arrastre real: llevar e2 a e4 con el ratón', async ({ page }) => {
  await startEngine(page);
  const from = await square(page, 'e2').boundingBox();
  const to = await square(page, 'e4').boundingBox();
  expect(from).not.toBeNull();
  expect(to).not.toBeNull();
  const startX = from.x + from.width / 2;
  const startY = from.y + from.height / 2;
  const endX = to.x + to.width / 2;
  const endY = to.y + to.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move((startX + endX) / 2, (startY + endY) / 2, { steps: 5 });
  await page.mouse.move(endX, endY, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await gameState(page)).moves[0]).toBe('e4');
});
