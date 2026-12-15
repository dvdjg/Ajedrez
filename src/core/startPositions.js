/**
 * @file src/core/startPositions.js
 * @summary Biblioteca de posiciones iniciales preestablecidas y validación de FEN personalizados.
 * @requires chess.js.
 * @usedBy SettingsView, HomeView, Game y OnlineView.
 */

import { Chess } from '../../vendor/chessjs/chess.js';

export const START_POSITIONS = [
  { id: 'standard', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' },
  { id: 'ruy-lopez', fen: 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3' },
  { id: 'qgd', fen: 'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq - 0 3' },
  { id: 'kings-gambit', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4PP2/8/PPPP2PP/RNBQKBNR b KQkq - 0 2' },
  { id: 'italian', fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4' },
];

export function isValidStartFen(fen) {
  try {
    const chess = new Chess();
    chess.load(String(fen ?? '').trim());
    return chess.fen() !== null;
  } catch {
    return false;
  }
}

/** Devuelve la FEN activa del perfil o la estándar si no hay una válida. */
export function activeStartFen(settings) {
  const custom = String(settings?.customStartFen ?? '').trim();
  if (settings?.startPositionId === 'custom' && isValidStartFen(custom)) return custom;
  const preset = START_POSITIONS.find((item) => item.id === settings?.startPositionId);
  return preset?.fen ?? START_POSITIONS[0].fen;
}
