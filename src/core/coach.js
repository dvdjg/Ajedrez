import { Chess } from '../../vendor/chessjs/chess.js';
import { PIECE_VALUES, seededPick } from './util.js';
import { detectPassedPawns } from './endgames.js';
import { getLanguage, piece, t } from './i18n/index.js';
import { openingDisplayName } from './openings.js';

export function describeMove({
  move,
  fenBefore,
  fenAfter,
  ply,
  quality,
  beforeAnalysis,
  opening,
  playerColor,
}) {
  if (!move) return '';
  const chessAfter = safeChess(fenAfter);
  const isPlayer = playerColor == null || move.color === playerColor;
  const seed = `${fenBefore}:${move.san}:${ply}`;
  const sentences = [];

  if (opening && opening.matchedPlies >= ply + 1 && ply < 24) {
    const name = openingDisplayName(opening, getLanguage());
    sentences.push(
      seededPick(
        [
          t('coach.openingTheory', { name }),
          t('coach.openingLine', { name }),
          t('coach.openingBook', { name }),
        ],
        seed,
      ),
    );
  }

  sentences.push(baseSentence(move, chessAfter));
  const isMate = move.san.includes('#');

  if (!isMate && quality && ['inaccuracy', 'mistake', 'blunder'].includes(quality.key)) {
    sentences.push(alternativeSentence(beforeAnalysis, fenBefore, quality));
  } else if (quality?.key === 'best') {
    sentences.push(t(isPlayer ? 'coach.bestConfirmedYou' : 'coach.bestConfirmedEngine'));
  }

  if (!isMate) {
    const tactical = tacticalSentence(move, chessAfter, seed);
    if (tactical) sentences.push(tactical);

    const strategic = strategicSentence(move, chessAfter);
    if (strategic) sentences.push(strategic);
  }

  return dedupe(sentences).slice(0, 4).join(' ');
}

function baseSentence(move, chessAfter) {
  const pieceName = piece(move.piece, 'nom');
  if (move.san.includes('#')) {
    return t('coach.checkmate', {
      piece: piece(move.piece, 'nom'),
      pieceAcc: piece(move.piece, 'acc'),
      square: move.to,
    });
  }
  if (move.flags.includes('k')) return t('coach.castleShort');
  if (move.flags.includes('q')) return t('coach.castleLong');
  if (move.promotion) {
    return t('coach.promotion', {
      square: move.to,
      piece: piece(move.promotion, 'nom'),
      pieceAcc: piece(move.promotion, 'acc'),
      pieceDat: piece(move.promotion, 'dat'),
    });
  }
  if (move.captured) {
    const trade = captureTradeText(move, chessAfter);
    return `${t('coach.capture', {
      captured: piece(move.captured, 'acc'),
      capturedNom: piece(move.captured, 'nom'),
      capturedAcc: piece(move.captured, 'acc'),
      capturedDat: piece(move.captured, 'dat'),
      square: move.to,
      piece: piece(move.piece, 'nom'),
      pieceAcc: piece(move.piece, 'acc'),
      pieceDat: piece(move.piece, 'dat'),
    })}${trade ? ` ${trade}` : ''}`;
  }
  if (move.san.includes('+')) {
    return t('coach.check', {
      piece: pieceName,
      pieceAcc: piece(move.piece, 'acc'),
      pieceDat: piece(move.piece, 'dat'),
      square: move.to,
    });
  }
  if (move.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(move.to)) {
    return t('coach.centerPawn', { square: move.to });
  }
  if (move.piece === 'n' && ['f3', 'c3', 'f6', 'c6'].includes(move.to)) {
    return t('coach.developKnight', {
      piece: pieceName,
      pieceAcc: piece(move.piece, 'acc'),
      square: move.to,
    });
  }
  if (move.piece === 'b' && ['b5', 'c4', 'g2', 'e2', 'b4', 'g7'].includes(move.to)) {
    return t('coach.developBishop', {
      piece: pieceName,
      pieceAcc: piece(move.piece, 'acc'),
      square: move.to,
    });
  }
  if (move.piece === 'r') {
    const file = move.to[0];
    const pawns = countPawnsOnFile(chessAfter, file);
    if (pawns === 0) return t('coach.rookOpen', { piece: pieceName, file });
    const ownPawns = countOwnPawnsOnFile(chessAfter, file, move.color);
    if (ownPawns === 0) return t('coach.rookSemiOpen', { piece: pieceName, file });
    return t('coach.rookFile', { piece: pieceName, square: move.to, file });
  }
  if (move.piece === 'q') {
    return t(['d', 'e'].includes(move.to[0]) ? 'coach.queenCenter' : 'coach.queenActive', { square: move.to });
  }
  if (move.piece === 'k') return t('coach.kingMove', { square: move.to });
  return t('coach.genericMove', {
    piece: pieceName,
    pieceAcc: piece(move.piece, 'acc'),
    square: move.to,
  });
}

