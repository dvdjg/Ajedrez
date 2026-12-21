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
import { getSettings } from '../core/settings.js';
import { getLanguage, t } from '../core/i18n/index.js';
import { friendlyMoveName, figurineSan } from '../core/moveText.js';
import { humanizeTutorText } from '../core/tutorSpeechHumanize.js';
import { buildStudyMoveSpeech } from '../core/tutorSpeech.js';
import { ChessBoard } from './board.js';
import { applyBoardAppearance } from './render.js';
import { LessonsView } from './lessonsView.js';
import { buildVariationTree, isVariationItem } from '../core/catalogVariations.js';
import { branchProbabilities } from '../core/lessonTraversal.js';
import { moveLabel } from '../core/lessons.js';
import { spokenMoveName } from '../core/tutorSpeech.js';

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
    this.nextButton = document.getElementById('catalog-step-next');
    this.endButton = document.getElementById('catalog-step-end');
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
    this.playing = false;
    this.timer = null;
    this.waitResolve = null;
    this.playToken = 0;
    this.currentTutorText = '';
    this.currentSpokenText = '';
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
      this.selectItem(button.dataset.catalogItem, { fromUser: true });
    });
    document.getElementById('catalog-analyze').addEventListener('click', () => this.analyze());
    document.getElementById('catalog-play').addEventListener('click', () => this.playFromHere('engine'));
    document.getElementById('catalog-tutor').addEventListener('click', () => this.playFromHere('tutorial'));
    document.getElementById('catalog-listen').addEventListener('click', () => this.speakCurrent());
    document.getElementById('catalog-solution').addEventListener('click', () => this.showSolution());
    document.getElementById('catalog-step-prev').addEventListener('click', () => { this.pause(); this.goToStep(this.stepIndex - 1, true, { openMenu: true }); });
    this.nextButton.addEventListener('click', () => this.handleNextNavigation());
    document.getElementById('catalog-step-start').addEventListener('click', () => { this.pause(); this.goToStep(0, true); });
    document.getElementById('catalog-step-end').addEventListener('click', () => { this.pause(); this.goToStep(this.steps.length, true); });
    document.getElementById('catalog-step-play').addEventListener('click', () => this.togglePlay());
    this.pickerToggle?.addEventListener('click', () => this.setPickerOpen(!this.pickerOpen));
    this.pickerClose?.addEventListener('click', () => this.setPickerOpen(false));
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
      this.setPickerOpen(false);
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
    this.lessonsView?.refreshLanguage?.();
    this.renderCategories();
    this.setPickerOpen(this.pickerOpen);
    if (this.categoryId === LESSONS_CATEGORY_ID) return;
    this.renderItems();
    this.renderDetail();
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
    this.lessonsView?.pause?.();
    this.lessonsView?.stopSpeech?.();
    this.categoryId = id === LESSONS_CATEGORY_ID ? LESSONS_CATEGORY_ID : (CATALOG_CATEGORIES.some((category) => category.id === id) ? id : CATALOG_CATEGORIES[0].id);
    if (this.categoryId === LESSONS_CATEGORY_ID && !this.lessonsView) this.categoryId = CATALOG_CATEGORIES[0].id;
    this.itemId = null;
    this.renderCategories();
    if (this.categoryId === LESSONS_CATEGORY_ID) {
      if (this.catalogLayout) this.catalogLayout.hidden = true;
      this.lessonsLayout.hidden = false;
      this.setPickerOpen(false);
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

  get currentItem() {
    return CATALOG_ITEMS.find((item) => item.id === this.itemId) ?? null;
  }

  selectFirstItem() {
    const first = this.currentItems[0];
    if (first) this.selectItem(first.id);
  }

  /** Selecciona una ficha del catálogo y reinicia su recorrido. */
  selectItem(id, options = {}) {
    this.pause();
    this.app.speech?.cancel?.();
    this.itemId = getItem(id).id;
    this.solutionShown = false;
    this.challengeResult = null;
    this.challengeFinal = null;
    this.challengeRecorded = false;
    this.itemRecorded = false;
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
    if (options.fromUser) this.setPickerOpen(false);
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


  renderDetail() {
    const item = this.currentItem;
    if (!item) return;
    const chess = this.chessAtStep(item);
    if (item.category === 'desafios' && this.challengeFinal) chess.load(this.challengeFinal);
    const step = this.stepIndex > 0 ? this.steps[this.stepIndex - 1] : null;
    this.board.setPosition(chess.fen(), { animate: false });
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
    if (this.playing && this.tree?.length > 1) {
      const optionsIntro = this.branchOptionsIntro(this.tree);
      if (optionsIntro) this.currentSpokenText = `${this.currentSpokenText} ${optionsIntro}`.trim();
    }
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
  }

  spokenStep(step, text = null) {
    if (!step) return '';
    return buildStudyMoveSpeech({
      san: step.san,
      move: step.move ?? null,
      coachText: text ?? step.text ?? '',
    });
  }

  speakCurrent() {
    if (!getSettings().speechEnabled || !this.currentSpokenText) return;
    this.app.speak(this.currentSpokenText, { silent: true });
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

  branchOptionsSpeech(branches = []) {
    if (!branches?.length) return '';
    const probabilities = branchProbabilities(branches);
    const language = getLanguage();
    return branches.map((branch, index) => t('lessons.tourOption', {
      move: spokenMoveName(branch.san, language),
      percent: probabilities[index],
    })).join('; ');
  }

  branchOptionsIntro(branches = []) {
    if (!branches || branches.length < 2) return '';
    return t('lessons.tourOptionsIntro', {
      count: branches.length,
      options: this.branchOptionsSpeech(branches),
    });
  }

  renderBranches(chess) {
    if (!this.branchesEl) return;
    this.branchesEl.replaceChildren();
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
    this.renderDetail();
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
        button.textContent = figurineSan(step.san);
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
    this.path = this.previewNodes.slice(0, target);
    this.rebuildPreview();
    this.stepIndex = target;
    this.branchMenuOpen = Boolean(options.openMenu && this.tree?.length > 1);
    this.maybeRecordCompletion();
    this.renderDetail();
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
    while (this.playing && token === this.playToken) {
      await this.narrateAndWait(token);
      if (!this.playing || token !== this.playToken) return;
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
      if (this.stepIndex >= this.steps.length) {
        await this.narrateAndWait(token);
        if (this.playing && token === this.playToken) this.pause();
        return;
      }
    }
  }

  async narrateAndWait(token) {
    const text = this.currentSpokenText || this.currentTutorText;
    if (!text) return;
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
    const text = buildStudyMoveSpeech({ san: item.solution, coachText: item.solutionText });
    if (getSettings().speechEnabled) this.app.speak(text, { silent: true });
  }
}

function getItem(id) {
  return CATALOG_ITEMS.find((item) => item.id === id) ?? CATALOG_ITEMS[0];
}

function findKingSquare(chess, color) {
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell?.type === 'k' && cell.color === color) return cell.square;
    }
  }
  return null;
}
