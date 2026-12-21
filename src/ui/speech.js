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

  speak(text, options = {}) {
    if (!this.supported) return false;
    const clean = normalizeSpeechText(text);
    if (!clean) return false;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(clean);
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
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = options.rate ?? 0.98;
      utterance.pitch = 1;
      const webVolume = Number(options.volume ?? 1);
      utterance.volume = Number.isFinite(webVolume) ? Math.min(1, Math.max(0, webVolume)) : 1;
      utterance.onstart = () => {
        this.speaking = true;
        this.onStart?.();
        options.onStart?.();
      };
      utterance.onboundary = (event) => {
        if (event?.name && event.name !== 'word') return;
        options.onBoundary?.({
          charIndex: Number.isFinite(event?.charIndex) ? event.charIndex : 0,
          charLength: Number.isFinite(event?.charLength) ? event.charLength : 0,
          name: event?.name ?? 'word',
        });
      };
      utterance.onend = () => this.finishSpeaking();
      utterance.onerror = () => this.finishSpeaking();
      window.speechSynthesis.speak(utterance);
      this.lastError = null;
      options.onStatus?.({ engine: 'system', state: 'ready' });
      return true;
    } catch (error) {
      this.lastError = error;
      return false;
    }
  }

  pickVoice(language) {
    const voices = this.getVoices();
    const wanted = (language ?? '').toLowerCase();
    const candidates = voices.filter((voice) => voiceMatchesLanguage(voice, language));
    if (!candidates.length) return null;
    return candidates.find((voice) => voice.localService) ?? candidates[0];
  }

  finishSpeaking() {
    if (!this.speaking) return;
    this.speaking = false;
    this.onEnd?.();
  }

  cancel() {
    if (!this.supported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      this.lastError = new Error('speech-cancel-failed');
    }
    this.finishSpeaking();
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
    const start = () => this.onSpeakStart?.();
    const end = () => {
      this.onSpeakEnd?.();
      for (const waiter of [...this.endWaiters]) waiter();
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
    this.enabled = Boolean(value);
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
      const waiter = this.waitForSpeechEnd(120000);
      let started = false;
      try {
        started = this.web.speak(cleanText, webOptions);
      } catch (error) {
        waiter.cancel();
        return Promise.reject(error);
      }
      if (!started) {
        waiter.cancel();
        return Promise.resolve(false);
      }
      return waiter.promise.then(() => true);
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
    })).catch((error) => {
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
      done = () => {
        clearTimeout(timer);
        this.endWaiters.delete(done);
        resolve(true);
      };
      this.endWaiters.add(done);
    });
    return { promise, cancel: () => done() };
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
