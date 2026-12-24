/**
 * @file src/ui/board.js
 * @summary Tablero interactivo: capas, piezas, orientación, selección, arrastre, animaciones, jaque y flechas.
 * @requires DOM, assets de piezas (SVG/WebP) y lista de movimientos legales del llamador.
 * @usedBy GameView, AnalysisView, OnlineView y HomeView (preview).
 * @see docs/REFERENCIA_CODIGO.md
 */

import { FILES } from '../core/util.js';
import { piece, t } from '../core/i18n/index.js';
import { pieceAssetName } from '../core/settings.js';

const PIECE_BASE = new URL('../../assets/pieces/', import.meta.url);
const DEFAULT_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/**
 * Tablero interactivo sin reglas propias. Recibe FEN y movimientos legales ya
 * calculados por el llamador; emite onSelect/onMove. Requiere los archivos de assets/pieces.
 */
export class ChessBoard {
  constructor(root, options = {}) {
    this.root = root;
    this.root.classList.add('cb');
    this.root.setAttribute('role', 'grid');
    this.root.setAttribute('tabindex', '0');
    this.root.setAttribute('aria-label', t('game.board'));
    this.options = {
      interactive: true,
      orientation: 'w',
      pieceSet: 'merida',
      showCoordinates: true,
      animate: true,
      onSelect: null,
      onMove: null,
      ...options,
    };
    this.orientation = this.options.orientation;
    this.pieces = new Map();
    this.pieceEls = new Map();
    this.pieceSet = this.options.pieceSet;
    this.selected = null;
    this.legalMoves = [];
    this.lastMove = null;
    this.checkSquare = null;
    this.pointer = null;
    this.pan = null;
    this.suppressClick = false;
    this.selectableColor = 'w';
    this.build();
    this.setPosition(options.fen ?? DEFAULT_FEN, { animate: false });
  }

  clearQualityBadges() {
    if (this.qualityTimer) clearTimeout(this.qualityTimer);
    this.qualityTimer = null;
    this.root.querySelectorAll('.cb-quality-badge').forEach((badge) => badge.remove());
  }

  /** Muestra temporalmente el símbolo de calidad (!, ?, etc.) en la esquina de la casilla. */
  showQualityBadge(square, quality, duration = 2600) {
    if (!square || !quality?.symbol) return;
    this.clearQualityBadges();
    const cell = this.squares.get(square);
    if (!cell) return;
    const badge = document.createElement('span');
    badge.className = `quality quality-${quality.key} cb-quality-badge`;
    badge.textContent = quality.symbol;
    badge.setAttribute('aria-hidden', 'true');
    cell.append(badge);
    this.qualityTimer = setTimeout(() => {
      badge.remove();
      this.qualityTimer = null;
    }, duration);
  }

  build() {
    this.root.innerHTML = '';
    this.squaresLayer = document.createElement('div');
    this.squaresLayer.className = 'cb-squares';
    this.piecesLayer = document.createElement('div');
    this.piecesLayer.className = 'cb-pieces';
    this.arrowsLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.arrowsLayer.setAttribute('class', 'cb-arrows');
    this.arrowsLayer.setAttribute('viewBox', '0 0 8 8');
    this.arrowsLayer.setAttribute('aria-hidden', 'true');
    this.threatLayer = document.createElement('div');
    this.threatLayer.className = 'cb-threat-layer';
    this.threatLayer.setAttribute('aria-hidden', 'true');
    this.narrationArrowsLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.narrationArrowsLayer.setAttribute('class', 'cb-arrows cb-narration-arrows');
    this.narrationArrowsLayer.setAttribute('viewBox', '0 0 8 8');
    this.narrationArrowsLayer.setAttribute('aria-hidden', 'true');
    this.effectsLayer = document.createElement('div');
    this.effectsLayer.className = 'cb-effects-layer';
    this.effectsLayer.setAttribute('aria-hidden', 'true');
    this.root.append(this.squaresLayer, this.piecesLayer, this.arrowsLayer, this.threatLayer, this.narrationArrowsLayer, this.effectsLayer);

    this.squares = new Map();
    for (let rank = 8; rank >= 1; rank -= 1) {
      for (let file = 0; file < 8; file += 1) {
        const square = `${FILES[file]}${rank}`;
        const element = document.createElement('div');
        element.className = `cb-square ${(file + rank) % 2 === 0 ? 'light' : 'dark'}`;
        element.dataset.square = square;
        element.setAttribute('role', 'gridcell');
        element.setAttribute('aria-label', square);
        this.squares.set(square, element);
        this.squaresLayer.append(element);
      }
    }
    this.applyOrientation();
    this.root.addEventListener('pointerdown', (event) => this.onPointerDown(event));
    this.root.addEventListener('pointermove', (event) => this.onPointerMove(event));
    this.root.addEventListener('pointerup', (event) => this.onPointerUp(event));
    this.root.addEventListener('pointercancel', () => this.cancelPointer());
    this.root.addEventListener('contextmenu', (event) => event.preventDefault());
    this.root.addEventListener('click', (event) => {
      if (!this.suppressClick) return;
      event.preventDefault();
      event.stopPropagation();
    }, true);
    this.root.classList.toggle('is-disabled', !this.options.interactive);
  }

