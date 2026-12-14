/**
 * @file src/ui/piper.js
 * @summary Proveedor Piper local con Worker, ONNX, progreso y reproducción WAV.
 * @requires vendor/piper y assets/piper; Web Worker, Web Audio y fetch.
 * @usedBy SpeechPlayer y SettingsView.
 * @see docs/REFERENCIA_CODIGO.md
 */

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
    this.voiceBase = window.AJEDREZ_PIPER_VOICE_BASE || document.querySelector('meta[name="ajedrez-piper-voice-base"]')?.content || '';
  }

  getVoices() {
    return PIPER_VOICES;
  }

  hasVoiceForLanguage(language) {
    return this.supported && PIPER_VOICES.some((voice) => voice.lang === language);
  }

  isLoaded(voiceId) {
    return this.loaded.has(voiceId);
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
      this.pending.set(id, { resolve, reject, onStatus: options.onStatus, onProgress: options.onProgress, voiceId });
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
        await this.play(message.wav);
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

  async play(wav) {
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextClass) throw new Error('AudioContext no disponible');
    this.audioContext = this.audioContext ?? new AudioContextClass();
    await Promise.race([
      this.audioContext.resume(),
      new Promise((resolve) => setTimeout(resolve, 300)),
    ]);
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
    source.connect(this.audioContext.destination);
    this.source = source;
    source.start();
    return true;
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
    for (const pending of this.pending.values()) {
      pending.resolve(false);
    }
    this.pending.clear();
  }

  voiceForLanguage(language) {
    return PIPER_VOICES.find((voice) => voice.lang === language)?.id ?? null;
  }
}
