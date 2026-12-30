/**
 * @file src/core/hintExplanation.js
 * @summary Explica en lenguaje natural la pista de Stockfish con evaluación, MultiPV y táctica del tablero.
 * @requires chess.js, evaluación, aperturas, amenazas, clavadas, finales e i18n.
 * @usedBy GameView y pruebas de pista.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { piece, t } from './i18n/index.js';
import { PIECE_VALUES } from './util.js';
import { scoreForColor } from './quality.js';
import { legalAttackers, legalDefenders, moveThreatAnalysis, pinAnalysis } from './narrationCues.js';
import { detectPassedPawns } from './endgames.js';
import { isBookMove } from './openings.js';
import { spokenMoveName } from './tutorSpeech.js';

const CENTER_SQUARES = new Set(['d4', 'e4', 'd5', 'e5']);
const HINT_ALTERNATIVE_GAP_CP = 35;
const HINT_MAX_ALTERNATIVES = 2;

function moveFlags(move) {
  const flags = move?.flags;
  return Array.isArray(flags) ? flags.join('') : String(flags ?? '');
}

function hangingPieces(chess, color) {
  const enemy = color === 'w' ? 'b' : 'w';
  const result = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== color || cell.type === 'k' || cell.type === 'p') continue;
      const attackers = legalAttackers(chess, cell.square, enemy);
      if (!attackers.length) continue;
      const defenders = legalDefenders(chess, cell.square, color);
      const value = PIECE_VALUES[cell.type] ?? 0;
      const cheapestAttacker = Math.min(
        ...attackers.map((square) => PIECE_VALUES[chess.get(square)?.type] ?? 99),
      );
      if (!defenders.length || cheapestAttacker < value) {
        result.push({ square: cell.square, piece: cell.type });
      }
    }
  }
  return result.sort((a, b) => (PIECE_VALUES[b.piece] ?? 0) - (PIECE_VALUES[a.piece] ?? 0) || a.square.localeCompare(b.square));
}

function alternativeMove(fen, san) {
  try {
    const chess = new Chess(fen);
    const move = chess.move(san);
    if (!move) return null;
    return {
      from: move.from,
      to: move.to,
      ...(move.promotion ? { promotion: move.promotion } : {}),
    };
  } catch {
    return null;
  }
}

function isBookPosition(fen, san) {
  try {
    return isBookMove(fen, san);
  } catch {
    return false;
  }
}

function supportText({ mateForMover, moverCp, gapCp, directMate }) {
  if (Number.isFinite(mateForMover)) {
    if (mateForMover > 0) return directMate ? '' : t('game.hintSupportMate');
    return t('game.hintSupportMateAgainst');
  }
  let support;
  if (moverCp >= 150) support = t('game.hintSupportAdvantage');
  else if (moverCp >= 40) support = t('game.hintSupportSlight');
  else if (moverCp > -40) support = t('game.hintSupportEqual');
  else support = t('game.hintSupportDifficult');
  if (!Number.isFinite(gapCp) || gapCp <= 0) return support;
  if (gapCp >= 120) return `${support} ${t('game.hintGapLarge')}`;
  if (gapCp > HINT_ALTERNATIVE_GAP_CP) return `${support} ${t('game.hintGapClear')}`;
  return `${support} ${t('game.hintGapSmall')}`;
}

/**
 * Construye la explicación hablada de una pista a partir del análisis de Stockfish
 * (mejor jugada, MultiPV y evaluación) y de señales verificables del tablero.
 */
