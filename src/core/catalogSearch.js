/**
 * @file src/core/catalogSearch.js
 * @summary Buscador de Aprender: catálogo local, libro de aperturas y base amplia de Lichess (CC0).
 * @requires catalog, openings y assets/openings/*.tsv.
 * @usedBy CatalogView y pruebas de búsqueda.
 */

import { CATALOG_ITEMS } from './catalog.js';
import { OPENINGS } from './openings.js';

export const OPENING_DATABASE_FILES = ['a.tsv', 'b.tsv', 'c.tsv', 'd.tsv', 'e.tsv'];
const OPENING_DATABASE_BASE = new URL('../../assets/openings/', import.meta.url);
const STOP_WORDS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'en', 'y', 'con', 'of', 'the', 'and']);

const PHRASE_TRANSLATIONS = [
  ['gambito de rey aceptado', 'kings gambit accepted'],
  ['gambito de rey rehusado', 'kings gambit declined'],
  ['gambito de rey', 'kings gambit'],
  ['gambito rey', 'kings gambit'],
  ['gambito de dama aceptado', 'queens gambit accepted'],
  ['gambito de dama rehusado', 'queens gambit declined'],
  ['gambito de dama', 'queens gambit'],
  ['gambito dama', 'queens gambit'],
  ['defensa india de rey', 'kings indian defense'],
  ['defensa india de dama', 'queens indian defense'],
  ['defensa nimzoindia', 'nimzo indian defense'],
  ['defensa caro kann', 'caro kann defense'],
  ['defensa semieslava', 'semi slav defense'],
  ['defensa francesa', 'french defense'],
  ['defensa siciliana', 'sicilian defense'],
  ['defensa eslava', 'slav defense'],
  ['defensa holandesa', 'dutch defense'],
  ['defensa alekhine', 'alekhine defense'],
  ['defensa escandinava', 'scandinavian defense'],
  ['defensa pirc', 'pirc defense'],
  ['defensa moderna', 'modern defense'],
  ['defensa grunfeld', 'grunfeld defense'],
  ['defensa benoni', 'benoni defense'],
  ['apertura espanola', 'ruy lopez'],
  ['apertura italiana', 'italian game'],
  ['apertura inglesa', 'english opening'],
  ['apertura catalana', 'catalan opening'],
  ['ataque fried liver', 'fried liver attack'],
  ['gambito blackmar diemer', 'blackmar diemer gambit'],
  ['contragambito traxler', 'traxler counterattack'],
  ['gambito evans', 'evans gambit'],
  ['gambito danes', 'danish gambit'],
  ['gambito budapest', 'budapest gambit'],
  ['gambito benko', 'benko gambit'],
  ['gambito stafford', 'stafford gambit'],
];

const TOKEN_TRANSLATIONS = new Map([
  ['gambito', 'gambit'], ['gambitos', 'gambit'], ['rey', 'king'], ['dama', 'queen'],
  ['defensa', 'defense'], ['defensas', 'defense'], ['apertura', 'opening'], ['ataque', 'attack'],
  ['variante', 'variation'], ['aceptado', 'accepted'], ['rehusado', 'declined'], ['cambio', 'exchange'],
  ['avance', 'advance'], ['moderna', 'modern'], ['clasica', 'classical'], ['cerrada', 'closed'],
  ['abierta', 'open'], ['espanola', 'spanish'], ['francesa', 'french'], ['siciliana', 'sicilian'],
  ['italiana', 'italian'], ['inglesa', 'english'], ['catalana', 'catalan'], ['eslava', 'slav'],
  ['semieslava', 'semi slav'], ['holandesa', 'dutch'], ['india', 'indian'], ['dragon', 'dragon'],
  ['najdorf', 'najdorf'], ['alapin', 'alapin'], ['marshall', 'marshall'], ['panov', 'panov'],
  ['falkbeer', 'falkbeer'], ['alekhine', 'alekhine'], ['escandinava', 'scandinavian'],
  ['pirc', 'pirc'], ['benoni', 'benoni'], ['grunfeld', 'grunfeld'], ['nimzoindia', 'nimzo indian'],
  ['londres', 'london'], ['budapest', 'budapest'], ['benko', 'benko'], ['evans', 'evans'],
  ['danes', 'danish'], ['traxler', 'traxler'], ['fried', 'fried'], ['liver', 'liver'],
]);

