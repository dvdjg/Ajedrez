import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const startEngine = async (page) => {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await page.locator('#game-board').scrollIntoViewIfNeeded();
};

const square = (page, name) => page.locator(`#game-board .cb-square[data-square="${name}"]`);
const gameState = (page) => page.evaluate(() => {
  const game = window.ajedrezApp.views.game?.game;
  return game ? { ply: game.ply, moves: game.moveLog.map((move) => move.san) } : null;
});

test('Buscar actualizaciones ahora consulta version.json al pulsar', async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  let requested = 0;
  let serveNew = false;
  await page.route('**/version.json*', async (route) => {
    requested += 1;
    if (serveNew) {
      await route.fulfill({ json: { version: '9.9.9' } });
      return;
    }
    const response = await route.fetch();
    await route.fulfill({ response });
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('[data-nav="settings"]').first().click();
  serveNew = true;
  await page.locator('#settings-check-updates').scrollIntoViewIfNeeded();
  const beforeClick = requested;
  await page.locator('#settings-check-updates').click();
  await expect.poll(() => requested).toBeGreaterThan(beforeClick);
  await expect(page.locator('.modal-backdrop')).toBeVisible();
  await expect(page.locator('.modal-backdrop')).toContainText('9.9.9');
});

test('borrar partidas guardadas no las restaura al vencer el autosave ni al recargar', async ({ page }) => {
  await startEngine(page);
  await square(page, 'e2').click();
  await square(page, 'e4').click();
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.games.v1') ?? '[]').length)).toBeGreaterThan(0);
  await page.evaluate(() => {
    const app = window.ajedrezApp;
    const game = app.views.game.game;
    app.saveSessionFor(game);
  });
  await page.locator('[data-nav="settings"]').first().click();
  await page.locator('#settings-clear-games').scrollIntoViewIfNeeded();
  await page.locator('#settings-clear-games').click();
  await page.locator('.modal-backdrop .btn-danger').click();
  await page.waitForTimeout(500);
  const afterClear = await page.evaluate(() => ({
    games: localStorage.getItem('ajedrez.games.v1'),
    session: localStorage.getItem('ajedrez.session.v1'),
  }));
  expect(afterClear.games).toBe('[]');
  expect(afterClear.session).toBeNull();
  await page.reload();
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.waitForTimeout(300);
  const afterReload = await page.evaluate(() => ({
    games: JSON.parse(localStorage.getItem('ajedrez.games.v1') ?? '[]').length,
    session: localStorage.getItem('ajedrez.session.v1'),
  }));
  expect(afterReload.games).toBe(0);
  expect(afterReload.session).toBeNull();
});

test('una partida guardada con título destaca en la biblioteca', async ({ page }) => {
  await startEngine(page);
  await page.evaluate(() => {
    const app = window.ajedrezApp;
    app.saveGame(app.views.game.game, 'Mi partida memorable');
  });
  await page.locator('[data-nav="library"]').first().click();
  await expect(page.locator('.game-card.is-titled')).toHaveCount(1);
  await expect(page.locator('.game-card.is-titled .game-title-main')).toHaveText('Mi partida memorable');
  await expect(page.locator('.game-card.is-titled')).not.toContainText('Partida con título');
});

test('widget de sonido: volumen seleccionable y persistente por dispositivo', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      if (sessionStorage.getItem('__sound_widget_init')) return;
      localStorage.clear();
      sessionStorage.setItem('__sound_widget_init', '1');
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#sound-toggle').click();
  await expect(page.locator('#sound-panel')).toBeVisible();
  await expect(page.locator('#sound-volume-value')).toHaveText('100%');
  await page.locator('#sound-volume').evaluate((element) => {
    element.value = '35';
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('#sound-volume-value')).toHaveText('35%');
  const state = await page.evaluate(() => ({
    setting: window.ajedrezApp.settings.soundVolume,
    volume: window.ajedrezApp.sound.volume,
    stored: JSON.parse(localStorage.getItem('ajedrez.settings.v1') ?? '{}').soundVolume,
  }));
  expect(state.setting).toBe(0.35);
  expect(state.volume).toBe(0.35);
  expect(state.stored).toBe(0.35);

  await page.reload();
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#sound-toggle').click();
  await expect(page.locator('#sound-volume-value')).toHaveText('35%');
  await expect(page.locator('#sound-volume')).toHaveValue('35');
  expect(await page.evaluate(() => window.ajedrezApp.sound.volume)).toBe(0.35);
});

test('altavoz general: silencia al narrador y su volumen se combina con el del narrador', async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => window.ajedrezApp.updateSetting({ speechVolume: 0.5 }));
  await page.locator('#sound-toggle').click();
  const range = page.locator('#sound-volume');
  await range.evaluate((element) => {
    element.value = '60';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.speech.volume)).toBeCloseTo(0.3, 5);
  await range.evaluate((element) => {
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const stored = await page.evaluate(() => ({
    soundVolume: window.ajedrezApp.settings.soundVolume,
    speechVolume: window.ajedrezApp.settings.speechVolume,
    storage: JSON.parse(localStorage.getItem('ajedrez.settings.v1') ?? '{}').soundVolume,
  }));
  expect(stored.soundVolume).toBe(0.6);
  expect(stored.speechVolume).toBe(0.5);
  expect(stored.storage).toBe(0.6);

  const before = await page.evaluate(async () => {
    const app = window.ajedrezApp;
    window.__speechCalls = [];
    window.__speechCancels = 0;
    app.speech.speak = async (text) => {
      window.__speechCalls.push(String(text));
      return true;
    };
    const cancel = app.speech.cancel.bind(app.speech);
    app.speech.cancel = () => {
      window.__speechCancels += 1;
      return cancel();
    };
    const ok = await app.speak('Con altavoz');
    return { ok, calls: [...window.__speechCalls], enabled: app.speech.enabled };
  });
  expect(before).toEqual({ ok: true, calls: ['Con altavoz'], enabled: true });

  await page.locator('#sound-enabled').evaluate((element) => element.click());
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.settings.sound)).toBe(false);
  const off = await page.evaluate(async () => {
    const app = window.ajedrezApp;
    const forced = await app.speak('Forzado', { force: true });
    return {
      forced,
      calls: [...window.__speechCalls],
      cancels: window.__speechCancels,
      enabled: app.speech.enabled,
      volume: app.speech.volume,
    };
  });
  expect(off.forced).toBe(false);
  expect(off.calls).toEqual(['Con altavoz']);
  expect(off.cancels).toBeGreaterThan(0);
  expect(off.enabled).toBe(false);
  expect(off.volume).toBe(0);

  await page.locator('#sound-enabled').evaluate((element) => element.click());
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.settings.sound)).toBe(true);
  const on = await page.evaluate(async () => {
    const app = window.ajedrezApp;
    const ok = await app.speak('De vuelta');
    return {
      ok,
      calls: [...window.__speechCalls],
      enabled: app.speech.enabled,
      volume: app.speech.volume,
    };
  });
  expect(on.ok).toBe(true);
  expect(on.calls).toEqual(['Con altavoz', 'De vuelta']);
  expect(on.enabled).toBe(true);
  expect(on.volume).toBeCloseTo(0.3, 5);
});

