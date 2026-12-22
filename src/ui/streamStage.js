/**
 * @file src/ui/streamStage.js
 * @summary Escenario compartido del Modo emisión y la fuente OBS: tablero, anotaciones, marca, encuesta y chat.
 * @requires ChessBoard, streamStudio, streamEffects, i18n y DOM.
 * @usedBy StreamView y BroadcastView.
 * @see docs/REFERENCIA_CODIGO.md y docs/ROADMAP_EMISION.md
 */

import { t } from '../core/i18n/index.js';
import { STREAM_ASPECTS, displayFen } from '../core/streamStudio.js';
import { ChessBoard } from './board.js';
import { applyBoardWood } from './render.js';
import { clearStreamEffects, playStreamEffect } from './streamEffects.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const FILES = 'abcdefgh';

function svgEl(name, attrs = {}) {
  const el = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) {
    if (value != null) el.setAttribute(key, String(value));
  }
  return el;
}

function gridPosition(square, orientation) {
  const file = FILES.indexOf(String(square ?? '')[0]);
  const rank = Number(String(square ?? '')[1]);
  if (file < 0 || !Number.isFinite(rank)) return { col: 3.5, row: 4.5 };
  const rowFromTop = 8 - rank;
  if (orientation === 'b') return { col: 7 - file + 0.5, row: 7 - rowFromTop + 0.5 };
  return { col: file + 0.5, row: rowFromTop + 0.5 };
}

function viewPoint(x, y, orientation) {
  const px = Number(x);
  const py = Number(y);
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
  return orientation === 'b' ? { x: 8 - px, y: 8 - py } : { x: px, y: py };
}

function itemPoint(item, fallbackSquare, orientation, xKey = 'x1', yKey = 'y1') {
  if (Number.isFinite(Number(item?.[xKey])) && Number.isFinite(Number(item?.[yKey]))) {
    return viewPoint(item[xKey], item[yKey], orientation);
  }
  return gridPosition(fallbackSquare, orientation);
}

function svgPoint(point) {
  return `${Math.round(point.x * 1000) / 1000},${Math.round(point.y * 1000) / 1000}`;
}

