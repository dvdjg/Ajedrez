/**
 * @file src/ui/narrationMarks.js
 * @summary Aplica en el tablero los cues visuales de la narración (alternativas, amenazas y bombazo).
 * @requires narrationCues y ChessBoard.
 * @usedBy LessonsView, CatalogView, GameView, OnlineView y AnalysisView.
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { narrationCuesForMove } from '../core/narrationCues.js';

function findKingSquare(chess, color) {
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell?.type === 'k' && cell.color === color) return cell.square;
    }
  }
  return null;
}

function checkSquareFor(chess) {
  return chess.inCheck() ? findKingSquare(chess, chess.turn()) : null;
}

export function showBoardNarrationCues(board, { text = '', move = null, fenAfter = null, alternatives = [], threatSquares = null } = {}) {
  if (!board) return;
  const arrows = (alternatives ?? [])
    .map((entry) => (entry?.move?.from && entry?.move?.to ? { from: entry.move.from, to: entry.move.to } : null))
    .filter(Boolean);
  board.setNarrationArrows?.(arrows);
  const cues = narrationCuesForMove({ move, fenAfter, text, threatSquares });
  board.setThreatSquares?.(cues.threatSquares);
  if (cues.majorSacrifice?.square) board.playBombazo?.(cues.majorSacrifice.square);
}

export function clearBoardNarrationCues(board) {
  board?.clearNarrationMarks?.();
}


/** Anima una jugada desde la posición anterior hasta la posterior mientras el narrador la menciona. */
export async function animateBoardStep(board, {
  beforeFen,
  afterFen,
  move,
  wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms)),
  isActive = () => true,
  delay = 160,
  beforeMove = null,
} = {}) {
  if (!board || !beforeFen || !afterFen || !move) return false;
  let before;
  try {
    before = new Chess(beforeFen);
  } catch {
    return false;
  }
  board.setPosition(beforeFen, {
    animate: false,
    lastMove: null,
    check: checkSquareFor(before),
  });
  if (move.from && move.to) board.setNarrationArrows?.([{ from: move.from, to: move.to }]);
  if (beforeMove) await beforeMove();
  else await wait(delay);
  if (!isActive()) return false;
  let after;
  try {
    after = new Chess(afterFen);
  } catch {
    return false;
  }
  board.setPosition(afterFen, {
    move,
    lastMove: { from: move.from, to: move.to },
    check: checkSquareFor(after),
    animate: true,
  });
  if (move.from && move.to) board.setNarrationArrows?.([{ from: move.from, to: move.to }]);
  return true;
}

/** Muestra temporalmente una rama (jugada inicial y continuación) moviendo las piezas paso a paso. */
export async function previewBoardLine(board, {
  startFen,
  sans = [],
  initialMove = null,
  wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms)),
  isActive = () => true,
  firstDelay = 160,
  stepDelay = 520,
  beforeMove = null,
} = {}) {
  if (!board || !startFen || !sans.length) return null;
  let chess;
  try {
    chess = new Chess(startFen);
  } catch {
    return null;
  }
  board.setPosition(startFen, {
    animate: false,
    lastMove: null,
    check: checkSquareFor(chess),
  });
  if (initialMove?.from && initialMove?.to) {
    board.setNarrationArrows?.([{ from: initialMove.from, to: initialMove.to }]);
  }
  if (beforeMove) await beforeMove(0);
  else await wait(firstDelay);
  if (!isActive()) return null;
  for (let index = 0; index < sans.length; index += 1) {
    if (index > 0) {
      if (beforeMove) await beforeMove(index);
      else await wait(stepDelay);
      if (!isActive()) return null;
    }
    let move;
    try {
      move = chess.move(sans[index]);
    } catch {
      break;
    }
    if (!move) break;
    board.setPosition(chess.fen(), {
      move,
      lastMove: { from: move.from, to: move.to },
      check: checkSquareFor(chess),
      animate: true,
    });
    board.setNarrationArrows?.([{ from: move.from, to: move.to }]);
  }
  return chess;
}
