/**
 * @file src/ui/streamOverlay.js
 * @summary Capa transparente de pizarra y efectos superpuesta al tablero activo (partida, sala o análisis).
 * @requires streamStage (renderStreamAnnotations), streamEffects y DOM.
 * @usedBy StreamView.
 */

import { clearStreamEffects, playStreamEffect } from './streamEffects.js';
import { renderStreamAnnotations } from './streamStage.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Superpone anotaciones y efectos sobre el tablero real sin sustituirlo ni ocultar piezas. */
export class StreamBoardOverlay {
  constructor(boardRoot) {
    this.boardRoot = boardRoot;
    this.root = document.createElement('div');
    this.root.className = 'stream-board-overlay';
    this.root.dataset.streamOverlay = '1';
    this.root.innerHTML = `
      <div class="stream-annotations">
        <div class="stream-text-layer"></div>
        <div class="stream-effects-layer"></div>
      </div>
      <div class="stream-board-hit" aria-hidden="true"></div>
    `;
    this.svg = document.createElementNS(SVG_NS, 'svg');
    this.svg.setAttribute('class', 'stream-ann-svg');
    this.svg.setAttribute('viewBox', '0 0 8 8');
    this.svg.setAttribute('aria-hidden', 'true');
    this.svg.setAttribute('preserveAspectRatio', 'none');
    this.annotations = this.root.querySelector('.stream-annotations');
    this.annotations.prepend(this.svg);
    this.textLayer = this.root.querySelector('.stream-text-layer');
    this.effectsLayer = this.root.querySelector('.stream-effects-layer');
    this.hit = this.root.querySelector('.stream-board-hit');
    this.state = null;
    this.orientation = 'w';
    this.boardRoot.append(this.root);
  }

  setState(state, { drawing = false } = {}) {
    if (!state) return;
    this.state = state;
    this.orientation = state.orientation === 'b' ? 'b' : 'w';
    this.root.classList.toggle('is-overlay-hidden', Boolean(state.overlayHidden));
    renderStreamAnnotations({ svg: this.svg, textLayer: this.textLayer, state });
    this.setDrawing(drawing);
  }

  setDrawing(enabled) {
    this.root.classList.toggle('is-drawing', Boolean(enabled));
    this.hit.setAttribute('aria-hidden', String(!enabled));
  }

  playEffect(effect) {
    return playStreamEffect(this.effectsLayer, effect, { orientation: this.orientation });
  }

  clearEffects() {
    clearStreamEffects(this.effectsLayer);
  }

  destroy() {
    this.clearEffects();
    this.root.remove();
  }
}
