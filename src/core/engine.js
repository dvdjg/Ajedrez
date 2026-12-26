/**
 * @file src/core/engine.js
 * @summary Cliente UCI del Worker de Stockfish: arranque, opciones, búsquedas, timeout y parsing.
 * @requires Worker de Stockfish en vendor/stockfish y navegador con Web Workers.
 * @usedBy App, Analyst, GameView y AnalysisView.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { uciToMove } from './util.js';
import { enginePositionIssue } from './positionSupport.js';
import { recordDiagnostic } from './diagnostics.js';

const DEFAULT_FILES = {
  wasm: new URL('../../vendor/stockfish/stockfish-19-lite-single.js', import.meta.url),
  asm: new URL('../../vendor/stockfish/stockfish-19-asm.js', import.meta.url),
};

/**
 * Cliente UCI de Stockfish en un Web Worker. Lo crean App.ensurePlayEngine y
 * App.ensureAnalyst. Requiere los archivos de vendor/stockfish y un navegador
 * con soporte de módulos y Web Workers.
 */
export class EngineClient {
  constructor(options = {}) {
    this.name = options.name ?? 'engine';
    this.variant = options.variant ?? 'wasm';
    this.engineUrl = options.engineUrl ?? DEFAULT_FILES[this.variant] ?? DEFAULT_FILES.wasm;
    this.worker = null;
    this.ready = false;
    this.waiters = [];
    this.activeSearch = null;
    this.options = new Map();
    this.onLog = options.onLog ?? null;
    this.initPromise = null;
    this.debug = Boolean(options.debug);
  }

