/**
 * @file src/ui/historyView.js
 * @summary Sección de historia del ajedrez: fichas, imágenes con crédito, anécdotas y enlaces.
 * @requires history, i18n y DOM.
 * @usedBy App.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { HISTORY_ENTRIES } from '../core/history.js';
import { t } from '../core/i18n/index.js';

/** Vista estática de historia con tarjetas localizadas y créditos de imágenes. */
export class HistoryView {
  constructor(app) {
    this.app = app;
    this.list = document.getElementById('history-list');
    this.note = document.getElementById('history-note');
    this.backButton = document.getElementById('history-back');
    this.bind();
  }

  bind() {
    this.backButton.addEventListener('click', () => this.app.navigateBack());
  }

  activate() {
    this.render();
  }

  refresh() {
    this.render();
  }

  refreshLanguage() {
    this.render();
  }

  render() {
    this.list.innerHTML = '';
    this.note.textContent = t('history.note');
    for (const entry of HISTORY_ENTRIES) {
      this.list.append(this.renderCard(entry));
    }
  }

  renderCard(entry) {
    const article = document.createElement('article');
    article.className = 'card history-card';

    const figure = document.createElement('figure');
    figure.className = 'history-figure';
    const image = document.createElement('img');
    image.src = entry.image;
    image.alt = `${entry.name} (${entry.years})`;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.width = 360;
    figure.append(image);

    const credit = document.createElement('figcaption');
    credit.className = 'history-credit';
    const creditText = t('history.credit', { artist: entry.artist, license: entry.license });
    const sourceLink = document.createElement('a');
    sourceLink.href = entry.source;
    sourceLink.target = '_blank';
    sourceLink.rel = 'noopener noreferrer';
    sourceLink.textContent = creditText;
    credit.append(sourceLink);
    if (entry.licenseUrl) {
      const licenseLink = document.createElement('a');
      licenseLink.href = entry.licenseUrl;
      licenseLink.target = '_blank';
      licenseLink.rel = 'noopener noreferrer';
      licenseLink.textContent = entry.license;
      licenseLink.setAttribute('aria-label', entry.license);
      credit.append(' · ', licenseLink);
    }
    figure.append(credit);

    const body = document.createElement('div');
    body.className = 'history-body';
    const top = document.createElement('header');
    top.className = 'history-head';
    const identity = document.createElement('div');
    const role = document.createElement('span');
    role.className = 'history-role';
    role.textContent = t(`history.entries.${entry.key}.role`);
    const name = document.createElement('h2');
    name.textContent = entry.name;
    const years = document.createElement('span');
    years.className = 'history-years';
    years.textContent = entry.years;
    identity.append(role, name, years);
    top.append(identity);

    const title = document.createElement('h3');
    title.className = 'history-title';
    title.textContent = t(`history.entries.${entry.key}.title`);
    const text = document.createElement('p');
    text.textContent = t(`history.entries.${entry.key}.body`);
    const fact = document.createElement('p');
    fact.className = 'history-fact';
    fact.textContent = `★ ${t(`history.entries.${entry.key}.fact`)}`;
    const articleLink = document.createElement('a');
    articleLink.className = 'history-link';
    articleLink.href = entry.link;
    articleLink.target = '_blank';
    articleLink.rel = 'noopener noreferrer';
    articleLink.textContent = `${t('history.sourceLabel')} ↗`;

    body.append(top, title, text, fact, articleLink);
    article.append(figure, body);
    return article;
  }
}
