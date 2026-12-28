import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('no precalienta Piper con la voz del sistema y sí al seleccionar la neuronal', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({
        version: 4,
        language: 'es',
        speechEnabled: true,
        sound: true,
        speechEngine: 'system',
        commentaryLevel: 'off',
        showEval: false,
      }));
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.waitForTimeout(700);
  const initial = await page.evaluate(() => {
    const piper = window.ajedrezApp.speech.piper;
    return { worker: Boolean(piper.worker), loaded: piper.loaded.size };
  });
  expect(initial).toEqual({ worker: false, loaded: 0 });

  await page.evaluate(() => {
    window.__preloads = [];
    const app = window.ajedrezApp;
    const piper = app.speech.piper;
    piper.supported = true;
    piper.preload = async (voiceId) => {
      window.__preloads.push(voiceId);
      piper.loaded.add(voiceId);
      return true;
    };
    app.updateSetting({ speechEngine: 'piper' });
  });
  await expect.poll(() => page.evaluate(() => window.__preloads.length)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__preloads[0])).toBe('es_ES-davefx-medium');
});

test('el análisis prepara la primera locución al cargar y espera a que esté lista antes de avanzar al pulsar play', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({
        version: 4,
        language: 'es',
        speechEnabled: true,
        sound: true,
        speechEngine: 'system',
        commentaryLevel: 'off',
        showEval: false,
      }));
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => {
    const app = window.ajedrezApp;
    const view = app.views.analysis;
    app.navigate('analysis');
    view.startAnalysisRun = () => {};
    view.autoAnalysisRunner.stop?.();
    app.speak = async () => true;
    window.__prepared = [];
    window.__prepResolvers = [];
    app.prepareSpeech = (text) => {
      window.__prepared.push(String(text));
      return new Promise((resolve) => { window.__prepResolvers.push(resolve); });
    };
    view.setNarrationMode('full');
    view.loadPgn('1. e4 e5 2. Nf3 Nc6 *');
  });
  await expect.poll(() => page.evaluate(() => window.__prepared.length)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__prepared[0])).toContain('e4');
  await page.evaluate(() => window.__prepResolvers.shift()?.(true));

  await page.evaluate(() => {
    const app = window.ajedrezApp;
    const view = app.views.analysis;
    window.__playbackPrepared = [];
    window.__resolvePlaybackPrep = null;
    app.prepareSpeech = (text) => {
      window.__playbackPrepared.push(String(text));
      return new Promise((resolve) => { window.__resolvePlaybackPrep = resolve; });
    };
    view.preparedNarrationKey = null;
    view.preparedNarrationPromise = null;
    view.currentIndex = 0;
    view.togglePlay();
  });
  await page.waitForTimeout(350);
  expect(await page.evaluate(() => window.ajedrezApp.views.analysis.currentIndex)).toBe(0);
  await expect.poll(() => page.evaluate(() => window.__playbackPrepared.length)).toBeGreaterThan(0);
  await page.evaluate(() => window.__resolvePlaybackPrep?.(true));
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.analysis.currentIndex)).toBeGreaterThan(0);
  await page.evaluate(() => window.ajedrezApp.views.analysis.stopPlayback({ request: false }));
});

test('el indicador de carga de la voz neuronal es persistente y muestra el progreso', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({
        version: 4,
        language: 'es',
        speechEnabled: true,
        sound: true,
        speechEngine: 'system',
        commentaryLevel: 'off',
        showEval: false,
      }));
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => {
    window.ajedrezApp.speech.piper.emitStatus({
      state: 'loading',
      progress: 0.35,
      voiceId: 'es_ES-davefx-medium',
    });
  });
  const indicator = page.locator('#voice-loading-indicator');
  await expect(indicator).toBeVisible();
  await expect(page.locator('#voice-loading-label')).toContainText('Cargando voz neuronal');
  await expect(page.locator('#voice-loading-percent')).toHaveText('35%');
  await page.waitForTimeout(2600);
  await expect(indicator).toBeVisible();
  await expect(page.locator('.toast', { hasText: 'Cargando voz neuronal' })).toHaveCount(0);

  await page.evaluate(() => {
    window.ajedrezApp.speech.piper.emitStatus({
      state: 'loading',
      progress: 0.72,
      voiceId: 'es_ES-davefx-medium',
    });
  });
  await expect(page.locator('#voice-loading-percent')).toHaveText('72%');

  await page.evaluate(() => {
    window.ajedrezApp.speech.piper.emitStatus({
      state: 'synthesizing',
      voiceId: 'es_ES-davefx-medium',
    });
  });
  await expect(page.locator('#voice-loading-label')).toHaveText('Generando audio…');
  await expect(indicator).toHaveClass(/is-indeterminate/);
  await expect(page.locator('#voice-loading-percent')).toHaveText('');

  await page.evaluate(() => {
    window.ajedrezApp.speech.piper.emitStatus({
      state: 'ready',
      voiceId: 'es_ES-davefx-medium',
    });
  });
  await expect(indicator).toBeHidden();

  await page.evaluate(() => {
    window.ajedrezApp.speech.piper.emitStatus({
      state: 'synthesizing',
      voiceId: 'es_ES-davefx-medium',
    });
  });
  await expect(indicator).toBeHidden();
  await page.evaluate(() => {
    window.ajedrezApp.speech.piper.emitStatus({
      state: 'loading',
      progress: 0.9,
      voiceId: 'es_ES-davefx-medium',
    });
  });
  await expect(indicator).toBeHidden();
});
