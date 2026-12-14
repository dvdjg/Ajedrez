/**
 * @file src/ui/tutorAvatar.js
 * @summary Avatar SVG del tutor con variantes de género y animación de boca.
 * @requires DOM y requestAnimationFrame.
 * @usedBy GameView, App y SpeechPlayer.
 * @see docs/REFERENCIA_CODIGO.md
 */

const HAIR = {
  male: '<path d="M35 51c0-19 10-30 25-30s25 11 25 30c-4-9-11-14-20-15-8 4-19 6-30 15z" fill="#3d3028"/><path d="M39 47c2-10 8-17 15-20-2 7-7 13-15 20z" fill="#5a4435" opacity=".55"/>',
  female: '<path d="M31 59c-2-24 11-40 29-40s31 16 29 40c-3 15-7 28-14 38H45c-7-10-11-23-14-38z" fill="#5a3527"/><path d="M37 46c4-16 14-24 23-24s19 8 23 24c-7-7-14-10-23-10s-16 3-23 10z" fill="#7a4a36"/><path d="M34 64c1 13 5 23 10 30M86 64c-1 13-5 23-10 30" stroke="#3f241b" stroke-width="3" stroke-linecap="round" fill="none" opacity=".55"/>',
  neutral: '<path d="M34 53c0-20 11-32 26-32s26 12 26 32c-5-10-12-16-21-17-8 3-19 6-31 17z" fill="#4b3a2e"/><path d="M39 47c4-11 11-18 21-20 10 2 17 9 21 20-8-7-14-10-21-10s-13 3-21 10z" fill="#6b5140" opacity=".55"/>',
};

const CLOTHES = {
  male: '<path d="M28 112c2-19 13-29 32-29s30 10 32 29z" fill="#2e5b40"/><path d="M52 86l8 10 8-10" fill="none" stroke="#e8dfce" stroke-width="3" stroke-linecap="round"/>',
  female: '<path d="M28 112c2-19 13-29 32-29s30 10 32 29z" fill="#8a5a3c"/><path d="M47 86c5 8 9 12 13 12s8-4 13-12" fill="none" stroke="#f0d9b5" stroke-width="3"/>',
  neutral: '<path d="M28 112c2-19 13-29 32-29s30 10 32 29z" fill="#4c6b78"/><path d="M43 92c10 6 24 6 34 0" fill="none" stroke="#dfe9ec" stroke-width="2.5" stroke-linecap="round"/>',
};

/** Devuelve la variante visual del avatar; los valores desconocidos usan la andrógina. */
export function normalizeAvatarGender(gender) {
  return gender === 'male' || gender === 'female' ? gender : 'neutral';
}

/** Deduce un género aproximado del nombre de una voz del sistema cuando es reconocible. */
export function inferVoiceGender(voiceName = '') {
  const name = String(voiceName).toLowerCase();
  if (!name) return 'neutral';
  const female = ['zira', 'hazel', 'aria', 'jenny', 'sonia', 'libby', 'natasha', 'clara', 'helena', 'katja', 'hedda', 'sabina', 'elsa', 'lucia', 'alice', 'federica', 'irina', 'svetlana', 'female', 'mujer', 'femme', 'weiblich', 'donna', 'monica', 'paulina', 'laura', 'carmen', 'elena', 'maria', 'marta', 'ines', 'ines', 'linda', 'susan', 'samantha', 'karen', 'moira', 'tessa', 'fiona', 'victoria', 'allison', 'ava', 'emma', 'olivia', 'sofia', 'milena', 'daria'];
  const male = ['david', 'mark', 'george', 'ryan', 'guy', 'pablo', 'jorge', 'diego', 'raul', 'stefan', 'yannick', 'male', 'hombre', 'homme', 'mann', 'dave', 'joe', 'james', 'daniel', 'alex', 'thomas', 'oliver', 'eric', 'roger', 'steffan', 'christoph', 'klaus', 'conrad', 'henri', 'paul', 'luca', 'matteo', 'marco', 'andrea', 'carlos', 'javier', 'alvaro', 'antonio', 'enrique', 'ignacio', 'mateo', 'ivan', 'maxim', 'dmitry', 'sergey', 'pavel'];
  if (female.some((item) => name.includes(item))) return 'female';
  if (male.some((item) => name.includes(item))) return 'male';
  return 'neutral';
}

