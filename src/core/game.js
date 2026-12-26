/**
 * @file src/core/game.js
 * @summary Modelo de partida sobre chess.js: reglas, relojes, PGN, comentarios, capturas y resultado.
 * @requires chess.js, niveles, tutores, aperturas y utilidades.
 * @usedBy GameView, AnalysisView, App, reportes y pruebas.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { VariantChess } from './variantChess.js';
import { getLevel, getTimeControl } from './levels.js';
import { PIECE_VALUES, oppositeColor, uid } from './util.js';
import { t } from './i18n/index.js';
import { detectOpening } from './openings.js';
import { DEFAULT_TUTOR, getTutor } from './tutors.js';
import { getRival } from './rivals.js';

const RESULT_TEXT = { w: '1-0', b: '0-1', draw: '1/2-1/2' };
const SHARE_TAG = 'AjedrezEstado';
const SHARE_SCHEMA = 1;
const SHARE_TAG_RE = /^\s*\[AjedrezEstado\s+"([^"]+)"\]\s*$/m;
const SHARE_TAG_PRESENT_RE = /^\s*\[AjedrezEstado\s+"/m;

export const COMMENTARY_LEVELS = ['off', 'normal', 'extended', 'threats'];
const COMMENTARY_KEYS = {
  off: 'settings.commentaryOff',
  normal: 'settings.commentaryNormal',
  extended: 'settings.commentaryExtended',
  threats: 'settings.commentaryThreats',
};

export function normalizeCommentaryLevel(level) {
  return COMMENTARY_LEVELS.includes(level) ? level : 'normal';
}

export function commentaryLevelRank(level) {
  return COMMENTARY_LEVELS.indexOf(normalizeCommentaryLevel(level));
}

export function commentaryLevelLabel(level) {
  return t(COMMENTARY_KEYS[normalizeCommentaryLevel(level)]);
}

/** Comprueba si un FEN corresponde a la posición inicial estándar (sin variantes ni FEN libre). */
export function isStandardStartFen(fen) {
  try {
    const probe = new Chess();
    if (fen) probe.load(String(fen));
    return probe.fen() === new Chess().fen();
  } catch {
    return false;
  }
}

/** Detecta un PGN Chess960 por su etiqueta Variant. */
export function isChess960Pgn(pgn) {
  return /^\s*\[Variant\s+"(?:Chess960|960)"\]/mi.test(String(pgn ?? ''));
}

/** Indica si un texto contiene la etiqueta de partida compartida de esta aplicación. */
export function hasGameShareTag(text) {
  return SHARE_TAG_PRESENT_RE.test(String(text ?? ''));
}

/** Lee los metadatos de una partida compartida; devuelve null si faltan o están corruptos. */
export function parseGameShareMeta(text) {
  const match = SHARE_TAG_RE.exec(String(text ?? ''));
  if (!match) return null;
  try {
    const json = decodeBase64Utf8(match[1]);
    const meta = JSON.parse(json);
    if (!meta || typeof meta !== 'object' || Array.isArray(meta) || meta.schema !== SHARE_SCHEMA) return null;
    return meta;
  } catch {
    return null;
  }
}

