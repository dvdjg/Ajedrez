/**
 * @file src/core/variantChess.js
 * @summary Adaptador de reglas Chess960 con API compatible con las partes de chess.js que usa el online.
 * @requires vendor/chessops/chess960.js.
 * @usedBy server/lobbyHub.js y src/ui/onlineView.js.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess, makeFen, makeSanAndPlay, parseFen, parseSan } from '../../vendor/chessops/chess960.js';

const FILES = 'abcdefgh';
const ROLE_TO_TYPE = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PROMO_ROLE = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' };
const PROMO_LETTER = { queen: 'q', rook: 'r', bishop: 'b', knight: 'n' };

function indexOf(square) {
  return FILES.indexOf(square[0]) + (Number(square[1]) - 1) * 8;
}

function nameOf(index) {
  return FILES[index % 8] + String(Math.floor(index / 8) + 1);
}

function castlingKingSquare(color, kingside) {
  return color === 'white' ? (kingside ? 6 : 2) : (kingside ? 62 : 58);
}

/** Envoltorio de chessops para salas Chess960 con el subconjunto de API usado por el online. */
export class VariantChess {
  constructor(fen = START_FEN) {
    this.load(fen);
  }

  load(fen) {
    const setup = parseFen(String(fen || START_FEN));
    if (setup.isErr) throw new Error('FEN Chess960 inválida');
    const position = Chess.fromSetup(setup.value);
    if (position.isErr) throw new Error('Posición Chess960 inválida');
    this.position = position.value;
    this.startFen = makeFen(this.position.toSetup());
    this.historyVerbose = [];
    return this;
  }

  replay(sans = [], startFen = this.startFen) {
    this.load(startFen);
    for (const san of sans) {
      const move = parseSan(this.position, san);
      if (!move) break;
      this.#apply(move, nameOf(move.from), nameOf(move.to));
    }
    return this;
  }

  fen() {
    return makeFen(this.position.toSetup());
  }

  turn() {
    return this.position.turn === 'white' ? 'w' : 'b';
  }

  moveNumber() {
    return this.position.fullmoves;
  }

  board() {
    const rows = [];
    for (let row = 0; row < 8; row += 1) {
      const cells = [];
      for (let file = 0; file < 8; file += 1) {
        const index = (7 - row) * 8 + file;
        const piece = this.position.board.get(index);
        cells.push(piece ? {
          square: nameOf(index),
          type: ROLE_TO_TYPE[piece.role],
          color: piece.color === 'white' ? 'w' : 'b',
        } : null);
      }
      rows.push(cells);
    }
    return rows;
  }

