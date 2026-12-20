/**
 * @file src/core/positionSupport.js
 * @summary Valida si una FEN puede enviarse a Stockfish 19 sin provocar su cierre por posición no admitida.
 * @requires chess.js.
 * @usedBy boardEditorView, EngineClient, GameView, GameBookPanel y App.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';

const ISSUE_KEYS = {
  invalid: 'boardEditor.errorInvalid',
  'piece-limit': 'boardEditor.errorEngineBudget',
  budget: 'boardEditor.errorEngineBudget',
  pawns: 'boardEditor.errorEnginePawns',
  'king-capturable': 'boardEditor.errorEngineKing',
};

function findKing(chess, color) {
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell?.type === 'k' && cell.color === color) return cell.square;
    }
  }
  return null;
}

/**
 * Comprueba las restricciones de Stockfish 19: hasta 32 piezas, 8 peones por bando,
 * presupuesto de piezas promocionadas (cada pieza extra requiere un peón ausente) y
 * que el rey del bando que no mueve no pueda ser capturado.
 * @param {string} fen Posición en notación FEN.
 * @returns {''|'invalid'|'piece-limit'|'pawns'|'budget'|'king-capturable'} Código del problema o cadena vacía.
 */
export function enginePositionIssue(fen) {
  let chess;
  try {
    chess = new Chess();
    chess.load(String(fen ?? '').trim());
  } catch {
    return 'invalid';
  }
  const counts = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };
  let total = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell) continue;
      counts[cell.color][cell.type] += 1;
      total += 1;
    }
  }
  if (total > 32) return 'piece-limit';
  for (const color of ['w', 'b']) {
    const side = counts[color];
    if (side.p > 8) return 'pawns';
    const extra = Math.max(side.n - 2, 0)
      + Math.max(side.b - 2, 0)
      + Math.max(side.r - 2, 0)
      + Math.max(side.q - 1, 0);
    if (extra > 8 - side.p) return 'budget';
  }
  const sideToMove = chess.turn();
  const opponentColor = sideToMove === 'w' ? 'b' : 'w';
  const opponentKing = findKing(chess, opponentColor);
  if (opponentKing && chess.isAttacked(opponentKing, sideToMove)) return 'king-capturable';
  return '';
}

/** Indica si la posición puede analizarse o jugarse con Stockfish sin cierre del motor. */
export function isEngineCompatibleFen(fen) {
  return enginePositionIssue(fen) === '';
}

/** Devuelve la clave i18n que explica un código de `enginePositionIssue`. */
export function enginePositionErrorMessageKey(issue) {
  return ISSUE_KEYS[issue] || 'boardEditor.errorEngine';
}
