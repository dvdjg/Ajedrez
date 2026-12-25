import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('Narrador: tras varias partidas recupera la voz con Piper si falla el sistema', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({
        version: 4,
        language: 'es',
        speechEnabled: true,
        speechEngine: 'auto',
        commentaryLevel: 'normal',
        narratePlayerMoves: true,
        showEval: false,
      }));
    } catch {}
    window.__webSpoken = [];
    window.__piperSpoken = [];
    window.__speechShouldFail = false;
    class FakeUtterance {
      constructor(text) {
        this.text = text;
      }
    }
    const synth = {
      speaking: false,
      paused: false,
      getVoices() {
        return [{ voiceURI: 'es-local', name: 'Español', lang: 'es-ES', localService: true }];
      },
      addEventListener() {},
      cancel() {
        this.speaking = false;
      },
      resume() {
        this.paused = false;
        return Promise.resolve();
      },
      speak(utterance) {
        window.__webSpoken.push(utterance.text);
        this.speaking = true;
        setTimeout(() => {
          utterance.onstart?.();
          if (window.__speechShouldFail) {
            utterance.onerror?.({ error: 'synthesis-failed' });
          } else {
            setTimeout(() => utterance.onend?.(), 2);
          }
        }, 5);
      },
    };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => synth });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, writable: true, value: FakeUtterance });
  });

  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => {
    const app = window.ajedrezApp;
    const view = app.views.game;
    const fakePiper = {
      supported: true,
      hasVoiceForLanguage: (language) => language === 'es',
      voiceForLanguage: () => 'es_ES-davefx-medium',
      speak: async (text) => {
        window.__piperSpoken.push(String(text));
        return true;
      },
      cancel() {},
      setVolume() {},
      unlockAudio() {},
      preload: async () => true,
    };
    app.speech.piper = fakePiper;
    app.speech.providers.set('piper', fakePiper);
    view.initializeEngine = async () => {
      view.setEngineStatus('ready');
    };
    view.maybeEngineMove = async () => {};
    view.startAnalysisPipeline = () => {};
  });

  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await expect.poll(() => page.evaluate(() => window.__webSpoken.length)).toBeGreaterThan(0);
  await page.waitForTimeout(80);
  const firstWeb = await page.evaluate(() => window.__webSpoken.length);

  await page.evaluate(async () => {
    const view = window.ajedrezApp.views.game;
    await view.startNew({ mode: 'engine', color: 'w', rivalId: 'standard', levelId: 'intermedio', timeControlId: 'none', tutorId: 'balanced' });
  });
  await expect.poll(() => page.evaluate(() => window.__webSpoken.length)).toBeGreaterThan(firstWeb);
  await page.waitForTimeout(80);
  expect(await page.evaluate(() => window.__piperSpoken.length)).toBe(0);

  await page.evaluate(async () => {
    window.__speechShouldFail = true;
    const app = window.ajedrezApp;
    const view = app.views.game;
    await view.startNew({ mode: 'engine', color: 'w', rivalId: 'standard', levelId: 'intermedio', timeControlId: 'none', tutorId: 'balanced' });
    view.analysisEnabled = false;
    view.maybeEngineMove = async () => {};
    view.startAnalysisPipeline = () => {};
  });
  await expect.poll(() => page.evaluate(() => window.__piperSpoken.length)).toBeGreaterThan(0);

  await page.locator('#game-board .cb-square[data-square="e2"]').click();
  await page.locator('#game-board .cb-square[data-square="e4"]').click();
  await expect.poll(() => page.evaluate(() => window.__piperSpoken.some((text) => /Peón a e4/i.test(text)))).toBe(true);

  const beforeNextGame = await page.evaluate(() => window.__piperSpoken.length);
  await page.evaluate(async () => {
    const view = window.ajedrezApp.views.game;
    await view.startNew({ mode: 'engine', color: 'w', rivalId: 'standard', levelId: 'intermedio', timeControlId: 'none', tutorId: 'balanced' });
    view.analysisEnabled = false;
    view.maybeEngineMove = async () => {};
    view.startAnalysisPipeline = () => {};
  });
  await expect.poll(() => page.evaluate(() => window.__piperSpoken.length)).toBeGreaterThan(beforeNextGame);
});
