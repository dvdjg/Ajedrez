/**
 * @file src/core/tutorSpeechHumanize.js
 * @summary Descripciones habladas en primera persona y reescritura de frases impersonales del tutor.
 * @requires getLanguage.
 * @usedBy tutorSpeech.js.
 */

export const TUTOR_SPOKEN = {
  es: {
    balanced: 'Intentaré explicarte lo esencial de cada jugada con una mirada completa y sin sesgos.',
    tactical: 'Me fijaré sobre todo en jaques, capturas, amenazas y piezas sin defender, para que no se te escape nada táctico.',
    positional: 'Me interesa que veas el desarrollo, el centro, la estructura de peones y la seguridad del rey.',
    openings: 'Vamos a seguir la teoría: te explicaré los planes de apertura y te avisaré cuando salgamos del libro.',
    endgames: 'Nos centraremos en la técnica de finales, los peones pasados y la actividad del rey.',
  },
  en: {
    balanced: 'I will try to explain the essentials of each move with a complete, unbiased view.',
    tactical: 'I will focus on checks, captures, threats and undefended pieces so you do not miss anything tactical.',
    positional: 'I want you to see development, the centre, pawn structure and king safety.',
    openings: 'We will follow the theory: I will explain opening plans and warn you when we leave the book.',
    endgames: 'We will focus on endgame technique, passed pawns and king activity.',
  },
};

export const LEVEL_SPOKEN = {
  es: {
    aprendiz: 'Jugará de forma tranquila y cometerá errores naturales; es perfecto para que aprendas sin presión.',
    principiante: 'Empezará a castigar los errores evidentes, pero te dejará margen para experimentar.',
    aficionado: 'Calculará jugadas sencillas y defenderá con orden; es un rival cómodo para practicar.',
    intermedio: 'Encontrará tácticas de dos o tres jugadas y aprovechará los descuidos.',
    avanzado: 'Será sólido en táctica y estrategia; tendrás que jugar con precisión.',
    experto: 'Castigará casi cualquier imprecisión y calculará variantes profundas.',
    maestro: 'Jugará a alto nivel y se tomará su tiempo para pensar; es para jugadores con experiencia.',
    'gran-maestro': 'Mostrará toda la fuerza del motor; cada error se paga caro.',
  },
  en: {
    aprendiz: 'They will play calmly and make natural mistakes; perfect for learning without pressure.',
    principiante: 'They will start punishing obvious mistakes but leave room to experiment.',
    aficionado: 'They will calculate simple moves and defend in an orderly way; a comfortable practice opponent.',
    intermedio: 'They will find two- or three-move tactics and take advantage of slips.',
    avanzado: 'They will be solid in tactics and strategy; you will have to play precisely.',
    experto: 'They will punish almost any inaccuracy and calculate deep variations.',
    maestro: 'They will play at a high level and take their time to think; for experienced players.',
    'gran-maestro': 'They will show the full strength of the engine; every mistake is costly.',
  },
};

const REWRITES = {
  es: [
    [/^Sigue la teoría de esta apertura: (.+)\.$/, 'Vamos a seguir la teoría de esta línea: $1.'],
    [/^Dentro de la teoría: (.+), una línea con ideas claras\.$/, 'Estamos dentro de la teoría: $1, una línea con ideas claras.'],
    [/^Jugada de libro: (.+)\.$/, 'Esto es jugada de libro: $1.'],
    [/^Desarrolla (.+)\.$/, 'Esta jugada desarrolla $1.'],
    [/^Ocupa el centro con (.+)\.$/, 'Esta jugada ocupa el centro con $1.'],
    [/^Avanza el peón a (.+)\.$/, 'Esta jugada avanza el peón a $1.'],
    [/^Captura (.+)\.$/, 'Esta jugada captura $1.'],
    [/^Controla (.+)\.$/, 'Esta jugada controla $1.'],
    [/^Busca (.+)\.$/, 'Vamos a buscar $1.'],
    [/^Prioriza (.+)\.$/, 'Vamos a priorizar $1.'],
    [/^Revisa (.+)\.$/, 'Conviene revisar $1.'],
    [/^Completa (.+)\.$/, 'Vamos a completar $1.'],
    [/^Disputa (.+)\.$/, 'Vamos a disputar $1.'],
    [/^Considera (.+)\.$/, 'Te conviene considerar $1.'],
    [/^No se acepta el gambito: (.+)\.$/, 'El rival no acepta el gambito: $1.'],
    [/^Amenaza (.+)\.$/, 'Esta jugada amenaza $1.'],
    [/^Debilidad: (.+)\.$/, 'Veo una debilidad: $1.'],
    [/^Idea: (.+)\.$/, 'La idea es sencilla: $1.'],
  ],
  en: [
    [/^Follow the theory of this opening: (.+)\.$/, 'We will follow the theory of this line: $1.'],
    [/^Within theory: (.+), a line with clear ideas\.$/, 'We are within theory: $1, a line with clear ideas.'],
    [/^Book move: (.+)\.$/, 'This is a book move: $1.'],
    [/^Develop (.+)\.$/, 'This move develops $1.'],
    [/^Occupy the centre with (.+)\.$/, 'This move occupies the centre with $1.'],
    [/^Advance the pawn to (.+)\.$/, 'This move advances the pawn to $1.'],
    [/^Capture (.+)\.$/, 'This move captures $1.'],
    [/^Control (.+)\.$/, 'This move controls $1.'],
    [/^Look for (.+)\.$/, 'We will look for $1.'],
    [/^Prioritise (.+)\.$/, 'We will prioritise $1.'],
    [/^Review (.+)\.$/, 'We should review $1.'],
    [/^Complete (.+)\.$/, 'We will complete $1.'],
    [/^Contest (.+)\.$/, 'We will contest $1.'],
    [/^Consider (.+)\.$/, 'You should consider $1.'],
    [/^Idea: (.+)\.$/, 'The idea is simple: $1.'],
  ],
};