function tacticalSentence(move, chessAfter, seed) {
  if (!chessAfter) return '';
  if (move.captured) {
    const attackers = chessAfter.attackers(move.to, move.color === 'w' ? 'b' : 'w') ?? [];
    if (attackers.length) return t('coach.recaptureRisk');
    return t('coach.captureNoComp');
  }
  const enemyPieces = piecesOfColor(chessAfter, move.color === 'w' ? 'b' : 'w');
  const attacked = enemyPieces.filter((item) => {
    if (item.type === 'k') return false;
    try {
      return chessAfter.attackers(item.square, move.color)?.includes(move.to);
    } catch {
      return false;
    }
  });
  const valuable = attacked.filter((item) => PIECE_VALUES[item.type] >= 3);
  if (attacked.length >= 2) {
    const list = attacked
      .slice(0, 3)
      .map((item) => t('coach.pieceAt', { piece: piece(item.type, 'acc'), square: item.square }))
      .join(', ');
    return t('coach.doubleThreat', { list });
  }
  if (valuable.length === 1) {
    return t('coach.threat', {
      piece: piece(valuable[0].type, 'acc'),
      pieceAcc: piece(valuable[0].type, 'acc'),
      square: valuable[0].square,
    });
  }
  if (move.san.includes('+')) {
    return seededPick([t('coach.checkTime1'), t('coach.checkTime2')], seed);
  }
  return '';
}

function strategicSentence(move, chessAfter) {
  if (!chessAfter) return '';
  if (move.piece === 'p') {
    const passed = detectPassedPawns(chessAfter);
    if (passed[move.color].includes(move.to)) {
      return t('coach.passedPawn', { square: move.to });
    }
  }
  return '';
}

function alternativeSentence(beforeAnalysis, fenBefore, quality) {
  const bestSan = beforeAnalysis?.bestSan;
  if (!bestSan) {
    return t(
      quality.key === 'blunder'
        ? 'coach.alternativeUnknownBlunder'
        : 'coach.alternativeUnknown',
    );
  }
  const chess = safeChess(fenBefore);
  if (!chess) return t('coach.alternativeSimple', { san: bestSan });
  let bestMove = null;
  try {
    bestMove = chess.move(bestSan);
  } catch {
    bestMove = null;
  }
  if (!bestMove) return t('coach.alternativeSimple', { san: bestSan });
  const idea = bestIdea(bestMove);
  const evaluation = evalSuffix(beforeAnalysis, quality.key);
  if (quality.key === 'blunder') {
    return t('coach.alternativeBlunder', { san: bestSan, idea, evaluation });
  }
  if (quality.key === 'mistake') {
    return t('coach.alternativeMistake', { san: bestSan, idea, evaluation });
  }
  return t('coach.alternativeBetter', { san: bestSan, idea, evaluation });
}

function bestIdea(move) {
  if (move.san.includes('#')) return t('coach.ideaMate');
  if (move.captured) {
    return t('coach.ideaCapture', {
      piece: piece(move.captured, 'acc'),
      pieceAcc: piece(move.captured, 'acc'),
      square: move.to,
    });
  }
  if (move.flags.includes('k') || move.flags.includes('q')) return t('coach.ideaCastle');
  if (move.san.includes('+')) return t('coach.ideaCheck');
  if (move.promotion) return t('coach.ideaPromotion');
  if (move.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(move.to)) return t('coach.ideaCenter');
  if (['n', 'b'].includes(move.piece)) {
    return t('coach.ideaDevelop', {
      piece: piece(move.piece, 'acc'),
      pieceAcc: piece(move.piece, 'acc'),
    });
  }
  if (move.piece === 'r') return t('coach.ideaRook');
  if (move.piece === 'p') return t('coach.ideaPawn');
  if (move.piece === 'q') return t('coach.ideaQueen');
  if (move.piece === 'k') return t('coach.ideaKing');
  return t('coach.ideaPlay', { square: move.to });
}

