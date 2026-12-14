/**
 * @file src/core/lessons.js
 * @summary Lecciones guiadas de aperturas, defensas y gambitos: líneas, posiciones y comentarios del tutor.
 * @requires chess.js, aperturas y coach.
 * @usedBy LessonsView y pruebas de lecciones.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { describeMove } from './coach.js';
import { detectOpening, openingDisplayName } from './openings.js';
import { getLanguage } from './i18n/index.js';

/** Lecciones disponibles: cada una es una línea SAN con un tipo para la ficha. */
export const LESSONS = [
  {
    id: 'italian',
    kind: 'opening',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6'],
  },
  {
    id: 'sicilian',
    kind: 'defense',
    moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6'],
  },
  {
    id: 'queens-gambit',
    kind: 'gambit',
    moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7'],
  },
  {
    id: 'kings-gambit',
    kind: 'gambit',
    moves: ['e4', 'e5', 'f4', 'exf4', 'Nf3', 'g5', 'h4', 'g4'],
  },
];

const stepCache = new Map();

export function getLesson(id) {
  return LESSONS.find((lesson) => lesson.id === id) ?? LESSONS[0];
}

/** Nombre localizado de la línea completa, tomado del libro de aperturas. */
export function lessonTitle(lesson, language = getLanguage()) {
  const chess = new Chess();
  for (const san of lesson.moves) chess.move(san);
  const opening = detectOpening(chess.history());
  return opening ? openingDisplayName(opening, language) : lesson.moves.join(' ');
}

/**
 * Construye las posiciones y los comentarios de cada paso. Los textos se regeneran
 * cuando cambia el idioma; las posiciones y jugadas legales se reutilizan por lección.
 */
export function buildLessonSteps(lesson, language = getLanguage()) {
  const positions = stepCache.get(lesson.id) ?? buildPositions(lesson);
  stepCache.set(lesson.id, positions);
  return positions.map((step, ply) => ({
    ...step,
    text: describeMove({
      move: step.move,
      fenBefore: step.fenBefore,
      fenAfter: step.fenAfter,
      ply,
      quality: null,
      beforeAnalysis: null,
      opening: step.opening,
      previousOpening: step.previousOpening,
      playerColor: null,
      commentaryLevel: 'normal',
    }),
    why: describeMove({
      move: step.move,
      fenBefore: step.fenBefore,
      fenAfter: step.fenAfter,
      ply,
      quality: null,
      beforeAnalysis: null,
      opening: step.opening,
      previousOpening: step.previousOpening,
      playerColor: null,
      commentaryLevel: 'extended',
    }),
  }));
}

function buildPositions(lesson) {
  const chess = new Chess();
  const steps = [];
  lesson.moves.forEach((san, ply) => {
    const fenBefore = chess.fen();
    const previousHistory = chess.history();
    const moved = chess.move(san);
    if (!moved) throw new Error(`Jugada de lección inválida: ${san}`);
    const history = chess.history();
    const fenAfter = chess.fen();
    const opening = detectOpening(history);
    const previousOpening = ply > 0 ? detectOpening(previousHistory) : null;
    const alternatives = legalAlternatives(fenBefore, moved.san);
    steps.push({
      san: moved.san,
      from: moved.from,
      to: moved.to,
      color: moved.color,
      ply,
      fenBefore,
      fenAfter,
      opening,
      previousOpening,
      alternatives,
      move: { ...moved, before: fenBefore, after: fenAfter },
    });
  });
  return steps;
}

function legalAlternatives(fen, playedSan) {
  const chess = new Chess(fen);
  return chess
    .moves({ verbose: true })
    .filter((move) => move.san !== playedSan)
    .map((move) => move.san)
    .sort((a, b) => a.localeCompare(b));
}

export function moveLabel(san, color, ply) {
  const number = Math.floor(ply / 2) + 1;
  return `${number}${color === 'w' ? '.' : '...'} ${san}`;
}
