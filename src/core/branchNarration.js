/**
 * @file src/core/branchNarration.js
 * @summary Selecciona las variantes relevantes (>15 %, máximo 3) y prepara su continuación y transposiciones para la narración.
 * @requires lessons traversal, openings, openingTranspositions, i18n y tutorSpeech.
 * @usedBy LessonsView, CatalogView y pruebas.
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { branchProbabilities } from './lessonTraversal.js';
import { detectOpening } from './openings.js';
import { findOpeningTransposition } from './openingTranspositions.js';
import { getLanguage, t } from './i18n/index.js';
import { spokenMoveName } from './tutorSpeech.js';

export const NARRATION_BRANCH_THRESHOLD = 15;
export const NARRATION_MAX_BRANCHES = 3;
export const BRANCH_PREVIEW_PLIES = 3;
const MAX_SCAN_PLIES = 40;

function playMove(chess, san) {
  try {
    return chess.move(san);
  } catch {
    return null;
  }
}

export function selectRelevantBranches(branches = [], {
  threshold = NARRATION_BRANCH_THRESHOLD,
  max = NARRATION_MAX_BRANCHES,
} = {}) {
  const probabilities = branchProbabilities(branches);
  return branches
    .map((branch, index) => ({ branch, index, probability: probabilities[index] ?? 0 }))
    .filter((entry) => entry.probability > threshold)
    .sort((a, b) => b.probability - a.probability || a.index - b.index)
    .slice(0, max)
    .sort((a, b) => a.index - b.index);
}

export function branchContinuationSpeech(branch, { language = getLanguage(), plies = BRANCH_PREVIEW_PLIES } = {}) {
  const sans = [];
  let node = branch;
  while (node?.children?.length && sans.length < plies) {
    node = node.children[0];
    if (!node?.san) break;
    sans.push(node.san);
  }
  return sans.map((san) => spokenMoveName(san, language)).join(', ');
}

export function relevantBranchNarration({
  branches = [],
  currentFen = null,
  currentSans = [],
  previousOpening = null,
  previousTransposition = null,
  threshold = NARRATION_BRANCH_THRESHOLD,
  max = NARRATION_MAX_BRANCHES,
  previewPlies = BRANCH_PREVIEW_PLIES,
} = {}) {
  const selected = selectRelevantBranches(branches, { threshold, max })
    .sort((a, b) => b.probability - a.probability || a.index - b.index);
  return selected.map((entry, rank) => {
    const branch = entry.branch;
    const continuation = [];
    let transposition = null;
    let firstMove = null;
    let startColor = branch.color ?? 'w';
    if (currentFen) {
      let probe = new Chess(currentFen);
      startColor = probe.turn();
      const path = [...currentSans];
      let lastTransposition = previousTransposition ?? null;
      let node = branch;
      const moved = playMove(probe, branch.san);
      if (moved) {
        firstMove = moved;
        path.push(branch.san);
        const beforeOpening = previousOpening ?? (currentSans.length ? detectOpening(currentSans) : null);
        const atMove = findOpeningTransposition(path, probe.fen(), {
          previousOpening: beforeOpening,
          previousTransposition: lastTransposition,
        });
        if (atMove) {
          transposition = atMove;
          lastTransposition = atMove;
        }
        while (node?.children?.length && path.length - currentSans.length < MAX_SCAN_PLIES) {
          const next = node.children[0];
          const nextProbe = new Chess(probe.fen());
          if (!playMove(nextProbe, next.san)) break;
          const priorSans = [...path];
          probe = nextProbe;
          path.push(next.san);
          if (continuation.length < previewPlies) continuation.push(next.san);
          const nextOpening = detectOpening(priorSans);
          const found = findOpeningTransposition(path, probe.fen(), {
            previousOpening: nextOpening,
            previousTransposition: lastTransposition,
          });
          if (found) {
            transposition = found;
            lastTransposition = found;
          }
          node = next;
        }
      }
    }
    return {
      ...entry,
      rank,
      color: firstMove?.color ?? startColor,
      move: firstMove,
      continuation,
      transposition,
    };
  });
}

function sideName(color) {
  return t(color === 'b' ? 'lessons.colorBlack' : 'lessons.colorWhite');
}

function formatContinuation(continuation, color, lang) {
  const moves = (continuation ?? []).filter(Boolean);
  if (!moves.length) return '';
  let nextColor = color === 'b' ? 'w' : 'b';
  const parts = moves.map((san) => {
    const part = { side: sideName(nextColor), move: spokenMoveName(san, lang) };
    nextColor = nextColor === 'w' ? 'b' : 'w';
    return part;
  });
  let text = t('lessons.tourBranchContinuesFirst', parts[0]);
  for (let index = 1; index < parts.length; index += 1) {
    const key = index === parts.length - 1
      ? 'lessons.tourBranchContinuesLast'
      : 'lessons.tourBranchContinuesNext';
    text += t(key, parts[index]);
  }
  return text;
}

export function formatBranchNarration(entry, language = getLanguage()) {
  const lang = typeof language === 'string' ? language : getLanguage();
  const rank = Number.isInteger(entry.rank) ? entry.rank : 0;
  const leadKey = rank === 0
    ? 'lessons.tourMostPlayed'
    : rank === 1
      ? 'lessons.tourAlsoPlayed'
      : 'lessons.tourLessFrequent';
  const color = entry.move?.color ?? entry.color ?? entry.branch?.color ?? 'w';
  let sentence = `${t(leadKey, { side: sideName(color), move: spokenMoveName(entry.branch.san, lang) })}.`;
  const continuation = formatContinuation(entry.continuation, color, lang);
  if (continuation) sentence += ` ${continuation}.`;
  const transpositionName = entry.transposition?.name ?? '';
  if (transpositionName) {
    sentence += ` ${t('lessons.tourBranchTransposes', { name: transpositionName })}`;
  }
  return sentence.replace(/\s+/g, ' ').trim();
}
