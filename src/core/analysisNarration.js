/**
 * @file src/core/analysisNarration.js
 * @summary Narración pedagógica del análisis: jugadas clave, errores y amenazas con texto coherente.
 * @requires coach, tutorSpeech, narrationCues e i18n.
 * @usedBy AnalysisView y pruebas.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { describeMove, describeAlternativeLine } from './coach.js';
import { buildStudyMoveSpeech } from './tutorSpeech.js';
import { moveThreatAnalysis, pinAnalysis } from './narrationCues.js';
import { piece, t } from './i18n/index.js';

export const ANALYSIS_NARRATION_MODES = ['off', 'key', 'full'];
const KEY_QUALITIES = new Set(['brilliant', 'best', 'inaccuracy', 'mistake', 'blunder']);
const ERROR_QUALITIES = new Set(['inaccuracy', 'mistake', 'blunder']);

export function normalizeAnalysisNarrationMode(mode) {
  return ANALYSIS_NARRATION_MODES.includes(mode) ? mode : 'key';
}

/** En modo clave se comentan errores, imprecisiones, brillantes y mejores jugadas. */
export function shouldNarrateAnalysisMove(mode, quality) {
  if (mode === 'off') return false;
  if (mode === 'full') return true;
  return mode === 'key' && Boolean(quality && KEY_QUALITIES.has(quality.key));
}

function qualityIntro(quality) {
  if (!quality) return '';
  if (quality.key === 'inaccuracy') return t('analysis.narrInaccuracy');
  if (quality.key === 'mistake') return t('analysis.narrMistake');
  if (quality.key === 'blunder') return t('analysis.narrBlunder');
  if (quality.key === 'brilliant') return t('analysis.narrBrilliant');
  return '';
}

/**
 * Prepara la explicación y la locución de una jugada del análisis reutilizando
 * describeMove/buildStudyMoveSpeech. En modo completo incluye amenazas (también
 * descubiertos) y devuelve las casillas para marcarlas en el tablero.
 */
export function buildAnalysisNarration({
  move,
  ply,
  quality = null,
  beforeAnalysis = null,
  opening = null,
  previousOpening = null,
  transposition = null,
  tutorId = 'balanced',
  mode = 'key',
} = {}) {
  if (!move) return null;
  const full = mode === 'full';
  const described = describeMove({
    move,
    fenBefore: move.before,
    fenAfter: move.after,
    ply,
    quality,
    beforeAnalysis,
    opening,
    previousOpening,
    transposition,
    playerColor: null,
    tutorId,
    commentaryLevel: full ? 'threats' : 'normal',
    forceThreats: full,
    suppressOpeningThreats: true,
  });
  const intro = qualityIntro(quality);
  const pins = full
    ? pinAnalysis({ move, fenBefore: move.before, fenAfter: move.after })
    : { all: [], created: [], maintained: [] };
  const pinNotes = pins.created.slice(0, 2).map((pin) => t(
    pin.type === 'absolute' ? 'analysis.narrPinAbsolute' : 'analysis.narrPinPartial',
    { piece: piece(pin.piece, 'nom'), square: pin.square },
  )).join(' ');
  const coachText = [intro, described, pinNotes].filter(Boolean).join(' ').trim();
  if (!coachText) return null;
  const speech = buildStudyMoveSpeech({
    san: move.san,
    color: move.color ?? null,
    coachText,
  });
  const threatAnalysis = moveThreatAnalysis({
    move,
    fenBefore: move.before,
    fenAfter: move.after,
  });
  const threatSquares = full
    ? threatAnalysis.all.map((item) => item.square)
    : [];
  const alternative = ERROR_QUALITIES.has(quality?.key)
    ? describeAlternativeLine(beforeAnalysis, move.before, 5)
    : null;
  return {
    speech,
    coachText,
    threatSquares,
    threatAnalysis,
    pins,
    alternative,
  };
}