function evalSuffix(analysis, qualityKey) {
  const label = evalLabel(analysis);
  if (!label) return '';
  return t(qualityKey === 'blunder' ? 'coach.evalSuffix' : 'coach.evalSuffixParen', { eval: label });
}

function evalLabel(analysis) {
  if (!analysis) return '';
  if (Number.isFinite(analysis.mateForWhite)) {
    return analysis.mateForWhite > 0
      ? t('coach.mateFor', { n: analysis.mateForWhite })
      : t('coach.mateAgainst', { n: Math.abs(analysis.mateForWhite) });
  }
  const pawns = (analysis.scoreWhiteCp ?? 0) / 100;
  const formatted = new Intl.NumberFormat(getLanguage(), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(pawns);
  return `${pawns >= 0 ? '+' : ''}${formatted}`;
}

function captureTradeText(move, chessAfter) {
  if (!chessAfter) return '';
  const taken = PIECE_VALUES[move.captured] ?? 0;
  const given = PIECE_VALUES[move.piece] ?? 0;
  const attackers = chessAfter.attackers(move.to, move.color === 'w' ? 'b' : 'w') ?? [];
  if (!attackers.length) return '';
  if (taken > given) return t('coach.captureGain', { taken, given });
  if (taken < given) return t('coach.captureLoss', { given, taken });
  return t('coach.captureEqual');
}

function countPawnsOnFile(chess, file) {
  if (!chess) return 0;
  let count = 0;
  for (let rank = 1; rank <= 8; rank += 1) {
    const cell = chess.get(`${file}${rank}`);
    if (cell?.type === 'p') count += 1;
  }
  return count;
}

function countOwnPawnsOnFile(chess, file, color) {
  if (!chess) return 0;
  let count = 0;
  for (let rank = 1; rank <= 8; rank += 1) {
    const cell = chess.get(`${file}${rank}`);
    if (cell?.type === 'p' && cell.color === color) count += 1;
  }
  return count;
}

function piecesOfColor(chess, color) {
  if (!chess) return [];
  const result = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.color === color) result.push(cell);
    }
  }
  return result;
}

function safeChess(fen) {
  if (!fen) return null;
  try {
    return new Chess(fen);
  } catch {
    return null;
  }
}

function dedupe(sentences) {
  return [...new Set(sentences.filter(Boolean))];
}

export function describeAlternativeLine(analysis, fenBefore, maxPlies = 5) {
  if (!analysis?.bestMove) return null;
  const chess = safeChess(fenBefore);
  if (!chess) return null;
  const first = chess.move(analysis.bestMove);
  if (!first) return null;
  const line = [first.san];
  const pv = analysis.lines?.[0]?.pvSan ?? [];
  for (let i = 1; i < Math.min(maxPlies, pv.length); i += 1) {
    const move = chess.move(pv[i]);
    if (!move) break;
    line.push(move.san);
  }
  return { startFen: fenBefore, moves: line };
}

export function describePositionSummary(analysis, turn = 'w') {
  if (!analysis) return '';
  if (Number.isFinite(analysis.mateForWhite)) {
    return analysis.mateForWhite > 0
      ? t('analysis.summaryMateWhite', { n: analysis.mateForWhite })
      : t('analysis.summaryMateBlack', { n: Math.abs(analysis.mateForWhite) });
  }
  const pawns = (analysis.scoreWhiteCp ?? 0) / 100;
  if (Math.abs(pawns) < 0.25) return t('analysis.summaryEqual');
  const value = `${pawns >= 0 ? '+' : ''}${new Intl.NumberFormat(document.documentElement.lang || 'es', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(pawns)}`;
  return pawns > 0
    ? t('analysis.summaryWhite', { value })
    : t('analysis.summaryBlack', { value: value.replace('-', '') });
}
