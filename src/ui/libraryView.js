/**
 * @file src/ui/libraryView.js
 * @summary Biblioteca de partidas: búsqueda, tarjetas, reanudar, analizar, exportar, copiar y borrar.
 * @requires storage, i18n, componentes y utilidades.
 * @usedBy App, HomeView y AnalysisView.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { gamesCountLabel, moveCountLabel, t } from '../core/i18n/index.js';
import { getLevel } from '../core/levels.js';
import { buildGameShareText, commentaryLevelLabel } from '../core/game.js';
import { openingDisplayName } from '../core/openings.js';
import { listGames } from '../core/storage.js';
import { copyText, downloadText, formatDate } from '../core/util.js';
import { confirmDialog, icon, showToast } from './components.js';
import { hasCustomGameTitle } from '../core/titles.js';
import { recordResultInfo } from './render.js';
import { diamondBadgeHtml } from './diamondBadge.js';

/** Biblioteca: búsqueda, tarjetas de partidas y acciones de reanudar, analizar, exportar, copiar y borrar. */
export class LibraryView {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('screen-library');
    this.list = document.getElementById('library-list');
    this.count = document.getElementById('library-count');
    this.search = document.getElementById('library-search');
    this.query = '';
    this.bind();
  }

  bind() {
    document.getElementById('library-back').addEventListener('click', () => this.app.navigateBack());
    document.getElementById('library-import').addEventListener('click', () => {
      this.app.showImportPgnDialog({
        saveToLibrary: true,
        onLoaded: ({ record }) => {
          this.refresh();
          if (record) this.app.openAnalysisRecord(record);
        },
      });
    });
    document.getElementById('library-new').addEventListener('click', () => this.app.navigate('home'));
    this.search.addEventListener('input', () => {
      this.query = this.search.value.trim().toLowerCase();
      this.render();
    });
    this.list.addEventListener('click', (event) => {
      const action = event.target.closest('[data-action]');
      if (!action) return;
      const card = action.closest('[data-game-id]');
      if (!card) return;
      const id = card.dataset.gameId;
      const record = listGames().find((game) => game.id === id);
      if (!record) return;
      const name = action.dataset.action;
      if (name === 'analyze') this.app.openAnalysisRecord(record);
      if (name === 'continue') {
        this.app.navigate('game');
        this.app.views.game.resume(record);
      }
      if (name === 'export') {
        const filename = `${(record.title || 'partida').replace(/[^\w\-]+/g, '_')}.pgn`;
        downloadText(filename, record.pgn);
        showToast(t('library.exportedToast'), 'success');
      }
      if (name === 'copy') {
        const playable = record.mode !== 'analysis';
        const text = playable ? (buildGameShareText(record) || record.pgn) : record.pgn;
        copyText(text)
          .then((copied) => {
            if (!copied) throw new Error('copy-failed');
            showToast(t(playable ? 'game.copiedGameToast' : 'library.copiedToast'), 'success', 4000);
          })
          .catch(() => showToast(t('game.copyGameError'), 'error', 3200));
      }
      if (name === 'delete') this.confirmDelete(record);
    });
  }

  activate() {
    this.refresh();
  }

  refresh() {
    this.search.placeholder = t('library.search');
    this.render();
  }

  refreshLanguage() {
    this.refresh();
  }

  filteredGames() {
    const games = listGames();
    if (!this.query) return games;
    return games.filter((record) => {
      const haystack = [
        record.title,
        record.white,
        record.black,
        record.opening?.name,
        record.pgn,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(this.query);
    });
  }

  render() {
    const all = listGames();
    const games = this.filteredGames();
    this.count.textContent = all.length ? gamesCountLabel(all.length) : '';
    this.list.innerHTML = '';
    if (!games.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const title = all.length ? t('library.noResults') : t('library.emptyTitle');
      const text = all.length ? t('library.search') : t('library.emptyText');
      empty.innerHTML = `
        <span class="empty-icon">${icon('library')}</span>
        <h2>${title}</h2>
        <p>${text}</p>
        <div class="empty-actions">
          <button class="btn btn-primary" type="button" data-empty-import>${icon('upload')}<span>${t('library.importPgn')}</span></button>
          <button class="btn btn-ghost" type="button" data-empty-new>${icon('plus')}<span>${t('common.newGame')}</span></button>
        </div>
      `;
      this.list.append(empty);
      empty.querySelector('[data-empty-import]')?.addEventListener('click', () => document.getElementById('library-import').click());
      empty.querySelector('[data-empty-new]')?.addEventListener('click', () => this.app.navigate('home'));
      return;
    }
    for (const record of games) {
      this.list.append(this.buildCard(record));
    }
  }

  buildCard(record) {
    const card = document.createElement('article');
    const hasTitle = hasCustomGameTitle(record);
    card.className = `game-card${hasTitle ? ' is-titled' : ''}`;
    card.dataset.gameId = record.id;
    const result = recordResultInfo(record);
    const moves = record.moves ?? 0;
    const level = record.levelId ? t(`level.${getLevel(record.levelId).id}.name`) : '';
    const mode = record.mode === 'tutorial'
      ? t('library.modeTutorial')
      : record.mode === 'analysis'
        ? t('library.modeImported')
        : record.chess960
          ? t('library.modeChess960')
          : t('library.modeEngine');
    const opening = record.opening
      ? openingDisplayName(record.opening, document.documentElement.lang)
      : record.chess960 ? t('library.chess960Start') : t('game.openingUnknown');
    const date = record.updatedAt ?? record.createdAt ?? Date.now();
    const isOpen = result.kind === 'open' && (record.mode === 'engine' || record.mode === 'tutorial');
    const diamond = diamondBadgeHtml(record, { small: true });
    const commentary = record.commentaryMax
      ? t('library.commentarySummary', { level: commentaryLevelLabel(record.commentaryMax) })
      : '';
    const copyLabel = t(record.mode === 'analysis' ? 'library.copyPgn' : 'game.copyGame');
    card.innerHTML = `
      <div class="game-card-top">
        <div class="game-card-title">
          ${hasTitle ? `<strong class="game-title-main">${escape(record.title)}</strong><small>${escape(record.white || t('common.white'))} — ${escape(record.black || t('common.black'))}</small>` : `<strong>${escape(record.white || t('common.white'))} — ${escape(record.black || t('common.black'))}</strong>`}
        </div>
        <div class="game-card-badges">
          <span class="result-badge ${result.kind}">${t(result.textKey)}</span>
          ${diamond}
        </div>
      </div>
      <div class="game-card-opening">${escape(opening)}${record.autoSaved ? `<span class="auto-badge">${t('library.autoSaved')}</span>` : ''}</div>
      <div class="game-card-meta">
        <span>${formatDate(date)}</span>
        <span class="dot"></span>
        <span>${moveCountLabel(moves)}</span>
        <span class="dot"></span>
        <span>${mode}${level ? ` · ${level}` : ''}</span>
        ${commentary ? `<span class="dot"></span><span class="game-card-commentary">${escape(commentary)}</span>` : ''}
      </div>
      <div class="game-card-actions">
        <button class="btn btn-secondary btn-sm" type="button" data-action="analyze">${icon('chart')}<span>${t('library.analyze')}</span></button>
        ${isOpen ? `<button class="btn btn-primary btn-sm" type="button" data-action="continue">${icon('play')}<span>${t('library.continueGame')}</span></button>` : ''}
        <button class="icon-btn" type="button" data-action="copy" title="${copyLabel}" aria-label="${copyLabel}">${icon('copy')}</button>
        <button class="icon-btn" type="button" data-action="export" title="${t('library.exportPgn')}" aria-label="${t('library.exportPgn')}">${icon('download')}</button>
        <button class="icon-btn" type="button" data-action="delete" title="${t('library.delete')}" aria-label="${t('library.delete')}">${icon('trash')}</button>
      </div>
    `;
    return card;
  }

  async confirmDelete(record) {
    const confirmed = await confirmDialog({
      title: t('library.deleteTitle'),
      message: t('library.deleteText'),
      confirmLabel: t('common.delete'),
      danger: true,
    });
    if (!confirmed) return;
    this.app.deleteGame(record.id);
    showToast(t('library.deletedToast'), 'success');
    this.refresh();
  }
}

function escape(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
