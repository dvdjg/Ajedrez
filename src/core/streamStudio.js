/**
 * @file src/core/streamStudio.js
 * @summary Estado puro del Modo emisión: pizarra, jugadas fantasma, escenas, encuestas, preferencias y enlaces.
 * @requires chess.js y localStorage/crypto opcionales.
 * @usedBy StreamView, StreamStage, BroadcastView, RemoteView, streamSync y tests.
 * @see docs/REFERENCIA_CODIGO.md y docs/ROADMAP_EMISION.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { WOOD_GRAINS, WOOD_TEXTURES } from './settings.js';

export const STREAM_LIVE_KEY = 'ajedrez.stream.live.v1';
export const STREAM_SCENES_KEY = 'ajedrez.stream.scenes.v1';
export const STREAM_PREFS_KEY = 'ajedrez.stream.prefs.v1';
export const STREAM_ROOM_KEY = 'ajedrez.stream.room.v1';
export const STREAM_CHANNEL = 'ajedrez-stream-live';
export const STREAM_EVENT_KEY = 'ajedrez.stream.event.v1';
export const STANDARD_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const STREAM_COLORS = ['#e3c56b', '#ff6464', '#57a7ff', '#52d69a', '#c08cff', '#ffffff'];
export const STREAM_ASPECTS = ['board', '16:9', '9:16'];
export const STREAM_BACKGROUNDS = ['transparent', 'dark', 'light'];
export const STREAM_TOOLS = ['hand', 'arrow', 'line', 'circle', 'box', 'pen', 'text', 'eraser', 'ghost'];
export const STREAM_EFFECTS = [
  { id: 'explosion', icon: 'burst', labelKey: 'stream.effectExplosion', sound: 'streamExplosion' },
  { id: 'confetti', icon: 'sparkles', labelKey: 'stream.effectConfetti', sound: 'streamSparkle' },
  { id: 'lightning', icon: 'zap', labelKey: 'stream.effectLightning', sound: 'streamZap' },
  { id: 'glow', icon: 'sun', labelKey: 'stream.effectGlow', sound: 'streamChime' },
  { id: 'smoke', icon: 'cloud', labelKey: 'stream.effectSmoke', sound: 'streamWhoosh' },
  { id: 'brilliant', icon: 'star', labelKey: 'stream.effectBrilliant', textKey: 'stream.stampBrilliant', sound: 'streamStamp' },
  { id: 'blunder', icon: 'alert', labelKey: 'stream.effectBlunder', textKey: 'stream.stampBlunder', sound: 'streamStamp' },
  { id: 'mate', icon: 'crown', labelKey: 'stream.effectMate', textKey: 'stream.stampMate', sound: 'streamStamp' },
];
export const EFFECT_DURATIONS = { short: 650, normal: 1150, long: 1900 };
export const EFFECT_INTENSITIES = { soft: 1, normal: 2, strong: 3 };
export const DEFAULT_STREAM_PREFS = { effectDuration: 'normal', effectIntensity: 'normal', effectSound: true };
const PIECE_SETS = ['merida', 'cburnett', 'chessnut', 'rhosgfx', 'firi', 'spatial', 'kiwen-suwi', 'mpchess'];
const WOOD_IDS = WOOD_TEXTURES.map((wood) => wood.id);
const DEFAULT_BOARD = { pieceSet: 'merida', light: '#ebecd0', dark: '#779556', accent: '#e3c56b', label: '#1f2b22', woodLight: 'none', woodDark: 'none', woodGrain: 'horizontal' };
const DEFAULT_STAGE = {
  aspect: 'board',
  background: 'transparent',
  accent: '#e3c56b',
  title: '',
  caption: '',
  logo: '',
  showBrand: true,
  showCoords: true,
};
const SQUARE_RE = /^[a-h][1-8]$/;
const COLOR_RE = /^#[0-9a-f]{3,8}$/i;
const ROOM_RE = /^[a-z0-9]{4,24}$/i;

function clip(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

function color(value, fallback = '#e3c56b') {
  return COLOR_RE.test(String(value ?? '')) ? String(value) : fallback;
}

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function validFen(fen) {
  try {
    const chess = new Chess();
    chess.load(String(fen ?? '').trim());
    return chess.fen();
  } catch {
    return '';
  }
}

function readStorage(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null');
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function normalizeMove(value) {
  if (!value || typeof value !== 'object') return null;
  if (!SQUARE_RE.test(value.from) || !SQUARE_RE.test(value.to)) return null;
  return {
    from: value.from,
    to: value.to,
    promotion: ['q', 'r', 'b', 'n'].includes(value.promotion) ? value.promotion : '',
    san: clip(value.san, 12),
  };
}

const FILES = 'abcdefgh';
const MAX_ARROWS = 60;
const MAX_SHAPES = 80;
const MAX_STROKE_POINTS = 320;

function roundCoord(value) {
  return Math.round(value * 1000) / 1000;
}

function clampCoord(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.min(8, Math.max(0, number));
}

function centerOfSquare(square) {
  if (!SQUARE_RE.test(square)) return null;
  return { x: FILES.indexOf(square[0]) + 0.5, y: 8 - Number(square[1]) + 0.5 };
}

function squareAtPoint(x, y) {
  const file = Math.min(7, Math.max(0, Math.floor(clampCoord(x))));
  const row = Math.min(7, Math.max(0, Math.floor(clampCoord(y))));
  return `${FILES[file]}${8 - row}`;
}

function hasPointCoords(item) {
  return ['x1', 'y1', 'x2', 'y2'].every((key) => Number.isFinite(Number(item?.[key])));
}

function normalizeArrows(list) {
  if (!Array.isArray(list)) return [];
  const arrows = [];
  for (const item of list.slice(0, MAX_ARROWS)) {
    if (!item || typeof item !== 'object') continue;
    let from = SQUARE_RE.test(item.from) ? item.from : '';
    let to = SQUARE_RE.test(item.to) ? item.to : '';
    let x1;
    let y1;
    let x2;
    let y2;
    if (hasPointCoords(item)) {
      x1 = clampCoord(item.x1);
      y1 = clampCoord(item.y1);
      x2 = clampCoord(item.x2);
      y2 = clampCoord(item.y2);
      if (!from) from = squareAtPoint(x1, y1);
      if (!to) to = squareAtPoint(x2, y2);
    } else if (from && to) {
      const a = centerOfSquare(from);
      const z = centerOfSquare(to);
      x1 = a.x;
      y1 = a.y;
      x2 = z.x;
      y2 = z.y;
    } else {
      continue;
    }
    if (Math.hypot(x2 - x1, y2 - y1) < 0.08) continue;
    arrows.push({
      id: clip(item.id, 40) || uid('arrow'),
      from,
      to,
      x1: roundCoord(x1),
      y1: roundCoord(y1),
      x2: roundCoord(x2),
      y2: roundCoord(y2),
      color: color(item.color),
      width: Math.min(0.24, Math.max(0.04, Number(item.width) || 0.09)),
      opacity: Math.min(1, Math.max(0.2, Number(item.opacity) || 0.68)),
      dashed: Boolean(item.dashed),
    });
  }
  return arrows;
}

function normalizeShapes(list) {
  if (!Array.isArray(list)) return [];
  const shapes = [];
  for (const item of list.slice(0, MAX_SHAPES)) {
    if (!item || typeof item !== 'object') continue;
    const kind = item.kind;
    if (!['circle', 'box', 'line', 'text', 'stroke'].includes(kind)) continue;
    const id = clip(item.id, 40) || uid('shape');
    const shapeColor = color(item.color);
    const opacity = Math.min(1, Math.max(0.2, Number(item.opacity) || 0.82));
    const width = Math.min(0.16, Math.max(0.03, Number(item.width) || 0.065));

    if (kind === 'stroke') {
      const rawPoints = Array.isArray(item.points) ? item.points : [];
      const points = rawPoints.slice(0, MAX_STROKE_POINTS)
        .map((point) => {
          const x = Number(point?.x);
          const y = Number(point?.y);
          if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
          return { x: roundCoord(clampCoord(x)), y: roundCoord(clampCoord(y)) };
        })
        .filter(Boolean);
      if (points.length < 2) continue;
      const square = SQUARE_RE.test(item.square) ? item.square : squareAtPoint(points[0].x, points[0].y);
      const first = points[0];
      const last = points[points.length - 1];
      shapes.push({
        id,
        kind,
        square,
        points,
        x1: first.x,
        y1: first.y,
        x2: last.x,
        y2: last.y,
        color: shapeColor,
        opacity,
        width: Math.min(0.12, Math.max(0.02, width * 0.85)),
      });
      continue;
    }

    if (kind === 'text') {
      let x1;
      let y1;
      if (Number.isFinite(Number(item.x1)) && Number.isFinite(Number(item.y1))) {
        x1 = clampCoord(item.x1);
        y1 = clampCoord(item.y1);
      } else if (SQUARE_RE.test(item.square)) {
        const center = centerOfSquare(item.square);
        x1 = center.x;
        y1 = center.y;
      } else {
        continue;
      }
      const text = clip(item.text, 80);
      if (!text) continue;
      const square = SQUARE_RE.test(item.square) ? item.square : squareAtPoint(x1, y1);
      shapes.push({
        id,
        kind,
        square,
        x1: roundCoord(x1),
        y1: roundCoord(y1),
        text,
        color: shapeColor,
        opacity,
        width,
      });
      continue;
    }

    const square = SQUARE_RE.test(item.square) ? item.square : '';
    const targetSquare = SQUARE_RE.test(item.to) ? item.to : '';
    let x1;
    let y1;
    let x2;
    let y2;
    if (hasPointCoords(item)) {
      x1 = clampCoord(item.x1);
      y1 = clampCoord(item.y1);
      x2 = clampCoord(item.x2);
      y2 = clampCoord(item.y2);
    } else if (square) {
      const center = centerOfSquare(square);
      if (kind === 'line') {
        if (!targetSquare) continue;
        const target = centerOfSquare(targetSquare);
        x1 = center.x;
        y1 = center.y;
        x2 = target.x;
        y2 = target.y;
      } else {
        x1 = center.x - 0.38;
        y1 = center.y - 0.38;
        x2 = center.x + 0.38;
        y2 = center.y + 0.38;
      }
    } else {
      continue;
    }
    if (kind === 'line') {
      if (Math.hypot(x2 - x1, y2 - y1) < 0.08) continue;
    } else {
      if (x1 > x2) [x1, x2] = [x2, x1];
      if (y1 > y2) [y1, y2] = [y2, y1];
      if (Math.max(x2 - x1, y2 - y1) < 0.08) continue;
    }
    const normalizedSquare = square || squareAtPoint(x1, y1);
    const shape = {
      id,
      kind,
      square: normalizedSquare,
      x1: roundCoord(x1),
      y1: roundCoord(y1),
      x2: roundCoord(x2),
      y2: roundCoord(y2),
      color: shapeColor,
      opacity,
      width,
    };
    if (kind === 'line') {
      shape.to = targetSquare || squareAtPoint(x2, y2);
      shape.dashed = item.dashed !== false;
    }
    shapes.push(shape);
  }
  return shapes;
}

function normalizeGhostMoves(baseFen, list) {
  const chess = new Chess();
  chess.load(baseFen);
  const moves = [];
  for (const item of Array.isArray(list) ? list.slice(0, 60) : []) {
    const move = normalizeMove(item);
    if (!move) break;
    try {
      const applied = chess.move({ from: move.from, to: move.to, promotion: move.promotion || undefined });
      if (!applied) break;
      moves.push({ ...move, promotion: applied.promotion ?? '', san: applied.san });
    } catch {
      break;
    }
  }
  return moves;
}

function normalizeStage(value) {
  const stage = { ...DEFAULT_STAGE, ...(value && typeof value === 'object' ? value : {}) };
  const logo = typeof stage.logo === 'string' && stage.logo.startsWith('data:image/') && stage.logo.length <= 400000 ? stage.logo : '';
  return {
    aspect: STREAM_ASPECTS.includes(stage.aspect) ? stage.aspect : 'board',
    background: STREAM_BACKGROUNDS.includes(stage.background) ? stage.background : 'transparent',
    accent: color(stage.accent),
    title: clip(stage.title, 80),
    caption: clip(stage.caption, 180),
    logo,
    showBrand: stage.showBrand !== false,
    showCoords: stage.showCoords !== false,
  };
}

function normalizeBoard(value) {
  const board = { ...DEFAULT_BOARD, ...(value && typeof value === 'object' ? value : {}) };
  return {
    pieceSet: PIECE_SETS.includes(board.pieceSet) ? board.pieceSet : DEFAULT_BOARD.pieceSet,
    light: color(board.light, DEFAULT_BOARD.light),
    dark: color(board.dark, DEFAULT_BOARD.dark),
    accent: color(board.accent, DEFAULT_BOARD.accent),
    label: color(board.label, DEFAULT_BOARD.label),
    woodLight: WOOD_IDS.includes(board.woodLight) ? board.woodLight : 'none',
    woodDark: WOOD_IDS.includes(board.woodDark) ? board.woodDark : 'none',
    woodGrain: WOOD_GRAINS.includes(board.woodGrain) ? board.woodGrain : 'horizontal',
  };
}

function normalizePoll(value) {
  const poll = value && typeof value === 'object' ? value : {};
  const options = [];
  for (const [index, item] of (Array.isArray(poll.options) ? poll.options : []).slice(0, 4).entries()) {
    const label = clip(item?.label, 50);
    if (!label) continue;
    const votes = Math.max(0, Math.min(999999, Math.floor(Number(item?.votes) || 0)));
    options.push({ id: `opt-${index}`, label, votes });
  }
  return {
    visible: Boolean(poll.visible) && options.length > 0,
    question: clip(poll.question, 140),
    options,
  };
}

function normalizeChat(value) {
  const chat = value && typeof value === 'object' ? value : {};
  const channel = clip(chat.channel, 40).replace(/^#/, '').toLowerCase().replace(/[^a-z0-9_]/g, '');
  return { enabled: Boolean(chat.enabled) && Boolean(channel), channel };
}

function normalizeEffect(value) {
  if (!value || typeof value !== 'object') return null;
  const def = STREAM_EFFECTS.find((item) => item.id === value.type);
  if (!def) return null;
  return {
    id: clip(value.id, 60) || uid('fx'),
    type: def.id,
    square: SQUARE_RE.test(value.square) ? value.square : 'e4',
    duration: Math.min(5000, Math.max(300, Math.floor(Number(value.duration) || EFFECT_DURATIONS.normal))),
    intensity: Math.min(3, Math.max(1, Math.floor(Number(value.intensity) || 2))),
    sound: value.sound !== false,
    at: Number(value.at) || Date.now(),
  };
}

function normalizeEval(value) {
  if (!value || typeof value !== 'object') return null;
  const fen = validFen(value.fen);
  if (!fen) return null;
  const mateRaw = value.mateForWhite;
  const hasMate = mateRaw != null && Number.isFinite(Number(mateRaw));
  const scoreRaw = value.scoreWhiteCp;
  const hasScore = scoreRaw != null && Number.isFinite(Number(scoreRaw));
  if (!hasMate && !hasScore) return null;
  return {
    fen,
    scoreWhiteCp: hasScore ? Math.max(-100000, Math.min(100000, Number(scoreRaw))) : null,
    mateForWhite: hasMate ? Math.max(-100, Math.min(100, Math.round(Number(mateRaw)))) : null,
    depth: Math.max(0, Math.min(99, Math.floor(Number(value.depth) || 0))),
  };
}

/** Crea un estado de emisión limpio e independiente de cualquier partida. */
export function createLiveState(fen = STANDARD_FEN) {
  return {
    version: 1,
    baseFen: validFen(fen) || STANDARD_FEN,
    orientation: 'w',
    arrows: [],
    shapes: [],
    ghostMoves: [],
    ghostIndex: 0,
    stage: normalizeStage(),
    board: normalizeBoard(),
    poll: normalizePoll(),
    chat: normalizeChat(),
    overlayHidden: false,
    effect: null,
    eval: null,
    updatedAt: Date.now(),
  };
}

