/**
 * @file src/core/catalogVariations.js
 * @summary Árbol de variantes del catálogo de aperturas: agrupa las líneas existentes en prefijos comunes.
 * @requires catalog y openings.
 * @usedBy CatalogView y pruebas de catálogo.
 */

import { CATALOG_ITEMS } from './catalog.js';
import { OPENINGS } from './openings.js';

export const OPENING_CATEGORIES = new Set(['clasicas', 'modernas', 'defensas', 'gambitos']);

const toSans = (sans) => String(sans ?? '').trim().split(/\s+/).filter(Boolean);

/** Indica si la ficha pertenece a las categorías de aperturas, defensas o gambitos con árbol. */
export function isVariationItem(item) {
  return Boolean(item?.moves) && !item?.fen && (item?.variation === true || OPENING_CATEGORIES.has(item?.category));
}

function addLine(root, sans) {
  let level = root;
  for (const san of sans) {
    if (!level.has(san)) {
      level.set(san, { san, weight: 0, children: new Map() });
    }
    const node = level.get(san);
    node.weight += 1;
    level = node.children;
  }
}

function toBranches(level) {
  return [...level.values()]
    .sort((a, b) => b.weight - a.weight || a.san.localeCompare(b.san))
    .map((node) => ({
      san: node.san,
      probability: node.weight,
      children: toBranches(node.children),
    }));
}

let corpusTree = null;
const extraLines = new Map();

/** Añade líneas de una base externa al árbol común; las ya registradas se ignoran. */
export function registerVariationLines(lines = []) {
  let changed = false;
  for (const line of lines) {
    const sans = Array.isArray(line) ? line.map(String).filter(Boolean) : toSans(line);
    const key = sans.join(' ');
    if (!key || extraLines.has(key)) continue;
    extraLines.set(key, sans);
    changed = true;
  }
  if (changed) corpusTree = null;
  return extraLines.size;
}

export function resetVariationLinesForTests() {
  extraLines.clear();
  corpusTree = null;
}

function getCorpusTree() {
  if (corpusTree) return corpusTree;
  const root = new Map();
  const seen = new Set();
  const add = (sans) => {
    const key = sans.join(' ');
    if (!key || seen.has(key)) return;
    seen.add(key);
    addLine(root, sans);
  };
  for (const item of CATALOG_ITEMS) {
    if (isVariationItem(item)) add(toSans(item.moves));
  }
  for (const opening of OPENINGS) {
    if (opening?.moves) add(toSans(opening.moves));
  }
  for (const sans of extraLines.values()) add(sans);
  corpusTree = toBranches(root);
  return corpusTree;
}

function linearTree(item) {
  const sans = toSans(item?.moves);
  let children = [];
  for (let index = sans.length - 1; index >= 0; index -= 1) {
    children = [{ san: sans[index], children, probability: 1 }];
  }
  return children;
}

const FAMILY_STOP_WORDS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'en', 'y', 'o', 'con', 'the', 'of', 'and']);

function normalizeTitle(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function titleTokens(value) {
  return normalizeTitle(value).split(' ').filter((token) => token && !FAMILY_STOP_WORDS.has(token));
}

function openingCandidates(sans) {
  return OPENINGS
    .map((opening) => ({ opening, sans: toSans(opening.moves) }))
    .filter(({ sans: openingSans }) => openingSans.length && openingSans.every((san, index) => sans[index] === san));
}

/**
 * Prefijo que define la familia de la ficha (p. ej. e4 e5 Nf3 Nc6 Bb5 para la
 * Española). Evita mezclar aperturas ajenas como la Italiana en su árbol.
 */
export function variationFamilyPrefix(item) {
  const sans = toSans(item?.moves);
  if (!sans.length) return [];
  const candidates = openingCandidates(sans);
  if (!candidates.length) return sans;
  const title = normalizeTitle(item.title);
  const titleWords = new Set(titleTokens(item.title));
  let best = null;
  for (const candidate of candidates) {
    const name = normalizeTitle(candidate.opening.name);
    const words = titleTokens(candidate.opening.name);
    let score = 0;
    if (title === name || title.includes(name)) score = 1000 + name.length;
    else if (title && name.includes(title)) score = 900 + title.length;
    else {
      const overlap = words.filter((word) => titleWords.has(word)).length;
      if (overlap) score = overlap * 100 + candidate.sans.length;
    }
    if (!score) continue;
    if (!best || score > best.score || (score === best.score && candidate.sans.length > best.sans.length)) {
      best = { score, sans: candidate.sans };
    }
  }
  if (best) return best.sans;
  const longest = candidates.reduce((a, b) => (b.sans.length > a.sans.length ? b : a));
  return longest.sans.length >= 3 ? longest.sans : sans;
}

function scopeTree(branches, prefix, index = 0) {
  if (index >= prefix.length) return branches;
  const node = branches?.find((branch) => branch.san === prefix[index]);
  if (!node) return [];
  return [{ ...node, children: scopeTree(node.children, prefix, index + 1) }];
}

/**
 * Devuelve las ramas iniciales de la ficha. Las aperturas usan el árbol común
 * filtrado a la familia de la ficha (su prefijo de apertura) para no mostrar
 * líneas de otras aperturas; el resto de fichas con jugadas mantiene su cadena lineal.
 */
export function buildVariationTree(item) {
  if (!item?.moves || item.fen) return [];
  if (!isVariationItem(item)) return linearTree(item);
  const prefix = variationFamilyPrefix(item);
  return scopeTree(getCorpusTree(), prefix);
}
