/**
 * @file src/core/analyst.js
 * @summary Cola priorizada, caché y normalización de análisis de Stockfish.
 * @requires EngineClient y chess.js.
 * @usedBy GameView, AnalysisView y App.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { scoreToWhiteCp } from './util.js';

const PROFILES = {
  game: { depth: 12, movetime: 650, multipv: 3 },
  scan: { depth: 12, movetime: 400, multipv: 2 },
  quick: { depth: 14, movetime: 900, multipv: 3 },
  normal: { depth: 18, movetime: 2200, multipv: 3 },
  deep: { depth: 22, movetime: 5000, multipv: 3 },
  max: { depth: 26, movetime: 12000, multipv: 3 },
};

export const DEPTH_PROFILES = {
  quick: { profile: 'quick', depth: 14, movetime: 700 },
  balanced: { profile: 'normal', depth: 18, movetime: 2200 },
  deep: { profile: 'deep', depth: 22, movetime: 5000 },
  max: { profile: 'max', depth: 26, movetime: 12000 },
};

/**
 * Cola de análisis y caché por FEN/MultiPV. Lo crea App.ensureAnalyst y lo comparten
 * GameView y AnalysisView. Requiere un EngineClient inicializado con Skill 20.
 */
export class Analyst {
  constructor(engine) {
    this.engine = engine;
    this.cache = new Map();
    this.queue = [];
    this.current = null;
    this.counter = 0;
  }

  async init() {
    await this.engine.init();
    await this.engine.setSkill(20);
  }

  clearCache() {
    this.cache.clear();
  }

  invalidate(fen) {
    for (const key of [...this.cache.keys()]) {
      if (key.startsWith(`${fen}|`)) this.cache.delete(key);
    }
  }

  getCached(fen, depth = 0, multipv = 3) {
    const entry = this.cache.get(cacheKey(fen, multipv));
    if (entry && entry.depth >= depth) return entry;
    return null;
  }

  /**
   * Deduplica trabajos idénticos o menos profundos, respeta la prioridad y devuelve
   * una promesa. Las actualizaciones parciales se limitan a ~180 ms en #pump.
   */
  analyze(fen, options = {}) {
    const terminal = terminalAnalysis(fen);
    if (terminal) {
      const key = cacheKey(fen, 3);
      this.cache.set(key, terminal);
      this.cache.set(cacheKey(fen, 1), terminal);
      return Promise.resolve(terminal);
    }
    const profile = PROFILES[options.profile] ?? PROFILES.normal;
    const depth = options.depth ?? profile.depth;
    const multipv = options.multipv ?? profile.multipv;
    const movetime = options.movetime ?? profile.movetime;
    const priority = options.priority ?? 5;
    const cached = this.getCached(fen, depth, multipv);
    if (cached) return Promise.resolve(cached);
    const runningSame = this.current && this.current.fen === fen && this.current.multipv === multipv && this.current.depth >= depth;
    if (runningSame) {
      if (options.onUpdate) this.current.onUpdate = options.onUpdate;
      return this.current.promise;
    }
    const queued = this.queue.find(
      (job) => job.fen === fen && job.multipv === multipv && job.depth >= depth,
    );
    if (queued) {
      queued.priority = Math.max(queued.priority, priority);
      if (options.onUpdate) queued.onUpdate = options.onUpdate;
      return queued.promise;
    }

    const job = {
      id: ++this.counter,
      fen,
      depth,
      multipv,
      movetime,
      priority,
      onUpdate: options.onUpdate ?? null,
      promise: null,
      resolve: null,
      reject: null,
    };
    job.promise = new Promise((resolve, reject) => {
      job.resolve = resolve;
      job.reject = reject;
    });
    this.queue.push(job);
    this.#pump();
    return job.promise;
  }

