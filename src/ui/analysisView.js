/**
 * @file src/ui/analysisView.js
 * @summary Vista de análisis: navegación, evaluación, clasificación, informe, gráfica, coach y demostraciones.
 * @requires Analyst, Game/Chess, ChessBoard, EvalBar, report y coach.
 * @usedBy App, LibraryView y GameView.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { moveCountLabel, t } from '../core/i18n/index.js';
import { DEPTH_PROFILES } from '../core/analyst.js';
import { GameAnalysisRunner, GAME_ANALYSIS_QUICK } from '../core/gameAnalysisRunner.js';
import { buildTimeline, buildReport, formatAccuracy, resultLabelParts } from '../core/report.js';
import { buildAnalysisSnapshot, restoreAnalysisSnapshot } from '../core/analysisSnapshot.js';
import { classifyMove } from '../core/quality.js';
import { describeMove, describePositionSummary, describeAlternativeLine } from '../core/coach.js';
import {
  buildAnalysisNarration,
  normalizeAnalysisNarrationMode,
  shouldNarrateAnalysisMove,
} from '../core/analysisNarration.js';
import { findOpeningTransposition } from '../core/openingTranspositions.js';
import { clearBoardNarrationCues, showBoardNarrationCues } from './narrationMarks.js';
import { buildStudyMoveSpeech } from '../core/tutorSpeech.js';
import { buildMoveWalkthrough } from '../core/moveWalkthrough.js';
import { openMoveWalkthrough } from './moveWalkthroughPlayer.js';
import { figurineNotation, figurineSan } from '../core/moveText.js';
import { analyzeEndgame } from '../core/endgames.js';
import {
  detectOpening,
  openingDisplayName,
  openingIdea,
} from '../core/openings.js';
import { getSettings, updateSettings } from '../core/settings.js';
import { STANDARD_START_FEN } from '../core/startPositions.js';
import { enginePositionIssue, enginePositionErrorMessageKey } from '../core/positionSupport.js';
import { TUTORS, getTutor } from '../core/tutors.js';
import { listGames } from '../core/storage.js';
import { hasCustomGameTitle } from '../core/titles.js';
import {
  copyText,
  downloadText,
  escapeHtml,
  oppositeColor,
  PIECE_VALUES,
} from '../core/util.js';
import {
  EvalBar,
  icon,
  showModal,
  showToast,
} from './components.js';
import { ChessBoard } from './board.js';
import { GameBookPanel } from './gameBookPanel.js';
import { openSaveRepertoireDialog } from './repertoireView.js';
import { drawEvaluationGraph } from './evalGraph.js';
import { openBoardEditorDialog } from './boardEditorView.js';
import { InlineBoardEditor } from './inlineBoardEditor.js';
import {
  applyBoardAppearance,
  endgameCard,
  evalTextFromAnalysis,
  renderMoveList,
  renderPlayerBar,
} from './render.js';

const PIECE_ORDER = { q: 0, r: 1, b: 2, n: 3, p: 4 };
const ARROW_SEQUENCE_MS = 520;
const PLAYBACK_QUIET_MS = 1300;
const PLAYBACK_PAUSE_MS = 240;
const PREVIEW_ENTER_MS = 360;
const PREVIEW_FORWARD_MS = 560;
const PREVIEW_REVERSE_MS = 360;

/**
 * Vista de análisis de PGN: línea temporal, evaluación, clasificación, informe,
 * gráfica, coach y demostraciones. La usa App y recibe registros de la biblioteca.
 */
