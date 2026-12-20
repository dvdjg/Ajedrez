/**
 * @file src/core/startPositions.js
 * @summary Biblioteca de posiciones de apertura para configurar cada partida y validación de FEN.
 * @requires chess.js.
 * @usedBy boardEditorView, InlineBoardEditor, GameView, HomeView, OnlineView, AnalysisView y ExplorerView.
 */

import { Chess } from '../../vendor/chessjs/chess.js';

export const START_POSITIONS = [
  { id: 'standard', labelKey: 'startPositions.standard', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' },
  { id: 'ruy-lopez', labelKey: 'startPositions.ruyLopez', fen: 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3' },
  { id: 'qgd', labelKey: 'startPositions.qgd', fen: 'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq - 0 3' },
  { id: 'kings-gambit', labelKey: 'startPositions.kingsGambit', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4PP2/8/PPPP2PP/RNBQKBNR b KQkq - 0 2' },
  { id: 'italian', labelKey: 'startPositions.italian', fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4' },
];

export const STANDARD_START_FEN = START_POSITIONS[0].fen;

function positionKey(fen) {
  return String(fen ?? '').trim().split(/\s+/).slice(0, 4).join(' ');
}

export function isValidStartFen(fen) {
  try {
    const chess = new Chess();
    chess.load(String(fen ?? '').trim());
    return chess.fen() !== null;
  } catch {
    return false;
  }
}

/** Devuelve el preset de apertura cuya posición coincide con la FEN, o null si es personalizada. */
export function startPositionForFen(fen) {
  const key = positionKey(fen);
  return START_POSITIONS.find((item) => positionKey(item.fen) === key) ?? null;
}