test('licencias y créditos mencionan al desarrollador y el objetivo del proyecto', async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('[data-nav="settings"]').first().click();
  await page.locator('#settings-licenses').scrollIntoViewIfNeeded();
  await page.locator('#settings-licenses').click();
  const modal = page.locator('.modal-backdrop');
  await expect(modal).toBeVisible();
  await expect(modal).toContainText('David Jurado González');
  await expect(modal).toContainText(/inteligencia artificial/i);
  await expect(modal).toContainText(/alternativa gratuita para jugar y aprender ajedrez/i);
});

test('cerrar partida guardándola la deja en la biblioteca para retomarla', async ({ page }) => {
  await startEngine(page);
  await square(page, 'e2').click();
  await square(page, 'e4').click();
  await expect.poll(async () => (await gameState(page)).moves[0]).toBe('e4');
  await page.locator('#game-menu-btn').click();
  await page.locator('.modal-menu button', { hasText: 'Cerrar partida' }).click();
  await expect(page.locator('.modal-close-game')).toBeVisible();
  await expect(page.locator('.modal-close-game')).toContainText('Guardar y cerrar');
  await expect(page.locator('.modal-close-game')).toContainText('Perder y cerrar');
  await page.locator('.modal-close-game .btn-primary').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.currentScreen)).toBe('home');
  await page.waitForTimeout(500);
  const state = await page.evaluate(() => {
    const app = window.ajedrezApp;
    const games = JSON.parse(localStorage.getItem('ajedrez.games.v1') ?? '[]');
    return {
      activeGame: Boolean(app.activeGame),
      sessionRecord: Boolean(app.sessionRecord),
      session: localStorage.getItem('ajedrez.session.v1'),
      games,
    };
  });
  expect(state.activeGame).toBe(false);
  expect(state.sessionRecord).toBe(false);
  expect(state.session).toBeNull();
  expect(state.games).toHaveLength(1);
  expect(state.games[0].result).toBe('*');
  expect(state.games[0].moves).toBeGreaterThanOrEqual(1);

  await page.locator('[data-nav="library"]').first().click();
  await page.locator('.game-card [data-action="continue"]').first().click();
  await expect.poll(() => page.evaluate(() => Boolean(window.ajedrezApp.activeGame) && window.ajedrezApp.currentScreen === 'game')).toBe(true);
  expect(await page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBeGreaterThanOrEqual(1);
});

