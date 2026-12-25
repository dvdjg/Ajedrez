/**
 * @file src/core/humanRival.js
 * @summary Rival humano realista: memoria de aperturas (Lichess por franja o libro local) y perfiles humanos por nivel.
 * @requires chess.js, openings, catalogSearch y lichess.
 * @usedBy GameView, HomeView y rivals.
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { OPENINGS } from './openings.js';
import { loadOpeningDatabase } from './catalogSearch.js';
import { fetchLichessExplorer, getLichessToken } from './lichess.js';

export const HUMAN_RIVAL_ID = 'humano';
const LICHESS_RATING_BANDS = {
  aprendiz: 0,
  principiante: 1000,
  aficionado: 1200,
  intermedio: 1400,
  avanzado: 1600,
  experto: 1800,
  maestro: 2000,
  'gran-maestro': 2200,
};
const RATING_LABELS = {
  0: '<1000',
  1000: '1000–1199',
  1200: '1200–1399',
  1400: '1400–1599',
  1600: '1600–1799',
  1800: '1800–1999',
  2000: '2000–2199',
  2200: '2200+',
};
const HUMAN_LEVEL_PROFILES = {
  aprendiz: {
    depth: 1, movetime: 70, multipv: 6, temperature: 340, maxLossCp: 320,
    blunderChance: 0.3, blunderMaxLossCp: 950, memoryPlies: 8, memoryChance: 0.78,
    habits: ['checks', 'captures', 'lateCastle'],
  },
  principiante: {
    depth: 2, movetime: 110, multipv: 6, temperature: 260, maxLossCp: 260,
    blunderChance: 0.23, blunderMaxLossCp: 820, memoryPlies: 10, memoryChance: 0.8,
    habits: ['checks', 'captures', 'lateCastle'],
  },
  aficionado: {
    depth: 3, movetime: 180, multipv: 5, temperature: 190, maxLossCp: 200,
    blunderChance: 0.16, blunderMaxLossCp: 660, memoryPlies: 12, memoryChance: 0.82,
    habits: ['checks', 'captures', 'activity'],
  },
  intermedio: {
    depth: 5, movetime: 280, multipv: 5, temperature: 130, maxLossCp: 130,
    blunderChance: 0.1, blunderMaxLossCp: 460, memoryPlies: 14, memoryChance: 0.85,
    habits: ['checks', 'captures', 'activity', 'kingSafety'],
  },
  avanzado: {
    depth: 8, movetime: 450, multipv: 4, temperature: 80, maxLossCp: 90,
    blunderChance: 0.055, blunderMaxLossCp: 300, memoryPlies: 16, memoryChance: 0.88,
    habits: ['activity', 'captures', 'kingSafety'],
  },
  experto: {
    depth: 10, movetime: 650, multipv: 4, temperature: 55, maxLossCp: 60,
    blunderChance: 0.03, blunderMaxLossCp: 220, memoryPlies: 18, memoryChance: 0.9,
    habits: ['activity', 'kingSafety', 'captures'],
  },
  maestro: {
    depth: 12, movetime: 900, multipv: 4, temperature: 38, maxLossCp: 40,
    blunderChance: 0.015, blunderMaxLossCp: 160, memoryPlies: 20, memoryChance: 0.92,
    habits: ['activity', 'kingSafety', 'captures'],
  },
  'gran-maestro': {
    depth: 14, movetime: 1200, multipv: 4, temperature: 25, maxLossCp: 25,
    blunderChance: 0.008, blunderMaxLossCp: 110, memoryPlies: 24, memoryChance: 0.93,
    habits: ['activity', 'kingSafety', 'captures'],
  },
};

export function humanRatingBand(levelId) {
  return LICHESS_RATING_BANDS[levelId] ?? LICHESS_RATING_BANDS.intermedio;
}

export function humanRatingLabel(levelId) {
  return RATING_LABELS[humanRatingBand(levelId)] ?? RATING_LABELS[1400];
}

export function getHumanLevelProfile(levelId) {
  const normalized = Object.hasOwn(HUMAN_LEVEL_PROFILES, levelId) ? levelId : 'intermedio';
  const level = HUMAN_LEVEL_PROFILES[normalized];
  const rating = humanRatingBand(normalized);
  return {
    ...level,
    levelId: normalized,
    rating,
    ratingLabel: humanRatingLabel(normalized),
    minExplorerGames: 8,
  };
}

export function humanProfileForGame(rival, levelId) {
  if (!rival) return null;
  if (rival.id !== HUMAN_RIVAL_ID) return rival;
  return { ...rival, ...getHumanLevelProfile(levelId) };
}

export function speedsForTimeControl(timeControlId) {
  if (timeControlId === '3-2' || timeControlId === '5-0') return ['blitz'];
  if (timeControlId === '10-0') return ['rapid'];
  if (timeControlId === '15-10' || timeControlId === '30-0') return ['classical'];
  return ['rapid', 'classical'];
}

export function timePressureFactor(clockMs, initialSeconds, threshold = 0.2) {
  const initialMs = Number(initialSeconds) * 1000;
  const clock = Number(clockMs);
  if (!Number.isFinite(initialMs) || initialMs <= 0 || !Number.isFinite(clock)) return 0;
  const limit = initialMs * threshold;
  if (clock >= limit) return 0;
  return Math.min(1, Math.max(0, 1 - clock / limit));
}

export function positionKey(fen) {
  return String(fen ?? '').trim().split(/\s+/).slice(0, 4).join(' ');
}

/** Construye un libro de memoria local desde líneas de apertura (OPENINGS y base Lichess offline). */
export function buildOfflineHumanBook(entries = OPENINGS) {
  const book = new Map();
  const seen = new Set();
  for (const entry of entries ?? []) {
    const line = String(entry?.moves ?? '').trim().replace(/\s+/g, ' ');
    if (!line || seen.has(line)) continue;
    seen.add(line);
    const chess = new Chess();
    for (const san of line.split(' ')) {
      const before = positionKey(chess.fen());
      let move;
      try {
        move = chess.move(san);
      } catch {
        move = null;
      }
      if (!move) break;
      const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
      let node = book.get(before);
      if (!node) {
        node = { total: 0, moves: new Map() };
        book.set(before, node);
      }
      const existing = node.moves.get(uci);
      if (existing) {
        existing.count += 1;
        existing.san = move.san;
      } else {
        node.moves.set(uci, { uci, san: move.san, count: 1 });
      }
      node.total += 1;
    }
  }
  return book;
}

