/**
 * @file src/ui/sounds.js
 * @summary Síntesis de efectos con Web Audio y control de sonido.
 * @requires AudioContext y gesto de usuario.
 * @usedBy App.playSound.
 * @see docs/REFERENCIA_CODIGO.md
 */

/**
 * Efectos de sonido sintetizados con Web Audio. Lo usa App.playSound; el contexto
 * se crea en el primer gesto del usuario para cumplir las políticas de autoplay.
 */
export class SoundPlayer {
  constructor() {
    this.enabled = true;
    this.volume = 1;
    this.context = null;
    this.master = null;
  }

  setEnabled(value) {
    this.enabled = Boolean(value);
  }

  setVolume(value) {
    const numeric = Number(value);
    this.volume = Number.isFinite(numeric) ? Math.min(1, Math.max(0, numeric)) : 1;
    if (this.master) this.master.gain.value = 0.45 * this.volume;
  }

  play(type) {
    if (!this.enabled) return;
    try {
      this.ensureContext();
      const ctx = this.context;
      if (ctx.state === 'suspended') ctx.resume();
      const now = ctx.currentTime;
      if (type === 'move') this.click(now, 190, 0.035, 0.05);
      else if (type === 'capture') {
        this.click(now, 140, 0.06, 0.08);
        this.noise(now, 0.07, 0.05);
      } else if (type === 'castle') {
        this.click(now, 170, 0.045, 0.055);
        this.click(now + 0.09, 210, 0.045, 0.045);
      } else if (type === 'check') {
        this.tone(now, 660, 0.09, 0.045, 'triangle');
        this.tone(now + 0.1, 880, 0.12, 0.04, 'triangle');
      } else if (type === 'promote') {
        [523, 659, 784].forEach((frequency, index) => {
          this.tone(now + index * 0.07, frequency, 0.16, 0.035, 'sine');
        });
      } else if (type === 'gameEnd') {
        [392, 494, 587].forEach((frequency, index) => {
          this.tone(now + index * 0.12, frequency, 0.5, 0.03, 'sine');
        });
      } else if (type === 'illegal') {
        this.tone(now, 120, 0.12, 0.03, 'sawtooth');
      } else if (type === 'start') {
        this.tone(now, 440, 0.12, 0.03, 'sine');
        this.tone(now + 0.1, 660, 0.18, 0.03, 'sine');
      } else if (type === 'streamExplosion') {
        this.noise(now, 0.28, 0.11);
        this.tone(now, 72, 0.32, 0.12, 'sawtooth');
        this.tone(now + 0.03, 145, 0.2, 0.055, 'triangle');
      } else if (type === 'streamSparkle') {
        [660, 880, 1100, 1320].forEach((frequency, index) => {
          this.tone(now + index * 0.055, frequency, 0.18, 0.03, 'sine');
        });
      } else if (type === 'streamZap') {
        this.tone(now, 1300, 0.06, 0.045, 'square');
        this.tone(now + 0.07, 240, 0.16, 0.05, 'sawtooth');
      } else if (type === 'streamChime') {
        this.tone(now, 523, 0.22, 0.035, 'sine');
        this.tone(now + 0.08, 784, 0.24, 0.03, 'sine');
      } else if (type === 'streamWhoosh') {
        this.noise(now, 0.3, 0.055);
      } else if (type === 'streamStamp') {
        this.tone(now, 120, 0.16, 0.09, 'triangle');
        this.click(now + 0.02, 180, 0.08, 0.04);
      }
    } catch {
    }
  }

  ensureContext() {
    if (this.context) return;
    const AudioContext = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContext) return;
    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.master.gain.value = 0.45 * this.volume;
    this.master.connect(this.context.destination);
  }

  tone(start, frequency, duration, volume, type = 'sine') {
    const ctx = this.context;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain).connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  click(start, frequency, duration, volume) {
    this.tone(start, frequency, duration, volume, 'triangle');
    this.tone(start, frequency * 2.4, duration * 0.4, volume * 0.25, 'sine');
  }

  noise(start, duration, volume) {
    const ctx = this.context;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    }
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    gain.gain.value = volume;
    source.buffer = buffer;
    source.connect(filter).connect(gain).connect(this.master);
    source.start(start);
  }
}
