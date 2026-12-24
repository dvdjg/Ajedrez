/**
 * @file src/ui/speech.js
 * @summary Fachada de voz: Web Speech API, selección de proveedor, idioma y fallback.
 * @requires Web Speech API y PiperProvider.
 * @usedBy App, SettingsView, GameView y AnalysisView.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { PIPER_VOICES, PiperProvider } from './piper.js';
import { inferVoiceGender } from './tutorAvatar.js';

/** Proveedor de voz nativo basado en SpeechSynthesis; filtra voces por idioma. */
export class WebSpeechProvider {
  constructor() {
    this.supported = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
    this.voices = [];
    this.onVoicesChanged = null;
    this.lastError = null;
    this.speaking = false;
    this.active = false;
    this.activeToken = 0;
    this.token = 0;
    this.currentUtterance = null;
    this.startTimer = null;
    this.noStartTimer = null;
    this.watchdogTimer = null;
    this.onStart = null;
    this.onEnd = null;
    if (this.supported) {
      this.loadVoices();
      window.speechSynthesis.addEventListener?.('voiceschanged', () => this.loadVoices());
    }
  }

  getVoices() {
    if (!this.supported) return [];
    this.voices = window.speechSynthesis.getVoices() ?? [];
    return this.voices;
  }

  loadVoices() {
    if (!this.supported) return;
    this.voices = window.speechSynthesis.getVoices() ?? [];
    if (this.onVoicesChanged) this.onVoicesChanged(this.voices);
  }

  hasVoiceForLanguage(language) {
    const wanted = (language ?? '').toLowerCase();
    return this.getVoices().some((voice) => {
      const lang = (voice.lang ?? '').toLowerCase();
      return lang === wanted || lang.startsWith(`${wanted}-`);
    });
  }

  clearTimers() {
    if (this.startTimer) clearTimeout(this.startTimer);
    if (this.noStartTimer) clearTimeout(this.noStartTimer);
    if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
    this.startTimer = null;
    this.noStartTimer = null;
    this.watchdogTimer = null;
  }

