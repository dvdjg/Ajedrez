/**
 * @file src/ui/narrationMarks.js
 * @summary Aplica en el tablero los cues visuales de la narración (alternativas, amenazas y bombazo).
 * @requires narrationCues y ChessBoard.
 * @usedBy LessonsView, CatalogView, GameView, OnlineView y AnalysisView.
 */

import { narrationCuesForMove } from '../core/narrationCues.js';

export function showBoardNarrationCues(board, { text = '', move = null, fenAfter = null, alternatives = [] } = {}) {
  if (!board) return;
  const arrows = (alternatives ?? [])
    .map((entry) => (entry?.move?.from && entry?.move?.to ? { from: entry.move.from, to: entry.move.to } : null))
    .filter(Boolean);
  board.setNarrationArrows?.(arrows);
  const cues = narrationCuesForMove({ move, fenAfter, text });
  board.setThreatSquares?.(cues.threatSquares);
  if (cues.majorSacrifice?.square) board.playBombazo?.(cues.majorSacrifice.square);
}

export function clearBoardNarrationCues(board) {
  board?.clearNarrationMarks?.();
}