let offlineBookPromise = null;
export async function loadOfflineHumanBook(options = {}) {
  if (!offlineBookPromise) {
    offlineBookPromise = (async () => {
      let entries = [...OPENINGS];
      try {
        const database = await loadOpeningDatabase(options);
        entries = entries.concat(database ?? []);
      } catch {}
      return buildOfflineHumanBook(entries);
    })();
  }
  return offlineBookPromise;
}

export function resetOfflineHumanBookForTests() {
  offlineBookPromise = null;
}

function moveFromUci(fen, uci) {
  const value = String(uci ?? '');
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(value)) return null;
  try {
    const probe = new Chess(fen);
    const move = probe.move({
      from: value.slice(0, 2),
      to: value.slice(2, 4),
      promotion: value.length > 4 ? value[4].toLowerCase() : undefined,
    });
    if (!move) return null;
    return {
      from: move.from,
      to: move.to,
      promotion: move.promotion,
      uci: value.toLowerCase(),
      san: move.san,
    };
  } catch {
    return null;
  }
}

export function pickWeightedMove(entries, total, random = Math.random) {
  if (!entries?.length || total <= 0) return null;
  let roll = random() * total;
  for (const entry of entries) {
    roll -= entry.count;
    if (roll <= 0) return entry;
  }
  return entries[entries.length - 1];
}

export function pickBookMoveFromBook(book, fen, random = Math.random) {
  const node = book?.get(positionKey(fen));
  if (!node?.moves?.size) return null;
  const entries = [...node.moves.values()].map((move) => ({
    ...moveFromUci(fen, move.uci),
    count: move.count,
  })).filter((move) => move?.from);
  if (!entries.length) return null;
  const total = entries.reduce((sum, move) => sum + move.count, 0);
  const chosen = pickWeightedMove(entries, total, random);
  return chosen ? { ...chosen, source: 'offline' } : null;
}

export function pickLichessMoveFromData(data, fen, random = Math.random, minGames = 8) {
  const moves = Array.isArray(data?.moves) ? data.moves : [];
  const candidates = [];
  let total = 0;
  for (const item of moves) {
    const count = Number(item?.white ?? 0) + Number(item?.draws ?? 0) + Number(item?.black ?? 0);
    if (!(count > 0)) continue;
    const move = moveFromUci(fen, item?.uci);
    if (!move) continue;
    candidates.push({ ...move, count });
    total += count;
  }
  if (!candidates.length || total < minGames) return null;
  const chosen = pickWeightedMove(candidates, total, random);
  return chosen && { ...chosen, source: 'lichess', total };
}