  speak(text, options = {}) {
    if (!this.supported) return false;
    const clean = normalizeSpeechText(text);
    if (!clean) return false;
    const explicit = options.voiceId
      ? this.getVoices().find((item) => item.voiceURI === options.voiceId)
      : null;
    const voice = explicit && voiceMatchesLanguage(explicit, options.language)
      ? explicit
      : this.pickVoice(options.language);
    if (!voice) {
      this.lastError = new Error('no-voice-for-language');
      options.onStatus?.({ engine: 'system', state: 'error', code: 'no-voice' });
      return false;
    }
    // Cancela la locución anterior y deja un turno del navegador entre cancel y speak:
    // Chrome/Android puede descartar utterances encadenados en el mismo tick.
    this.cancel();
    const token = this.token;
    const synth = window.speechSynthesis;
    const webVolume = Number(options.volume ?? 1);
    this.active = true;
    this.activeToken = token;
    this.speaking = false;
    this.lastError = null;

    const schedule = (attempt) => {
      if (token !== this.activeToken) return;
      let utterance;
      try {
        utterance = new SpeechSynthesisUtterance(clean);
      } catch (error) {
        this.lastError = error;
        this.finishSpeaking(token, false);
        return;
      }
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = options.rate ?? 0.98;
      utterance.pitch = 1;
      utterance.volume = Number.isFinite(webVolume) ? Math.min(1, Math.max(0, webVolume)) : 1;
      utterance.onstart = () => {
        if (token !== this.activeToken || this.currentUtterance !== utterance) return;
        if (this.noStartTimer) clearTimeout(this.noStartTimer);
        this.noStartTimer = null;
        this.speaking = true;
        this.armWatchdog(token, utterance, clean.length);
        this.onStart?.();
        options.onStart?.();
      };
      utterance.onboundary = (event) => {
        if (token !== this.activeToken || this.currentUtterance !== utterance) return;
        if (event?.name && event.name !== 'word') return;
        options.onBoundary?.({
          charIndex: Number.isFinite(event?.charIndex) ? event.charIndex : 0,
          charLength: Number.isFinite(event?.charLength) ? event.charLength : 0,
          name: event?.name ?? 'word',
        });
      };
      utterance.onend = () => {
        if (token !== this.activeToken || this.currentUtterance !== utterance) return;
        this.finishSpeaking(token, true);
      };
      utterance.onerror = (event) => {
        if (token !== this.activeToken || this.currentUtterance !== utterance) return;
        this.lastError = new Error(event?.error || 'speech-error');
        const completed = Boolean(this.speaking);
        this.finishSpeaking(token, completed);
      };
      this.currentUtterance = utterance;
      this.speaking = false;
      if (this.startTimer) clearTimeout(this.startTimer);
      this.startTimer = setTimeout(() => {
        this.startTimer = null;
        if (token !== this.activeToken || this.currentUtterance !== utterance) return;
        try {
          if (typeof synth.resume === 'function') synth.resume();
          synth.speak(utterance);
        } catch (error) {
          this.lastError = error;
          this.finishSpeaking(token, false);
          return;
        }
        if (this.noStartTimer) clearTimeout(this.noStartTimer);
        this.noStartTimer = setTimeout(() => {
          this.noStartTimer = null;
          if (token !== this.activeToken || this.currentUtterance !== utterance || this.speaking) return;
          this.lastError = this.lastError ?? new Error('speech-start-timeout');
          try { synth.cancel(); } catch {}
          if (attempt < 1) {
            schedule(attempt + 1);
            return;
          }
          this.finishSpeaking(token, false);
        }, 3500);
      }, 50);
    };
    try {
      schedule(0);
    } catch (error) {
      this.lastError = error;
      this.finishSpeaking(token, false);
      return false;
    }
    options.onStatus?.({ engine: 'system', state: 'ready' });
    return true;
  }

  pickVoice(language) {
    const voices = this.getVoices();
    const candidates = voices.filter((voice) => voiceMatchesLanguage(voice, language));
    if (!candidates.length) return null;
    return candidates.find((voice) => voice.localService) ?? candidates[0];
  }

  armWatchdog(token, utterance, length) {
    if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
    const maxMs = Math.max(15000, Math.min(120000, 8000 + length * 120));
    this.watchdogTimer = setTimeout(() => {
      this.watchdogTimer = null;
      if (token !== this.activeToken || this.currentUtterance !== utterance) return;
      try { window.speechSynthesis.cancel(); } catch {}
      this.finishSpeaking(token, true);
    }, maxMs);
  }

  finishSpeaking(token = this.activeToken, completed = true) {
    if (!this.active || token !== this.activeToken) return;
    this.clearTimers();
    this.active = false;
    this.activeToken = 0;
    this.speaking = false;
    this.currentUtterance = null;
    this.onEnd?.(completed);
  }

  cancel() {
    if (!this.supported) return;
    const wasActive = this.active;
    this.token += 1;
    this.active = false;
    this.activeToken = 0;
    this.speaking = false;
    this.currentUtterance = null;
    this.clearTimers();
    try {
      window.speechSynthesis.cancel();
    } catch {
      this.lastError = new Error('speech-cancel-failed');
    }
    if (wasActive) this.onEnd?.(false);
  }

  isSpeaking() {
    return this.supported ? window.speechSynthesis.speaking : false;
  }
}

/**
 * Fachada de voz. Resuelve motor según modo/idioma y delega en WebSpeech o Piper.
 * La configuran App.configureSpeech y SettingsView; requiere uno de los proveedores.
 */