/** Normaliza cualquier objeto leído de disco, URL o red para que la vista nunca reciba datos corruptos. */
export function normalizeLiveState(value, fallbackFen = STANDARD_FEN) {
  const raw = value && typeof value === 'object' ? value : {};
  const baseFen = validFen(raw.baseFen) || validFen(fallbackFen) || STANDARD_FEN;
  const ghostMoves = normalizeGhostMoves(baseFen, raw.ghostMoves);
  const index = Math.max(0, Math.min(ghostMoves.length, Math.floor(Number(raw.ghostIndex) || 0)));
  return {
    version: 1,
    baseFen,
    orientation: raw.orientation === 'b' ? 'b' : 'w',
    arrows: normalizeArrows(raw.arrows),
    shapes: normalizeShapes(raw.shapes),
    ghostMoves,
    ghostIndex: raw.ghostIndex == null ? ghostMoves.length : index,
    stage: normalizeStage(raw.stage),
    board: normalizeBoard(raw.board),
    poll: normalizePoll(raw.poll),
    chat: normalizeChat(raw.chat),
    overlayHidden: Boolean(raw.overlayHidden),
    effect: normalizeEffect(raw.effect),
    eval: normalizeEval(raw.eval),
    updatedAt: Number(raw.updatedAt) || Date.now(),
  };
}