/** Construye el texto portátil de una partida: PGN válido con todos los datos salvo la Partida Brillante. */
export function buildGameShareText(record, options = {}) {
  if (!record || typeof record !== 'object' || !record.pgn) return '';
  const createdAt = Number(record.createdAt);
  const meta = {
    schema: SHARE_SCHEMA,
    title: typeof record.title === 'string' ? record.title : '',
    createdAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
    chess960: Boolean(record.chess960),
    startFen: typeof record.startFen === 'string' ? record.startFen : '',
    mode: record.mode === 'tutorial' ? 'tutorial' : 'engine',
    levelId: getLevel(record.levelId).id,
    playerColor: record.playerColor === 'b' ? 'b' : 'w',
    tutorProfile: getTutor(record.tutorProfile ?? DEFAULT_TUTOR).id,
    rivalId: getRival(record.rivalId).id,
    commentaryMax: normalizeCommentaryLevel(record.commentaryMax ?? record.commentaryLevel),
    commentaryLevel: normalizeCommentaryLevel(options.commentaryLevel ?? record.commentaryMax ?? record.commentaryLevel),
    timeControl: record.timeControl ?? null,
    clocks: record.clocks ?? null,
    elapsed: record.elapsed ?? { w: 0, b: 0 },
    coachEntries: Array.isArray(record.coachEntries) ? record.coachEntries : [],
    termination: record.termination ?? null,
  };
  const tag = `[${SHARE_TAG} "${encodeBase64Utf8(JSON.stringify(meta))}"]`;
  const lines = String(record.pgn).replace(/\r\n?/g, '\n').trimEnd().split('\n');
  const hasFen = lines.some((line) => /^\s*\[FEN\s+"/i.test(line));
  if (!meta.chess960 && meta.startFen && !isStandardStartFen(meta.startFen) && !hasFen) {
    lines.unshift('[SetUp "1"]', `[FEN "${meta.startFen}"]`);
  }
  let headerEnd = 0;
  while (headerEnd < lines.length && /^\s*\[[^\]]+\]\s*$/.test(lines[headerEnd])) headerEnd += 1;
  lines.splice(headerEnd, 0, tag);
  if (headerEnd + 1 < lines.length && lines[headerEnd + 1].trim() !== '') lines.splice(headerEnd + 1, 0, '');
  else if (headerEnd + 1 === lines.length) lines.push('', '*');
  return lines.join('\n').trimEnd();
}

function encodeBase64Utf8(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

function decodeBase64Utf8(value) {
  const binary = atob(String(value));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new TextDecoder().decode(bytes);
}

function sanitizeShareClocks(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const w = value.w == null ? null : Number(value.w);
  const b = value.b == null ? null : Number(value.b);
  if ((w != null && !Number.isFinite(w)) || (b != null && !Number.isFinite(b))) return undefined;
  return { w, b };
}

function sanitizeShareElapsed(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const w = Number(value.w);
  const b = Number(value.b);
  return {
    w: Number.isFinite(w) && w >= 0 ? w : 0,
    b: Number.isFinite(b) && b >= 0 ? b : 0,
  };
}

function sanitizeShareCoachEntries(value) {
  if (!Array.isArray(value)) return undefined;
  return value
    .filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry) && Number.isFinite(Number(entry.ply)))
    .map((entry) => ({ ...entry, ply: Number(entry.ply) }));
}

function sanitizeShareTermination(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const result = ['w', 'b', 'draw'].includes(value.result)
    ? value.result
    : (value.winner === 'w' || value.winner === 'b' ? value.winner : null);
  if (!result) return undefined;
  const winner = result === 'draw' ? null : (value.winner === 'w' || value.winner === 'b' ? value.winner : result);
  const reason = typeof value.reason === 'string' && value.reason ? value.reason : 'unknown';
  return { winner, reason, result };
}

/**
 * Partida de ajedrez independiente del DOM. La usan GameView, AnalysisView, App y
 * la biblioteca. Requiere chess.js y que los relojes se gestionen desde la vista.
 */