/** Dibuja flechas, formas, trazos libres y textos en las capas indicadas (tablero activo o fuente OBS). */
export function renderStreamAnnotations({ svg, textLayer, state }) {
  if (!svg || !textLayer || !state) return;
  svg.replaceChildren();
  textLayer.replaceChildren();
  const orientation = state.orientation === 'b' ? 'b' : 'w';
  for (const arrow of state.arrows || []) {
    const from = itemPoint(arrow, arrow.from, orientation, 'x1', 'y1');
    const to = itemPoint(arrow, arrow.to, orientation, 'x2', 'y2');
    if (!from || !to) continue;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    if (length < 0.12) continue;
    const ux = dx / length;
    const uy = dy / length;
    const margin = Math.min(0.24, length * 0.18);
    const head = Math.min(0.26, length * 0.35);
    const headWidth = Math.min(0.18, head * 0.7);
    const startX = from.x + ux * margin;
    const startY = from.y + uy * margin;
    const endX = to.x - ux * margin;
    const endY = to.y - uy * margin;
    const baseX = endX - ux * head;
    const baseY = endY - uy * head;
    const line = svgEl('line', {
      x1: startX, y1: startY, x2: baseX, y2: baseY,
      stroke: arrow.color, 'stroke-width': arrow.width, 'stroke-linecap': 'round', opacity: arrow.opacity,
      ...(arrow.dashed ? { 'stroke-dasharray': '0.16 0.11' } : {}),
    });
    const polygon = svgEl('polygon', {
      points: `${endX},${endY} ${baseX - uy * headWidth},${baseY + ux * headWidth} ${baseX + uy * headWidth},${baseY - ux * headWidth}`,
      fill: arrow.color, opacity: arrow.opacity,
    });
    svg.append(line, polygon);
  }
  for (const shape of state.shapes || []) {
    if (shape.kind === 'circle') {
      const a = itemPoint(shape, shape.square, orientation);
      const b = itemPoint(shape, shape.square, orientation, 'x2', 'y2');
      if (!a || !b) continue;
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const rx = Math.abs(b.x - a.x) / 2;
      const ry = Math.abs(b.y - a.y) / 2;
      if (rx < 0.04 || ry < 0.04) continue;
      svg.append(svgEl('ellipse', {
        cx, cy, rx, ry, fill: shape.color, 'fill-opacity': 0.12,
        stroke: shape.color, 'stroke-width': shape.width, opacity: shape.opacity,
      }));
    } else if (shape.kind === 'box') {
      const a = itemPoint(shape, shape.square, orientation);
      const b = itemPoint(shape, shape.square, orientation, 'x2', 'y2');
      if (!a || !b) continue;
      const x = Math.min(a.x, b.x);
      const y = Math.min(a.y, b.y);
      const width = Math.abs(b.x - a.x);
      const height = Math.abs(b.y - a.y);
      if (width < 0.04 || height < 0.04) continue;
      svg.append(svgEl('rect', {
        x, y, width, height, rx: Math.min(0.1, Math.min(width, height) * 0.18),
        fill: shape.color, 'fill-opacity': 0.1, stroke: shape.color, 'stroke-width': shape.width, opacity: shape.opacity,
      }));
    } else if (shape.kind === 'line') {
      const a = itemPoint(shape, shape.square, orientation);
      const b = itemPoint(shape, shape.to, orientation, 'x2', 'y2');
      if (!a || !b) continue;
      svg.append(svgEl('line', {
        x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: shape.color,
        'stroke-width': shape.width, 'stroke-linecap': 'round', 'stroke-dasharray': '0.16 0.12', opacity: shape.opacity,
      }));
    } else if (shape.kind === 'stroke') {
      const points = (shape.points ?? [])
        .map((point) => viewPoint(point.x, point.y, orientation))
        .filter(Boolean);
      if (points.length < 2) continue;
      svg.append(svgEl('polyline', {
        points: points.map(svgPoint).join(' '),
        fill: 'none',
        stroke: shape.color,
        'stroke-width': shape.width,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        opacity: shape.opacity,
      }));
    } else if (shape.kind === 'text') {
      const point = itemPoint(shape, shape.square, orientation);
      if (!point) continue;
      const label = document.createElement('span');
      label.className = 'stream-text-mark';
      label.textContent = shape.text;
      label.style.left = `${(point.x / 8) * 100}%`;
      label.style.top = `${(point.y / 8) * 100}%`;
      label.style.color = shape.color;
      label.style.opacity = String(shape.opacity);
      textLayer.append(label);
    }
  }
}

/** Escenario visual reutilizable: tablero no interactivo + capas de pizarra, marca, encuesta y chat. */
export class StreamStage {
  constructor(container, { state, mode = 'studio' } = {}) {
    this.container = container;
    this.mode = mode;
    this.root = document.createElement('div');
    this.root.className = `stream-stage stream-stage-${mode}`;
    this.root.dataset.aspect = 'board';
    this.root.dataset.background = 'transparent';
    this.root.innerHTML = `
      <div class="stream-brand" data-stream-brand>
        <img class="stream-logo" alt="" hidden>
        <div class="stream-brand-text"><strong></strong><span></span></div>
      </div>
      <div class="stream-board-wrap">
        <div class="stream-board"></div>
      </div>
      <div class="stream-lower-third" hidden><strong></strong></div>
      <div class="stream-poll" hidden></div>
      <div class="stream-chat" hidden></div>
      <div class="stream-waiting" hidden></div>
    `;
    container.append(this.root);
    this.brandEl = this.root.querySelector('[data-stream-brand]');
    this.logoEl = this.root.querySelector('.stream-logo');
    this.brandTitle = this.root.querySelector('.stream-brand-text strong');
    this.brandSubtitle = this.root.querySelector('.stream-brand-text span');
    this.captionEl = this.root.querySelector('.stream-lower-third');
    this.pollEl = this.root.querySelector('.stream-poll');
    this.chatEl = this.root.querySelector('.stream-chat');
    this.waitingEl = this.root.querySelector('.stream-waiting');
    const boardHost = this.root.querySelector('.stream-board');
    const initial = state || {};
    this.board = new ChessBoard(boardHost, {
      interactive: false,
      fen: initial.baseFen || undefined,
      orientation: initial.orientation === 'b' ? 'b' : 'w',
      pieceSet: initial.board?.pieceSet || 'merida',
      showCoordinates: initial.stage?.showCoords !== false,
      animate: false,
    });
    this.overlay = document.createElement('div');
    this.overlay.className = 'stream-annotations';
    this.svg = svgEl('svg', { class: 'stream-ann-svg', viewBox: '0 0 8 8', 'aria-hidden': 'true', preserveAspectRatio: 'none' });
    this.textLayer = document.createElement('div');
    this.textLayer.className = 'stream-text-layer';
    this.effectsLayer = document.createElement('div');
    this.effectsLayer.className = 'stream-effects-layer';
    this.overlay.append(this.svg, this.textLayer, this.effectsLayer);
    this.board.root.append(this.overlay);
    this.chatMessages = [];
    this.chatEnabled = false;
    this.chatStatus = '';
    this.currentState = null;
    if (state) this.setState(state);
  }

