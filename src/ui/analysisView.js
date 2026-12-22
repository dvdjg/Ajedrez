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
import { findOpeningTransposition } from '../core/openingTranspositions.js';
import { clearBoardNarrationCues, showBoardNarrationCues } from './narrationMarks.js';
import { buildStudyMoveSpeech } from '../core/tutorSpeech.js';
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
    this.selectedMoveIndex = null;
    this.orientation = 'w';
    this.depthKey = getSettings().analysisDepth ?? 'balanced';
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
    this.scan = { running: false, cancelled: false };
    this.scanToken = 0;
    this.autoAnalysisRunner = new GameAnalysisRunner(() => this.app.ensureGameAnalyst());
    this.autoAnalysisPhase = 'idle';
    this.autoAnalysisProgress = { done: 0, total: 0 };
    this.activeTab = 'report';
    this.animatedNext = false;
    this.reportThrottle = 0;
    this.bind();
    this.resizeObserver = new ResizeObserver(() => this.drawGraph());
    this.resizeObserver.observe(this.graph.parentElement);
    this.setTab('report');
    this.renderEmptyRecent();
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
    this.tutorProfile = getSettings().preferredTutor ?? 'balanced';
    this.progress = document.getElementById('analysis-progress');
    this.progressText = document.getElementById('analysis-progress-text');
    this.progressBar = this.progress.querySelector('.progress-track span');
    this.analyzeAllButton = document.getElementById('btn-analyze-all');
    this.saveAnalysisButton = document.getElementById('btn-save-analysis');
    this.stopButton = document.getElementById('btn-stop-analysis');
    this.playButton = document.getElementById('btn-nav-play');
    this.arrowsButton = document.getElementById('btn-analysis-arrows');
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
    document.getElementById('analysis-menu').addEventListener('click', () => this.showMenu());
    document.getElementById('btn-nav-first').addEventListener('click', () => this.navigateStep('first'));
    document.getElementById('btn-nav-prev').addEventListener('click', () => this.navigateStep('prev'));
    document.getElementById('btn-nav-play').addEventListener('click', () => this.togglePlay());
    document.getElementById('btn-nav-next').addEventListener('click', () => this.navigateStep('next'));
    document.getElementById('btn-nav-last').addEventListener('click', () => this.navigateStep('last'));
    document.getElementById('btn-analysis-flip').addEventListener('click', () => this.flip());
    document.getElementById('btn-analysis-arrows').addEventListener('click', () => this.toggleArrows());
    document.getElementById('btn-reanalyze').addEventListener('click', () => this.reanalyze());
    document.getElementById('btn-analyze-all').addEventListener('click', () => this.startFullAnalysis());
    this.saveAnalysisButton.addEventListener('click', () => this.saveAnalysis());
    document.getElementById('btn-stop-analysis').addEventListener('click', () => this.stopFullAnalysis());
    this.tutorSelect.addEventListener('change', () => {
      this.tutorProfile = getTutor(this.tutorSelect.value).id;
      this.renderCoach();
    });
    this.depthSelect.addEventListener('change', () => {
      this.depthKey = this.depthSelect.value;
      updateSettings({ analysisDepth: this.depthKey }, { silent: true });
      this.updateDepthLabels();
      this.requestScene({ immediate: true });
    });
    this.tabButtons.forEach((button) => {
      button.addEventListener('click', () => this.setTab(button.dataset.analysisTab));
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
    this.renderEmptyRecent();
    const currentButton = document.getElementById('analysis-empty-current');
    if (currentButton) currentButton.hidden = !this.app.activeGame;
    if (!this.timeline) {
      this.showEmpty(true);
      return;
    }
    this.showEmpty(false);
    this.updateDepthLabels();
    this.renderAll();
    this.drawGraph();
    this.requestScene({ immediate: true });
  }

  deactivate() {
    this.closeInlineEditor({ restore: false });
    this.stopPlayback({ request: false });
    this.stopDemoPlayback();
    this.streamVariation = null;
    this.sceneSeq += 1;
    if (this.scan.running) {
      this.scan.cancelled = true;
      this.scanToken += 1;
      this.scan.running = false;
      this.progress.hidden = true;
      this.analyzeAllButton.disabled = false;
      this.analysisLoading = false;
      this.updateSaveAnalysisButton();
    }
  }

  showEmpty(show) {
    this.emptyState.hidden = !show;
    this.content.hidden = show;
    if (show) {
      this.titleEl.textContent = t('analysis.title');
      this.subtitleEl.textContent = t('analysis.subtitle');
      this.resultPill.hidden = true;
    }
  }

  openImport() {
    this.app.showImportPgnDialog({
      onLoaded: ({ pgn, record }) => {
        if (record) this.loadRecord(record);
        else this.loadPgn(pgn);
        this.app.navigate('analysis');
      },
    });
  }

  loadPgn(pgn, options = {}) {
    try {
      this.app.views.stream?.clearGhostForNavigation?.();
      const timeline = buildTimeline(pgn);
      this.autoAnalysisRunner.stop();
      this.autoAnalysisPhase = 'idle';
      this.autoAnalysisProgress = { done: 0, total: 0 };
      this.scan.cancelled = true;
      this.scanToken += 1;
      this.sceneSeq += 1;
      window.clearTimeout(this.sceneTimer);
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
      this.selectedMoveIndex = null;
      this.currentAnalysis = null;
      this.preview = null;
      this.streamVariation = null;
      this.engineFailed = false;
      this.analysisLoading = false;
      this.scan = { running: false, cancelled: false };
      this.analyzeAllButton.disabled = false;
      this.progress.hidden = true;
      this.progressBar.style.width = '0%';
      this.stopPlayback({ request: false });
      this.stopDemoPlayback();
      this.removeDemoBanner();
      this.depthKey = saved && DEPTH_PROFILES[saved.depthKey]
        ? saved.depthKey
        : (getSettings().analysisDepth ?? 'balanced');
      this.currentAnalysis = this.analyses[0] ?? null;
      this.depthSelect.value = this.depthKey;
      this.showEmpty(false);
      this.setTab('report');
      this.renderAll();
      this.updateDepthLabels();
      this.drawGraph();
      this.updateSaveAnalysisButton();
      if (this.viewActive) this.requestScene({ immediate: true });
      if (timeline.moves.length > 0) this.startAutoGameAnalysis(timeline);
    } catch (error) {
      console.error(error);
      showToast(t('analysis.invalidPgn'), 'error');
    }
  }

  loadRecord(record) {
    this.loadPgn(record.pgn, { title: hasCustomGameTitle(record) ? record.title : '', record });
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
    this.updatePlayButton();
    this.updateArrowsButton();
  }

  applyAppearance() {
    const settings = getSettings();
    applyBoardAppearance(this.board.root, settings, this.board);
    this.showArrows = settings.showArrows !== false;
  }

  refresh() {
    if (!this.timeline) {
      this.renderEmptyRecent();
      return;
    }
    this.renderAll();
    this.drawGraph();
  }

  refreshAppearance() {
    if (!this.timeline) return;
    this.renderAll();
    this.drawGraph();
  }

  refreshLanguage() {
    if (!this.timeline) {
      this.renderEmptyRecent();
      return;
    }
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
      if (move.captured) captured[oppositeColor(move.color)].push(move.captured);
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
    if (this.showArrows && analysis?.bestMove) {
      arrows.push({
        from: analysis.bestMove.from,
        to: analysis.bestMove.to,
        color: 'rgba(227, 197, 107, .92)',
        width: 0.18,
      });
    }
    const checkSquare = new Chess(fen).inCheck() ? kingSquareFromFen(fen) : null;
    const highlightLast = getSettings().highlightLastMove;
    this.board.setOrientation(this.orientation, { animate: false });
    this.board.setPosition(fen, {
      move: !variation && this.animatedNext ? lastMove : null,
      lastMove: lastMove && highlightLast ? { from: lastMove.from, to: lastMove.to } : null,
      check: checkSquare,
      animate: !variation && this.animatedNext,
    });
    this.animatedNext = false;
    this.board.setArrows(arrows);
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

    const sectionTitle = document.createElement('div');
    sectionTitle.className = 'report-section-title';
    sectionTitle.innerHTML = `<span>${t('analysis.keyMoments')}</span><span class="count-pill"><strong>${report.keyMoments.length}</strong></span>`;
    this.reportContent.append(sectionTitle);
    if (!report.keyMoments.length) {
      const empty = document.createElement('div');
      empty.className = 'report-empty';
      empty.textContent = t('analysis.keyMomentsEmpty');
      this.reportContent.append(empty);
    } else {
      for (const moment of report.keyMoments.slice(0, 8)) {
        this.reportContent.append(this.buildKeyMoment(moment));
      }
    }

    const bestTitle = document.createElement('div');
    bestTitle.className = 'report-section-title';
    bestTitle.innerHTML = `<span>${t('analysis.bestMoments')}</span><span class="count-pill"><strong>${report.bestMoments.length}</strong></span>`;
    this.reportContent.append(bestTitle);
    if (!report.bestMoments.length) {
      const empty = document.createElement('div');
      empty.className = 'report-empty';
      empty.textContent = t('analysis.bestMomentsEmpty');
      this.reportContent.append(empty);
    } else {
      for (const moment of report.bestMoments.slice(0, 8)) {
        this.reportContent.append(this.buildBestMoment(moment));
      }
    }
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
    if (tab === 'coach') this.renderCoach();
    if (tab === 'moves') this.renderMoveList();
  }

  updateDepthLabels() {
    if (this.depthSelect) this.depthSelect.value = this.depthKey;
    this.updateArrowsButton();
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

  goTo(index, options = {}) {
    if (!this.timeline) return;
    this.app.speech?.cancel?.();
    this.closeInlineEditor({ restore: false });
    if (this.streamVariation) this.app.views.stream?.clearGhostForNavigation?.();
    if (this.preview) this.exitDemo({ silent: true });
    if (!options.keepPlaying) this.stopPlayback({ request: false });
    const clamped = Math.max(0, Math.min(this.timeline.moves.length, index));
    const changed = clamped !== this.currentIndex;
    this.currentIndex = clamped;
    if (options.moveIndex != null) this.selectedMoveIndex = options.moveIndex;
    else this.selectedMoveIndex = clamped > 0 ? clamped - 1 : null;
    this.animatedNext = options.animate !== false && changed && Math.abs(clamped - (this.previousIndex ?? clamped)) === 1;
    this.previousIndex = clamped;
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
    if (this.showArrows) this.updateArrowsButton();
    if (!options.keepPlaying) this.requestScene();
  }

  navigateStep(direction) {
    if (!this.timeline) return;
    if (this.preview) {
      if (direction === 'first') this.preview.step = 0;
      else if (direction === 'last') this.preview.step = this.preview.moves.length;
      else if (direction === 'prev') this.preview.step = Math.max(0, this.preview.step - 1);
      else this.preview.step = Math.min(this.preview.moves.length, this.preview.step + 1);
      this.renderPreview();
      return;
    }
    if (direction === 'first') this.goTo(0);
    else if (direction === 'last') this.goTo(this.timeline.moves.length);
    else if (direction === 'prev') this.goTo(this.currentIndex - 1);
    else this.goTo(this.currentIndex + 1);
  }

  togglePlay() {
    if (!this.timeline) return;
    if (this.preview) {
      this.toggleDemoPlayback();
      return;
    }
    if (this.playing) {
      this.stopPlayback();
      return;
    }
    if (this.currentIndex >= this.timeline.moves.length) this.goTo(0, { animate: false });
    this.playing = true;
    this.updatePlayButton();
    this.playTimer = window.setInterval(() => {
      if (!this.timeline) return;
      if (this.currentIndex >= this.timeline.moves.length) {
        this.stopPlayback();
        return;
      }
      this.goTo(this.currentIndex + 1, { keepPlaying: true });
    }, 850);
  }

  stopPlayback({ request = true } = {}) {
    if (this.playTimer) window.clearInterval(this.playTimer);
    this.playTimer = null;
    this.playing = false;
    this.updatePlayButton();
    if (request && this.timeline && !this.scan.running && this.viewActive && !this.preview) {
      this.requestScene();
    }
  }

  updatePlayButton() {
    if (!this.playButton) return;
    const playing = this.preview ? Boolean(this.demoTimer) : this.playing;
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
    this.updateSaveAnalysisButton();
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
  }

  requestScene({ immediate = false } = {}) {
    if (!this.timeline || this.scan.running) return;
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
    this.updateSaveAnalysisButton();
    this.renderEnginePanel();
  }

  /** Al cargar una partida completa: análisis rápido de todas las posiciones y refinado en segundo plano. */
  startAutoGameAnalysis(timelineRef) {
    if (!timelineRef || timelineRef !== this.timeline || !timelineRef.positions.length) return;
    const meta = this.depthMeta();
    this.autoAnalysisPhase = 'quick';
    this.autoAnalysisProgress = { done: 0, total: timelineRef.positions.length };
    this.autoAnalysisRunner.start({
      positions: timelineRef.positions.map((position) => position.fen),
      chess960: false,
      quick: GAME_ANALYSIS_QUICK,
      refine: { profile: meta.profile, depth: meta.depth, movetime: meta.movetime, multipv: 1 },
      getAnalysis: (index) => (timelineRef === this.timeline ? this.analyses[index] ?? null : null),
      onUpdate: (index, analysis) => {
        if (timelineRef !== this.timeline) return;
        this.analyses[index] = analysis;
        if (index === this.currentIndex && !this.preview) {
          this.currentAnalysis = analysis;
          this.renderEval();
          this.renderEnginePanel();
          this.renderBoard();
        }
        this.tryClassify(index - 1);
        this.tryClassify(index);
        this.drawGraph();
        this.updateSaveAnalysisButton();
        this.renderMoveList();
        if (this.activeTab === 'report') this.renderReport();
        if (this.activeTab === 'coach') this.renderCoach();
      },
      onPhase: (state) => {
        if (timelineRef !== this.timeline) return;
        this.autoAnalysisPhase = state.phase;
        this.autoAnalysisProgress = { done: state.done, total: state.total };
      },
      onError: () => {
        if (timelineRef !== this.timeline) return;
        this.autoAnalysisPhase = 'error';
      },
    });
  }

  async startFullAnalysis() {
    if (!this.timeline || this.scan.running) return;
    this.autoAnalysisRunner.stop();
    this.autoAnalysisPhase = 'idle';
    this.autoAnalysisProgress = { done: 0, total: 0 };
    this.stopPlayback({ request: false });
    const timelineRef = this.timeline;
    const token = ++this.scanToken;
    this.scan = { running: true, cancelled: false };
    this.analyzeAllButton.disabled = true;
    this.updateSaveAnalysisButton();
    this.progress.hidden = false;
    this.progressBar.style.width = '0%';
    this.setTab('report');
    this.setEngineStatus('thinking');
    const total = this.timeline.positions.length;
    let done = 0;
    try {
      for (let index = 0; index < total; index += 1) {
        if (this.scan.cancelled || token !== this.scanToken || this.timeline !== timelineRef) break;
        this.progressText.textContent = t('analysis.analyzingAll', { done, total });
        const cached = this.analyses[index];
        const meta = this.depthMeta();
        if (!cached || cached.profile?.depth < meta.depth) {
          await this.analyzeIndex(index, { priority: 1, silent: true });
        }
        done += 1;
        this.progressBar.style.width = `${(done / total) * 100}%`;
        this.progressText.textContent = t('analysis.analyzingAll', { done, total });
        this.tryClassify(index - 1);
        this.tryClassify(index);
        if (index === this.currentIndex && this.timeline === timelineRef) {
          this.currentAnalysis = this.analyses[index] ?? this.currentAnalysis;
          this.renderEval();
          this.renderBoard();
        }
        if (done % 4 === 0 || done === total) {
          this.renderMoveList();
          this.renderReport();
          this.drawGraph();
        }
      }
    } catch (error) {
      console.error(error);
      if (this.timeline === timelineRef) showToast(t('toast.engineError'), 'error', 5000);
    } finally {
      this.scan.running = false;
      if (token === this.scanToken && this.timeline === timelineRef) {
        this.analyzeAllButton.disabled = false;
        this.progress.hidden = true;
        this.analysisLoading = false;
        for (let moveIndex = 0; moveIndex < this.timeline.moves.length; moveIndex += 1) {
          this.tryClassify(moveIndex);
        }
        this.updateSaveAnalysisButton();
        if (!this.scan.cancelled) {
          this.renderReport();
          this.renderMoveList();
          this.drawGraph();
          this.setEngineStatus('ready', this.currentAnalysis?.terminal ? null : this.currentAnalysis?.depth);
          this.renderEnginePanel();
          showToast(t('analysis.analysisDone'), 'success');
        } else {
          showToast(t('analysis.analysisCancelled'), 'info');
        }
      }
    }
  }

  stopFullAnalysis() {
    this.scan.cancelled = true;
  }

  updateSaveAnalysisButton() {
    if (!this.saveAnalysisButton) return;
    const hasAnalysis = Boolean(this.timeline) && !this.scan.running && this.analyses.some(Boolean);
    this.saveAnalysisButton.disabled = !hasAnalysis;
    this.saveAnalysisButton.classList.toggle('is-saved', Boolean(this.record?.analysis));
  }

  saveAnalysis() {
    if (!this.timeline || this.scan.running || !this.analyses.some(Boolean)) return;
    const snapshot = buildAnalysisSnapshot(this.analyses, this.qualities, this.depthKey);
    const saved = this.app.saveAnalysis({
      pgn: this.pgn,
      title: this.title,
      record: this.record,
      snapshot,
    });
    if (!saved) {
      showToast(t('analysis.saveAnalysisFailed'), 'error');
      return;
    }
    this.record = saved;
    this.updateSaveAnalysisButton();
    showToast(t('analysis.analysisSaved'), 'success');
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
      const chess = new Chess(line.startFen);
      const states = [{ fen: chess.fen(), lastMove: null }];
      for (const san of line.moves) {
        const applied = chess.move(san);
        if (!applied) break;
        states.push({ fen: applied.after, lastMove: applied });
      }
      if (states.length < 2) {
        showToast(t('analysis.coachNoAlternative'), 'info');
        return;
      }
      this.stopPlayback({ request: false });
      this.preview = {
        moves: line.moves,
        states,
        step: 0,
        baseIndex: this.currentIndex,
        moveIndex,
        selectedMoveIndex: this.selectedMoveIndex,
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
    banner.querySelector('#demo-exit').addEventListener('click', () => this.exitDemo());
    this.demoBanner = banner;
  }

  removeDemoBanner() {
    this.demoBanner?.remove();
    this.demoBanner = null;
  }

  renderPreview() {
    if (!this.preview || !this.timeline) return;
    const { states, step, moves } = this.preview;
    const state = states[Math.min(step, states.length - 1)];
    const nextMove = step < moves.length ? moves[step] : null;
    const checkSquare = new Chess(state.fen).inCheck() ? kingSquareFromFen(state.fen) : null;
    const highlightLast = getSettings().highlightLastMove;
    this.board.setPosition(state.fen, {
      move: step > 0 ? state.lastMove : null,
      lastMove: state.lastMove && highlightLast ? { from: state.lastMove.from, to: state.lastMove.to } : null,
      check: checkSquare,
      animate: step > 0,
    });
    const arrows = [];
    if (nextMove) {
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
    this.moveCounter.textContent = t('analysis.demoStep', { step, total: moves.length });
    this.updatePlayButton();
  }

  toggleDemoPlayback() {
    if (!this.preview) return;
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

  exitDemo({ silent = false } = {}) {
    if (!this.preview) return;
    this.stopDemoPlayback();
    this.preview = null;
    this.removeDemoBanner();
    if (!silent) {
      this.renderAll();
      this.requestScene({ immediate: true });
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
    const games = listGames().slice(0, 3);
    this.recent.innerHTML = '';
    if (!games.length) return;
    const title = document.createElement('p');
    title.className = 'field-label';
    title.textContent = t('analysis.savedGames');
    this.recent.append(title);
    const list = document.createElement('div');
    list.className = 'mini-game-list';
    for (const record of games) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'mini-game';
      button.dataset.gameId = record.id;
      const result = resultLabelParts(record.result);
      button.innerHTML = `
        <div class="mini-game-top">
          <span class="mini-game-players">${escapeHtml(record.white || t('common.white'))} — ${escapeHtml(record.black || t('common.black'))}</span>
          <span class="result-badge">${result.text}</span>
        </div>
        <div class="mini-game-meta"><span>${moveCountLabel(record.moves ?? 0)}</span></div>
      `;
      this.recent.append(button);
    }
    this.recent.append(list);
  }

  /** Abre el editor visual para analizar una posición o jugar desde ella. */
  openBoardEditor() {
    const settings = getSettings();
    const fen = this.preview?.fen ?? this.timeline?.positions?.[this.currentIndex]?.fen ?? STANDARD_START_FEN;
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
        {
          label: `${icon('cpu')}${t('analysis.analyzeAll')}`,
          variant: 'btn-ghost',
          onClick: () => this.startFullAnalysis(),
        },
      );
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