export class SpeechPlayer {
  constructor() {
    this.web = new WebSpeechProvider();
    this.piper = new PiperProvider();
    this.providers = new Map([['web', this.web], ['piper', this.piper]]);
    this.supported = this.web.supported || this.piper.supported;
    this.language = 'es';
    this.mode = 'auto';
    this.enabled = false;
    this.volume = 1;
    this.webVoiceURI = '';
    this.piperVoiceId = '';
    this.onVoicesChanged = null;
    this.onStatus = null;
    this.onSpeakStart = null;
    this.onSpeakEnd = null;
    this.onAmplitude = null;
    this.endWaiters = new Set();
    this.requestId = 0;
    const start = () => this.onSpeakStart?.();
    const end = (completed = true) => {
      this.onSpeakEnd?.();
      for (const waiter of [...this.endWaiters]) waiter(completed);
    };
    this.web.onStart = start;
    this.web.onEnd = end;
    this.piper.onStart = start;
    this.piper.onEnd = end;
    this.piper.onAmplitude = (value) => this.onAmplitude?.(value);
    this.piper.onStatus = (status) => this.onStatus?.(status);
    this.web.onVoicesChanged = (voices) => this.onVoicesChanged?.(voices);
  }

  registerProvider(id, provider) {
    this.providers.set(id, provider);
    this.supported = [...this.providers.values()].some((item) => item.supported);
  }

  getVoices() {
    return this.web.getVoices();
  }

  getPiperVoices() {
    return PIPER_VOICES;
  }

  setLanguage(language) {
    this.language = language;
  }

  setMode(mode) {
    this.mode = mode === 'auto' || this.providers.has(mode) ? mode : 'auto';
  }

  setEnabled(value) {
    const next = Boolean(value);
    if (this.enabled === next) return;
    this.enabled = next;
    if (!this.enabled) this.cancel();
  }

  /** Volumen 0..1 compartido por Web Speech y Piper; 0 silencia sin apagar la narración. */
  setVolume(value) {
    const number = Number(value);
    this.volume = Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : 1;
    this.piper.setVolume?.(this.volume);
  }

  setWebVoice(voiceURI) {
    this.webVoiceURI = voiceURI ?? '';
  }

  setPiperVoice(voiceId) {
    this.piperVoiceId = voiceId ?? '';
  }

  /** En modo auto prefiere una voz del sistema del idioma y cae a Piper si existe para ese idioma. */
  resolveEngine(language = this.language) {
    if (this.mode === 'piper') {
      if (this.piper.supported && (this.piperVoiceId || this.piper.hasVoiceForLanguage(language))) return 'piper';
      if (this.web.supported) return 'web';
      return 'web';
    }
    if (this.mode !== 'auto' && this.providers.has(this.mode)) return this.mode;
    if (this.web.hasVoiceForLanguage(language)) return 'web';
    if (this.piper.hasVoiceForLanguage(language)) return 'piper';
    return 'web';
  }

  willUsePiper(language = this.language) {
    return this.resolveEngine(language) === 'piper';
  }

  speak(text, options = {}) {
    const cleanText = normalizeSpeechText(text);
    if (!cleanText) return Promise.resolve(false);
    const language = options.language ?? this.language;
    const engine = this.resolveEngine(language);
    const provider = this.providers.get(engine);
    if (!provider) return Promise.reject(new Error(`Motor de voz no registrado: ${engine}`));
    const requestId = ++this.requestId;
    for (const [id, item] of this.providers) {
      if (id !== engine) item.cancel?.();
    }
    const voiceId = engine === 'piper'
      ? (this.piperVoiceId || this.piper.voiceForLanguage(language))
      : this.webVoiceURI;
    if (engine === 'piper' && !voiceId) {
      return Promise.reject(new Error('No hay voz Piper para este idioma'));
    }
    const effectiveVolume = options.volume == null ? this.volume : (() => {
      const number = Number(options.volume);
      return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : this.volume;
    })();
    const webOptions = {
      language,
      voiceId: this.webVoiceURI,
      onStatus: options.onStatus,
      onStart: options.onStart,
      onBoundary: options.onBoundary,
      volume: effectiveVolume,
    };
    const speakWithWeb = () => {
      if (requestId !== this.requestId) return Promise.resolve(false);
      let started = false;
      try {
        started = this.web.speak(cleanText, webOptions);
      } catch (error) {
        return Promise.reject(error);
      }
      if (!started) return Promise.resolve(false);
      const waiter = this.waitForSpeechEnd(120000);
      return waiter.promise.then((completed) => requestId === this.requestId && completed === true);
    };
    if (engine === 'web') return speakWithWeb();
    return Promise.resolve(provider.speak(cleanText, {
      language,
      voiceId,
      onStatus: options.onStatus,
      onProgress: options.onProgress,
      onStart: options.onStart,
      onBoundary: options.onBoundary,
      rate: options.rate,
      volume: effectiveVolume,
    })).then((ok) => (requestId === this.requestId ? ok : false)).catch((error) => {
      if (requestId !== this.requestId) return false;
      if (this.mode === 'auto' && this.web.supported) return speakWithWeb();
      throw error;
    });
  }