  moves({ square, verbose = false } = {}) {
    const list = [];
    const sources = square ? [indexOf(square)] : [];
    if (!square) {
      for (let index = 0; index < 64; index += 1) {
        const piece = this.position.board.get(index);
        if (piece && piece.color === this.position.turn) sources.push(index);
      }
    }
    for (const from of sources) {
      for (const to of this.position.dests(from)) {
        if (this.#isPromotion(from, to)) {
          for (const letter of ['q', 'r', 'b', 'n']) list.push({ from, to, promotion: PROMO_ROLE[letter] });
        } else {
          list.push({ from, to });
        }
        const piece = this.position.board.get(from);
        const targetPiece = this.position.board.get(to);
        if (piece?.role === 'king' && targetPiece?.role === 'rook' && targetPiece.color === piece.color && Math.floor(to / 8) === Math.floor(from / 8) && to % 8 !== from % 8) {
          const final = castlingKingSquare(piece.color, to % 8 > from % 8);
          list.push({ from, to: final });
        }
      }
    }
    const seen = new Set();
    const result = [];
    for (const move of list) {
      const key = `${move.from}:${move.to}:${move.promotion ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const obj = {
        from: nameOf(move.from),
        to: nameOf(move.to),
        promotion: move.promotion ? PROMO_LETTER[move.promotion] : undefined,
        san: makeSanAndPlay(this.position.clone(), { from: move.from, to: move.to, promotion: move.promotion }),
        color: this.turn(),
        flags: this.#flags(move),
        piece: ROLE_TO_TYPE[this.position.board.get(move.from)?.role] ?? 'p',
      };
      result.push(verbose ? obj : obj.san);
    }
    return result;
  }

  move({ from, to, promotion }) {
    const move = this.#resolveMove(from, to, promotion);
    if (!move) return null;
    return this.#apply(move, from, to);
  }

  history({ verbose = false } = {}) {
    return verbose ? this.historyVerbose.map((item) => ({ ...item })) : this.historyVerbose.map((item) => item.san);
  }

  pgn() {
    let text = '';
    this.historyVerbose.forEach((item, index) => {
      if (item.color === 'w') text += `${Math.floor(index / 2) + 1}. `;
      text += `${item.san} `;
    });
    return `${text.trim()} *`;
  }

  inCheck() {
    return this.position.isCheck();
  }

  isCheckmate() {
    return this.position.isCheckmate();
  }

  isStalemate() {
    return this.position.isStalemate();
  }

  isInsufficientMaterial() {
    return this.position.isInsufficientMaterial();
  }

  isThreefoldRepetition() {
    return false;
  }

  isDrawByFiftyMoves() {
    return this.position.halfmoves >= 100;
  }

  isDraw() {
    return this.isStalemate() || this.isInsufficientMaterial() || this.isDrawByFiftyMoves();
  }

  #resolveMove(from, to, promotion) {
    if (!from || !to) return null;
    const fromIndex = indexOf(from);
    const toIndex = indexOf(to);
    const piece = this.position.board.get(fromIndex);
    if (!piece || piece.color !== this.position.turn) return null;
    for (const target of this.position.dests(fromIndex)) {
      if (target === toIndex) {
        return { from: fromIndex, to: target, promotion: this.#isPromotion(fromIndex, target) ? (PROMO_ROLE[promotion] || 'queen') : undefined };
      }
      const targetPiece = this.position.board.get(target);
      if (piece.role === 'king' && targetPiece?.role === 'rook' && targetPiece.color === piece.color && Math.floor(target / 8) === Math.floor(fromIndex / 8) && target % 8 !== fromIndex % 8) {
        const final = castlingKingSquare(piece.color, target % 8 > fromIndex % 8);
        if (final === toIndex) return { from: fromIndex, to: target };
      }
    }
    return null;
  }

  #isPromotion(from, to) {
    const piece = this.position.board.get(from);
    return piece?.role === 'pawn' && (to < 8 || to >= 56);
  }

  #flags(move) {
    const piece = this.position.board.get(move.from);
    const flags = [];
    const targetPiece = this.position.board.get(move.to);
    if (piece?.role === 'king' && targetPiece?.role === 'rook' && targetPiece.color === piece.color && Math.floor(move.to / 8) === Math.floor(move.from / 8) && move.to % 8 !== move.from % 8) {
      flags.push(move.to % 8 > move.from % 8 ? 'k' : 'q');
    }
    if (targetPiece && !(piece?.role === 'king' && targetPiece.role === 'rook' && targetPiece.color === piece.color)) flags.push('c');
    if (move.promotion) flags.push('p');
    return flags;
  }

  #apply(move, fromInput, toInput) {
    const piece = this.position.board.get(move.from);
    const targetPiece = this.position.board.get(move.to);
    const castling = piece?.role === 'king' && targetPiece?.role === 'rook' && targetPiece.color === piece.color && Math.floor(move.to / 8) === Math.floor(move.from / 8) && move.to % 8 !== move.from % 8;
    const to = castling ? nameOf(castlingKingSquare(piece.color, move.to % 8 > move.from % 8)) : nameOf(move.to);
    const ownTarget = Boolean(targetPiece && piece && targetPiece.color === piece.color);
    const captured = castling || ownTarget ? undefined : targetPiece ? ROLE_TO_TYPE[targetPiece.role] : (piece?.role === 'pawn' && (move.from % 8 !== move.to % 8) ? 'p' : undefined);
    const flags = this.#flags(move);
    const san = makeSanAndPlay(this.position, move);
    const verbose = {
      from: nameOf(move.from),
      to,
      promotion: move.promotion ? PROMO_LETTER[move.promotion] : undefined,
      san,
      color: piece?.color === 'white' ? 'w' : 'b',
      piece: ROLE_TO_TYPE[piece?.role] ?? 'p',
      captured,
      flags,
    };
    this.historyVerbose.push(verbose);
    return verbose;
  }
}