export class Game {
  constructor(options = {}) {
    this.id = options.id ?? uid('game');
    this.createdAt = options.createdAt ?? Date.now();
    this.updatedAt = options.updatedAt ?? Date.now();
    this.mode = options.mode ?? 'engine';
    this.levelId = options.levelId ?? 'intermedio';
    this.playerColor = options.playerColor ?? 'w';
    this.tutorProfile = getTutor(options.tutorProfile ?? DEFAULT_TUTOR).id;
    this.rivalId = options.rivalId ?? 'standard';
    this.commentaryMax = normalizeCommentaryLevel(options.commentaryMax ?? options.commentaryLevel ?? 'normal');
    this.timeControl = normalizeTimeControl(options.timeControl);
    this.chess960 = Boolean(options.chess960 || options.variant === '960');
    if (this.chess960) {
      try {
        this.chess = new VariantChess(options.startFen ? String(options.startFen) : undefined);
        this.startFen = this.chess.startFen;
      } catch {
        this.chess960 = false;
        this.chess = new Chess();
        this.startFen = this.chess.fen();
      }
    } else {
      this.chess = new Chess();
      if (options.startFen) {
        try { this.chess.load(String(options.startFen)); } catch { this.chess = new Chess(); }
      }
      this.startFen = this.chess.fen();
    }
    this.title = options.title ?? '';
    this.coachEntries = options.coachEntries ? cloneEntries(options.coachEntries) : [];
    this.termination = options.termination ?? null;
    this.started = Boolean(options.started);
    this.clockRunning = false;
    this.lastTick = 0;
    this.loading = false;
    const standardStart = !options.startFen || isStandardStartFen(options.startFen);
    const diamondStart = standardStart || this.chess960;
    this.diamond = options.diamond !== undefined
      ? Boolean(options.diamond)
      : (this.mode !== 'analysis' && diamondStart);
    this.diamondLossReason = options.diamondLossReason ?? (this.diamond ? '' : (this.mode === 'analysis' ? 'other' : (diamondStart ? '' : 'customStart')));

    const base = this.timeControl.initial ?? null;
    this.clocks = {
      w: options.clocks?.w ?? (base != null ? base * 1000 : null),
      b: options.clocks?.b ?? (base != null ? base * 1000 : null),
    };
    this.elapsed = { w: options.elapsed?.w ?? 0, b: options.elapsed?.b ?? 0 };

    this.moveLog = [];
    this.redoLog = [];
    this.applyHeaders(options.headers);
  }

  /** Rellena las cabeceras PGN traducidas y deja que las extra tengan prioridad. */
  applyHeaders(extraHeaders = {}) {
    const level = getLevel(this.levelId);
    const levelName = t(`level.${level.id}.name`);
    const whiteName = this.playerColor === 'w' ? t('game.you') : t('game.engineWithLevel', { level: levelName });
    const blackName = this.playerColor === 'b' ? t('game.you') : t('game.engineWithLevel', { level: levelName });
    const customStart = !this.chess960 && Boolean(this.startFen) && !isStandardStartFen(this.startFen);
    const headers = {
      Event: this.mode === 'tutorial' ? t('game.modeTutorial') : t('game.modeEngine'),
      Site: t('app.name'),
      Date: formatPgnDate(this.createdAt),
      Round: '-',
      White: whiteName,
      Black: blackName,
      Result: '*',
      TimeControl: this.timeControl.initial == null ? '-' : `${this.timeControl.initial}+${this.timeControl.increment}`,
      ...(this.chess960 ? { Variant: 'Chess960', SetUp: '1', FEN: this.startFen } : {}),
      ...(customStart ? { SetUp: '1', FEN: this.startFen } : {}),
      ...extraHeaders,
    };
    for (const [key, value] of Object.entries(headers)) {
      if (value != null) this.chess.setHeader(key, String(value));
    }
  }

  static fromPgn(pgn, options = {}) {
    const game = new Game(options);
    game.loadPgn(pgn, options);
    return game;
  }

  static fromShareText(text) {
    const meta = parseGameShareMeta(text);
    if (!meta) return null;
    const startFen = typeof meta.startFen === 'string' && meta.startFen.trim() ? meta.startFen.trim() : undefined;
    const createdAt = Number(meta.createdAt);
    const game = Game.fromPgn(String(text), {
      title: typeof meta.title === 'string' ? meta.title : '',
      createdAt: Number.isFinite(createdAt) ? createdAt : undefined,
      chess960: Boolean(meta.chess960),
      startFen,
      mode: meta.mode === 'tutorial' ? 'tutorial' : 'engine',
      levelId: getLevel(meta.levelId).id,
      playerColor: meta.playerColor === 'b' ? 'b' : 'w',
      tutorProfile: getTutor(meta.tutorProfile ?? DEFAULT_TUTOR).id,
      rivalId: getRival(meta.rivalId).id,
      commentaryMax: normalizeCommentaryLevel(meta.commentaryMax),
      timeControl: meta.timeControl ?? undefined,
      clocks: sanitizeShareClocks(meta.clocks),
      elapsed: sanitizeShareElapsed(meta.elapsed),
      coachEntries: sanitizeShareCoachEntries(meta.coachEntries),
      termination: sanitizeShareTermination(meta.termination),
      diamond: false,
      diamondLossReason: 'restored',
    });
    game.sharedCommentaryLevel = normalizeCommentaryLevel(meta.commentaryLevel ?? meta.commentaryMax);
    return game;
  }