  /** Espera al evento real de fin de habla; Web Speech no devuelve promesa por sí solo. */
  waitForSpeechEnd(timeoutMs = 120000) {
    let done;
    const promise = new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.endWaiters.delete(done);
        resolve(false);
      }, timeoutMs);
      done = (completed = true) => {
        clearTimeout(timer);
        this.endWaiters.delete(done);
        resolve(completed !== false);
      };
      this.endWaiters.add(done);
    });
    return { promise, cancel: () => done(false) };
  }

  /** Devuelve el género aproximado de la voz activa para el avatar del tutor. */
  getAvatarProfile(language = this.language) {
    const engine = this.resolveEngine(language);
    if (engine === 'piper') {
      const configured = PIPER_VOICES.find((item) => item.id === this.piperVoiceId && item.lang === language);
      const voiceId = configured?.id || this.piper.voiceForLanguage(language);
      const voice = PIPER_VOICES.find((item) => item.id === voiceId);
      return { engine, voiceId, voiceName: voice?.id ?? '', gender: inferVoiceGender(voiceId) };
    }
    const voices = this.web.getVoices();
    const explicit = voices.find((voice) => voice.voiceURI === this.webVoiceURI);
    const voice = explicit && voiceMatchesLanguage(explicit, language) ? explicit : this.web.pickVoice(language);
    return { engine: 'web', voiceId: voice?.voiceURI ?? '', voiceName: voice?.name ?? '', gender: voice ? inferVoiceGender(voice.name) : 'neutral' };
  }

  preloadPiper(voiceId, options = {}) {
    return this.piper.preload(voiceId, options);
  }

  cancel() {
    this.requestId += 1;
    for (const provider of this.providers.values()) provider.cancel?.();
  }

  isSpeaking() {
    return this.web.isSpeaking();
  }
}

export function voiceMatchesLanguage(voice, language) {
  const wanted = String(language ?? '').toLowerCase();
  const lang = String(voice?.lang ?? '').toLowerCase();
  return Boolean(wanted) && (lang === wanted || lang.startsWith(`${wanted}-`));
}

function normalizeSpeechText(text) {
  let value = String(text ?? '');
  for (let pass = 0; pass < 5 && /\([^()]*\)/.test(value); pass += 1) {
    value = value.replace(/\([^()]*\)/g, ' ');
  }
  return value
    .replace(/\s+([.,;:!?…])/g, '$1')
    // Pausa breve solo si la última letra de la palabra coincide con la letra de la casilla:
    // «de e4» -> «de, e4» y «a a4» -> «a, a4», pero «a e4» se queda igual.
    .replace(/(\p{L})\s+([a-h][1-8])\b/giu, (match, before, square) => (
      before.toLocaleLowerCase() === square[0].toLocaleLowerCase() ? `${before}, ${square}` : match
    ))
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 900);
}

export { normalizeSpeechText };
