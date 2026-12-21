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

/**
 * Devuelve las ramas iniciales de la ficha. Las aperturas comparten el árbol
 * construido con todas las líneas del catálogo y del libro de aperturas;
 * el resto de fichas con jugadas mantiene su cadena lineal.
 */
export function buildVariationTree(item) {
  if (!item?.moves || item.fen) return [];
  return isVariationItem(item) ? getCorpusTree() : linearTree(item);
}