  async #pump() {
    if (this.current || !this.queue.length) return;
    this.queue.sort((a, b) => b.priority - a.priority || a.id - b.id);
    const job = this.queue.shift();
    this.current = job;
    let lastEmit = 0;
    try {
      const result = await this.engine.search({
        fen: job.fen,
        depth: job.depth,
        movetime: job.movetime,
        multipv: job.multipv,
        timeout: Math.max(30000, job.depth * 5000),
        onInfo: (info) => {
          if (!job.onUpdate) return;
          const now = performance.now();
          if (now - lastEmit < 180) return;
          lastEmit = now;
          job.onUpdate(buildAnalysis(job.fen, [...this.#linesOf(job).values()], job));
        },
      });
      const analysis = buildAnalysis(job.fen, result.lines, job, result);
      this.cache.set(cacheKey(job.fen, job.multipv), analysis);
      this.cache.set(cacheKey(job.fen, 1), analysis);
      job.resolve(analysis);
    } catch (error) {
      job.reject(error);
    } finally {
      this.current = null;
      this.#pump();
    }
  }

  #linesOf(job) {
    const map = new Map();
    const active = this.engine.activeSearch;
    if (active && this.current === job) return active.lines;
    return map;
  }

  cancelQueued() {
    for (const job of this.queue) {
      job.reject(new Error('Análisis cancelado'));
    }
    this.queue = [];
  }
}

function cacheKey(fen, multipv) {
  return `${fen}|${multipv}`;
}

function buildAnalysis(fen, rawLines, job, result = null) {
  const chess = new Chess(fen);
  const turn = chess.turn();
  const lines = rawLines
    .filter(Boolean)
    .map((info) => {
      const pvSan = uciPvToSan(fen, info.pv ?? [], 8);
      return {
        ...info,
        pvSan,
        scoreWhiteCp: scoreToWhiteCp(info, turn),
        mateForWhite: Number.isFinite(info.mate) ? info.mate * (turn === 'w' ? 1 : -1) : null,
      };
    })
    .sort((a, b) => (a.multipv ?? 1) - (b.multipv ?? 1));
  const top = lines[0] ?? null;
  const bestUci = result?.bestmove && result.bestmove !== '(none)' ? result.bestmove : top?.pv?.[0] ?? null;
  const bestMove = bestUci
    ? {
        from: bestUci.slice(0, 2),
        to: bestUci.slice(2, 4),
        promotion: bestUci.length > 4 ? bestUci[4] : undefined,
      }
    : null;
  let bestSan = top?.pvSan?.[0] ?? null;
  if (bestMove && !bestSan) {
    try {
      const probe = new Chess(fen);
      const move = probe.move(bestMove);
      bestSan = move.san;
    } catch {
      bestSan = null;
    }
  }
  const depth = Math.max(0, ...lines.map((line) => line.depth ?? 0), result?.depth ?? 0);
  return {
    fen,
    turn,
    lines,
    top,
    bestMove,
    bestSan,
    bestUci,
    depth,
    scoreWhiteCp: top?.scoreWhiteCp ?? 0,
    mateForWhite: top?.mateForWhite ?? null,
    profile: job ? { depth: job.depth, multipv: job.multipv, movetime: job.movetime } : null,
    createdAt: Date.now(),
  };
}

export function uciPvToSan(fen, pv, maxPlies = 8) {
  const chess = new Chess(fen);
  const result = [];
  for (const uci of pv.slice(0, maxPlies)) {
    if (!uci || uci.length < 4) break;
    try {
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      if (!move) break;
      result.push(move.san);
    } catch {
      break;
    }
  }
  return result;
}

export function analysisToEvalInfo(analysis) {
  if (!analysis) return null;
  if (Number.isFinite(analysis.mateForWhite)) {
    return { mate: analysis.mateForWhite };
  }
  return { cp: Math.round(analysis.scoreWhiteCp) };
}

export const ANALYSIS_PROFILES = PROFILES;


export function terminalAnalysis(fen) {
  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }
  if (!chess.isGameOver()) return null;
  const turn = chess.turn();
  const checkmate = chess.isCheckmate();
  const mateForWhite = checkmate ? (turn === 'w' ? -1 : 1) : null;
  const scoreWhiteCp = checkmate ? (turn === 'w' ? -100000 : 100000) : 0;
  return {
    fen,
    turn,
    lines: [],
    top: null,
    bestMove: null,
    bestSan: null,
    bestUci: null,
    depth: 50,
    scoreWhiteCp,
    mateForWhite,
    profile: { depth: 50, multipv: 3, movetime: 0 },
    createdAt: Date.now(),
    terminal: true,
  };
}