/** FEN que deben mostrar el tablero y la emisión tras aplicar las jugadas fantasma hasta el paso actual. */
export function displayFen(state) {
  const chess = new Chess();
  try {
    chess.load(state.baseFen);
    for (const move of state.ghostMoves.slice(0, Math.max(0, Math.min(state.ghostIndex, state.ghostMoves.length)))) {
      chess.move({ from: move.from, to: move.to, promotion: move.promotion || undefined });
    }
    return chess.fen();
  } catch {
    return state.baseFen;
  }
}

/** Añade una jugada fantasma legal desde la posición visible sin modificar ninguna partida oficial. */
export function appendGhostMove(state, payload) {
  const chess = new Chess();
  try {
    chess.load(displayFen(state));
    const move = chess.move({ from: payload.from, to: payload.to, promotion: payload.promotion || undefined });
    if (!move) return null;
    const ghostMoves = [
      ...state.ghostMoves.slice(0, state.ghostIndex),
      { from: move.from, to: move.to, promotion: move.promotion ?? '', san: move.san },
    ];
    return { ...state, ghostMoves, ghostIndex: ghostMoves.length, updatedAt: Date.now() };
  } catch {
    return null;
  }
}

/** Mueve el cursor de reproducción fantasma a otro paso (0 = posición base). */
export function setGhostIndex(state, index) {
  const ghostIndex = Math.max(0, Math.min(state.ghostMoves.length, Math.floor(Number(index) || 0)));
  return { ...state, ghostIndex, updatedAt: Date.now() };
}

