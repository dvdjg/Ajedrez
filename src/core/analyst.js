/**
 * @file src/core/analyst.js
 * @summary Cola priorizada, caché y normalización de análisis de Stockfish.
 * @requires EngineClient y chess.js.
 * @usedBy GameView, AnalysisView y App.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { VariantChess } from './variantChess.js';
import { scoreToWhiteCp } from './util.js';

const PROFILES = {
  game: { depth: 12, movetime: 650, multipv: 3 },
  gameQuick: { depth: 10, movetime: 120, multipv: 1 },
  gameRefine: { depth: 18, movetime: 1800, multipv: 1 },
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

  getCached(fen, depth = 0, multipv = 3, chess960 = false, historyKey = '') {
    const entry = this.cache.get(cacheKey(fen, multipv, chess960, historyKey));
    if (entry && entry.depth >= depth) return entry;
    return null;
  }

  /**
   * Deduplica trabajos idénticos o menos profundos, respeta la prioridad y devuelve
   * una promesa. Las actualizaciones parciales se limitan a ~180 ms en #pump.
   */
  analyze(fen, options = {}) {
    const chess960 = Boolean(options.chess960);
    const terminal = terminalAnalysis(fen, chess960);
    if (terminal) {
      this.cache.set(cacheKey(fen, 3, chess960), terminal);
      this.cache.set(cacheKey(fen, 1, chess960), terminal);
      return Promise.resolve(terminal);
    }
    const profile = PROFILES[options.profile] ?? PROFILES.normal;
    const depth = options.depth ?? profile.depth;
    const multipv = options.multipv ?? profile.multipv;
    const movetime = options.movetime ?? profile.movetime;
    const priority = options.priority ?? 5;
    const rawHistory = Array.isArray(options.history?.moves) ? options.history.moves.filter(Boolean).map(String) : [];
    const positionFen = rawHistory.length && options.history?.fen ? String(options.history.fen) : fen;
    const positionMoves = rawHistory.length ? rawHistory : [];
    const historyKey = positionMoves.length ? `${positionFen}|${positionMoves.join(' ')}` : '';
    const cached = this.getCached(fen, depth, multipv, chess960, historyKey);
    if (cached) return Promise.resolve(cached);
    const runningSame = this.current
      && this.current.fen === fen
      && this.current.multipv === multipv
      && this.current.chess960 === chess960
      && this.current.historyKey === historyKey
      && this.current.depth >= depth;
    if (runningSame) {
      if (options.onUpdate) this.current.onUpdate = options.onUpdate;
      return this.current.promise;
    }
    const queued = this.queue.find(
      (job) => job.fen === fen
        && job.multipv === multipv
        && job.chess960 === chess960
        && job.historyKey === historyKey
        && job.depth >= depth,
    );
    if (queued) {
      queued.priority = Math.max(queued.priority, priority);
      if (options.onUpdate) queued.onUpdate = options.onUpdate;
      return queued.promise;
    }

    const job = {
      id: ++this.counter,
      fen,
      positionFen,
      positionMoves,
      historyKey,
      depth,
      multipv,
      movetime,
      chess960,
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
        fen: job.positionFen,
        moves: job.positionMoves,
        depth: job.depth,
        movetime: job.movetime,
        multipv: job.multipv,
        chess960: job.chess960,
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
      this.cache.set(cacheKey(job.fen, job.multipv, job.chess960, job.historyKey), analysis);
      this.cache.set(cacheKey(job.fen, 1, job.chess960, job.historyKey), analysis);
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

function cacheKey(fen, multipv, chess960 = false, historyKey = '') {
  const base = `${fen}|${multipv}|${chess960 ? '960' : 'std'}`;
  return historyKey ? `${base}|h:${historyKey}` : base;
}

function turnOf(fen, chess960 = false) {
  return chess960 ? new VariantChess(fen).turn() : new Chess(fen).turn();
}

function buildAnalysis(fen, rawLines, job, result = null) {
  const chess960 = Boolean(job?.chess960);
  const turn = turnOf(fen, chess960);
  const lines = rawLines
    .filter(Boolean)
    .map((info) => {
      const pvSan = uciPvToSan(fen, info.pv ?? [], 8, chess960);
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
      if (chess960) {
        const move = new VariantChess(fen).move(bestMove);
        bestSan = move?.san ?? null;
      } else {
        const probe = new Chess(fen);
        const move = probe.move(bestMove);
        bestSan = move.san;
      }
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

export function uciPvToSan(fen, pv, maxPlies = 8, chess960 = false) {
  const chess = chess960 ? new VariantChess(fen) : new Chess(fen);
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


export function terminalAnalysis(fen, chess960 = false) {
  let chess;
  try {
    chess = chess960 ? new VariantChess(fen) : new Chess(fen);
  } catch {
    return null;
  }
  const gameOver = chess960
    ? (chess.isCheckmate() || chess.isStalemate() || chess.isInsufficientMaterial() || chess.isDrawByFiftyMoves())
    : chess.isGameOver();
  if (!gameOver) return null;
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