  setInteractive(value) {
    this.options.interactive = Boolean(value);
    this.root.classList.toggle('is-disabled', !value);
    if (!value) this.clearSelection();
  }

  setSelectableColor(color) {
    this.selectableColor = color;
  }

  setPieceSet(pieceSet) {
    if (!pieceSet || pieceSet === this.pieceSet) return;
    this.pieceSet = pieceSet;
    for (const [square, element] of this.pieceEls) {
      const piece = this.pieces.get(square);
      if (!piece) continue;
      element.src = this.pieceUrl(piece);
    }
  }

  setShowCoordinates(value) {
    this.options.showCoordinates = Boolean(value);
    this.root.classList.toggle('hide-coords', !value);
  }

  setShowLegal(value) {
    this.root.classList.toggle('hide-legal', !value);
  }

  setAnimations(value) {
    this.options.animate = Boolean(value);
  }

  setOrientation(color, options = {}) {
    if (color !== 'w' && color !== 'b') return;
    if (color === this.orientation) return;
    this.orientation = color;
    this.applyOrientation(options.animate !== false);
    this.root.classList.toggle('flipped', color === 'b');
    this.renderArrows(this.currentArrows ?? []);
    this.renderNarrationArrows(this.narrationArrows ?? []);
    this.renderThreatSquares();
  }

  flip() {
    this.setOrientation(this.orientation === 'w' ? 'b' : 'w');
  }

  applyOrientation(animate = false) {
    for (const [square, element] of this.squares) {
      const { col, row } = this.visualPosition(square);
      element.style.left = `${col * 12.5}%`;
      element.style.top = `${row * 12.5}%`;
      element.style.setProperty('--wood-x', `${(col / 7) * 100}%`);
      element.style.setProperty('--wood-y', `${(row / 7) * 100}%`);
      element.classList.toggle('edge-left', col === 0);
      element.classList.toggle('edge-bottom', row === 7);
      const rankLabel = element.querySelector('.coord-rank');
      const fileLabel = element.querySelector('.coord-file');
      if (rankLabel) rankLabel.remove();
      if (fileLabel) fileLabel.remove();
      if (this.options.showCoordinates) {
        if (col === 0) {
          const span = document.createElement('span');
          span.className = 'coord coord-rank';
          span.textContent = square[1];
          element.append(span);
        }
        if (row === 7) {
          const span = document.createElement('span');
          span.className = 'coord coord-file';
          span.textContent = square[0];
          element.append(span);
        }
      }
    }
    for (const [square, element] of this.pieceEls) {
      const { col, row } = this.visualPosition(square);
      element.style.left = `${col * 12.5}%`;
      element.style.top = `${row * 12.5}%`;
    }
    if (animate) {
      this.piecesLayer.classList.add('reorient');
      setTimeout(() => this.piecesLayer.classList.remove('reorient'), 220);
    }
  }

