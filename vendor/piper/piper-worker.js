importScripts('./ort.wasm.min.js', './piper_phonemize.js');

const BASE = new URL('./', self.location.href);
const DEFAULT_VOICE_BASE = new URL('../../assets/piper/voices/', self.location.href);
let voiceBase = DEFAULT_VOICE_BASE;
const VOICES = {
  'es_ES-davefx-medium': 'es_ES-davefx-medium',
  'en_US-joe-medium': 'en_US-joe-medium',
};

ort.env.wasm.wasmPaths = BASE.href;
ort.env.wasm.numThreads = 1;
ort.env.wasm.simd = true;
ort.env.logLevel = 'error';

let phonemizerPromise = null;
let pendingPhonemes = null;
let queue = Promise.resolve();
const sessions = new Map();
const cancelledIds = new Set();

function isCancelled(id) {
  return cancelledIds.has(id);
}

function finishCancelled(id) {
  cancelledIds.delete(id);
  postMessage({ type: 'cancelled', id });
}

function getPhonemizer() {
  if (!phonemizerPromise) {
    try {
      phonemizerPromise = Promise.resolve(createPiperPhonemize({
        locateFile: (file) => new URL(
          file.endsWith('.wasm') ? 'piper_phonemize.wasm' : 'piper_phonemize.data',
          BASE,
        ).href,
        print: (line) => {
          if (!pendingPhonemes) return;
          try {
            const parsed = JSON.parse(line);
            const resolve = pendingPhonemes.resolve;
            pendingPhonemes = null;
            resolve(parsed.phoneme_ids ?? []);
          } catch (error) {
            const reject = pendingPhonemes.reject;
            pendingPhonemes = null;
            reject(error);
          }
        },
        printErr: (line) => {
          if (!pendingPhonemes) return;
          const reject = pendingPhonemes.reject;
          pendingPhonemes = null;
          reject(new Error(line));
        },
      })).catch((error) => {
        phonemizerPromise = null;
        throw error;
      });
    } catch (error) {
      phonemizerPromise = null;
      throw error;
    }
  }
  return phonemizerPromise;
}

async function phonemize(text, config) {
  const phonemizer = await getPhonemizer();
  return new Promise((resolve, reject) => {
    pendingPhonemes = { resolve, reject };
    try {
      phonemizer.callMain([
        '-l',
        config.espeak.voice,
        '--input',
        JSON.stringify([{ text }]),
        '--espeak_data',
        '/espeak-ng-data',
      ]);
    } catch (error) {
      pendingPhonemes = null;
      reject(error);
    }
  });
}

async function fetchWithProgress(url, onProgress) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`No se pudo cargar ${url}`);
  const total = Number(response.headers.get('Content-Length') ?? 0);
  if (!response.body) {
    const buffer = await response.arrayBuffer();
    onProgress?.(buffer.byteLength, total || buffer.byteLength);
    return buffer;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let loaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress?.(loaded, total);
  }
  const output = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output.buffer;
}

async function loadVoice(voiceId, onProgress) {
  const cached = sessions.get(voiceId);
  if (cached) return cached;
  const file = VOICES[voiceId];
  if (!file) throw new Error(`Voz Piper desconocida: ${voiceId}`);
  const configResponse = await fetch(new URL(`${file}.onnx.json`, voiceBase));
  if (!configResponse.ok) throw new Error('No se pudo cargar la configuración de la voz');
  const config = await configResponse.json();
  let lastEmit = 0;
  let lastLoaded = 0;
  const report = (loaded, total) => {
    const now = performance.now();
    if (loaded !== total && now - lastEmit < 120 && loaded - lastLoaded < 2 * 1024 * 1024) return;
    lastEmit = now;
    lastLoaded = loaded;
    onProgress?.(loaded, total);
  };
  const model = await fetchWithProgress(new URL(`${file}.onnx`, voiceBase).href, report);
  const session = await ort.InferenceSession.create(model, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
  for (const [loadedId, loaded] of sessions) {
    if (loadedId === voiceId) continue;
    try {
      await loaded.session.release?.();
    } catch {}
    sessions.delete(loadedId);
  }
  const result = { session, config };
  sessions.set(voiceId, result);
  return result;
}

function wavFromFloat32(samples, sampleRate) {
  const bytesLength = samples.length * 2 + 44;
  const buffer = new ArrayBuffer(bytesLength);
  const view = new DataView(buffer);
  const writeString = (offset, value) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
  };
  writeString(0, 'RIFF');
  view.setUint32(4, bytesLength - 8, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (const sample of samples) {
    const value = Math.max(-1, Math.min(1, sample));
    view.setInt16(offset, value < 0 ? value * 0x8000 : value * 0x7fff, true);
    offset += 2;
  }
  return buffer;
}

async function speak({ id, text, voiceId }) {
  if (isCancelled(id)) { finishCancelled(id); return; }
  postMessage({ type: 'status', id, state: 'loading' });
  const voice = await loadVoice(voiceId, (loaded, total) => {
    postMessage({ type: 'progress', id, loaded, total });
  });
  if (isCancelled(id)) { finishCancelled(id); return; }
  postMessage({ type: 'status', id, state: 'synthesizing' });
  const phonemeIds = await phonemize(text, voice.config);
  if (isCancelled(id)) { finishCancelled(id); return; }
  if (!phonemeIds.length) throw new Error('No se generaron fonemas');
  const { config, session } = voice;
  const feeds = {
    input: new ort.Tensor('int64', phonemeIds, [1, phonemeIds.length]),
    input_lengths: new ort.Tensor('int64', [phonemeIds.length], [1]),
    scales: new ort.Tensor('float32', [
      config.inference.noise_scale,
      config.inference.length_scale,
      config.inference.noise_w,
    ], [3]),
  };
  if (Object.keys(config.speaker_id_map ?? {}).length) {
    feeds.sid = new ort.Tensor('int64', [0], [1]);
  }
  const output = await session.run(feeds);
  if (isCancelled(id)) { finishCancelled(id); return; }
  const first = output.output ?? output[Object.keys(output)[0]];
  const wav = wavFromFloat32(first.data, config.audio.sample_rate);
  cancelledIds.delete(id);
  postMessage({ type: 'result', id, wav }, [wav]);
}

self.onmessage = (event) => {
  const message = event.data;
  if (!message || typeof message !== 'object') return;
  if (message.voiceBase) {
    const base = new URL(message.voiceBase, self.location.href);
    voiceBase = base.href.endsWith('/') ? base : new URL(`${base.href}/`);
  }
  if (message.type === 'cancel') {
    for (const id of Array.isArray(message.ids) ? message.ids : [message.id]) {
      if (id != null) cancelledIds.add(id);
    }
    return;
  }
  if (message.type === 'preload') {
    queue = queue
      .then(async () => {
        await loadVoice(message.voiceId, (loaded, total) => {
          postMessage({ type: 'progress', id: message.id, loaded, total });
        });
        postMessage({ type: 'preloaded', id: message.id, voiceId: message.voiceId });
      })
      .catch((error) => postMessage({ type: 'error', id: message.id, error: String(error?.message ?? error) }));
    return;
  }
  if (message.type === 'speak') {
    queue = queue
      .then(async () => {
        if (isCancelled(message.id)) { finishCancelled(message.id); return; }
        try {
          await speak(message);
        } finally {
          cancelledIds.delete(message.id);
        }
      })
      .catch((error) => {
        cancelledIds.delete(message.id);
        postMessage({ type: 'error', id: message.id, error: String(error?.message ?? error) });
      });
  }
};
