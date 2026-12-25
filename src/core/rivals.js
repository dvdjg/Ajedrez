/**
 * @file src/core/rivals.js
 * @summary Perfiles de rival humano simulado: parámetros de Stockfish MultiPV, sesgos y selector probabilístico.
 * @requires chess.js y util (uciToMove).
 * @usedBy HomeView, GameView, Game y settings.
 */

import { Chess } from '../../vendor/chessjs/chess.js';

export const RIVALS = [
  {
    id: 'standard', elo: null, avatar: 'cpu', depth: null, movetime: null, multipv: 1,
    temperature: 0, maxLossCp: 0, blunderChance: 0, blunderMaxLossCp: 0,
    bookDepth: 14, bookChance: 0.72, schemaConfusion: 0, habits: [],
  },
  {
    id: 'humano', elo: null, rating: 1400, avatar: 'humano', depth: 5, movetime: 280, multipv: 5,
    temperature: 130, maxLossCp: 130, blunderChance: 0.1, blunderMaxLossCp: 460,
    memoryPlies: 14, memoryChance: 0.85, habits: ['checks', 'captures', 'activity', 'kingSafety'],
  },
  {
    id: 'bruto', elo: '~600', rating: 0, avatar: 'bruto', depth: 1, movetime: 70, multipv: 6,
    temperature: 380, maxLossCp: 340, blunderChance: 0.3, blunderMaxLossCp: 1000,
    memoryPlies: 6, memoryChance: 0.55, bookDepth: 2, bookChance: 0.08, schemaConfusion: 0.65,
    habits: ['checks', 'captures', 'lateCastle'],
  },
  {
    id: 'garrulo', elo: '~900', rating: 0, avatar: 'garrulo', depth: 2, movetime: 110, multipv: 6,
    temperature: 240, maxLossCp: 230, blunderChance: 0.2, blunderMaxLossCp: 760,
    memoryPlies: 8, memoryChance: 0.65, bookDepth: 4, bookChance: 0.25, schemaConfusion: 0.45,
    habits: ['checks', 'captures', 'lateCastle'],
  },
  {
    id: 'aficionado', elo: '~1250', rating: 1200, avatar: 'aficionado', depth: 4, movetime: 220, multipv: 5,
    temperature: 140, maxLossCp: 150, blunderChance: 0.11, blunderMaxLossCp: 480,
    memoryPlies: 10, memoryChance: 0.75, bookDepth: 7, bookChance: 0.44, schemaConfusion: 0.25,
    habits: ['checks', 'captures', 'activity'],
  },
  {
    id: 'club', elo: '~1600', rating: 1600, avatar: 'club', depth: 7, movetime: 420, multipv: 4,
    temperature: 70, maxLossCp: 85, blunderChance: 0.045, blunderMaxLossCp: 280,
    memoryPlies: 14, memoryChance: 0.85, bookDepth: 10, bookChance: 0.64, schemaConfusion: 0.1,
    habits: ['checks', 'activity', 'kingSafety'],
  },
  {
    id: 'veterano', elo: '~1900', rating: 1800, avatar: 'veterano', depth: 10, movetime: 800, multipv: 4,
    temperature: 40, maxLossCp: 50, blunderChance: 0.018, blunderMaxLossCp: 180,
    memoryPlies: 18, memoryChance: 0.92, bookDepth: 12, bookChance: 0.76, schemaConfusion: 0.05,
    habits: ['activity', 'kingSafety', 'captures'],
  },
];

export const DEFAULT_RIVAL = 'standard';

export function getRival(id) {
  return RIVALS.find((rival) => rival.id === id) ?? RIVALS[0];
}

function scoreOf(info) {
  if (!info) return 0;
  if (Number.isFinite(info.mate)) return (info.mate > 0 ? 1 : -1) * (100000 - Math.abs(info.mate) * 100);
  return Number(info.cp ?? 0);
}

function habitBonus(fen, uci, habits) {
  if (!uci || !habits?.length) return 1;
  const probe = new Chess(fen);
  let move;
  try {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    move = probe.move({ from, to, promotion });
  } catch {
    move = null;
  }
  if (!move) return 1;
  let bonus = 1;
  const has = (key) => habits.includes(key);
  if (has('checks') && probe.inCheck()) bonus *= 1.22;
  if (has('captures') && move.captured) bonus *= 1.12;
  if (has('activity') && ['n', 'b', 'q'].includes(move.piece) && move.ply > 0) bonus *= 1.04;
  if (has('lateCastle') && (move.flags.includes('k') || move.flags.includes('q'))) bonus *= 0.7;
  if (has('kingSafety') && (move.flags.includes('k') || move.flags.includes('q'))) bonus *= 1.18;
  return bonus;
}

/**
 * Elige una jugada humana simulada a partir de las líneas MultiPV de Stockfish.
 * `lines` son objetos parseados de UCI con `pv[0]`, `cp` o `mate`.
 */
export function chooseRivalMove({ lines, fen, profile, random = Math.random, timePressure = 0 }) {
  const candidates = (lines ?? [])
    .filter((line) => line?.pv?.[0])
    .map((line) => ({ uci: line.pv[0], score: scoreOf(line) }));
  if (!candidates.length) return null;
  const bestScore = Math.max(...candidates.map((item) => item.score));
  for (const item of candidates) item.loss = Math.max(0, bestScore - item.score);

  const pressure = Math.min(1, Math.max(0, Number(timePressure) || 0));
  const blunderChance = (profile.blunderChance ?? 0) * (1 + pressure * 1.1);
  const blunder = random() < blunderChance;
  const allowed = blunder ? (profile.blunderMaxLossCp ?? 500) : (profile.maxLossCp ?? 100);
  let pool = candidates.filter((item) => item.loss <= allowed);
  if (blunder) {
    const mistakes = candidates.filter((item) => item.loss > (profile.maxLossCp ?? 100) && item.loss <= allowed);
    if (mistakes.length) pool = mistakes;
  }
  if (!pool.length) pool = candidates.slice(0, 1);
  const temp = Math.max(8, (profile.temperature ?? 60) * (1 + pressure * 0.65));
  const weights = pool.map((item) => Math.exp(-item.loss / temp) * habitBonus(fen, item.uci, profile.habits));
  const total = weights.reduce((sum, value) => sum + value, 0);
  let roll = random() * total;
  let chosen = pool[pool.length - 1];
  for (let index = 0; index < pool.length; index += 1) {
    roll -= weights[index];
    if (roll <= 0) {
      chosen = pool[index];
      break;
    }
  }
  return {
    from: chosen.uci.slice(0, 2),
    to: chosen.uci.slice(2, 4),
    promotion: chosen.uci.length > 4 ? chosen.uci[4] : undefined,
    uci: chosen.uci,
    lossCp: chosen.loss,
    blunder,
  };
}