export function buildHintExplanation({ analysis, fen } = {}) {
  if (!analysis?.bestMove || !fen) return null;
  let chessBefore;
  let chessAfter;
  try {
    chessBefore = new Chess(fen);
    chessAfter = new Chess(fen);
  } catch {
    return null;
  }
  let move;
  try {
    move = chessAfter.move({
      from: analysis.bestMove.from,
      to: analysis.bestMove.to,
      promotion: analysis.bestMove.promotion,
    });
  } catch {
    move = null;
  }
  if (!move) return null;
  const san = analysis.bestSan ?? move.san;
  const color = move.color;
  const fenAfter = chessAfter.fen();
  const played = { ...move, san, before: fen, after: fenAfter };
  const flags = moveFlags(move);
  const enemy = color === 'w' ? 'b' : 'w';
  const lines = Array.isArray(analysis.lines) ? analysis.lines.filter(Boolean) : [];
  const top = lines[0] ?? analysis.top ?? null;
  const scoreWhite = Number.isFinite(top?.scoreWhiteCp) ? top.scoreWhiteCp : (analysis.scoreWhiteCp ?? 0);
  const moverCp = scoreForColor(scoreWhite, color);
  const mateForWhite = Number.isFinite(analysis.mateForWhite) ? analysis.mateForWhite : top?.mateForWhite;
  const mateForMover = Number.isFinite(mateForWhite) ? mateForWhite * (color === 'w' ? 1 : -1) : null;
  const second = lines.slice(1).find((line) => Number.isFinite(line?.scoreWhiteCp));
  const gapCp = second ? moverCp - scoreForColor(second.scoreWhiteCp, color) : null;
  const directMate = san.includes('#');
  const sign = color === 'w' ? 1 : -1;
  const alternatives = [];
  if (Number.isFinite(mateForMover) && mateForMover > 0) {
    for (const line of lines.slice(1)) {
      if (alternatives.length >= HINT_MAX_ALTERNATIVES) break;
      const altSan = line?.pvSan?.[0];
      const altMate = Number.isFinite(line?.mateForWhite) ? line.mateForWhite * sign : null;
      if (!altSan || altSan === san || !(altMate > 0)) continue;
      alternatives.push({ san: altSan, moveName: spokenMoveName(altSan), move: alternativeMove(fen, altSan), lossCp: 0, mateIn: altMate });
    }
  } else if (!Number.isFinite(mateForMover)) {
    for (const line of lines.slice(1)) {
      if (alternatives.length >= HINT_MAX_ALTERNATIVES) break;
      const altSan = line?.pvSan?.[0];
      if (!altSan || altSan === san || Number.isFinite(line?.mateForWhite)) continue;
      if (!Number.isFinite(line?.scoreWhiteCp)) continue;
      const lossCp = Math.max(0, moverCp - scoreForColor(line.scoreWhiteCp, color));
      if (lossCp <= HINT_ALTERNATIVE_GAP_CP) {
        alternatives.push({ san: altSan, moveName: spokenMoveName(altSan), move: alternativeMove(fen, altSan), lossCp });
      }
    }
  }

  const reasons = [];
  const addReason = (text) => {
    if (text && !reasons.includes(text)) reasons.push(text);
  };
  if (directMate) addReason(t('game.hintReasonMate'));
  else if (Number.isFinite(mateForMover) && mateForMover > 0) {
    addReason(t('game.hintReasonMateIn', { n: mateForMover }));
  }
  if (chessBefore.moves().length === 1) addReason(t('game.hintReasonOnlyMove'));

  if (move.captured) {
    const capturedName = piece(move.captured, 'nom');
    const attackers = legalAttackers(chessAfter, move.to, enemy);
    const taken = PIECE_VALUES[move.captured] ?? 0;
    const given = PIECE_VALUES[move.piece] ?? 0;
    if (!attackers.length) {
      addReason(t('game.hintReasonCaptureFree', { piece: capturedName, square: move.to }));
    } else if (taken > given) {
      addReason(t('game.hintReasonCaptureWinning', { piece: capturedName, square: move.to }));
    } else {
      addReason(t('game.hintReasonCapture', { piece: capturedName, square: move.to }));
    }
  }
  if (move.promotion) {
    addReason(t('game.hintReasonPromotion', { piece: piece(move.promotion, 'nom'), square: move.to }));
  }
  if (!directMate && san.includes('+')) addReason(t('game.hintReasonCheck'));

  const beforeHanging = hangingPieces(chessBefore, color);
  const afterHanging = new Set(hangingPieces(chessAfter, color).map((item) => item.square));
  const rescued = beforeHanging.find((item) => !afterHanging.has(item.square));
  if (rescued) {
    addReason(t('game.hintReasonResolvesThreat', {
      piece: piece(rescued.piece, 'nom'),
      square: rescued.square,
    }));
  }
  if (chessBefore.inCheck()) addReason(t('game.hintReasonEscapeCheck'));
  if (flags.includes('k') || flags.includes('q')) addReason(t('game.hintReasonCastle'));

  const threatAnalysis = moveThreatAnalysis({ move: played, fenBefore: fen, fenAfter });
  const threats = threatAnalysis.created.slice(0, 2);
  if (threats.length >= 2) {
    addReason(t('game.hintReasonDoubleThreat', {
      pieceA: piece(threats[0].piece, 'nom'),
      squareA: threats[0].square,
      pieceB: piece(threats[1].piece, 'nom'),
      squareB: threats[1].square,
    }));
  } else if (threats.length === 1) {
    addReason(t('game.hintReasonThreat', {
      piece: piece(threats[0].piece, 'nom'),
      square: threats[0].square,
    }));
  }
  const pin = pinAnalysis({ move: played, fenBefore: fen, fenAfter }).created[0];
  if (pin) {
    addReason(t(pin.type === 'absolute' ? 'game.hintReasonPinAbsolute' : 'game.hintReasonPinPartial', {
      piece: piece(pin.piece, 'nom'),
      square: pin.square,
    }));
  }

  if (move.piece === 'p' && detectPassedPawns(chessAfter)[color].includes(move.to)) {
    addReason(t('game.hintReasonPassedPawn', { square: move.to }));
  } else if (move.piece === 'p' && CENTER_SQUARES.has(move.to)) {
    addReason(t('game.hintReasonCenter'));
  } else if (['n', 'b'].includes(move.piece) && ['1', '8'].includes(move.from[1])) {
    addReason(t('game.hintReasonDevelop'));
  }
  if (!reasons.length && isBookPosition(fen, san)) addReason(t('game.hintReasonBook'));
  if (!reasons.length) {
    addReason(t(moverCp < -40 ? 'game.hintReasonBestDefense' : 'game.hintReasonStrategic'));
  }

  const support = supportText({ mateForMover, moverCp, gapCp, directMate });
  const alternativeText = alternatives.length
    ? t(alternatives.length === 1 ? 'game.hintAlternativeSingle' : 'game.hintAlternativeMultiple', {
        move: alternatives[0].moveName,
        moves: alternatives.map((item) => item.moveName).join(', '),
      })
    : '';
  const explanation = [...reasons.slice(0, 2), support, alternativeText].filter(Boolean).join(' ').trim();
  const moveName = spokenMoveName(san);
  const speech = t('game.hintSpeech', { move: moveName, explanation });
  return {
    san,
    moveName,
    reason: reasons.slice(0, 2).join(' '),
    support,
    alternatives,
    explanation,
    speech,
    moverCp,
    mateIn: mateForMover,
    gapCp,
  };
}
