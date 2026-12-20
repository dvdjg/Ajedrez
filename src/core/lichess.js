/**
 * @file src/core/lichess.js
 * @summary Cliente HTTP de datos abiertos de Lichess: explorador de aperturas y exportación de partidas PGN.
 * @requires fetch y red; no usa claves.
 * @usedBy GameBookPanel y App.
 */

const EXPLORER_BASE = 'https://explorer.lichess.ovh/masters';
const API_BASE = 'https://lichess.org';

export async function fetchOpeningExplorer(fen, { signal, topGames = 0, recentGames = 0 } = {}) {
  const params = new URLSearchParams({
    fen,
    topGames: String(topGames),
    recentGames: String(recentGames),
  });
  const response = await fetch(`${EXPLORER_BASE}?${params.toString()}`, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Explorador Lichess: ${response.status}`);
  return response.json();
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
