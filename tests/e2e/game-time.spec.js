import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('partida con tutor: muestra y narra el ritmo de juego al iniciar', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => {
    window.__spoken = [];
    window.ajedrezApp.speak = (text) => {
      window.__spoken.push(String(text ?? ''));
      return Promise.resolve(true);
    };
  });
  await page.locator('#home-time [data-time="3-2"]').click();
  await page.locator('#btn-start-tutor').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-tutor').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await expect(page.locator('#game-time-pill')).toHaveText('3 + 2 · Blitz');
  await expect.poll(() => page.evaluate(() => window.__spoken.join(' '))).toContain('El ritmo de juego es Blitz: 3 + 2.');
  await expect.poll(() => page.evaluate(() => window.__spoken.join(' '))).toContain('Voy a ser tu tutor');
});

test('partida contra el motor: muestra y narra el ritmo de juego al iniciar', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => {
    window.__spoken = [];
    window.ajedrezApp.speak = (text) => {
      window.__spoken.push(String(text ?? ''));
      return Promise.resolve(true);
    };
  });
  await page.locator('#home-time [data-time="5-0"]').click();
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await expect(page.locator('#game-time-pill')).toHaveText('5 + 0 · Blitz');
  await expect.poll(() => page.evaluate(() => window.__spoken.join(' '))).toContain('El ritmo de juego es Blitz: 5 + 0.');
});
