/**
 * @file src/core/quality.js
 * @summary Clasificación de jugadas por pérdida de evaluación, libro, forzadas y sacrificios.
 * @requires chess.js y evaluaciones del analista.
 * @usedBy GameView, AnalysisView, report.js y coach.js.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { isBookMove } from './openings.js';
import { legalAttackers } from './narrationCues.js';
import { PIECE_VALUES } from './util.js';
import { t } from './i18n/index.js';

export const QUALITY = {
  brilliant: { key: 'brilliant', symbol: '!!', tone: 'brilliant' },
  best: { key: 'best', symbol: '★', tone: 'best' },
  book: { key: 'book', symbol: 'B', tone: 'book' },
  good: { key: 'good', symbol: '✓', tone: 'good' },
  forced: { key: 'forced', symbol: '→', tone: 'forced' },
  inaccuracy: { key: 'inaccuracy', symbol: '?!', tone: 'inaccuracy' },
  mistake: { key: 'mistake', symbol: '?', tone: 'mistake' },
  blunder: { key: 'blunder', symbol: '??', tone: 'blunder' },
};

export function scoreForColor(scoreWhiteCp, color) {
  return (scoreWhiteCp ?? 0) * (color === 'w' ? 1 : -1);
}

/** Clasifica una jugada comparando evaluación antes/después y reglas de libro, forzada y sacrificio. */
export function classifyMove({ before, after, move, fenBefore, fenAfter }) {
  if (!before || !after || (before.depth ?? 0) < 9 || (after.depth ?? 0) < 9) return null;
  const color = move.color;
  const beforeForMover = scoreForColor(before.scoreWhiteCp, color);
  const afterForMover = scoreForColor(after.scoreWhiteCp, color);
  const cpLoss = Math.max(0, beforeForMover - afterForMover);
  const bestSan = before.bestSan;
  const isBest = Boolean(bestSan && move.san && normalizeSan(bestSan) === normalizeSan(move.san));
  const book = isBookMove(fenBefore, move.san);
  const forced = isOnlyMove(fenBefore);
  const base = { cpLoss, isBest, bestSan, book, forced, color, beforeForMover, afterForMover };

  if (forced) return { ...QUALITY.forced, ...base };
  if (book) return { ...QUALITY.book, ...base };
  if (isBrilliant({ move, fenAfter, beforeForMover, afterForMover, isBest })) {
    return { ...QUALITY.brilliant, ...base };
  }
  if (isBest && cpLoss <= 12) return { ...QUALITY.best, ...base };
  if (cpLoss <= 25) return { ...QUALITY.good, ...base };
  if (cpLoss <= 90) return { ...QUALITY.inaccuracy, ...base };
  if (cpLoss <= 210) return { ...QUALITY.mistake, ...base };
  return { ...QUALITY.blunder, ...base };
}

function normalizeSan(san) {
  return String(san).replace(/[+#]$/, '').replace(/[?!]+$/, '').trim();
}

function isOnlyMove(fen) {
  try {
    return new Chess(fen).moves().length === 1;
  } catch {
    return false;
  }
}

function isBrilliant({ move, fenAfter, beforeForMover, afterForMover, isBest }) {
  if (!isBest || beforeForMover < 40 || afterForMover < -40) return false;
  if (!move.captured) return false;
  const given = PIECE_VALUES[move.piece] ?? 0;
  const taken = PIECE_VALUES[move.captured] ?? 0;
  if (given <= taken) return false;
  try {
    const chess = new Chess(fenAfter);
    const attackers = legalAttackers(chess, move.to, move.color === 'w' ? 'b' : 'w');
    if (!attackers?.length) return false;
    return true;
  } catch {
    return false;
  }
}

export function qualityBadgeHtml(quality) {
  if (!quality) return '';
  const label = t(`quality.${quality.key}`);
  return `<span class="quality quality-${quality.key}" title="${label}" aria-label="${label}">${quality.symbol}</span>`;
}
