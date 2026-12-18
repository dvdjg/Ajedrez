import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function waitApp(page) {
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
}

test('Modo emisión: pizarra, fantasmas, efectos, encuesta, escenas y PNG sin tocar la partida', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  const initialFen = await page.evaluate(() => window.ajedrezApp.activeGame.fen);

  await page.locator('#stream-button').click();
  await expect(page.locator('#screen-stream')).toHaveClass(/is-active/);
  const stage = page.locator('#stream-preview .stream-stage');
  const square = (name) => page.locator(`#stream-preview .cb-square[data-square="${name}"]`);

  await square('e2').click();
  await square('e4').click();
  await expect(stage.locator('.stream-ann-svg line')).toHaveCount(1);
  await square('d2').click();
  await square('d4').click();
  await expect(stage.locator('.stream-ann-svg line')).toHaveCount(2);
  await page.locator('#stream-undo').click();
  await expect(stage.locator('.stream-ann-svg line')).toHaveCount(1);

  await page.locator('[data-stream-tool="circle"]').click();
  await square('e4').click();
  await expect(stage.locator('.stream-ann-svg circle')).toHaveCount(1);
  await page.locator('[data-stream-tool="text"]').click();
  await page.locator('#stream-text-value').fill('¡Bomba!');
  await square('d5').click();
  await expect(stage.locator('.stream-text-mark')).toHaveText('¡Bomba!');

  await page.locator('[data-stream-effect="explosion"]').click();
  await expect(stage.locator('.fx-explosion')).toHaveCount(1);
  await page.locator('#stream-hide').click();
  await expect(stage).toHaveClass(/is-overlay-hidden/);
  await page.locator('#stream-hide').click();
  await expect(stage).not.toHaveClass(/is-overlay-hidden/);

  await page.locator('[data-stream-tool="ghost"]').click();
  await square('g1').click();
  await square('f3').click();
  await expect(page.locator('#stream-ghost-label')).toContainText('Paso 1 de 1');
  await page.locator('#stream-ghost-prev').click();
  await expect(page.locator('#stream-ghost-label')).toContainText('Paso 0 de 1');
  await expect(stage.locator('.cb')).not.toHaveClass(/is-ghost/);
  await page.locator('#stream-ghost-next').click();
  await expect(stage.locator('.cb')).toHaveClass(/is-ghost/);
  expect(await page.evaluate(() => window.ajedrezApp.activeGame.fen)).toBe(initialFen);

  await page.locator('#stream-poll-question').fill('¿Mejor jugada?');
  await page.locator('#stream-poll-options').fill('Cf3\ne4');
  await page.locator('#stream-poll-apply').click();
  await expect(stage.locator('.stream-poll')).toBeVisible();
  await page.locator('[data-poll-vote="0"][data-poll-delta="1"]').click();
  await expect(stage.locator('.stream-poll')).toContainText('1 · 100%');

  await page.locator('#stream-scene-name').fill('Apertura bomba');
  await page.locator('#stream-scene-save').click();
  await expect(page.locator('.stream-scene-item')).toHaveCount(1);
  await page.locator('#stream-clear').click();
  await expect(stage.locator('.stream-ann-svg line')).toHaveCount(0);
  await page.locator('[data-scene-load]').click();
  await expect(stage.locator('.stream-ann-svg line')).toHaveCount(1);
  await expect(stage.locator('.stream-text-mark')).toHaveText('¡Bomba!');
  await expect(page.locator('#stream-ghost-label')).toContainText('Paso 1 de 1');

  const downloadPromise = page.waitForEvent('download');
  await page.locator('#stream-export-png').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.png$/);

  await page.locator('#stream-share-scene').click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('broadcast=1&scene=');
  const shareUrl = await page.evaluate(() => navigator.clipboard.readText());
  const shared = await context.newPage();
  await shared.goto(shareUrl);
  await shared.waitForSelector('#stream-broadcast-root .cb-square');
  await expect.poll(() => shared.locator('#stream-broadcast-root .stream-ann-svg line').count()).toBe(1);
  await expect(shared.locator('#stream-broadcast-root .stream-text-mark')).toHaveText('¡Bomba!');
  await shared.close();
});

test('Modo emisión: sincronización con OBS y mando remoto', async ({ browser, page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await page.locator('#stream-button').click();
  await page.locator('#stream-preview .cb-square[data-square="e2"]').click();
  await page.locator('#stream-preview .cb-square[data-square="e4"]').click();
  const obsUrl = await page.locator('#stream-obs-url').inputValue();
  const remoteUrl = await page.locator('#stream-remote-url').inputValue();

  const obsContext = await browser.newContext();
  const obsPage = await obsContext.newPage();
  await obsPage.goto(obsUrl);
  await obsPage.waitForSelector('#stream-broadcast-root .cb-square');
  await expect.poll(() => obsPage.locator('#stream-broadcast-root .stream-ann-svg line').count(), { timeout: 6000 }).toBeGreaterThan(0);

  await page.locator('[data-stream-effect="confetti"]').click();
  await expect(obsPage.locator('#stream-broadcast-root .fx-confetti')).toHaveCount(1, { timeout: 5000 });

  const remoteContext = await browser.newContext();
  const remotePage = await remoteContext.newPage();
  await remotePage.goto(remoteUrl);
  await remotePage.waitForSelector('#remote-preview .cb-square');
  await expect(remotePage.locator('#remote-status')).toContainText('Conectado', { timeout: 6000 });
  await remotePage.locator('[data-remote-effect="explosion"]').click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.stream.live.v1')).effect?.type), { timeout: 6000 }).toBe('explosion');
  await expect(page.locator('#stream-preview .fx-explosion')).toHaveCount(1);
  await expect(obsPage.locator('#stream-broadcast-root .fx-explosion')).toHaveCount(1, { timeout: 5000 });

  await obsContext.close();
  await remoteContext.close();
});