  setPosition(fen, options = {}) {
    this.root.setAttribute('aria-label', t('game.board'));
    this.clearNarrationMarks();
    const next = parseFen(fen || DEFAULT_FEN);
    const previous = this.pieces;
    const move = options.move ?? null;
    const animate = options.animate !== false && this.options.animate && move;
    const reverseAnimate = Boolean(options.reverse) && this.options.animate;
    this.pieces = next;
    this.clearSelection({ keepTargets: false });
    this.setLastMove(options.lastMove ?? (move ? { from: move.from, to: move.to } : null));
    this.setCheck(options.check ?? null);

    for (const [square, piece] of previous) {
      if (!next.has(square) || next.get(square) !== piece) {
        const element = this.pieceEls.get(square);
        element?.remove();
        this.pieceEls.delete(square);
      }
    }
    for (const [square, piece] of next) {
      if (previous.get(square) === piece) continue;
      const existing = this.pieceEls.get(square);
      existing?.remove();
      const image = document.createElement('img');
      image.className = 'cb-piece';
      image.src = this.pieceUrl(piece);
      image.alt = '';
      image.draggable = false;
      image.dataset.piece = piece;
      const { col, row } = this.visualPosition(square);
      image.style.left = `${col * 12.5}%`;
      image.style.top = `${row * 12.5}%`;
      image.addEventListener('error', () => {
        if (!image.dataset.fallback) {
          image.dataset.fallback = '1';
          image.src = `${PIECE_BASE}cburnett/${piece}.svg`;
        }
      });
      this.piecesLayer.append(image);
      this.pieceEls.set(square, image);
    }

    for (const [square, element] of this.squares) {
      const pieceCode = next.get(square);
      element.classList.toggle('has-piece', Boolean(pieceCode));
      element.classList.toggle('has-selectable-piece', Boolean(pieceCode && pieceCode[0] === this.selectableColor));
      if (pieceCode) {
        const color = pieceCode[0] === 'w' ? t('common.white') : t('common.black');
        element.setAttribute('aria-label', `${color}: ${piece(pieceCode[1].toLowerCase(), 'nom')} ${square}`);
      } else {
        element.setAttribute('aria-label', square);
      }
    }

    if (reverseAnimate) this.animateTransition(previous, next);
    else if (animate) this.animateMove(move);
  }

  slidePiece(pieceEl, fromSquare, toSquare) {
    if (!pieceEl || !fromSquare || !toSquare || fromSquare === toSquare) return;
    const from = this.visualPosition(fromSquare);
    const to = this.visualPosition(toSquare);
    const dx = (from.col - to.col) * 100;
    const dy = (from.row - to.row) * 100;
    if (!dx && !dy) return;
    pieceEl.classList.add('is-moving');
    const animation = pieceEl.animate(
      [
        { transform: `translate(${dx}%, ${dy}%)` },
        { transform: 'translate(0, 0)' },
      ],
      { duration: 190, easing: 'cubic-bezier(.22,.61,.36,1)' },
    );
    animation.addEventListener('finish', () => pieceEl.classList.remove('is-moving'));
  }

  animateMove(move) {
    const target = this.pieceEls.get(move.to);
    if (!target) return;
    this.slidePiece(target, move.from, move.to);

    if (move.piece?.toLowerCase() === 'k' && Math.abs(FILES.indexOf(move.from[0]) - FILES.indexOf(move.to[0])) === 2) {
      const rank = move.to[1];
      const kingside = move.to[0] === 'g';
      const rookFrom = `${kingside ? 'h' : 'a'}${rank}`;
      const rookTo = `${kingside ? 'f' : 'd'}${rank}`;
      this.slidePiece(this.pieceEls.get(rookTo), rookFrom, rookTo);
    }
  }