export function normalizeSearchText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function cleanStopWords(text) {
  return text.split(' ').filter((token) => token && !STOP_WORDS.has(token)).join(' ');
}

function translatedQuery(normalized) {
  let text = normalized;
  for (const [spanish, english] of PHRASE_TRANSLATIONS) {
    text = text.replaceAll(spanish, english);
  }
  const tokens = text.split(' ').map((token) => TOKEN_TRANSLATIONS.get(token) ?? token);
  return cleanStopWords(tokens.join(' '));
}

export function searchQueryVariants(query) {
  const normalized = normalizeSearchText(query);
  if (!normalized) return [];
  const variants = new Set([normalized]);
  const cleanOriginal = cleanStopWords(normalized);
  if (cleanOriginal) variants.add(cleanOriginal);
  const translated = translatedQuery(normalized);
  if (translated) variants.add(translated);
  return [...variants].filter(Boolean);
}

export function openingMovesFromPgn(pgn) {
  return String(pgn ?? '')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\d+\.(?:\.\.)?/g, ' ')
    .replace(/\b(?:1-0|0-1|1\/2-1\/2)\b/g, ' ')
    .replace(/\*/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token && !/^\d/.test(token))
    .join(' ');
}

export function parseOpeningTsv(text) {
  const entries = [];
  for (const rawLine of String(text ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('eco\t')) continue;
    const [eco, name, pgn] = line.split('\t');
    const moves = openingMovesFromPgn(pgn);
    if (!eco || !name || !moves) continue;
    entries.push({ eco: eco.trim(), name: name.trim(), moves });
  }
  return entries;
}

