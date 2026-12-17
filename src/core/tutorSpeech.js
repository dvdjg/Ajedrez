/**
 * @file src/core/tutorSpeech.js
 * @summary Construye la narración conversacional del tutor: distingue jugador/respuesta, añade variedad y destaca situaciones.
 * @requires tutorSpeechPhrases, i18n (getLanguage, t, piece).
 * @usedBy GameView.
 */

import { getLanguage, piece, t } from './i18n/index.js';
import { TUTOR_SPEECH_PHRASES } from './tutorSpeechPhrases.js';

const lastPick = new Map();

function pick(lang, key, values) {
  if (!values?.length) return '';
  const id = `${lang}:${key}`;
  let index = Math.floor(Math.random() * values.length);
  if (values.length > 1 && index === lastPick.get(id)) index = (index + 1) % values.length;
  lastPick.set(id, index);
  return values[index];
}

function moveTarget(san) {
  const clean = String(san ?? '').replace(/[+#]/g, '');
  return clean.replace('x', '').match(/[a-h][1-8]/g)?.pop() ?? '';
}

function movePieceLetter(san) {
  const clean = String(san ?? '').replace(/[+#]/g, '');
  if (/^[NBRQK]/.test(clean)) return clean[0].toLowerCase();
  return 'p';
}

export function spokenMoveName(san, lang = getLanguage()) {
  const phrases = TUTOR_SPEECH_PHRASES[lang] ?? TUTOR_SPEECH_PHRASES.en;
  const clean = String(san ?? '').replace(/[+#]/g, '');
  if (clean.startsWith('O-O-O')) return phrases.castleLong;
  if (clean.startsWith('O-O')) return phrases.castleShort;
  const pieceLetter = movePieceLetter(san);
  const raw = piece(pieceLetter, 'nom');
  const stripped = String(raw).replace(/^(el|la|los|las|le|les|the|der|die|das|il|lo|o|a)\s+/i, '');
  const name = stripped.charAt(0).toUpperCase() + stripped.slice(1);
  const square = moveTarget(san);
  return clean.includes('x')
    ? phrases.moveCapture.replace('{piece}', name).replace('{square}', square)
    : phrases.moveTo.replace('{piece}', name).replace('{square}', square);
}

const ROBOTIC = /stockfish|motor|engine|moteur|motore|движок|двигател|ordenador|computadora|computer|machine|maschine|máquina|macchina|mașină|makina|primera línea|first line|première ligne|erste linie|prima linea|первая линия/i;

function cleanSpokenCoachText(text, { san, move } = {}) {
  if (!text) return '';
  const sentences = String(text).split(/(?<=[.!?…])\s+/);
  const cleanSan = String(san ?? '').replace(/[+#]/g, '');
  const target = moveTarget(san);
  const targetPattern = target ? new RegExp(`(^|[^a-zA-Z0-9])${target}([^a-zA-Z0-9]|$)`, 'i') : null;
  const sanPattern = cleanSan && /^[A-Z]/.test(cleanSan) ? new RegExp(`(^|[^a-zA-Z0-9])${cleanSan}([^a-zA-Z0-9]|$)`, 'i') : null;
  const castle = cleanSan.startsWith('O-O');
  const castleShort = t('coach.castleShort').toLowerCase();
  const castleLong = t('coach.castleLong').toLowerCase();
  return sentences
    .filter((sentence) => {
      if (ROBOTIC.test(sentence)) return false;
      if (targetPattern?.test(sentence)) return false;
      if (sanPattern?.test(sentence)) return false;
      const lower = sentence.trim().toLowerCase();
      if (castle && (lower === castleShort || lower === castleLong)) return false;
      return true;
    })
    .join(' ').replace(/\s+/g, ' ').trim();
}

function highlightFor({ move, quality, opening, previousOpening, lang, isPlayer, neutral }) {
  const phrases = TUTOR_SPEECH_PHRASES[lang] ?? TUTOR_SPEECH_PHRASES.en;
  const openName = `${opening?.name ?? ''} ${previousOpening?.name ?? ''}`;
  const isGambit = /gambit|gambito|celada|trap/i.test(openName);
  if (isGambit) return pick(lang, 'special', phrases.special);
  const tutorOwned = !isPlayer && !neutral;
  const badMove = quality?.key && ['inaccuracy', 'mistake', 'blunder'].includes(quality.key);
  if (badMove) {
    return tutorOwned
      ? pick(lang, 'ownMistake', phrases.ownMistake ?? phrases.mistake)
      : pick(lang, 'mistake', phrases.mistake);
  }
  if (tutorOwned) return '';
  if (quality?.key === 'brilliant') return pick(lang, 'great', phrases.great);
  if (quality?.key === 'book') return pick(lang, 'book', phrases.book);
  if (quality?.key && ['best', 'good'].includes(quality.key)) return pick(lang, 'great', phrases.great);
  if (move.flags?.some((flag) => flag === 'k' || flag === 'q')) return t('coach.castleShort');
  if (move.san?.includes('+')) return t('coach.check', { piece: piece(move.piece, 'nom'), pieceAcc: piece(move.piece, 'acc'), pieceDat: piece(move.piece, 'dat'), square: move.to });
  if (move.promotion) return pick(lang, 'special', phrases.special);
  if (move.captured) return pick(lang, 'special', phrases.special);
  return '';
}

/**
 * Construye la frase hablada. `coachText` es la explicación ya localizada y deduplicada;
 * aquí solo se envuelve con apertura conversacional, variedad y un toque ampliado.
 */
export function buildSpokenMove({
  san,
  previousSan = null,
  previousIsPlayer = false,
  isPlayer = true,
  quality = null,
  opening = null,
  previousOpening = null,
  commentaryLevel = 'normal',
  coachText = '',
  move = null,
  neutral = false,
}) {
  const lang = getLanguage();
  const phrases = TUTOR_SPEECH_PHRASES[lang] ?? TUTOR_SPEECH_PHRASES.en;
  const friendly = spokenMoveName(san, lang);
  let opener;
  if (neutral) {
    opener = pick(lang, 'neutral', phrases.neutral ?? phrases.tutor).replace('{move}', friendly);
  } else if (isPlayer) {
    opener = pick(lang, 'player', phrases.player).replace('{move}', friendly);
  } else if (previousSan && previousIsPlayer) {
    opener = pick(lang, 'reply', phrases.reply)
      .replace('{prev}', spokenMoveName(previousSan, lang))
      .replace('{move}', friendly);
  } else {
    opener = pick(lang, 'tutor', phrases.tutor).replace('{move}', friendly);
  }
  const highlight = highlightFor({
    move: move ?? { san, flags: [], piece: movePieceLetter(san) },
    quality,
    opening,
    previousOpening,
    lang,
    isPlayer: Boolean(isPlayer),
    neutral: Boolean(neutral),
  });
  const extras = [];
  if (highlight) extras.push(highlight);
  if (commentaryLevel !== 'normal') extras.push(pick(lang, 'extended', phrases.extended));
  const spokenCoachText = cleanSpokenCoachText(coachText, { san, move });
  return [opener, ...extras, spokenCoachText].filter(Boolean).join(' ');
}