function listForOwner(list, lang, owner) {
  const text = String(list ?? '');
  if (owner === 'neutral') return text;
  if (lang === 'es') {
    const one = owner === 'tutor' ? 'tu' : 'su';
    const many = owner === 'tutor' ? 'tus' : 'sus';
    return text.replace(/\b(el|la)\b/gi, one).replace(/\b(los|las)\b/gi, many);
  }
  if (lang === 'en') {
    const possessive = owner === 'tutor' ? 'your' : 'their';
    return text.replace(/\bthe\b/gi, possessive);
  }
  return text;
}

function orientTutorSentence(sentence, lang, speaker = {}) {
  if (!speaker || speaker.isPlayer === undefined) return sentence;
  const neutral = Boolean(speaker.neutral);
  const isPlayer = Boolean(speaker.isPlayer);
  const owner = neutral ? 'neutral' : (isPlayer ? 'player' : 'tutor');
  let match;
  if (lang === 'es') {
    match = sentence.match(/^Esta jugada amenaza (.+)\.$/);
    if (!match) match = sentence.match(/^Amenaza (.+)\.$/);
    if (match) return `Esta jugada amenaza ${listForOwner(match[1], lang, owner)}.`;
    match = sentence.match(/^(?:Veo una debilidad|Debilidad): (.+)\.$/);
    if (match) {
      const possessive = owner === 'tutor' ? 'mi' : owner === 'player' ? 'tu' : null;
      let list = match[1];
      if (possessive) list = list.replace(/\b(el|la)\b/i, possessive).replace(/\b(los|las)\b/i, possessive === 'mi' ? 'mis' : 'tus');
      return `Debilidad: ${list}.`;
    }
    match = sentence.match(/^Es arriesgada: (.+?)( queda expuesta)\.$/);
    if (match) {
      const possessive = owner === 'tutor' ? 'mi' : owner === 'player' ? 'tu' : null;
      let list = match[1];
      if (possessive) list = list.replace(/\b(el|la)\b/i, possessive);
      return `Es arriesgada: ${list}${match[2]}.`;
    }
  }
  if (lang === 'en') {
    match = sentence.match(/^(?:It|This move|This) threatens (.+)\.$/);
    if (match) return `This move threatens ${listForOwner(match[1], lang, owner)}.`;
    match = sentence.match(/^Weakness: the (.+)\.$/);
    if (match) {
      const possessive = owner === 'tutor' ? 'my' : owner === 'player' ? 'your' : 'the';
      return `Weakness: ${possessive} ${match[1]}.`;
    }
    match = sentence.match(/^It is risky: the (.+?)( is left exposed)\.$/);
    if (match) {
      const possessive = owner === 'tutor' ? 'my' : owner === 'player' ? 'your' : 'the';
      return `It is risky: ${possessive} ${match[1]}${match[2]}.`;
    }
  }
  return sentence;
}

export function humanizeSentence(sentence, lang, speaker = null) {
  let result = sentence;
  const rules = REWRITES[lang];
  if (rules) {
    for (const [pattern, replacement] of rules) {
      if (pattern.test(result)) {
        result = result.replace(pattern, replacement);
        break;
      }
    }
  }
  return orientTutorSentence(result, lang, speaker);
}

/** Aplica las reescrituras humanas frase a frase a un texto ya localizado. */
export function humanizeTutorText(text, lang) {
  if (!text) return '';
  return String(text).split(/(?<=[.!?…])\s+/).map((sentence) => humanizeSentence(sentence.trim(), lang, null)).join(' ').replace(/\s+/g, ' ').trim();
}
