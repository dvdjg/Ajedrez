/**
 * @file src/core/lichess.js
 * @summary Cliente HTTP de datos abiertos de Lichess: explorador de aperturas, token local y exportación de partidas PGN.
 * @requires fetch y red; token personal opcional solo para el explorador /lichess.
 * @usedBy GameBookPanel, humanRival, SettingsView y App.
 */

const EXPLORER_MASTERS = 'https://explorer.lichess.ovh/masters';
const EXPLORER_LICHESS = 'https://explorer.lichess.ovh/lichess';
const API_BASE = 'https://lichess.org';
const TOKEN_KEY = 'ajedrez.lichess.token';

export function getLichessToken() {
  try {
    return String(globalThis.localStorage?.getItem(TOKEN_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function setLichessToken(value) {
  const token = String(value ?? '').trim().slice(0, 400);
  try {
    if (token) globalThis.localStorage?.setItem(TOKEN_KEY, token);
    else globalThis.localStorage?.removeItem(TOKEN_KEY);
  } catch {}
  return token;
}

export async function fetchOpeningExplorer(fen, { signal, topGames = 0, recentGames = 0 } = {}) {
  const params = new URLSearchParams({
    fen,
    topGames: String(topGames),
    recentGames: String(recentGames),
  });
  const response = await fetch(`${EXPLORER_MASTERS}?${params.toString()}`, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Explorador Lichess: ${response.status}`);
  return response.json();
}

/** Consulta partidas de jugadores reales por franja de rating y ritmo; requiere token personal. */
export async function fetchLichessExplorer(fen, {
  ratings = [],
  speeds = [],
  token = getLichessToken(),
  signal = null,
  timeoutMs = 3000,
  fetchImpl = null,
} = {}) {
  const authToken = String(token ?? '').trim();
  if (!authToken) {
    const error = new Error('Token de Lichess no configurado');
    error.code = 'no-token';
    throw error;
  }
  const params = new URLSearchParams({
    variant: 'standard',
    fen,
    topGames: '0',
    recentGames: '0',
  });
  for (const rating of ratings ?? []) params.append('ratings[]', String(rating));
  for (const speed of speeds ?? []) params.append('speeds[]', String(speed));
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, Math.max(1, timeoutMs));
  const abort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener?.('abort', abort, { once: true });
  }
  try {
    const fetcher = fetchImpl ?? fetch;
    const response = await fetcher(`${EXPLORER_LICHESS}?${params.toString()}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json', Authorization: `Bearer ${authToken}` },
    });
    if (!response.ok) {
      const error = new Error(`Explorador Lichess: ${response.status}`);
      error.status = response.status;
      error.code = response.status === 401 ? 'unauthorized' : response.status === 429 ? 'rate-limited' : 'http';
      throw error;
    }
    return await response.json();
  } catch (error) {
    if (timedOut) {
      const timeoutError = new Error('Explorador Lichess: tiempo agotado');
      timeoutError.code = 'timeout';
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener?.('abort', abort);
  }
}

export function parseLichessGameId(input) {
  const text = String(input ?? '').trim();
  if (/^[A-Za-z0-9]{8}$/.test(text)) return text;
  const match = text.match(/lichess\.org\/(?:game\/export\/)?([A-Za-z0-9]{8})(?:\.pgn)?/i);
  return match?.[1] ?? null;
}

export async function fetchLichessPgn(input, { signal } = {}) {
  const id = parseLichessGameId(input);
  if (!id) throw new Error('ID de partida de Lichess no válido');
  const response = await fetch(`${API_BASE}/game/export/${id}.pgn`, {
    signal,
    headers: { Accept: 'application/x-chess-pgn' },
  });
  if (!response.ok) throw new Error(`Lichess PGN: ${response.status}`);
  return { id, pgn: await response.text() };
}