export function clearGhost(state) {
  return { ...state, ghostMoves: [], ghostIndex: 0, updatedAt: Date.now() };
}

export function addArrow(state, arrow) {
  const normalized = normalizeArrows([{ ...arrow, id: arrow.id || uid('arrow') }]);
  if (!normalized.length) return state;
  return { ...state, arrows: [...state.arrows, normalized[0]], updatedAt: Date.now() };
}

export function addShape(state, shape) {
  const normalized = normalizeShapes([{ ...shape, id: shape.id || uid('shape') }]);
  if (!normalized.length) return state;
  return { ...state, shapes: [...state.shapes, normalized[0]], updatedAt: Date.now() };
}

function segmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq < 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function pointNearBox(x, y, x1, y1, x2, y2, margin = 0.14) {
  return x >= Math.min(x1, x2) - margin && x <= Math.max(x1, x2) + margin
    && y >= Math.min(y1, y2) - margin && y <= Math.max(y1, y2) + margin;
}

function shapeHitAt(shape, x, y) {
  if (shape.kind === 'stroke') {
    const points = shape.points ?? [];
    const limit = Math.max(0.26, (shape.width ?? 0.06) * 2.5);
    for (let index = 1; index < points.length; index += 1) {
      if (segmentDistance(x, y, points[index - 1].x, points[index - 1].y, points[index].x, points[index].y) <= limit) return true;
    }
    return false;
  }
  if (shape.kind === 'line') {
    const limit = Math.max(0.24, (shape.width ?? 0.07) * 2.5);
    return segmentDistance(x, y, shape.x1, shape.y1, shape.x2, shape.y2) <= limit;
  }
  if (shape.kind === 'text') {
    return Math.abs(x - shape.x1) <= 0.85 && Math.abs(y - shape.y1) <= 0.32;
  }
  return pointNearBox(x, y, shape.x1, shape.y1, shape.x2, shape.y2);
}

