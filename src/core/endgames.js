/**
 * @file src/core/endgames.js
 * @summary Detección de finales, peones pasados y consejos por tipo de material.
 * @requires chess.js e i18n.
 * @usedBy GameView, AnalysisView y coach.js.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { FILES, PIECE_VALUES } from './util.js';

function collect(chess) {
  const pieces = { w: {}, b: {} };
  const pawns = { w: [], b: [] };
  let total = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell) continue;
      total += 1;
      pieces[cell.color][cell.type] = (pieces[cell.color][cell.type] ?? 0) + 1;
      if (cell.type === 'p') pawns[cell.color].push(cell.square);
    }
  }
  return { pieces, pawns, total };
}

function count(pieces, color, type) {
  return pieces[color][type] ?? 0;
}

function materialWithoutKings(pieces) {
  let w = 0;
  let b = 0;
  for (const type of ['q', 'r', 'b', 'n', 'p']) {
    w += count(pieces, 'w', type) * PIECE_VALUES[type];
    b += count(pieces, 'b', type) * PIECE_VALUES[type];
  }
  return { w, b };
}

function isPassedPawn(color, square, enemyPawns) {
  const fileIndex = FILES.indexOf(square[0]);
  const rank = Number(square[1]);
  for (const pawnSquare of enemyPawns) {
    const pawnFile = FILES.indexOf(pawnSquare[0]);
    const pawnRank = Number(pawnSquare[1]);
    if (Math.abs(pawnFile - fileIndex) > 1) continue;
    if (color === 'w' && pawnRank > rank) return false;
    if (color === 'b' && pawnRank < rank) return false;
  }
  return true;
}

export function detectPassedPawns(chess) {
  const { pawns } = collect(chess);
  return {
    w: pawns.w.filter((square) => isPassedPawn('w', square, pawns.b)),
    b: pawns.b.filter((square) => isPassedPawn('b', square, pawns.w)),
  };
}

export function gamePhase(chess) {
  const { pieces, total } = collect(chess);
  const queens = count(pieces, 'w', 'q') + count(pieces, 'b', 'q');
  const heavy = count(pieces, 'w', 'r') + count(pieces, 'b', 'r');
  if (queens === 0 && total <= 12) return 'endgame';
  if (heavy <= 2 && total <= 10) return 'endgame';
  if (chess.history().length <= 12) return 'opening';
  return 'middlegame';
}

function tip(key, params = {}) {
  return { key, params };
}

export function analyzeEndgame(chess) {
  const { pieces, total } = collect(chess);
  const phase = gamePhase(chess);
  const passed = detectPassedPawns(chess);
  const material = materialWithoutKings(pieces);
  const wPieces = pieces.w;
  const bPieces = pieces.b;
  const wOnlyKing = Object.keys(wPieces).every((type) => type === 'k');
  const bOnlyKing = Object.keys(bPieces).every((type) => type === 'k');
  const wQueen = count(pieces, 'w', 'q');
  const bQueen = count(pieces, 'b', 'q');
  const wRook = count(pieces, 'w', 'r');
  const bRook = count(pieces, 'b', 'r');
  const wBishop = count(pieces, 'w', 'b');
  const bBishop = count(pieces, 'b', 'b');
  const wKnight = count(pieces, 'w', 'n');
  const bKnight = count(pieces, 'b', 'n');
  const wPawns = count(pieces, 'w', 'p');
  const bPawns = count(pieces, 'b', 'p');
  const onlyKings = wOnlyKing && bOnlyKing;

  if (onlyKings) {
    return {
      kind: 'draw',
      titleKey: 'endgame.drawTitle',
      subtitleKey: 'endgame.drawSubtitle',
      tips: [tip('endgame.drawTip1'), tip('endgame.drawTip2')],
    };
  }

  if (wQueen === 1 && onlyKingAnd(wPieces, 'q') && bOnlyKing) return queenMate();
  if (bQueen === 1 && onlyKingAnd(bPieces, 'q') && wOnlyKing) return queenMate();
  if (wRook === 1 && onlyKingAnd(wPieces, 'r') && bOnlyKing) return rookMate();
  if (bRook === 1 && onlyKingAnd(bPieces, 'r') && wOnlyKing) return rookMate();

  if (wBishop === 2 && onlyKingAnd(wPieces, 'b') && bOnlyKing) {
    return {
      kind: 'two-bishops',
      titleKey: 'endgame.twoBishopsTitle',
      subtitleKey: 'endgame.twoBishopsSubtitle',
      tips: [tip('endgame.twoBishopsTip1'), tip('endgame.twoBishopsTip2')],
    };
  }

  if (wKnight === 1 && wBishop === 1 && onlyKingAnd(wPieces, 'n') && onlyKingAnd(wPieces, 'b') && bOnlyKing) {
    return {
      kind: 'bishop-knight',
      titleKey: 'endgame.bishopKnightTitle',
      subtitleKey: 'endgame.bishopKnightSubtitle',
      tips: [tip('endgame.bishopKnightTip1'), tip('endgame.bishopKnightTip2')],
    };
  }

  if (wPawns === 1 && bPawns === 0 && !wQueen && !wRook && !wBishop && !wKnight && bOnlyKing) return pawnEndgame();
  if (bPawns === 1 && wPawns === 0 && !bQueen && !bRook && !bBishop && !bKnight && wOnlyKing) return pawnEndgame();

  if (wQueen && bRook && total <= 7) {
    return {
      kind: 'queen-vs-rook',
      titleKey: 'endgame.queenVsRookTitle',
      subtitleKey: 'endgame.queenVsRookSubtitle',
      tips: [tip('endgame.queenVsRookTip1'), tip('endgame.queenVsRookTip2')],
    };
  }

  if (wRook && bRook && total <= 8) {
    return {
      kind: 'rook-endgame',
      titleKey: 'endgame.rookEndgameTitle',
      subtitleKey: 'endgame.rookEndgameSubtitle',
      tips: [tip('endgame.rookEndgameTip1'), tip('endgame.rookEndgameTip2'), tip('endgame.rookEndgameTip3')],
    };
  }

  if (wBishop && bBishop && !wQueen && !bQueen && !wRook && !bRook && total <= 8) {
    const opposite = bishopsOppositeColors(chess);
    return {
      kind: opposite ? 'opposite-bishops' : 'same-bishops',
      titleKey: opposite ? 'endgame.oppositeBishopsTitle' : 'endgame.sameBishopsTitle',
      subtitleKey: opposite ? 'endgame.oppositeBishopsSubtitle' : 'endgame.sameBishopsSubtitle',
      tips: opposite
        ? [tip('endgame.oppositeBishopsTip1'), tip('endgame.oppositeBishopsTip2')]
        : [tip('endgame.sameBishopsTip1'), tip('endgame.sameBishopsTip2')],
    };
  }

  if (wQueen && bQueen && total <= 8) {
    return {
      kind: 'queen-endgame',
      titleKey: 'endgame.queenEndgameTitle',
      subtitleKey: 'endgame.queenEndgameSubtitle',
      tips: [tip('endgame.queenEndgameTip1'), tip('endgame.queenEndgameTip2')],
    };
  }

  if (phase === 'endgame') {
    const tips = [];
    if (passed.w.length) tips.push(tip('endgame.generalPassedYou', { squares: passed.w.join(', ') }));
    if (passed.b.length) tips.push(tip('endgame.generalPassedThem', { squares: passed.b.join(', ') }));
    tips.push(tip('endgame.generalKing'));
    if (material.w - material.b >= 2) tips.push(tip('endgame.generalAhead'));
    if (material.b - material.w >= 2) tips.push(tip('endgame.generalBehind'));
    return {
      kind: 'general-endgame',
      titleKey: 'endgame.generalTitle',
      subtitleKey: 'endgame.generalSubtitle',
      tips: tips.slice(0, 3),
    };
  }

  return null;
}

function onlyKingAnd(pieces, type) {
  return Object.keys(pieces).every((key) => key === 'k' || key === type);
}

function queenMate() {
  return {
    kind: 'queen-mate',
    titleKey: 'endgame.queenTitle',
    subtitleKey: 'endgame.queenSubtitle',
    tips: [tip('endgame.queenTip1'), tip('endgame.queenTip2'), tip('endgame.queenTip3')],
  };
}

function rookMate() {
  return {
    kind: 'rook-mate',
    titleKey: 'endgame.rookTitle',
    subtitleKey: 'endgame.rookSubtitle',
    tips: [tip('endgame.rookTip1'), tip('endgame.rookTip2'), tip('endgame.rookTip3')],
  };
}

function pawnEndgame() {
  return {
    kind: 'pawn-endgame',
    titleKey: 'endgame.pawnTitle',
    subtitleKey: 'endgame.pawnSubtitle',
    tips: [tip('endgame.pawnTip1'), tip('endgame.pawnTip2'), tip('endgame.pawnTip3')],
  };
}

function bishopsOppositeColors(chess) {
  const bishops = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell?.type === 'b') {
        const file = FILES.indexOf(cell.square[0]);
        const rank = Number(cell.square[1]);
        bishops.push((file + rank) % 2);
      }
    }
  }
  return bishops.length === 2 && bishops[0] !== bishops[1];
}