test('cerrar partida perdiéndola registra la derrota por abandono y cierra la sesión', async ({ page }) => {
  await startEngine(page);
  await square(page, 'e2').click();
  await square(page, 'e4').click();
  await expect.poll(async () => (await gameState(page)).moves[0]).toBe('e4');
  await page.locator('#game-menu-btn').click();
  await page.locator('.modal-menu button', { hasText: 'Cerrar partida' }).click();
  await page.locator('.modal-close-game .btn-danger').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.currentScreen)).toBe('home');
  await page.waitForTimeout(500);
  const state = await page.evaluate(() => {
    const app = window.ajedrezApp;
    const games = JSON.parse(localStorage.getItem('ajedrez.games.v1') ?? '[]');
    return {
      activeGame: Boolean(app.activeGame),
      sessionRecord: Boolean(app.sessionRecord),
      session: localStorage.getItem('ajedrez.session.v1'),
      games,
    };
  });
  expect(state.activeGame).toBe(false);
  expect(state.sessionRecord).toBe(false);
  expect(state.session).toBeNull();
  expect(state.games).toHaveLength(1);
  expect(state.games[0].result).toBe('0-1');
  expect(state.games[0].termination?.reason).toBe('abandonment');
  expect(state.games[0].termination?.winner).toBe('b');
});

test('actualización automática al arrancar cuando version.json publica una versión nueva', async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.route('**/version.json*', async (route) => {
    await route.fulfill({ json: { version: '9.9.9' } });
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  const modal = page.locator('.modal-backdrop');
  await expect(modal).toBeVisible();
  await expect(modal).toContainText('Nueva versión disponible');
  await expect(modal).toContainText('9.9.9');
  await expect(modal).toContainText('1.49.10');
});

test('una partida sin título propio no muestra insignia ni título inventado', async ({ page }) => {
  await startEngine(page);
  await square(page, 'e2').click();
  await square(page, 'e4').click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.games.v1') ?? '[]').length)).toBeGreaterThan(0);
  await page.locator('[data-nav="library"]').first().click();
  const card = page.locator('.game-card').first();
  await expect(card).toBeVisible();
  await expect(card).not.toHaveClass(/is-titled/);
  await expect(card).not.toContainText('Partida con título');
  await expect(card).not.toContainText(' vs ');
  const record = await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.games.v1') ?? '[]')[0]);
  expect(record.title).toBe('');
  expect(record.customTitle).toBe(false);
});


test('volumen del narrador: slider en Ajustes, aplicado a la voz y persistente', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.reload();
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('[data-nav="settings"]').first().click();
  const slider = page.locator('#settings-speech-volume');
  await expect(slider).toBeVisible();
  await expect(page.locator('#settings-speech-volume-value')).toHaveText('100%');
  await slider.evaluate((el) => {
    el.value = '40';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('#settings-speech-volume-value')).toHaveText('40%');
  expect(await page.evaluate(() => window.ajedrezApp.speech.volume)).toBeCloseTo(0.4, 5);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.settings.v1')).speechVolume)).toBeCloseTo(0.4, 5);
  const piperGain = await page.evaluate(async () => {
    const piper = window.ajedrezApp.speech.piper;
    const previousContext = piper.audioContext;
    piper.audioContext = {
      state: 'running',
      destination: {},
      resume: async () => {},
      decodeAudioData: async () => ({}),
      createBufferSource: () => ({ connect() {}, start() {}, stop() {} }),
      createGain: () => ({ gain: { value: 1 }, connect() {} }),
      createAnalyser: () => ({ fftSize: 0, connect() {}, getByteTimeDomainData() {} }),
    };
    await piper.play(new ArrayBuffer(8), 0.4);
    const initial = piper.gainNode?.gain.value;
    piper.setVolume(0.1);
    const live = piper.gainNode?.gain.value;
    piper.finishSpeaking();
    piper.source = null;
    piper.analyser = null;
    piper.audioContext = previousContext;
    return { initial, live };
  });
  expect(piperGain).toEqual({ initial: 0.4, live: 0.1 });
  await page.reload();
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('[data-nav="settings"]').first().click();
  await expect(page.locator('#settings-speech-volume')).toHaveValue('40');
  await expect(page.locator('#settings-speech-volume-value')).toHaveText('40%');
  expect(await page.evaluate(() => window.ajedrezApp.speech.volume)).toBeCloseTo(0.4, 5);
});
