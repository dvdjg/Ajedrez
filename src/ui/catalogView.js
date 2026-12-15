/**
 * @file src/ui/catalogView.js
 * @summary Catálogo guiado con menús y submenús: aperturas, gambitos, finales, historia y desafíos.
 * @requires catalog, Chess, coach, openings, ChessBoard, App y componentes.
 * @usedBy App.
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { Game } from '../core/game.js';
import { CATALOG_CATEGORIES, CATALOG_ITEMS } from '../core/catalog.js';
import { describeMove } from '../core/coach.js';
import { detectOpening } from '../core/openings.js';
import { getSettings } from '../core/settings.js';
import { t } from '../core/i18n/index.js';
import { ChessBoard } from './board.js';
import { applyBoardAppearance } from './render.js';

/** Vista de catálogo con categorías, fichas y acciones de análisis, tutor y juego. */
export class CatalogView {
  constructor(app) {
    this.app = app;
    this.categoriesEl = document.getElementById('catalog-categories');
    this.itemsEl = document.getElementById('catalog-items');
    this.detailEl = document.getElementById('catalog-detail');
    this.boardEl = document.getElementById('catalog-board');
    this.categoryId = CATALOG_CATEGORIES[0].id;
    this.itemId = null;
    this.solutionShown = false;
    this.board = new ChessBoard(this.boardEl, {
      interactive: false,
      orientation: 'w',
      pieceSet: getSettings().pieceSet,
      showCoordinates: true,
      animate: false,
    });
    this.applyAppearance();
    this.bind();
  }