export function eraseAnnotationsAt(state, square) {
  if (!SQUARE_RE.test(square)) return state;
  const arrows = state.arrows.filter((arrow) => arrow.from !== square && arrow.to !== square);
  const shapes = state.shapes.filter((shape) => shape.square !== square && shape.to !== square);
  if (arrows.length === state.arrows.length && shapes.length === state.shapes.length) return state;
  return { ...state, arrows, shapes, updatedAt: Date.now() };
}

/** Borra las anotaciones que pasan por un punto libre del tablero (coordenadas 0..8). */
export function eraseAnnotationsAtPoint(state, point) {
  const x = Number(point?.x);
  const y = Number(point?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return state;
  const px = clampCoord(x);
  const py = clampCoord(y);
  const arrows = state.arrows.filter((arrow) => (
    segmentDistance(px, py, arrow.x1, arrow.y1, arrow.x2, arrow.y2) > Math.max(0.24, (arrow.width ?? 0.09) * 2.5)
  ));
  const shapes = state.shapes.filter((shape) => !shapeHitAt(shape, px, py));
  if (arrows.length === state.arrows.length && shapes.length === state.shapes.length) return state;
  return { ...state, arrows, shapes, updatedAt: Date.now() };
}

export function clearAnnotations(state) {
  return { ...state, arrows: [], shapes: [], updatedAt: Date.now() };
}

export function annotationSnapshot(state) {
  return {
    arrows: state.arrows.map((item) => ({ ...item })),
    shapes: state.shapes.map((item) => ({
      ...item,
      ...(Array.isArray(item.points) ? { points: item.points.map((point) => ({ ...point })) } : {}),
    })),
    ghostMoves: state.ghostMoves.map((item) => ({ ...item })),
    ghostIndex: state.ghostIndex,
  };
}

export function restoreAnnotationSnapshot(state, snapshot) {
  const parsed = normalizeLiveState({ ...state, ...(snapshot || {}) }, state.baseFen);
  return { ...state, arrows: parsed.arrows, shapes: parsed.shapes, ghostMoves: parsed.ghostMoves, ghostIndex: parsed.ghostIndex, updatedAt: Date.now() };
}

export function setPoll(state, question, optionLines) {
  const labels = String(optionLines ?? '').split(/[\n,|]/).map((line) => clip(line, 50)).filter(Boolean).slice(0, 4);
  const previous = state.poll?.options ?? [];
  const options = labels.map((label, index) => {
    const old = previous.find((item) => item.label === label) ?? previous[index];
    return { id: `opt-${index}`, label, votes: Math.max(0, Math.floor(Number(old?.votes) || 0)) };
  });
  return {
    ...state,
    poll: normalizePoll({ visible: Boolean(question || labels.length) && Boolean(state.poll?.visible), question: clip(question, 140), options }),
    updatedAt: Date.now(),
  };
}

export function adjustPollVote(state, index, delta = 1) {
  const options = (state.poll?.options ?? []).map((item, itemIndex) => (
    itemIndex === index ? { ...item, votes: Math.max(0, Math.min(999999, item.votes + delta)) } : item
  ));
  return { ...state, poll: normalizePoll({ ...state.poll, options }), updatedAt: Date.now() };
}

export function resetPollVotes(state) {
  const options = (state.poll?.options ?? []).map((item) => ({ ...item, votes: 0 }));
  return { ...state, poll: normalizePoll({ ...state.poll, options }), updatedAt: Date.now() };
}

export function createEffect(type, options = {}) {
  const def = STREAM_EFFECTS.find((item) => item.id === type);
  if (!def) return null;
  return {
    id: uid('fx'),
    type: def.id,
    square: SQUARE_RE.test(options.square) ? options.square : 'e4',
    duration: Math.min(5000, Math.max(300, Math.floor(Number(options.duration) || EFFECT_DURATIONS.normal))),
    intensity: Math.min(3, Math.max(1, Math.floor(Number(options.intensity) || 2))),
    sound: options.sound !== false,
    at: Date.now(),
  };
}

export function effectDefinition(type) {
  return STREAM_EFFECTS.find((item) => item.id === type) || null;
}

export function readRoomFromInput(value) {
  const room = String(value ?? '').trim().toLowerCase();
  return ROOM_RE.test(room) ? room : '';
}

export function createRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('').toLowerCase();
}