  loadPgn(pgn, options = {}) {
    const chess960 = options.chess960 !== undefined
      ? Boolean(options.chess960)
      : (this.chess960 || isChess960Pgn(pgn));
    this.chess960 = chess960;
    if (chess960) {
      const chess = new VariantChess();
      chess.loadPgn(pgn);
      this.chess = chess;
      this.startFen = chess.startFen;
    } else {
      const chess = new Chess();
      let source = String(pgn);
      const customStartFen = typeof options.startFen === 'string'
        && options.startFen.trim()
        && !isStandardStartFen(options.startFen)
        ? options.startFen.trim()
        : '';
      if (customStartFen && !/^\s*\[FEN\s+"/mi.test(source)) {
        source = `[SetUp "1"]\n[FEN "${customStartFen}"]\n${source}`;
      }
      chess.loadPgn(source);
      this.chess = chess;
      this.startFen = chess.getHeaders().FEN || customStartFen || new Chess().fen();
    }
    this.loading = false;
    this.started = this.chess.history().length > 0;
    this.moveLog = this.chess.history({ verbose: true }).map((move) => ({
      ...move,
      clocksBefore: null,
      annotation: null,
    }));
    this.redoLog = [];
    if (options.title) this.title = options.title;
    if (options.levelId) this.levelId = options.levelId;
    if (options.mode) this.mode = options.mode;
    if (options.playerColor) this.playerColor = options.playerColor;
    if (options.tutorProfile) this.tutorProfile = getTutor(options.tutorProfile).id;
    if (options.rivalId) this.rivalId = options.rivalId;
    if (options.commentaryMax !== undefined || options.commentaryLevel !== undefined) {
      this.commentaryMax = normalizeCommentaryLevel(options.commentaryMax ?? options.commentaryLevel);
    }
    if (options.diamond !== undefined) {
      this.diamond = Boolean(options.diamond);
      this.diamondLossReason = options.diamondLossReason ?? (this.diamond ? '' : 'other');
    }
    if (options.timeControl != null) this.timeControl = normalizeTimeControl(options.timeControl);
    const base = this.timeControl.initial ?? null;
    this.clocks = {
      w: options.clocks?.w ?? (base != null ? base * 1000 : null),
      b: options.clocks?.b ?? (base != null ? base * 1000 : null),
    };
    this.elapsed = { w: options.elapsed?.w ?? 0, b: options.elapsed?.b ?? 0 };
    if (options.coachEntries) this.coachEntries = cloneEntries(options.coachEntries);
    this.termination = options.termination ?? inferTermination(this.chess, this.chess.getHeaders().Result);
    this.updatedAt = options.updatedAt ?? Date.now();
    this.clockRunning = false;
    this.lastTick = 0;
    return this;
  }

  get turn() {
    return this.chess.turn();
  }

  get ply() {
    return this.chess.history().length;
  }

  get fen() {
    return this.chess.fen();
  }

  get lastMove() {
    const history = this.chess.history({ verbose: true });
    return history.length ? history[history.length - 1] : null;
  }

  /**
   * Posición inicial y movimientos UCI de la partida para que Stockfish conozca
   * repeticiones, regla de 50 movimientos y demás historial antes de buscar.
   */
  engineHistory() {
    if (this.chess960 || !this.startFen) return { fen: this.fen, moves: [] };
    const moves = this.moveLog.map((move) => {
      const promotion = move.promotion ? String(move.promotion).toLowerCase() : '';
      return `${move.from}${move.to}${promotion}`;
    });
    return moves.length ? { fen: this.startFen, moves } : { fen: this.fen, moves: [] };
  }

  get isHumanTurn() {
    if (this.mode === 'analysis') return false;
    return this.playerColor == null || this.playerColor === this.turn;
  }

  get isEngineTurn() {
    return this.mode !== 'analysis' && this.playerColor != null && this.turn !== this.playerColor && !this.isOver;
  }

  legalMovesFrom(square) {
    return this.chess.moves({ square, verbose: true });
  }

  legalMoves() {
    return this.chess.moves({ verbose: true });
  }

  pieceAt(square) {
    return this.chess.get(square);
  }

  inCheck() {
    return this.chess.inCheck ? this.chess.inCheck() : this.chess.isCheck();
  }

  kingSquare(color) {
    const board = this.chess.board();
    for (const row of board) {
      for (const cell of row) {
        if (cell && cell.type === 'k' && cell.color === color) return cell.square;
      }
    }
    return null;
  }

  tick(now = performance.now()) {
    if (!this.clockRunning || this.isOver) return 'stopped';
    const delta = now - this.lastTick;
    if (delta <= 0) return 'ok';
    const side = this.turn;
    if (!this.timeControl.initial) {
      this.elapsed[side] += delta;
      this.lastTick = now;
      return 'ok';
    }
    const elapsed = delta;
    this.lastTick = now;
    this.clocks[side] = Math.max(0, this.clocks[side] - elapsed);
    if (this.clocks[side] <= 0) {
      this.clockRunning = false;
      this.end(oppositeColor(side), 'timeout');
      return 'flag';
    }
    return 'ok';
  }

  startClock() {
    if (this.isOver) return;
    this.started = true;
    this.clockRunning = true;
    this.lastTick = performance.now();
  }

  pauseClock(now = performance.now()) {
    if (!this.clockRunning) return;
    this.tick(now);
    this.clockRunning = false;
  }

  resumeClock() {
    if (this.isOver || this.clockRunning || !this.started) return;
    this.started = true;
    this.clockRunning = true;
    this.lastTick = performance.now();
  }

  move({ from, to, promotion }, options = {}) {
    if (this.isOver) return null;
    const now = options.now ?? performance.now();
    const clockBefore = this.clocks.w == null ? null : { ...this.clocks };
    const elapsedBefore = { ...this.elapsed };
    if (this.tick(now) === 'flag') return null;
    let move;
    try {
      move = this.chess.move({ from, to, promotion });
    } catch {
      return null;
    }
    if (!move) return null;
    this.redoLog = [];
    this.started = true;
    this.updatedAt = Date.now();
    if (this.timeControl.initial && this.clocks[move.color] != null) {
      this.clocks[move.color] += this.timeControl.increment * 1000;
    }
    // El reloj empieza a contar con la primera pieza movida: hasta entonces tick() no descuenta.
    this.lastTick = now;
    // La instantánea de relojes permite que undo restaure el tiempo exacto anterior.
    this.moveLog.push({ ...move, clocksBefore: clockBefore, elapsedBefore, annotation: null });
    this.clockRunning = !this.isOver;
    return move;
  }

  undo() {
    const entry = this.moveLog[this.moveLog.length - 1];
    const clocksAfter = { ...this.clocks };
    const elapsedAfter = { ...this.elapsed };
    const terminationAfter = this.termination ? { ...this.termination } : null;
    const clockRunningAfter = this.clockRunning;
    const undone = this.chess.undo();
    if (!undone) return null;
    if (entry) {
      this.moveLog.pop();
      this.redoLog.push({
        from: entry.from,
        to: entry.to,
        promotion: entry.promotion,
        entry,
        clocksAfter,
        elapsedAfter,
        terminationAfter,
        clockRunningAfter,
      });
    }
    if (entry?.clocksBefore) this.clocks = { ...entry.clocksBefore };
    if (entry?.elapsedBefore) this.elapsed = { ...entry.elapsedBefore };
    this.termination = null;
    this.updatedAt = Date.now();
    const hasMoves = this.chess.history().length > 0;
    this.started = hasMoves ? this.started : false;
    this.clockRunning = hasMoves && !this.isOver;
    this.lastTick = performance.now();
    this.syncResultHeader();
    return undone;
  }

  /** Rehace la última jugada deshecha; un movimiento nuevo limpia esta pila. */
  redo() {
    if (this.isOver || !this.redoLog.length) return null;
    const saved = this.redoLog.pop();
    let move;
    try {
      move = this.chess.move({
        from: saved.from,
        to: saved.to,
        promotion: saved.promotion,
      });
    } catch {
      move = null;
    }
    if (!move) {
      this.redoLog.push(saved);
      return null;
    }
    if (saved.entry) this.moveLog.push(saved.entry);
    this.clocks = { ...saved.clocksAfter };
    this.elapsed = { ...saved.elapsedAfter };
    this.termination = saved.terminationAfter ? { ...saved.terminationAfter } : null;
    this.started = true;
    this.clockRunning = Boolean(saved.clockRunningAfter) && !this.isOver;
    this.lastTick = performance.now();
    this.updatedAt = Date.now();
    this.syncResultHeader();
    return move;
  }

  /** Indica si la posición inicial de esta partida permite optar a la Partida Brillante. */
  isDiamondStartEligible() {
    return this.chess960 || isStandardStartFen(this.startFen);
  }

  /** Al volver a la posición inicial se considera una partida nueva y se recupera la Partida Brillante. */
  restoreDiamondAtStart() {
    if (this.mode === 'analysis' || this.ply !== 0 || !this.isDiamondStartEligible()) return false;
    if (this.diamond && !this.diamondLossReason) return false;
    this.diamond = true;
    this.diamondLossReason = '';
    this.updatedAt = Date.now();
    return true;
  }

  /** Registra el nivel máximo de comentarios usado; no disminuye al bajar el nivel. */
  noteCommentaryLevel(level) {
    const normalized = normalizeCommentaryLevel(level);
    if (commentaryLevelRank(normalized) <= commentaryLevelRank(this.commentaryMax)) return false;
    this.commentaryMax = normalized;
    this.updatedAt = Date.now();
    return true;
  }

  /** Pierde la insignia Partida Brillante en cuanto se usa una ayuda; no se recupera en la misma partida. */
  breakDiamond(reason = 'other') {
    if (!this.diamond) return false;
    this.diamond = false;
    this.diamondLossReason = String(reason || 'other');
    this.updatedAt = Date.now();
    return true;
  }

  end(winner, reason = 'resignation') {
    if (this.isOver) return;
    this.termination = {
      winner: winner === 'draw' ? null : winner,
      reason,
      result: winner === 'draw' ? 'draw' : winner,
    };
    this.clockRunning = false;
    this.updatedAt = Date.now();
    this.syncResultHeader();
  }

  resign(color = this.turn) {
    this.end(oppositeColor(color), 'resignation');
  }

  get result() {
    if (this.termination) {
      return {
        winner: this.termination.winner,
        reason: this.termination.reason,
        pgn: RESULT_TEXT[this.termination.result] ?? '*',
        over: true,
      };
    }
    if (this.chess.isCheckmate()) {
      const winner = oppositeColor(this.chess.turn());
      return { winner, reason: 'checkmate', pgn: RESULT_TEXT[winner], over: true };
    }
    if (this.chess.isStalemate()) return { winner: null, reason: 'stalemate', pgn: RESULT_TEXT.draw, over: true };
    if (this.chess.isInsufficientMaterial()) return { winner: null, reason: 'insufficient', pgn: RESULT_TEXT.draw, over: true };
    if (this.chess.isThreefoldRepetition()) return { winner: null, reason: 'repetition', pgn: RESULT_TEXT.draw, over: true };
    if (this.chess.isDrawByFiftyMoves?.()) return { winner: null, reason: 'fifty', pgn: RESULT_TEXT.draw, over: true };
    if (this.chess.isDraw()) return { winner: null, reason: 'draw', pgn: RESULT_TEXT.draw, over: true };
    return { winner: null, reason: 'ongoing', pgn: '*', over: false };
  }

  get isOver() {
    return this.result.over;
  }

  syncResultHeader() {
    this.chess.setHeader('Result', this.result.pgn);
  }

  annotateLast(text, meta = {}) {
    if (!this.moveLog.length) return;
    const entry = this.moveLog[this.moveLog.length - 1];
    entry.annotation = { text, ...meta };
    if (text && this.mode === 'tutorial') this.chess.setComment(text);
    const ply = this.ply - 1;
    const existing = this.coachEntries.find((item) => item.ply === ply);
    if (existing) Object.assign(existing, { text, ...meta });
    else this.coachEntries.push({ ply, san: entry.san, color: entry.color, text, ...meta });
    this.coachEntries.sort((a, b) => a.ply - b.ply);
    this.updatedAt = Date.now();
  }

  setCoachEntry(ply, data) {
    const existing = this.coachEntries.find((item) => item.ply === ply);
    if (existing) Object.assign(existing, data);
    else {
      const move = this.moveLog[ply];
      if (move) this.coachEntries.push({ ply, san: move.san, color: move.color, ...data });
    }
    this.coachEntries.sort((a, b) => a.ply - b.ply);
  }

  getCoachEntry(ply) {
    return this.coachEntries.find((item) => item.ply === ply) ?? null;
  }

  toPgn(options = {}) {
    this.syncResultHeader();
    return this.chess.pgn({ maxWidth: options.maxWidth ?? 88, newline: '\n' });
  }

  /** Texto portátil para copiar y recuperar la partida; excluye la Partida Brillante. */
  toShareText(options = {}) {
    return buildGameShareText(this.toRecord(), options);
  }

  toRecord(options = {}) {
    const headers = this.getHeaders();
    const detected = this.chess960 ? null : detectOpening(this.chess.history());
    const title = String(this.title ?? '').trim();
    return {
      schema: 1,
      id: this.id,
      title,
      customTitle: Boolean(title),
      createdAt: this.createdAt,
      updatedAt: Date.now(),
      pgn: this.toPgn(),
      chess960: Boolean(this.chess960),
      startFen: this.startFen,
      mode: this.mode,
      levelId: this.levelId,
      playerColor: this.playerColor,
      tutorProfile: this.tutorProfile,
      rivalId: this.rivalId,
      commentaryMax: this.commentaryMax,
      timeControl: this.timeControl,
      clocks: this.clocks.w == null ? null : { ...this.clocks },
      elapsed: { ...this.elapsed },
      coachEntries: this.coachEntries,
      termination: this.termination,
      diamond: Boolean(this.diamond),
      diamondLossReason: this.diamondLossReason || '',
      result: this.result.pgn,
      moves: this.ply,
      white: headers.White ?? '',
      black: headers.Black ?? '',
      opening: detected ? { eco: detected.eco, name: detected.name, moves: detected.moves } : null,
      autoSaved: Boolean(options.autoSaved),
      durationSeconds: options.durationSeconds ?? null,
    };
  }

  getCaptured() {
    const captured = { w: [], b: [] };
    for (const move of this.moveLog) {
      if (move.captured) captured[move.color].push(move.captured);
    }
    const order = { q: 0, r: 1, b: 2, n: 3, p: 4 };
    captured.w.sort((a, b) => order[a] - order[b]);
    captured.b.sort((a, b) => order[a] - order[b]);
    return captured;
  }

  getMaterial() {
    let white = 0;
    let black = 0;
    for (const row of this.chess.board()) {
      for (const cell of row) {
        if (!cell || cell.type === 'k') continue;
        if (cell.color === 'w') white += PIECE_VALUES[cell.type];
        else black += PIECE_VALUES[cell.type];
      }
    }
    return { w: white, b: black, diff: white - black };
  }

  getHeaders() {
    return this.chess.getHeaders();
  }
}

function normalizeTimeControl(value) {
  if (!value) return getTimeControl('none');
  if (typeof value === 'string') return getTimeControl(value);
  if (value.initial == null) return { id: 'none', label: t('time.none'), initial: null, increment: value.increment ?? 0 };
  return {
    id: value.id ?? `${value.initial}-${value.increment ?? 0}`,
    label: value.label ?? `${Math.round(value.initial / 60)} + ${value.increment ?? 0}`,
    initial: value.initial,
    increment: value.increment ?? 0,
  };
}

function formatPgnDate(timestamp) {
  const date = new Date(timestamp);
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
}

function inferTermination(chess, resultHeader) {
  if (chess.isCheckmate()) {
    return {
      winner: oppositeColor(chess.turn()),
      reason: 'checkmate',
      result: oppositeColor(chess.turn()),
    };
  }
  if (resultHeader === '1/2-1/2') return { winner: null, reason: 'draw', result: 'draw' };
  if (resultHeader === '1-0') return { winner: 'w', reason: 'unknown', result: 'w' };
  if (resultHeader === '0-1') return { winner: 'b', reason: 'unknown', result: 'b' };
  return null;
}

function cloneEntries(entries) {
  return entries.map((entry) => ({ ...entry }));
}

