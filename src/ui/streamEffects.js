/**
 * @file src/ui/streamEffects.js
 * @summary Efectos visuales animados del Modo emisión: explosión, confeti, rayo, brillo, humo y sellos.
 * @requires DOM, comparación de efectos y estilos stream.css.
 * @usedBy StreamStage, StreamView y BroadcastView.
 * @see docs/REFERENCIA_CODIGO.md y docs/ROADMAP_EMISION.md
 */

import { t } from '../core/i18n/index.js';
import { effectDefinition } from '../core/streamStudio.js';

const PARTICLE_COLORS = ['#e3c56b', '#ff6464', '#57a7ff', '#52d69a', '#c08cff', '#ffffff'];

/** Convierte una casilla en porcentaje visual (centro de la casilla) según la orientación. */
export function squarePercent(square, orientation = 'w') {
  const file = 'abcdefgh'.indexOf(String(square ?? '')[0]);
  const rank = Number(String(square ?? '')[1]);
  if (file < 0 || !Number.isFinite(rank)) return { x: 50, y: 50 };
  const col = orientation === 'b' ? 7 - file : file;
  const row = orientation === 'b' ? rank - 1 : 8 - rank;
  return { x: ((col + 0.5) / 8) * 100, y: ((row + 0.5) / 8) * 100 };
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function createElement(tag, className, text = '') {
  const el = document.createElement(tag);
  el.className = className;
  if (text) el.textContent = text;
  return el;
}

/**
 * Reproduce un efecto en la capa indicada y lo retira al terminar.
 * @param {HTMLElement} layer Contenedor `.stream-effects-layer`.
 * @param {object} effect Efecto normalizado de `createEffect`.
 * @param {{orientation?: string}} options Orientación del tablero.
 * @returns {HTMLElement|null} Nodo del efecto o null.
 */
export function playStreamEffect(layer, effect, { orientation = 'w' } = {}) {
  if (!layer || !effect) return null;
  const def = effectDefinition(effect.type);
  if (!def) return null;
  const pos = squarePercent(effect.square, orientation);
  const node = createElement('div', `stream-fx fx-${effect.type} fx-intensity-${effect.intensity ?? 2}`);
  node.dataset.effectId = effect.id ?? '';
  node.dataset.effectType = effect.type;
  node.style.setProperty('--fx-x', `${pos.x}%`);
  node.style.setProperty('--fx-y', `${pos.y}%`);
  node.style.setProperty('--fx-duration', `${effect.duration ?? 1150}ms`);

  if (effect.type === 'explosion') {
    const core = createElement('span', 'fx-core');
    node.append(core);
    for (let i = 0; i < 18; i += 1) {
      const particle = createElement('span', 'fx-particle');
      const angle = (Math.PI * 2 * i) / 18 + randomBetween(-0.14, 0.14);
      const distance = randomBetween(38, 86) * (Number(effect.intensity) || 2) / 2;
      particle.style.setProperty('--tx', `${Math.cos(angle) * distance}px`);
      particle.style.setProperty('--ty', `${Math.sin(angle) * distance}px`);
      particle.style.setProperty('--size', `${randomBetween(5, 12)}px`);
      particle.style.setProperty('--rot', `${randomBetween(0, 360)}deg`);
      particle.style.setProperty('--delay', `${Math.round(randomBetween(0, 50))}ms`);
      particle.style.background = i % 3 === 0 ? '#fff4cf' : PARTICLE_COLORS[i % PARTICLE_COLORS.length];
      node.append(particle);
    }
  } else if (effect.type === 'confetti') {
    node.classList.add('fx-full-board');
    for (let i = 0; i < 34; i += 1) {
      const piece = createElement('i', 'fx-confetti-piece');
      piece.style.setProperty('--left', `${randomBetween(3, 97)}%`);
      piece.style.setProperty('--delay', `${randomBetween(0, 380)}ms`);
      piece.style.setProperty('--fall', `${randomBetween(280, 520)}px`);
      piece.style.setProperty('--drift', `${randomBetween(-70, 70)}px`);
      piece.style.setProperty('--rot', `${randomBetween(240, 980)}deg`);
      piece.style.background = PARTICLE_COLORS[i % PARTICLE_COLORS.length];
      node.append(piece);
    }
  } else if (effect.type === 'lightning') {
    node.innerHTML = `
      <svg class="fx-bolt" viewBox="0 0 100 100" aria-hidden="true">
        <path d="M58 2 24 54h23L34 98l44-60H54L70 2z"/>
      </svg>
      <span class="fx-bolt-ring"></span>
    `;
  } else if (effect.type === 'glow') {
    node.append(createElement('span', 'fx-glow-ring'), createElement('span', 'fx-glow-core'));
  } else if (effect.type === 'smoke') {
    node.classList.add('fx-full-board');
    for (let i = 0; i < 9; i += 1) {
      const puff = createElement('span', 'fx-smoke-puff');
      puff.style.setProperty('--x', `${pos.x + randomBetween(-24, 24)}%`);
      puff.style.setProperty('--y', `${pos.y + randomBetween(-18, 18)}%`);
      puff.style.setProperty('--delay', `${randomBetween(0, 180)}ms`);
      puff.style.setProperty('--scale', `${randomBetween(0.8, 1.8)}`);
      node.append(puff);
    }
  } else if (def.textKey) {
    const stamp = createElement('span', 'fx-stamp-text', t(def.textKey));
    node.append(stamp);
  }

  layer.append(node);
  const duration = Math.max(350, Number(effect.duration) || 1150);
  window.setTimeout(() => node.remove(), duration + 120);
  return node;
}

/** Vacía efectos activos de una capa. */
export function clearStreamEffects(layer) {
  if (layer) layer.replaceChildren();
}