export function loadStreamRoom() {
  const stored = readRoomFromInput(readStorage(STREAM_ROOM_KEY, ''));
  if (stored) return stored;
  const room = createRoomCode();
  writeStorage(STREAM_ROOM_KEY, room);
  return room;
}

export function loadStreamPrefs() {
  const stored = readStorage(STREAM_PREFS_KEY, {});
  return {
    effectDuration: stored.effectDuration in EFFECT_DURATIONS ? stored.effectDuration : DEFAULT_STREAM_PREFS.effectDuration,
    effectIntensity: stored.effectIntensity in EFFECT_INTENSITIES ? stored.effectIntensity : DEFAULT_STREAM_PREFS.effectIntensity,
    effectSound: stored.effectSound !== false,
  };
}

export function saveStreamPrefs(prefs) {
  const normalized = {
    effectDuration: prefs?.effectDuration in EFFECT_DURATIONS ? prefs.effectDuration : DEFAULT_STREAM_PREFS.effectDuration,
    effectIntensity: prefs?.effectIntensity in EFFECT_INTENSITIES ? prefs.effectIntensity : DEFAULT_STREAM_PREFS.effectIntensity,
    effectSound: prefs?.effectSound !== false,
  };
  writeStorage(STREAM_PREFS_KEY, normalized);
  return normalized;
}

