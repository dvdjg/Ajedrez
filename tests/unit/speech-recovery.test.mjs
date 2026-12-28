import test from 'node:test';
import assert from 'node:assert/strict';
import { SpeechPlayer, WebSpeechProvider } from '../../src/ui/speech.js';
import { PiperProvider } from '../../src/ui/piper.js';

class FakeUtterance {
  constructor(text) {
    this.text = text;
    FakeUtterance.created.push(this);
  }
}
FakeUtterance.created = [];

function installFakeSynth({ autoError = false } = {}) {
  FakeUtterance.created = [];
  const spoken = [];
  const events = { cancels: 0, resumes: 0 };
  const synth = {
    speaking: false,
    paused: false,
    getVoices: () => [{ voiceURI: 'es-local', name: 'Español', lang: 'es-ES', localService: true }],
    addEventListener() {},
    cancel() {
      events.cancels += 1;
      this.speaking = false;
    },
    resume() {
      events.resumes += 1;
      this.paused = false;
      return Promise.resolve();
    },
    speak(utterance) {
      spoken.push(utterance.text);
      this.speaking = true;
      if (autoError) {
        setTimeout(() => {
          utterance.onstart?.();
          utterance.onerror?.({ error: 'synthesis-failed' });
        }, 5);
      }
    },
  };
  const previousWindow = globalThis.window;
  const previousUtterance = globalThis.SpeechSynthesisUtterance;
  const previousDocument = globalThis.document;
  globalThis.window = { speechSynthesis: synth, SpeechSynthesisUtterance: FakeUtterance };
  globalThis.SpeechSynthesisUtterance = FakeUtterance;
  if (previousDocument === undefined) globalThis.document = { querySelector: () => null };
  return {
    synth,
    spoken,
    events,
    restore() {
      if (previousWindow === undefined) delete globalThis.window;
      else globalThis.window = previousWindow;
      if (previousUtterance === undefined) delete globalThis.SpeechSynthesisUtterance;
      else globalThis.SpeechSynthesisUtterance = previousUtterance;
      if (previousDocument === undefined) delete globalThis.document;
      else globalThis.document = previousDocument;
    },
  };
}

