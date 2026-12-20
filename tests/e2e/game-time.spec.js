import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('modo único: evaluación y profundidad de comentarios se cambian en la propia partida', async ({ page }) => {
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
  await expect(page.locator('#btn-start-tutor')).toHaveCount(0);
  await expect(page.locator('#hero-tutor')).toHaveCount(0);
  await page.locator('#home-time [data-time="3-2"]').click();
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await expect(page.locator('#game-time-pill')).toHaveText('3 + 2 · Blitz');
  await expect.poll(() => page.evaluate(() => window.__spoken.join(' '))).toContain('El ritmo de juego es Blitz: 3 + 2.');
  const speech = await page.evaluate(() => window.__spoken.join(' '));
  expect(speech).toContain('Vas a jugar una partida de ajedrez estándar.');
  expect(speech).toContain('Modalidad: contra el motor.');
  expect(speech).not.toContain('Voy a ser tu tutor');
  expect(speech).toContain('Tu rival será Stockfish clásico.');

  await expect(page.locator('#game-show-eval')).toBeChecked();
  await expect(page.locator('#game-commentary-level')).toHaveValue('normal');
  await expect(page.locator('[data-game-tab="moves"]')).toHaveClass(/is-active/);

  await page.locator('#game-commentary-level').selectOption('off');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.commentaryEnabled())).toBe(false);
  await page.locator('#game-commentary-level').selectOption('extended');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.commentaryEnabled())).toBe(true);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.settings.v1')).commentaryLevel)).toBe('extended');

  await page.locator('label.game-live-option:has(#game-show-eval) .switch').click();
  await expect(page.locator('#game-show-eval')).not.toBeChecked();
  await expect(page.locator('#game-eval-text')).toHaveText('—');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.analysisEnabled)).toBe(true);
  await page.locator('label.game-live-option:has(#game-show-eval) .switch').click();
  await expect(page.locator('#game-show-eval')).toBeChecked();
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
  const engineSpeech = await page.evaluate(() => window.__spoken.join(' '));
  expect(engineSpeech).toContain('Modalidad: contra el motor.');
  expect(engineSpeech).toContain('Tu rival será Stockfish clásico.');
  expect(engineSpeech).not.toContain('Voy a ser tu tutor');
});
