/**
 * @file src/core/openingTranspositions.js
 * @summary Detección de transposiciones de apertura por posición (FEN) y orden de jugadas.
 * @requires openingTranspositionsData.
 * @usedBy CatalogView, LessonsView y pruebas.
 */

import { OPENING_TRANSPOSITIONS_DATA } from './openingTranspositionsData.js';

function hashPart(text, seed) {
  let hash = seed >>> 0;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).padStart(7, '0');
}

export function hashTranspositionKey(text) {
  const value = String(text ?? '');
  return `${hashPart(value, 2166136261)}${hashPart(value, 5381)}`;
}

export function normalizeMoveSequence(sans) {
  const list = Array.isArray(sans) ? sans : String(sans ?? '').trim().split(/\s+/);
  return list
    .map((san) => String(san ?? '').replace(/[+#]/g, '').trim())
    .filter(Boolean)
    .join(' ');
}

export function normalizeTranspositionFen(fen) {
  return String(fen ?? '').trim().split(/\s+/).slice(0, 4).join(' ');
}

function buildIndex(text) {
  const index = new Map();
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (!line) continue;
    const first = line.indexOf('\t');
    const second = line.indexOf('\t', first + 1);
    if (first < 0 || second < 0) continue;
    const fenHash = line.slice(0, first);
    const movesHash = line.slice(first + 1, second);
    const name = line.slice(second + 1);
    if (!fenHash || !movesHash || !name) continue;
    if (!index.has(fenHash)) index.set(fenHash, []);
    index.get(fenHash).push({ movesHash, name });
  }
  return index;
}

const TRANSPOSITION_INDEX = buildIndex(OPENING_TRANSPOSITIONS_DATA);

/**
 * Devuelve la apertura destino si la secuencia llega a su posición por otro orden.
 * Si la secuencia actual coincide con una línea canónica de esa posición, no hay aviso.
 */
export function findOpeningTransposition(sans, fen, { previousOpening = null, previousTransposition = null } = {}) {
  const fenHash = hashTranspositionKey(normalizeTranspositionFen(fen));
  const records = TRANSPOSITION_INDEX.get(fenHash);
  if (!records?.length) return null;
  const movesHash = hashTranspositionKey(normalizeMoveSequence(sans));
  if (records.some((record) => record.movesHash === movesHash)) return null;
  const announcedName = previousTransposition?.name ?? null;
  const candidates = announcedName
    ? records.filter((record) => record.name !== announcedName)
    : records;
  if (!candidates.length) return null;
  const previousName = previousOpening?.name ?? null;
  const target = (previousName && candidates.find((record) => record.name !== previousName)) || candidates[0];
  return { name: target.name };
}

export function transpositionIndexSize() {
  let count = 0;
  for (const records of TRANSPOSITION_INDEX.values()) count += records.length;
  return count;
}
