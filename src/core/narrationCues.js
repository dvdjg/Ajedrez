/**
 * @file src/core/narrationCues.js
 * @summary Cues visuales de la narración: casillas amenazadas mencionadas y sacrificios de pieza mayor sin compensación inmediata.
 * @requires chess.js y util.
 * @usedBy narrationMarks, GameView, OnlineView, AnalysisView y pruebas.
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { PIECE_VALUES } from './util.js';

const THREAT_TEXT = /amenaz|amea[cç]|menac|droh|threat|minacc|amenin|угрож|угроз|tehdit|απειλ|zagroż|mehatx|威胁|脅威/i;
const WEAKNESS_TEXT = /debilid|weakness|faibl|schw|debolezz|slab|слабост|слаб|debilitat|ahul|fraquez|zayıf|αδυν|weakpoint/i;
const MAJOR_PIECES = new Set(['q', 'r']);

/** Devuelve las casillas mencionadas en frases de amenaza o debilidad del texto narrado. */
export function threatSquaresFromText(text = '') {
  const squares = [];
  const seen = new Set();
  const sentences = String(text ?? '').split(/(?<=[.!?…])\s+|\n+/);
  for (const sentence of sentences) {
    if (!THREAT_TEXT.test(sentence) && !WEAKNESS_TEXT.test(sentence)) continue;
    const matches = sentence.match(/\b[a-h][1-8]\b/gi) ?? [];
    for (const match of matches) {
      const square = match.toLowerCase();
      if (!seen.has(square)) {
        seen.add(square);
        squares.push(square);
      }
    }
  }
  return squares;
}

/**
 * Detecta si la jugada acaba de sacrificar una pieza mayor (dama o torre) sin
 * compensación material inmediata ni mate inmediato tras la captura rival.
 */
export function detectMajorSacrifice(move, fenAfter) {
  if (!move || !fenAfter || !MAJOR_PIECES.has(move.piece) || String(move.san ?? '').includes('#')) return null;
  let chessAfter;
  try {
    chessAfter = new Chess(fenAfter);
  } catch {
    return null;
  }
  const pieceOnTarget = chessAfter.get(move.to);
  if (!pieceOnTarget || pieceOnTarget.type !== move.piece || pieceOnTarget.color !== move.color) return null;
  const captures = chessAfter.moves({ verbose: true }).filter((item) => item.to === move.to && item.captured === move.piece);
  if (!captures.length) return null;

  const movedValue = PIECE_VALUES[move.piece] ?? 0;
  const capturedByMove = move.captured ? (PIECE_VALUES[move.captured] ?? 0) : 0;
  for (const capture of captures) {
    const afterCapture = new Chess(fenAfter);
    let played;
    try {
      played = afterCapture.move(capture.san);
    } catch {
      played = null;
    }
    if (!played) continue;
    const replies = afterCapture.moves({ verbose: true });
    if (replies.some((reply) => String(reply.san ?? '').includes('#'))) continue;
    let bestImmediateGain = 0;
    for (const reply of replies) {
      if (!reply.captured) continue;
      bestImmediateGain = Math.max(bestImmediateGain, PIECE_VALUES[reply.captured] ?? 0);
    }
    const netForMover = capturedByMove + bestImmediateGain - movedValue;
    if (netForMover < 0) return { square: move.to, piece: move.piece, loss: Math.abs(netForMover) };
  }
  return null;
}

function isHangingPiece(chess, square, ownerColor, attackerColor) {
  const cell = chess.get(square);
  if (!cell) return false;
  const attackers = chess.attackers(square, attackerColor) ?? [];
  if (!attackers.length) return false;
  const defenders = chess.attackers(square, ownerColor) ?? [];
  const value = PIECE_VALUES[cell.type] ?? 0;
  const cheapestAttacker = Math.min(
    ...attackers.map((attackerSquare) => PIECE_VALUES[chess.get(attackerSquare)?.type] ?? 99),
  );
  return defenders.length === 0 || cheapestAttacker < value;
}

function threatenedPieces(chess, attackerColor) {
  const enemyColor = attackerColor === 'w' ? 'b' : 'w';
  const pieces = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== enemyColor || cell.type === 'k') continue;
      const attackers = chess.attackers(cell.square, attackerColor) ?? [];
      if (!attackers.length) continue;
      const value = PIECE_VALUES[cell.type] ?? 0;
      if (value >= 3 || isHangingPiece(chess, cell.square, enemyColor, attackerColor)) {
        pieces.push({ square: cell.square, piece: cell.type, value });
      }
    }
  }
  return pieces.sort((a, b) => b.value - a.value || a.square.localeCompare(b.square));
}

/**
 * Analiza las amenazas de una jugada comparando la posición anterior y la posterior:
 * `all` son las piezas amenazadas tras la jugada (incluidas las que ya lo estaban),
 * `created` las amenazadas nuevas (incluidos descubiertos) y `maintained` las que
 * ya venían amenazadas de antes.
 */
export function moveThreatAnalysis({ move = null, fenBefore = null, fenAfter = null } = {}) {
  const beforeFen = fenBefore ?? move?.before;
  const afterFen = fenAfter ?? move?.after;
  const color = move?.color;
  if (!color || !beforeFen || !afterFen) return { all: [], created: [], maintained: [] };
  let before;
  let after;
  try {
    before = new Chess(beforeFen);
    after = new Chess(afterFen);
  } catch {
    return { all: [], created: [], maintained: [] };
  }
  const all = threatenedPieces(after, color);
  const beforeSquares = new Set(threatenedPieces(before, color).map((item) => item.square));
  return {
    all,
    created: all.filter((item) => !beforeSquares.has(item.square)),
    maintained: all.filter((item) => beforeSquares.has(item.square)),
  };
}

export function narrationCuesForMove({ move = null, fenAfter = null, text = '', threatSquares = null } = {}) {
  return {
    threatSquares: threatSquares ?? threatSquaresFromText(text),
    majorSacrifice: detectMajorSacrifice(move, fenAfter || move?.after),
  };
}
