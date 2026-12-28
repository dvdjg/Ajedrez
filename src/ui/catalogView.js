/**
 * @file src/ui/catalogView.js
 * @summary Catálogo guiado: menús, recorrido explicado jugada a jugada, reseñas, continuación y acciones.
 * @requires catalog, catalogNotes, Chess, coach, openings, ChessBoard, App y componentes.
 * @usedBy App.
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { Game } from '../core/game.js';
import { CATALOG_CATEGORIES, CATALOG_ITEMS } from '../core/catalog.js';
import { CATALOG_NOTES } from '../core/catalogNotes.js';
import { recordActivity } from '../core/profile.js';
import { describeMove } from '../core/coach.js';
import { detectOpening } from '../core/openings.js';
import { getSettings, updateSettings } from '../core/settings.js';
import { getLanguage, t } from '../core/i18n/index.js';
import { friendlyMoveName, figurineSan } from '../core/moveText.js';
import { humanizeTutorText } from '../core/tutorSpeechHumanize.js';
import { buildStudyMoveSpeech, spokenMoveName, studySpeechWithoutMove } from '../core/tutorSpeech.js';
import { ChessBoard } from './board.js';
import { applyBoardAppearance } from './render.js';
import { LessonsView } from './lessonsView.js';
import { showToast } from './components.js';
import { openMoveWalkthrough } from './moveWalkthroughPlayer.js';
import { prepareMoveExplanation } from './moveExplanation.js';
import { buildVariationTree, isVariationItem, registerVariationLines } from '../core/catalogVariations.js';
import { loadOpeningDatabase, searchCatalog } from '../core/catalogSearch.js';
import { findOpeningTransposition } from '../core/openingTranspositions.js';
import { formatBranchNarration, relevantBranchNarration } from '../core/branchNarration.js';
import { animateBoardStep, clearBoardNarrationCues, previewBoardLine, showBoardNarrationCues } from './narrationMarks.js';
import { createSpeechSync, findSpeechCueIndices } from './speechSync.js';
import { branchProbabilities, normalizeTraversalMode } from '../core/lessonTraversal.js';
import { TraversalControl } from './traversalControl.js';
import { moveLabel } from '../core/lessons.js';

const AUTOPLAY_MS = 3200;
const LESSONS_CATEGORY_ID = 'lecciones';

/** Vista de catálogo con submenús, recorrido explicado, reseñas y acciones de análisis/juego. */
export class CatalogView {
  constructor(app) {
    this.app = app;
    this.categoriesEl = document.getElementById('catalog-categories');
    this.itemsEl = document.getElementById('catalog-items');
    this.boardEl = document.getElementById('catalog-board');
    this.catalogLayout = document.getElementById('catalog-layout') ?? document.querySelector('#screen-catalog .catalog-layout');
    this.lessonsLayout = document.getElementById('catalog-lessons-layout');
    this.shellEl = document.getElementById('catalog-shell');
    this.pickerEl = document.getElementById('catalog-picker');
    this.pickerToggle = document.getElementById('catalog-picker-toggle');
    this.pickerLabel = document.getElementById('catalog-picker-label');
    this.pickerClose = document.getElementById('catalog-picker-close');
    this.pickerItems = document.getElementById('catalog-picker-items');
    this.pickerOpen = true;
    this.sourceLink = document.getElementById('catalog-source-link');
    this.movesPanel = document.getElementById('catalog-moves-panel');
    this.movesList = document.getElementById('catalog-moves-list');
    this.movesMeta = document.getElementById('catalog-moves-meta');
    this.branchesEl = document.getElementById('catalog-branches');
    this.searchForm = document.getElementById('catalog-search-form');
    this.searchInput = document.getElementById('catalog-search');
    this.searchClear = document.getElementById('catalog-search-clear');
    this.searchStatusEl = document.getElementById('catalog-search-status');
    this.searchResultsEl = document.getElementById('catalog-search-results');
    this.nextButton = document.getElementById('catalog-step-next');
    this.endButton = document.getElementById('catalog-step-end');
    this.traversalSelect = document.getElementById('catalog-traversal');
    this.categoryId = CATALOG_CATEGORIES[0].id;
    this.itemId = null;
    this.solutionShown = false;
    this.challengeResult = null;
    this.challengeFinal = null;
    this.challengeRecorded = false;
    this.itemRecorded = false;
    this.steps = [];
    this.stepIndex = 0;
    this.rootTree = [];
    this.tree = [];
    this.path = [];
    this.previewNodes = [];
    this.authoredSans = [];
    this.stepCache = new Map();
    this.hasBranching = false;
    this.branchMenuOpen = false;
    this.traversalMode = 'depth';
    this.currentTransposition = null;
    this.lastTransposition = null;
    this.currentSpeechAlternatives = [];
    this.searchQuery = '';
    this.searchActive = false;
    this.searchTimer = null;
    this.searchItemCache = new Map();
    this.remoteOpenings = null;
    this.openingDatabaseState = 'idle';
    this.openingDatabasePromise = null;
    this.playing = false;
    this.timer = null;
    this.waitResolve = null;
    this.playToken = 0;
    this.currentTutorText = '';
    this.currentSpokenText = '';
    this.moveExplanation = null;
    this.moveExplanationLoading = false;
    this.moveExplanationToken = 0;
    this.narrationSelect = document.getElementById('catalog-narration-mode');
    this.board = new ChessBoard(this.boardEl, {
      interactive: false,
      orientation: 'w',
      pieceSet: getSettings().pieceSet,
      showCoordinates: true,
      animate: false,
      onSelect: (square) => this.handleChallengeSelect(square),
      onMove: (move) => this.handleChallengeMove(move),
    });
    this.lessonsView = this.lessonsLayout ? new LessonsView(app) : null;
    this.traversalControl = new TraversalControl(this.traversalSelect, {
      value: this.traversalMode,
      onChange: (mode) => this.setTraversalMode(mode),
    });
    this.applyAppearance();
    this.bind();
    this.setPickerOpen(this.pickerOpen);
  }

