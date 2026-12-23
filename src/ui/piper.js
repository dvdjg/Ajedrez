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
 * Divide una locución en fragmentos breves para empezar a hablar antes y
 * sintetizar el resto mientras se reproduce. La primera frase siempre va sola
 * para reducir el tiempo hasta la primera respuesta; las demás se agrupan hasta
 * el límite. Respeta frases y cláusulas; solo parte por palabras si una cláusula
 * supera el límite.
 */
export function splitSpeechChunks(text, maxChars = 150) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = (clean.match(/[^.!?…]+[.!?…]+(?=\s|$)|[^.!?…]+$/g) ?? [clean])
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  if (!sentences.length) return [];
  if (sentences.length === 1 && sentences[0].length <= maxChars) return [sentences[0]];

  const splitLongPart = (part) => {
    const result = [];
    let line = '';
    for (const word of part.split(' ')) {
      if (!line) line = word;
      else if ((line + ' ' + word).length <= maxChars) line += ' ' + word;
      else {
        result.push(line);
        line = word;
      }
    }
    if (line) result.push(line);
    return result;
  };
  const splitSentence = (sentence) => {
    if (sentence.length <= maxChars) return [sentence];
    const clauses = sentence.split(/(?<=[,;:])\s+/).filter(Boolean);
    const parts = clauses.length > 1 ? clauses : [sentence];
    const result = [];
    let current = '';
    const flush = () => {
      if (current) result.push(current);
      current = '';
    };
    for (const rawPart of parts) {
      const part = rawPart.trim();
      if (!part) continue;
      if (part.length > maxChars) {
        flush();
        result.push(...splitLongPart(part));
        continue;
      }
      if (!current) current = part;
      else if ((current + ' ' + part).length <= maxChars) current += ' ' + part;
      else {
        flush();
        current = part;
      }
    }
    flush();
    return result;
  };

  const chunks = splitSentence(sentences[0]);
  let current = '';
  const flush = () => {
    if (current) chunks.push(current);
    current = '';
  };
  const addPart = (rawPart) => {
    const part = rawPart.trim();
    if (!part) return;
    if (part.length > maxChars) {
      flush();
      const lines = splitLongPart(part);
      if (lines.length) {
        chunks.push(...lines.slice(0, -1));
        current = lines[lines.length - 1];
      }
      return;
    }
    if (!current) current = part;
    else if ((current + ' ' + part).length <= maxChars) current += ' ' + part;
    else {
      flush();
      current = part;
    }
  };
  for (const sentence of sentences.slice(1)) {
    if (sentence.length <= maxChars) {
      addPart(sentence);
      continue;
    }
    const clauses = sentence.split(/(?<=[,;:])\s+/).filter(Boolean);
    if (clauses.length > 1) {
      for (const clause of clauses) addPart(clause);
    } else {
      addPart(sentence);
    }
  }
  flush();
  return chunks;
}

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
    this.playbackVolume = 1;
    this.generation = 0;
    this.chunkDone = null;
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
    this.playbackVolume = this.volume;
    // Si una locución Piper ya está sonando, aplica el nuevo volumen al instante
    // y conserva el valor para los fragmentos que todavía quedan por reproducir.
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
      this.handleWorkerFailure(new Error(event.message || 'Error del motor de voz'));
    };
    this.worker.onmessageerror = () => {
      this.handleWorkerFailure(new Error('No se pudo recibir la respuesta del motor de voz'));
    };
    return this.worker;
  }

  /** Reinicia un Worker caído para que la siguiente locución pueda recuperarse. */
  handleWorkerFailure(error) {
    const failed = this.worker;
    this.worker = null;
    try { failed?.terminate?.(); } catch {}
    const pending = [...this.pending.values()];
    this.pending.clear();
    this.loaded.clear();
    this.loading.clear();
    if (this.source) {
      const source = this.source;
      this.source = null;
      try { source.stop(); } catch {}
    }
    const done = this.chunkDone;
    this.chunkDone = null;
    if (done) done();
    this.finishSpeaking(false);
    const reason = error instanceof Error ? error : new Error(String(error || 'Error del motor de voz'));
    for (const item of pending) item.reject(reason);
  }

  unlockAudio() {
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextClass) return;
    this.audioContext = this.audioContext ?? new AudioContextClass();
    if (this.audioContext.state === 'suspended') this.audioContext.resume().catch(() => {});
  }

  requestChunk(text, voiceId, options = {}) {
    const id = ++this.counter;
    const worker = this.ensureWorker();
    const promise = new Promise((resolve, reject) => {
      this.pending.set(id, {
        resolve,
        reject,
        onStatus: options.onStatus,
        onProgress: options.onProgress,
        voiceId,
      });
    });
    worker.postMessage({ type: 'speak', id, text, voiceId, voiceBase: this.voiceBase || undefined });
    return promise.then((result) => (result && result.wav ? result.wav : false));
  }

  /**
   * Sintetiza por fragmentos en el Worker. La primera frase se pide sola y el
   * resto queda encolado en el Worker mientras se sintetiza y reproduce la
   * primera; un nuevo speak/cancel invalida todos los fragmentos pendientes y
   * corta el audio en curso.
   */
  async speak(text, options = {}) {
    this.cancel();
    const requested = PIPER_VOICES.find((voice) => voice.id === options.voiceId && voice.lang === options.language);
    const voice = requested ?? PIPER_VOICES.find((item) => item.lang === options.language);
    if (!voice) throw new Error('No hay una voz Piper para este idioma');
    const chunks = splitSpeechChunks(text);
    if (!chunks.length) return false;
    const chunkMeta = [];
    let cursor = 0;
    for (const chunk of chunks) {
      const at = text.indexOf(chunk, cursor);
      const start = at >= 0 ? at : cursor;
      chunkMeta.push({ text: chunk, start });
      cursor = start + chunk.length;
    }
    const voiceId = voice.id;
    const generation = this.generation;
    const requestedVolume = options.volume == null ? this.volume : Number(options.volume);
    const volume = Number.isFinite(requestedVolume) ? Math.min(1, Math.max(0, requestedVolume)) : this.volume;
    this.playbackVolume = volume;
    this.loading.add(voiceId);
    let started = false;
    try {
      const requests = chunks.map((chunk, index) => (
        this.requestChunk(chunk, voiceId, index === 0 ? options : {}).then(
          (wav) => ({ wav }),
          (error) => ({ error }),
        )
      ));
      for (let index = 0; index < chunks.length; index += 1) {
        const prepared = await requests[index];
        if (generation !== this.generation) return false;
        if (prepared.error) throw prepared.error;
        const wav = prepared.wav;
        if (!wav) throw new Error('No se pudo sintetizar la voz');
        this.loaded.add(voiceId);
        this.loading.delete(voiceId);
        const playback = await this.startChunk(wav, this.playbackVolume, generation, {
          text: chunkMeta[index].text,
          charStart: chunkMeta[index].start,
          onBoundary: options.onBoundary,
        });
        if (generation !== this.generation) {
          playback?.stop?.();
          return false;
        }
        if (!playback?.started) {
          this.cancel();
          return false;
        }
        if (!started) {
          started = true;
          this.ended = false;
          this.onStart?.();
          options.onStart?.();
        }
        await playback.done;
        if (generation !== this.generation) return false;
      }
      if (generation !== this.generation) return false;
      this.finishSpeaking(true);
      return true;
    } catch (error) {
      if (generation !== this.generation) return false;
      this.cancel();
      throw error;
    }
  }

  async startChunk(wav, volume, generation, { text = '', charStart = 0, onBoundary = null } = {}) {
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextClass) throw new Error('AudioContext no disponible');
    if (!this.audioContext || this.audioContext.state === 'closed') {
      this.audioContext = new AudioContextClass();
    }
    await Promise.race([
      Promise.resolve(this.audioContext.resume?.()).catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 900)),
    ]);
    if (generation !== this.generation) return { started: false };
    if (this.audioContext.state !== 'running') return { started: false };
    const buffer = await this.audioContext.decodeAudioData(wav.slice(0));
    if (generation !== this.generation) return { started: false };
    if (this.source) {
      try { this.source.stop(); } catch { this.source = null; }
    }
    const source = this.audioContext.createBufferSource();
    source.buffer = buffer;
    const analyser = this.audioContext.createAnalyser();
    analyser.fftSize = 256;
    const gain = this.audioContext.createGain();
    const level = Number(volume);
    gain.gain.value = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 1;
    source.connect(gain);
    gain.connect(analyser);
    analyser.connect(this.audioContext.destination);
    this.source = source;
    this.analyser = analyser;
    this.gainNode = gain;
    let resolveDone;
    const done = new Promise((resolve) => { resolveDone = resolve; });
    this.chunkDone = resolveDone;
    const data = new Uint8Array(analyser.fftSize);
    const words = [];
    const wordPattern = /\S+/g;
    let wordMatch = null;
    while ((wordMatch = wordPattern.exec(text))) {
      words.push({ index: wordMatch.index, length: wordMatch[0].length });
    }
    let emittedWords = 0;
    let startedAt = 0;
    const duration = Number.isFinite(buffer.duration) && buffer.duration > 0 ? buffer.duration : 1;
    const tickAmplitude = () => {
      if (this.analyser !== analyser) return;
      if (startedAt && onBoundary) {
        const elapsed = Math.max(0, this.audioContext.currentTime - startedAt);
        const charPosition = Math.min(text.length, (elapsed / duration) * Math.max(1, text.length));
        while (emittedWords < words.length && words[emittedWords].index <= charPosition) {
          const word = words[emittedWords];
          onBoundary({
            charIndex: charStart + word.index,
            charLength: word.length,
            word: text.slice(word.index, word.index + word.length),
          });
          emittedWords += 1;
        }
      }
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        const value = (data[i] - 128) / 128;
        sum += value * value;
      }
      this.onAmplitude?.(Math.min(1, Math.sqrt(sum / data.length) * 4.5));
      this.amplitudeFrame = requestAnimationFrame(tickAmplitude);
    };
    source.onended = () => {
      if (this.source === source) {
        this.source = null;
        this.analyser = null;
        this.gainNode = null;
        if (this.amplitudeFrame) cancelAnimationFrame(this.amplitudeFrame);
        this.amplitudeFrame = null;
        this.onAmplitude?.(0);
        if (this.chunkDone === resolveDone) this.chunkDone = null;
      }
      resolveDone(true);
    };
    this.amplitudeFrame = requestAnimationFrame(tickAmplitude);
    source.start();
    startedAt = this.audioContext.currentTime;
    return {
      started: true,
      done,
      stop: () => {
        try { source.stop(); } catch {}
        resolveDone(true);
      },
    };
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
    if (message.type === 'cancelled') {
      this.pending.delete(message.id);
      pending.resolve(false);
      return;
    }
    if (message.type === 'result') {
      this.loaded.add(pending.voiceId);
      this.loading.delete(pending.voiceId);
      this.pending.delete(message.id);
      pending.resolve({ wav: message.wav });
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

  finishSpeaking(completed = true) {
    if (this.ended) return;
    this.ended = true;
    if (this.amplitudeFrame) cancelAnimationFrame(this.amplitudeFrame);
    this.amplitudeFrame = null;
    this.analyser = null;
    this.gainNode = null;
    this.chunkDone = null;
    this.onAmplitude?.(0);
    this.onEnd?.(completed);
  }

  cancel() {
    this.generation += 1;
    this.latestId = ++this.counter;
    const ids = [...this.pending.keys()];
    if (this.worker && ids.length) {
      try { this.worker.postMessage({ type: 'cancel', ids }); } catch {}
    }
    if (this.source) {
      const source = this.source;
      this.source = null;
      try { source.stop(); } catch {}
    }
    const done = this.chunkDone;
    this.chunkDone = null;
    if (done) done();
    this.finishSpeaking(false);
    for (const pending of this.pending.values()) {
      pending.resolve(false);
    }
    this.pending.clear();
    this.loading.clear();
  }

  voiceForLanguage(language) {
    return PIPER_VOICES.find((voice) => voice.lang === language)?.id ?? null;
  }
}
