/**
 * @file src/core/tutorSpeech.js
 * @summary Construye la narración conversacional del tutor: distingue jugador/respuesta, añade variedad y destaca situaciones.
 * @requires tutorSpeechPhrases, i18n (getLanguage, t, piece).
 * @usedBy GameView, OnlineView, CatalogView y LessonsView.
 */

import { getLanguage, piece, t } from './i18n/index.js';
import { TUTOR_SPEECH_PHRASES } from './tutorSpeechPhrases.js';
import { humanizeSentence, humanizeTutorText } from './tutorSpeechHumanize.js';
import { SPEECH_PROFILES } from './tutorSpeechProfiles.js';
import { getTimeControl } from './levels.js';

const lastPick = new Map();

function pick(lang, key, values) {
  if (!values?.length) return '';
  const id = `${lang}:${key}`;
  let index = Math.floor(Math.random() * values.length);
  if (values.length > 1 && index === lastPick.get(id)) index = (index + 1) % values.length;
  lastPick.set(id, index);
  return values[index];
}

function hasMoveFlag(flags, flag) {
  return Array.isArray(flags) ? flags.includes(flag) : String(flags ?? '').includes(flag);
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

const NON_BASE_ADVICE = /arriesgad|riesg|expuest|debilid|amenaz|sin defensa|risky|exposed|weakness|threat|lacks|faible|risqu|debole|minacc|слаб|риск|угроз|risc|slab|ahul|mehatx/i;
const ROBOTIC = /stockfish|motor|engine|moteur|motore|движок|двигател|ordenador|computadora|computer|machine|maschine|máquina|macchina|mașină|makina|primera línea|first line|première ligne|erste linie|prima linea|первая линия/i;

function cleanSpokenCoachText(text, { san, move, isPlayer = null, neutral = false } = {}) {
  if (!text) return '';
  const sentences = String(text).split(/(?<=[.!?…])\s+/);
  const cleanSan = String(san ?? '').replace(/[+#]/g, '');
  const target = moveTarget(san);
  const targetPattern = target ? new RegExp(`(^|[^a-zA-Z0-9])${target}([^a-zA-Z0-9]|$)`, 'i') : null;
  const sanPattern = cleanSan && /^[A-Z]/.test(cleanSan) ? new RegExp(`(^|[^a-zA-Z0-9])${cleanSan}([^a-zA-Z0-9]|$)`, 'i') : null;
  const castle = cleanSan.startsWith('O-O');
  const castleShort = t('coach.castleShort').toLowerCase();
  const castleLong = t('coach.castleLong').toLowerCase();
  let removedBase = false;
  return sentences
    .filter((sentence) => {
      if (ROBOTIC.test(sentence)) return false;
      const lower = sentence.trim().toLowerCase();
      const isBaseMove = !removedBase && !NON_BASE_ADVICE.test(sentence) && (
        targetPattern?.test(sentence)
        || sanPattern?.test(sentence)
        || (castle && (lower === castleShort || lower === castleLong))
      );
      if (isBaseMove) {
        removedBase = true;
        return false;
      }
      return true;
    })
    .map((sentence) => humanizeSentence(sentence.trim(), getLanguage(), { isPlayer, neutral }))
    .join(' ').replace(/\s+/g, ' ').trim();
}

function temptingAlternative({ beforeAnalysis, move, san, quality, commentaryLevel, lang, isPlayer = true, neutral = false }) {
  if (!beforeAnalysis?.lines?.length || commentaryLevel === 'normal') return '';
  if (!isPlayer && !neutral) return '';
  const normalize = (value) => String(value ?? '').replace(/[+#]$/, '');
  const played = normalize(san);
  const bestSan = beforeAnalysis.bestSan ?? beforeAnalysis.lines[0]?.pvSan?.[0];
  if (!bestSan || !played) return '';
  const moverColor = move?.color ?? (beforeAnalysis.turn === 'w' ? 'w' : 'b');
  const toMover = (scoreWhite) => (moverColor === 'w' ? 1 : -1) * (Number.isFinite(scoreWhite) ? scoreWhite : 0);
  const bestScore = toMover(beforeAnalysis.lines[0]?.scoreWhiteCp);
  const candidates = beforeAnalysis.lines
    .slice(1, 3)
    .filter((line) => line?.pvSan?.length >= 2 && normalize(line.pvSan[0]) !== played)
    .map((line) => ({ line, loss: bestScore - toMover(line.scoreWhiteCp) }))
    .filter((item) => item.loss > 45 && item.loss <= 650)
    .sort((a, b) => a.loss - b.loss);
  if (!candidates.length) return '';
  const choice = candidates[0];
  const phrases = TUTOR_SPEECH_PHRASES[lang] ?? TUTOR_SPEECH_PHRASES.en;
  const templates = phrases.tempting ?? TUTOR_SPEECH_PHRASES.en.tempting;
  const alt = spokenMoveName(choice.line.pvSan[0], lang);
  const reply = choice.line.pvSan.slice(1, 3).map((item) => spokenMoveName(item, lang)).join(', ');
  return pick(lang, 'tempting', templates).replace('{alt}', alt).replace('{reply}', reply);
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
  if (hasMoveFlag(move.flags, 'k') || hasMoveFlag(move.flags, 'q')) return t('coach.castleShort');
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
  beforeAnalysis = null,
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
  const spokenCoachText = cleanSpokenCoachText(coachText, { san, move, isPlayer, neutral });
  const tempting = temptingAlternative({ beforeAnalysis, move, san, quality, commentaryLevel, lang, isPlayer, neutral });
  const extended = commentaryLevel !== 'normal' ? pick(lang, 'extended', phrases.extended) : '';
  return [opener, ...extras, spokenCoachText, tempting, extended].filter(Boolean).join(' ');
}

/** Narra una jugada de estudio (Aprender): canta siempre la jugada y conserva íntegro el comentario. */
export function buildStudyMoveSpeech({ san, coachText = '' } = {}) {
  const commentary = humanizeTutorText(String(coachText ?? '').trim(), getLanguage());
  if (!san) return commentary;
  const movePhrase = spokenMoveName(san, getLanguage()).replace(/[.!?…]*$/, '.');
  return [movePhrase, commentary].filter(Boolean).join(' ');
}


/** Frase hablada que indica el ritmo de juego al iniciar una partida. */
export function buildTimeControlSpeech(timeControl = null) {
  if (!timeControl || timeControl.initial == null) return t('game.timeIntroNoLimit');
  const preset = getTimeControl(timeControl.id);
  const detail = t(preset.detailKey);
  return t('game.timeIntroTimed', { time: timeControl.label, detail });
}

/** Presentación inicial completa: tipo de partida, modalidad, color, rival/tipo, ritmo y narración. */
export function buildGameIntro({
  mode = 'engine',
  playerColor = 'w',
  tutorId = 'balanced',
  rivalId = 'standard',
  levelId = 'intermedio',
  timeControl = null,
  customStart = false,
  chess960 = false,
  commentaryLevel = 'normal',
} = {}) {
  const lang = getLanguage();
  const rivalKey = rivalId || 'standard';
  const rivalName = t(`rivals.${rivalKey}.name`);
  const rivalDescription = t(`rivals.${rivalKey}.description`);
  const tutorName = t(`tutors.${tutorId}.name`);
  const tutorDescription = SPEECH_PROFILES[lang]?.tutor?.[tutorId] ?? t(`tutors.${tutorId}.description`);
  const levelName = t(`level.${levelId}.name`);
  const levelDescription = SPEECH_PROFILES[lang]?.level?.[levelId] ?? t(`level.${levelId}.description`);
  const modeKey = mode === 'tutorial'
    ? 'game.introModeTutorial'
    : rivalKey !== 'standard'
      ? 'game.introModeRival'
      : 'game.introModeEngine';
  const tutorial = mode === 'tutorial';
  const gameKey = chess960
    ? (tutorial ? 'game.introGameChess960Together' : 'game.introGameChess960')
    : tutorial
      ? (customStart ? 'game.introGameCustomTogether' : 'game.introGameStandardTogether')
      : (customStart ? 'game.introGameCustom' : 'game.introGameStandard');
  const pieces = [
    t(gameKey),
    t('game.introSetup', {
      mode: t(modeKey),
      color: t(playerColor === 'b' ? 'game.introColorBlack' : 'game.introColorWhite'),
    }),
  ];
  if (chess960 && ['extended', 'threats'].includes(commentaryLevel)) {
    pieces.push(t('game.introChess960Extended'));
  }
  if (tutorial) {
    pieces.push(t('game.introTutorLead', { tutor: tutorName, tutorDescription }));
  }
  if (rivalKey !== 'standard') {
    pieces.push(t('game.introRivalHuman', { rival: rivalName, rivalDescription }));
  } else {
    pieces.push(t('game.introRivalStandard', { rival: rivalName, rivalDescription, level: levelName, levelDescription }));
  }
  if (timeControl) pieces.push(buildTimeControlSpeech(timeControl));
  pieces.push(t('game.introComments'));
  return pieces.filter(Boolean).join(' ');
}

/** Presentación hablada del ritmo, el rival y el tutor elegidos al iniciar una partida con tutor. */
export function buildRivalIntro({ tutorId = 'balanced', rivalId = 'standard', levelId = 'intermedio', timeControl = null }) {
  const timeSpeech = timeControl ? buildTimeControlSpeech(timeControl) : '';
  const rival = rivalId && rivalId !== 'standard' ? t(`rivals.${rivalId}.name`) : t('rivals.standard.name');
  const lang = getLanguage();
  const rivalDescription = t(`rivals.${rivalId || 'standard'}.description`);
  const tutor = t(`tutors.${tutorId}.name`);
  const tutorDescription = SPEECH_PROFILES[lang]?.tutor?.[tutorId] ?? t(`tutors.${tutorId}.description`);
  const intro = rivalId && rivalId !== 'standard'
    ? t('game.rivalIntroHuman', { tutor, tutorDescription, rival, rivalDescription })
    : t('game.rivalIntroStandard', {
      tutor, tutorDescription, rival, rivalDescription,
      level: t(`level.${levelId}.name`),
      levelDescription: SPEECH_PROFILES[lang]?.level?.[levelId] ?? t(`level.${levelId}.description`),
    });
  return [timeSpeech, intro].filter(Boolean).join(' ');
}


/** Comentario hablado al terminar la partida; felicita al jugador si gana y no se felicita a sí mismo. */
export function buildResultSpeech({ result, playerColor = null, neutral = false } = {}) {
  if (!result?.over) return '';
  const reasonKey = `reason.${result.reason ?? 'unknown'}`;
  const translated = t(reasonKey);
  const reason = translated === reasonKey ? t('reason.unknown') : translated;
  if (!result.winner) {
    return result.reason === 'stalemate'
      ? t('game.resultSpeechStalemate')
      : t('game.resultSpeechDraw', { reason });
  }
  if (neutral || playerColor == null) return t('game.resultSpeechNeutral', { reason });
  if (result.winner === playerColor) return t('game.resultSpeechWin', { reason });
  return t('game.resultSpeechLoss', { reason });
}
