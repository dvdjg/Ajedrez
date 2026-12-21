/**
 * @file tools/build-opening-transpositions.mjs
 * @summary Genera el índice de transposiciones por FEN a partir del catálogo, el libro local y Lichess.
 * @requires chess.js, catalog, openings, catalogSearch y openingTranspositions.
 * @usedBy Actualización manual del índice; la app consume el JS generado.
 */

import { writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from '../vendor/chessjs/chess.js';
import { CATALOG_ITEMS } from '../src/core/catalog.js';
import { OPENINGS } from '../src/core/openings.js';
import { parseOpeningTsv } from '../src/core/catalogSearch.js';
import {
  hashTranspositionKey,
  normalizeMoveSequence,
  normalizeTranspositionFen,
} from '../src/core/openingTranspositions.js';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const OUTPUT = join(root, 'src/core/openingTranspositionsData.js');
const OPENING_CATEGORIES = new Set(['clasicas', 'modernas', 'defensas', 'gambitos']);

const candidates = [];
const addCandidate = (priority, eco, name, moves) => {
  const sans = normalizeMoveSequence(moves).split(' ').filter(Boolean);
  if (!name || sans.length < 2) return;
  candidates.push({
    priority,
    eco: eco ?? '',
    name: String(name).replace(/[\t\r\n]+/g, ' ').trim(),
    sans,
  });
};

for (const opening of OPENINGS) addCandidate(0, opening.eco, opening.name, opening.moves);
for (const item of CATALOG_ITEMS) {
  if (OPENING_CATEGORIES.has(item.category) && item.moves && !item.fen) {
    addCandidate(1, 'CAT', item.title, item.moves);
  }
}
for (const file of ['a', 'b', 'c', 'd', 'e']) {
  const text = readFileSync(join(root, 'assets/openings', `${file}.tsv`), 'utf8');
  for (const entry of parseOpeningTsv(text)) addCandidate(2, entry.eco, entry.name, entry.moves);
}

candidates.sort((a, b) => a.priority - b.priority || a.sans.length - b.sans.length);
const rootTrie = new Map();
const seenLines = new Set();
let duplicateLines = 0;
for (const candidate of candidates) {
  const key = candidate.sans.join(' ');
  if (seenLines.has(key)) {
    duplicateLines += 1;
    continue;
  }
  seenLines.add(key);
  let level = rootTrie;
  for (const san of candidate.sans) {
    if (!level.has(san)) level.set(san, new Map());
    level = level.get(san);
  }
  if (!level.has('__ends')) level.set('__ends', []);
  level.get('__ends').push(candidate);
}

const rows = [];
const chess = new Chess();
let invalid = 0;
let lines = 0;
const walk = (level) => {
  for (const [san, next] of level) {
    if (san === '__ends') {
      const fenHash = hashTranspositionKey(normalizeTranspositionFen(chess.fen()));
      const movesHash = hashTranspositionKey(normalizeMoveSequence(next[0].sans));
      for (const entry of next) rows.push([fenHash, movesHash, entry.priority, entry.name]);
      lines += 1;
      continue;
    }
    try {
      chess.move(san);
    } catch {
      invalid += 1;
      continue;
    }
    if (next.size) walk(next);
    chess.undo();
  }
};
walk(rootTrie);

rows.sort((a, b) => a[0].localeCompare(b[0]) || a[2] - b[2] || a[3].localeCompare(b[3]));
const data = rows.map(([fenHash, movesHash, , name]) => `${fenHash}\t${movesHash}\t${name}`);
const source = [
  '/**',
  ' * @file src/core/openingTranspositionsData.js',
  ' * @summary Índice compacto posición (FEN) → línea canónica y apertura para detectar transposiciones.',
  ' * @requires tools/build-opening-transpositions.mjs para regenerarlo desde assets/openings y el catálogo.',
  ' * @usedBy openingTranspositions.js.',
  ' */',
  '',
  'export const OPENING_TRANSPOSITIONS_DATA = [',
  ...data.map((line) => `  ${JSON.stringify(line)},`),
  "].join(String.fromCharCode(10));",
  '',
].join(String.fromCharCode(13, 10));
await writeFile(OUTPUT, source, 'utf8');
console.log(`Transposiciones: ${rows.length} posiciones de ${lines} líneas (${duplicateLines} duplicadas, ${invalid} inválidas).`);