  /** Anima el retroceso de todas las piezas que cambian entre la posición anterior y la nueva. */
  animateTransition(previous, next) {
    const squareDistance = (a, b) => (
      Math.abs(FILES.indexOf(a[0]) - FILES.indexOf(b[0]))
      + Math.abs(Number(a[1]) - Number(b[1]))
    );
    const oldByCode = new Map();
    const newByCode = new Map();
    const add = (map, code, square) => {
      if (!map.has(code)) map.set(code, []);
      map.get(code).push(square);
    };
    for (const [square, code] of previous) {
      if (next.get(square) !== code) add(oldByCode, code, square);
    }
    for (const [square, code] of next) {
      if (previous.get(square) !== code) add(newByCode, code, square);
    }
    const unmatchedOld = [];
    const unmatchedNew = [];
    for (const [code, newSquares] of newByCode) {
      const available = [...(oldByCode.get(code) ?? [])];
      for (const newSquare of newSquares) {
        let bestIndex = -1;
        let bestDistance = Infinity;
        for (let index = 0; index < available.length; index += 1) {
          const distance = squareDistance(available[index], newSquare);
          if (distance < bestDistance) {
            bestDistance = distance;
            bestIndex = index;
          }
        }
        if (bestIndex < 0) {
          unmatchedNew.push({ square: newSquare, code });
          continue;
        }
        const oldSquare = available.splice(bestIndex, 1)[0];
        this.slidePiece(this.pieceEls.get(newSquare), oldSquare, newSquare);
      }
      for (const oldSquare of available) unmatchedOld.push({ square: oldSquare, code });
    }
    for (const [code, oldSquares] of oldByCode) {
      if (!newByCode.has(code)) {
        for (const oldSquare of oldSquares) unmatchedOld.push({ square: oldSquare, code });
      }
    }
    // Promociones al deshacer: la pieza cambia de tipo entre ambos estados.
    for (const oldItem of unmatchedOld) {
      const newItem = unmatchedNew.find((item) => item.code[0] === oldItem.code[0]);
      if (!newItem) continue;
      this.slidePiece(this.pieceEls.get(newItem.square), oldItem.square, newItem.square);
      unmatchedNew.splice(unmatchedNew.indexOf(newItem), 1);
    }
  }

  setLastMove(move) {
    if (this.lastMove) {
      this.squares.get(this.lastMove.from)?.classList.remove('last-move');
      this.squares.get(this.lastMove.to)?.classList.remove('last-move');
    }
    this.lastMove = move?.from && move?.to ? move : null;
    if (this.lastMove) {
      this.squares.get(this.lastMove.from)?.classList.add('last-move');
      this.squares.get(this.lastMove.to)?.classList.add('last-move');
    }
  }

  setCheck(square) {
    if (this.checkSquare) this.squares.get(this.checkSquare)?.classList.remove('in-check');
    this.checkSquare = square ?? null;
    if (this.checkSquare) this.squares.get(this.checkSquare)?.classList.add('in-check');
  }

  selectSquare(square) {
    if (this.selected === square) return;
    this.clearSelection({ keepTargets: true });
    this.selected = square;
    this.squares.get(square)?.classList.add('selected');
  }

  setLegalMoves(moves) {
    this.clearTargets();
    this.legalMoves = Array.isArray(moves) ? moves : [];
    for (const move of this.legalMoves) {
      const element = this.squares.get(move.to);
      if (!element) continue;
      const capture = Boolean(move.captured) || move.flags?.includes('e');
      element.classList.add(capture ? 'legal-capture' : 'legal-move');
      element.dataset.target = '1';
    }
  }

  clearTargets() {
    for (const element of this.squares.values()) {
      element.classList.remove('legal-move', 'legal-capture', 'drag-over');
      delete element.dataset.target;
    }
    this.legalMoves = [];
  }

  clearSelection(options = {}) {
    if (this.selected) this.squares.get(this.selected)?.classList.remove('selected');
    this.selected = null;
    if (!options.keepTargets) this.clearTargets();
  }

  getMoveForTarget(square) {
    const candidates = this.legalMoves.filter((move) => move.to === square);
    if (!candidates.length) return null;
    if (candidates.length === 1) return candidates[0];
    return candidates.find((move) => move.promotion === 'q') ?? candidates[0];
  }