const CACHE_KEY = 'ajedrez.lichess.human.v1';
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CACHE_LIMIT = 120;
const LIVE_MIN_INTERVAL_MS = 3200;
let explorerCache = null;
let lastLiveFetchAt = 0;
let liveBlockedUntil = 0;

function readExplorerCache() {
  if (explorerCache) return explorerCache;
  explorerCache = new Map();
  try {
    const stored = JSON.parse(globalThis.localStorage?.getItem(CACHE_KEY) ?? '{}') ?? {};
    for (const [key, value] of Object.entries(stored)) {
      if (Array.isArray(value?.moves)) explorerCache.set(key, value);
    }
  } catch {}
  return explorerCache;
}

function saveExplorerCache() {
  try {
    const entries = [...readExplorerCache().entries()].slice(-CACHE_LIMIT);
    explorerCache = new Map(entries);
    globalThis.localStorage?.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {}
}

function cachedExplorerData(key, now = Date.now()) {
  const item = readExplorerCache().get(key);
  if (!item) return null;
  if (now - (item.at ?? 0) > CACHE_TTL_MS) {
    readExplorerCache().delete(key);
    saveExplorerCache();
    return null;
  }
  return item;
}

export function resetHumanRivalCachesForTests() {
  explorerCache = null;
  lastLiveFetchAt = 0;
  liveBlockedUntil = 0;
  offlineBookPromise = null;
}

/** Elige apertura por frecuencias reales de /lichess (franja y ritmo) con caché y límite de peticiones. */
export async function chooseLichessOpeningMove({
  fen,
  profile,
  timeControlId = 'none',
  random = Math.random,
  token = getLichessToken(),
  fetchImpl = null,
  timeoutMs = 2500,
  minGames = 8,
  now = Date.now(),
} = {}) {
  if (!profile || profile.rating == null) return null;
  const speeds = speedsForTimeControl(timeControlId);
  const cacheKey = `${profile.rating}|${speeds.join(',')}|${positionKey(fen)}`;
  const cached = cachedExplorerData(cacheKey, now);
  if (cached) return pickLichessMoveFromData(cached, fen, random, minGames);
  const authToken = String(token ?? '').trim();
  if (!authToken) return null;
  if (Date.now() < liveBlockedUntil) return null;
  if (now - lastLiveFetchAt < LIVE_MIN_INTERVAL_MS) return null;
  lastLiveFetchAt = now;
  try {
    const data = await fetchLichessExplorer(fen, {
      ratings: [profile.rating],
      speeds,
      token: authToken,
      fetchImpl,
      timeoutMs,
    });
    if (!Array.isArray(data?.moves)) return null;
    const trimmed = {
      at: now,
      white: Number(data.white ?? 0),
      draws: Number(data.draws ?? 0),
      black: Number(data.black ?? 0),
      moves: data.moves.slice(0, 12).map((move) => ({
        uci: move.uci,
        san: move.san,
        white: Number(move.white ?? 0),
        draws: Number(move.draws ?? 0),
        black: Number(move.black ?? 0),
      })),
    };
    readExplorerCache().set(cacheKey, trimmed);
    saveExplorerCache();
    return pickLichessMoveFromData(trimmed, fen, random, minGames);
  } catch (error) {
    if (error?.code === 'unauthorized') liveBlockedUntil = Date.now() + 5 * 60 * 1000;
    else if (error?.code === 'rate-limited') liveBlockedUntil = Date.now() + 60 * 1000;
    return null;
  }
}

/** Memoria de apertura: Lichess si hay token/datos; si no, libro local de líneas Lichess/OPENINGS. */
export async function chooseHumanMemoryMove({
  fen,
  profile,
  ply,
  timeControlId = 'none',
  random = Math.random,
  token = getLichessToken(),
  fetchImpl = null,
  book = null,
  allowOnline = true,
} = {}) {
  if (!profile || !Number.isFinite(ply) || ply >= (profile.memoryPlies ?? 0)) return null;
  if (random() > (profile.memoryChance ?? 0)) return null;
  if (allowOnline) {
    const onlineMove = await chooseLichessOpeningMove({
      fen,
      profile,
      timeControlId,
      random,
      token,
      fetchImpl,
      minGames: profile.minExplorerGames ?? 8,
    });
    if (onlineMove) return onlineMove;
  }
  const localBook = book ?? await loadOfflineHumanBook();
  return pickBookMoveFromBook(localBook, fen, random);
}