async function waitFor(condition, timeoutMs = 1000) {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error('tiempo de espera agotado');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function fakePiper() {
  const calls = [];
  return {
    calls,
    provider: {
      supported: true,
      hasVoiceForLanguage: (language) => language === 'es',
      voiceForLanguage: () => 'es_ES-davefx-medium',
      setVolume() {},
      unlockAudio() {},
      cancel() {},
      speak: async (text) => {
        calls.push(text);
        return true;
      },
    },
  };
}

function workerProvider(overrides = {}) {
  return Object.assign(Object.create(PiperProvider.prototype), {
    counter: 0,
    pending: new Map(),
    loaded: new Set(['es_ES-davefx-medium']),
    loading: new Set(['es_ES-davefx-medium']),
    source: null,
    gainNode: null,
    analyser: null,
    chunkDone: null,
    amplitudeFrame: null,
    ended: true,
    voiceBase: '',
    requestTimeoutMs: 1000,
    supported: true,
    onEnd: null,
    onStatus: null,
    ...overrides,
  });
}

test('Web Speech reintenta varios arranques lentos y se recupera al tercero', async () => {
  const fake = installFakeSynth();
  try {
    const provider = new WebSpeechProvider();
    provider.startDelayMs = 5;
    provider.noStartTimeoutMs = 15;
    provider.maxStartAttempts = 3;
    const ends = [];
    provider.onEnd = (completed) => ends.push(completed);
    assert.equal(provider.speak('Locución lenta.', { language: 'es' }), true);
    await waitFor(() => FakeUtterance.created.length >= 3);
    const latest = FakeUtterance.created.at(-1);
    latest.onstart?.();
    assert.equal(provider.failureCount, 2);
    latest.onend?.();
    assert.equal(provider.failureCount, 0);
    assert.deepEqual(ends, [true]);
    assert.equal(provider.active, false);
    assert.ok(fake.events.cancels >= 2);
  } finally {
    fake.restore();
  }
});

test('Web Speech cuenta como fallo un error aunque ya haya empezado', async () => {
  const fake = installFakeSynth();
  try {
    const provider = new WebSpeechProvider();
    const ends = [];
    provider.onEnd = (completed) => ends.push(completed);
    provider.speak('Error a mitad.', { language: 'es' });
    await waitFor(() => FakeUtterance.created.length >= 1);
    const utterance = FakeUtterance.created.at(-1);
    utterance.onstart?.();
    utterance.onerror?.({ error: 'synthesis-failed' });
    assert.deepEqual(ends, [false]);
    assert.equal(provider.failureCount, 1);
    assert.equal(provider.active, false);
  } finally {
    fake.restore();
  }
});

test('SpeechPlayer cae de Web Speech a Piper si falla el sistema y se mantiene hablando', async () => {
  const fake = installFakeSynth({ autoError: true });
  try {
    const player = new SpeechPlayer();
    const piper = fakePiper();
    player.piper = piper.provider;
    player.providers.set('piper', piper.provider);
    assert.equal(await player.speak('Hola desde la recuperación.', { language: 'es' }), true);
    assert.deepEqual(piper.calls, ['Hola desde la recuperación.']);
    assert.equal(fake.spoken.length, 1);
  } finally {
    fake.restore();
  }
});

test('SpeechPlayer no usa el respaldo si la locución fue cancelada o reemplazada', async () => {
  const fake = installFakeSynth();
  try {
    const player = new SpeechPlayer();
    const piper = fakePiper();
    player.piper = piper.provider;
    player.providers.set('piper', piper.provider);
    const pending = player.speak('Locución cancelada.', { language: 'es' });
    await waitFor(() => FakeUtterance.created.length === 1);
    player.cancel();
    assert.equal(await pending, false);
    FakeUtterance.created[0].onerror?.({ error: 'interrupted' });
    assert.deepEqual(piper.calls, []);
    assert.equal(fake.spoken.length, 0);
  } finally {
    fake.restore();
  }
});

test('SpeechPlayer pasa a Piper tras dos fallos consecutivos de Web Speech', async () => {
  const fake = installFakeSynth({ autoError: true });
  try {
    const player = new SpeechPlayer();
    const piper = fakePiper();
    player.piper = piper.provider;
    player.providers.set('piper', piper.provider);
    for (let index = 0; index < 3; index += 1) {
      assert.equal(await player.speak(`Locución ${index}.`, { language: 'es' }), true);
    }
    assert.equal(piper.calls.length, 3);
    assert.equal(fake.spoken.length, 2);
    assert.equal(player.resolveEngine('es'), 'piper');
  } finally {
    fake.restore();
  }
});

test('SpeechPlayer pasa a Piper si Web Speech acumula cancelaciones sin llegar a arrancar', async () => {
  const fake = installFakeSynth();
  try {
    const player = new SpeechPlayer();
    const piper = fakePiper();
    player.piper = piper.provider;
    player.providers.set('piper', piper.provider);
    const first = player.speak('Primera.', { language: 'es' });
    await waitFor(() => fake.spoken.length === 1);
    player.cancel();
    assert.equal(await first, false);
    const second = player.speak('Segunda.', { language: 'es' });
    await waitFor(() => fake.spoken.length === 2);
    player.cancel();
    assert.equal(await second, false);
    assert.equal(await player.speak('Tercera.', { language: 'es' }), true);
    assert.equal(fake.spoken.length, 2);
    assert.deepEqual(piper.calls, ['Tercera.']);
  } finally {
    fake.restore();
  }
});

test('Piper recicla el Worker ante un error de síntesis y rechaza los pendientes', async () => {
  let terminated = 0;
  const provider = workerProvider({
    ended: true,
    worker: {
      postMessage(message) {
        queueMicrotask(() => provider.handleMessage({ type: 'error', id: message.id, error: 'phonemizer-roto' }));
      },
      terminate() {
        terminated += 1;
      },
    },
  });
  const pending = provider.requestChunk('Hola.', 'es_ES-davefx-medium');
  await assert.rejects(pending, /phonemizer-roto/);
  assert.equal(terminated, 1);
  assert.equal(provider.worker, null);
  assert.equal(provider.pending.size, 0);
  assert.equal(provider.loaded.size, 0);
  assert.equal(provider.loading.size, 0);
});

test('Piper mantiene el vigilante tras cancelar para reciclar un Worker colgado', async () => {
  let terminated = 0;
  const provider = workerProvider({
    requestTimeoutMs: 30,
    ended: true,
    worker: {
      postMessage() {},
      terminate() {
        terminated += 1;
      },
    },
  });
  const pending = provider.requestChunk('Hola cancelada.', 'es_ES-davefx-medium');
  provider.cancel();
  assert.equal(await pending, false);
  assert.equal(terminated, 0);
  await waitFor(() => terminated === 1, 200);
  assert.equal(provider.worker, null);
});

test('Piper descarta la locución en curso si se recicla el Worker', async () => {
  let resolveDone;
  let startedResolve;
  const started = new Promise((resolve) => { startedResolve = resolve; });
  const provider = workerProvider({
    generation: 0,
    ended: true,
    volume: 1,
    playbackVolume: 1,
    worker: { postMessage() {}, terminate() {} },
  });
  provider.requestChunk = () => Promise.resolve(new ArrayBuffer(4));
  provider.startChunk = async () => {
    const done = new Promise((resolve) => { resolveDone = resolve; });
    provider.chunkDone = resolveDone;
    startedResolve();
    return { started: true, done, stop() { resolveDone(true); } };
  };
  const speaking = provider.speak('Hola mundo.', { language: 'es', voiceId: 'es_ES-davefx-medium' });
  await started;
  provider.handleWorkerFailure(new Error('caído'));
  assert.equal(await speaking, false);
});

test('Piper prepara la primera frase y speak reutiliza el audio cacheado', async () => {
  const calls = [];
  const provider = workerProvider({
    generation: 0,
    ended: true,
    requestTimeoutMs: 1000,
  });
  provider.requestChunk = (text, voiceId) => {
    calls.push({ text, voiceId });
    return Promise.resolve(new ArrayBuffer(8));
  };
  provider.startChunk = async () => ({ started: true, done: Promise.resolve(true), stop() {} });
  assert.equal(await provider.prepareText('Hola mundo. Segunda frase.', {
    language: 'es',
    voiceId: 'es_ES-davefx-medium',
  }), true);
  assert.deepEqual(calls.map((item) => item.text), ['Hola mundo.']);
  assert.equal(await provider.prepareText('Hola mundo. Segunda frase.', {
    language: 'es',
    voiceId: 'es_ES-davefx-medium',
  }), true);
  assert.equal(calls.length, 1);
  assert.equal(await provider.speak('Hola mundo.', {
    language: 'es',
    voiceId: 'es_ES-davefx-medium',
  }), true);
  assert.equal(calls.length, 1);
});

test('Piper recicla el Worker si una petición queda colgada y libera la cola', async () => {
  let terminated = 0;
  const provider = workerProvider({
    requestTimeoutMs: 20,
    ended: true,
    worker: {
      postMessage() {},
      terminate() {
        terminated += 1;
      },
    },
  });
  const pending = provider.requestChunk('Hola colgada.', 'es_ES-davefx-medium');
  await assert.rejects(pending, /speech-worker-timeout/);
  assert.equal(terminated, 1);
  assert.equal(provider.worker, null);
  assert.equal(provider.pending.size, 0);
  assert.equal(provider.loaded.size, 0);
});
