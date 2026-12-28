/**
 * @file src/ui/lessonsView.js
 * @summary Lecciones guiadas en árbol: tablero interactivo, variantes, evaluación de jugadas libres y narración.
 * @requires ChessBoard, lessons, coach, quality, openings, Analyst de App, i18n y componentes.
 * @usedBy CatalogView.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { describeMove } from '../core/coach.js';
import { findBranch, getLesson, getMainLine, LESSONS, lessonTitle, moveLabel, START_FEN } from '../core/lessons.js';
import { branchProbabilities, collectLeafRoutes, commonPrefixLength, normalizeTraversalMode, routesForMode } from '../core/lessonTraversal.js';
import { TraversalControl } from './traversalControl.js';
import { detectOpening } from '../core/openings.js';
import { findOpeningTransposition } from '../core/openingTranspositions.js';
import { formatBranchNarration, relevantBranchNarration } from '../core/branchNarration.js';
import { animateBoardStep, clearBoardNarrationCues, previewBoardLine, showBoardNarrationCues } from './narrationMarks.js';
import { createSpeechSync, findSpeechCueIndices } from './speechSync.js';
import { classifyMove } from '../core/quality.js';
import { getSettings, updateSettings } from '../core/settings.js';
import { escapeHtml } from '../core/util.js';
import { recordActivity } from '../core/profile.js';
import { getLanguage, t } from '../core/i18n/index.js';
import { humanizeTutorText } from '../core/tutorSpeechHumanize.js';
import { buildStudyMoveSpeech, spokenMoveName, studySpeechWithoutMove } from '../core/tutorSpeech.js';
import { promotionDialog, showToast } from './components.js';
import { ChessBoard } from './board.js';
import { applyBoardAppearance } from './render.js';
import { openMoveWalkthrough } from './moveWalkthroughPlayer.js';
import { prepareMoveExplanation } from './moveExplanation.js';

const AUTOPLAY_MS = 3200;

/**
 * Lecciones con árbol de variantes. El tablero acepta cualquier jugada legal:
 * si pertenece al árbol se sigue la teoría; si no, Stockfish la evalúa y el tutor la comenta.
 */
export class LessonsView {
  constructor(app) {
    this.app = app;
    this.listEl = document.getElementById('lessons-list');
    this.boardEl = document.getElementById('lessons-board');
    this.titleEl = document.getElementById('lessons-lesson-title');
    this.kindEl = document.getElementById('lessons-lesson-kind');
    this.counterEl = document.getElementById('lessons-counter');
    this.cleanStateEl = document.getElementById('lessons-clean-state');
    this.traversalSelect = document.getElementById('lessons-traversal');
    this.tourProgressEl = document.getElementById('lessons-tour-progress');
    this.stepEl = document.getElementById('lessons-step-text');
    this.branchesEl = document.getElementById('lessons-branches');
    this.whyEl = document.getElementById('lessons-why-text');
    this.freeResultEl = document.getElementById('lessons-free-result');
    this.sourcesEl = document.getElementById('lessons-sources');
    this.routeEl = document.getElementById('lessons-route');
    this.prevButton = document.getElementById('lessons-prev');
    this.nextButton = document.getElementById('lessons-next');
    this.playButton = document.getElementById('lessons-play');
    this.whyButton = document.getElementById('lessons-why');
    this.listenButton = document.getElementById('lessons-listen');
    this.explainMoveButton = document.getElementById('lessons-explain-move');
    this.narrationSelect = document.getElementById('lessons-narration-mode');
    this.theoryButton = document.getElementById('lessons-theory');
    this.lessonId = LESSONS[0].id;
    this.history = [];
    this.tree = null;
    this.playing = false;
    this.timer = null;
    this.waitResolve = null;
    this.playToken = 0;
    this.whyOpen = false;
    this.evaluating = false;
    this.promotionOpen = false;
    this.currentStepText = '';
    this.currentWhyText = '';
    this.currentSpokenText = '';
    this.traversalMode = 'depth';
    this.leafRoutes = [];
    this.tour = null;
    this.branchMenuOpen = false;
    this.currentTransposition = null;
    this.lastHistoryTransposition = null;
    this.currentSpeechAlternatives = [];
    this.moveExplanation = null;
    this.moveExplanationLoading = false;
    this.moveExplanationToken = 0;
    this.traversalControl = new TraversalControl(this.traversalSelect, {
      value: this.traversalMode,
      onChange: (mode) => this.setTraversalMode(mode),
    });
    this.board = new ChessBoard(this.boardEl, {
      interactive: true,
      orientation: 'w',
      showCoordinates: true,
      pieceSet: getSettings().pieceSet,
      animate: true,
      onSelect: (square) => this.handleSelect(square),
      onMove: (move) => this.handleBoardMove(move),
    });
    this.applyAppearance();
    this.bind();
  }

