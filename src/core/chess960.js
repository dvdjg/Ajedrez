/**
 * @file src/core/chess960.js
 * @summary Utilidades de Chess960: generar posiciones iniciales válidas y analizar su FEN.
 * @requires chessops (vendor/chessops/chess960.js).
 * @usedBy boardEditorView, inlineBoardEditor, onlineView y pruebas.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess, makeFen, parseFen } from '../../vendor/chessops/chess960.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

/** Genera una de las 960 posiciones iniciales: alfiles en colores opuestos, rey entre torres. */
export function generate960Position(random = Math.random) {
  const squares = new Array(8).fill(null);
  const pick = (pool) => {
    const index = Math.floor(random() * pool.length);
    return pool.splice(index, 1)[0];
  };
  const light = [1, 3, 5, 7];
  const dark = [0, 2, 4, 6];
  squares[pick(light)] = 'b';
  squares[pick(dark)] = 'b';
  const empty = () => squares.map((value, index) => (value ? null : index)).filter((index) => index !== null);
  squares[pick(empty())] = 'q';
  squares[pick(empty())] = 'n';
  squares[pick(empty())] = 'n';
  const rest = empty();
  squares[rest[0]] = 'r';
  squares[rest[1]] = 'k';
  squares[rest[2]] = 'r';
  const white = squares.map((piece) => piece.toUpperCase()).join('');
  const black = squares.map((piece) => piece.toLowerCase()).join('');
  const whiteKing = squares.indexOf('k');
  const whiteRooks = squares.map((piece, index) => (piece === 'r' ? index : -1)).filter((index) => index >= 0);
  const blackKing = whiteKing;
  const blackRooks = whiteRooks;
  const rights = `${FILES[whiteRooks[0]].toUpperCase()}${FILES[whiteRooks[1]].toUpperCase()}${FILES[blackRooks[0]]}${FILES[blackRooks[1]]}`;
  const fen = `${black}/pppppppp/8/8/8/8/PPPPPPPP/${white} w ${rights} - 0 1`;
  const setup = parseFen(fen).unwrap();
  const position = Chess.fromSetup(setup).unwrap();
  return { fen: makeFen(setup), position, whiteKing, blackKing };
}

export { Chess, makeFen, parseFen };
