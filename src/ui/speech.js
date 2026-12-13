export class SpeechPlayer {
  constructor() {
    this.supported = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
    this.language = 'es';
    this.enabled = false;
    this.voiceURI = '';
    this.voices = [];
    this.onVoicesChanged = null;
    this.lastError = null;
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

  setLanguage(language) {
    this.language = language;
  }

  setEnabled(value) {
    this.enabled = Boolean(value);
    if (!this.enabled) this.cancel();
  }

  setVoice(voiceURI) {
    this.voiceURI = voiceURI ?? '';
  }

  speak(text, options = {}) {
    if (!this.supported) return false;
    const clean = normalizeSpeechText(text);
    if (!clean) return false;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(clean);
      const voice = options.voiceURI
        ? this.voices.find((item) => item.voiceURI === options.voiceURI)
        : (this.voiceURI ? this.voices.find((item) => item.voiceURI === this.voiceURI) : null) ?? this.pickVoice(options.language ?? this.language);
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      } else {
        utterance.lang = languageTag(options.language ?? this.language);
      }
      utterance.rate = options.rate ?? 0.98;
      utterance.pitch = 1;
      utterance.volume = 1;
      window.speechSynthesis.speak(utterance);
      this.lastError = null;
      return true;
    } catch (error) {
      this.lastError = error;
      return false;
    }
  }

  pickVoice(language) {
    if (!this.voices.length) this.loadVoices();
    const wanted = (language ?? this.language).toLowerCase();
    const candidates = this.voices.filter((voice) => {
      const lang = (voice.lang ?? '').toLowerCase();
      return lang === wanted || lang.startsWith(`${wanted}-`);
    });
    if (!candidates.length) return null;
    return candidates.find((voice) => voice.localService) ?? candidates[0];
  }

  cancel() {
    if (!this.supported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      this.lastError = new Error('speech-cancel-failed');
    }
  }

  isSpeaking() {
    return this.supported ? window.speechSynthesis.speaking : false;
  }
}

function languageTag(language) {
  return { es: 'es-ES', en: 'en-US', fr: 'fr-FR', de: 'de-DE', it: 'it-IT' }[language] ?? language;
}

function normalizeSpeechText(text) {
  return String(text ?? '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 900);
}

export function voiceLabel(voice) {
  return `${voice.name} — ${voice.lang}`;
}
