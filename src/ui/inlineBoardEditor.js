/**
 * @file src/ui/inlineBoardEditor.js
 * @summary Editor simplificado de posición: paleta de piezas arrastrables directamente sobre el tablero activo.
 * @requires chess.js, START_POSITIONS, chess960, i18n, util y componentes.
 * @usedBy GameView y AnalysisView.
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { piece, t } from '../core/i18n/index.js';
import { pieceAssetName } from '../core/settings.js';
import { escapeHtml } from '../core/util.js';
import { START_POSITIONS, STANDARD_START_FEN } from '../core/startPositions.js';
import { generate960Position } from '../core/chess960.js';
import { icon } from './components.js';

const FILES = 'abcdefgh';
const START_FEN = STANDARD_START_FEN;

function positionKey(fen) {
  return String(fen ?? '').trim().split(/\s+/).slice(0, 4).join(' ');
}
const PIECE_CODES = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];

function parsePlacement(fen) {
  const squares = new Map();
  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    chess = new Chess(START_FEN);
  }
  const canonical = chess.fen();
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell) continue;
      const code = `${cell.color}${cell.type.toUpperCase()}`;
      squares.set(cell.square, code);
    }
  }
  const parts = canonical.split(' ');
  const turn = parts[1] === 'b' ? 'b' : 'w';
  const rights = parts[2] && parts[2] !== '-' ? [...parts[2]] : [];
  return { squares, turn, rights };
}

function buildPlacement(squares) {
  const rows = [];
  for (let rank = 8; rank >= 1; rank -= 1) {
    let empty = 0;
    let row = '';
    for (const file of FILES) {
      const code = squares.get(`${file}${rank}`);
      if (!code) {
        empty += 1;
        continue;
      }
      if (empty) {
        row += String(empty);
        empty = 0;
      }
      row += code[0] === 'w' ? code[1] : code[1].toLowerCase();
    }
    if (empty) row += String(empty);
    rows.push(row);
  }
  return rows.join('/');
}

function validCastlingRights(squares, originalRights) {
  const has = (right) => originalRights.includes(right);
  const rights = [];
  if (has('K') && squares.get('e1') === 'wK' && squares.get('h1') === 'wR') rights.push('K');
  if (has('Q') && squares.get('e1') === 'wK' && squares.get('a1') === 'wR') rights.push('Q');
  if (has('k') && squares.get('e8') === 'bK' && squares.get('h8') === 'bR') rights.push('k');
  if (has('q') && squares.get('e8') === 'bK' && squares.get('a8') === 'bR') rights.push('q');
  return rights.join('') || '-';
}

/** Monta la barra de piezas y acciones sobre el contenedor y edita el tablero indicado. */
export class InlineBoardEditor {
  constructor({
    container,
    board,
    initialFen = START_FEN,
    turn = null,
    pieceSet = 'merida',
    applyLabel = t('boardEditor.play'),
    onApply = null,
    onCancel = null,
    allowChess960 = false,
    allowPlayerColor = false,
    playerColor = null,
  }) {
    this.container = container;
    this.board = board;
    this.pieceSet = pieceSet;
    this.applyLabel = applyLabel;
    this.onApply = onApply;
    this.onCancel = onCancel;
    this.allowChess960 = Boolean(allowChess960);
    this.isChess960 = false;
    const parsed = parsePlacement(initialFen);
    this.squares = parsed.squares;
    this.turn = turn === 'b' || turn === 'w' ? turn : parsed.turn;
    this.allowPlayerColor = Boolean(allowPlayerColor);
    this.playerColor = playerColor === 'b' || playerColor === 'w' ? playerColor : this.turn;
    this.originalRights = parsed.rights;
    this.selectedPiece = null;
    this.dragCandidate = null;
    this.suppressClick = false;
    this.build();
    this.bind();
    this.renderBoard();
    this.container.hidden = false;
    const parent = this.container.closest('.game-inline-tools');
    if (parent) parent.hidden = false;
  }

