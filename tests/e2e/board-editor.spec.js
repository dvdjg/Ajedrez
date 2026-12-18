import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('editor visual valida y aplica una posición libre al explorador y a los ajustes', async ({ page }) => {
  const requests = [];
  await page.route('**/explorer.lichess.ovh/**', async (route) => {
    const url = new URL(route.request().url());
    requests.push(url.searchParams.get('fen') ?? '');
    await route.fulfill({ json: { white: 0, draws: 0, black: 0, moves: [], topGames: [] } });
  });
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#card-explorer').click();
  await expect(page.locator('#screen-explorer')).toHaveClass(/is-active/);

  await page.locator('#explorer-editor').click();
  const modal = page.locator('.modal-board-editor');
  await expect(modal).toBeVisible();
  await expect(modal.locator('.editor-square')).toHaveCount(64);
  await expect(modal.locator('.editor-palette-item')).toHaveCount(13);
  await expect(modal).toContainText('Analizar con Stockfish');
  await expect(modal).toContainText('Jugar desde aquí');

  await modal.locator('#editor-clear').click();
  await expect(modal.locator('[data-castle="K"]')).toBeDisabled();
  await modal.locator('.btn-primary').click();
  await expect(modal.locator('#editor-status')).toContainText('Coloca exactamente un rey blanco y uno negro');
  await expect(modal).toBeVisible();

  const place = async (piece, square) => {
    await modal.locator(`[data-editor-piece="${piece}"]`).click();
    await modal.locator(`[data-editor-square="${square}"]`).click();
  };
  await place('wK', 'e1');
  await place('bK', 'e8');
  await place('wQ', 'd1');
  await expect(modal.locator('#editor-fen-preview')).toHaveText('4k3/8/8/8/8/8/8/3QK3 w - - 0 1');
  await modal.locator('.btn-primary').click();
  await expect(modal).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.explorer.chess.fen())).toBe('4k3/8/8/8/8/8/8/3QK3 w - - 0 1');
  await expect(modal).toBeHidden();
  await expect.poll(() => requests.includes('4k3/8/8/8/8/8/8/3QK3 w - - 0 1')).toBe(true);

  await page.locator('[data-nav="settings"]').first().click();
  await page.locator('#settings-open-editor').scrollIntoViewIfNeeded();
  await page.locator('#settings-open-editor').click();
  const settingsModal = page.locator('.modal-board-editor');
  await expect(settingsModal).toBeVisible();
  await settingsModal.locator('#editor-clear').click();
  await settingsModal.locator('[data-editor-piece="wK"]').click();
  await settingsModal.locator('[data-editor-square="a1"]').click();
  await settingsModal.locator('[data-editor-piece="bK"]').click();
  await settingsModal.locator('[data-editor-square="h8"]').click();
  await settingsModal.locator('.btn-primary').click();
  await expect(settingsModal).toBeHidden();
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.settings.v1') ?? '{}'));
  expect(settings.startPositionId).toBe('custom');
  expect(settings.customStartFen).toBe('7k/8/8/8/8/8/8/K7 w - - 0 1');
  await expect(page.locator('#settings-start-position')).toHaveValue('custom');
});
