/**
 * @file src/ui/piper.js
 * @summary Proveedor Piper local con Worker, ONNX, progreso y reproducción WAV.
 * @requires vendor/piper y assets/piper; Web Worker, Web Audio y fetch.
 * @usedBy SpeechPlayer y SettingsView.
 * @see docs/REFERENCIA_CODIGO.md
 */

const PIPER_VOICE_CACHE = 'ajedrez-piper-voices-v1';

export const PIPER_VOICES = [
  { id: 'es_ES-davefx-medium', lang: 'es', labelKey: 'settings.speechPiperVoiceEs' },
  { id: 'en_US-joe-medium', lang: 'en', labelKey: 'settings.speechPiperVoiceEn' },
];

/**
 * Voz neuronal local ejecutada en Web Worker. Carga ONNX bajo demanda y reproduce WAV.
 * Requiere vendor/piper y assets/piper; el build de Cloudflare los excluye por tamaño.
 */
export class PiperProvider {
  constructor() {
    const bundledValue = document.querySelector('meta[name="ajedrez-piper-bundled"]')?.content?.toLowerCase();
    const bundled = bundledValue !== 'no' && bundledValue !== 'false';
    this.supported = typeof Worker !== 'undefined' && bundled;
    this.worker = null;
    this.pending = new Map();
    this.counter = 0;
    this.latestId = 0;
    this.loaded = new Set();
    this.loading = new Set();
    this.onStatus = null;
    this.audioContext = null;
    this.source = null;
    this.analyser = null;
    this.gainNode = null;
    this.amplitudeFrame = null;
    this.ended = true;
    this.onStart = null;
    this.onEnd = null;
    this.onAmplitude = null;
    this.volume = 1;
    const configuredBase = window.AJEDREZ_PIPER_VOICE_BASE || document.querySelector('meta[name="ajedrez-piper-voice-base"]')?.content || '';
    this.voiceBase = configuredBase
      ? new URL(configuredBase.endsWith('/') ? configuredBase : `${configuredBase}/`, location.href).href
      : '';
  }

  getVoices() {
    return PIPER_VOICES;
  }

  setVolume(value) {
    const number = Number(value);
    this.volume = Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : 1;
    // Si una locución Piper ya está sonando, aplica el nuevo volumen al instante.
    if (this.gainNode?.gain) {
      try { this.gainNode.gain.value = this.volume; } catch {}
    }
  }

  hasVoiceForLanguage(language) {
    return this.supported && PIPER_VOICES.some((voice) => voice.lang === language);
  }

  isLoaded(voiceId) {
    return this.loaded.has(voiceId);
  }

  /** URL absolutas de configuración y modelo de una voz (local o CDN configurado). */
  voiceAssetUrls(voiceId) {
    const base = this.voiceBase || new URL('../../assets/piper/voices/', import.meta.url).href;
    const normalized = base.endsWith('/') ? base : `${base}/`;
    return {
      config: `${normalized}${voiceId}.onnx.json`,
      model: `${normalized}${voiceId}.onnx`,
    };
  }

  hasRemoteBase() {
    return Boolean(this.voiceBase);
  }

  async isVoiceCached(voiceId) {
    if (!voiceId || !('caches' in window)) return false;
    try {
      const cache = await caches.open(PIPER_VOICE_CACHE);
      const { config, model } = this.voiceAssetUrls(voiceId);
      return Boolean(await cache.match(config) && await cache.match(model));
    } catch {
      return false;
    }
  }

