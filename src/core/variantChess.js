/**
 * @file src/core/variantChess.js
 * @summary Adaptador de reglas Chess960 con API compatible con chess.js para partidas locales y online.
 * @requires vendor/chessops/chess960.js.
 * @usedBy Game, server/lobbyHub.js, src/ui/onlineView.js y pruebas.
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

function roleType(role) {
  return ROLE_TO_TYPE[role] ?? 'p';
}

function isCastlingMove(piece, target, from, to) {
  return piece?.role === 'king' && target?.role === 'rook' && target.color === piece.color
    && Math.floor(to / 8) === Math.floor(from / 8) && to % 8 !== from % 8;
}

function escapeTag(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function repetitionKey(fen) {
  return String(fen ?? '').split(' ').slice(0, 4).join(' ');
}

/** Envoltorio de chessops compatible con la API de chess.js que usa Game y el online. */
export class VariantChess {
  constructor(fen = START_FEN) {
    this.headers = new Map();
    this.comments = [];
    this.load(fen);
  }

  #setPosition(fen) {
    const setup = parseFen(String(fen || START_FEN));
    if (setup.isErr) throw new Error('FEN Chess960 inválida');
    const position = Chess.fromSetup(setup.value);
    if (position.isErr) throw new Error('Posición Chess960 inválida');
    this.position = position.value;
    this.startFen = makeFen(this.position.toSetup());
  }

  load(fen) {
    this.#setPosition(fen);
    this.historyVerbose = [];
    this.positionKeys = [repetitionKey(this.fen())];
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

  /** Carga un PGN con etiquetas y jugadas SAN; admite FEN inicial Chess960. */
  loadPgn(pgn) {
    const text = String(pgn ?? '');
    const tagRegex = /^\s*\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm;
    const headers = new Map();
    let match;
    while ((match = tagRegex.exec(text))) {
      headers.set(match[1], match[2].replace(/\\(["\\])/g, '$1'));
    }
    let movetext = text.replace(tagRegex, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n\r]*/g, ' ');
    let previous;
    do {
      previous = movetext;
      movetext = movetext.replace(/\([^()]*\)/g, ' ');
    } while (movetext !== previous);
    const startFen = headers.get('FEN') || START_FEN;
    this.headers = headers;
    this.load(startFen);
    const tokens = movetext.split(/\s+/).filter(Boolean);
    for (const raw of tokens) {
      if (/^\d+\.(\.\.\.)?$/.test(raw) || raw === '...' || /^\$\d+$/.test(raw) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(raw)) continue;
      const san = raw.replace(/[!?]+$/, '');
      if (!san) continue;
      const move = parseSan(this.position, san);
      if (!move) throw new Error(`Jugada PGN no válida: ${raw}`);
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
          type: roleType(piece.role),
          color: piece.color === 'white' ? 'w' : 'b',
        } : null);
      }
      rows.push(cells);
    }
    return rows;
  }

  get(square) {
    const index = indexOf(String(square));
    const piece = this.position.board.get(index);
    if (!piece) return undefined;
    return { square, type: roleType(piece.role), color: piece.color === 'white' ? 'w' : 'b' };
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
    const seen = new Set();
    const addMove = (internalMove, displayTo, promotionRole) => {
      const key = `${internalMove.from}:${displayTo}:${promotionRole ?? ''}`;
      if (seen.has(key)) return;
      seen.add(key);
      const piece = this.position.board.get(internalMove.from);
      const target = this.position.board.get(internalMove.to);
      const castling = isCastlingMove(piece, target, internalMove.from, internalMove.to);
      const captured = castling
        ? undefined
        : target
          ? roleType(target.role)
          : (piece?.role === 'pawn' && internalMove.from % 8 !== internalMove.to % 8 ? 'p' : undefined);
      const san = makeSanAndPlay(this.position.clone(), internalMove);
      const obj = {
        from: nameOf(internalMove.from),
        to: displayTo,
        promotion: promotionRole ? PROMO_LETTER[promotionRole] : undefined,
        san,
        color: this.turn(),
        flags: this.#flags(internalMove),
        piece: roleType(piece?.role),
        captured,
      };
      list.push(verbose ? obj : obj.san);
    };

    for (const from of sources) {
      const piece = this.position.board.get(from);
      const dests = [...this.position.dests(from)];
      for (const to of dests) {
        const target = this.position.board.get(to);
        if (isCastlingMove(piece, target, from, to)) {
          const final = castlingKingSquare(piece.color, to % 8 > from % 8);
          const ambiguous = final === from || dests.includes(final);
          const displayTo = nameOf(ambiguous ? to : final);
          addMove({ from, to }, displayTo);
          continue;
        }
        if (piece?.role === 'pawn' && (to < 8 || to >= 56)) {
          for (const letter of ['q', 'r', 'b', 'n']) {
            addMove({ from, to, promotion: PROMO_ROLE[letter] }, nameOf(to), PROMO_ROLE[letter]);
          }
        } else {
          addMove({ from, to }, nameOf(to));
        }
      }
    }
    return list;
  }

  move({ from, to, promotion }) {
    const move = this.#resolveMove(from, to, promotion);
    if (!move) return null;
    return this.#apply(move, from, to);
  }

  undo() {
    const undone = this.historyVerbose.pop();
    if (!undone) return null;
    const sans = this.historyVerbose.map((item) => item.san);
    this.load(this.startFen);
    for (const san of sans) {
      const move = parseSan(this.position, san);
      if (!move) break;
      this.#apply(move, nameOf(move.from), nameOf(move.to));
    }
    return { ...undone };
  }

  history({ verbose = false } = {}) {
    return verbose ? this.historyVerbose.map((item) => ({ ...item })) : this.historyVerbose.map((item) => item.san);
  }

  pgn(options = {}) {
    const newline = options.newline ?? '\n';
    const tags = [...this.headers.entries()]
      .map(([key, value]) => `[${key} "${escapeTag(value)}"]`)
      .join(newline);
    let body = '';
    this.historyVerbose.forEach((item, index) => {
      if (item.color === 'w') body += `${Math.floor(index / 2) + 1}. `;
      body += `${item.san} `;
    });
    const result = this.headers.get('Result') ?? '*';
    body = `${body}${result}`.trim();
    return tags ? `${tags}${newline}${newline}${body}` : body;
  }

  setHeader(key, value) {
    this.headers.set(String(key), String(value));
  }

  getHeaders() {
    return Object.fromEntries(this.headers.entries());
  }

  setComment(comment) {
    const fen = this.fen();
    const text = String(comment ?? '');
    const existing = this.comments.find((item) => item.fen === fen);
    if (existing) existing.comment = text;
    else this.comments.push({ fen, comment: text });
  }

  getComments() {
    return this.comments.map((item) => ({ ...item }));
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
    const key = repetitionKey(this.fen());
    return this.positionKeys.filter((item) => item === key).length >= 3;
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
    const dests = [...this.position.dests(fromIndex)];
    if (dests.includes(toIndex)) {
      const promotionRole = piece.role === 'pawn' && (toIndex < 8 || toIndex >= 56) ? (PROMO_ROLE[promotion] || 'queen') : undefined;
      return { from: fromIndex, to: toIndex, promotion: promotionRole };
    }
    for (const target of dests) {
      const targetPiece = this.position.board.get(target);
      if (isCastlingMove(piece, targetPiece, fromIndex, target)) {
        const final = castlingKingSquare(piece.color, target % 8 > fromIndex % 8);
        if (final === toIndex) return { from: fromIndex, to: target };
      }
    }
    return null;
  }

  #flags(move) {
    const piece = this.position.board.get(move.from);
    const targetPiece = this.position.board.get(move.to);
    const flags = [];
    if (isCastlingMove(piece, targetPiece, move.from, move.to)) {
      flags.push(move.to % 8 > move.from % 8 ? 'k' : 'q');
    } else if (targetPiece) {
      flags.push('c');
    }
    if (move.promotion) flags.push('p');
    return flags;
  }

  #apply(move, fromInput, toInput) {
    const before = this.fen();
    const piece = this.position.board.get(move.from);
    const targetPiece = this.position.board.get(move.to);
    const castling = isCastlingMove(piece, targetPiece, move.from, move.to);
    const toIndex = castling ? castlingKingSquare(piece.color, move.to % 8 > move.from % 8) : move.to;
    const to = nameOf(toIndex);
    const captured = castling || (targetPiece && piece && targetPiece.color === piece.color)
      ? undefined
      : targetPiece
        ? roleType(targetPiece.role)
        : (piece?.role === 'pawn' && move.from % 8 !== move.to % 8 ? 'p' : undefined);
    const flags = this.#flags(move);
    const internal = { from: move.from, to: move.to };
    if (move.promotion) internal.promotion = typeof move.promotion === 'string' ? PROMO_ROLE[move.promotion] || 'queen' : move.promotion;
    const san = makeSanAndPlay(this.position, internal);
    const after = this.fen();
    const verbose = {
      from: nameOf(move.from),
      to,
      promotion: internal.promotion ? PROMO_LETTER[internal.promotion] : undefined,
      san,
      color: piece?.color === 'white' ? 'w' : 'b',
      piece: roleType(piece?.role),
      captured,
      flags,
      before,
      after,
    };
    this.historyVerbose.push(verbose);
    this.positionKeys.push(repetitionKey(after));
    return { ...verbose };
  }
}