  bind() {
    document.getElementById('catalog-back').addEventListener('click', () => this.app.navigateBack());
    this.categoriesEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-catalog-category]');
      if (!button) return;
      this.categoryId = button.dataset.catalogCategory;
      this.itemId = null;
      this.renderItems();
      this.renderCategories();
      this.selectFirstItem();
    });
    this.itemsEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-catalog-item]');
      if (!button) return;
      this.itemId = button.dataset.catalogItem;
      this.solutionShown = false;
      this.renderItems();
      this.renderDetail();
    });
    document.getElementById('catalog-analyze').addEventListener('click', () => this.analyze());
    document.getElementById('catalog-play').addEventListener('click', () => this.playFromHere('engine'));
    document.getElementById('catalog-tutor').addEventListener('click', () => this.playFromHere('tutorial'));
    document.getElementById('catalog-listen').addEventListener('click', () => this.app.speak(this.currentTutorText, { silent: true }));
    document.getElementById('catalog-solution').addEventListener('click', () => this.showSolution());
  }

  activate() {
    this.applyAppearance();
    this.renderCategories();
    this.renderItems();
    this.selectFirstItem();
  }

  refresh() {
    this.applyAppearance();
    this.renderDetail();
  }

  refreshLanguage() {
    this.applyAppearance();
    this.renderCategories();
    this.renderItems();
    this.renderDetail();
  }

  refreshAppearance() {
    this.applyAppearance();
  }

  applyAppearance() {
    applyBoardAppearance(this.boardEl, getSettings(), this.board);
  }

  get currentItems() {
    return CATALOG_ITEMS.filter((item) => item.category === this.categoryId);
  }

  get currentItem() {
    return CATALOG_ITEMS.find((item) => item.id === this.itemId) ?? null;
  }

  selectFirstItem() {
    const first = this.currentItems[0];
    this.itemId = first?.id ?? null;
    this.solutionShown = false;
    this.renderItems();
    this.renderDetail();
  }

  renderCategories() {
    this.categoriesEl.innerHTML = '';
    for (const category of CATALOG_CATEGORIES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `catalog-category${category.id === this.categoryId ? ' is-active' : ''}`;
      button.dataset.catalogCategory = category.id;
      button.setAttribute('aria-pressed', String(category.id === this.categoryId));
      const title = document.createElement('strong');
      title.textContent = category.title;
      const subtitle = document.createElement('small');
      subtitle.textContent = category.subtitle;
      button.append(title, subtitle);
      this.categoriesEl.append(button);
    }
  }

  renderItems() {
    this.itemsEl.innerHTML = '';
    const groups = new Map();
    for (const item of this.currentItems) {
      const group = item.group ?? 'Selección esencial';
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(item);
    }
    for (const [group, items] of groups) {
      const section = document.createElement('div');
      section.className = 'catalog-group';
      const heading = document.createElement('h3');
      heading.className = 'catalog-group-title';
      heading.textContent = group;
      const list = document.createElement('div');
      list.className = 'catalog-group-items';
      for (const item of items) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `catalog-item${item.id === this.itemId ? ' is-active' : ''}`;
        button.dataset.catalogItem = item.id;
        button.setAttribute('aria-pressed', String(item.id === this.itemId));
        const title = document.createElement('strong');
        title.textContent = item.title;
        const subtitle = document.createElement('small');
        subtitle.textContent = `${item.level} · ${item.subtitle}`;
        button.append(title, subtitle);
        list.append(button);
      }
      section.append(heading, list);
      this.itemsEl.append(section);
    }
  }

  buildPosition(item) {
    const chess = new Chess();
    let lastMove = null;
    if (item.fen) {
      chess.load(item.fen);
    } else {
      for (const san of String(item.moves ?? '').split(/\s+/).filter(Boolean)) {
        const before = chess.fen();
        const move = chess.move(san);
        lastMove = { ...move, before, after: chess.fen() };
      }
    }
    return { chess, lastMove };
  }

  renderDetail() {
    const item = this.currentItem;
    if (!item) return;
    const { chess, lastMove } = this.buildPosition(item);
    this.board.setPosition(chess.fen(), { animate: false });
    this.board.setLastMove(lastMove ? { from: lastMove.from, to: lastMove.to } : null);
    this.board.setCheck(chess.inCheck() ? findKingSquare(chess, chess.turn()) : null);
    this.currentPosition = chess;
    this.currentItemData = item;
    this.currentTutorText = this.buildTutorText(item, chess, lastMove);
    document.getElementById('catalog-title').textContent = item.title;
    document.getElementById('catalog-subtitle').textContent = item.subtitle;
    document.getElementById('catalog-level').textContent = item.level;
    document.getElementById('catalog-description').textContent = item.description;
    document.getElementById('catalog-tutor-text').textContent = this.currentTutorText;
    const solutionRow = document.getElementById('catalog-solution-row');
    const solutionText = document.getElementById('catalog-solution-text');
    solutionRow.hidden = !item.solution;
    document.getElementById('catalog-solution').textContent = this.solutionShown ? t('catalog.hideSolution') : t('catalog.showSolution');
    solutionText.hidden = !this.solutionShown || !item.solution;
    solutionText.textContent = item.solution ? `${item.solution} · ${item.solutionText}` : '';
    document.getElementById('catalog-analyze').disabled = item.category === 'desafios';
  }

  buildTutorText(item, chess, lastMove) {
    if (item.solution) {
      return item.description;
    }
    if (!lastMove) return item.description;
    const history = chess.history();
    const opening = detectOpening(history);
    const previousOpening = history.length > 1 ? detectOpening(history.slice(0, -1)) : null;
    const text = describeMove({
      move: lastMove,
      fenBefore: lastMove.before,
      fenAfter: lastMove.after,
      ply: history.length - 1,
      quality: null,
      beforeAnalysis: null,
      opening,
      previousOpening,
      playerColor: null,
      commentaryLevel: 'extended',
    });
    return `${item.description} ${text}`;
  }

  analyze() {
    const item = this.currentItemData;
    if (!item) return;
    if (item.moves) {
      const probe = new Chess();
      for (const san of item.moves.split(/\s+/).filter(Boolean)) probe.move(san);
      const pgn = probe.pgn();
      this.app.openAnalysisPgn(pgn, item.title);
      return;
    }
    const game = new Game({ startFen: item.fen, title: item.title });
    this.app.openAnalysisGame(game, item.title);
  }

  playFromHere(mode) {
    const position = this.currentPosition;
    const item = this.currentItemData;
    if (!position || !item) return;
    if (item.category === 'desafios') {
      this.showSolution();
      return;
    }
    this.app.startGame({
      mode,
      color: position.turn(),
      startFen: position.fen(),
      levelId: getSettings().preferredLevel,
      tutorId: getSettings().preferredTutor,
    });
  }

  showSolution() {
    if (!this.currentItemData?.solution) return;
    this.solutionShown = true;
    this.renderDetail();
    const text = `${this.currentItemData.solution}. ${this.currentItemData.solutionText}`;
    if (getSettings().speechEnabled) this.app.speak(text, { silent: true });
  }
}

function findKingSquare(chess, color) {
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell?.type === 'k' && cell.color === color) return cell.square;
    }
  }
  return null;
}
