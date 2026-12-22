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
test('arrastrar una casilla vacía del tablero desplaza la página sin iniciar jugada', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await startEngine(page);
  const board = page.locator('#game-board');
  expect(await board.evaluate((el) => getComputedStyle(el).touchAction)).toBe('pan-y');
  expect(await square(page, 'e2').evaluate((el) => getComputedStyle(el).touchAction)).toBe('none');
  expect(await square(page, 'e4').evaluate((el) => getComputedStyle(el).touchAction)).toBe('auto');

  await page.evaluate(() => window.scrollTo(0, 0));
  const box = await square(page, 'e4').boundingBox();
  expect(box).not.toBeNull();
  const startY = await page.evaluate(() => window.scrollY);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 90, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(startY);
  const state = await gameState(page);
  expect(state.ply).toBe(0);
  expect(state.selected).toBeNull();
});


test('lista de jugadas: el caballo se muestra con símbolo de pieza', async ({ page }) => {
  await startEngine(page);
  await square(page, 'g1').click();
  await square(page, 'f3').click();
  await expect(page.locator('#game-move-list .san').first()).toHaveText('♘f3');
  const glyphRatio = await page.locator('#game-move-list .move-btn').first().evaluate((button) => {
    const glyph = button.querySelector('.san');
    return parseFloat(getComputedStyle(glyph).fontSize) / parseFloat(getComputedStyle(button).fontSize);
  });
  expect(glyphRatio).toBeCloseTo(1.2, 2);
});