  async init({ timeout = 30000 } = {}) {
    if (this.ready) return this;
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.#start(timeout).catch((error) => {
      this.initPromise = null;
      throw error;
    });
    return this.initPromise;
  }

  /** Arranque real: crea el Worker, espera uciok y aplica opciones base. */
  async #start(timeout) {
    this.worker = new Worker(this.engineUrl);
    this.worker.onmessage = (event) => this.#handleLine(String(event.data));
    this.worker.onerror = (event) => {
      event.preventDefault?.();
      const error = new Error(event.message || 'No se pudo cargar el motor');
      error.code = 'engine-worker-error';
      recordDiagnostic('engine_worker_error', { name: this.name, message: error.message });
      this.#failAll(error);
      const worker = this.worker;
      this.worker = null;
      try { worker?.terminate(); } catch {}
    };
    this.worker.onmessageerror = () => this.#failAll(new Error('Mensaje inválido del motor'));
    const uciok = this.waitFor((line) => line === 'uciok', timeout, 'uciok');
    this.post('uci');
    await uciok;
    await this.setOption('Threads', 1);
    await this.setOption('Hash', 16);
    await this.setOption('Skill Level', 20);
    await this.sync();
    this.ready = true;
    return this;
  }

  post(command) {
    if (!this.worker) throw new Error('Motor no inicializado');
    if (this.debug) console.debug(`[${this.name} →]`, command);
    this.worker.postMessage(command);
  }

  #handleLine(line) {
    if (this.debug) console.debug(`[${this.name} ←]`, line);
    if (this.onLog) this.onLog(line);
    if (this.waiters.length) {
      const remaining = [];
      for (const waiter of this.waiters) {
        if (waiter.done) continue;
        let matched = false;
        try {
          matched = waiter.predicate(line);
        } catch {
          matched = false;
        }
        if (matched) {
          waiter.done = true;
          clearTimeout(waiter.timer);
          waiter.resolve(line);
        } else {
          remaining.push(waiter);
        }
      }
      this.waiters = remaining;
    }

    if (line.startsWith('info ')) this.#handleInfo(line);
    if (line.startsWith('bestmove')) this.#handleBestMove(line);
  }

  #handleInfo(line) {
    if (!this.activeSearch) return;
    const info = parseInfo(line);
    if (!info || !info.pv?.length) return;
    const key = info.multipv ?? 1;
    const stored = this.activeSearch.lines.get(key);
    if (!stored || (info.depth ?? 0) >= (stored.depth ?? 0)) {
      this.activeSearch.lines.set(key, info);
    }
    this.activeSearch.lastInfo = info;
    this.activeSearch.onInfo?.(info, this.activeSearch);
  }

  #handleBestMove(line) {
    const search = this.activeSearch;
    if (!search) return;
    const match = line.match(/^bestmove\s+(\S+)(?:\s+ponder\s+(\S+))?/);
    const bestmove = match?.[1] ?? '(none)';
    const ponder = match?.[2] ?? null;
    const lines = [...search.lines.values()].sort((a, b) => (a.multipv ?? 1) - (b.multipv ?? 1));
    clearTimeout(search.timer);
    this.activeSearch = null;
    const elapsed = search.startedAt ? Math.round(performance.now() - search.startedAt) : 0;
    if (elapsed > 5000) {
      recordDiagnostic('engine_slow', {
        name: this.name,
        ms: elapsed,
        depth: search.depth,
        movetime: search.movetime,
        multipv: search.multipv,
        resultDepth: Math.max(0, ...lines.map((item) => item.depth ?? 0)),
      });
    }
    search.resolve({
      bestmove,
      ponder,
      move: uciToMove(bestmove),
      lines,
      info: lines[0] ?? search.lastInfo ?? null,
      depth: Math.max(0, ...lines.map((item) => item.depth ?? 0)),
      aborted: search.aborted,
    });
  }

  waitFor(predicate, timeoutMs, label = 'respuesta') {
    return new Promise((resolve, reject) => {
      const waiter = { predicate, resolve, reject, timer: null, done: false };
      waiter.timer = setTimeout(() => {
        if (waiter.done) return;
        waiter.done = true;
        this.waiters = this.waiters.filter((item) => item !== waiter);
        reject(new Error(`Tiempo de espera agotado (${label})`));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  #failAll(error) {
    for (const waiter of this.waiters) {
      clearTimeout(waiter.timer);
      waiter.reject?.(error);
    }
    this.waiters = [];
    if (this.activeSearch) {
      clearTimeout(this.activeSearch.timer);
      this.activeSearch.reject?.(error);
      this.activeSearch = null;
    }
    this.ready = false;
  }

  async sync(timeout = 8000) {
    const ready = this.waitFor((line) => line === 'readyok', timeout, 'readyok');
    this.post('isready');
    await ready;
  }

  async setOption(name, value) {
    const cacheKey = `${name}:${value}`;
    if (this.options.get(name) === String(value)) return;
    this.post(`setoption name ${name} value ${value}`);
    this.options.set(name, String(value));
    await this.sync();
  }

  async setSkill(skill) {
    await this.setOption('Skill Level', skill);
  }

  async newGame() {
    await this.cancelActive();
    this.post('ucinewgame');
    await this.sync();
  }

  async cancelActive() {
    if (!this.activeSearch) return null;
    const search = this.activeSearch;
    search.aborted = true;
    const ready = this.waitFor((line) => line === 'readyok', 2500, 'readyok tras stop').catch(() => null);
    this.post('stop');
    this.post('isready');
    await ready;
    if (this.activeSearch === search) {
      clearTimeout(search.timer);
      this.activeSearch = null;
      search.aborted = true;
      search.resolve({
        bestmove: '(none)',
        ponder: null,
        move: null,
        lines: [...search.lines.values()],
        info: search.lastInfo,
        depth: 0,
        aborted: true,
      });
    }
    return search;
  }

  /**
   * Lanza una búsqueda y resuelve con las líneas MultiPV. Cancela la anterior para
   * que el Worker no mezcle `info` de dos posiciones; si vence `timeout` envía stop
   * y rechaza si el motor no responde en 1,5 s.
   */
  async search({
    fen,
    moves = [],
    depth = 16,
    movetime = null,
    multipv = 1,
    onInfo = null,
    timeout = 90000,
    skill = null,
    chess960 = false,
  } = {}) {
    const issue = enginePositionIssue(fen);
    if (issue) {
      const error = new Error(`Posición no admitida por Stockfish (${issue})`);
      error.code = 'unsupported-position';
      error.issue = issue;
      throw error;
    }
    if (!this.ready) await this.init();
    await this.cancelActive();
    const variantMode = chess960 ? 'true' : 'false';
    if (this.options.get('UCI_Chess960') !== variantMode) {
      await this.setOption('UCI_Chess960', variantMode);
      await this.newGame();
    }
    if (skill != null) await this.setSkill(skill);
    await this.setOption('MultiPV', multipv);

    const position = moves.length ? `position fen ${fen} moves ${moves.join(' ')}` : `position fen ${fen}`;
    const searchInfo = {
      lines: new Map(),
      lastInfo: null,
      onInfo,
      resolve: null,
      reject: null,
      timer: null,
      aborted: false,
      done: null,
      startedAt: performance.now(),
      depth,
      movetime,
      multipv,
    };
    const result = new Promise((resolve, reject) => {
      searchInfo.resolve = resolve;
      searchInfo.reject = reject;
    });
    searchInfo.done = result;
    this.activeSearch = searchInfo;
    // El timeout no mata el Worker: primero pide stop para conservar el mejor resultado parcial.
    searchInfo.timer = setTimeout(() => {
      if (this.activeSearch === searchInfo) {
        recordDiagnostic('engine_timeout', {
          name: this.name,
          depth: searchInfo.depth,
          movetime: searchInfo.movetime,
          multipv: searchInfo.multipv,
          elapsed: Math.round(performance.now() - searchInfo.startedAt),
        });
        this.post('stop');
        setTimeout(() => {
          if (this.activeSearch === searchInfo) {
            this.activeSearch = null;
            searchInfo.reject(new Error('La búsqueda del motor tardó demasiado'));
          }
        }, 1500);
      }
    }, timeout);

    this.post(position);
    this.post(buildGo(depth, movetime));
    return result;
  }

  async stop() {
    await this.cancelActive();
  }

  terminate() {
    try {
      this.post('stop');
    } catch {
    }
    try {
      this.worker?.terminate();
    } catch {
    }
    this.worker = null;
    this.ready = false;
  }
}

function buildGo(depth, movetime) {
  const parts = ['go'];
  if (movetime) parts.push(`movetime ${Math.round(movetime)}`);
  else if (depth) parts.push(`depth ${Math.round(depth)}`);
  return parts.join(' ');
}

export function parseInfo(line) {
  const tokens = line.trim().split(/\s+/);
  const info = { raw: line, pv: [], multipv: 1 };
  for (let i = 1; i < tokens.length; i += 1) {
    const token = tokens[i];
    switch (token) {
      case 'depth':
        info.depth = Number(tokens[++i]);
        break;
      case 'seldepth':
        info.seldepth = Number(tokens[++i]);
        break;
      case 'multipv':
        info.multipv = Number(tokens[++i]);
        break;
      case 'time':
        info.time = Number(tokens[++i]);
        break;
      case 'nodes':
        info.nodes = Number(tokens[++i]);
        break;
      case 'nps':
        info.nps = Number(tokens[++i]);
        break;
      case 'hashfull':
        info.hashfull = Number(tokens[++i]);
        break;
      case 'tbhits':
        info.tbhits = Number(tokens[++i]);
        break;
      case 'score': {
        const kind = tokens[++i];
        const value = Number(tokens[++i]);
        if (kind === 'cp') info.cp = value;
        if (kind === 'mate') info.mate = value;
        const bound = tokens[i + 1];
        if (bound === 'lowerbound' || bound === 'upperbound') {
          info.bound = bound;
          i += 1;
        }
        break;
      }
      case 'pv':
        info.pv = tokens.slice(i + 1);
        i = tokens.length;
        break;
      case 'currmove':
        info.currmove = tokens[++i];
        break;
      case 'currmovenumber':
        info.currmovenumber = Number(tokens[++i]);
        break;
      case 'string':
        info.string = tokens.slice(i + 1).join(' ');
        i = tokens.length;
        break;
      case 'wdl':
        info.wdl = [Number(tokens[++i]), Number(tokens[++i]), Number(tokens[++i])];
        break;
      default:
        break;
    }
  }
  return info;
}

export const ENGINE_FILES = DEFAULT_FILES;
