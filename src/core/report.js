/**
 * @file src/core/report.js
 * @summary Construcción de línea temporal, precisión, estadísticas e informe de partida.
 * @requires chess.js, evaluaciones y calidades.
 * @usedBy AnalysisView y pruebas.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { clamp } from './util.js';

/** Convierte un PGN en una línea temporal de posiciones y jugadas para el análisis. */
export function buildTimeline(pgn) {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const headers = chess.getHeaders();
  const moves = chess.history({ verbose: true });
  const comments = new Map(chess.getComments().map((item) => [item.fen, item.comment]));
  const startFen = moves[0]?.before ?? chess.fen();
  const positions = [
    {
      index: 0,
      fen: startFen,
      lastMove: null,
      comment: comments.get(startFen) ?? null,
    },
  ];
  moves.forEach((move, index) => {
    positions.push({
      index: index + 1,
      fen: move.after,
      lastMove: move,
      comment: comments.get(move.after) ?? null,
      san: move.san,
      color: move.color,
      move,
    });
  });
  return {
    headers,
    moves,
    positions,
    startFen,
    result: headers.Result ?? '*',
    comments,
    title: deriveTitle(headers),
  };
}

export function deriveTitle(headers) {
  const white = headers.White || 'Blancas';
  const black = headers.Black || 'Negras';
  return `${white} — ${black}`;
}

export function winPercentWhite(scoreWhiteCp, mateForWhite = null) {
  if (Number.isFinite(mateForWhite)) return mateForWhite > 0 ? 100 : 0;
  const cp = clamp(scoreWhiteCp ?? 0, -3000, 3000);
  const win = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  return clamp(win, 0, 100);
}

export function accuracyFromAnalysis(before, after, moverColor) {
  if (!before || !after) return null;
  const sign = moverColor === 'w' ? 1 : -1;
  const beforeWin = winPercentWhite(before.scoreWhiteCp * sign, before.mateForWhite != null ? before.mateForWhite * sign : null);
  const afterWin = winPercentWhite(after.scoreWhiteCp * sign, after.mateForWhite != null ? after.mateForWhite * sign : null);
  const drop = Math.max(0, beforeWin - afterWin);
  const raw = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return clamp(raw, 0, 100);
}

/** Agrega evaluaciones y calidades en el informe final por bando y momentos clave. */
export function buildReport(timeline, analyses, qualities) {
  const stats = {
    w: emptySideStats(),
    b: emptySideStats(),
  };
  const keyMoments = [];
  const bestMoments = [];
  let analyzedMoves = 0;

  timeline.moves.forEach((move, index) => {
    const quality = qualities[index];
    if (!quality) return;
    analyzedMoves += 1;
    const side = move.color === 'w' ? stats.w : stats.b;
    side.counts[quality.key] = (side.counts[quality.key] ?? 0) + 1;
    side.moves += 1;
    const accuracy = accuracyFromAnalysis(analyses[index], analyses[index + 1], move.color);
    if (accuracy != null) {
      side.accuracySum += accuracy;
      side.accuracyCount += 1;
    }
    if (quality.key === 'best' || quality.key === 'brilliant') {
      bestMoments.push({ index, ply: index + 1, move, quality, after: analyses[index + 1] });
    }
    if (['mistake', 'blunder', 'inaccuracy'].includes(quality.key)) {
      keyMoments.push({
        index,
        ply: index + 1,
        move,
        quality,
        before: analyses[index],
        after: analyses[index + 1],
        cpLoss: quality.cpLoss ?? 0,
      });
    }
  });

  for (const side of [stats.w, stats.b]) {
    side.accuracy = side.accuracyCount ? side.accuracySum / side.accuracyCount : null;
  }
  keyMoments.sort((a, b) => b.cpLoss - a.cpLoss);
  return {
    stats,
    keyMoments: keyMoments.slice(0, 10),
    bestMoments: bestMoments.slice(0, 10),
    analyzedMoves,
    totalMoves: timeline.moves.length,
    complete: analyzedMoves === timeline.moves.length && timeline.moves.length > 0,
  };
}

export function emptySideStats() {
  return {
    moves: 0,
    accuracySum: 0,
    accuracyCount: 0,
    accuracy: null,
    counts: {
      brilliant: 0,
      best: 0,
      book: 0,
      good: 0,
      forced: 0,
      inaccuracy: 0,
      mistake: 0,
      blunder: 0,
    },
  };
}

export function resultLabelParts(result) {
  if (result === '1-0') return { winner: 'w', text: '1–0' };
  if (result === '0-1') return { winner: 'b', text: '0–1' };
  if (result === '1/2-1/2') return { winner: null, text: '½–½' };
  return { winner: null, text: '*' };
}

export function formatAccuracy(value) {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${Math.round(value)}%`;
}
