/**
 * @file src/core/i18n/index.js
 * @summary Resolución de idioma, traducciones, plurales, piezas y aplicación de atributos data-i18n*.
 * @requires Diccionarios es/en/pt/fr/de/it/ru/ro/ca/gl/eu y DOM.
 * @usedBy Todo el proyecto.
 * @see docs/REFERENCIA_CODIGO.md
 */

import es from './es.js';
import en from './en.js';
import fr from './fr.js';
import de from './de.js';
import it from './it.js';
import ru from './ru.js';
import ro from './ro.js';
import ca from './ca.js';
import gl from './gl.js';
import eu from './eu.js';
import pt from './pt.js';

export const LANGUAGES = [
  { code: 'es', label: 'Español' },
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'it', label: 'Italiano' },
  { code: 'ru', label: 'Русский' },
  { code: 'ro', label: 'Română' },
  { code: 'ca', label: 'Català' },
  { code: 'gl', label: 'Galego' },
  { code: 'eu', label: 'Euskara' },
  { code: 'pt', label: 'Português (Brasil)' },
];

const dictionaries = { es, en, fr, de, it, ru, ro, ca, gl, eu, pt };
const listeners = new Set();
let current = 'es';

export function getLanguage() {
  return current;
}

export function isSupportedLanguage(code) {
  return Object.hasOwn(dictionaries, code);
}

export function setLanguage(code, options = {}) {
  const next = isSupportedLanguage(code) ? code : 'es';
  current = next;
  document.documentElement.lang = next;
  applyStaticTranslations(document);
  if (!options.silent) {
    for (const listener of listeners) listener(next);
  }
  return next;
}

export function onLanguageChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function t(key, params = {}) {
  const value = lookup(current, key) ?? lookup('en', key) ?? lookup('es', key) ?? key;
  return interpolate(value, params);
}

export function tp(key, count, params = {}) {
  const plural = new Intl.PluralRules(current).select(count);
  const categories = plural === 'one' ? ['one', 'other'] : [plural, 'other'];
  let value = null;
  for (const category of categories) {
    value = lookup(current, `${key}.${category}`) ?? lookup('en', `${key}.${category}`);
    if (value != null) break;
  }
  if (value == null) {
    for (const category of categories) {
      value = lookup('es', `${key}.${category}`);
      if (value != null) break;
    }
  }
  if (value == null) return t(key, { ...params, count });
  return interpolate(value, { ...params, count });
}

export function moveCountLabel(plies) {
  const moves = Math.ceil((plies ?? 0) / 2);
  return tp('library.movesCount', moves);
}

export function gamesCountLabel(count) {
  return tp('library.countAll', count);
}

export function piece(type, form = 'nom') {
  const forms = lookup(current, `pieces.${type}`);
  if (forms) return forms[form] ?? forms.nom ?? forms;
  const fallback = lookup('es', `pieces.${type}`);
  return fallback?.[form] ?? fallback?.nom ?? type;
}

export function localizedLevelName(levelId) {
  return t(`level.${levelId}.name`);
}

export function localizedLevelDescription(levelId) {
  return t(`level.${levelId}.description`);
}

export function applyStaticTranslations(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((element) => {
    const key = element.dataset.i18n;
    if (key) element.textContent = t(key);
  });
  root.querySelectorAll('[data-i18n-html]').forEach((element) => {
    const key = element.dataset.i18nHtml;
    if (key) element.innerHTML = t(key);
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
    const key = element.dataset.i18nPlaceholder;
    if (key) element.placeholder = t(key);
  });
  root.querySelectorAll('[data-i18n-title]').forEach((element) => {
    const key = element.dataset.i18nTitle;
    if (key) element.title = t(key);
  });
  root.querySelectorAll('[data-i18n-aria]').forEach((element) => {
    const key = element.dataset.i18nAria;
    if (key) element.setAttribute('aria-label', t(key));
  });
  document.title = t('app.documentTitle');
}

function lookup(lang, key) {
  const dict = dictionaries[lang];
  if (!dict) return null;
  return key.split('.').reduce((value, part) => (value == null ? null : value[part]), dict);
}

function interpolate(value, params) {
  if (typeof value !== 'string') {
    if (value && typeof value === 'object' && typeof value.text === 'string') return interpolate(value.text, params);
    return String(value ?? '');
  }
  return value.replace(/\{(\w+)\}/g, (match, name) => (params[name] == null ? match : String(params[name])));
}

export function formatList(items, conjunction = 'y') {
  const list = items.filter(Boolean);
  if (list.length <= 1) return list.join('');
  const last = list.pop();
  return `${list.join(', ')} ${conjunction} ${last}`;
}