  build() {
    const presetOptions = START_POSITIONS
      .map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(t(item.labelKey))}</option>`)
      .join('');
    const chess960Option = this.allowChess960
      ? `<option value="chess960">${escapeHtml(t('boardEditor.chess960Option'))}</option>`
      : '';
    const chess960Button = this.allowChess960
      ? `<button class="stream-compact-btn" type="button" id="inline-editor-chess960-generate" title="${escapeHtml(t('boardEditor.chess960Again'))}">${escapeHtml(t('boardEditor.chess960Again'))}</button>`
      : '';
    const playerColorControl = this.allowPlayerColor
      ? `<label class="inline-editor-field"><span>${escapeHtml(t('boardEditor.playerColor'))}</span><select class="inline-editor-select" id="inline-editor-player-color">
          <option value="w">${escapeHtml(t('common.white'))}</option>
          <option value="b">${escapeHtml(t('common.black'))}</option>
        </select></label>`
      : '';
    this.container.innerHTML = `
      <div class="inline-editor-bar" id="inline-editor-bar" role="group" aria-label="${escapeHtml(t('boardEditor.title'))}">
        <span class="inline-editor-title">${icon('edit')}<span>${escapeHtml(t('boardEditor.title'))}</span></span>
        <div class="inline-editor-palette" id="inline-editor-palette" role="group" aria-label="${escapeHtml(t('boardEditor.palette'))}"></div>
        <div class="inline-editor-actions">
          <button class="stream-compact-btn" type="button" id="inline-editor-clear" title="${escapeHtml(t('boardEditor.clear'))}">${icon('trash')}<span>${escapeHtml(t('boardEditor.clear'))}</span></button>
          <button class="stream-compact-btn" type="button" id="inline-editor-cancel" title="${escapeHtml(t('common.cancel'))}">${icon('x')}<span>${escapeHtml(t('common.cancel'))}</span></button>
          <button class="stream-compact-btn stream-compact-apply" type="button" id="inline-editor-apply" title="${escapeHtml(this.applyLabel)}">${icon('check')}<span>${escapeHtml(this.applyLabel)}</span></button>
        </div>
        <span class="inline-editor-hint">${escapeHtml(t('boardEditor.inlineHint'))}</span>
        <div class="inline-editor-config">
          <label class="inline-editor-field"><span>${escapeHtml(t('boardEditor.turn'))}</span><select class="inline-editor-select" id="inline-editor-turn">
            <option value="w">${escapeHtml(t('common.white'))}</option>
            <option value="b">${escapeHtml(t('common.black'))}</option>
          </select></label>
          ${playerColorControl}
          <select class="inline-editor-preset" id="inline-editor-preset" aria-label="${escapeHtml(t('boardEditor.presetLabel'))}">${presetOptions}${chess960Option}<option value="custom">${escapeHtml(t('boardEditor.customPosition'))}</option></select>
          ${chess960Button}
          <div class="inline-editor-fen-row">
            <input class="inline-editor-fen-input" id="inline-editor-fen-input" type="text" spellcheck="false" autocomplete="off" aria-label="${escapeHtml(t('boardEditor.loadFen'))}" placeholder="${escapeHtml(START_FEN)}">
            <button class="stream-compact-btn" type="button" id="inline-editor-load-fen" title="${escapeHtml(t('boardEditor.loadFenAction'))}">${escapeHtml(t('boardEditor.loadFenAction'))}</button>
          </div>
        </div>
        <span class="inline-editor-status" id="inline-editor-status" role="status" hidden></span>
      </div>
    `;
    this.barEl = this.container.querySelector('#inline-editor-bar');
    this.paletteEl = this.container.querySelector('#inline-editor-palette');
    this.statusEl = this.container.querySelector('#inline-editor-status');
    this.presetSelect = this.container.querySelector('#inline-editor-preset');
    this.chess960Button = this.container.querySelector('#inline-editor-chess960-generate');
    this.turnSelect = this.container.querySelector('#inline-editor-turn');
    this.playerColorSelect = this.container.querySelector('#inline-editor-player-color');
    this.fenInput = this.container.querySelector('#inline-editor-fen-input');
    this.renderPalette();
  }

  pieceImage(code) {
    const image = document.createElement('img');
    image.src = `assets/pieces/${pieceAssetName(this.pieceSet, code)}`;
    image.alt = '';
    image.draggable = false;
    return image;
  }

  renderPalette() {
    this.paletteEl.replaceChildren();
    for (const code of PIECE_CODES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `inline-editor-piece${this.selectedPiece === code ? ' is-active' : ''}`;
      button.dataset.inlinePiece = code;
      const color = code[0] === 'w' ? t('common.white') : t('common.black');
      button.title = `${color}: ${piece(code[1].toLowerCase(), 'nom')}`;
      button.setAttribute('aria-label', button.title);
      button.append(this.pieceImage(code));
      this.paletteEl.append(button);
    }
    const eraser = document.createElement('button');
    eraser.type = 'button';
    eraser.className = `inline-editor-piece inline-editor-erase${this.selectedPiece === 'erase' ? ' is-active' : ''}`;
    eraser.dataset.inlinePiece = 'erase';
    eraser.title = t('boardEditor.erase');
    eraser.setAttribute('aria-label', t('boardEditor.erase'));
    eraser.innerHTML = icon('trash');
    this.paletteEl.append(eraser);
  }

  currentFen() {
    const placement = buildPlacement(this.squares);
    const rights = this.isChess960
      ? (this.originalRights.join('') || '-')
      : validCastlingRights(this.squares, this.originalRights);
    return `${placement} ${this.turn} ${rights} - 0 1`;
  }

  matchingPreset() {
    if (this.isChess960) return 'chess960';
    const key = positionKey(this.currentFen());
    return START_POSITIONS.find((item) => positionKey(item.fen) === key)?.id ?? 'custom';
  }

  syncFenUi() {
    const fen = this.currentFen();
    if (this.presetSelect) this.presetSelect.value = this.matchingPreset();
    if (this.chess960Button) this.chess960Button.hidden = !this.isChess960;
    if (this.turnSelect) this.turnSelect.value = this.turn;
    if (this.playerColorSelect) this.playerColorSelect.value = this.playerColor;
    if (this.fenInput && document.activeElement !== this.fenInput) this.fenInput.value = fen;
    return fen;
  }

  renderBoard() {
    const fen = this.currentFen();
    this.board.root.classList.add('inline-editor-board');
    this.board.setPosition(fen, { animate: false, lastMove: null, check: null });
    this.board.setArrows?.([]);
    this.board.clearSelection?.();
    this.board.setInteractive(false);
    this.syncFenUi();
  }

  loadFen(fen, { chess960 = false } = {}) {
    try {
      const probe = new Chess();
      probe.load(String(fen ?? '').trim());
    } catch {
      this.setStatus(t('boardEditor.errorInvalid'));
      return false;
    }
    this.isChess960 = Boolean(chess960 && this.allowChess960);
    const parsed = parsePlacement(fen);
    this.squares = parsed.squares;
    this.turn = parsed.turn;
    this.originalRights = parsed.rights;
    this.selectedPiece = null;
    this.renderPalette();
    this.renderBoard();
    if (this.fenInput) this.fenInput.value = this.currentFen();
    this.setStatus('');
    return true;
  }

  loadChess960() {
    if (!this.allowChess960) return false;
    const generated = generate960Position();
    return this.loadFen(generated.fen, { chess960: true });
  }

  setStatus(message = '') {
    if (!this.statusEl) return;
    this.statusEl.hidden = !message;
    this.statusEl.textContent = message;
  }

  bind() {
    this.abort = new AbortController();
    const { signal } = this.abort;
    this.container.addEventListener('pointerdown', (event) => this.onPalettePointerDown(event), { signal });
    this.container.addEventListener('click', (event) => this.onBarClick(event), { signal });
    this.container.addEventListener('change', (event) => {
      if (event.target?.id === 'inline-editor-turn') {
        this.turn = event.target.value === 'b' ? 'b' : 'w';
        this.renderBoard();
        this.setStatus('');
        return;
      }
      if (event.target?.id === 'inline-editor-player-color') {
        this.playerColor = event.target.value === 'b' ? 'b' : 'w';
        this.setStatus('');
        return;
      }
      if (event.target?.id !== 'inline-editor-preset') return;
      if (event.target.value === 'chess960') {
        this.loadChess960();
        return;
      }
      const preset = START_POSITIONS.find((item) => item.id === event.target.value);
      if (preset) this.loadFen(preset.fen);
    }, { signal });
    this.container.addEventListener('keydown', (event) => {
      if (event.target?.id !== 'inline-editor-fen-input' || event.key !== 'Enter') return;
      event.preventDefault();
      this.loadFen(event.target.value);
    }, { signal });
    this.board.root.addEventListener('pointerdown', (event) => this.onBoardPointerDown(event), { signal });
    this.onPointerMove = (event) => this.handlePointerMove(event);
    this.onPointerUp = (event) => this.handlePointerUp(event);
    this.onPointerCancel = (event) => this.handlePointerCancel(event);
    document.addEventListener('pointermove', this.onPointerMove, { passive: false });
    document.addEventListener('pointerup', this.onPointerUp);
    document.addEventListener('pointercancel', this.onPointerCancel);
  }

  onBarClick(event) {
    const load = event.target.closest('#inline-editor-load-fen');
    if (load) {
      this.loadFen(this.fenInput?.value);
      return;
    }
    const chess960 = event.target.closest('#inline-editor-chess960-generate');
    if (chess960) {
      this.loadChess960();
      return;
    }
    const apply = event.target.closest('#inline-editor-apply');
    if (apply) {
      this.setStatus('');
      this.onApply?.(this.currentFen(), { chess960: this.isChess960, color: this.playerColor });
      return;
    }
    const clear = event.target.closest('#inline-editor-clear');
    if (clear) {
      this.isChess960 = false;
      this.squares.clear();
      this.renderBoard();
      this.setStatus('');
      return;
    }
    const cancel = event.target.closest('#inline-editor-cancel');
    if (cancel) this.onCancel?.();
  }

  onPalettePointerDown(event) {
    if (this.suppressClick) return;
    if (event.button != null && event.button !== 0) return;
    const item = event.target.closest('[data-inline-piece]');
    if (!item) return;
    event.preventDefault();
    this.startDrag(event, 'palette', item.dataset.inlinePiece, null, item);
  }

  onBoardPointerDown(event) {
    if (this.suppressClick) return;
    if (event.button != null && event.button !== 0) return;
    const squareEl = event.target.closest?.('[data-square]');
    if (!squareEl || !this.board.root.contains(squareEl)) return;
    const square = squareEl.dataset.square;
    const code = this.squares.get(square);
    if (!code) return;
    event.preventDefault();
    this.startDrag(event, 'board', code, square, squareEl);
  }

  startDrag(event, mode, code, fromSquare, sourceEl) {
    this.dragCandidate = {
      pointerId: event.pointerId,
      mode,
      code,
      fromSquare,
      sourceEl,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
      ghost: null,
    };
    try { event.target.setPointerCapture?.(event.pointerId); } catch {}
  }

  createGhost(code) {
    const ghost = document.createElement('div');
    ghost.className = 'inline-editor-ghost';
    if (code === 'erase') ghost.innerHTML = icon('trash');
    else ghost.append(this.pieceImage(code));
    document.body.append(ghost);
    this.dragCandidate.ghost = ghost;
    return ghost;
  }

  dropSquareAt(clientX, clientY) {
    const element = document.elementFromPoint(clientX, clientY);
    const squareEl = element?.closest?.('[data-square]');
    if (!squareEl || !this.board.root.contains(squareEl)) return null;
    return squareEl.dataset.square;
  }

  clearDropTargets() {
    this.board.root.querySelectorAll('.inline-editor-drop').forEach((el) => el.classList.remove('inline-editor-drop'));
  }

  cleanupDrag() {
    this.dragCandidate?.ghost?.remove();
    this.dragCandidate?.sourceEl?.classList.remove('is-dragging');
    this.clearDropTargets();
    document.body.classList.remove('inline-editor-dragging');
    this.dragCandidate = null;
  }

  handlePointerMove(event) {
    const drag = this.dragCandidate;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.dragging) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
      drag.dragging = true;
      this.createGhost(drag.code);
      if (drag.mode === 'board') drag.sourceEl?.classList.add('is-dragging');
      document.body.classList.add('inline-editor-dragging');
    }
    event.preventDefault();
    if (drag.ghost) {
      drag.ghost.style.left = `${event.clientX}px`;
      drag.ghost.style.top = `${event.clientY}px`;
    }
    this.clearDropTargets();
    const hovered = this.dropSquareAt(event.clientX, event.clientY);
    if (hovered) this.board.root.querySelector(`.cb-square[data-square="${hovered}"]`)?.classList.add('inline-editor-drop');
  }

  handlePointerUp(event) {
    const drag = this.dragCandidate;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.dragging) {
      this.dragCandidate = null;
      return;
    }
    const square = this.dropSquareAt(event.clientX, event.clientY);
    if (drag.mode === 'board') {
      if (square && square !== drag.fromSquare) {
        this.squares.delete(drag.fromSquare);
        this.squares.set(square, drag.code);
        this.isChess960 = false;
      } else if (!square) {
        this.squares.delete(drag.fromSquare);
        this.isChess960 = false;
      }
    } else if (square) {
      if (drag.code === 'erase') this.squares.delete(square);
      else this.squares.set(square, drag.code);
      this.isChess960 = false;
    }
    this.suppressClick = true;
    window.setTimeout(() => { this.suppressClick = false; }, 0);
    this.cleanupDrag();
    this.renderBoard();
    this.setStatus('');
  }

  handlePointerCancel(event) {
    if (!this.dragCandidate || event.pointerId !== this.dragCandidate.pointerId) return;
    this.suppressClick = true;
    window.setTimeout(() => { this.suppressClick = false; }, 0);
    this.cleanupDrag();
  }

  destroy() {
    this.cleanupDrag();
    this.abort?.abort();
    document.removeEventListener('pointermove', this.onPointerMove);
    document.removeEventListener('pointerup', this.onPointerUp);
    document.removeEventListener('pointercancel', this.onPointerCancel);
    this.board.root.classList.remove('inline-editor-board');
    this.clearDropTargets();
    this.container.hidden = true;
    this.container.replaceChildren();
    const parent = this.container.closest('.game-inline-tools');
    if (parent) {
      parent.hidden = ![...parent.children].some((child) => (
        child !== this.container && !child.hidden && child.childElementCount > 0
      ));
    }
  }
}
