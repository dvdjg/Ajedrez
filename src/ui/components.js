/**
 * @file src/ui/components.js
 * @summary Componentes accesibles compartidos: iconos, modales, confirmación, toasts, promoción y barra de evaluación.
 * @requires DOM y estilos del proyecto.
 * @usedBy Todas las vistas.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { t } from '../core/i18n/index.js';
import { pieceAssetName } from '../core/settings.js';
import { clamp } from '../core/util.js';

const modalStack = [];

export function icon(name, className = 'ic') {
  return `<svg class="${className}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

/** Crea un modal accesible, atrapa el foco y devuelve un controlador con `close()`. */
export function showModal({
  title = '',
  body = '',
  actions = [],
  className = '',
  dismissible = true,
  onClose = null,
  initialFocus = null,
} = {}) {
  const root = document.getElementById('modal-root');
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal ${className}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head">
        <h2 id="modal-title">${title}</h2>
        ${dismissible ? `<button class="icon-btn modal-close" type="button" aria-label="${t('common.close')}">${icon('x')}</button>` : ''}
      </div>
      <div class="modal-body"></div>
      <div class="modal-actions"></div>
    </div>
  `;
  const bodyEl = backdrop.querySelector('.modal-body');
  if (body instanceof Node) bodyEl.append(body);
  else bodyEl.innerHTML = body;

  const actionsEl = backdrop.querySelector('.modal-actions');
  if (actions.length) {
    for (const action of actions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `btn ${action.variant ?? 'btn-ghost'}`;
      button.innerHTML = action.label;
      button.addEventListener('click', async () => {
        const shouldClose = action.close !== false;
        if (action.onClick) await action.onClick();
        if (shouldClose) close();
      });
      actionsEl.append(button);
      if (action.primary) button.dataset.primary = '1';
    }
  } else {
    actionsEl.remove();
  }

  const previousFocus = document.activeElement;
  const close = () => {
    const index = modalStack.indexOf(entry);
    if (index >= 0) modalStack.splice(index, 1);
    backdrop.classList.add('closing');
    setTimeout(() => backdrop.remove(), 140);
    document.removeEventListener('keydown', onKeydown, true);
    if (onClose) onClose();
    if (previousFocus instanceof HTMLElement) previousFocus.focus?.({ preventScroll: true });
  };
  const onKeydown = (event) => {
    if (modalStack[modalStack.length - 1] !== entry) return;
    if (event.key === 'Escape' && dismissible) {
      event.preventDefault();
      close();
    }
    if (event.key === 'Tab') trapFocus(event, backdrop);
  };
  backdrop.querySelector('.modal-close')?.addEventListener('click', close);
  if (dismissible) {
    backdrop.addEventListener('mousedown', (event) => {
      if (event.target === backdrop) close();
    });
  }
  document.addEventListener('keydown', onKeydown, true);
  root.append(backdrop);
  const entry = { close, backdrop };
  modalStack.push(entry);
  requestAnimationFrame(() => {
    backdrop.classList.add('visible');
    const focusTarget =
      (typeof initialFocus === 'string' ? backdrop.querySelector(initialFocus) : null) ??
      backdrop.querySelector('[data-primary]') ??
      backdrop.querySelector('.modal-close') ??
      backdrop.querySelector('button, input, textarea, select');
    focusTarget?.focus?.({ preventScroll: true });
  });
  return { close, element: backdrop, body: bodyEl };
}

export function closeTopModal() {
  const entry = modalStack[modalStack.length - 1];
  entry?.close();
}

export function confirmDialog({
  title,
  message,
  confirmLabel = t('common.confirm'),
  cancelLabel = t('common.cancel'),
  danger = false,
}) {
  return new Promise((resolve) => {
    let settled = false;
    const modal = showModal({
      title,
      body: `<p class="modal-text">${message}</p>`,
      className: 'modal-small',
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      },
      actions: [
        { label: cancelLabel, variant: 'btn-ghost', onClick: () => {} },
        {
          label: confirmLabel,
          variant: danger ? 'btn-danger' : 'btn-primary',
          primary: true,
          onClick: () => {
            settled = true;
            resolve(true);
          },
        },
      ],
    });
    modal.element.addEventListener('mousedown', (event) => {
      if (event.target === modal.element && !settled) {
        settled = true;
        resolve(false);
      }
    });
  });
}

export function showToast(message, type = 'info', duration = 3400) {
  const root = document.getElementById('toast-root');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  const iconName = type === 'error' ? 'alert' : type === 'success' ? 'check' : 'info';
  toast.innerHTML = `${icon(iconName)}<span></span>`;
  toast.querySelector('span').textContent = message;
  root.append(toast);
  requestAnimationFrame(() => toast.classList.add('visible'));
  setTimeout(() => {
    toast.classList.remove('visible');
    setTimeout(() => toast.remove(), 250);
  }, duration);
}

export function promotionDialog(color, pieceSet) {
  return new Promise((resolve) => {
    let settled = false;
    const pieceNames = { q: 'dama', r: 'torre', b: 'alfil', n: 'caballo' };
    const marks = { q: 'Q', r: 'R', b: 'B', n: 'N' };
    const body = document.createElement('div');
    body.className = 'promotion-grid';
    for (const type of ['q', 'r', 'b', 'n']) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'promotion-option';
      button.innerHTML = `<img src="assets/pieces/${pieceAssetName(pieceSet, `${color}${type.toUpperCase()}`)}" alt="${pieceNames[type]}"><span>${marks[type]}</span>`;
      button.addEventListener('click', () => {
        settled = true;
        modal.close();
        resolve(type);
      });
      body.append(button);
    }
    const modal = showModal({
      title: t('game.promotionTitle'),
      body,
      className: 'modal-promotion modal-small',
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      },
      actions: [{ label: t('common.cancel'), variant: 'btn-ghost', onClick: () => {} }],
    });
  });
}

function trapFocus(event, container) {
  const focusable = [...container.querySelectorAll('button, input, textarea, select, a[href], [tabindex]:not([tabindex="-1"])')].filter(
    (element) => !element.disabled && element.offsetParent !== null,
  );
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/** Barra visual de evaluación; recibe análisis del analista y aplica orientación/valor. */
export class EvalBar {
  constructor(element, options = {}) {
    this.element = element;
    this.orientation = options.orientation ?? 'w';
    this.element.classList.add('evalbar');
    this.element.innerHTML = '<div class="evalbar-white"></div><span class="evalbar-label"></span>';
    this.white = this.element.querySelector('.evalbar-white');
    this.label = this.element.querySelector('.evalbar-label');
    this.setValue(null);
  }

  setOrientation(orientation) {
    this.orientation = orientation;
    this.element.classList.toggle('flipped', orientation === 'b');
    this.applyLast();
  }

  setValue(whiteShare, text = '') {
    this.lastShare = whiteShare;
    this.lastText = text;
    // La altura/ancho reales los decide el CSS con --eval-share. Un height inline
    // de la vista vertical sobrescribía también el layout horizontal y dejaba la
    // barra vertical siempre al 50 % (empate). Por eso se limpia siempre.
    this.white.style.height = '';
    if (whiteShare == null) {
      this.element.classList.add('is-empty');
      this.element.style.setProperty('--eval-share', '50%');
      this.label.textContent = '—';
      return;
    }
    this.element.classList.remove('is-empty');
    this.element.style.setProperty('--eval-share', `${clamp(whiteShare * 100, 3, 97)}%`);
    this.label.textContent = text;
  }

  setAnalysis(analysis) {
    if (!analysis) {
      this.setValue(null);
      return;
    }
    const mate = analysis.mateForWhite;
    let share;
    let text;
    if (Number.isFinite(mate)) {
      share = mate > 0 ? 0.97 : 0.03;
      text = mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
    } else {
      const cp = analysis.scoreWhiteCp ?? 0;
      share = 1 / (1 + Math.exp(-cp / 320));
      const pawns = cp / 100;
      text = `${pawns >= 0 ? '+' : ''}${pawns.toFixed(Math.abs(pawns) >= 10 ? 0 : 1)}`;
    }
    this.setValue(share, text);
  }

  applyLast() {
    if (this.lastShare != null) this.setValue(this.lastShare, this.lastText);
  }
}

export function setButtonLoading(button, loading, label) {
  if (!button) return;
  if (loading) {
    button.dataset.original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="spinner"></span>${label ?? ''}`;
  } else {
    button.disabled = false;
    if (button.dataset.original) {
      button.innerHTML = button.dataset.original;
      delete button.dataset.original;
    }
  }
}
