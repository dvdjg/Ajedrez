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

export function legalDefenders(chess, square, ownerColor) {
  if (!chess || !square || !ownerColor) return [];
  const defenders = chess.attackers(square, ownerColor) ?? [];
  if (!defenders.length) return [];
  const enemyColor = ownerColor === 'w' ? 'b' : 'w';
  const absolutelyPinned = new Set(
    pinsForColor(chess, enemyColor)
      .filter((pin) => pin.type === 'absolute')
      .map((pin) => pin.square),
  );
  return defenders.filter((from) => !absolutelyPinned.has(from));
}

export function legalAttackers(chess, square, attackerColor) {
  if (!chess || !square || !attackerColor) return [];
  const attackers = chess.attackers(square, attackerColor) ?? [];
  if (!attackers.length) return [];
  const parts = chess.fen().split(' ');
  parts[1] = attackerColor;
  parts[3] = '-';
  let probe;
  try {
    probe = new Chess(parts.join(' '));
  } catch {
    return attackers;
  }
  const legal = probe.moves({ verbose: true });
  return attackers.filter((from) => legal.some((move) => move.from === from && move.to === square));
}

function isHangingPiece(chess, square, ownerColor, attackerColor) {
  const cell = chess.get(square);
  if (!cell) return false;
  const attackers = legalAttackers(chess, square, attackerColor);
  if (!attackers.length) return false;
  const defenders = legalDefenders(chess, square, ownerColor);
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
      const attackers = legalAttackers(chess, cell.square, attackerColor);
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

const FILES = 'abcdefgh';
const PIN_AXES = [[1, 0], [0, 1], [1, 1], [1, -1]];

function pieceOnRay(chess, square, df, dr) {
  let file = FILES.indexOf(square[0]);
  let rank = Number(square[1]);
  for (let step = 1; step < 8; step += 1) {
    file += df;
    rank += dr;
    if (file < 0 || file > 7 || rank < 1 || rank > 8) return null;
    const name = `${FILES[file]}${rank}`;
    const cell = chess.get(name);
    if (cell) return { ...cell, square: name };
  }
  return null;
}

function isPinSlider(type, df, dr) {
  const diagonal = df !== 0 && dr !== 0;
  return diagonal ? (type === 'q' || type === 'b') : (type === 'q' || type === 'r');
}

function pinsForColor(chess, attackerColor) {
  const defenderColor = attackerColor === 'w' ? 'b' : 'w';
  const pins = new Map();
  for (let file = 0; file < 8; file += 1) {
    for (let rank = 1; rank <= 8; rank += 1) {
      const square = `${FILES[file]}${rank}`;
      const cell = chess.get(square);
      if (!cell || cell.color !== defenderColor || cell.type === 'k') continue;
      for (const [df, dr] of PIN_AXES) {
        const forward = pieceOnRay(chess, square, df, dr);
        const backward = pieceOnRay(chess, square, -df, -dr);
        if (!forward || !backward) continue;
        const forwardAttacker = forward.color === attackerColor && isPinSlider(forward.type, df, dr);
        const backwardAttacker = backward.color === attackerColor && isPinSlider(backward.type, df, dr);
        let attacker = null;
        let target = null;
        if (forwardAttacker && backward.color === defenderColor && ['k', 'q'].includes(backward.type)) {
          attacker = forward;
          target = backward;
        } else if (backwardAttacker && forward.color === defenderColor && ['k', 'q'].includes(forward.type)) {
          attacker = backward;
          target = forward;
        }
        if (!attacker || !target) continue;
        const type = target.type === 'k' ? 'absolute' : 'partial';
        const existing = pins.get(square);
        if (existing && (existing.type === 'absolute' || type === 'partial')) continue;
        pins.set(square, {
          piece: cell.type,
          square,
          attacker: attacker.type,
          attackerSquare: attacker.square,
          target: target.type,
          type,
          color: attackerColor,
        });
      }
    }
  }
  return [...pins.values()];
}

function pinKey(pin) {
  return `${pin.square}|${pin.attackerSquare}|${pin.target}|${pin.type}`;
}

/**
 * Detecta clavadas absolutas (pieza interpuesta con el rey detrás) y parciales
 * (pieza interpuesta con la dama detrás) creadas por la jugada. La información
 * sale del tablero y las reglas de chess.js; no depende de Stockfish.
 */
export function pinAnalysis({ move = null, fenBefore = null, fenAfter = null } = {}) {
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
  const all = pinsForColor(after, color);
  const beforeKeys = new Set(pinsForColor(before, color).map(pinKey));
  return {
    all,
    created: all.filter((pin) => !beforeKeys.has(pinKey(pin))),
    maintained: all.filter((pin) => beforeKeys.has(pinKey(pin))),
  };
}

export function narrationCuesForMove({ move = null, fenAfter = null, text = '', threatSquares = null } = {}) {
  return {
    threatSquares: threatSquares ?? threatSquaresFromText(text),
    majorSacrifice: detectMajorSacrifice(move, fenAfter || move?.after),
    pins: pinAnalysis({ move, fenAfter: fenAfter || move?.after }),
  };
}
