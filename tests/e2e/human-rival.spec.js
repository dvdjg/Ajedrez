import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function waitApp(page) {
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
}

test('Inicio: rival Humano Lichess con nivel visible, franjas y token opcional en Ajustes', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({
        version: 4,
        language: 'es',
        speechEnabled: false,
        sound: false,
        showEval: false,
        commentaryLevel: 'off',
      }));
    } catch {}
  });
  await page.goto('/');
  await waitApp(page);

  const human = page.locator('#home-rival [data-rival="humano"]');
  await expect(human).toBeVisible();
  await expect(page.locator('#home-rival [data-rival]')).toHaveCount(7);
  await expect(page.locator('#home-rival [data-rival-group]')).toHaveCount(3);
  await expect(page.locator('[data-rival-group="engine"] .rival-group-label')).toHaveText('Motor');
  await expect(page.locator('[data-rival-group="human"] .rival-group-label')).toHaveText('Humano con niveles');
  await expect(page.locator('[data-rival-group="styles"] .rival-group-label')).toHaveText('Humanos con estilo fijo');
  await expect(page.locator('[data-rival-group="human"] .rival-option-meta')).toContainText('8 niveles');
  await expect(page.locator('[data-rival-group="human"] .rival-option-meta')).toContainText('Lichess');
  await expect(page.locator('#home-rival-pick-help')).toContainText('Humano Lichess');
  await human.click();
  await expect(human).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#home-level-block')).toBeVisible();
  await expect(page.locator('#home-level-label')).toHaveText('Nivel de Humano Lichess');
  await expect(page.locator('#home-rival-note')).toBeHidden();
  await expect(page.locator('#home-rival-description')).toContainText('Lichess');
  await expect(page.locator('#home-level-elo')).toContainText('Franja Lichess');
  await expect(page.locator('#home-level-elo')).toContainText('1400–1599');

  await page.locator('#home-level').evaluate((element) => {
    element.value = '5';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(page.locator('#home-level-elo')).toContainText('1600–1799');
  expect(await page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem('ajedrez.settings.v1') ?? '{}');
    return { rival: stored.preferredRival, level: stored.preferredLevel };
  })).toEqual({ rival: 'humano', level: 'avanzado' });

  const fixed = page.locator('#home-rival [data-rival="bruto"]');
  await fixed.click();
  await expect(page.locator('#home-level-block')).toBeHidden();
  await expect(page.locator('#home-rival-note')).toBeVisible();
  await page.locator('#home-rival [data-rival="standard"]').click();
  await expect(page.locator('#home-level-block')).toBeVisible();
  await expect(page.locator('#home-rival-note')).toBeHidden();

  await page.locator('[data-nav="settings"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'settings');
  await expect(page.locator('#settings-lichess-token')).toHaveValue('');
  await expect(page.locator('#settings-lichess-token-status')).toContainText('Sin token');
  await page.locator('#settings-lichess-token').fill('token-local-de-prueba');
  await page.locator('#settings-lichess-token').press('Tab');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ajedrez.lichess.token'))).toBe('token-local-de-prueba');
  await expect(page.locator('#settings-lichess-token-status')).toContainText('Token guardado');
  await page.locator('#settings-lichess-token').fill('');
  await page.locator('#settings-lichess-token').press('Tab');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ajedrez.lichess.token'))).toBeNull();
});

test('Partida: Humano Lichess consulta /lichess con franja y ritmo y juega con las frecuencias reales', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.lichess.token', 'token-local-de-prueba');
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({
        version: 4,
        language: 'es',
        speechEnabled: false,
        sound: false,
        showEval: false,
        commentaryLevel: 'off',
      }));
    } catch {}
  });
  const requests = [];
  await page.route('https://explorer.lichess.ovh/lichess**', async (route) => {
    const request = route.request();
    requests.push({ url: request.url(), authorization: request.headers().authorization ?? '' });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        white: 100,
        draws: 20,
        black: 80,
        moves: [
          { uci: 'e2e4', san: 'e4', white: 70, draws: 20, black: 10 },
          { uci: 'd2d4', san: 'd4', white: 20, draws: 10, black: 5 },
        ],
      }),
    });
  });
  await page.goto('/');
  await waitApp(page);
  await page.evaluate(async () => {
    Math.random = () => 0.01;
    const app = window.ajedrezApp;
    const view = app.views.game;
    const fakeEngine = {
      ready: true,
      setOption: async () => {},
      newGame: async () => {},
      cancelActive() {},
      search: async () => {
        throw new Error('No se debía consultar Stockfish si hay memoria Lichess');
      },
    };
    view.initializeEngine = async () => {
      view.playEngine = fakeEngine;
      view.setEngineStatus('ready');
    };
    view.startAnalysisPipeline = () => {};
    app.navigate('game');
    await view.startNew({
      mode: 'engine',
      color: 'b',
      rivalId: 'humano',
      levelId: 'intermedio',
      timeControlId: '10-0',
      tutorId: 'balanced',
    });
  });
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(1);
  expect(await page.evaluate(() => window.ajedrezApp.views.game.game.moveLog[0].san)).toBe('e4');
  expect(requests).toHaveLength(1);
  expect(requests[0].url).toContain('/lichess?');
  expect(requests[0].url).toContain('ratings%5B%5D=1400');
  expect(requests[0].url).toContain('speeds%5B%5D=rapid');
  expect(requests[0].url).not.toContain('token-local-de-prueba');
  expect(requests[0].authorization).toBe('Bearer token-local-de-prueba');
});