  /** Traduce la casilla a porcentajes dentro del tablero para capas DOM. */
  squarePercent(square) {
    const point = gridPosition(square, this.currentState?.orientation === 'b' ? 'b' : 'w');
    return { x: (point.col / 8) * 100, y: (point.row / 8) * 100 };
  }

  /** Actualiza tablero, capas, marca y paneles con un estado normalizado. */
  setState(nextState) {
    if (!nextState) return;
    const previousFen = this.currentState ? displayFen(this.currentState) : '';
    const state = nextState;
    this.currentState = state;
    const stage = state.stage || {};
    const board = state.board || {};
    this.root.dataset.aspect = STREAM_ASPECTS.includes(stage.aspect) ? stage.aspect : 'board';
    this.root.dataset.background = stage.background || 'transparent';
    this.root.style.setProperty('--stream-accent', stage.accent || '#e3c56b');
    this.root.style.setProperty('--sq-light', board.light || '#ebecd0');
    this.root.style.setProperty('--sq-dark', board.dark || '#779556');
    this.root.style.setProperty('--board-accent', board.accent || '#e3c56b');
    this.root.style.setProperty('--board-label', board.label || '#1f2b22');
    this.board.root.style.setProperty('--sq-light', board.light || '#ebecd0');
    this.board.root.style.setProperty('--sq-dark', board.dark || '#779556');
    this.board.root.style.setProperty('--board-accent', board.accent || '#e3c56b');
    this.board.root.style.setProperty('--board-label', board.label || '#1f2b22');
    applyBoardWood(this.board.root, { woodLight: board.woodLight, woodDark: board.woodDark, woodGrain: board.woodGrain });
    this.board.setPieceSet(board.pieceSet || 'merida');
    this.board.setShowCoordinates(stage.showCoords !== false);
    this.board.setOrientation(state.orientation === 'b' ? 'b' : 'w', { animate: false });
    const fen = displayFen(state);
    if (fen !== previousFen) this.board.setPosition(fen, { animate: false });
    this.board.root.classList.toggle('is-ghost', state.ghostIndex > 0);
    if (state.overlayHidden) this.clearEffects();
    this.root.classList.toggle('is-overlay-hidden', Boolean(state.overlayHidden));
    this.renderBrand(state);
    this.renderPoll(state.poll);
    this.updateChatVisibility();
    this.renderAnnotations(state);
  }

  renderBrand(state) {
    const stage = state.stage || {};
    const title = stage.title || t('stream.defaultTitle');
    const subtitle = stage.caption && !stage.title ? '' : t('stream.defaultSubtitle');
    this.brandEl.hidden = stage.showBrand === false;
    this.logoEl.hidden = !stage.logo;
    if (stage.logo) this.logoEl.src = stage.logo;
    else this.logoEl.removeAttribute('src');
    this.brandTitle.textContent = title;
    this.brandSubtitle.textContent = stage.title ? t('stream.defaultSubtitle') : subtitle;
    this.brandSubtitle.hidden = !this.brandSubtitle.textContent;
    this.captionEl.hidden = !stage.caption;
    this.captionEl.querySelector('strong').textContent = stage.caption || '';
  }

