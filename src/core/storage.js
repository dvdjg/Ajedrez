/**
 * @file src/core/storage.js
 * @summary Persistencia de biblioteca y sesión en localStorage con límites y tolerancia a errores.
 * @requires localStorage.
 * @usedBy App, HomeView, LibraryView, GameView y AnalysisView.
 * @see docs/REFERENCIA_CODIGO.md
 */

const GAMES_KEY = 'ajedrez.games.v1';
const SESSION_KEY = 'ajedrez.session.v1';
const MAX_GAMES = 250;

export function listGames() {
  return readArray(GAMES_KEY).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

export function getGameRecord(id) {
  return listGames().find((game) => game.id === id) ?? null;
}

/** Inserta o actualiza una partida y mantiene la biblioteca acotada a 250 registros. */
export function saveGameRecord(record) {
  const games = listGames();
  const index = games.findIndex((game) => game.id === record.id);
  const existing = index >= 0 ? games[index] : null;
  const nextRecord = !record.analysis && existing?.analysis
    ? { ...record, analysis: existing.analysis }
    : record;
  if (index >= 0) games[index] = nextRecord;
  else games.push(nextRecord);
  games.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  write(GAMES_KEY, games.slice(0, MAX_GAMES));
  return nextRecord;
}

export function deleteGameRecord(id) {
  const games = listGames().filter((game) => game.id !== id);
  write(GAMES_KEY, games);
}

export function clearGameRecords() {
  write(GAMES_KEY, []);
}

export function saveSession(record) {
  write(SESSION_KEY, record);
}

export function loadSession() {
  try {
    const value = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null');
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
  }
}

export function exportAllGames() {
  return JSON.stringify({ schema: 1, exportedAt: Date.now(), games: listGames() }, null, 2);
}

function readArray(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