  bind() {
    document.getElementById('catalog-back').addEventListener('click', () => this.app.navigateBack());
    this.categoriesEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-catalog-category]');
      if (!button) return;
      this.selectCategory(button.dataset.catalogCategory);
    });
    this.itemsEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-catalog-item]');
      if (!button) return;
      this.selectItem(button.dataset.catalogItem);
    });
    document.getElementById('catalog-analyze').addEventListener('click', () => this.analyze());
    document.getElementById('catalog-play').addEventListener('click', () => this.playFromHere('engine'));
    document.getElementById('catalog-tutor').addEventListener('click', () => this.playFromHere('tutorial'));
    document.getElementById('catalog-listen').addEventListener('click', () => this.speakCurrent());
    this.explainMoveButton = document.getElementById('catalog-explain-move');
    this.explainMoveButton?.addEventListener('click', () => this.explainCurrentMove());
    this.narrationSelect?.addEventListener('change', () => {
      const enabled = this.narrationSelect.value !== 'off';
      updateSettings({ speechEnabled: enabled });
      if (!enabled) {
        this.pause();
        this.app.speech?.cancel?.();
      }
    });
    document.getElementById('catalog-solution').addEventListener('click', () => this.showSolution());
    document.getElementById('catalog-step-prev').addEventListener('click', () => { this.pause(); this.goToStep(this.stepIndex - 1, true, { openMenu: true }); });
    this.nextButton.addEventListener('click', () => this.handleNextNavigation());
    document.getElementById('catalog-step-start').addEventListener('click', () => { this.pause(); this.goToStep(0, true); });
    document.getElementById('catalog-step-end').addEventListener('click', () => { this.pause(); this.goToStep(this.steps.length, true); });
    document.getElementById('catalog-step-play').addEventListener('click', () => this.togglePlay());
    this.pickerToggle?.addEventListener('click', () => this.setPickerOpen(!this.pickerOpen));
    this.pickerClose?.addEventListener('click', () => this.setPickerOpen(false));
    this.searchForm?.addEventListener('submit', (event) => {
      event.preventDefault();
      this.loadSearchDatabase();
      this.renderSearchResults();
    });
    this.searchInput?.addEventListener('input', () => this.handleSearchInput());
    this.searchClear?.addEventListener('click', () => {
      this.clearSearch();
      this.searchInput?.focus();
    });
    this.searchResultsEl?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-catalog-search-id]');
      if (!button) return;
      this.selectSearchItem(button.dataset.catalogSearchId);
    });
    this.branchesEl?.addEventListener('click', (event) => {
      const back = event.target.closest('[data-catalog-action="back-branch"]');
      if (back) {
        this.backToBranchPoint();
        return;
      }
      const button = event.target.closest('[data-catalog-branch]');
      if (!button) return;
      this.playBranch(button.dataset.catalogBranch);
    });
    this.movesList?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-catalog-step]');
      if (!button) return;
      this.pause();
      this.goToStep(Number(button.dataset.catalogStep), true);
    });
  }

  activate() {
    this.applyAppearance();
    this.lessonsView?.applyAppearance();
    this.renderCategories();
    if (this.categoryId === LESSONS_CATEGORY_ID && this.lessonsView) {
      if (this.catalogLayout) this.catalogLayout.hidden = true;
      this.lessonsLayout.hidden = false;
      this.renderItems();
      this.lessonsView.activate();
      return;
    }
    if (this.catalogLayout) this.catalogLayout.hidden = false;
    if (this.lessonsLayout) this.lessonsLayout.hidden = true;
    this.selectFirstItem();
  }

  setPickerOpen(open) {
    this.pickerOpen = Boolean(open);
    if (this.pickerEl) this.pickerEl.hidden = !this.pickerOpen;
    if (this.shellEl) this.shellEl.classList.toggle('is-picker-closed', !this.pickerOpen);
    if (this.pickerToggle) this.pickerToggle.setAttribute('aria-expanded', String(this.pickerOpen));
    if (this.pickerLabel) this.pickerLabel.textContent = t(this.pickerOpen ? 'catalog.hideOptions' : 'catalog.changeOption');
  }

  deactivate() {
    this.pause();
    this.closeMoveExplanation({ restore: false });
    this.lessonsView?.deactivate?.();
    this.app.speech?.cancel?.();
  }

  refresh() {
    this.applyAppearance();
    if (this.categoryId === LESSONS_CATEGORY_ID && this.lessonsView) {
      this.lessonsView.refresh();
      return;
    }
    this.renderDetail();
  }

  refreshLanguage() {
    this.applyAppearance();
    this.traversalControl?.refreshLanguage();
    this.lessonsView?.refreshLanguage?.();
    this.renderCategories();
    this.setPickerOpen(this.pickerOpen);
    if (this.categoryId === LESSONS_CATEGORY_ID) {
      if (this.searchActive) this.renderSearchResults();
      return;
    }
    this.renderItems();
    this.renderDetail();
    if (this.searchActive) this.renderSearchResults();
  }

  refreshAppearance() {
    this.applyAppearance();
    this.lessonsView?.refreshAppearance?.();
  }

  applyAppearance() {
    applyBoardAppearance(this.boardEl, getSettings(), this.board);
  }

  /** Cambia de categoría y muestra la primera ficha o el panel de lecciones. */
  selectCategory(id) {
    this.pause();
    this.closeMoveExplanation({ restore: false });
    this.lessonsView?.pause?.();
    this.lessonsView?.stopSpeech?.();
    if (this.searchActive) this.clearSearch({ rerender: false });
    this.categoryId = id === LESSONS_CATEGORY_ID ? LESSONS_CATEGORY_ID : (CATALOG_CATEGORIES.some((category) => category.id === id) ? id : CATALOG_CATEGORIES[0].id);
    if (this.categoryId === LESSONS_CATEGORY_ID && !this.lessonsView) this.categoryId = CATALOG_CATEGORIES[0].id;
    this.itemId = null;
    this.renderCategories();
    if (this.categoryId === LESSONS_CATEGORY_ID) {
      if (this.catalogLayout) this.catalogLayout.hidden = true;
      this.lessonsLayout.hidden = false;
      this.renderItems();
      this.lessonsView.activate();
      return;
    }
    this.lessonsView?.deactivate?.();
    if (this.catalogLayout) this.catalogLayout.hidden = false;
    if (this.lessonsLayout) this.lessonsLayout.hidden = true;
    this.selectFirstItem();
  }

  get currentItems() {
    if (this.categoryId === LESSONS_CATEGORY_ID) return [];
    return CATALOG_ITEMS.filter((item) => item.category === this.categoryId);
  }

  resolveItem(id) {
    return CATALOG_ITEMS.find((item) => item.id === id) ?? this.searchItemCache.get(id) ?? CATALOG_ITEMS[0];
  }

  get currentItem() {
    return CATALOG_ITEMS.find((item) => item.id === this.itemId) ?? this.searchItemCache.get(this.itemId) ?? null;
  }

  selectFirstItem() {
    const first = this.currentItems[0];
    if (first) this.selectItem(first.id);
  }

  /** Selecciona una ficha del catálogo y reinicia su recorrido. */
  setTraversalMode(mode) {
    this.traversalMode = normalizeTraversalMode(mode);
    this.traversalControl?.setValue(this.traversalMode);
  }

  selectItem(id) {
    this.pause();
    this.app.speech?.cancel?.();
    this.itemId = this.resolveItem(id).id;
    this.solutionShown = false;
    this.challengeResult = null;
    this.challengeFinal = null;
    this.challengeRecorded = false;
    this.itemRecorded = false;
    this.currentTransposition = null;
    this.lastTransposition = null;
    const item = this.currentItem;
    this.hasBranching = isVariationItem(item);
    this.authoredSans = item?.moves && !item.fen ? String(item.moves).split(/\s+/).filter(Boolean) : [];
    this.rootTree = buildVariationTree(item);
    this.stepCache = new Map();
    this.buildSteps(item).forEach((step, index) => {
      this.stepCache.set(this.authoredSans.slice(0, index + 1).join(' '), step);
    });
    this.path = [];
    let branches = this.rootTree;
    if (!this.hasBranching) {
      for (const san of this.authoredSans) {
        const node = branches.find((branch) => branch.san === san);
        if (!node) break;
        this.path.push(node);
        branches = node.children;
      }
    }
    this.branchMenuOpen = false;
    this.rebuildPreview();
    this.stepIndex = this.hasBranching ? 0 : this.path.length;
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
    if (this.searchActive) {
      if (this.pickerItems) this.pickerItems.hidden = true;
      return;
    }
    if (this.pickerItems) this.pickerItems.hidden = this.categoryId === LESSONS_CATEGORY_ID;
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

  buildSteps(item) {
    const steps = [];
    if (!item?.moves || item.fen) return steps;
    const chess = new Chess();
    const sans = String(item.moves).split(/\s+/).filter(Boolean);
    sans.forEach((san, ply) => {
      const before = chess.fen();
      const historyBefore = chess.history();
      let move;
      try {
        move = chess.move(san);
      } catch {
        return;
      }
      const after = chess.fen();
      const opening = detectOpening(chess.history());
      const previousOpening = historyBefore.length ? detectOpening(historyBefore) : null;
      const text = describeMove({
        move: { ...move, before, after },
        fenBefore: before,
        fenAfter: after,
        ply,
        quality: null,
        beforeAnalysis: null,
        opening,
        previousOpening,
        playerColor: null,
        commentaryLevel: 'extended',
        forceThreats: true,
      });
      steps.push({
        san: move.san,
        color: move.color,
        from: move.from,
        to: move.to,
        ply,
        move: { ...move, before, after },
        before,
        after,
        text,
        history: chess.history(),
      });
    });
    return steps;
  }

  rebuildPreview() {
    const nodes = [...this.path];
    let branches = nodes.length ? (nodes[nodes.length - 1].children ?? []) : this.rootTree;
    this.tree = branches;
    while (branches?.length) {
      const onAuthoredPrefix = nodes.every((node, index) => node.san === this.authoredSans[index]);
      const authoredNext = onAuthoredPrefix ? this.authoredSans[nodes.length] : null;
      const next = (authoredNext && branches.find((branch) => branch.san === authoredNext)) || branches[0];
      nodes.push(next);
      branches = next.children;
    }
    this.previewNodes = nodes;
    this.steps = nodes
      .map((node, index) => this.stepForNodes(nodes, index))
      .filter(Boolean);
  }

  stepForNodes(nodes, index) {
    const sans = nodes.slice(0, index + 1).map((node) => node.san);
    const key = sans.join(' ');
    if (this.stepCache.has(key)) return this.stepCache.get(key);
    const steps = this.buildSteps({ moves: key });
    const step = steps[index] ?? steps[steps.length - 1] ?? null;
    if (step) this.stepCache.set(key, step);
    return step;
  }

  pathTranspositionState() {
    if (!this.path?.length || !this.steps?.length) return { current: null, last: null };
    let last = null;
    let current = null;
    for (let index = 0; index < this.path.length; index += 1) {
      const step = this.steps[index];
      if (!step) break;
      const sans = this.path.slice(0, index + 1).map((node) => node.san);
      const previousSans = sans.slice(0, -1);
      const transposition = findOpeningTransposition(sans, step.after, {
        previousOpening: previousSans.length ? detectOpening(previousSans) : null,
        previousTransposition: last,
      });
      if (transposition) last = transposition;
      current = transposition;
    }
    return { current, last };
  }

  branchTransposition(branch, chess = null) {
    const position = chess ?? this.currentPosition ?? this.chessAtStep(this.currentItem);
    if (!position || !branch?.san) return null;
    const probe = new Chess(position.fen());
    let moved;
    try {
      moved = probe.move(branch.san);
    } catch {
      moved = null;
    }
    if (!moved) return null;
    const prefixSans = this.path.map((node) => node.san);
    return findOpeningTransposition([...prefixSans, branch.san], probe.fen(), {
      previousOpening: prefixSans.length ? detectOpening(prefixSans) : null,
      previousTransposition: this.lastTransposition ?? null,
    });
  }

  transpositionNoticeBox(transposition) {
    const box = document.createElement('div');
    box.className = 'lessons-transposition-box';
    const heading = document.createElement('h3');
    heading.textContent = t('lessons.transpositionTitle');
    const text = document.createElement('p');
    text.textContent = t('lessons.transpositionNotice', { name: transposition.name });
    box.append(heading, text);
    return box;
  }

  chessAtStep(item) {
    if (item.fen) {
      const chess = new Chess();
      chess.load(item.fen);
      return chess;
    }
    const chess = new Chess();
    for (const step of this.steps.slice(0, this.stepIndex)) chess.move(step.san);
    return chess;
  }


  renderDetail({ reverse = false } = {}) {
    if (this.narrationSelect) this.narrationSelect.value = getSettings().speechEnabled ? 'full' : 'off';
    if (this.moveExplanation) {
      const active = this.moveExplanation;
      this.moveExplanation = null;
      active.close({ restore: false });
    }
    const item = this.currentItem;
    if (!item) return;
    const chess = this.chessAtStep(item);
    if (item.category === 'desafios' && this.challengeFinal) chess.load(this.challengeFinal);
    const step = this.stepIndex > 0 ? this.steps[this.stepIndex - 1] : null;
    this.board.setPosition(chess.fen(), { animate: false, reverse });
    this.board.setLastMove(step ? { from: step.from, to: step.to } : null);
    this.board.setArrows(step ? [{
      from: step.from,
      to: step.to,
      color: 'rgba(93, 169, 255, .95)',
      width: 0.15,
    }] : []);
    this.board.setCheck(chess.inCheck() ? findKingSquare(chess, chess.turn()) : null);
    this.currentPosition = chess;
    this.currentItemData = item;

    const onAuthoredPrefix = this.path.every((node, index) => node.san === this.authoredSans[index]);
    if (item.fen) {
      this.currentTutorText = item.description;
      this.currentSpokenText = humanizeTutorText(this.currentTutorText, getLanguage());
    } else if (!step) {
      this.currentTutorText = t('catalog.startText');
      this.currentSpokenText = humanizeTutorText(this.currentTutorText, getLanguage());
    } else if (this.stepIndex === this.steps.length && onAuthoredPrefix) {
      this.currentTutorText = `${step.text} ${item.description}`;
      this.currentSpokenText = this.spokenStep(step, this.currentTutorText);
    } else {
      this.currentTutorText = step.text;
      this.currentSpokenText = this.spokenStep(step);
    }
    const transpositionState = this.pathTranspositionState();
    this.currentTransposition = transpositionState.current;
    this.lastTransposition = transpositionState.last;
    if (transpositionState.current) {
      const notice = t('lessons.transpositionNotice', { name: transpositionState.current.name });
      this.currentTutorText = `${this.currentTutorText} ${notice}`.trim();
      this.currentSpokenText = step
        ? this.spokenStep(step, this.currentTutorText)
        : `${this.currentSpokenText} ${humanizeTutorText(notice, getLanguage())}`.trim();
    }
    this.currentSpeechAlternatives = [];
    if (this.playing && this.hasBranching && this.tree?.length === 0 && step) {
      this.currentSpokenText = `${this.currentSpokenText} ${t('lessons.tourBranchEnd')}`.trim();
    }

    document.getElementById('catalog-title').textContent = item.title;
    document.getElementById('catalog-subtitle').textContent = item.subtitle;
    this.renderSource(item);
    document.getElementById('catalog-level').textContent = item.level;
    document.getElementById('catalog-description').textContent = item.description;
    document.getElementById('catalog-tutor-text').textContent = this.currentTutorText;

    const stepMove = document.getElementById('catalog-step-move');
    stepMove.hidden = !step;
    if (step) {
      const number = Math.floor(step.ply / 2) + 1;
      const side = step.color === 'w' ? t('catalog.whiteShort') : t('catalog.blackShort');
      stepMove.textContent = `${number}${step.color === 'w' ? '.' : '...'} ${side}: ${friendlyMoveName(step.san)}`;
    }
    this.renderStepBar();
    this.renderBranches(chess);
    this.renderMovePanel(item);

    const note = CATALOG_NOTES[item.id];
    const atTargetPosition = Boolean(item.fen) || this.stepIndex >= this.steps.length;
    const contextualNote = atTargetPosition ? note : null;
    const reviewSection = document.getElementById('catalog-review-section');
    reviewSection.hidden = !contextualNote?.review;
    document.getElementById('catalog-review-text').textContent = contextualNote?.review ?? '';
    document.getElementById('catalog-continuation-text').textContent = note?.continuation
      ?? this.defaultContinuation(item, chess, step);

    const solutionRow = document.getElementById('catalog-solution-row');
    const solutionText = document.getElementById('catalog-solution-text');
    solutionRow.hidden = !item.solution;
    document.getElementById('catalog-solution').textContent = this.solutionShown ? t('catalog.hideSolution') : t('catalog.showSolution');
    solutionText.hidden = !this.solutionShown || !item.solution;
    solutionText.textContent = item.solution ? `${friendlyMoveName(item.solution)} (${item.solution}) · ${item.solutionText}` : '';
    document.getElementById('catalog-analyze').disabled = item.category === 'desafios';
    const isChallenge = item.category === 'desafios';
    const solved = Boolean(this.challengeFinal);
    this.board.setInteractive(isChallenge && !this.solutionShown && !solved);
    if (isChallenge && !this.solutionShown && !solved) this.board.setSelectableColor(chess.turn());
    const challengeStatus = document.getElementById('catalog-challenge-status');
    challengeStatus.hidden = !isChallenge || !this.challengeResult;
    challengeStatus.textContent = this.challengeResult === 'clean'
      ? t('catalog.correctClean')
      : this.challengeResult === 'assisted'
        ? t('catalog.correctAssisted')
        : this.challengeResult === 'wrong'
          ? t('catalog.wrongMove')
          : '';
    this.updateExplainMoveButton();
    if (this.currentSpokenText) this.app.prepareSpeech?.(this.currentSpokenText);
  }

  updateExplainMoveButton() {
    if (!this.explainMoveButton) return;
    const step = this.stepIndex > 0 ? this.steps[this.stepIndex - 1] : null;
    this.explainMoveButton.disabled = !step?.move || this.moveExplanationLoading || Boolean(this.moveExplanation);
  }

  closeMoveExplanation({ restore = false } = {}) {
    this.moveExplanationToken += 1;
    this.moveExplanationLoading = false;
    const active = this.moveExplanation;
    this.moveExplanation = null;
    if (active) active.close({ restore });
    this.updateExplainMoveButton();
  }

  spokenStep(step, text = null) {
    if (!step) return '';
    return buildStudyMoveSpeech({
      san: step.san,
      color: step.color ?? step.move?.color ?? null,
      move: step.move ?? null,
      coachText: text ?? step.text ?? '',
    });
  }

  speakCurrent() {
    if (!this.currentSpokenText) return;
    this.speakNarration(this.currentSpokenText, { cueText: this.currentTutorText, alternatives: this.currentSpeechAlternatives ?? [] });
  }

  async explainCurrentMove() {
    const item = this.currentItem;
    const step = this.stepIndex > 0 ? this.steps[this.stepIndex - 1] : null;
    if (!item || !step?.before || !step?.after || !step?.move || this.moveExplanation || this.moveExplanationLoading) return;
    this.pause();
    this.app.speech?.cancel?.();
    const token = ++this.moveExplanationToken;
    const ideaText = this.currentTutorText;
    this.moveExplanationLoading = true;
    this.updateExplainMoveButton();
    showToast(t('game.moveExplainPreparing'), 'info', 1600);
    const isCurrent = () => (
      token === this.moveExplanationToken
      && this.currentItem === item
      && this.steps[this.stepIndex - 1] === step
      && !this.moveExplanation
    );
    const result = await prepareMoveExplanation({
      app: this.app,
      fenBefore: step.before,
      fenAfter: step.after,
      move: step.move,
      ideaText,
      context: 'catalog',
      humanContext: true,
      isCurrent,
    });
    if (token !== this.moveExplanationToken) return;
    this.moveExplanationLoading = false;
    if (!isCurrent()) {
      this.updateExplainMoveButton();
      return;
    }
    if (!result) {
      this.renderDetail({ animate: false });
      showToast(t('game.moveExplainUnavailable'), 'info');
      return;
    }
    this.moveExplanation = openMoveWalkthrough({
      app: this.app,
      board: this.board,
      walkthrough: result.walkthrough,
      titleSan: step.san,
      onClose: () => {
        this.moveExplanation = null;
        this.updateExplainMoveButton();
        if (this.currentItem === item) this.renderDetail({ animate: false });
      },
    });
    this.updateExplainMoveButton();
  }

  handleChallengeSelect(square) {
    const item = this.currentItem;
    if (!item || item.category !== 'desafios' || this.solutionShown || this.challengeFinal) return;
    const chess = this.chessAtStep(item);
    this.board.setLegalMoves(chess.moves({ square, verbose: true }));
  }

  handleChallengeMove(payload) {
    const item = this.currentItem;
    if (!item || item.category !== 'desafios' || this.solutionShown || this.challengeFinal) return;
    const probe = new Chess(this.chessAtStep(item).fen());
    let move;
    try {
      move = probe.move({ from: payload.from, to: payload.to, promotion: payload.promotion });
    } catch {
      move = null;
    }
    if (!move) return;
    const normalize = (san) => String(san ?? '').replace(/[+#]+$/, '');
    if (normalize(move.san) !== normalize(item.solution)) {
      this.challengeResult = 'wrong';
      if (getSettings().speechEnabled) this.app.speak(t('catalog.wrongMove'), { silent: true });
      this.renderDetail();
      return;
    }
    this.challengeFinal = probe.fen();
    this.challengeResult = 'clean';
    if (!this.challengeRecorded) {
      this.challengeRecorded = true;
      recordActivity({ type: 'challenge', id: item.id, title: item.title, level: item.level, clean: true });
    }
    if (getSettings().speechEnabled) this.app.speak(t('catalog.correctClean'), { silent: true });
    this.renderDetail();
  }

  maybeRecordCompletion() {
    const item = this.currentItemData ?? this.currentItem;
    if (!item || item.category === 'desafios' || !this.steps.length) return;
    if (this.stepIndex < this.steps.length || this.itemRecorded) return;
    const onAuthoredLine = this.path.length === this.authoredSans.length
      && this.path.every((node, index) => node.san === this.authoredSans[index]);
    if (!onAuthoredLine) return;
    this.itemRecorded = true;
    recordActivity({ type: item.category === 'historicas' ? 'lesson' : 'catalog', id: item.id, title: item.title, level: item.level, clean: true });
  }

  renderStepBar() {
    const bar = document.getElementById('catalog-step-bar');
    bar.hidden = this.steps.length === 0;
    if (!this.steps.length) return;
    document.getElementById('catalog-step-counter').textContent = t('catalog.stepCounter', {
      current: this.stepIndex,
      total: this.steps.length,
    });
    document.getElementById('catalog-step-start').disabled = this.stepIndex === 0;
    document.getElementById('catalog-step-prev').disabled = this.stepIndex === 0;
    const count = this.tree?.length ?? 0;
    this.nextButton.disabled = count === 0;
    this.endButton.disabled = this.stepIndex >= this.steps.length;
    const nextLabel = this.nextButton.querySelector('span');
    const multiple = count > 1;
    if (nextLabel) {
      nextLabel.textContent = multiple
        ? t(this.branchMenuOpen ? 'lessons.nextHideOptions' : 'lessons.nextWithOptions', { count })
        : t('catalog.stepNext');
    }
    this.nextButton.classList.toggle('is-active', multiple && this.branchMenuOpen);
    this.nextButton.setAttribute('aria-expanded', String(multiple && this.branchMenuOpen));
    const play = document.getElementById('catalog-step-play');
    play.innerHTML = `<svg class="ic"><use href="#${this.playing ? 'i-pause' : 'i-play'}"></use></svg><span>${t(this.playing ? 'catalog.pause' : 'catalog.playSteps')}</span>`;
    play.setAttribute('aria-pressed', String(this.playing));
  }

  setSearchMode(active) {
    this.searchActive = Boolean(active);
    if (this.pickerEl) this.pickerEl.classList.toggle('is-searching', this.searchActive);
    if (this.categoriesEl) this.categoriesEl.hidden = this.searchActive;
    if (this.searchResultsEl) this.searchResultsEl.hidden = !this.searchActive;
    if (this.searchStatusEl) this.searchStatusEl.hidden = !this.searchActive;
    if (this.searchClear) this.searchClear.hidden = !this.searchActive;
    if (this.pickerItems) this.pickerItems.hidden = this.searchActive || this.categoryId === LESSONS_CATEGORY_ID;
  }

  clearSearch({ rerender = true } = {}) {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.searchQuery = '';
    if (this.searchInput) this.searchInput.value = '';
    if (this.searchResultsEl) {
      this.searchResultsEl.replaceChildren();
      this.searchResultsEl.hidden = true;
    }
    if (this.searchStatusEl) {
      this.searchStatusEl.hidden = true;
      this.searchStatusEl.textContent = '';
    }
    this.setSearchMode(false);
    this.searchActive = false;
    if (this.categoriesEl) this.categoriesEl.hidden = false;
    if (this.searchClear) this.searchClear.hidden = true;
    if (rerender) {
      this.renderCategories();
      this.renderItems();
    }
  }

  handleSearchInput() {
    const query = this.searchInput?.value.trim() ?? '';
    if (!query) {
      this.clearSearch();
      return;
    }
    this.searchQuery = query;
    this.setSearchMode(true);
    this.renderSearchResults();
    this.loadSearchDatabase();
  }

  loadSearchDatabase() {
    if (this.openingDatabasePromise) return this.openingDatabasePromise;
    if (this.remoteOpenings) return Promise.resolve(this.remoteOpenings);
    this.openingDatabaseState = 'loading';
    if (this.searchActive) this.renderSearchResults();
    this.openingDatabasePromise = loadOpeningDatabase()
      .then((entries) => {
        this.remoteOpenings = entries;
        this.openingDatabaseState = 'ready';
        registerVariationLines(entries);
        if (this.searchActive) this.renderSearchResults();
        return entries;
      })
      .catch(() => {
        this.openingDatabaseState = 'error';
        if (this.searchActive) this.renderSearchResults();
        return [];
      });
    return this.openingDatabasePromise;
  }

  renderSearchResults() {
    if (!this.searchResultsEl || !this.searchActive) return;
    const query = this.searchQuery.trim();
    if (!query) return;
    const combined = searchCatalog(query, { remoteEntries: this.remoteOpenings, limit: 40 });
    const visibleItems = [...combined.local.results, ...combined.remote.results];
    for (const item of visibleItems) this.searchItemCache.set(item.id, item);
    const shown = visibleItems.length;
    const localCount = combined.local.results.length;
    let status = '';
    if (this.openingDatabaseState === 'error') {
      status = t('catalog.searchRemoteError', { count: localCount });
    } else if (this.openingDatabaseState === 'ready') {
      if (combined.total === 0) status = t('catalog.searchEmpty', { query });
      else if (combined.total > shown) status = t('catalog.searchStatusPartial', { shown, total: combined.total });
      else status = t('catalog.searchStatusCount', { count: combined.total });
    } else {
      status = t('catalog.searchLoading', { count: localCount });
    }
    if (this.searchStatusEl) {
      this.searchStatusEl.hidden = false;
      this.searchStatusEl.textContent = status;
    }
    const fragment = document.createDocumentFragment();
    const addGroup = (headingKey, results) => {
      if (!results.length) return;
      const heading = document.createElement('h3');
      heading.className = 'catalog-search-group-title';
      heading.textContent = t(headingKey);
      const list = document.createElement('div');
      list.className = 'catalog-search-group';
      for (const item of results) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `catalog-search-result${item.id === this.itemId ? ' is-active' : ''}`;
        button.dataset.catalogSearchId = item.id;
        const head = document.createElement('span');
        head.className = 'catalog-search-result-head';
        const title = document.createElement('strong');
        title.textContent = item.title;
        const badge = document.createElement('span');
        badge.className = 'catalog-search-badge';
        const sourceKey = item.searchSource === 'book'
          ? 'catalog.searchSourceBook'
          : item.searchSource === 'remote'
            ? 'catalog.searchSourceRemote'
            : 'catalog.searchSourceCatalog';
        badge.textContent = t(sourceKey);
        head.append(title, badge);
        const subtitle = document.createElement('small');
        subtitle.className = 'catalog-search-result-subtitle';
        subtitle.textContent = item.subtitle ?? '';
        button.append(head, subtitle);
        const sans = item.moves ? String(item.moves).split(/\s+/).filter(Boolean) : [];
        if (sans.length) {
          const line = document.createElement('small');
          line.className = 'catalog-search-line';
          const glyphs = document.createElement('span');
          glyphs.className = 'figurine-glyphs';
          glyphs.textContent = `${sans.slice(0, 12).map((san, index) => figurineSan(san, index % 2 === 0 ? 'w' : 'b')).join(' ')}${sans.length > 12 ? ' …' : ''}`;
          line.append(glyphs);
          button.append(line);
        }
        list.append(button);
      }
      fragment.append(heading, list);
    };
    addGroup('catalog.searchLocalGroup', combined.local.results);
    addGroup('catalog.searchRemoteGroup', combined.remote.results);
    this.searchResultsEl.replaceChildren(fragment);
  }

  selectSearchItem(id) {
    const item = this.searchItemCache.get(id);
    if (!item) return;
    this.pause();
    this.lessonsView?.pause?.();
    this.lessonsView?.deactivate?.();
    this.lessonsView?.stopSpeech?.();
    if (this.catalogLayout) this.catalogLayout.hidden = false;
    if (this.lessonsLayout) this.lessonsLayout.hidden = true;
    if (CATALOG_CATEGORIES.some((category) => category.id === item.category)) this.categoryId = item.category;
    this.renderCategories();
    this.selectItem(item.id);
    this.renderSearchResults();
  }

  clearNarrationMarks() {
    clearBoardNarrationCues(this.board);
  }

  showNarrationMarks(cueText, alternatives = this.currentSpeechAlternatives, stepOverride = undefined) {
    const step = stepOverride === undefined
      ? (this.stepIndex > 0 ? this.steps[this.stepIndex - 1] ?? null : null)
      : stepOverride;
    showBoardNarrationCues(this.board, {
      text: cueText,
      move: step?.move ?? null,
      fenAfter: step?.after ?? null,
      alternatives,
    });
  }

  restoreBoardAtCurrentStep({ reverse = false } = {}) {
    const item = this.currentItem;
    if (!item) return;
    const chess = this.chessAtStep(item);
    const step = this.stepIndex > 0 ? this.steps[this.stepIndex - 1] ?? null : null;
    this.board.setPosition(chess.fen(), {
      animate: false,
      reverse,
      lastMove: step ? { from: step.from, to: step.to } : null,
      check: chess.inCheck() ? findKingSquare(chess, chess.turn()) : null,
    });
    this.board.setArrows(step ? [{
      from: step.from,
      to: step.to,
      color: 'rgba(93, 169, 255, .95)',
      width: 0.15,
    }] : []);
  }

  async narratePlain(text, token) {
    if (!text) return;
    this.currentSpokenText = text;
    this.currentSpeechAlternatives = [];
    await this.narrateAndWait(token, { step: null });
  }

  async narrateStepWithMove(step, text, token, { moveAnnounced = false } = {}) {
    if (!step?.move?.from || !step.before || !step.after) {
      this.currentSpokenText = text;
      this.currentSpeechAlternatives = [];
      await this.narrateAndWait(token, { step: null });
      return;
    }
    const active = () => this.playing && token === this.playToken;
    const speechEnabled = getSettings().speechEnabled;
    const spokenText = moveAnnounced ? studySpeechWithoutMove(text, step.color) : text;
    this.currentSpokenText = spokenText;
    this.currentSpeechAlternatives = [];
    const cuePhrase = moveAnnounced
      ? t(step.color === 'b' ? 'lessons.colorBlack' : 'lessons.colorWhite')
      : spokenMoveName(step.san);
    const cueIndex = findSpeechCueIndices(spokenText, [cuePhrase])[0];
    const sync = createSpeechSync(this.app, spokenText, {
      enabled: speechEnabled,
      wait: (ms) => this.wait(ms),
    });
    try {
      const landed = await animateBoardStep(this.board, {
        beforeFen: step.before,
        afterFen: step.after,
        move: step.move,
        wait: (ms) => this.wait(ms),
        isActive: active,
        beforeMove: () => sync.waitForCue(cueIndex, { fallbackDelay: 160 }),
      });
      if (!landed || !active()) {
        this.restoreBoardAtCurrentStep();
        return;
      }
      showBoardNarrationCues(this.board, {
        text: spokenText,
        move: step.move,
        fenAfter: step.after,
        alternatives: [],
      });
      this.board.setNarrationArrows([{ from: step.move.from, to: step.move.to }]);
      if (speechEnabled) {
        let ok = false;
        try {
          ok = await sync.speech;
        } catch {
          ok = false;
        }
        if (!active()) return;
        await this.wait(ok === false ? AUTOPLAY_MS : 450);
      } else {
        await this.wait(Math.max(0, AUTOPLAY_MS - 160));
      }
    } finally {
      this.clearNarrationMarks();
    }
  }

  async narrateAlternatives(entries, token) {
    if (!entries?.length) return;
    const active = () => this.playing && token === this.playToken;
    const speechEnabled = getSettings().speechEnabled;
    for (const entry of entries) {
      if (!active() || this.traversalMode === 'main') return;
      const baseFen = (this.currentPosition ?? this.chessAtStep(this.currentItem))?.fen() ?? null;
      if (!baseFen) return;
      const deep = this.traversalMode === 'depth';
      const text = formatBranchNarration(deep ? entry : { ...entry, continuation: [] });
      const sans = deep ? [entry.branch.san, ...(entry.continuation ?? [])] : [entry.branch.san];
      const cueIndices = findSpeechCueIndices(text, sans.map((san) => spokenMoveName(san)));
      this.currentSpokenText = text;
      this.currentSpeechAlternatives = [];
      const sync = createSpeechSync(this.app, text, {
        enabled: speechEnabled,
        wait: (ms) => this.wait(ms),
      });
      try {
        const previewPromise = previewBoardLine(this.board, {
          startFen: baseFen,
          sans,
          initialMove: entry.move,
          wait: (ms) => this.wait(ms),
          isActive: active,
          beforeMove: (index) => sync.waitForCue(cueIndices[index], {
            fallbackDelay: index === 0 ? 160 : 520,
          }),
        });
        await Promise.all([previewPromise, sync.speech]);
        if (!active()) return;
        if (!speechEnabled) await this.wait(350);
      } finally {
        this.clearNarrationMarks();
        this.restoreBoardAtCurrentStep({ reverse: true });
      }
    }
  }

  speakNarration(text, { cueText = text, alternatives = this.currentSpeechAlternatives } = {}) {
    if (!text) return Promise.resolve(false);
    this.showNarrationMarks(cueText, alternatives);
    if (!getSettings().speechEnabled) {
      this.clearNarrationMarks();
      return Promise.resolve(false);
    }
    const speaking = this.app.speak(text, { silent: true });
    return Promise.resolve(speaking).finally(() => this.clearNarrationMarks());
  }

  branchNarrationOptions(branches = []) {
    const currentSans = this.path.map((node) => node.san);
    const currentFen = (this.currentPosition ?? this.chessAtStep(this.currentItem))?.fen() ?? null;
    return relevantBranchNarration({
      branches,
      currentFen,
      currentSans,
      previousOpening: currentSans.length ? detectOpening(currentSans) : null,
      previousTransposition: this.lastTransposition ?? null,
    });
  }

  branchOptionsSpeech(branches = []) {
    if (!branches?.length) return '';
    return this.branchNarrationOptions(branches)
      .map((entry) => formatBranchNarration(entry))
      .join(' ');
  }

  branchOptionsIntro(branches = []) {
    const options = this.branchNarrationOptions(branches);
    if (options.length < 2) return '';
    return t('lessons.tourOptionsIntro', {
      count: options.length,
      options: options.map((entry) => formatBranchNarration(entry)).join(' '),
    });
  }

  renderBranches(chess) {
    if (!this.branchesEl) return;
    this.branchesEl.replaceChildren();
    if (this.currentTransposition) {
      this.branchesEl.append(this.transpositionNoticeBox(this.currentTransposition));
    }
    if (!this.tree?.length) {
      this.branchMenuOpen = false;
      if (!this.hasBranching || !this.path.length) return;
      const box = document.createElement('div');
      box.className = 'lessons-end-of-line';
      const heading = document.createElement('h3');
      heading.textContent = t('lessons.endOfLineTitle');
      const text = document.createElement('p');
      text.textContent = t('lessons.endOfLineText');
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'btn btn-secondary btn-sm';
      back.dataset.catalogAction = 'back-branch';
      back.textContent = t('lessons.backToBranch');
      box.append(heading, text, back);
      this.branchesEl.append(box);
      return;
    }
    if (this.tree.length <= 1) {
      this.branchMenuOpen = false;
      return;
    }
    if (!this.branchMenuOpen) return;
    const heading = document.createElement('h3');
    heading.textContent = t('lessons.nextMovesTitle');
    this.branchesEl.append(heading);
    const list = document.createElement('div');
    list.className = 'lesson-branches catalog-branches';
    const onAuthoredPrefix = this.path.every((node, index) => node.san === this.authoredSans[index]);
    const authoredNext = onAuthoredPrefix ? this.authoredSans[this.path.length] : null;
    const options = authoredNext
      ? [...this.tree].sort((a, b) => Number(b.san === authoredNext) - Number(a.san === authoredNext))
      : this.tree;
    const probabilities = branchProbabilities(options);
    options.forEach((branch, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'lesson-branch';
      button.dataset.catalogBranch = branch.san;
      button.dataset.branchProbability = String(probabilities[index]);
      const head = document.createElement('span');
      head.className = 'lesson-branch-head';
      const move = document.createElement('span');
      move.className = 'lesson-branch-move';
      move.textContent = moveLabel(branch.san, chess.turn(), this.path.length);
      const probability = document.createElement('span');
      probability.className = 'lesson-branch-prob';
      probability.textContent = t('lessons.probabilityShort', { percent: probabilities[index] });
      probability.title = t('lessons.probabilityHint');
      head.append(move, probability);
      const meter = document.createElement('span');
      meter.className = 'lesson-branch-meter';
      const fill = document.createElement('span');
      fill.style.width = `${probabilities[index]}%`;
      meter.append(fill);
      const note = document.createElement('span');
      note.className = 'lesson-branch-note';
      const isMain = authoredNext ? branch.san === authoredNext : index === 0;
      note.textContent = t(isMain ? 'lessons.mainLine' : 'lessons.sideLine');
      button.append(head, meter, note);
      const transposition = this.branchTransposition(branch, chess);
      if (transposition) {
        const notice = document.createElement('span');
        notice.className = 'lesson-branch-transposition';
        notice.textContent = t('lessons.transpositionBranch', { name: transposition.name });
        button.append(notice);
      }
      list.append(button);
    });
    this.branchesEl.append(list);
  }

  handleNextNavigation() {
    if (!this.tree?.length) return;
    this.pause();
    if (this.tree.length === 1) {
      this.branchMenuOpen = false;
      this.playBranch(this.tree[0].san);
      return;
    }
    this.branchMenuOpen = !this.branchMenuOpen;
    this.renderDetail();
    if (this.branchMenuOpen) {
      window.requestAnimationFrame(() => {
        const first = this.branchesEl?.querySelector('.lesson-branch');
        first?.focus?.({ preventScroll: true });
        first?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      });
    }
  }

  playBranch(san) {
    if (!this.tree?.length) return;
    const branch = this.tree.find((node) => node.san === san);
    if (!branch) return;
    this.pause();
    this.path = [...this.path, branch];
    this.rebuildPreview();
    this.stepIndex = this.path.length;
    this.branchMenuOpen = false;
    this.maybeRecordCompletion();
    this.renderDetail();
    this.speakCurrent();
  }

  backToBranchPoint() {
    this.pause();
    let branches = this.rootTree;
    let depth = -1;
    for (let index = 0; index < this.path.length; index += 1) {
      if ((branches?.length ?? 0) > 1) depth = index;
      const node = this.path[index];
      branches = node.children ?? [];
    }
    if (depth < 0) return;
    this.path = this.path.slice(0, depth);
    this.rebuildPreview();
    this.stepIndex = this.path.length;
    this.branchMenuOpen = this.tree?.length > 1;
    this.renderDetail({ reverse: true });
  }

  renderSource(item) {
    if (!this.sourceLink) return;
    if (item.sourceUrl) {
      this.sourceLink.hidden = false;
      this.sourceLink.href = item.sourceUrl;
      this.sourceLink.textContent = `${t('catalog.viewSource')}${item.gameId ? ` · ${item.gameId}` : ''}`;
    } else {
      this.sourceLink.hidden = true;
      this.sourceLink.removeAttribute('href');
      this.sourceLink.textContent = '';
    }
  }

  renderMovePanel(item) {
    if (!this.movesPanel || !this.movesList) return;
    if (!this.steps.length) {
      this.movesPanel.hidden = true;
      this.movesList.replaceChildren();
      if (this.movesMeta) this.movesMeta.textContent = '';
      return;
    }
    this.movesPanel.hidden = false;
    if (this.movesMeta) {
      this.movesMeta.textContent = [item.event, item.result].filter(Boolean).join(' · ');
    }
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < this.steps.length; index += 2) {
      const row = document.createElement('div');
      row.className = 'catalog-move-row';
      row.setAttribute('role', 'listitem');
      const number = document.createElement('span');
      number.className = 'catalog-move-number';
      number.textContent = `${index / 2 + 1}.`;
      row.append(number);
      for (const stepIndex of [index, index + 1]) {
        const step = this.steps[stepIndex];
        if (!step) {
          const empty = document.createElement('span');
          empty.className = 'catalog-move-empty';
          row.append(empty);
          continue;
        }
        const button = document.createElement('button');
        button.type = 'button';
        const active = this.stepIndex === stepIndex + 1;
        button.className = `catalog-move-btn${active ? ' is-active' : ''}`;
        button.dataset.catalogStep = String(stepIndex + 1);
        button.dataset.catalogSan = step.san;
        const glyphs = document.createElement('span');
        glyphs.className = 'figurine-glyphs';
        glyphs.textContent = figurineSan(step.san, step.color);
        button.append(glyphs);
        const label = `${Math.floor(step.ply / 2) + 1}${step.color === 'w' ? '.' : '...'} ${friendlyMoveName(step.san)} (${step.san})`;
        button.title = label;
        button.setAttribute('aria-label', label);
        button.setAttribute('aria-current', active ? 'step' : 'false');
        row.append(button);
      }
      fragment.append(row);
    }
    this.movesList.replaceChildren(fragment);
    const active = this.movesList.querySelector('.catalog-move-btn.is-active');
    if (active) {
      const listRect = this.movesList.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      if (activeRect.top < listRect.top) this.movesList.scrollTop -= listRect.top - activeRect.top;
      else if (activeRect.bottom > listRect.bottom) this.movesList.scrollTop += activeRect.bottom - listRect.bottom;
    }
  }

  defaultContinuation(item, chess, step) {
    if (item.solution) return item.solutionText;
    const side = chess.turn() === 'w' ? 'las blancas' : 'las negras';
    const opening = detectOpening(this.steps.slice(0, this.stepIndex).map((entry) => entry.san));
    const name = opening?.name ? ` de ${opening.name}` : '';
    return `A partir de aquí, ${side} deben seguir los principios${name}: desarrollar las piezas menores, poner el rey a salvo y luchar por el centro. Si el rival ataca una pieza o un peón, responde defendiendo o cambiando con ventaja; si retrasa el desarrollo, abre líneas y gana tiempo.`;
  }

  goToStep(index, narrate, options = {}) {
    if (!this.steps.length) return;
    const target = Math.min(this.steps.length, Math.max(0, index));
    if (target === this.stepIndex) return;
    const reverse = target < this.stepIndex;
    this.path = this.previewNodes.slice(0, target);
    this.rebuildPreview();
    this.stepIndex = target;
    this.branchMenuOpen = Boolean(options.openMenu && this.tree?.length > 1);
    this.maybeRecordCompletion();
    this.renderDetail({ reverse });
    if (narrate) this.speakCurrent();
  }

  togglePlay() {
    if (this.playing) {
      this.pause();
      return;
    }
    if (this.steps.length === 0) return;
    if (this.stepIndex >= this.steps.length) this.goToStep(0, false);
    this.branchMenuOpen = false;
    this.playing = true;
    this.playToken += 1;
    const token = this.playToken;
    this.renderDetail();
    this.runPlayback(token);
  }

  async runPlayback(token) {
    const active = () => this.playing && token === this.playToken;
    let moveAnnounced = false;
    const previewNext = async () => {
      moveAnnounced = false;
      if (this.traversalMode === 'main' || !(this.tree?.length > 1)) return;
      const options = this.branchNarrationOptions(this.tree);
      if (options.length < 2) return;
      await this.narratePlain(t('lessons.tourAlternativesIntro', { count: options.length }), token);
      if (!active() || this.traversalMode === 'main') return;
      await this.narrateAlternatives(options, token);
      if (!active()) return;
      const nextNode = this.previewNodes[this.stepIndex] ?? null;
      moveAnnounced = Boolean(nextNode && options.some((entry) => entry.branch.san === nextNode.san));
    };
    if (!this.path.length) {
      const item = this.currentItem;
      const intro = item?.description
        ? `${t('catalog.playbackIntro', { title: item.title })} ${item.description}`
        : (this.currentSpokenText || this.currentTutorText);
      await this.narratePlain(intro, token);
      if (!active()) return;
      await previewNext();
      if (!active()) return;
    } else if (this.stepIndex < this.steps.length) {
      const currentStep = this.steps[this.stepIndex - 1];
      await this.narrateStepWithMove(currentStep, this.currentSpokenText, token);
      if (!active()) return;
      await previewNext();
      if (!active()) return;
    }
    while (active()) {
      if (this.stepIndex >= this.steps.length) {
        this.pause();
        return;
      }
      const nextIndex = this.stepIndex + 1;
      const nextNode = this.previewNodes[nextIndex - 1];
      if (!nextNode) {
        this.pause();
        return;
      }
      this.path = this.previewNodes.slice(0, nextIndex);
      this.rebuildPreview();
      this.stepIndex = nextIndex;
      this.branchMenuOpen = false;
      this.maybeRecordCompletion();
      this.renderDetail();
      const step = this.steps[this.stepIndex - 1];
      await this.narrateStepWithMove(step, this.currentSpokenText, token, { moveAnnounced });
      moveAnnounced = false;
      if (!active()) return;
      if (this.stepIndex < this.steps.length) {
        await previewNext();
        if (!active()) return;
      }
    }
  }

  async narrateAndWait(token, options = {}) {
    const text = this.currentSpokenText || this.currentTutorText;
    if (!text) return;
    this.showNarrationMarks(text, this.currentSpeechAlternatives ?? [], options.step);
    try {
      if (getSettings().speechEnabled) {
        let ok = false;
        try {
          ok = await this.app.speak(text, { silent: true });
        } catch {
          ok = false;
        }
        if (!this.playing || token !== this.playToken) return;
        await this.wait(ok === false ? AUTOPLAY_MS : 450);
      } else {
        await this.wait(AUTOPLAY_MS);
      }
    } finally {
      this.clearNarrationMarks();
      this.currentSpeechAlternatives = [];
    }
  }

  wait(ms) {
    return new Promise((resolve) => {
      this.waitResolve = resolve;
      this.timer = window.setTimeout(() => {
        this.timer = null;
        this.waitResolve = null;
        resolve();
      }, ms);
    });
  }

  pause() {
    this.clearNarrationMarks();
    this.playToken += 1;
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = null;
    if (this.waitResolve) {
      const resolve = this.waitResolve;
      this.waitResolve = null;
      resolve();
    }
    if (this.playing) {
      this.playing = false;
      this.renderStepBar();
      this.app.speech?.cancel?.();
    }
  }

  /** Abre la ficha actual en Análisis con su PGN o posición inicial. */
  analyze() {
    const item = this.currentItemData;
    if (!item) return;
    this.pause();
    if (item.moves) {
      const probe = new Chess();
      for (const san of item.moves.split(/\s+/).filter(Boolean)) probe.move(san);
      this.app.openAnalysisPgn(probe.pgn(), item.title);
      return;
    }
    const game = new Game({ startFen: item.fen, title: item.title });
    this.app.openAnalysisGame(game, item.title);
  }

  /** Juega desde la posición de la ficha; `mode` decide motor o tutor. */
  playFromHere(mode) {
    const position = this.currentPosition;
    const item = this.currentItemData;
    if (!position || !item) return;
    this.pause();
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

  /** Revela y narra la solución del desafío actual registrando práctica asistida. */
  showSolution() {
    const item = this.currentItemData;
    if (!item?.solution) return;
    this.solutionShown = true;
    this.pause();
    if (!this.challengeRecorded && this.challengeResult !== 'clean') {
      this.challengeResult = 'assisted';
      this.challengeRecorded = true;
      recordActivity({ type: 'challenge', id: item.id, title: item.title, level: item.level, clean: false });
    }
    this.renderDetail();
    const text = buildStudyMoveSpeech({ san: item.solution, color: this.currentPosition?.turn() ?? null, coachText: item.solutionText });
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