  bind() {
    this.listEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-lesson-id]');
      if (!button) return;
      this.selectLesson(button.dataset.lessonId);
    });
    this.prevButton?.addEventListener('click', () => this.goPrevious());
    this.nextButton?.addEventListener('click', () => this.handleNextNavigation());
    this.playButton.addEventListener('click', () => this.togglePlay());
    this.whyButton.addEventListener('click', () => this.showWhy());
    this.listenButton.addEventListener('click', () => this.listen());
    this.explainMoveButton?.addEventListener('click', () => this.explainCurrentMove());
    this.narrationSelect?.addEventListener('change', () => {
      const enabled = this.narrationSelect.value !== 'off';
      updateSettings({ speechEnabled: enabled });
      if (!enabled) this.stopSpeech();
    });
    this.theoryButton.addEventListener('click', () => this.backToTheory());
    this.routeEl?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-lesson-depth]');
      if (!button) return;
      this.goToPathLength(Number(button.dataset.lessonDepth));
    });
    this.branchesEl.addEventListener('click', (event) => {
      const back = event.target.closest('[data-lesson-action="back-branch"]');
      if (back) {
        this.backToBranchPoint();
        return;
      }
      const button = event.target.closest('[data-branch-san]');
      if (!button) return;
      this.playBranch(button.dataset.branchSan);
    });
  }

  activate() {
    this.applyAppearance();
    this.selectLesson(this.lessonId);
  }

  deactivate() {
    this.pause();
    this.stopSpeech();
    this.closeMoveExplanation({ restore: false });
  }

  refresh() {
    this.applyAppearance();
    this.renderStep({ animate: false });
  }

  refreshLanguage() {
    this.applyAppearance();
    this.traversalControl?.refreshLanguage();
    this.renderLessonList();
    this.renderStep({ animate: false });
    this.updateTourUi();
  }

  setTraversalMode(mode) {
    const normalized = normalizeTraversalMode(mode);
    this.traversalControl?.setValue(normalized);
    if (normalized === this.traversalMode) {
      this.updateTourUi();
      return;
    }
    const wasPlaying = this.playing;
    this.pause();
    this.traversalMode = normalized;
    this.updateTourUi();
    if (wasPlaying) this.togglePlay();
  }

  refreshAppearance() {
    this.applyAppearance();
  }

  applyAppearance() {
    applyBoardAppearance(this.boardEl, getSettings(), this.board);
  }

  stopSpeech() {
    this.app.speech?.cancel?.();
  }

  selectLesson(id) {
    this.pause();
    this.stopSpeech();
    this.closeMoveExplanation({ restore: false });
    this.lessonId = getLesson(id).id;
    this.history = [];
    this.tree = getLesson(this.lessonId).tree;
    this.leafRoutes = collectLeafRoutes(this.tree);
    this.tour = null;
    this.branchMenuOpen = false;
    this.whyOpen = false;
    this.evaluating = false;
    this.lessonRecorded = false;
    this.lessonAssisted = false;
    this.renderLessonList();
    this.renderStep({ animate: false });
    this.updateTourUi();
  }

  kindKey(lesson) {
    if (lesson.kind === 'defense') return 'lessons.kindDefense';
    if (lesson.kind === 'gambit') return 'lessons.kindGambit';
    return 'lessons.kindOpening';
  }

  countBranches(branches) {
    if (!branches?.length) return 0;
    return branches.reduce((total, branch) => total + 1 + this.countBranches(branch.children), 0);
  }

  renderLessonList() {
    this.listEl.innerHTML = '';
    for (const lesson of LESSONS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `lesson-item${lesson.id === this.lessonId ? ' is-active' : ''}`;
      button.dataset.lessonId = lesson.id;
      const eyebrow = document.createElement('span');
      eyebrow.className = 'lesson-item-eyebrow';
      eyebrow.textContent = t(this.kindKey(lesson));
      const title = document.createElement('strong');
      title.textContent = lessonTitle(lesson);
      const meta = document.createElement('span');
      meta.className = 'lesson-item-meta';
      meta.textContent = t('lessons.branchesCount', { count: this.countBranches(lesson.tree) });
      button.append(eyebrow, title, meta);
      this.listEl.append(button);
    }
  }

  get lesson() {
    return getLesson(this.lessonId);
  }

  currentFen() {
    const last = this.history[this.history.length - 1];
    return last ? last.fenAfter : (this.lesson.startFen ?? START_FEN);
  }

  recomputeTree() {
    let branches = this.lesson.tree;
    for (const item of this.history) {
      const branch = branches ? findBranch(branches, item.san) : null;
      branches = branch ? branch.children : null;
    }
    this.tree = branches;
  }

  transpositionStatement(transposition) {
    return transposition
      ? t('lessons.transpositionNotice', { name: transposition.name })
      : '';
  }

  withTransposition(text, transposition) {
    const notice = this.transpositionStatement(transposition);
    if (!notice) return text ?? '';
    return `${text ?? ''} ${notice}`.trim();
  }

  lastTranspositionInHistory() {
    for (let index = this.history.length - 1; index >= 0; index -= 1) {
      if (this.history[index].transposition) return this.history[index].transposition;
    }
    return null;
  }

  branchTransposition(branch, chess = null) {
    if (!branch?.san) return null;
    const position = chess ?? new Chess(this.currentFen());
    const probe = new Chess(position.fen());
    let moved;
    try {
      moved = probe.move(branch.san);
    } catch {
      moved = null;
    }
    if (!moved) return null;
    const previousSans = this.history.map((item) => item.san);
    return findOpeningTransposition([...previousSans, branch.san], probe.fen(), {
      previousOpening: previousSans.length ? detectOpening(previousSans) : null,
      previousTransposition: this.lastTranspositionInHistory(),
    });
  }

  transpositionNoticeBox(transposition) {
    const box = document.createElement('div');
    box.className = 'lessons-transposition-box';
    const heading = document.createElement('h3');
    heading.textContent = t('lessons.transpositionTitle');
    const text = document.createElement('p');
    text.textContent = this.transpositionStatement(transposition);
    box.append(heading, text);
    return box;
  }

  clearNarrationMarks() {
    clearBoardNarrationCues(this.board);
  }

  showNarrationMarks(cueText, alternatives = this.currentSpeechAlternatives, stepOverride = undefined) {
    const step = stepOverride === undefined
      ? this.history[this.history.length - 1] ?? null
      : stepOverride;
    showBoardNarrationCues(this.board, {
      text: cueText,
      move: step?.move ?? null,
      fenAfter: step?.fenAfter ?? null,
      alternatives,
    });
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

  restoreBoardAtCurrentStep({ reverse = false } = {}) {
    const chess = new Chess(this.currentFen());
    const step = this.history[this.history.length - 1] ?? null;
    this.board.setPosition(chess.fen(), {
      animate: false,
      reverse,
      lastMove: step ? { from: step.from, to: step.to } : null,
      check: chess.inCheck() ? findKingSquare(chess, chess.turn()) : null,
    });
    this.board.setArrows([]);
    this.board.setLegalMoves([]);
  }

  async narratePlain(text, token) {
    if (!text) return;
    this.currentSpokenText = text;
    this.currentSpeechAlternatives = [];
    await this.narrateAndWait(token, { step: null });
  }

  async narrateStepWithMove(step, text, token, { moveAnnounced = false } = {}) {
    if (!step?.move?.from || !step.fenBefore || !step.fenAfter) {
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
        beforeFen: step.fenBefore,
        afterFen: step.fenAfter,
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
        fenAfter: step.fenAfter,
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
      if (!active()) return;
      const baseFen = this.currentFen();
      const text = formatBranchNarration(entry);
      const sans = [entry.branch.san, ...(entry.continuation ?? [])];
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

  describeHistoryItem(item, level, quality = null) {
    return describeMove({
      move: item.move,
      fenBefore: item.fenBefore,
      fenAfter: item.fenAfter,
      ply: item.ply,
      quality,
      beforeAnalysis: null,
      opening: item.opening,
      previousOpening: item.previousOpening,
      playerColor: null,
      commentaryLevel: level,
    });
  }

  handleSelect(square) {
    if (this.evaluating || this.promotionOpen) return;
    const chess = new Chess(this.currentFen());
    const moves = chess.moves({ square, verbose: true });
    this.board.setLegalMoves(moves);
  }

  async handleBoardMove(payload) {
    if (this.evaluating || this.promotionOpen) return;
    this.pause();
    const fenBefore = this.currentFen();
    const chess = new Chess(fenBefore);
    let promotion = payload.promotion;
    if (payload.needsPromotion) {
      this.promotionOpen = true;
      this.board.setInteractive(false);
      promotion = await promotionDialog(chess.turn(), getSettings().pieceSet);
      this.promotionOpen = false;
      if (!promotion) {
        this.board.setInteractive(true);
        this.renderStep({ animate: false });
        return;
      }
    }
    let move;
    try {
      move = chess.move({ from: payload.from, to: payload.to, promotion });
    } catch {
      move = null;
    }
    if (!move) {
      this.app.playSound?.('illegal');
      this.renderStep({ animate: false });
      return;
    }
    this.commitMove(move, fenBefore, chess.fen());
  }

  playBranch(san, { keepPlaying = false, narrate = true } = {}) {
    if (this.evaluating) return;
    if (!keepPlaying) this.pause();
    const fenBefore = this.currentFen();
    const chess = new Chess(fenBefore);
    let move;
    try {
      move = chess.move(san);
    } catch {
      move = null;
    }
    if (!move) return;
    this.commitMove(move, fenBefore, chess.fen(), { narrate });
  }

  commitMove(move, fenBefore, fenAfter, { narrate = true } = {}) {
    const branch = this.tree ? findBranch(this.tree, move.san) : null;
    const previousSan = this.history.map((item) => item.san);
    const previousOpening = previousSan.length ? detectOpening(previousSan) : null;
    const opening = detectOpening([...previousSan, move.san]);
    const item = {
      san: move.san,
      color: move.color,
      ply: this.history.length,
      from: move.from,
      to: move.to,
      move: { ...move, before: fenBefore, after: fenAfter },
      fenBefore,
      fenAfter,
      opening,
      previousOpening,
      inTree: Boolean(branch),
      idea: branch?.idea ?? null,
      freeText: null,
    };
    item.transposition = findOpeningTransposition([...previousSan, move.san], fenAfter, {
      previousOpening,
      previousTransposition: this.lastTranspositionInHistory(),
    });
    this.history.push(item);
    this.tree = branch ? branch.children : null;
    if (!this.tree?.length && !this.lessonRecorded) {
      this.lessonRecorded = true;
      recordActivity({ type: 'lesson', id: this.lessonId, title: lessonTitle(this.lesson), level: 'Lección', clean: !this.lessonAssisted });
    }
    this.whyOpen = false;
    this.branchMenuOpen = false;
    this.renderStep({ animate: true, narrate: narrate && Boolean(branch) });
    if (!branch) this.evaluateFreeMove(item);
  }

  spokenStep(step, commentaryLevel = getSettings().commentaryLevel, text = null) {
    if (!step) return '';
    const coachText = text ?? this.describeHistoryItem(step, commentaryLevel);
    return buildStudyMoveSpeech({
      san: step.san,
      color: step.color ?? step.move?.color ?? null,
      move: step.move,
      coachText,
      quality: step.quality ?? null,
      opening: step.opening ?? null,
      previousOpening: step.previousOpening ?? null,
      commentaryLevel,
    });
  }

  async evaluateFreeMove(item) {
    this.lessonAssisted = true;
    this.renderCleanState();
    const targetLength = this.history.length;
    this.evaluating = true;
    this.board.setInteractive(false);
    this.freeResultEl.hidden = false;
    this.freeResultEl.textContent = t('lessons.freeEvaluating');
    try {
      const analyst = await this.app.ensureAnalyst();
      const [before, after] = await Promise.all([
        analyst.analyze(item.fenBefore, { profile: 'game', priority: 8 }),
        analyst.analyze(item.fenAfter, { profile: 'game', priority: 8 }),
      ]);
      if (this.history.length !== targetLength || this.history[targetLength - 1] !== item) return;
      const quality = classifyMove({
        before,
        after,
        move: item.move,
        fenBefore: item.fenBefore,
        fenAfter: item.fenAfter,
      });
      const explanation = this.describeHistoryItem(item, 'extended', quality);
      item.freeExplanation = explanation;
      item.freeText = `${t('lessons.freeMove', { san: item.san })} ${explanation}`;
      item.quality = quality;
      this.evaluating = false;
      this.freeResultEl.hidden = false;
      this.freeResultEl.textContent = item.freeText;
      if (this.app.speech) this.app.speak(this.spokenStep(item, 'extended', this.withTransposition(explanation, item.transposition)), { silent: true });
      this.renderStep({ animate: false });
    } catch (error) {
      console.error(error);
      if (this.history.length === targetLength) {
        this.freeResultEl.textContent = t('lessons.error');
        showToast(t('lessons.error'), 'error');
      }
    } finally {
      this.evaluating = false;
      if (this.promotionOpen === false) this.board.setInteractive(true);
    }
  }

  renderStep({ animate = false, narrate = false, reverse = false } = {}) {
    if (this.narrationSelect) this.narrationSelect.value = getSettings().speechEnabled ? 'full' : 'off';
    if (this.moveExplanation) {
      const active = this.moveExplanation;
      this.moveExplanation = null;
      active.close({ restore: false });
    }
    const lesson = this.lesson;
    const step = this.history[this.history.length - 1] ?? null;
    this.currentTransposition = step?.transposition ?? null;
    this.currentSpeechAlternatives = [];
    const chess = new Chess(this.currentFen());
    this.board.setPosition(chess.fen(), { animate, reverse });
    if (step) {
      this.board.setLastMove({ from: step.from, to: step.to });
    } else {
      this.board.setLastMove(null);
    }
    if (chess.inCheck()) this.board.setCheck(findKingSquare(chess, chess.turn()));
    else this.board.setCheck(null);
    this.board.setArrows([]);
    this.board.setLegalMoves([]);
    this.board.setSelectableColor(chess.turn());
    if (!this.evaluating) this.board.setInteractive(true);

    this.titleEl.textContent = lessonTitle(lesson);
    this.kindEl.textContent = t(this.kindKey(lesson));
    this.counterEl.textContent = t('lessons.historyCount', { count: this.history.length });
    this.renderCleanState();

    this.stepEl.innerHTML = '';
    this.currentSpokenText = '';
    if (!step) {
      this.currentStepText = t('lessons.intro', { name: lessonTitle(lesson) });
      this.currentWhyText = t('lessons.introWhy');
      this.currentSpokenText = humanizeTutorText(this.currentStepText, getLanguage());
      const intro = document.createElement('p');
      intro.textContent = this.currentStepText;
      this.stepEl.append(intro);
    } else if (step.inTree) {
      const text = this.describeHistoryItem(step, getSettings().commentaryLevel);
      const idea = step.idea ? t(`lessons.ideas.${step.idea}`) : '';
      this.currentStepText = this.withTransposition(idea ? `${text} ${idea}` : text, step.transposition);
      this.currentWhyText = this.withTransposition(this.describeHistoryItem(step, 'extended'), step.transposition);
      this.currentSpokenText = this.spokenStep(step, getSettings().commentaryLevel, this.currentStepText);
      const badge = document.createElement('span');
      badge.className = 'lesson-move-badge';
      badge.textContent = moveLabel(step.san, step.color, step.ply);
      const body = document.createElement('p');
      body.textContent = this.currentStepText;
      this.stepEl.append(badge, body);
    } else {
      const freeExplanation = step.freeExplanation || this.describeHistoryItem(step, getSettings().commentaryLevel);
      this.currentStepText = this.withTransposition(step.freeText || freeExplanation, step.transposition);
      this.currentWhyText = this.withTransposition(step.freeText || step.freeExplanation || this.describeHistoryItem(step, 'extended'), step.transposition);
      this.currentSpokenText = this.spokenStep(step, getSettings().commentaryLevel, this.withTransposition(freeExplanation, step.transposition));
      const badge = document.createElement('span');
      badge.className = 'lesson-move-badge is-free';
      badge.textContent = moveLabel(step.san, step.color, step.ply);
      const body = document.createElement('p');
      body.textContent = this.currentStepText;
      this.stepEl.append(badge, body);
    }

    this.whyEl.textContent = this.currentWhyText;
    this.whyEl.hidden = !this.whyOpen;
    this.whyButton.setAttribute('aria-expanded', String(this.whyOpen));
    this.whyButton.classList.toggle('is-active', this.whyOpen);

    this.theoryButton.hidden = !(this.history.some((item) => item.inTree) && step && !step.inTree);
    this.renderRoute();
    this.renderPlayButton();
    this.renderBranches(chess);
    this.renderNavigation();
    this.renderSources();
    this.renderFreeResult(step);
    this.updateTourUi();
    this.updateExplainMoveButton();
    if (narrate && step) this.speakCurrent();
    if (!narrate && this.currentSpokenText) this.app.prepareSpeech?.(this.currentSpokenText);
  }

  renderCleanState() {
    if (!this.cleanStateEl) return;
    this.cleanStateEl.textContent = this.history.length
      ? (this.lessonAssisted ? t('lessons.assistedState') : t('lessons.cleanState'))
      : '';
  }

  renderRoute() {
    if (!this.routeEl) return;
    this.routeEl.replaceChildren();
    const addNode = (depth, label, active) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `explorer-path-node${active ? ' is-active' : ''}`;
      button.dataset.lessonDepth = String(depth);
      button.textContent = label;
      this.routeEl.append(button);
    };
    addNode(0, t('lessons.start'), this.history.length === 0);
    this.history.forEach((item, index) => {
      addNode(index + 1, moveLabel(item.san, item.color, item.ply), index === this.history.length - 1);
    });
  }

  renderBranches(chess) {
    this.branchesEl.innerHTML = '';
    const step = this.history[this.history.length - 1];
    if (step?.transposition) {
      this.branchesEl.append(this.transpositionNoticeBox(step.transposition));
    }
    if (!this.tree?.length) {
      this.branchMenuOpen = false;
      if (!step?.inTree) return;
      const box = document.createElement('div');
      box.className = 'lessons-end-of-line';
      const heading = document.createElement('h3');
      heading.textContent = t('lessons.endOfLineTitle');
      const text = document.createElement('p');
      text.textContent = t('lessons.endOfLineText');
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'btn btn-secondary btn-sm';
      back.dataset.lessonAction = 'back-branch';
      back.innerHTML = `<svg class="ic"><use href="#i-undo"></use></svg><span>${escapeHtml(t('lessons.backToBranch'))}</span>`;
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
    list.className = 'lesson-branches';
    const probabilities = branchProbabilities(this.tree);
    this.tree.forEach((branch, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'lesson-branch';
      button.dataset.branchSan = branch.san;
      button.dataset.branchProbability = String(probabilities[index]);
      const head = document.createElement('span');
      head.className = 'lesson-branch-head';
      const main = document.createElement('span');
      main.className = 'lesson-branch-move';
      main.textContent = moveLabel(branch.san, chess.turn(), this.history.length);
      const probability = document.createElement('span');
      probability.className = 'lesson-branch-prob';
      probability.textContent = t('lessons.probabilityShort', { percent: probabilities[index] });
      probability.title = t('lessons.probabilityHint');
      head.append(main, probability);
      const meter = document.createElement('span');
      meter.className = 'lesson-branch-meter';
      const fill = document.createElement('span');
      fill.style.width = `${probabilities[index]}%`;
      meter.append(fill);
      const note = document.createElement('span');
      note.className = 'lesson-branch-note';
      const kind = t(index === 0 ? 'lessons.mainLine' : 'lessons.sideLine');
      const idea = branch.idea ? t(`lessons.ideas.${branch.idea}`) : '';
      note.textContent = idea ? `${kind} · ${idea}` : kind;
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

  renderNavigation() {
    if (!this.prevButton || !this.nextButton) return;
    this.prevButton.disabled = this.history.length === 0;
    const count = this.tree?.length ?? 0;
    this.nextButton.disabled = count === 0;
    const multiple = count > 1;
    this.nextButton.classList.toggle('is-active', multiple && this.branchMenuOpen);
    this.nextButton.setAttribute('aria-expanded', String(multiple && this.branchMenuOpen));
    const label = this.nextButton.querySelector('span');
    if (!label) return;
    if (multiple) {
      label.textContent = this.branchMenuOpen
        ? t('lessons.nextHideOptions')
        : t('lessons.nextWithOptions', { count });
    } else {
      label.textContent = t('lessons.next');
    }
  }

  handleNextNavigation() {
    if (this.evaluating || !this.tree?.length) return;
    this.pause();
    if (this.tree.length === 1) {
      this.branchMenuOpen = false;
      this.playBranch(this.tree[0].san);
      return;
    }
    this.branchMenuOpen = !this.branchMenuOpen;
    this.renderStep({ animate: false });
    if (this.branchMenuOpen) {
      window.requestAnimationFrame(() => {
        const first = this.branchesEl.querySelector('.lesson-branch');
        first?.focus?.({ preventScroll: true });
        first?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      });
    }
  }

  goPrevious() {
    if (!this.history.length) return;
    this.pause();
    this.stopSpeech();
    this.history = this.history.slice(0, -1);
    this.recomputeTree();
    this.whyOpen = false;
    this.evaluating = false;
    this.branchMenuOpen = this.tree?.length > 1;
    this.renderStep({ animate: true, narrate: true, reverse: true });
  }

  renderSources() {
    this.sourcesEl.innerHTML = '';
    const heading = document.createElement('h3');
    heading.textContent = t('lessons.sources');
    this.sourcesEl.append(heading);
    const list = document.createElement('ul');
    for (const source of this.lesson.sources ?? []) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = source.label;
      item.append(link);
      list.append(item);
    }
    this.sourcesEl.append(list);
  }

  renderFreeResult(step) {
    if (!step || step.inTree) {
      this.freeResultEl.hidden = true;
      this.freeResultEl.textContent = '';
      return;
    }
    this.freeResultEl.hidden = false;
    if (this.evaluating) {
      this.freeResultEl.textContent = t('lessons.freeEvaluating');
    } else {
      this.freeResultEl.textContent = step.freeText || t('lessons.freeEvaluating');
    }
  }

  renderPlayButton() {
    const key = this.playing ? 'lessons.pause' : 'lessons.play';
    const iconId = this.playing ? 'i-pause' : 'i-play';
    this.playButton.innerHTML = `<svg class="ic"><use href="#${iconId}"></use></svg><span>${t(key)}</span>`;
    this.playButton.setAttribute('aria-pressed', String(this.playing));
  }

  traversalLabel(mode = this.traversalMode) {
    if (mode === 'breadth') return t('lessons.traversalBreadth');
    if (mode === 'main') return t('lessons.traversalMain');
    return t('lessons.traversalDepth');
  }

  updateTourUi() {
    this.traversalControl?.setValue(this.traversalMode);
    if (!this.tourProgressEl) return;
    if (this.tour && this.playing) {
      this.tourProgressEl.textContent = t('lessons.tourProgress', {
        current: this.tour.index + 1,
        total: this.tour.total,
        mode: this.traversalLabel(this.tour.mode),
      });
    } else {
      const count = this.leafRoutes?.length ?? 0;
      this.tourProgressEl.textContent = count ? t('lessons.tourVariantsTotal', { count }) : '';
    }
  }

  rewindTo(length) {
    const target = Math.max(0, Math.min(this.history.length, length));
    if (target === this.history.length) return;
    this.history = this.history.slice(0, target);
    this.recomputeTree();
    this.whyOpen = false;
    this.branchMenuOpen = false;
    this.evaluating = false;
    this.renderStep({ animate: true, narrate: false, reverse: true });
  }

  resetToRootForTour() {
    const hadMoves = this.history.length > 0;
    this.history = [];
    this.tree = this.lesson.tree;
    this.recomputeTree();
    this.whyOpen = false;
    this.branchMenuOpen = false;
    this.evaluating = false;
    this.renderStep({ animate: true, narrate: false, reverse: hadMoves });
  }

  branchNarrationOptions(branches = []) {
    const currentSans = this.history.map((item) => item.san);
    return relevantBranchNarration({
      branches,
      currentFen: this.currentFen(),
      currentSans,
      previousOpening: currentSans.length ? detectOpening(currentSans) : null,
      previousTransposition: this.lastTranspositionInHistory(),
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

  branchChoiceData(branches, node) {
    const index = branches?.indexOf(node) ?? -1;
    const probability = index >= 0 ? branchProbabilities(branches)[index] : null;
    return {
      move: spokenMoveName(node.san, getLanguage()),
      percent: probability ?? 0,
    };
  }

  branchChoice(branches, node, key = 'lessons.tourChoose') {
    return t(key, this.branchChoiceData(branches, node));
  }

  positionPhrase(ply) {
    return ply === 0
      ? t('lessons.tourPositionStart')
      : t('lessons.tourPositionMove', { ply });
  }

  goToPathLength(length) {
    const target = Math.max(0, Math.min(this.history.length, length));
    if (target === this.history.length) return;
    this.pause();
    this.history = this.history.slice(0, target);
    this.recomputeTree();
    this.whyOpen = false;
    this.branchMenuOpen = false;
    this.evaluating = false;
    this.renderStep({ animate: true, narrate: target > 0, reverse: true });
  }

  backToBranchPoint() {
    this.pause();
    let branches = this.lesson.tree;
    let target = 0;
    for (let depth = 0; depth < this.history.length; depth += 1) {
      if (branches?.length > 1) target = depth;
      const item = this.history[depth];
      const branch = findBranch(branches ?? [], item.san);
      branches = branch ? branch.children : null;
    }
    this.history = this.history.slice(0, target);
    this.recomputeTree();
    this.whyOpen = false;
    this.branchMenuOpen = this.tree?.length > 1;
    this.evaluating = false;
    this.renderStep({ animate: true, narrate: false, reverse: true });
  }

  backToTheory() {
    this.pause();
    let lastInTree = -1;
    this.history.forEach((item, index) => {
      if (item.inTree) lastInTree = index;
    });
    this.history = this.history.slice(0, Math.max(0, lastInTree + 1));
    this.recomputeTree();
    this.whyOpen = false;
    this.branchMenuOpen = false;
    this.evaluating = false;
    this.renderStep({ animate: true, narrate: false, reverse: true });
  }

  togglePlay() {
    if (this.playing) {
      this.pause();
      return;
    }
    if (!this.tree?.length) {
      this.selectLesson(this.lessonId);
    }
    this.branchMenuOpen = false;
    this.playing = true;
    this.playToken += 1;
    const token = this.playToken;
    this.renderPlayButton();
    this.renderNavigation();
    this.updateTourUi();
    this.runGuidedPlayback(token);
  }

  async runGuidedPlayback(token) {
    const mode = this.traversalMode === 'breadth' ? 'breadth' : this.traversalMode === 'main' ? 'main' : 'depth';
    const routes = routesForMode(this.lesson.tree, mode);
    if (!routes.length) {
      this.pause();
      return;
    }
    const active = () => this.playing && token === this.playToken;
    const announcedBranches = new Set();
    let previous = [];
    for (let index = 0; index < routes.length; index += 1) {
      if (!active()) return;
      const route = routes[index];
      const prefix = commonPrefixLength(previous, route);
      if (this.history.length > prefix) this.rewindTo(prefix);
      this.tour = { mode, routes, index, total: routes.length };
      this.updateTourUi();
      for (let stepIndex = prefix; stepIndex < route.length; stepIndex += 1) {
        if (!active()) return;
        const node = route[stepIndex];
        const siblings = this.tree ?? [];
        let moveAnnounced = false;
        if (mode === 'main') {
          if (index === 0 && stepIndex === 0 && this.history.length === 0) {
            const intro = this.currentSpokenText || this.currentStepText;
            await this.narratePlain(intro, token);
            if (!active()) return;
          }
        } else {
          if (index === 0 && stepIndex === 0 && this.history.length === 0) {
            const startKey = mode === 'breadth' ? 'lessons.tourStartBreadth' : 'lessons.tourStartDepth';
            await this.narratePlain(t(startKey, { name: lessonTitle(this.lesson), total: routes.length }), token);
            if (!active()) return;
          }
          if (siblings.length > 1) {
            const branchKey = `${this.currentFen()}|${siblings.length}`;
            const visited = announcedBranches.has(branchKey);
            const options = this.branchNarrationOptions(siblings);
            if (options.length >= 2) {
              if (!visited) {
                announcedBranches.add(branchKey);
                await this.narratePlain(t('lessons.tourAlternativesIntro', { count: options.length }), token);
                if (!active()) return;
                await this.narrateAlternatives(options, token);
                if (!active()) return;
                moveAnnounced = options.some((entry) => entry.branch.san === node.san);
              } else {
                await this.narratePlain(t('lessons.tourBacktrackAnother', { position: this.positionPhrase(stepIndex) }), token);
                if (!active()) return;
              }
            }
          }
        }
        this.playBranch(node.san, { keepPlaying: true, narrate: false });
        if (!active()) return;
        const step = this.history[this.history.length - 1];
        let stepText = this.currentSpokenText;
        if (stepIndex === route.length - 1 && index < routes.length - 1) {
          stepText = `${stepText} ${t('lessons.tourBranchEnd')}`.trim();
        }
        if (index === routes.length - 1 && stepIndex === route.length - 1) {
          stepText = `${stepText} ${t('lessons.tourComplete', { count: routes.length })}`.trim();
        }
        await this.narrateStepWithMove(step, stepText, token, { moveAnnounced });
        if (!active()) return;
      }
      previous = route;
    }
    if (active()) this.pause();
  }

  async runPlayback(token) {
    while (this.playing && token === this.playToken) {
      await this.narrateAndWait(token);
      if (!this.playing || token !== this.playToken) return;
      const next = this.tree?.[0];
      if (!next) {
        this.pause();
        return;
      }
      this.playBranch(next.san, { keepPlaying: true, narrate: false });
      if (!this.playing || token !== this.playToken) return;
      if (!this.tree?.length) {
        await this.narrateAndWait(token);
        if (this.playing && token === this.playToken) this.pause();
        return;
      }
    }
  }

  async narrateAndWait(token, options = {}) {
    const text = this.currentSpokenText || this.currentStepText;
    if (!text) return;
    const alternatives = this.currentSpeechAlternatives ?? [];
    this.showNarrationMarks(text, alternatives, options.step);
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
      this.renderPlayButton();
      this.app.speech?.cancel?.();
    }
    this.tour = null;
    this.updateTourUi();
  }

  speakCurrent() {
    const text = this.currentSpokenText || this.currentStepText;
    if (!text) return;
    this.speakNarration(text);
  }

  updateExplainMoveButton() {
    if (!this.explainMoveButton) return;
    const step = this.history[this.history.length - 1] ?? null;
    this.explainMoveButton.disabled = !step?.move || this.evaluating || this.moveExplanationLoading || Boolean(this.moveExplanation);
  }

  closeMoveExplanation({ restore = false } = {}) {
    this.moveExplanationToken += 1;
    this.moveExplanationLoading = false;
    const active = this.moveExplanation;
    this.moveExplanation = null;
    if (active) active.close({ restore });
    this.updateExplainMoveButton();
  }

  async explainCurrentMove() {
    const step = this.history[this.history.length - 1] ?? null;
    if (!step?.fenBefore || !step?.fenAfter || !step?.move || this.moveExplanation || this.moveExplanationLoading) return;
    this.pause();
    this.stopSpeech();
    this.clearNarrationMarks();
    const token = ++this.moveExplanationToken;
    const lessonId = this.lessonId;
    const ideaText = this.currentStepText;
    this.moveExplanationLoading = true;
    this.board.setInteractive(false);
    this.updateExplainMoveButton();
    showToast(t('game.moveExplainPreparing'), 'info', 1600);
    const isCurrent = () => (
      token === this.moveExplanationToken
      && this.lessonId === lessonId
      && this.history[this.history.length - 1] === step
      && !this.moveExplanation
    );
    const result = await prepareMoveExplanation({
      app: this.app,
      fenBefore: step.fenBefore,
      fenAfter: step.fenAfter,
      move: step.move,
      quality: step.quality ?? null,
      ideaText,
      context: 'lesson',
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
      this.board.setInteractive(true);
      this.updateExplainMoveButton();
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
        if (this.lessonId === lessonId) this.renderStep({ animate: false });
      },
    });
    this.updateExplainMoveButton();
  }

  showWhy() {
    const step = this.history[this.history.length - 1];
    if (!step) {
      this.whyOpen = true;
      this.whyEl.textContent = t('lessons.introWhy');
      this.whyEl.hidden = false;
      this.whyButton.setAttribute('aria-expanded', 'true');
      this.whyButton.classList.add('is-active');
      this.app.speak(humanizeTutorText(t('lessons.introWhy'), getLanguage()), { silent: true });
      return;
    }
    this.pause();
    this.lessonAssisted = true;
    this.whyOpen = true;
    this.whyEl.textContent = this.currentWhyText;
    this.renderCleanState();
    this.whyEl.hidden = false;
    this.whyButton.setAttribute('aria-expanded', 'true');
    this.whyButton.classList.add('is-active');
    const whyCoachText = step.freeExplanation
      ? this.withTransposition(step.freeExplanation, step.transposition)
      : this.currentWhyText;
    this.speakNarration(this.spokenStep(step, 'extended', whyCoachText), { cueText: whyCoachText, alternatives: [] });
  }

  listen() {
    this.pause();
    const step = this.history[this.history.length - 1] ?? null;
    if (step) {
      const whySource = step.freeExplanation
        ? this.withTransposition(step.freeExplanation, step.transposition)
        : this.currentWhyText;
      const whyText = humanizeTutorText(whySource, getLanguage());
      const cueText = `${this.currentStepText} ${whySource}`;
      this.speakNarration(`${this.currentSpokenText} ${whyText}`.trim(), { cueText, alternatives: [] });
      return;
    }
    const text = `${this.currentStepText} ${this.currentWhyText}`.trim();
    this.speakNarration(humanizeTutorText(text, getLanguage()), { cueText: text, alternatives: [] });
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