  /**
   * Descarga una voz remota a Cache Storage. El service worker intercepta después
   * las peticiones del worker de Piper y las sirve sin red.
   */
  async downloadVoice(voiceId, options = {}) {
    if (!voiceId) throw new Error('Voz Piper desconocida');
    if (!('caches' in window)) throw new Error('Cache Storage no disponible');
    if (!this.voiceBase) throw new Error('No hay una URL de voces configurada');
    const cache = await caches.open(PIPER_VOICE_CACHE);
    const { config, model } = this.voiceAssetUrls(voiceId);
    if (await cache.match(config) && await cache.match(model)) return true;
    const fetchAndStore = async (url, onProgress) => {
      const response = await fetch(url, { mode: 'cors', cache: 'no-store' });
      if (!response.ok) throw new Error(`No se pudo descargar ${url} (${response.status})`);
      const copy = response.clone();
      const total = Number(response.headers.get('Content-Length') ?? 0);
      if (response.body) {
        const reader = response.body.getReader();
        let loaded = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          loaded += value.byteLength;
          onProgress?.(loaded, total);
        }
      } else {
        const buffer = await response.arrayBuffer();
        onProgress?.(buffer.byteLength, total || buffer.byteLength);
      }
      await cache.put(url, copy);
    };
    await fetchAndStore(config);
    await fetchAndStore(model, (loaded, total) => options.onProgress?.(loaded, total));
    return true;
  }

  /** El Worker se crea una sola vez y se reutiliza entre locuciones. */
  ensureWorker() {
    if (this.worker) return this.worker;
    if (!this.supported) throw new Error('Web Workers no disponibles');
    this.worker = new Worker(new URL('../../vendor/piper/piper-worker.js', import.meta.url));
    this.worker.onmessage = (event) => this.handleMessage(event.data);
    this.worker.onerror = (event) => {
      const error = new Error(event.message || 'Error del motor de voz');
      for (const pending of this.pending.values()) pending.reject(error);
      this.pending.clear();
    };
    return this.worker;
  }

  unlockAudio() {
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextClass) return;
    this.audioContext = this.audioContext ?? new AudioContextClass();
    if (this.audioContext.state === 'suspended') this.audioContext.resume().catch(() => {});
  }

  async speak(text, options = {}) {
    if (this.source) {
      try {
        this.source.stop();
      } catch {
        this.source = null;
      }
    }
    const requested = PIPER_VOICES.find((voice) => voice.id === options.voiceId && voice.lang === options.language);
    const voice = requested ?? PIPER_VOICES.find((item) => item.lang === options.language);
    if (!voice) throw new Error('No hay una voz Piper para este idioma');
    const voiceId = voice.id;
    const id = ++this.counter;
    this.latestId = id;
    this.loading.add(voiceId);
    const worker = this.ensureWorker();
    const result = new Promise((resolve, reject) => {
      const requestedVolume = options.volume == null ? this.volume : Number(options.volume);
      const volume = Number.isFinite(requestedVolume) ? Math.min(1, Math.max(0, requestedVolume)) : this.volume;
      this.pending.set(id, { resolve, reject, onStatus: options.onStatus, onProgress: options.onProgress, voiceId, volume });
    });
    worker.postMessage({ type: 'speak', id, text, voiceId, voiceBase: this.voiceBase || undefined });
    return result;
  }

  async preload(voiceId, options = {}) {
    if (!voiceId) return false;
    if (this.loaded.has(voiceId)) return true;
    const id = ++this.counter;
    const worker = this.ensureWorker();
    const result = new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onStatus: options.onStatus, onProgress: options.onProgress, voiceId });
    });
    worker.postMessage({ type: 'preload', id, voiceId, voiceBase: this.voiceBase || undefined });
    return result;
  }

  async handleMessage(message) {
    if (!message || typeof message !== 'object') return;
    const pending = this.pending.get(message.id);
    if (!pending) return;
    if (message.type === 'progress') {
      const progress = message.total ? message.loaded / message.total : null;
      this.emitStatus({
        state: 'loading',
        voiceId: pending.voiceId,
        loaded: message.loaded,
        total: message.total,
        progress,
      });
      pending.onProgress?.(message.loaded, message.total);
      return;
    }
    if (message.type === 'status') {
      this.emitStatus({ state: message.state, voiceId: pending.voiceId });
      return;
    }
    if (message.type === 'preloaded') {
      this.loaded.add(pending.voiceId);
      this.loading.delete(pending.voiceId);
      this.pending.delete(message.id);
      this.emitStatus({ state: 'ready', voiceId: pending.voiceId });
      pending.resolve(true);
      return;
    }
    if (message.type === 'error') {
      this.loading.delete(pending.voiceId);
      this.pending.delete(message.id);
      this.emitStatus({ state: 'error', voiceId: pending.voiceId, error: message.error });
      pending.reject(new Error(message.error));
      return;
    }
    if (message.type === 'result') {
      this.loaded.add(pending.voiceId);
      this.loading.delete(pending.voiceId);
      this.pending.delete(message.id);
      if (message.id !== this.latestId) {
        pending.resolve(false);
        return;
      }
      try {
        await this.play(message.wav, pending.volume);
        this.emitStatus({ state: 'ready', voiceId: pending.voiceId });
        pending.resolve(true);
      } catch (error) {
        this.emitStatus({ state: 'error', voiceId: pending.voiceId, error: String(error?.message ?? error) });
        pending.reject(error);
      }
    }
  }

  emitStatus(status) {
    if (this.onStatus) this.onStatus({ engine: 'piper', ...status });
  }

  async play(wav, volume = this.volume) {
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextClass) throw new Error('AudioContext no disponible');
    this.audioContext = this.audioContext ?? new AudioContextClass();
    await Promise.race([
      this.audioContext.resume(),
      new Promise((resolve) => setTimeout(resolve, 300)),
    ]);
    if (this.audioContext.state !== 'running') {
      // Sin gesto de usuario el navegador puede dejar el contexto suspendido.
      this.onEnd?.();
      return false;
    }
    const buffer = await this.audioContext.decodeAudioData(wav.slice(0));
    if (this.source) {
      try {
        this.source.stop();
      } catch {
        this.source = null;
      }
    }
    const source = this.audioContext.createBufferSource();
    source.buffer = buffer;
    const analyser = this.audioContext.createAnalyser();
    analyser.fftSize = 256;
    const gain = this.audioContext.createGain();
    const level = Number(volume);
    gain.gain.value = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 1;
    this.gainNode = gain;
    source.connect(gain);
    gain.connect(analyser);
    analyser.connect(this.audioContext.destination);
    this.source = source;
    this.analyser = analyser;
    this.ended = false;
    const data = new Uint8Array(analyser.fftSize);
    const tickAmplitude = () => {
      if (!this.analyser) return;
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        const value = (data[i] - 128) / 128;
        sum += value * value;
      }
      this.onAmplitude?.(Math.min(1, Math.sqrt(sum / data.length) * 4.5));
      this.amplitudeFrame = requestAnimationFrame(tickAmplitude);
    };
    source.onended = () => this.finishSpeaking();
    this.onStart?.();
    this.amplitudeFrame = requestAnimationFrame(tickAmplitude);
    source.start();
    return true;
  }

  finishSpeaking() {
    if (this.ended) return;
    this.ended = true;
    if (this.amplitudeFrame) cancelAnimationFrame(this.amplitudeFrame);
    this.amplitudeFrame = null;
    this.analyser = null;
    this.gainNode = null;
    this.onAmplitude?.(0);
    this.onEnd?.();
  }

  cancel() {
    this.latestId = ++this.counter;
    if (this.source) {
      try {
        this.source.stop();
      } catch {
        this.source = null;
      }
    }
    this.finishSpeaking();
    for (const pending of this.pending.values()) {
      pending.resolve(false);
    }
    this.pending.clear();
  }

  voiceForLanguage(language) {
    return PIPER_VOICES.find((voice) => voice.lang === language)?.id ?? null;
  }
}
