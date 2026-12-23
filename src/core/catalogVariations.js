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

const extraLines = new Map();
const familyTrees = new Map();

/** Añade líneas de una base externa al árbol común; las ya registradas se ignoran. */
export function registerVariationLines(lines = []) {
  let changed = false;
  for (const line of lines) {
    const isRecord = line && typeof line === 'object' && !Array.isArray(line);
    const sans = Array.isArray(line) ? line.map(String).filter(Boolean) : toSans(isRecord ? line.moves : line);
    if (!sans.length) continue;
    const label = isRecord ? line.name ?? line.title : '';
    const family = label ? openingFamilyKey(label) : null;
    const key = `${family ?? '*'}:${sans.join(' ')}`;
    if (extraLines.has(key)) continue;
    extraLines.set(key, { sans, family });
    changed = true;
  }
  if (changed) familyTrees.clear();
  return extraLines.size;
}

export function resetVariationLinesForTests() {
  extraLines.clear();
  familyTrees.clear();
}

function getFamilyTree(item) {
  const family = openingFamilyKey(item?.title);
  if (familyTrees.has(family)) return familyTrees.get(family);
  const root = new Map();
  const seen = new Set();
  const add = (moves, recordFamily = null) => {
    if (recordFamily && recordFamily !== family) return;
    const sans = Array.isArray(moves) ? moves.map(String).filter(Boolean) : toSans(moves);
    const key = sans.join(' ');
    if (!key || seen.has(key)) return;
    seen.add(key);
    addLine(root, sans);
  };
  for (const catalogItem of CATALOG_ITEMS) {
    if (isVariationItem(catalogItem)) add(catalogItem.moves, openingFamilyKey(catalogItem.title));
  }
  for (const opening of OPENINGS) {
    if (opening?.moves) add(opening.moves, openingFamilyKey(opening.name));
  }
  for (const entry of extraLines.values()) add(entry.sans, entry.family);
  const tree = toBranches(root);
  familyTrees.set(family, tree);
  return tree;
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

const OPENING_GENERIC_WORDS = new Set([
  'apertura', 'opening', 'defensa', 'defense', 'defence', 'sistema', 'system',
  'ataque', 'attack', 'gambito', 'gambit', 'contragambito', 'variante',
  'variation', 'juego', 'game', 'partida', 'linea', 'line', 'la', 'el',
  'los', 'las', 'un', 'una', 'de', 'del', 'en', 'y', 'o', 'con', 'of',
  'the', 'and', 's', 'a', 'para', 'contra',
]);

/** Clave canónica de familia de apertura; agrupa nombres ES/EN de la misma apertura. */
export function openingFamilyKey(name) {
  const text = normalizeTitle(name);
  if (!text) return 'general';
  const tokens = text.split(' ');
  const has = (...words) => words.some((word) => tokens.includes(word));
  if (has('nimzo', 'nimzoindia')) return 'nimzoindia';
  if (has('semieslava') || (has('semi') && has('slav'))) return 'semieslava';
  if (has('eslava', 'slav')) return 'eslava';
  if (has('benoni')) return 'benoni';
  if (has('benko')) return 'benko';
  if (has('budapest')) return 'budapest';
  if (has('grunfeld')) return 'grunfeld';
  if (has('siciliana', 'sicilian')) {
    if (has('najdorf')) return 'najdorf';
    if (has('dragon')) return 'dragon';
    if (has('alapin')) return 'alapin';
    if (has('cerrada', 'closed')) return 'siciliana-cerrada';
    if (has('grand') && has('prix')) return 'siciliana-grand-prix';
    const specific = tokens.filter((token) => !OPENING_GENERIC_WORDS.has(token) && token !== 'siciliana' && token !== 'sicilian');
    return specific.length ? `siciliana:${specific.join('-')}` : 'siciliana';
  }
  if (has('catalana', 'catalan')) return 'catalana';
  if (has('trompowsky')) return 'trompowsky';
  if ((has('four', 'cuatro')) && has('knights', 'caballos')) return 'cuatro-caballos';
  if (has('escocesa', 'scotch')) return 'escocesa';
  if (has('vienesa', 'vienes', 'vienna')) return 'vienesa';
  if (has('stafford')) return 'stafford';
  if (has('petrov') || (has('russian') && has('game'))) return 'petrov';
  if (has('francesa', 'french')) return 'francesa';
  if (has('philidor')) return 'philidor';
  if (has('legal')) return 'legal';
  if (has('evans')) return 'evans';
  if (has('fried') || has('liver')) return 'fried-liver';
  if (has('traxler')) return 'traxler';
  if (has('danes', 'danish')) return 'danes';
  if (has('alekhine')) return 'alekhine';
  if (has('escandinava', 'scandinavian')) return 'escandinava';
  if (has('pirc')) return 'pirc';
  if (has('holandesa', 'dutch')) return 'holandesa';
  if (has('inglesa', 'english')) return 'inglesa';
  if (has('caro') || has('kann')) return 'caro-kann';
  if (has('india', 'indian')) {
    if (has('rey', 'king', 'kings')) return 'india-rey';
    if (has('dama', 'queen', 'queens')) return 'india-dama';
    return 'india';
  }
  if (has('dama', 'queen', 'queens') && has('aceptado', 'accepted')) return 'qga';
  if (has('dama', 'queen', 'queens') && has('rehusado', 'declined')) return 'qgd';
  if (has('dama', 'queen', 'queens') && has('gambito', 'gambit')) return 'gambito-dama';
  if (has('blackmar', 'diemer')) return 'blackmar';
  if (has('englund')) return 'englund';
  if (has('londres', 'london')) return 'londres';
  if (has('colle')) return 'colle';
  if (has('torre')) return 'torre';
  if (has('italiana', 'italian', 'giuoco')) return 'italiana';
  if (has('espanola', 'spanish', 'ruy', 'lopez', 'marshall')) return 'espanola';
  if (has('rey', 'king', 'kings') && has('gambito', 'gambit')) return 'gambito-rey';
  if (has('moderna', 'modern')) return 'moderna';
  const specific = tokens.filter((token) => !OPENING_GENERIC_WORDS.has(token));
  return specific.length ? specific.join('-') : text;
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
 * Devuelve las ramas iniciales de la ficha. Las aperturas usan solo líneas de
 * la misma familia (catálogo, libro local y base ampliada) y las recortan a su
 * prefijo de apertura; el resto de fichas con jugadas mantiene su cadena lineal.
 */
export function buildVariationTree(item) {
  if (!item?.moves || item.fen) return [];
  if (!isVariationItem(item)) return linearTree(item);
  const prefix = variationFamilyPrefix(item);
  return scopeTree(getFamilyTree(item), prefix);
}
