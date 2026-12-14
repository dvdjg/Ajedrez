/**
 * @file src/core/util.js
 * @summary Utilidades puras de casillas, piezas, evaluación, fechas, descargas, portapapeles y timing.
 * @requires Navegador moderno; algunas funciones requieren Clipboard API o DOM.
 * @usedBy Prácticamente todo el proyecto.
 * @see docs/REFERENCIA_CODIGO.md
 */

export const PIECE_NAMES = {
  p: 'peón',
  n: 'caballo',
  b: 'alfil',
  r: 'torre',
  q: 'dama',
  k: 'rey',
};

export const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

export const COLOR_NAMES = { w: 'blancas', b: 'negras' };
export const COLOR_NAMES_SINGULAR = { w: 'blanco', b: 'negro' };

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function oppositeColor(color) {
  return color === 'w' ? 'b' : 'w';
}

export function uciToMove(uci) {
  if (!uci || uci === '(none)' || uci === '0000' || uci.length < 4) return null;
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length > 4 ? uci[4] : undefined,
  };
}

export function squareToCoords(square) {
  return { file: FILES.indexOf(square[0]), rank: 8 - Number(square[1]) };
}

export function coordsToSquare(file, rank) {
  return `${FILES[file]}${8 - rank}`;
}

export function uid(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatDate(value, withTime = false) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const options = { day: '2-digit', month: 'short', year: 'numeric' };
  if (withTime) options.hour = '2-digit', options.minute = '2-digit';
  return new Intl.DateTimeFormat(document.documentElement.lang || 'es-ES', options).format(date);
}

export function formatDuration(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return '∞';
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}′${String(secs).padStart(2, '0')}″`;
}

export function formatClock(ms, showTenths = false) {
  const safe = Math.max(0, ms ?? 0);
  const totalSeconds = safe / 1000;
  if (showTenths && totalSeconds < 20) {
    const secs = Math.floor(totalSeconds);
    const tenths = Math.floor((totalSeconds - secs) * 10);
    return `0:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function hashString(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function seededPick(list, seed) {
  if (!list.length) return null;
  const index = hashString(String(seed)) % list.length;
  return list[index];
}

export function randomChoice(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export function debounce(fn, wait = 180) {
  let timer = null;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
}

export function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function downloadText(filename, text, type = 'application/x-chess-pgn') {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  return ok;
}

export function evaluationToPercent(scoreCp) {
  const clamped = clamp(scoreCp ?? 0, -1200, 1200);
  return 1 / (1 + Math.exp(-clamped / 320));
}

export function scoreToWhiteCp(info, turn) {
  if (!info) return 0;
  const sign = turn === 'w' ? 1 : -1;
  if (Number.isFinite(info.mate)) {
    const magnitude = Math.max(1, Math.abs(info.mate));
    return (100000 - magnitude * 100) * (info.mate > 0 ? 1 : -1) * sign;
  }
  return (info.cp ?? 0) * sign;
}

export function formatEvaluation(info, turn = 'w', { compact = false } = {}) {
  if (!info) return '—';
  if (Number.isFinite(info.mate)) {
    const mateIn = Math.abs(info.mate) * (info.mate > 0 ? 1 : -1) * (turn === 'w' ? 1 : -1);
    return mateIn > 0 ? `M${Math.abs(info.mate)}` : `-M${Math.abs(info.mate)}`;
  }
  const cp = (info.cp ?? 0) * (turn === 'w' ? 1 : -1) / 100;
  if (compact && Math.abs(cp) < 0.05) return '0.0';
  return `${cp >= 0 ? '+' : ''}${cp.toFixed(Math.abs(cp) < 1 ? 2 : 1)}`;
}

export function formatEvaluationWhite(info) {
  if (!info) return '—';
  if (Number.isFinite(info.mate)) {
    return info.mate > 0 ? `M${info.mate}` : `-M${Math.abs(info.mate)}`;
  }
  const pawns = (info.cp ?? 0) / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(Math.abs(pawns) >= 10 ? 0 : 2)}`;
}

export function plural(count, singular, pluralForm) {
  return count === 1 ? singular : pluralForm;
}

export function moveNumberLabel(ply) {
  return Math.floor(ply / 2) + 1;
}

export function isEditableTarget(target) {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}