export class AnalysisView {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('screen-analysis');
    this.cacheElements();
    this.board = new ChessBoard(document.getElementById('analysis-board'), {
      fen: undefined,
      interactive: false,
      orientation: 'w',
      pieceSet: getSettings().pieceSet,
    });
    this.evalBar = new EvalBar(document.getElementById('analysis-evalbar-slot'), { orientation: 'w' });
    this.timeline = null;
    this.pgn = '';
    this.record = null;
    this.title = '';
    this.analyses = [];
    this.qualities = [];
    this.currentIndex = 0;
    this.previousIndex = 0;
    this.selectedMoveIndex = null;
    this.orientation = 'w';
    this.depthKey = 'balanced';
    this.analyzedDepthKey = null;
    this.runDepthKey = 'balanced';
    this.analysisComplete = false;
    this.analysisStopped = false;
    this.analysisDirty = false;
    this.analysisStored = false;
    this.analysisPartial = false;
    this.analysisSaveFailed = false;
    this.showingLanding = false;
    this.focusColor = null;
    this.reportFilter = 'all';
    this.showArrows = getSettings().showArrows !== false;
    this.currentAnalysis = null;
    this.engineFailed = false;
    this.analysisLoading = false;
    this.sceneSeq = 0;
    this.sceneTimer = null;
    this.playTimer = null;
    this.playing = false;
    this.preview = null;
    this.streamVariation = null;
    this.inlineEditor = null;
    this.demoTimer = null;
    this.autoAnalysisRunner = new GameAnalysisRunner(() => this.app.ensureGameAnalyst());
    this.autoAnalysisPhase = 'idle';
    this.autoAnalysisProgress = { done: 0, total: 0 };
    this.activeTab = 'report';
    this.animatedNext = false;
    this.animatedReverse = false;
    this.arrowPhase = 'both';
    this.arrowTimer = null;
    this.arrowSeq = 0;
    this.narrationMode = 'full';
    this.playbackToken = 0;
    this.prepareNarrationTimer = null;
    this.preparedNarrationKey = null;
    this.preparedNarrationPromise = null;
    this.moveExplanation = null;
    this.activeThreatSquares = [];
    this.reportThrottle = 0;
    const view = this;
    this.bookGameModel = {
      get fen() { return view.currentAnalysisFen(); },
      get chess960() { return false; },
      get moveLog() { return view.timeline?.moves ?? []; },
      get isHumanTurn() { return false; },
      get isOver() { return false; },
      get playerColor() { return view.focusColor; },
      get chess() {
        return { history: () => (view.timeline?.moves ?? []).slice(0, view.currentIndex).map((move) => move.san) };
      },
    };
    this.bookView = {
      app: this.app,
      board: this.board,
      arrows: [],
      get game() { return view.bookGameModel; },
      get activeTab() { return view.activeTab; },
      get gameConfig() { return view.timeline ? { startFen: view.timeline.startFen } : null; },
      handleBoardMove() {},
    };
    this.bookPanel = new GameBookPanel(this.bookView, {
      root: document.getElementById('analysis-book-panel'),
      prefix: 'analysis-book-',
      isActive: () => view.activeTab === 'book',
    });
    this.bind();
    this.resizeObserver = new ResizeObserver(() => this.drawGraph());
    this.resizeObserver.observe(this.graph.parentElement);
    this.setTab('report');
    this.updateLandingUi();
    this.drawGraph();
  }

  cacheElements() {
    this.emptyState = document.getElementById('analysis-empty');
    this.content = document.getElementById('analysis-content');
    this.titleEl = document.getElementById('analysis-title');
    this.subtitleEl = document.getElementById('analysis-subtitle');
    this.resultPill = document.getElementById('analysis-result-pill');
    this.engineStatus = document.getElementById('analysis-engine-status');
    this.playerTop = document.getElementById('analysis-player-top');
    this.playerBottom = document.getElementById('analysis-player-bottom');
    this.boardColumn = this.root.querySelector('.board-column');
    this.boardToolbar = this.root.querySelector('.board-toolbar');
    this.openingName = document.getElementById('analysis-opening-name');
    this.evalText = document.getElementById('analysis-eval-text');
    this.evalDepth = document.getElementById('analysis-eval-depth');
    this.moveCounter = document.getElementById('analysis-move-counter');
    this.graph = document.getElementById('eval-graph');
    this.graphEmpty = document.getElementById('eval-graph-empty');
    this.moveList = document.getElementById('analysis-move-list');
    this.engineLines = document.getElementById('engine-lines');
    this.engineDepthMeta = document.getElementById('engine-depth-meta');
    this.coachContainer = document.getElementById('analysis-coach');
    this.tutorSelect = document.getElementById('analysis-tutor-select');
    this.reportContent = document.getElementById('report-content');
    this.depthSelect = document.getElementById('analysis-depth');
    this.narrationSelect = document.getElementById('analysis-narration-mode');
    this.tutorProfile = getSettings().preferredTutor ?? 'balanced';
    this.progress = document.getElementById('analysis-progress');
    this.progressText = document.getElementById('analysis-progress-text');
    this.progressBar = this.progress.querySelector('.progress-track span');
    this.runButton = document.getElementById('btn-analysis-run');
    this.runLabel = document.getElementById('analysis-run-label');
    this.saveStatus = document.getElementById('analysis-save-status');
    this.changeGameButton = document.getElementById('analysis-change-game');
    this.reportFilters = document.getElementById('analysis-filters');
    this.playPositionButton = document.getElementById('btn-analysis-play-position');
    this.saveLineButton = document.getElementById('btn-analysis-save-line');
    this.playButton = document.getElementById('btn-nav-play');
    this.arrowsButton = document.getElementById('btn-analysis-arrows');
    this.explainMoveButton = document.getElementById('btn-analysis-explain-move');
    this.recent = document.getElementById('analysis-recent');
    this.tabButtons = [...this.root.querySelectorAll('[data-analysis-tab]')];
    this.tabPanels = [...this.root.querySelectorAll('[data-analysis-panel]')];
  }

  bind() {
    document.getElementById('analysis-back').addEventListener('click', () => this.app.navigateBack());
    document.getElementById('analysis-import').addEventListener('click', () => this.openImport());
    document.getElementById('analysis-empty-import').addEventListener('click', () => this.openImport());
    document.getElementById('analysis-empty-library').addEventListener('click', () => this.app.navigate('library'));
    document.getElementById('analysis-empty-editor').addEventListener('click', () => this.openBoardEditor());
    document.getElementById('analysis-empty-history').addEventListener('click', () => this.app.navigate('catalog', { category: 'historicas' }));
    this.editorButton = document.getElementById('btn-analysis-editor');
    this.streamButton = document.getElementById('btn-analysis-stream');
    this.inlineTools = document.getElementById('analysis-inline-tools');
    this.inlineStreamHost = document.getElementById('analysis-inline-stream');
    this.inlineEditorHost = document.getElementById('analysis-inline-editor');
    this.editorButton?.addEventListener('click', () => this.handleEditorButton());
    this.streamButton?.addEventListener('click', () => this.handleStreamButton());
    document.getElementById('analysis-empty-current').addEventListener('click', () => {
      const game = this.app.activeGame;
      if (game) this.app.openAnalysisGame(game, game.title);
    });
    this.changeGameButton?.addEventListener('click', () => this.showLanding());
    document.getElementById('analysis-menu').addEventListener('click', () => this.showMenu());
    document.getElementById('btn-nav-first').addEventListener('click', () => this.navigateStep('first'));
    document.getElementById('btn-nav-prev').addEventListener('click', () => this.navigateStep('prev'));
    document.getElementById('btn-nav-play').addEventListener('click', () => this.togglePlay());
    document.getElementById('btn-nav-next').addEventListener('click', () => this.navigateStep('next'));
    document.getElementById('btn-nav-last').addEventListener('click', () => this.navigateStep('last'));
    document.getElementById('btn-analysis-flip').addEventListener('click', () => this.flip());
    document.getElementById('btn-analysis-arrows').addEventListener('click', () => this.toggleArrows());
    this.explainMoveButton?.addEventListener('click', () => this.explainMove());
    document.getElementById('btn-reanalyze').addEventListener('click', () => this.reanalyze());
    this.playPositionButton?.addEventListener('click', () => this.playFromCurrentPosition());
    this.saveLineButton?.addEventListener('click', () => this.saveCurrentLineToRepertoire());
    this.runButton?.addEventListener('click', () => {
      if (this.isAnalysisRunning()) this.stopAnalysisRun();
      else this.startAnalysisRun();
    });
    this.tutorSelect.addEventListener('change', () => {
      this.tutorProfile = getTutor(this.tutorSelect.value).id;
      this.renderCoach();
    });
    this.depthSelect.addEventListener('change', () => {
      this.depthKey = this.depthSelect.value;
      this.updateAnalysisRunControls();
    });
    this.narrationSelect?.addEventListener('change', () => {
      this.setNarrationMode(this.narrationSelect.value);
    });
    this.tabButtons.forEach((button) => {
      button.addEventListener('click', () => this.setTab(button.dataset.analysisTab));
    });
    this.reportFilters?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-report-filter]');
      if (!button || button.disabled) return;
      this.reportFilter = button.dataset.reportFilter;
      this.updateReportFilters();
      this.renderReport();
    });
    this.graph.addEventListener('click', (event) => this.handleGraphClick(event));
    this.recent.addEventListener('click', (event) => {
      const button = event.target.closest('[data-game-id]');
      if (!button) return;
      const record = listGames().find((game) => game.id === button.dataset.gameId);
      if (record) this.app.openAnalysisRecord(record);
    });
  }

  activate() {
    this.updateLandingUi();
    if (this.showingLanding || !this.timeline) {
      this.showEmpty(true);
      return;
    }
    this.showEmpty(false);
    if (!this.isAnalysisRunning() && !this.analysisComplete && !this.analysisStopped) {
      this.startAnalysisRun(this.timeline);
    }
    this.updateDepthLabels();
    this.renderAll();
    this.drawGraph();
    this.requestScene({ immediate: true });
    this.schedulePrepareFirstNarration();
  }

  deactivate() {
    this.moveExplanation?.close({ restore: false });
    this.moveExplanation = null;
    window.clearTimeout(this.prepareNarrationTimer);
    this.prepareNarrationTimer = null;
    this.closeInlineEditor({ restore: false });
    this.stopPlayback({ request: false });
    this.stopDemoPlayback();
    this.bookPanel?.cancel?.();
    this.streamVariation = null;
    this.sceneSeq += 1;
    if (this.analysisDirty) this.persistAnalysisSnapshot({ partial: !this.analysisComplete, silent: true });
    if (this.isAnalysisRunning()) {
      this.autoAnalysisRunner.stop();
      this.autoAnalysisPhase = 'idle';
      this.autoAnalysisProgress = { done: 0, total: 0 };
      this.updateAnalysisRunControls();
    }
  }

  showEmpty(show) {
    this.emptyState.hidden = !show;
    this.content.hidden = show;
    if (this.changeGameButton) this.changeGameButton.hidden = show || !this.timeline;
    if (show) {
      this.titleEl.textContent = t('analysis.title');
      this.subtitleEl.textContent = t('analysis.subtitle');
      this.resultPill.hidden = true;
      this.updateLandingButtons();
    }
  }

  showLanding() {
    this.stopPlayback({ request: false });
    this.exitDemo({ silent: true });
    this.closeInlineEditor({ restore: false });
    this.bookPanel?.cancel?.();
    if (this.analysisDirty) this.persistAnalysisSnapshot({ partial: !this.analysisComplete, silent: true });
    if (this.isAnalysisRunning()) {
      this.autoAnalysisRunner.stop();
      this.autoAnalysisPhase = 'idle';
      this.autoAnalysisProgress = { done: 0, total: 0 };
      this.analysisStopped = true;
    }
    this.showingLanding = true;
    this.showEmpty(true);
    this.updateLandingUi();
    this.updateAnalysisRunControls();
  }

  updateLandingUi() {
    this.renderEmptyRecent();
    this.updateLandingButtons();
    if (this.changeGameButton) this.changeGameButton.hidden = this.showingLanding || !this.timeline;
  }

  updateLandingButtons() {
    const currentButton = document.getElementById('analysis-empty-current');
    if (currentButton) {
      const hasGame = Boolean(this.app.activeGame);
      currentButton.disabled = !hasGame;
      currentButton.title = hasGame ? '' : t('analysis.noCurrent');
    }
    if (this.changeGameButton) this.changeGameButton.hidden = this.showingLanding || !this.timeline;
  }

  openImport() {
    this.app.showImportPgnDialog({
      onLoaded: ({ pgn, record }) => {
        if (record) this.loadRecord(record);
        else this.loadPgn(pgn);
        this.app.navigate('analysis', { keepLoaded: true });
      },
    });
  }

  currentAnalysisFen() {
    if (this.preview?.states?.length) {
      const state = this.preview.states[Math.min(this.preview.step ?? 0, this.preview.states.length - 1)];
      if (state?.fen) return state.fen;
    }
    if (this.streamVariation?.fen) return this.streamVariation.fen;
    return this.timeline?.positions?.[this.currentIndex]?.fen ?? STANDARD_START_FEN;
  }

  isAnalysisRunning() {
    return this.autoAnalysisPhase === 'quick' || this.autoAnalysisPhase === 'refine';
  }

  loadPgn(pgn, options = {}) {
    try {
      this.app.views.stream?.clearGhostForNavigation?.();
      const timeline = buildTimeline(pgn);
      this.autoAnalysisRunner.stop();
      this.autoAnalysisPhase = 'idle';
      this.autoAnalysisProgress = { done: 0, total: 0 };
      this.sceneSeq += 1;
      window.clearTimeout(this.sceneTimer);
      this.bookPanel?.clear?.();
      this.timeline = timeline;
      this.pgn = pgn;
      this.record = options.record ?? null;
      this.tutorProfile = getTutor(options.tutorProfile ?? options.record?.tutorProfile ?? getSettings().preferredTutor).id;
      this.title = options.title ?? timeline.title;
      this.analyses = new Array(timeline.positions.length).fill(null);
      this.qualities = new Array(timeline.moves.length).fill(null);
      const saved = options.record?.analysis
        ? restoreAnalysisSnapshot(options.record.analysis, timeline.positions.length, timeline.moves.length)
        : null;
      if (saved) {
        this.analyses = saved.analyses;
        this.qualities = saved.qualities;
      }
      this.currentIndex = 0;
      this.previousIndex = 0;
      this.selectedMoveIndex = null;
      this.currentAnalysis = null;
      this.preview = null;
      this.streamVariation = null;
      this.engineFailed = false;
      this.analysisLoading = false;
      this.progressBar.style.width = '0%';
      this.stopPlayback({ request: false });
      this.stopDemoPlayback();
      this.removeDemoBanner();
      this.clearArrowSequence();
      this.arrowPhase = 'both';
      this.animatedReverse = false;
      if (this.narrationSelect) this.narrationSelect.value = this.narrationMode;
      const savedDepth = saved && DEPTH_PROFILES[saved.depthKey] ? saved.depthKey : null;
      if (savedDepth) this.depthKey = savedDepth;
      else if (!DEPTH_PROFILES[this.depthKey]) this.depthKey = 'balanced';
      this.analyzedDepthKey = savedDepth;
      this.runDepthKey = this.depthKey;
      this.analysisComplete = false;
      this.analysisStopped = false;
      this.analysisDirty = false;
      this.analysisStored = Boolean(options.record?.analysis);
      this.analysisPartial = false;
      this.analysisSaveFailed = false;
      this.focusColor = ['w', 'b'].includes(options.playerColor)
        ? options.playerColor
        : (['w', 'b'].includes(options.record?.playerColor) ? options.record.playerColor : null);
      this.reportFilter = 'all';
      this.showingLanding = false;
      this.currentAnalysis = this.analyses[0] ?? null;
      this.depthSelect.value = this.depthKey;
      this.showEmpty(false);
      this.setTab('report');
      this.updateReportFilters();
      this.updateAnalysisRunControls();
      this.renderAll();
      this.updateDepthLabels();
      this.drawGraph();
      if (timeline.moves.length > 0) this.startAnalysisRun(timeline);
      this.updateAnalysisRunControls();
      this.schedulePrepareFirstNarration();
    } catch (error) {
      console.error(error);
      showToast(t('analysis.invalidPgn'), 'error');
    }
  }

  loadRecord(record) {
    this.loadPgn(record.pgn, {
      title: hasCustomGameTitle(record) ? record.title : '',
      record,
      playerColor: record.playerColor,
    });
  }

  get viewActive() {
    return this.app.currentScreen === 'analysis';
  }

  isExpandedTools() {
    return Boolean(getSettings().expandedGameTools);
  }

  updateInlineToolsVisibility() {
    if (!this.inlineTools) return;
    const streamVisible = Boolean(this.inlineStreamHost && !this.inlineStreamHost.hidden && this.inlineStreamHost.childElementCount > 0);
    const editorVisible = Boolean(this.inlineEditorHost && !this.inlineEditorHost.hidden && this.inlineEditorHost.childElementCount > 0);
    this.inlineTools.hidden = !(streamVisible || editorVisible);
  }

  /** Botón «Emitir o grabar» del análisis: barra compacta o paleta ampliada. */
  handleStreamButton() {
    const stream = this.app.views.stream;
    if (stream?.isOpen()) {
      stream.closePalette();
      this.updateInlineToolsVisibility();
      return;
    }
    this.closeInlineEditor({ restore: true });
    if (this.isExpandedTools()) {
      stream?.openPalette();
      return;
    }
    this.inlineTools.hidden = false;
    this.inlineEditorHost.hidden = true;
    this.inlineEditorHost.replaceChildren();
    this.inlineStreamHost.hidden = false;
    stream?.openCompact(this.inlineStreamHost);
    this.updateInlineToolsVisibility();
  }

  /** Botón «Configurar posición» del análisis: editor inline o ventana ampliada. */
  handleEditorButton() {
    if (this.inlineEditor) {
      this.closeInlineEditor();
      return;
    }
    const stream = this.app.views.stream;
    if (stream?.isOpen()) {
      stream.closePalette();
      this.updateInlineToolsVisibility();
    }
    if (this.isExpandedTools()) {
      this.openBoardEditor();
      return;
    }
    this.openInlineEditor();
  }

  openInlineEditor() {
    if (!this.timeline || this.inlineEditor) return;
    const position = this.timeline.positions[this.currentIndex];
    if (!position) return;
    if (this.preview) this.exitDemo({ silent: true });
    this.inlineTools.hidden = false;
    this.inlineStreamHost.hidden = true;
    this.inlineStreamHost.replaceChildren();
    this.inlineEditorHost.hidden = false;
    this.inlineEditor = new InlineBoardEditor({
      container: this.inlineEditorHost,
      board: this.board,
      initialFen: position.fen,
      pieceSet: getSettings().pieceSet,
      applyLabel: t('boardEditor.analyze'),
      onApply: (fen) => this.applyInlineEditor(fen),
      onCancel: () => this.closeInlineEditor(),
    });
    this.editorButton?.classList.add('is-active');
    this.editorButton?.setAttribute('aria-pressed', 'true');
    this.updateInlineToolsVisibility();
  }

  applyInlineEditor(fen) {
    let chess;
    try {
      chess = new Chess();
      chess.load(fen);
    } catch {
      showToast(t('boardEditor.errorInvalid'), 'error', 4200);
      return false;
    }
    const issue = enginePositionIssue(fen);
    if (issue) {
      showToast(t(enginePositionErrorMessageKey(issue)), 'error', 6000);
      return false;
    }
    this.closeInlineEditor({ restore: true });
    const pgn = chess.pgn();
    this.app.openAnalysisPgn(pgn, t('boardEditor.title'));
    return true;
  }

  closeInlineEditor({ restore = true } = {}) {
    if (!this.inlineEditor) return;
    this.inlineEditor.destroy();
    this.inlineEditor = null;
    this.editorButton?.classList.remove('is-active');
    this.editorButton?.setAttribute('aria-pressed', 'false');
    this.updateInlineToolsVisibility();
    if (restore && this.timeline) this.renderBoard();
  }

  /** Muestra una posición de variación emitida desde el estudio sin alterar la partida analizada. */
  setStreamVariation(preview) {
    const next = preview?.fen ? preview : null;
    const previous = this.streamVariation;
    const sameFen = (previous?.fen ?? null) === (next?.fen ?? null);
    const sameAnalysis = (previous?.analysis ?? null) === (next?.analysis ?? null);
    const sameLabel = (previous?.label ?? '') === (next?.label ?? '');
    if (sameFen && sameAnalysis && sameLabel) return;
    this.streamVariation = next;
    if (!this.timeline || !this.viewActive) return;
    this.renderBoard();
    this.renderEval();
    this.renderEnginePanel();
    this.renderNavigation();
    this.updatePositionActions();
  }

  renderAll() {
    if (!this.timeline) return;
    const streamLabel = t(getSettings().expandedGameTools ? 'stream.openButton' : 'stream.compactTitle');
    this.streamButton?.setAttribute('title', streamLabel);
    this.streamButton?.setAttribute('aria-label', streamLabel);
    this.applyAppearance();
    this.renderHeader();
    this.renderPlayers();
    this.renderBoard();
    this.renderEval();
    this.renderOpening();
    this.renderTutorSelect();
    this.renderMoveList();
    this.renderEnginePanel();
    this.renderCoach();
    this.renderReport();
    this.renderNavigation();
    this.updateDepthLabels();
    this.updatePositionActions();
    this.updateAnalysisRunControls();
    this.updatePlayButton();
    this.updateArrowsButton();
  }

  applyAppearance() {
    const settings = getSettings();
    applyBoardAppearance(this.board.root, settings, this.board);
    this.showArrows = settings.showArrows !== false;
  }

  refresh() {
    this.updateLandingUi();
    if (this.showingLanding || !this.timeline) return;
    this.renderAll();
    this.drawGraph();
  }

  refreshAppearance() {
    if (this.showingLanding || !this.timeline) return;
    this.renderAll();
    this.drawGraph();
  }

  refreshLanguage() {
    this.updateLandingUi();
    if (this.showingLanding || !this.timeline) return;
    this.renderAll();
    this.drawGraph();
  }

  renderHeader() {
    const timeline = this.timeline;
    const headers = timeline.headers;
    this.titleEl.textContent = this.title || timeline.title;
    const colon = headers.Date ? ` · ${headers.Date.replace(/\./g, '-')}` : '';
    this.subtitleEl.textContent = `${moveCountLabel(timeline.moves.length)}${colon} · ${t('analysis.reportSubtitle')}`;
    if (timeline.result && timeline.result !== '*') {
      this.resultPill.hidden = false;
      const parts = resultLabelParts(timeline.result);
      this.resultPill.textContent = parts.text;
    } else {
      this.resultPill.hidden = true;
    }
  }

  renderPlayers() {
    const timeline = this.timeline;
    const headers = timeline.headers;
    const position = timeline.positions[this.currentIndex];
    const turn = new Chess(position.fen).turn();
    const captured = { w: [], b: [] };
    for (let i = 0; i < this.currentIndex; i += 1) {
      const move = timeline.moves[i];
      if (move.captured) captured[move.color].push(move.captured);
    }
    const material = materialFromFen(position.fen);
    const diff = material.w - material.b;
    const settings = getSettings();
    const fill = (container, color) => {
      const name = color === 'w' ? headers.White || t('common.white') : headers.Black || t('common.black');
      renderPlayerBar(container, {
        name,
        subtitle: color === 'w' ? t('common.white') : t('common.black'),
        color,
        active: turn === color,
        captured: captured[color].sort((a, b) => PIECE_ORDER[a] - PIECE_ORDER[b]),
        material: Math.max(0, diff * (color === 'w' ? 1 : -1)),
        showClock: false,
        pieceSet: settings.pieceSet,
      });
    };
    fill(this.playerTop, this.orientation === 'w' ? 'b' : 'w');
    fill(this.playerBottom, this.orientation);
  }

  renderBoard() {
    if (this.inlineEditor) {
      this.board.setInteractive(false);
      return;
    }
    if (this.preview) {
      this.renderPreview();
      return;
    }
    const variation = this.streamVariation?.fen ? this.streamVariation : null;
    const position = this.timeline.positions[this.currentIndex];
    const fen = variation ? variation.fen : position.fen;
    const analysis = variation ? variation.analysis : this.currentAnalysis;
    const lastMove = variation ? null : position.lastMove;
    const arrows = [];
    if (this.showArrows && lastMove?.from && lastMove?.to) {
      arrows.push({
        from: lastMove.from,
        to: lastMove.to,
        color: 'rgba(93, 169, 255, .95)',
        width: 0.15,
      });
    }
    if (this.showArrows && this.arrowPhase !== 'played' && analysis?.bestMove) {
      arrows.push({
        from: analysis.bestMove.from,
        to: analysis.bestMove.to,
        color: 'rgba(227, 197, 107, .92)',
        width: 0.18,
      });
    }
    const checkSquare = new Chess(fen).inCheck() ? kingSquareFromFen(fen) : null;
    const highlightLast = getSettings().highlightLastMove;
    const reverse = !variation && this.animatedReverse;
    const forward = !variation && this.animatedNext;
    this.board.setOrientation(this.orientation, { animate: false });
    this.board.setPosition(fen, {
      reverse,
      move: forward ? lastMove : null,
      lastMove: lastMove && highlightLast ? { from: lastMove.from, to: lastMove.to } : null,
      check: checkSquare,
      animate: !variation && (forward || reverse),
    });
    this.animatedNext = false;
    this.animatedReverse = false;
    this.board.setArrows(arrows);
    if (this.activeThreatSquares.length && !variation) {
      this.board.setThreatSquares(this.activeThreatSquares);
    }
    this.board.setInteractive(false);
  }

  renderEval() {
    if (this.preview) {
      this.evalBar.setAnalysis(null);
      this.evalText.textContent = '—';
      this.evalDepth.textContent = t('analysis.demoTitle');
      return;
    }
    if (this.streamVariation) {
      const variationAnalysis = this.streamVariation.analysis ?? null;
      this.evalBar.setAnalysis(variationAnalysis);
      this.evalText.textContent = variationAnalysis ? evalTextFromAnalysis(variationAnalysis) : '—';
      this.evalDepth.textContent = variationAnalysis
        ? (variationAnalysis.terminal ? '' : t('game.depthBadge', { depth: variationAnalysis.depth }))
        : t('game.analyzing');
      return;
    }
    const analysis = this.currentAnalysis;
    this.evalBar.setAnalysis(analysis);
    this.evalText.textContent = evalTextFromAnalysis(analysis);
    this.evalDepth.textContent = analysis && !analysis.terminal ? t('game.depthBadge', { depth: analysis.depth }) : '';
  }

  renderOpening() {
    if (!this.timeline) return;
    const opening = detectOpening(this.timeline.moves.slice(0, this.currentIndex).map((move) => move.san));
    this.openingName.textContent = opening
      ? openingDisplayName(opening, document.documentElement.lang)
      : (this.currentIndex === 0 ? t('analysis.positionInitial') : t('game.openingUnknown'));
    this.openingName.title = opening ? openingIdea(opening, document.documentElement.lang) : '';
  }

  renderNavigation() {
    if (this.preview) {
      this.moveCounter.textContent = t('analysis.demoStep', {
        step: this.preview.step,
        total: this.preview.moves.length,
      });
      return;
    }
    if (this.streamVariation) {
      this.moveCounter.textContent = this.streamVariation.label || t('stream.variationStep', {
        current: 1,
        total: 1,
      });
      return;
    }
    this.moveCounter.textContent = `${this.currentIndex} / ${this.timeline.moves.length}`;
  }

  renderMoveList() {
    if (!this.timeline) return;
    renderMoveList(this.moveList, {
      moves: this.timeline.moves,
      qualities: this.qualities,
      activeMoveIndex: this.selectedMoveIndex ?? -1,
      clickable: true,
      onSelectMove: (moveIndex) => this.goTo(moveIndex + 1),
    });
  }

  renderTutorSelect() {
    if (!this.tutorSelect) return;
    const tutor = getTutor(this.tutorProfile);
    this.tutorSelect.innerHTML = TUTORS.map((item) => `<option value="${item.id}">${t(`tutors.${item.id}.name`)}</option>`).join('');
    this.tutorSelect.value = tutor.id;
    const label = this.tutorSelect.closest('.coach-type-field') ?? this.tutorSelect.closest('.tutor-select');
    if (label) label.title = `${t('game.coachTypeLabel')}: ${t(`tutors.${tutor.id}.description`)}`;
  }

  renderEnginePanel() {
    if (!this.timeline) return;
    if (this.preview) {
      this.engineLines.innerHTML = `<div class="engine-placeholder">${icon('target')}<p>${t('analysis.demoHint')}</p></div>`;
      this.engineDepthMeta.textContent = '';
      return;
    }
    const variation = this.streamVariation?.fen ? this.streamVariation : null;
    if (variation && !variation.analysis) {
      this.engineLines.innerHTML = `<div class="engine-placeholder"><span class="spinner"></span><p>${t('analysis.engineSearching')}</p></div>`;
      this.engineDepthMeta.textContent = '';
      return;
    }
    if (!variation && this.analysisLoading && !this.currentAnalysis) {
      this.engineLines.innerHTML = `<div class="engine-placeholder"><span class="spinner"></span><p>${t('analysis.engineSearching')}</p></div>`;
      this.engineDepthMeta.textContent = '';
      return;
    }
    if (!variation && this.engineFailed) {
      this.engineLines.innerHTML = `<div class="engine-placeholder">${icon('alert')}<p>${t('game.engineErrorText')}</p></div>`;
      this.engineDepthMeta.textContent = '';
      return;
    }
    const analysis = variation ? variation.analysis : (this.currentAnalysis ?? this.analyses[this.currentIndex]);
    if (!analysis) {
      this.engineLines.innerHTML = `<div class="engine-placeholder">${icon('cpu')}<p>${t('analysis.engineIdle')}</p></div>`;
      this.engineDepthMeta.textContent = '';
      return;
    }
    if (analysis.terminal) {
      this.engineLines.innerHTML = `<div class="engine-placeholder">${icon('flag-check')}<p>${t('analysis.terminalPosition')}</p></div>`;
      this.engineDepthMeta.textContent = '';
      return;
    }
    this.engineLines.innerHTML = '';
    analysis.lines.slice(0, 3).forEach((line, index) => {
      const row = document.createElement('div');
      row.className = `engine-line${index === 0 ? ' is-best' : ''}`;
      const score = document.createElement('span');
      score.className = 'engine-line-score';
      score.textContent = evalTextFromAnalysis({
        scoreWhiteCp: line.scoreWhiteCp,
        mateForWhite: line.mateForWhite,
      });
      const pv = document.createElement('div');
      pv.className = 'engine-line-pv';
      const pvText = document.createElement('span');
      pvText.textContent = (line.pvSan ?? []).slice(0, 10).join(' ') || '—';
      const depth = document.createElement('span');
      depth.className = 'engine-line-depth';
      depth.textContent = line.depth ? t('analysis.engineDepth', { depth: line.depth }) : '';
      pv.append(pvText, depth);
      row.append(score, pv);
      this.engineLines.append(row);
    });
    this.engineDepthMeta.textContent = analysis.depth
      ? t('analysis.productionDepth', { depth: analysis.depth })
      : '';
  }

  renderCoach() {
    if (!this.timeline) return;
    this.coachContainer.innerHTML = '';
    const tutor = getTutor(this.tutorProfile);
    const intro = document.createElement('div');
    intro.className = 'analysis-coach-card coach-tutor-intro';
    intro.innerHTML = `<div class="coach-entry-head"><span class="coach-move"><svg class="ic"><use href="#i-${tutor.icon}"></use></svg>${t(`tutors.${tutor.id}.name`)}</span></div><p class="analysis-coach-text">${t(`tutors.${tutor.id}.description`)}</p>`;
    this.coachContainer.append(intro);
    const currentPosition = this.preview ? null : this.timeline.positions[this.currentIndex];
    const selected = this.selectedMoveIndex;
    const move = selected != null ? this.timeline.moves[selected] : null;
    if (move) {
      const card = document.createElement('div');
      card.className = 'analysis-coach-card';
      const header = document.createElement('div');
      header.className = 'coach-entry-head';
      const title = document.createElement('span');
      title.className = 'coach-move';
      title.textContent = `${Math.floor(selected / 2) + 1}${move.color === 'w' ? '.' : '…'} ${figurineSan(move.san, move.color)}`;
      const side = document.createElement('span');
      side.className = 'coach-side';
      side.textContent = move.color === 'w'
        ? (this.timeline.headers.White || t('common.white'))
        : (this.timeline.headers.Black || t('common.black'));
      header.append(title, side);
      const quality = this.qualities[selected];
      if (quality) {
        const badge = document.createElement('span');
        badge.className = `quality quality-${quality.key}`;
        badge.textContent = quality.symbol;
        badge.title = t(`quality.${quality.key}`);
        header.append(badge);
      }
      card.append(header);

      const before = this.analyses[selected];
      const after = this.analyses[selected + 1];
      const historySans = this.timeline.moves.slice(0, selected + 1).map((item) => item.san);
      const opening = detectOpening(historySans);
      const previousOpening = selected > 0 ? detectOpening(historySans.slice(0, -1)) : null;
      const transposition = findOpeningTransposition(historySans, move.after, { previousOpening });
      let coachText = '';
      let coachSpoken = '';
      if (before) {
        const text = describeMove({
          move,
          fenBefore: move.before,
          fenAfter: move.after,
          ply: selected,
          quality,
          beforeAnalysis: before,
          opening,
          previousOpening,
          transposition,
          playerColor: this.record?.playerColor ?? null,
          tutorId: this.tutorProfile,
        });
        coachText = text;
        coachSpoken = buildStudyMoveSpeech({ san: move.san, color: move.color ?? null, coachText: text });
        const paragraph = document.createElement('p');
        paragraph.className = 'analysis-coach-text';
        paragraph.textContent = figurineNotation(text, move.color, before?.bestSan ? [before.bestSan] : []);
        card.append(paragraph);
      } else {
        const pending = document.createElement('p');
        pending.className = 'analysis-coach-text';
        pending.textContent = this.analysisLoading ? t('analysis.engineSearching') : t('analysis.noAnalysisYet');
        card.append(pending);
      }

      if (coachText) {
        const listen = document.createElement('button');
        listen.type = 'button';
        listen.className = 'btn btn-ghost btn-xs coach-listen';
        listen.innerHTML = `<svg class="ic"><use href="#i-volume"></use></svg><span>${t('game.speakComment')}</span>`;
        listen.addEventListener('click', () => {
          const boardMatches = this.timeline.positions[this.currentIndex]?.fen === move.after;
          if (boardMatches) {
            showBoardNarrationCues(this.board, {
              text: coachText,
              move,
              fenAfter: move.after,
              alternatives: [],
            });
          }
          const speaking = this.app.speak(coachSpoken, { force: true });
          if (boardMatches) Promise.resolve(speaking).finally(() => clearBoardNarrationCues(this.board));
        });
        card.append(listen);
        const explain = document.createElement('button');
        explain.type = 'button';
        explain.className = 'btn btn-secondary btn-xs coach-explain-move';
        explain.innerHTML = `<svg class="ic"><use href="#i-bulb"></use></svg><span>${t('game.moveExplain')}</span>`;
        explain.addEventListener('click', () => this.explainMove(selected));
        card.append(explain);
      }
      if (before?.bestSan && quality && ['inaccuracy', 'mistake', 'blunder'].includes(quality.key)) {
        const box = document.createElement('div');
        box.className = 'alternative-box';
        const label = document.createElement('strong');
        label.textContent = t('analysis.coachAlternative');
        const line = document.createElement('div');
        line.className = 'alternative-line';
        const moves = before.lines?.[0]?.pvSan?.slice(0, 6) ?? [before.bestSan];
        moves.forEach((san, index) => {
          const chip = document.createElement('span');
          chip.className = 'alt-move';
          const moveColor = index % 2 === 0 ? move.color : oppositeColor(move.color);
          chip.textContent = `${index === 0 ? '→ ' : ''}${figurineSan(san, moveColor)}`;
          line.append(chip);
        });
        const demoButton = document.createElement('button');
        demoButton.type = 'button';
        demoButton.className = 'btn btn-secondary btn-sm';
        demoButton.innerHTML = `${icon('play')}<span>${t('analysis.coachDemo')}</span>`;
        demoButton.addEventListener('click', () => this.startDemo(selected));
        box.append(label, line, demoButton);
        card.append(box);
      }
      this.coachContainer.append(card);
    } else {
      const info = document.createElement('div');
      info.className = 'analysis-coach-card';
      const heading = document.createElement('h3');
      heading.textContent = t('analysis.positionInitial');
      info.append(heading);
      if (this.currentAnalysis) {
        const summary = document.createElement('p');
        summary.className = 'analysis-coach-text';
        summary.textContent = describePositionSummary(this.currentAnalysis, this.currentAnalysis.turn);
        info.append(summary);
      } else {
        const pending = document.createElement('p');
        pending.className = 'analysis-coach-text';
        pending.textContent = t('analysis.noAnalysisYet');
        info.append(pending);
      }
      this.coachContainer.append(info);
    }

    const opening = detectOpening(this.timeline.moves.slice(0, this.currentIndex).map((item) => item.san));
    if (opening) {
      const openingCard = document.createElement('div');
      openingCard.className = 'analysis-coach-card';
      const heading = document.createElement('h3');
      heading.textContent = `${t('analysis.coachOpening')} · ${openingDisplayName(opening, document.documentElement.lang)}`;
      const paragraph = document.createElement('p');
      paragraph.className = 'analysis-coach-text';
      paragraph.textContent = openingIdea(opening, document.documentElement.lang);
      openingCard.append(heading, paragraph);
      this.coachContainer.append(openingCard);
    }

    if (!this.preview && currentPosition) {
      const chess = new Chess(currentPosition.fen);
      const endgame = analyzeEndgame(chess);
      const card = endgameCard(endgame);
      if (card) this.coachContainer.append(card);
    }
  }

  renderReport() {
    if (!this.timeline) return;
    const report = buildReport(this.timeline, this.analyses, this.qualities);
    this.report = report;
    this.reportContent.innerHTML = '';
    const total = this.timeline.moves.length;
    const analyzed = report.analyzedMoves;
    if (!analyzed) {
      const empty = document.createElement('div');
      empty.className = 'report-empty';
      empty.textContent = t('analysis.reportEmpty');
      this.reportContent.append(empty);
      return;
    }
    const headline = document.createElement('div');
    headline.className = 'report-headline';
    headline.append(
      this.buildReportSide('w', report.stats.w),
      this.buildReportSide('b', report.stats.b),
    );
    this.reportContent.append(headline);
    const note = document.createElement('p');
    note.className = 'report-note';
    note.textContent = `${t('analysis.reportAccuracyNote')}${analyzed < total ? ` ${t('analysis.reportPartial', { done: analyzed, total })}` : ''}`;
    this.reportContent.append(note);

    const matches = (moment) => {
      if (this.reportFilter === 'errors') return ['inaccuracy', 'mistake', 'blunder'].includes(moment.quality?.key);
      if (this.reportFilter === 'mine') return Boolean(this.focusColor) && moment.move?.color === this.focusColor;
      return true;
    };
    const keyMoments = report.keyMoments.filter(matches).slice(0, 8);
    const bestMoments = this.reportFilter === 'errors'
      ? []
      : report.bestMoments.filter(matches).slice(0, 8);

    const sectionTitle = document.createElement('div');
    sectionTitle.className = 'report-section-title';
    sectionTitle.innerHTML = `<span>${t('analysis.keyMoments')}</span><span class="count-pill"><strong>${keyMoments.length}</strong></span>`;
    this.reportContent.append(sectionTitle);
    if (!keyMoments.length) {
      const empty = document.createElement('div');
      empty.className = 'report-empty';
      empty.textContent = report.keyMoments.length && (this.reportFilter === 'errors' || this.reportFilter === 'mine')
        ? t('analysis.reportFilterEmpty')
        : t('analysis.keyMomentsEmpty');
      this.reportContent.append(empty);
    } else {
      for (const moment of keyMoments) {
        this.reportContent.append(this.buildKeyMoment(moment));
      }
    }

    if (this.reportFilter === 'errors') return;
    const bestTitle = document.createElement('div');
    bestTitle.className = 'report-section-title';
    bestTitle.innerHTML = `<span>${t('analysis.bestMoments')}</span><span class="count-pill"><strong>${bestMoments.length}</strong></span>`;
    this.reportContent.append(bestTitle);
    if (!bestMoments.length) {
      const empty = document.createElement('div');
      empty.className = 'report-empty';
      empty.textContent = report.bestMoments.length && this.reportFilter === 'mine'
        ? t('analysis.reportFilterEmpty')
        : t('analysis.bestMomentsEmpty');
      this.reportContent.append(empty);
    } else {
      for (const moment of bestMoments) {
        this.reportContent.append(this.buildBestMoment(moment));
      }
    }
  }

  updateReportFilters() {
    if (!this.reportFilters) return;
    if (this.reportFilter === 'mine' && !this.focusColor) this.reportFilter = 'all';
    this.reportFilters.querySelectorAll('[data-report-filter]').forEach((button) => {
      const canMine = button.dataset.reportFilter !== 'mine' || Boolean(this.focusColor);
      button.disabled = !canMine;
      button.classList.toggle('is-active', button.dataset.reportFilter === this.reportFilter);
      button.setAttribute('aria-pressed', String(button.dataset.reportFilter === this.reportFilter));
      if (button.dataset.reportFilter === 'mine') {
        button.title = canMine ? '' : t('analysis.filterMineUnavailable');
      }
    });
  }

  buildBestMoment(moment) {
    const row = document.createElement('div');
    row.className = 'key-moment';
    const badge = document.createElement('span');
    badge.className = `quality quality-${moment.quality.key}`;
    badge.textContent = moment.quality.symbol;
    badge.title = t(`quality.${moment.quality.key}`);
    const main = document.createElement('div');
    main.className = 'key-moment-main';
    const strong = document.createElement('strong');
    strong.textContent = `${Math.floor(moment.index / 2) + 1}${moment.move.color === 'w' ? '.' : '…'} ${figurineSan(moment.move.san, moment.move.color)}`;
    const small = document.createElement('small');
    small.textContent = moment.move.color === 'w'
      ? (this.timeline.headers.White || t('common.white'))
      : (this.timeline.headers.Black || t('common.black'));
    main.append(strong, small);
    const evaluation = document.createElement('span');
    evaluation.className = 'key-moment-eval';
    evaluation.textContent = moment.after ? evalTextFromAnalysis(moment.after) : '';
    row.append(badge, main, evaluation);
    row.addEventListener('click', () => this.goTo(moment.index + 1, { tab: 'coach' }));
    return row;
  }

  buildReportSide(color, stats) {
    const side = document.createElement('div');
    side.className = 'report-side';
    const top = document.createElement('div');
    top.className = 'report-side-top';
    const name = document.createElement('span');
    name.className = 'report-side-name';
    name.innerHTML = `<span class="color-dot ${color === 'b' ? 'black' : ''}"></span>${color === 'w' ? t('analysis.whiteSide') : t('analysis.blackSide')}`;
    const accuracy = document.createElement('span');
    accuracy.className = 'report-accuracy';
    accuracy.textContent = formatAccuracy(stats.accuracy);
    top.append(name, accuracy);
    const counts = document.createElement('div');
    counts.className = 'report-counts';
    const entries = [
      ['best', '★'],
      ['good', '✓'],
      ['book', 'B'],
      ['inaccuracy', '?!'],
      ['mistake', '?'],
      ['blunder', '??'],
    ];
    for (const [key] of entries) {
      const value = stats.counts[key] ?? 0;
      if (!value) continue;
      const pill = document.createElement('span');
      pill.className = 'count-pill';
      pill.title = t(`quality.${key}`);
      pill.innerHTML = `<span class="quality quality-${key}">${this.qualitySymbol(key)}</span><strong>${value}</strong>`;
      counts.append(pill);
    }
    side.append(top, counts);
    return side;
  }

  qualitySymbol(key) {
    return { brilliant: '!!', best: '★', book: 'B', good: '✓', forced: '→', inaccuracy: '?!', mistake: '?', blunder: '??' }[key] ?? '';
  }

  buildKeyMoment(moment) {
    const row = document.createElement('div');
    row.className = 'key-moment';
    const badge = document.createElement('span');
    badge.className = `quality quality-${moment.quality.key}`;
    badge.textContent = moment.quality.symbol;
    badge.title = t(`quality.${moment.quality.key}`);
    const main = document.createElement('div');
    main.className = 'key-moment-main';
    const strong = document.createElement('strong');
    strong.textContent = `${Math.floor(moment.index / 2) + 1}${moment.move.color === 'w' ? '.' : '…'} ${figurineSan(moment.move.san, moment.move.color)}`;
    const small = document.createElement('small');
    const bestSan = moment.before?.bestSan ?? '—';
    const bestLabel = bestSan === '—' ? '—' : figurineSan(bestSan, moment.move.color);
    small.textContent = `${t('analysis.keyMomentBetter', { san: bestLabel })} · ${moment.cpLoss >= 5000 ? t('analysis.lossDecisive') : t('analysis.keyMomentLoss', { value: (moment.cpLoss / 100).toFixed(1) })}`;
    main.append(strong, small);
    const evaluation = document.createElement('span');
    evaluation.className = 'key-moment-eval';
    evaluation.textContent = evalTextFromAnalysis(moment.after);
    row.append(badge, main, evaluation);
    row.addEventListener('click', () => {
      this.goTo(moment.index, { moveIndex: moment.index, tab: 'coach' });
    });
    return row;
  }

  setTab(tab) {
    this.activeTab = tab;
    this.tabButtons.forEach((button) => {
      const active = button.dataset.analysisTab === tab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    this.tabPanels.forEach((panel) => {
      const active = panel.dataset.analysisPanel === tab;
      panel.hidden = !active;
      panel.classList.toggle('is-active', active);
    });
    if (tab === 'report') this.renderReport();
    if (tab === 'engine') this.renderEnginePanel();
    if (tab === 'book') this.bookPanel.load();
    else this.bookPanel.cancel();
    if (tab === 'coach') this.renderCoach();
    if (tab === 'moves') this.renderMoveList();
    this.updatePositionActions();
  }

  updateDepthLabels() {
    if (this.depthSelect) this.depthSelect.value = this.depthKey;
    this.updateArrowsButton();
    this.updateAnalysisRunControls();
  }

  async explainMove(index = null) {
    if (!this.timeline || this.moveExplanation) return;
    const selected = Number.isInteger(index)
      ? index
      : (this.selectedMoveIndex ?? (this.currentIndex > 0 ? this.currentIndex - 1 : null));
    if (selected == null || selected < 0 || selected >= this.timeline.moves.length) return;
    const move = this.timeline.moves[selected];
    if (!move) return;
    this.stopPlayback({ request: false });
    this.stopDemoPlayback();
    if (this.preview) this.exitDemo({ silent: true, animate: false });
    this.app.speech?.cancel?.();
    showToast(t('game.moveExplainPreparing'), 'info', 1600);
    try {
      const analyst = await this.ensureAnalyst();
      await analyst.init?.();
      const before = await analyst.analyze(move.before, { profile: 'quick', priority: 14 });
      const after = await analyst.analyze(move.after, {
        profile: 'game',
        priority: 13,
        depth: 12,
        movetime: 600,
        multipv: 1,
      });
      if (!this.timeline || this.timeline.moves[selected] !== move || !this.viewActive) return;
      const quality = this.qualities[selected] ?? classifyMove({
        before,
        after,
        move,
        fenBefore: move.before,
        fenAfter: move.after,
      });
      let ideaText = '';
      try {
        const historySans = this.timeline.moves.slice(0, selected + 1).map((item) => item.san);
        const opening = detectOpening(historySans);
        const previousOpening = selected > 0 ? detectOpening(historySans.slice(0, -1)) : null;
        const transposition = findOpeningTransposition(historySans, move.after, { previousOpening });
        ideaText = describeMove({
          move,
          fenBefore: move.before,
          fenAfter: move.after,
          ply: selected,
          quality,
          beforeAnalysis: before,
          opening,
          previousOpening,
          transposition,
          playerColor: this.record?.playerColor ?? null,
          tutorId: this.tutorProfile,
        });
      } catch {
        ideaText = '';
      }
      const walkthrough = buildMoveWalkthrough({
        fenBefore: move.before,
        move,
        beforeAnalysis: before,
        afterAnalysis: after,
        quality,
        ideaText,
        humanContext: true,
      });
      if (!walkthrough) {
        showToast(t('game.moveExplainUnavailable'), 'info');
        return;
      }
      this.moveExplanation = openMoveWalkthrough({
        app: this.app,
        board: this.board,
        walkthrough,
        titleSan: move.san,
        onClose: () => {
          this.moveExplanation = null;
          this.renderAll();
        },
      });
      this.updatePositionActions();
    } catch (error) {
      console.error(error);
      showToast(t('game.moveExplainUnavailable'), 'error');
    }
  }

  updatePositionActions() {
    if (this.playPositionButton) this.playPositionButton.disabled = !this.timeline;
    if (this.explainMoveButton) {
      const selected = this.selectedMoveIndex ?? (this.currentIndex > 0 ? this.currentIndex - 1 : null);
      this.explainMoveButton.disabled = !this.timeline || selected == null || Boolean(this.moveExplanation);
    }
    if (this.saveLineButton) {
      this.saveLineButton.disabled = !this.timeline || this.currentIndex <= 0 || Boolean(this.preview) || Boolean(this.streamVariation);
    }
  }

  async playFromCurrentPosition() {
    if (!this.timeline) return;
    const fen = this.currentAnalysisFen();
    let color = 'w';
    try { color = new Chess(fen).turn(); } catch {}
    const settings = getSettings();
    this.closeInlineEditor({ restore: false });
    await this.app.startGame({
      mode: 'engine',
      color,
      startFen: fen,
      levelId: settings.preferredLevel,
      tutorId: settings.preferredTutor,
      rivalId: settings.preferredRival,
    });
  }

  saveCurrentLineToRepertoire() {
    if (!this.timeline) return;
    if (this.currentIndex <= 0 || this.preview || this.streamVariation) {
      showToast(t('analysis.saveLineEmpty'), 'info', 2800);
      return;
    }
    const moves = this.timeline.moves.slice(0, this.currentIndex).map((move) => move.san);
    const opening = detectOpening(moves);
    const name = opening
      ? openingDisplayName(opening, document.documentElement.lang)
      : (this.title || t('repertoire.unnamed'));
    openSaveRepertoireDialog({
      name,
      startFen: this.timeline.startFen || STANDARD_START_FEN,
      moves,
    });
  }

  updateArrowsButton() {
    this.arrowsButton.classList.toggle('is-active', this.showArrows);
    this.arrowsButton.title = this.showArrows ? t('analysis.showArrows') : t('analysis.arrowsOff');
  }

  toggleArrows() {
    this.showArrows = !this.showArrows;
    updateSettings({ showArrows: this.showArrows }, { silent: true });
    this.updateArrowsButton();
    this.renderBoard();
    showToast(t(this.showArrows ? 'analysis.arrowsOn' : 'analysis.arrowsOff'), 'info', 1600);
  }

  flip() {
    this.orientation = this.orientation === 'w' ? 'b' : 'w';
    this.board.setOrientation(this.orientation);
    this.evalBar.setOrientation(this.orientation);
    this.renderPlayers();
    this.renderBoard();
  }

  setNarrationMode(mode) {
    this.narrationMode = normalizeAnalysisNarrationMode(mode);
    if (this.narrationSelect) this.narrationSelect.value = this.narrationMode;
    if (this.narrationMode === 'off') {
      this.app.speech?.cancel?.();
      this.clearAnalysisCues();
      if (this.preview?.auto) this.restoreAutomaticPreview();
    } else {
      this.schedulePrepareFirstNarration();
    }
  }

  clearArrowSequence() {
    if (this.arrowTimer) window.clearTimeout(this.arrowTimer);
    this.arrowTimer = null;
    this.arrowSeq += 1;
  }

  startArrowSequence({ autoReveal = true } = {}) {
    this.clearArrowSequence();
    this.arrowPhase = 'played';
    if (!autoReveal) return;
    const seq = this.arrowSeq;
    this.arrowTimer = window.setTimeout(() => {
      this.arrowTimer = null;
      if (seq !== this.arrowSeq || !this.timeline || this.preview) return;
      this.arrowPhase = 'best';
      this.renderBoard();
    }, ARROW_SEQUENCE_MS);
  }

  clearAnalysisCues() {
    this.activeThreatSquares = [];
    clearBoardNarrationCues(this.board);
  }

  showAnalysisCues(narration, move) {
    this.activeThreatSquares = [...(narration?.threatSquares ?? [])];
    if (!move) return;
    showBoardNarrationCues(this.board, {
      text: narration.coachText,
      move,
      fenAfter: move.after,
      alternatives: [],
      threatSquares: this.activeThreatSquares,
    });
  }

  isPlaybackTokenActive(token) {
    return Boolean(this.playing && token === this.playbackToken && this.timeline);
  }

  waitPlayback(ms, token) {
    if (!this.isPlaybackTokenActive(token)) return Promise.resolve(false);
    return new Promise((resolve) => {
      window.setTimeout(() => resolve(this.isPlaybackTokenActive(token)), ms);
    });
  }

  /** En modo clave espera a que la jugada tenga clasificación si el análisis sigue en curso. */
  async waitForMoveQuality(moveIndex, token) {
    if (this.narrationMode !== 'key') return this.qualities[moveIndex] ?? null;
    while (this.isPlaybackTokenActive(token)) {
      const quality = this.qualities[moveIndex] ?? null;
      if (quality) return quality;
      if (!this.isAnalysisRunning()) return null;
      if (!(await this.waitPlayback(80, token))) return null;
    }
    return null;
  }

  firstNarrationText() {
    if (!this.timeline || this.narrationMode === 'off') return null;
    const start = Math.min(this.currentIndex, this.timeline.moves.length);
    for (let index = start; index < this.timeline.moves.length; index += 1) {
      const narration = this.buildMoveNarration(index);
      if (narration?.speech) return narration.speech;
    }
    return null;
  }

  prepareFirstNarration() {
    if (!this.viewActive || !this.timeline || this.narrationMode === 'off') return null;
    const text = this.firstNarrationText();
    if (!text) {
      this.preparedNarrationKey = null;
      this.preparedNarrationPromise = null;
      return null;
    }
    const key = `${this.narrationMode}|${this.currentIndex}|${text}`;
    if (this.preparedNarrationKey === key && this.preparedNarrationPromise) {
      return this.preparedNarrationPromise;
    }
    this.preparedNarrationKey = key;
    this.preparedNarrationPromise = Promise.resolve(this.app.prepareSpeech?.(text)).catch(() => false);
    return this.preparedNarrationPromise;
  }

  schedulePrepareFirstNarration() {
    window.clearTimeout(this.prepareNarrationTimer);
    this.prepareNarrationTimer = null;
    if (!this.viewActive || !this.timeline || this.narrationMode === 'off') return;
    this.prepareNarrationTimer = window.setTimeout(() => {
      this.prepareNarrationTimer = null;
      this.prepareFirstNarration();
    }, 120);
  }

  nextNarrationTextAfter(moveIndex) {
    if (!this.timeline || this.narrationMode === 'off') return null;
    for (let index = moveIndex + 1; index < this.timeline.moves.length; index += 1) {
      if (this.narrationMode === 'key' && !this.qualities[index]) {
        if (this.isAnalysisRunning()) return null;
        continue;
      }
      const narration = this.buildMoveNarration(index);
      if (narration?.speech) return narration.speech;
    }
    return null;
  }

  buildMoveNarration(moveIndex) {
    if (!this.timeline) return null;
    const move = this.timeline.moves[moveIndex];
    if (!move) return null;
    const quality = this.qualities[moveIndex] ?? null;
    if (!shouldNarrateAnalysisMove(this.narrationMode, quality)) return null;
    const historySans = this.timeline.moves.slice(0, moveIndex + 1).map((item) => item.san);
    const opening = detectOpening(historySans);
    const previousOpening = moveIndex > 0 ? detectOpening(historySans.slice(0, -1)) : null;
    const transposition = moveIndex > 0
      ? findOpeningTransposition(historySans, move.after, { previousOpening })
      : null;
    return buildAnalysisNarration({
      move,
      ply: moveIndex,
      quality,
      beforeAnalysis: this.analyses[moveIndex] ?? null,
      opening,
      previousOpening,
      transposition,
      tutorId: this.tutorProfile,
      mode: this.narrationMode,
    });
  }

  buildVariationStates(startFen, moves) {
    const chess = new Chess(startFen);
    const states = [{ fen: chess.fen(), lastMove: null }];
    for (const san of moves) {
      const applied = chess.move(san);
      if (!applied) break;
      states.push({ fen: applied.after, lastMove: applied });
    }
    return states;
  }

  async playAlternativePreview(alternative, token) {
    if (!alternative?.startFen || !alternative.moves?.length) return;
    const states = this.buildVariationStates(alternative.startFen, alternative.moves);
    if (states.length < 2) return;
    this.preview = {
      moves: [...alternative.moves],
      states,
      step: 0,
      baseIndex: this.currentIndex,
      moveIndex: Math.max(0, this.currentIndex - 1),
      selectedMoveIndex: this.selectedMoveIndex,
      auto: true,
    };
    this.showDemoBanner();
    this.renderPreview({ reverse: true, animate: true });
    await this.waitPlayback(PREVIEW_ENTER_MS, token);
    if (!this.isPlaybackTokenActive(token) || !this.preview?.auto) return;
    for (let step = 1; step < states.length; step += 1) {
      this.preview.step = step;
      this.renderPreview();
      await this.waitPlayback(PREVIEW_FORWARD_MS, token);
      if (!this.isPlaybackTokenActive(token) || !this.preview?.auto) return;
    }
    await this.waitPlayback(180, token);
    if (!this.isPlaybackTokenActive(token) || !this.preview?.auto) return;
    for (let step = states.length - 1; step > 0; step -= 1) {
      this.preview.step = step - 1;
      this.renderPreview({ reverse: true, animate: true });
      await this.waitPlayback(PREVIEW_REVERSE_MS, token);
      if (!this.isPlaybackTokenActive(token) || !this.preview?.auto) return;
    }
    await this.waitPlayback(180, token);
    if (!this.isPlaybackTokenActive(token) || !this.preview?.auto) return;
    this.finishAutomaticPreview();
  }

  finishAutomaticPreview() {
    if (!this.preview) return;
    this.stopDemoPlayback();
    this.removeDemoBanner();
    this.preview = null;
    this.activeThreatSquares = [];
    this.arrowPhase = 'best';
    this.animatedReverse = false;
    this.animatedNext = true;
    this.renderAll();
  }

  restoreAutomaticPreview({ animate = true } = {}) {
    if (!this.preview?.auto) return;
    this.stopDemoPlayback();
    this.removeDemoBanner();
    this.preview = null;
    this.activeThreatSquares = [];
    this.arrowPhase = 'best';
    this.animatedNext = false;
    this.animatedReverse = Boolean(animate);
    if (this.viewActive) this.renderAll();
    else this.renderBoard();
  }

  async runPlayback(token) {
    if (!this.isPlaybackTokenActive(token)) return;
    const preparedNarration = new Set();
    if (this.narrationMode !== 'off') {
      const firstText = this.firstNarrationText();
      const preparing = this.prepareFirstNarration();
      if (preparing) {
        await preparing;
        if (!this.isPlaybackTokenActive(token)) return;
        if (firstText) preparedNarration.add(firstText);
      } else {
        await Promise.resolve(this.app.ensureNeuralVoiceReady?.()).catch(() => false);
        if (!this.isPlaybackTokenActive(token)) return;
      }
    }
    while (this.isPlaybackTokenActive(token) && this.currentIndex < this.timeline.moves.length) {
      const next = this.currentIndex + 1;
      const moveIndex = next - 1;
      if (this.narrationMode === 'key') {
        await this.waitForMoveQuality(moveIndex, token);
        if (!this.isPlaybackTokenActive(token)) return;
      }
      const move = this.timeline.moves[moveIndex];
      const narration = this.narrationMode === 'off' ? null : this.buildMoveNarration(moveIndex);
      if (narration?.speech && !preparedNarration.has(narration.speech)) {
        await Promise.resolve(this.app.prepareSpeech?.(narration.speech)).catch(() => false);
        if (!this.isPlaybackTokenActive(token)) return;
        preparedNarration.add(narration.speech);
      }
      this.goTo(next, { keepPlaying: true, sequenceArrows: false });
      if (!this.isPlaybackTokenActive(token)) return;
      await this.waitPlayback(ARROW_SEQUENCE_MS, token);
      if (!this.isPlaybackTokenActive(token)) return;
      this.arrowPhase = 'best';
      this.renderBoard();
      if (narration) {
        this.showAnalysisCues(narration, move);
        const speechPromise = Promise.resolve(this.app.speak(narration.speech, { silent: true }))
          .catch(() => false);
        const nextText = this.nextNarrationTextAfter(moveIndex);
        if (nextText) Promise.resolve(this.app.prepareSpeech?.(nextText)).catch(() => false);
        const completed = await speechPromise;
        if (!this.isPlaybackTokenActive(token)) return;
        if (completed === false && this.narrationMode !== 'off') {
          const fallback = Math.max(1800, Math.min(6500, narration.speech.length * 45));
          await this.waitPlayback(fallback, token);
          if (!this.isPlaybackTokenActive(token)) return;
        }
        this.clearAnalysisCues();
        if (narration.alternative && this.narrationMode !== 'off') {
          await this.playAlternativePreview(narration.alternative, token);
          if (!this.isPlaybackTokenActive(token)) return;
        }
        await this.waitPlayback(PLAYBACK_PAUSE_MS, token);
      } else {
        await this.waitPlayback(PLAYBACK_QUIET_MS, token);
      }
    }
    if (token === this.playbackToken && this.playing) {
      this.playing = false;
      this.playbackToken += 1;
      this.clearAnalysisCues();
      this.updatePlayButton();
      if (this.timeline && !this.isAnalysisRunning() && this.viewActive) this.requestScene();
    }
  }

  goTo(index, options = {}) {
    if (!this.timeline) return;
    if (this.moveExplanation) {
      this.moveExplanation.close({ restore: false });
      this.moveExplanation = null;
    }
    this.app.speech?.cancel?.();
    this.closeInlineEditor({ restore: false });
    if (this.streamVariation) this.app.views.stream?.clearGhostForNavigation?.();
    if (this.preview) this.exitDemo({ silent: true, animate: false });
    if (!options.keepPlaying) this.stopPlayback({ request: false });
    this.clearArrowSequence();
    this.clearAnalysisCues();
    const clamped = Math.max(0, Math.min(this.timeline.moves.length, index));
    const changed = clamped !== this.currentIndex;
    const delta = clamped - (this.previousIndex ?? clamped);
    this.currentIndex = clamped;
    if (options.moveIndex != null) this.selectedMoveIndex = options.moveIndex;
    else this.selectedMoveIndex = clamped > 0 ? clamped - 1 : null;
    this.animatedNext = options.animate !== false && delta === 1;
    this.animatedReverse = options.animate !== false && delta === -1;
    this.previousIndex = clamped;
    if (options.sequenceArrows === false) {
      this.startArrowSequence({ autoReveal: false });
    } else if (changed) {
      this.startArrowSequence({ autoReveal: true });
    } else {
      this.arrowPhase = 'both';
    }
    this.currentAnalysis = this.analyses[clamped] ?? null;
    if (options.tab) this.setTab(options.tab);
    this.renderBoard();
    this.renderPlayers();
    this.renderEval();
    this.renderEnginePanel();
    this.renderOpening();
    this.renderNavigation();
    this.renderMoveList();
    this.renderCoach();
    this.updatePositionActions();
    if (this.activeTab === 'book') this.bookPanel.load();
    if (this.showArrows) this.updateArrowsButton();
    if (!options.keepPlaying) {
      this.requestScene();
      this.schedulePrepareFirstNarration();
    }
  }

  navigateStep(direction) {
    if (!this.timeline) return;
    if (this.preview) {
      if (this.preview.auto) {
        this.stopPlayback();
        return;
      }
      const previousStep = this.preview.step;
      if (direction === 'first') this.preview.step = 0;
      else if (direction === 'last') this.preview.step = this.preview.moves.length;
      else if (direction === 'prev') this.preview.step = Math.max(0, this.preview.step - 1);
      else this.preview.step = Math.min(this.preview.moves.length, this.preview.step + 1);
      this.renderPreview({
        reverse: this.preview.step < previousStep,
        animate: this.preview.step !== previousStep,
      });
      return;
    }
    if (direction === 'first') this.goTo(0);
    else if (direction === 'last') this.goTo(this.timeline.moves.length);
    else if (direction === 'prev') this.goTo(this.currentIndex - 1);
    else this.goTo(this.currentIndex + 1);
  }

  togglePlay() {
    if (!this.timeline || this.moveExplanation) return;
    if (this.preview) {
      if (this.preview.auto) {
        this.stopPlayback();
        return;
      }
      this.toggleDemoPlayback();
      return;
    }
    if (this.playing) {
      this.stopPlayback();
      return;
    }
    if (this.currentIndex >= this.timeline.moves.length) this.goTo(0, { animate: false, sequenceArrows: false });
    this.playing = true;
    const token = ++this.playbackToken;
    this.updatePlayButton();
    this.runPlayback(token).catch((error) => {
      console.error(error);
      if (token === this.playbackToken) this.stopPlayback();
    });
  }

  stopPlayback({ request = true } = {}) {
    if (this.playTimer) window.clearInterval(this.playTimer);
    this.playTimer = null;
    this.playbackToken += 1;
    this.playing = false;
    this.app.speech?.cancel?.();
    if (this.preview?.auto) this.restoreAutomaticPreview();
    else this.clearAnalysisCues();
    this.updatePlayButton();
    if (request && this.timeline && !this.isAnalysisRunning() && this.viewActive && !this.preview) {
      this.requestScene();
    }
  }

  updatePlayButton() {
    if (!this.playButton) return;
    const playing = this.preview
      ? (this.preview.auto ? this.playing : Boolean(this.demoTimer))
      : this.playing;
    this.playButton.innerHTML = `<svg class="ic"><use href="#i-${playing ? 'pause' : 'play'}"></use></svg>`;
    this.playButton.title = playing ? t('common.pause') : t('analysis.demoPlay');
  }

  handleKey(event) {
    if (!this.timeline) return false;
    if (this.inlineEditor) {
      if (event.key === 'Escape') { this.closeInlineEditor(); return true; }
      return false;
    }
    const key = event.key;
    if (key === 'ArrowLeft') {
      this.navigateStep('prev');
      return true;
    }
    if (key === 'ArrowRight') {
      this.navigateStep('next');
      return true;
    }
    if (key === 'Home') {
      this.navigateStep('first');
      return true;
    }
    if (key === 'End') {
      this.navigateStep('last');
      return true;
    }
    if (key === ' ') {
      this.togglePlay();
      return true;
    }
    if (key.toLowerCase() === 'f') {
      this.flip();
      return true;
    }
    if (key === 'Escape' && this.preview) {
      this.exitDemo();
      return true;
    }
    return false;
  }

  depthMeta() {
    return DEPTH_PROFILES[this.depthKey] ?? DEPTH_PROFILES.balanced;
  }

  async ensureAnalyst() {
    if (this.app.analyst) {
      this.engineFailed = false;
      return this.app.analyst;
    }
    this.setEngineStatus('loading');
    try {
      const analyst = await this.app.ensureAnalyst();
      this.setEngineStatus('ready');
      return analyst;
    } catch (error) {
      this.engineFailed = true;
      this.setEngineStatus('error');
      showToast(t('toast.engineError'), 'error', 5000);
      throw error;
    }
  }

  async analyzeIndex(index, { priority = 8, silent = false } = {}) {
    if (!this.timeline || !this.timeline.positions[index]) return null;
    const meta = this.depthMeta();
    const cached = this.analyses[index];
    if (cached && cached.profile?.depth >= meta.depth) return cached;
    const timelineRef = this.timeline;
    const analyst = await this.ensureAnalyst();
    await analyst.init();
    const analysis = await analyst.analyze(timelineRef.positions[index].fen, {
      profile: meta.profile,
      depth: meta.depth,
      movetime: meta.movetime,
      priority,
      onUpdate: (partial) => {
        if (timelineRef !== this.timeline) return;
        if (index === this.currentIndex && !this.preview) {
          this.currentAnalysis = partial;
          this.renderEval();
          this.renderEnginePanel();
          this.renderBoard();
        }
      },
    });
    if (timelineRef !== this.timeline) return analysis;
    this.analyses[index] = analysis;
    if (!silent) this.afterAnalysis(index);
    return analysis;
  }

  afterAnalysis(index) {
    if (!this.timeline) return;
    if (index === this.currentIndex && !this.preview) {
      this.currentAnalysis = this.analyses[index];
      this.setEngineStatus('ready', this.currentAnalysis?.terminal ? null : analysisDepth(this.currentAnalysis));
      this.renderEval();
      this.renderEnginePanel();
      this.renderBoard();
    }
    this.tryClassify(index - 1);
    this.tryClassify(index);
    this.drawGraph();
    this.updateAnalysisRunControls();
    if (this.activeTab === 'report') this.renderReport();
    if (this.activeTab === 'coach') this.renderCoach();
    this.renderMoveList();
  }

  tryClassify(moveIndex) {
    if (moveIndex < 0 || moveIndex >= this.timeline.moves.length) return;
    const before = this.analyses[moveIndex];
    const after = this.analyses[moveIndex + 1];
    if (!before || !after) return;
    const move = this.timeline.moves[moveIndex];
    const minDepth = Math.min(before.depth ?? 0, after.depth ?? 0);
    const existing = this.qualities[moveIndex];
    if (existing && (existing.depthUsed ?? 0) >= minDepth) return;
    const quality = classifyMove({
      before,
      after,
      move,
      fenBefore: move.before,
      fenAfter: move.after,
    });
    if (!quality) return;
    quality.depthUsed = minDepth;
    this.qualities[moveIndex] = quality;
    if (this.activeTab === 'report') this.renderReport();
    if (this.activeTab === 'coach') this.renderCoach();
    this.renderMoveList();
    this.schedulePrepareFirstNarration();
  }

  requestScene({ immediate = false } = {}) {
    if (!this.timeline || this.isAnalysisRunning()) return;
    this.sceneSeq += 1;
    const seq = this.sceneSeq;
    window.clearTimeout(this.sceneTimer);
    this.analysisLoading = true;
    this.renderEnginePanel();
    this.sceneTimer = window.setTimeout(async () => {
      if (seq !== this.sceneSeq || !this.timeline) return;
      this.setEngineStatus('thinking');
      const indices = new Set([this.currentIndex]);
      if (this.selectedMoveIndex != null) {
        indices.add(this.selectedMoveIndex);
        indices.add(this.selectedMoveIndex + 1);
      }
      try {
        await Promise.all(
          [...indices]
            .filter((index) => this.timeline.positions[index])
            .map((index) =>
              this.analyzeIndex(index, {
                priority: index === this.currentIndex ? 10 : 8,
              }),
            ),
        );
        if (seq === this.sceneSeq) {
          this.analysisLoading = false;
          const current = this.analyses[this.currentIndex];
          if (current) {
            this.currentAnalysis = current;
            this.renderEval();
            this.renderBoard();
          }
          this.setEngineStatus('ready', current?.terminal ? null : current?.depth);
          this.renderEnginePanel();
          this.drawGraph();
        }
      } catch {
        this.analysisLoading = false;
        this.renderEnginePanel();
      }
    }, immediate ? 0 : 220);
  }

  async reanalyze() {
    if (!this.timeline) return;
    const index = this.currentIndex;
    const fen = this.timeline.positions[index].fen;
    this.app.analyst?.invalidate(fen);
    this.analyses[index] = null;
    this.analysisLoading = true;
    this.renderEnginePanel();
    await this.analyzeIndex(index, { priority: 12 });
    this.analysisLoading = false;
    this.analysisDirty = true;
    this.updateAnalysisRunControls();
    this.renderEnginePanel();
    if (!this.isAnalysisRunning()) this.persistAnalysisSnapshot({ silent: true });
  }

  startAnalysisRun(timelineRef = this.timeline) {
    if (!timelineRef || timelineRef !== this.timeline || !timelineRef.positions.length) return;
    if (this.isAnalysisRunning()) return;
    const runDepth = this.depthKey;
    const meta = DEPTH_PROFILES[runDepth] ?? DEPTH_PROFILES.balanced;
    this.runDepthKey = runDepth;
    this.analysisComplete = false;
    this.analysisStopped = false;
    this.analysisPartial = false;
    this.analysisSaveFailed = false;
    this.autoAnalysisPhase = 'quick';
    this.autoAnalysisProgress = { done: 0, total: timelineRef.positions.length };
    this.updateAnalysisRunControls();
    this.autoAnalysisRunner.start({
      positions: timelineRef.positions.map((position) => position.fen),
      chess960: false,
      quick: GAME_ANALYSIS_QUICK,
      refine: { profile: meta.profile, depth: meta.depth, movetime: meta.movetime, multipv: 1 },
      getAnalysis: (index) => (timelineRef === this.timeline ? this.analyses[index] ?? null : null),
      onUpdate: (index, analysis) => {
        if (timelineRef !== this.timeline) return;
        this.analyses[index] = analysis;
        this.analysisDirty = true;
        if (index === this.currentIndex && !this.preview) {
          this.currentAnalysis = analysis;
          this.renderEval();
          this.renderEnginePanel();
          this.renderBoard();
        }
        this.tryClassify(index - 1);
        this.tryClassify(index);
        this.drawGraph();
        this.renderMoveList();
        if (this.activeTab === 'report') this.renderReport();
        if (this.activeTab === 'coach') this.renderCoach();
        this.updateAnalysisRunControls();
      },
      onPhase: (state) => {
        if (timelineRef !== this.timeline) return;
        this.autoAnalysisPhase = state.phase;
        this.autoAnalysisProgress = { done: state.done, total: state.total };
        if (state.phase === 'done') {
          this.analyzedDepthKey = this.runDepthKey;
          this.analysisComplete = true;
          this.analysisStopped = false;
          this.persistAnalysisSnapshot();
          this.setEngineStatus('ready', this.currentAnalysis?.terminal ? null : analysisDepth(this.currentAnalysis));
          this.renderReport();
        } else if (state.phase === 'error') {
          this.analysisComplete = false;
        }
        this.updateAnalysisRunControls();
      },
      onError: () => {
        if (timelineRef !== this.timeline) return;
        this.autoAnalysisPhase = 'error';
        this.analysisComplete = false;
        this.analysisSaveFailed = true;
        this.updateAnalysisRunControls();
      },
    });
  }

  stopAnalysisRun() {
    if (!this.isAnalysisRunning()) return;
    this.autoAnalysisRunner.stop();
    this.autoAnalysisPhase = 'idle';
    this.autoAnalysisProgress = { done: 0, total: 0 };
    this.analysisComplete = false;
    this.analysisStopped = true;
    if (this.analyses.some(Boolean)) this.persistAnalysisSnapshot({ partial: true, silent: true });
    this.updateAnalysisRunControls();
    showToast(t('analysis.analysisCancelled'), 'info');
  }

  updateAnalysisRunControls() {
    if (!this.runButton) return;
    const running = this.isAnalysisRunning();
    const depthChanged = this.depthKey !== this.analyzedDepthKey;
    this.progress.hidden = !running;
    if (running) {
      const { done, total } = this.autoAnalysisProgress;
      this.progressText.textContent = this.autoAnalysisPhase === 'refine'
        ? t('game.analysisStatusRefine', { done, total })
        : t('game.analysisStatusQuick', { done, total });
      this.progressBar.style.width = `${total ? (done / total) * 100 : 0}%`;
    }
    let key = 'analysis.analysisUpToDate';
    let iconName = 'check';
    let disabled = true;
    if (running) {
      key = 'analysis.stopAnalysis';
      iconName = 'x';
      disabled = false;
    } else if (depthChanged || !this.analysisComplete) {
      key = 'analysis.recalculate';
      iconName = 'refresh';
      disabled = false;
    }
    this.runButton.disabled = disabled;
    this.runButton.innerHTML = `${icon(iconName)}<span>${escapeHtml(t(key))}</span>`;
    this.updateAnalysisSaveStatus();
  }

  updateAnalysisSaveStatus() {
    if (!this.saveStatus) return;
    let key = 'analysis.unsaved';
    let cls = '';
    if (this.analysisSaveFailed) {
      key = 'analysis.saveError';
      cls = ' is-error';
    } else if (this.analysisStored && !this.analysisDirty) {
      key = this.analysisPartial ? 'analysis.savedPartial' : 'analysis.savedInLibrary';
      cls = ' is-saved';
    } else if (this.isAnalysisRunning() || !this.analysisComplete) {
      key = 'analysis.saveOnComplete';
    }
    this.saveStatus.textContent = t(key);
    this.saveStatus.className = `analysis-save-status${cls}`;
  }

  persistAnalysisSnapshot({ partial = false, silent = false } = {}) {
    if (!this.timeline || !this.pgn || !this.analyses.some(Boolean)) return null;
    const depth = this.analyzedDepthKey || this.runDepthKey || this.depthKey;
    const snapshot = buildAnalysisSnapshot(this.analyses, this.qualities, depth);
    const saved = this.app.saveAnalysis({
      pgn: this.pgn,
      title: this.title,
      record: this.record,
      snapshot,
    });
    if (!saved) {
      this.analysisSaveFailed = true;
      this.updateAnalysisSaveStatus();
      if (!silent) showToast(t('analysis.saveAnalysisFailed'), 'error');
      return null;
    }
    this.record = saved;
    this.analysisStored = true;
    this.analysisDirty = false;
    this.analysisPartial = Boolean(partial);
    this.analysisSaveFailed = false;
    this.updateAnalysisSaveStatus();
    return saved;
  }

  drawGraph() {
    drawEvaluationGraph(this.graph, {
      analyses: this.analyses,
      qualities: this.qualities,
      activeIndex: this.currentIndex,
      emptyEl: this.graphEmpty,
      height: 104,
    });
  }

  handleGraphClick(event) {
    if (!this.timeline) return;
    const rect = this.graph.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / rect.width;
    const index = Math.round(ratio * this.timeline.moves.length);
    this.goTo(index);
  }

  async startDemo(moveIndex) {
    this.closeInlineEditor({ restore: true });
    this.app.views.stream?.clearGhostForNavigation?.();
    const move = this.timeline?.moves[moveIndex];
    if (!move) return;
    try {
      let before = this.analyses[moveIndex];
      if (!before) {
        before = await this.analyzeIndex(moveIndex, { priority: 12 });
      }
      if (!this.analyses[moveIndex + 1]) {
        this.analyzeIndex(moveIndex + 1, { priority: 6 }).catch(() => {});
      }
      const line = describeAlternativeLine(before, move.before, 6);
      if (!line) {
        showToast(t('analysis.coachNoAlternative'), 'info');
        return;
      }
      const states = this.buildVariationStates(line.startFen, line.moves);
      if (states.length < 2) {
        showToast(t('analysis.coachNoAlternative'), 'info');
        return;
      }
      this.stopPlayback({ request: false });
      this.clearArrowSequence();
      this.clearAnalysisCues();
      this.preview = {
        moves: line.moves,
        states,
        step: 0,
        baseIndex: this.currentIndex,
        moveIndex,
        selectedMoveIndex: this.selectedMoveIndex,
        auto: false,
      };
      this.showDemoBanner();
      this.renderPreview();
    } catch {
      showToast(t('analysis.coachNoAlternative'), 'info');
    }
  }

  showDemoBanner() {
    this.removeDemoBanner();
    const banner = document.createElement('div');
    banner.className = 'demo-banner';
    banner.id = 'demo-banner';
    banner.innerHTML = `
      <span class="engine-chip">${icon('play')}<strong>${t('analysis.demoTitle')}</strong></span>
      <span>${t('analysis.demoHint')}</span>
      <button class="btn btn-ghost btn-xs" type="button" id="demo-exit">${icon('x')}<span>${t('analysis.demoExit')}</span></button>
    `;
    this.boardToolbar.before(banner);
    banner.querySelector('#demo-exit').addEventListener('click', () => {
      if (this.preview?.auto) this.stopPlayback();
      else this.exitDemo();
    });
    this.demoBanner = banner;
  }

  removeDemoBanner() {
    this.demoBanner?.remove();
    this.demoBanner = null;
  }

  renderPreview({ reverse = false, animate = true } = {}) {
    if (!this.preview || !this.timeline) return;
    const { states, step, moves } = this.preview;
    const index = Math.min(step, states.length - 1);
    const state = states[index];
    const nextMove = index < moves.length ? moves[index] : null;
    const checkSquare = new Chess(state.fen).inCheck() ? kingSquareFromFen(state.fen) : null;
    const highlightLast = getSettings().highlightLastMove;
    const reverseAnimate = reverse && animate;
    this.board.setPosition(state.fen, {
      reverse: reverseAnimate,
      move: !reverse && animate && index > 0 ? state.lastMove : null,
      lastMove: state.lastMove && highlightLast ? { from: state.lastMove.from, to: state.lastMove.to } : null,
      check: checkSquare,
      animate: animate && (reverse || index > 0),
    });
    const arrows = [];
    if (reverse) {
      const undone = states[Math.min(index + 1, states.length - 1)]?.lastMove;
      if (undone) {
        arrows.push({
          from: undone.from,
          to: undone.to,
          color: 'rgba(93, 169, 255, .95)',
          width: 0.15,
        });
      }
    } else if (nextMove) {
      const probe = new Chess(state.fen);
      const next = probe.move(nextMove);
      if (next) {
        arrows.push({
          from: next.from,
          to: next.to,
          color: 'rgba(227, 197, 107, .92)',
          width: 0.18,
        });
      }
    }
    this.board.setArrows(arrows);
    this.board.setInteractive(false);
    this.board.setOrientation(this.orientation, { animate: false });
    this.evalBar.setAnalysis(null);
    this.evalText.textContent = '—';
    this.evalDepth.textContent = t('analysis.demoTitle');
    this.moveCounter.textContent = t('analysis.demoStep', { step: index, total: moves.length });
    this.updatePlayButton();
    this.updatePositionActions();
  }

  toggleDemoPlayback() {
    if (!this.preview || this.preview.auto) return;
    if (this.demoTimer) {
      this.stopDemoPlayback();
      return;
    }
    this.demoTimer = window.setInterval(() => {
      if (!this.preview) {
        this.stopDemoPlayback();
        return;
      }
      if (this.preview.step >= this.preview.moves.length) {
        this.stopDemoPlayback();
        return;
      }
      this.preview.step += 1;
      this.renderPreview();
    }, 900);
    this.updatePlayButton();
  }

  stopDemoPlayback() {
    if (this.demoTimer) window.clearInterval(this.demoTimer);
    this.demoTimer = null;
    this.updatePlayButton();
  }

  exitDemo({ silent = false, animate = true } = {}) {
    if (!this.preview) return;
    this.stopDemoPlayback();
    this.preview = null;
    this.removeDemoBanner();
    this.activeThreatSquares = [];
    this.arrowPhase = 'best';
    this.animatedNext = false;
    if (!silent) {
      this.animatedReverse = Boolean(animate);
      this.renderAll();
      this.requestScene({ immediate: true });
    } else {
      this.animatedReverse = false;
    }
  }

  setEngineStatus(state, depth = null) {
    if (!this.engineStatus) return;
    const dot = this.engineStatus.querySelector('.status-dot');
    const text = this.engineStatus.querySelector('.engine-status-text');
    const depthEl = this.engineStatus.querySelector('.engine-depth');
    dot.classList.remove('is-busy', 'is-error');
    this.engineStatus.classList.remove('is-busy');
    if (state === 'loading') {
      dot.classList.add('is-busy');
      text.textContent = t('game.stockfishBadge');
      depthEl.textContent = t('common.loading');
    } else if (state === 'thinking') {
      dot.classList.add('is-busy');
      this.engineStatus.classList.add('is-busy');
      text.textContent = t('game.stockfishBadge');
      depthEl.textContent = t('game.analyzing');
    } else if (state === 'error') {
      dot.classList.add('is-error');
      text.textContent = t('game.engineOffline');
      depthEl.textContent = '';
    } else {
      text.textContent = t('game.stockfishBadge');
      depthEl.textContent = depth ? t('game.depthBadge', { depth }) : '';
    }
  }

  renderEmptyRecent() {
    if (!this.recent) return;
    const games = listGames().slice(0, 5);
    this.recent.innerHTML = '';
    if (!games.length) {
      const empty = document.createElement('p');
      empty.className = 'field-help';
      empty.textContent = t('analysis.noRecentGames');
      this.recent.append(empty);
      return;
    }
    for (const record of games) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'mini-game';
      button.dataset.gameId = record.id;
      const result = resultLabelParts(record.result);
      const title = hasCustomGameTitle(record)
        ? `<span class="mini-game-title">${icon('book')}${escapeHtml(record.title)}</span>`
        : '';
      button.innerHTML = `
        ${title}
        <div class="mini-game-top">
          <span class="mini-game-players">${escapeHtml(record.white || t('common.white'))} — ${escapeHtml(record.black || t('common.black'))}</span>
          <span class="result-badge">${result.text}</span>
        </div>
        <div class="mini-game-meta"><span>${moveCountLabel(record.moves ?? 0)}</span><span>·</span><span>${escapeHtml(record.analysis ? t('analysis.savedInLibrary') : t('analysis.unsaved'))}</span></div>
      `;
      this.recent.append(button);
    }
  }

  /** Abre el editor visual para analizar una posición o jugar desde ella. */
  openBoardEditor() {
    const settings = getSettings();
    const fen = this.currentAnalysisFen();
    openBoardEditorDialog({
      fen,
      applyLabel: t('boardEditor.analyze'),
      engineApply: true,
      playerColor: settings.preferredColor === 'b' ? 'b' : 'w',
      onApply: (value) => {
        const chess = new Chess(value);
        this.app.openAnalysisPgn(chess.pgn(), t('boardEditor.title'));
      },
      onPlay: (value, meta = {}) => {
        const chess = new Chess(value);
        this.app.startGame({
          mode: 'engine',
          color: meta.color === 'b' || meta.color === 'w' ? meta.color : chess.turn(),
          startFen: value,
          levelId: settings.preferredLevel,
          tutorId: settings.preferredTutor,
          rivalId: settings.preferredRival,
        });
      },
    });
  }

  showMenu() {
    const actions = [
      { label: `${icon('edit')}${t('boardEditor.title')}`, variant: 'btn-ghost', onClick: () => this.openBoardEditor() },
      { label: `${icon('upload')}${t('analysis.importPgn')}`, variant: 'btn-ghost', onClick: () => this.openImport() },
      { label: `${icon('library')}${t('analysis.openSaved')}`, variant: 'btn-ghost', onClick: () => this.app.navigate('library') },
    ];
    if (this.app.activeGame) {
      actions.push({
        label: `${icon('swords')}${t('analysis.currentGame')}`,
        variant: 'btn-ghost',
        onClick: () => this.app.openAnalysisGame(this.app.activeGame),
      });
    }
    if (this.timeline) {
      actions.push({
        label: `${icon('library')}${t('analysis.changeGame')}`,
        variant: 'btn-ghost',
        onClick: () => this.showLanding(),
      });
      actions.push(
        {
          label: `${icon('copy')}${t('analysis.copyPgn')}`,
          variant: 'btn-ghost',
          onClick: async () => {
            await copyText(this.pgn);
            showToast(t('analysis.pgnCopied'), 'success');
          },
        },
        {
          label: `${icon('download')}${t('analysis.downloadPgn')}`,
          variant: 'btn-ghost',
          onClick: () => {
            const filename = `${(this.title || 'partida').replace(/[^\w\-]+/g, '_')}.pgn`;
            downloadText(filename, this.pgn);
            showToast(t('analysis.pgnDownloaded'), 'success');
          },
        },
      );
      const runLabelKey = this.isAnalysisRunning()
        ? 'analysis.stopAnalysis'
        : (this.depthKey !== this.analyzedDepthKey || !this.analysisComplete ? 'analysis.recalculate' : '');
      if (runLabelKey) {
        actions.push({
          label: `${icon(this.isAnalysisRunning() ? 'x' : 'cpu')}${t(runLabelKey)}`,
          variant: 'btn-ghost',
          onClick: () => {
            if (this.isAnalysisRunning()) this.stopAnalysisRun();
            else this.startAnalysisRun();
          },
        });
      }
    }
    showModal({ title: t('analysis.title'), body: '<div></div>', actions, className: 'modal-menu' });
  }

  renderEmptyRecentForView() {
    this.renderEmptyRecent();
  }
}

function materialFromFen(fen) {
  const result = { w: 0, b: 0 };
  const chess = new Chess(fen);
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.type === 'k') continue;
      result[cell.color] += PIECE_VALUES[cell.type] ?? 0;
    }
  }
  return result;
}

function kingSquareFromFen(fen) {
  const chess = new Chess(fen);
  const color = chess.turn();
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell?.type === 'k' && cell.color === color) return cell.square;
    }
  }
  return null;
}

function analysisDepth(analysis) {
  return analysis?.depth ?? null;
}