function hashString(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function slug(text) {
  return normalizeSearchText(text).replace(/\s+/g, '-').slice(0, 48);
}

function inferCategory(name) {
  const normalized = normalizeSearchText(name);
  if (normalized.includes('gambit')) return 'gambitos';
  if (normalized.includes('defense') || normalized.includes('defence')) return 'defensas';
  return 'clasicas';
}

function bookItem(opening) {
  const moves = String(opening.moves ?? '').trim().split(/\s+/).filter(Boolean).join(' ');
  const id = `book-${opening.eco.toLowerCase()}-${slug(opening.name)}-${hashString(moves).slice(0, 8)}`;
  return {
    id,
    category: inferCategory(opening.name),
    variation: true,
    searchSource: 'book',
    title: opening.name,
    subtitle: `${opening.eco} · Libro de aperturas`,
    level: 'Base local',
    moves,
    description: `${opening.idea ?? 'Apertura de la base local de aperturas.'} Incluye la línea ${moves} (${opening.eco}).`,
  };
}

function remoteItem(entry) {
  if (entry.item) return entry.item;
  const moves = String(entry.moves ?? '').trim();
  entry.item = {
    id: `lichess-${entry.eco.toLowerCase()}-${slug(entry.name)}-${hashString(moves).slice(0, 8)}`,
    category: inferCategory(entry.name),
    variation: true,
    searchSource: 'remote',
    title: entry.name,
    subtitle: `${entry.eco} · Lichess Openings`,
    level: 'Base ampliada',
    moves,
    description: `Apertura de la base abierta de Lichess (${entry.eco}). Incluye la línea ${moves}.`,
  };
  return entry.item;
}

let localEntries = null;

function getLocalEntries() {
  if (localEntries) return localEntries;
  const entries = [];
  const catalogTitles = new Set();
  for (const item of CATALOG_ITEMS) {
    catalogTitles.add(normalizeSearchText(item.title));
    entries.push({
      item,
      eco: '',
      source: 'catalog',
      title: normalizeSearchText(item.title),
      text: normalizeSearchText(item.title),
    });
  }
  for (const opening of OPENINGS) {
    const title = normalizeSearchText(opening.name);
    if (catalogTitles.has(title)) continue;
    const item = bookItem(opening);
    entries.push({
      item,
      eco: normalizeSearchText(opening.eco),
      source: 'book',
      title,
      text: normalizeSearchText(`${opening.name} ${opening.eco}`),
    });
  }
  localEntries = entries;
  return localEntries;
}

function scoreText(title, text, variants, eco = '') {
  let best = 0;
  for (const variant of variants) {
    if (!variant) continue;
    if (eco && eco === variant) best = Math.max(best, 950);
    if (title === variant) best = Math.max(best, 1000);
    else if (title.startsWith(variant)) best = Math.max(best, 850);
    else if (title.includes(variant)) best = Math.max(best, 600);
    else if (text.includes(variant)) best = Math.max(best, 450);
    else {
      const tokens = variant.split(' ').filter(Boolean);
      if (tokens.length > 1 && tokens.every((token) => text.includes(token))) {
        const wordStarts = tokens.filter((token) => text.split(' ').some((word) => word.startsWith(token))).length;
        best = Math.max(best, 300 + Math.round((wordStarts / tokens.length) * 100));
      }
    }
  }
  return best;
}

function rankEntries(entries, query, mapper, { limit = 40, excludeMoves = null } = {}) {
  const variants = searchQueryVariants(query);
  if (!variants.length) return { results: [], total: 0 };
  const scored = [];
  let total = 0;
  for (const entry of entries) {
    const item = mapper(entry);
    if (excludeMoves?.has(item.moves)) continue;
    const score = scoreText(entry.title, entry.text, variants, entry.eco ?? '');
    if (!score) continue;
    total += 1;
    scored.push({ score, item });
  }
  scored.sort((a, b) => b.score - a.score
    || a.item.title.length - b.item.title.length
    || a.item.title.localeCompare(b.item.title));
  return { results: scored.slice(0, limit).map((entry) => entry.item), total };
}

export function searchLocalCatalog(query, { limit = 40 } = {}) {
  return rankEntries(getLocalEntries(), query, (entry) => entry.item, { limit });
}

export function searchOpeningDatabase(query, entries = [], { limit = 40, excludeMoves = null } = {}) {
  const remoteEntries = entries ?? [];
  for (const entry of remoteEntries) {
    if (entry.title === undefined) {
      entry.title = normalizeSearchText(entry.name);
      entry.text = normalizeSearchText(`${entry.name} ${entry.eco}`);
    }
  }
  return rankEntries(remoteEntries, query, remoteItem, { limit, excludeMoves });
}

export function searchCatalog(query, { remoteEntries = null, limit = 40 } = {}) {
  const local = searchLocalCatalog(query, { limit });
  const excludeMoves = new Set(local.results.map((item) => item.moves).filter(Boolean));
  const remote = remoteEntries?.length
    ? searchOpeningDatabase(query, remoteEntries, { limit, excludeMoves })
    : { results: [], total: 0 };
  return { local, remote, total: local.total + remote.total };
}

let databaseEntries = null;
let databasePromise = null;

export function openingDatabaseUrl(file) {
  return new URL(file, OPENING_DATABASE_BASE).href;
}

export async function loadOpeningDatabase({ fetchImpl = null, baseUrl = OPENING_DATABASE_BASE } = {}) {
  if (databaseEntries) return databaseEntries;
  if (databasePromise) return databasePromise;
  const fetcher = fetchImpl ?? globalThis.fetch;
  if (!fetcher) throw new Error('fetch no disponible para cargar la base de aperturas');
  databasePromise = Promise.all(OPENING_DATABASE_FILES.map(async (file) => {
    const response = await fetcher(new URL(file, baseUrl).href);
    if (!response?.ok) throw new Error(`Base de aperturas ${file}: ${response?.status ?? 'sin respuesta'}`);
    return parseOpeningTsv(await response.text());
  }))
    .then((parts) => {
      databaseEntries = parts.flat();
      return databaseEntries;
    })
    .catch((error) => {
      databasePromise = null;
      throw error;
    });
  return databasePromise;
}

export function resetOpeningDatabaseForTests() {
  databaseEntries = null;
  databasePromise = null;
}