export function loadLiveState(fallbackFen = STANDARD_FEN) {
  const stored = readStorage(STREAM_LIVE_KEY, null);
  return stored ? normalizeLiveState(stored, fallbackFen) : createLiveState(fallbackFen);
}

export function saveLiveState(state) {
  return writeStorage(STREAM_LIVE_KEY, normalizeLiveState(state));
}

function sceneSnapshot(state) {
  return {
    baseFen: state.baseFen,
    orientation: state.orientation,
    arrows: state.arrows,
    shapes: state.shapes,
    ghostMoves: state.ghostMoves,
    ghostIndex: state.ghostIndex,
    stage: state.stage,
    board: state.board,
    poll: state.poll,
    chat: state.chat,
    eval: state.eval ?? null,
  };
}

export function loadScenes() {
  const stored = readStorage(STREAM_SCENES_KEY, []);
  if (!Array.isArray(stored)) return [];
  return stored.slice(0, 40).filter((scene) => scene && typeof scene === 'object' && scene.id).map((scene) => ({
    id: clip(scene.id, 60),
    name: clip(scene.name, 60) || 'Escena',
    createdAt: Number(scene.createdAt) || Date.now(),
    updatedAt: Number(scene.updatedAt) || Date.now(),
    state: normalizeLiveState(scene.state, STANDARD_FEN),
  }));
}

export function saveScene(state, name, existingId = null) {
  const scenes = loadScenes();
  const cleanName = clip(name, 60);
  if (!cleanName) return null;
  const existing = existingId ? scenes.find((scene) => scene.id === existingId) : null;
  const snapshot = normalizeLiveState({ ...sceneSnapshot(state), updatedAt: Date.now() });
  const scene = {
    id: existing?.id ?? uid('scene'),
    name: cleanName,
    createdAt: existing?.createdAt ?? Date.now(),
    updatedAt: Date.now(),
    state: snapshot,
  };
  const next = existing ? scenes.map((item) => (item.id === existing.id ? scene : item)) : [scene, ...scenes].slice(0, 40);
  if (!writeStorage(STREAM_SCENES_KEY, next)) return null;
  return scene;
}

export function deleteScene(id) {
  const scenes = loadScenes().filter((scene) => scene.id !== id);
  writeStorage(STREAM_SCENES_KEY, scenes);
  return scenes;
}

export function sceneToState(scene, fallbackFen = STANDARD_FEN) {
  if (!scene?.state) return createLiveState(fallbackFen);
  return normalizeLiveState({ ...scene.state, effect: null, overlayHidden: false, updatedAt: Date.now() }, fallbackFen);
}

function base64UrlEncode(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(value) {
  const base64 = String(value).replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeSceneParam(state) {
  return base64UrlEncode(JSON.stringify(sceneSnapshot(normalizeLiveState(state))));
}

export function decodeSceneParam(value) {
  if (!value) return null;
  try {
    return normalizeLiveState(JSON.parse(base64UrlDecode(value)));
  } catch {
    return null;
  }
}

export function buildStreamUrl(baseHref, params = {}) {
  const url = new URL(baseHref);
  url.hash = '';
  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === '') url.searchParams.delete(key);
    else url.searchParams.set(key, String(value));
  }
  return url.toString();
}