/**
 * Avatar SVG animado. La boca sigue la amplitud recibida del audio (Piper) o una
 * oscilación suave mientras habla el sistema; es una aproximación de lip-sync,
 * no una sincronización fonema a fonema.
 */
export class TutorAvatar {
  constructor(container) {
    this.container = container;
    this.gender = 'neutral';
    this.speaking = false;
    this.amplitude = 0;
    this.open = 0;
    this.raf = null;
    this.lastTime = 0;
    this.render();
  }

  render() {
    if (!this.container) return;
    const gender = normalizeAvatarGender(this.gender);
    this.container.innerHTML = `<svg class="tutor-avatar-svg avatar-${gender}" viewBox="0 0 120 120" role="img" aria-label="Tutor"><circle cx="60" cy="60" r="58" class="avatar-bg"/><path d="M24 112c2-18 14-27 36-27s34 9 36 27z" class="avatar-cloak"/>${CLOTHES[gender]}<rect x="52" y="78" width="16" height="13" rx="7" fill="#d9a37f"/><ellipse cx="60" cy="58" rx="25" ry="29" fill="#edb894"/><ellipse cx="35" cy="64" rx="4" ry="6" fill="#e3a983"/><ellipse cx="85" cy="64" rx="4" ry="6" fill="#e3a983"/>${HAIR[gender]}<g class="avatar-eyes"><ellipse cx="50" cy="59" rx="2.8" ry="3.4" fill="#2a211b"/><ellipse cx="70" cy="59" rx="2.8" ry="3.4" fill="#2a211b"/><circle cx="51" cy="58" r="1" fill="#fff"/><circle cx="71" cy="58" r="1" fill="#fff"/></g><path d="M53 66c3 2 11 2 14 0" fill="none" stroke="#c78665" stroke-width="1.5" stroke-linecap="round"/><ellipse class="tutor-mouth" cx="60" cy="78" rx="7" ry="1.8" fill="#6e3f3c"/></svg>`;
    this.mouth = this.container.querySelector('.tutor-mouth');
    this.applyMouth();
  }

  setGender(gender) {
    const next = normalizeAvatarGender(gender);
    if (next === this.gender) return;
    this.gender = next;
    this.render();
  }

  setSpeaking(speaking) {
    this.speaking = Boolean(speaking);
    this.container?.classList.toggle('is-speaking', this.speaking);
    if (this.speaking) this.startLoop();
    else this.stopSoon();
  }

  setAmplitude(value) {
    this.amplitude = Math.max(0, Math.min(1, Number(value) || 0));
  }

  startLoop() {
    if (this.raf) return;
    this.lastTime = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - this.lastTime) / 1000 || 0.016);
      this.lastTime = now;
      let target;
      if (this.speaking) {
        if (this.amplitude > 0.005) {
          target = Math.min(1, this.amplitude * 2.4);
        } else {
          const t = now / 1000;
          target = 0.22 + Math.abs(Math.sin(t * 11.3) * 0.48 + Math.sin(t * 6.1) * 0.26) * 0.72;
        }
      } else {
        target = 0;
      }
      this.open += (target - this.open) * Math.min(1, dt * 18);
      if (!this.speaking && this.open < 0.02) {
        this.open = 0;
        this.applyMouth();
        this.raf = null;
        return;
      }
      this.applyMouth();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stopSoon() {
    if (!this.raf) this.startLoop();
  }

  applyMouth() {
    if (!this.mouth) return;
    const ry = 1.6 + this.open * 5.4;
    const rx = 7 - this.open * 1.8;
    this.mouth.setAttribute('ry', ry.toFixed(2));
    this.mouth.setAttribute('rx', rx.toFixed(2));
  }

  destroy() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    if (this.container) this.container.innerHTML = '';
  }
}