  onPointerDown(event) {
    if (this.pointer || this.pan) return;
    if (event.button != null && event.button !== 0) return;
    const element = event.target.closest?.('[data-square]');
    if (!element || !this.root.contains(element)) return;
    const square = element.dataset.square;
    const piece = this.pieces.get(square);
    const clickedOwnPiece = piece && piece[0] === this.selectableColor;
    const isTarget = Boolean(element.dataset.target);

    if (!this.options.interactive) return;
    // Arrastrar con el ratón desde una casilla vacía desplaza la página sin iniciar jugada.
    if (!piece && !isTarget && (event.pointerType === 'mouse' || (!event.pointerType && event.pointerId == null))) {
      this.pan = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        moved: false,
      };
      if (this.selected) this.clearSelection();
      try { this.root.setPointerCapture?.(event.pointerId); } catch {}
      return;
    }
    // En táctil, una casilla vacía no seleccionable deja el gesto al navegador para hacer scroll.
    if (!clickedOwnPiece && !isTarget) {
      if (this.selected) this.clearSelection();
      return;
    }
    if (event.pointerType !== 'touch' || clickedOwnPiece) event.preventDefault();
    this.root.setPointerCapture?.(event.pointerId);
    this.pointer = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      square,
      from: clickedOwnPiece && !isTarget ? square : null,
      dragging: false,
      moved: false,
      deselectOnTap: clickedOwnPiece && !isTarget && this.selected === square,
      target: isTarget ? square : null,
      startLeft: 0,
      startTop: 0,
    };

    if (clickedOwnPiece && !isTarget && this.selected !== square) {
      this.selectSquare(square);
      this.options.onSelect?.(square);
    }
  }

  onPointerMove(event) {
    if (this.pan && event.pointerId === this.pan.id) {
      const dx = event.clientX - this.pan.lastX;
      const dy = event.clientY - this.pan.lastY;
      this.pan.lastX = event.clientX;
      this.pan.lastY = event.clientY;
      if (!this.pan.moved && Math.hypot(event.clientX - this.pan.startX, event.clientY - this.pan.startY) > 5) {
        this.pan.moved = true;
      }
      if (this.pan.moved) {
        window.scrollBy(-dx, -dy);
        event.preventDefault();
      }
      return;
    }
    if (!this.pointer || event.pointerId !== this.pointer.id) return;
    const dx = event.clientX - this.pointer.startX;
    const dy = event.clientY - this.pointer.startY;
    if (!this.pointer.dragging && Math.hypot(dx, dy) > 6 && this.pointer.from) {
      this.pointer.dragging = true;
      this.pointer.deselectOnTap = false;
      const pieceEl = this.pieceEls.get(this.pointer.from);
      if (pieceEl) {
        pieceEl.classList.add('dragging');
        this.pointer.dragEl = pieceEl;
      }
    }
    if (!this.pointer.dragging) return;
    this.pointer.moved = true;
    const pieceEl = this.pointer.dragEl;
    if (pieceEl) {
      pieceEl.style.transform = `translate(${dx}px, ${dy}px) scale(1.08)`;
    }
    const hovered = this.squareFromPoint(event.clientX, event.clientY);
    for (const element of this.squares.values()) element.classList.remove('drag-over');
    if (hovered && this.getMoveForTarget(hovered)) {
      this.squares.get(hovered)?.classList.add('drag-over');
    }
  }

  onPointerUp(event) {
    if (this.pan && event.pointerId === this.pan.id) {
      const moved = this.pan.moved;
      this.pan = null;
      try { this.root.releasePointerCapture?.(event.pointerId); } catch {}
      if (moved) {
        this.suppressClick = true;
        window.setTimeout(() => { this.suppressClick = false; }, 0);
      }
      return;
    }
    if (!this.pointer || event.pointerId !== this.pointer.id) return;
    const pointer = this.pointer;
    this.pointer = null;
    try {
      this.root.releasePointerCapture?.(event.pointerId);
    } catch {
    }
    for (const element of this.squares.values()) element.classList.remove('drag-over');

    if (pointer.dragging) {
      const hovered = this.squareFromPoint(event.clientX, event.clientY) ?? pointer.target ?? null;
      this.resetDragElement(pointer);
      if (hovered) this.attemptMove(pointer.from, hovered);
      else if (!pointer.target) this.clearSelection();
      return;
    }

    const square = this.squareFromPoint(event.clientX, event.clientY) ?? pointer.square;
    if (square === this.selected && pointer.deselectOnTap) {
      this.clearSelection();
      return;
    }
    if (square && this.getMoveForTarget(square) && this.selected) {
      this.attemptMove(this.selected, square);
      return;
    }
    if (square && this.pieces.get(square)?.[0] === this.selectableColor) {
      if (this.selected !== square) {
        this.selectSquare(square);
        this.options.onSelect?.(square);
      }
      // Un clic simple sobre una pieza propia debe mantener la selección y sus destinos;
      // solo el segundo clic (deselectOnTap) la cancela.
      return;
    }
    if (this.selected && !pointer.target) this.clearSelection();
  }

  cancelPointer() {
    this.pan = null;
    if (this.pointer?.dragging) this.resetDragElement(this.pointer);
    const hadPiece = Boolean(this.pointer?.from);
    this.pointer = null;
    if (hadPiece) this.clearSelection();
  }

  resetDragElement(pointer) {
    const pieceEl = pointer.dragEl;
    if (pieceEl) {
      pieceEl.classList.remove('dragging');
      pieceEl.style.transform = '';
    }
  }

  /** Traduce un destino legal en payload onMove; la promoción se resuelve en la vista. */
  attemptMove(from, to) {
    if (!from) return;
    const move = this.getMoveForTarget(to);
    if (!move) {
      this.clearSelection();
      return;
    }
    const payload = {
      from,
      to,
      promotion: move.promotion,
      needsPromotion: this.legalMoves.filter((item) => item.to === to && item.promotion).length > 0,
      move,
    };
    this.clearSelection();
    this.options.onMove?.(payload);
  }

  squareFromPoint(x, y) {
    const element = document.elementFromPoint(x, y);
    const squareEl = element?.closest?.('[data-square]');
    if (squareEl && this.root.contains(squareEl)) return squareEl.dataset.square;
    const rect = this.root.getBoundingClientRect();
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
    const col = Math.floor(((x - rect.left) / rect.width) * 8);
    const row = Math.floor(((y - rect.top) / rect.height) * 8);
    return this.squareAt(col, row);
  }

  /** Coordenada visual (0..7) según orientación; las piezas se colocan con porcentajes. */
  visualPosition(square) {
    const file = FILES.indexOf(square[0]);
    const rank = Number(square[1]);
    const rowFromTop = 8 - rank;
    if (this.orientation === 'w') return { col: file, row: rowFromTop };
    return { col: 7 - file, row: 7 - rowFromTop };
  }

  squareAt(col, row) {
    const clampedCol = Math.min(7, Math.max(0, col));
    const clampedRow = Math.min(7, Math.max(0, row));
    if (this.orientation === 'w') return `${FILES[clampedCol]}${8 - clampedRow}`;
    return `${FILES[7 - clampedCol]}${clampedRow + 1}`;
  }

  setArrows(arrows = []) {
    this.renderArrows(arrows);
  }

  renderArrows(arrows = []) {
    this.currentArrows = arrows;
    this.drawArrows(this.arrowsLayer, arrows, 'rgba(227,197,107,.9)');
  }

  drawArrows(layer, arrows = [], defaultColor = 'rgba(227,197,107,.9)') {
    if (!layer) return;
    layer.innerHTML = '';
    for (const arrow of arrows) {
      if (!arrow?.from || !arrow?.to) continue;
      const from = this.visualPosition(arrow.from);
      const to = this.visualPosition(arrow.to);
      const x1 = from.col + 0.5;
      const y1 = from.row + 0.5;
      const x2 = to.col + 0.5;
      const y2 = to.row + 0.5;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const length = Math.hypot(dx, dy);
      if (length < 0.1) continue;
      const ux = dx / length;
      const uy = dy / length;
      const startX = x1 + ux * 0.3;
      const startY = y1 + uy * 0.3;
      const endX = x2 - ux * 0.28;
      const endY = y2 - uy * 0.28;
      const head = 0.28;
      const headWidth = 0.2;
      const baseX = endX - ux * head;
      const baseY = endY - uy * head;
      const color = arrow.color ?? defaultColor;
      const width = arrow.width ?? 0.16;
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', startX);
      line.setAttribute('y1', startY);
      line.setAttribute('x2', baseX);
      line.setAttribute('y2', baseY);
      line.dataset.from = arrow.from;
      line.dataset.to = arrow.to;
      line.setAttribute('stroke', color);
      line.setAttribute('stroke-width', width);
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('opacity', arrow.opacity ?? 0.95);
      const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      const leftX = baseX - uy * headWidth;
      const leftY = baseY + ux * headWidth;
      const rightX = baseX + uy * headWidth;
      const rightY = baseY - ux * headWidth;
      polygon.dataset.from = arrow.from;
      polygon.dataset.to = arrow.to;
      polygon.setAttribute('points', `${endX},${endY} ${leftX},${leftY} ${rightX},${rightY}`);
      polygon.setAttribute('fill', color);
      polygon.setAttribute('opacity', arrow.opacity ?? 0.95);
      layer.append(line, polygon);
    }
    layer.classList.toggle('has-arrows', arrows.length > 0);
  }

  setNarrationArrows(arrows = []) {
    this.narrationArrows = arrows;
    this.renderNarrationArrows(arrows);
  }

  renderNarrationArrows(arrows = this.narrationArrows ?? []) {
    this.narrationArrows = arrows;
    this.drawArrows(
      this.narrationArrowsLayer,
      arrows.map((arrow) => ({
        ...arrow,
        color: arrow.color ?? 'rgba(192, 132, 252, .96)',
        width: Math.max(arrow.width ?? 0.2, 0.2),
      })),
      'rgba(192, 132, 252, .96)',
    );
  }

  setThreatSquares(squares = []) {
    this.threatSquares = [...new Set((squares ?? []).filter((square) => /^[a-h][1-8]$/.test(square)))];
    this.renderThreatSquares();
  }

  renderThreatSquares() {
    if (!this.threatLayer) return;
    this.threatLayer.replaceChildren();
    for (const square of this.threatSquares ?? []) {
      if (!this.squares?.has(square)) continue;
      const mark = document.createElement('span');
      mark.className = 'cb-threat-mark';
      mark.dataset.square = square;
      const { col, row } = this.visualPosition(square);
      mark.style.left = `${col * 12.5}%`;
      mark.style.top = `${row * 12.5}%`;
      this.threatLayer.append(mark);
    }
  }

  clearNarrationMarks() {
    this.setNarrationArrows([]);
    this.setThreatSquares([]);
  }

  playBombazo(square, { duration = 1150 } = {}) {
    if (!this.effectsLayer || !this.squares?.has(square)) return null;
    const { col, row } = this.visualPosition(square);
    const node = document.createElement('div');
    node.className = 'cb-bombazo';
    node.dataset.square = square;
    node.style.left = `${(col + 0.5) * 12.5}%`;
    node.style.top = `${(row + 0.5) * 12.5}%`;
    const ms = Math.max(500, Number(duration) || 1150);
    node.style.setProperty('--bomb-duration', `${ms}ms`);
    const cell = Math.max(18, Number(this.root.clientWidth) / 8 || 40);
    const core = document.createElement('span');
    core.className = 'cb-bombazo-core';
    core.style.setProperty('--bomb-size', `${Math.round(cell * 0.9)}px`);
    node.append(core);
    const colors = ['#fff3c4', '#ffd166', '#ff9f43', '#ff6b35', '#ff3b30', '#ffffff'];
    for (let index = 0; index < 18; index += 1) {
      const particle = document.createElement('span');
      particle.className = 'cb-bombazo-particle';
      const angle = (Math.PI * 2 * index) / 18 + (Math.random() - 0.5) * 0.18;
      const distance = cell * (0.45 + Math.random() * 0.95);
      particle.style.setProperty('--tx', `${Math.cos(angle) * distance}px`);
      particle.style.setProperty('--ty', `${Math.sin(angle) * distance}px`);
      particle.style.setProperty('--size', `${Math.round(cell * (0.07 + Math.random() * 0.08))}px`);
      particle.style.setProperty('--rot', `${Math.round(Math.random() * 360)}deg`);
      particle.style.setProperty('--delay', `${Math.round(Math.random() * 50)}ms`);
      particle.style.background = colors[index % colors.length];
      node.append(particle);
    }
    this.effectsLayer.append(node);
    window.setTimeout(() => node.remove(), ms + 180);
    return node;
  }

  pieceUrl(piece) {
    return new URL(pieceAssetName(this.pieceSet, piece), PIECE_BASE).href;
  }

  destroy() {
    if (this.qualityTimer) clearTimeout(this.qualityTimer);
    this.root.innerHTML = '';
    this.root.classList.remove('cb');
    this.root.replaceWith(this.root.cloneNode(false));
  }
}

function parseFen(fen) {
  const map = new Map();
  const placement = fen.split(' ')[0];
  const rows = placement.split('/');
  for (let rowIndex = 0; rowIndex < 8; rowIndex += 1) {
    let fileIndex = 0;
    for (const char of rows[rowIndex] ?? '') {
      if (/\d/.test(char)) {
        fileIndex += Number(char);
        continue;
      }
      const color = char === char.toUpperCase() ? 'w' : 'b';
      const type = char.toUpperCase();
      if (fileIndex < 8) map.set(`${FILES[fileIndex]}${8 - rowIndex}`, `${color}${type}`);
      fileIndex += 1;
    }
  }
  return map;
}

export { DEFAULT_FEN, parseFen };
