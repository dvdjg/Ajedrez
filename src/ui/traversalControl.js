/**
 * @file src/ui/traversalControl.js
 * @summary Componente desplegable para elegir cómo recorre el narrador las ramas de una explicación.
 * @requires lessonTraversal e i18n.
 * @usedBy LessonsView y CatalogView.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { TRAVERSAL_MODES, normalizeTraversalMode } from '../core/lessonTraversal.js';
import { t } from '../core/i18n/index.js';

const LABEL_KEYS = {
  depth: 'lessons.traversalDepth',
  breadth: 'lessons.traversalBreadth',
  main: 'lessons.traversalMain',
};

export class TraversalControl {
  constructor(select, { value = 'depth', onChange = null } = {}) {
    this.select = select;
    this.onChange = onChange;
    this.mode = normalizeTraversalMode(value);
    this.populate();
    this.setValue(this.mode);
    this.select?.addEventListener('change', () => {
      const mode = normalizeTraversalMode(this.select.value);
      this.setValue(mode);
      this.onChange?.(mode);
    });
  }

  populate() {
    if (!this.select) return;
    this.select.innerHTML = TRAVERSAL_MODES
      .map((mode) => `<option value="${mode}">${t(LABEL_KEYS[mode])}</option>`)
      .join('');
    this.select.setAttribute('aria-label', t('lessons.traversalLabel'));
  }

  setValue(mode) {
    this.mode = normalizeTraversalMode(mode);
    if (this.select && this.select.value !== this.mode) this.select.value = this.mode;
    return this.mode;
  }

  refreshLanguage() {
    if (!this.select) return;
    for (const option of this.select.querySelectorAll('option')) {
      option.textContent = t(LABEL_KEYS[normalizeTraversalMode(option.value)]);
    }
    this.select.setAttribute('aria-label', t('lessons.traversalLabel'));
    this.setValue(this.mode);
  }
}