  renderPoll(poll) {
    const options = Array.isArray(poll?.options) ? poll.options : [];
    if (!poll?.visible || !options.length) {
      this.pollEl.hidden = true;
      this.pollEl.replaceChildren();
      return;
    }
    const total = options.reduce((sum, item) => sum + Math.max(0, Number(item.votes) || 0), 0);
    this.pollEl.hidden = false;
    this.pollEl.replaceChildren();
    const question = document.createElement('strong');
    question.className = 'stream-poll-question';
    question.textContent = poll.question || t('stream.pollDefault');
    this.pollEl.append(question);
    for (const option of options) {
      const row = document.createElement('div');
      row.className = 'stream-poll-option';
      const head = document.createElement('div');
      head.className = 'stream-poll-head';
      const label = document.createElement('span');
      label.textContent = option.label;
      const votes = document.createElement('span');
      votes.className = 'stream-poll-votes';
      const percent = total > 0 ? Math.round((option.votes / total) * 100) : 0;
      votes.textContent = `${option.votes} · ${percent}%`;
      head.append(label, votes);
      const track = document.createElement('span');
      track.className = 'stream-poll-track';
      const bar = document.createElement('span');
      bar.className = 'stream-poll-bar';
      bar.style.width = `${percent}%`;
      track.append(bar);
      row.append(head, track);
      this.pollEl.append(row);
    }
  }

  renderAnnotations(state) {
    renderStreamAnnotations({ svg: this.svg, textLayer: this.textLayer, state });
  }

  /** Reproduce un efecto de directo en la capa del tablero. */
  playEffect(effect) {
    return playStreamEffect(this.effectsLayer, effect, { orientation: this.currentState?.orientation === 'b' ? 'b' : 'w' });
  }

  clearEffects() {
    clearStreamEffects(this.effectsLayer);
  }

  /** Muestra u oculta el aviso de espera mientras la fuente OBS busca sala. */
  setWaiting(visible, text = '') {
    this.waitingEl.hidden = !visible;
    this.waitingEl.textContent = visible ? text || t('stream.waiting') : '';
    this.root.classList.toggle('is-waiting', Boolean(visible));
  }

  /** Activa o desactiva el panel de chat de la emisión. */
  updateChatVisibility() {
    const enabled = Boolean(this.currentState?.chat?.enabled);
    if (enabled !== this.chatEnabled) {
      this.chatEnabled = enabled;
      if (!enabled) {
        this.chatMessages = [];
        this.chatEl.replaceChildren();
      }
    }
    this.renderChat();
  }

  /** Añade un mensaje de chat al overlay manteniendo los últimos cinco. */
  addChatMessage({ user = '', message = '', color = '' } = {}) {
    const clean = String(message ?? '').trim().slice(0, 220);
    if (!clean) return;
    this.chatMessages.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      user: String(user || t('stream.chatAnonymous')).slice(0, 30),
      message: clean,
      color: /^#[0-9a-f]{6}$/i.test(color) ? color : '',
    });
    if (this.chatMessages.length > 5) this.chatMessages.shift();
    this.renderChat();
  }

  setChatStatus(status = '') {
    this.chatStatus = status;
    this.renderChat();
  }

  renderChat() {
    const show = this.chatEnabled || this.chatStatus === 'connecting';
    this.chatEl.hidden = !show;
    this.chatEl.replaceChildren();
    if (!show) return;
    if (!this.chatMessages.length) {
      if (this.chatStatus === 'connecting') {
        const status = document.createElement('span');
        status.className = 'stream-chat-status';
        status.textContent = t('stream.chatConnecting');
        this.chatEl.append(status);
      }
      return;
    }
    for (const item of this.chatMessages) {
      const row = document.createElement('div');
      row.className = 'stream-chat-message';
      const user = document.createElement('strong');
      user.textContent = item.user;
      if (item.color) user.style.color = item.color;
      const text = document.createElement('span');
      text.textContent = item.message;
      row.append(user, text);
      this.chatEl.append(row);
    }
  }

  destroy() {
    this.clearEffects();
    this.board.destroy?.();
    this.root.remove();
  }
}
