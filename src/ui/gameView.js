/**
 * @file src/ui/gameView.js
 * @summary Vista de partida local: tablero, relojes, motor, tutor, pistas, undo, guardado y resultado.
 * @requires Game, EngineClient, Analyst, ChessBoard, EvalBar, coach y sonido.
 * @usedBy App y HomeView.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { moveCountLabel, t } from '../core/i18n/index.js';
import { Game, isStandardStartFen, commentaryLevelRank, commentaryLevelLabel, normalizeCommentaryLevel } from '../core/game.js';
import { LEVELS, getLevel, getTimeControl } from '../core/levels.js';
import { TUTORS, getTutor } from '../core/tutors.js';
import { RIVALS, getRival, chooseRivalMove, getStandardLevelProfile } from '../core/rivals.js';
import {
  HUMAN_RIVAL_ID,
  chooseHumanMemoryMove,
  humanProfileForGame,
  humanRatingLabel,
  timePressureFactor,
} from '../core/humanRival.js';
import {
  detectOpening,
  openingDisplayName,
  openingIdea,
} from '../core/openings.js';
import { analyzeEndgame } from '../core/endgames.js';
import { describeMove } from '../core/coach.js';
import { buildHintExplanation } from '../core/hintExplanation.js';
import { buildHintWalkthrough, findKeyReplies } from '../core/hintWalkthrough.js';
import { findOpeningTransposition } from '../core/openingTranspositions.js';
import { buildSpokenMove, buildGameIntro, buildResultSpeech } from '../core/tutorSpeech.js';
import { classifyMove } from '../core/quality.js';
import { hasCustomGameTitle } from '../core/titles.js';
import { getSettings, updateSettings, pieceAssetName } from '../core/settings.js';
import { STANDARD_START_FEN } from '../core/startPositions.js';
import { enginePositionIssue, enginePositionErrorMessageKey } from '../core/positionSupport.js';
import { buildReport, formatAccuracy } from '../core/report.js';
import { buildAnalysisSnapshot } from '../core/analysisSnapshot.js';
import { GameAnalysisRunner, GAME_ANALYSIS_QUICK, GAME_ANALYSIS_REFINE } from '../core/gameAnalysisRunner.js';
import { moveThreatAnalysis } from '../core/narrationCues.js';
import { clearBoardNarrationCues, showBoardNarrationCues } from './narrationMarks.js';
import { createSpeechSync, findSpeechCueIndices } from './speechSync.js';
import { recordDiagnostic } from '../core/diagnostics.js';
import { copyText, escapeHtml, formatClock, formatDate, oppositeColor } from '../core/util.js';
import {
  confirmDialog,
  EvalBar,
  icon,
  promotionDialog,
  showModal,
  showToast,
} from './components.js';
import { ChessBoard } from './board.js';
import { GameBookPanel } from './gameBookPanel.js';
import { openBoardEditorDialog } from './boardEditorView.js';
import { InlineBoardEditor } from './inlineBoardEditor.js';
import { openMoveWalkthrough } from './moveWalkthroughPlayer.js';
import { prepareMoveExplanation } from './moveExplanation.js';
import { TutorAvatar } from './tutorAvatar.js';
import { drawEvaluationGraph } from './evalGraph.js';
import {
  applyBoardAppearance,
  endgameCard,
  evalTextFromAnalysis,
  renderCoachFeed,
  renderMoveList,
  renderPlayerBar,
} from './render.js';

const REASON_KEYS = {
  checkmate: 'reason.checkmate',
  resignation: 'reason.resignation',
  timeout: 'reason.timeout',
  stalemate: 'reason.stalemate',
  insufficient: 'reason.insufficient',
  repetition: 'reason.repetition',
  fifty: 'reason.fifty',
  draw: 'reason.draw',
  agreement: 'reason.agreement',
  abandonment: 'reason.abandonment',
  unknown: 'reason.unknown',
};

const hintSanKey = (san) => String(san ?? '').replace(/[+#]+$/, '');

const REASON_ICONS = {
  checkmate: 'target',
  resignation: 'flag',
  timeout: 'clock',
  stalemate: 'flag',
  insufficient: 'users',
  repetition: 'refresh',
  fifty: 'clock',
  draw: 'flag',
  agreement: 'flag',
  abandonment: 'flag',
  unknown: 'flag',
};

/**
 * Vista de partida local. Orquesta tablero, relojes, motor de juego, tutor, pistas,
 * undo, guardado y resultado. La instancia App la crea una vez y la activa/desactiva.
 */
export class GameView {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('screen-game');
    this.cacheElements();
    this.tutorAvatar = new TutorAvatar(document.getElementById('game-coach-avatar'));
    this.board = new ChessBoard(document.getElementById('game-board'), {
      fen: undefined,
      interactive: false,
      orientation: 'w',
      pieceSet: getSettings().pieceSet,
      onSelect: (square) => this.handleSelect(square),
      onMove: (move) => this.handleBoardMove(move),
    });
    this.evalBar = new EvalBar(document.getElementById('game-evalbar-slot'), { orientation: 'w' });
    this.game = null;
    this.streamVariationFen = null;
    this.inlineEditor = null;
    this.viewActive = false;
    this.engineBusy = false;
    this.engineThinkingDepth = 0;
    this.analysisEnabled = false;
    this.analystReady = false;
    this.currentAnalysis = null;
    this.analysisToken = 0;
    this.analysisRequestId = 0;
    this.annotated = new Set();
    this.adviceSeen = new Set();
    this.lastCommentaryLevel = null;
    this.searchToken = 0;
    this.timer = null;
    this.clockEls = {};
    this.arrows = [];
    this.resultHandled = false;
    this.analysisErrorShown = false;
    this.gameConfig = null;
    this.promotionOpen = false;
    this.activeTab = 'moves';
    this.bookPanel = new GameBookPanel(this);
    this.gameAnalyses = [];
    this.gameQualities = [];
    this.gameAnalysisRunner = new GameAnalysisRunner(() => this.app.ensureGameAnalyst());
    this.gameAnalysisPhase = 'idle';
    this.gameAnalysisProgress = { done: 0, total: 0 };
    this.narrationCueToken = 0;
    this.hintToken = 0;
    this.hintArrowToken = 0;
    this.hintArrowTimer = null;
    this.redoStack = [];
    this.historyAnimationToken = 0;
    this.lastHint = null;
    this.hintWalkthrough = null;
    this.walkthroughToken = 0;
    this.moveExplanation = null;
    this.moveExplanationLoading = false;
    this.moveExplanationToken = 0;
    this.gameAnalysisRunId = 0;
    this.finishedAnalysisTimer = null;
    this.loadedGame = false;
    this.analysisResizeObserver = new ResizeObserver(() => this.drawGameAnalysisGraph());
    if (this.analysisGraph?.parentElement) this.analysisResizeObserver.observe(this.analysisGraph.parentElement);
    this.bind();
    this.populateRivalSelect();
  }

  cacheElements() {
    this.modePill = document.getElementById('game-mode-pill');
    this.levelPill = document.getElementById('game-level-pill');
    this.timePill = document.getElementById('game-time-pill');
    this.titleEl = document.getElementById('game-title');
    this.subtitleEl = document.getElementById('game-subtitle');
    this.engineStatus = document.getElementById('game-engine-status');
    this.playerTop = document.getElementById('player-top');
    this.playerBottom = document.getElementById('player-bottom');
    this.moveList = document.getElementById('game-move-list');
    this.moveCount = document.getElementById('game-move-count');
    this.statusText = document.getElementById('game-status-text');
    this.statusFooter = this.statusText?.closest('.panel-footer');
    this.resultBanner = document.getElementById('game-result-banner');
    this.openingName = document.getElementById('game-opening-name');
    this.evalText = document.getElementById('game-eval-text');
    this.evalDepth = document.getElementById('game-eval-depth');
    this.turnChip = document.getElementById('game-turn-chip');
    this.coachFeed = document.getElementById('coach-feed');
    this.coachAvatarRow = document.getElementById('game-coach-avatar-row');
    this.coachAvatarName = document.getElementById('game-coach-avatar-name');
    this.coachAvatarVoice = document.getElementById('game-coach-avatar-voice');
    this.tutorAvatar = null;
    this.coachDot = document.getElementById('game-coach-dot');
    this.coachToggle = document.getElementById('btn-coach-toggle');
    this.showEvalToggle = document.getElementById('game-show-eval');
    this.commentarySelect = document.getElementById('game-commentary-level');
    this.narrationSelect = document.getElementById('game-narration-mode');
    this.rivalSelect = document.getElementById('game-rival-select');
    this.restartButton = document.getElementById('btn-game-restart');
    this.copyButton = document.getElementById('game-copy-btn');
    this.diamondBadge = document.getElementById('game-diamond-badge');
    this.diamondHelp = document.getElementById('game-diamond-help');
    this.tutorSelect = document.getElementById('game-tutor-select');
    this.undoButton = document.getElementById('btn-game-undo');
    this.redoButton = document.getElementById('btn-game-redo');
    this.hintButton = document.getElementById('btn-game-hint');
    this.hintExplainButton = document.getElementById('btn-game-hint-explain');
    this.explainMoveButton = document.getElementById('btn-game-explain-move');
    this.hintWalkthroughPanel = document.getElementById('game-hint-walkthrough');
    this.hintWalkthroughTitle = document.getElementById('hint-walkthrough-title');
    this.hintWalkthroughProgress = document.getElementById('hint-walkthrough-progress');
    this.hintWalkthroughCaption = document.getElementById('hint-walkthrough-caption');
    this.hintWalkthroughReturn = document.getElementById('btn-hint-walkthrough-return');
    this.sidePanel = document.getElementById('game-side-panel');
    this.saveButton = document.getElementById('btn-game-save');
    this.flipButton = document.getElementById('btn-game-flip');
    this.editorButton = document.getElementById('btn-game-editor');
    this.streamButton = document.getElementById('btn-game-stream');
    this.inlineTools = document.getElementById('game-inline-tools');
    this.inlineStreamHost = document.getElementById('game-inline-stream');
    this.inlineEditorHost = document.getElementById('game-inline-editor');
    this.tabButtons = [...this.root.querySelectorAll('[data-game-tab]')];
    this.tabPanels = [...this.root.querySelectorAll('[data-game-panel]')];
    this.analysisPanel = document.getElementById('game-analysis-panel');
    this.analysisGraph = document.getElementById('game-analysis-graph');
    this.analysisGraphEmpty = document.getElementById('game-analysis-graph-empty');
    this.analysisStatus = document.getElementById('game-analysis-status');
    this.analysisStats = document.getElementById('game-analysis-stats');
  }

  bind() {
    document.getElementById('game-back').addEventListener('click', () => this.app.navigateBack());
    document.getElementById('game-menu-btn').addEventListener('click', () => this.showGameMenu());
    this.copyButton?.addEventListener('click', () => this.copyGameText());
    this.undoButton.addEventListener('click', () => this.undo());
    this.redoButton?.addEventListener('click', () => this.redo());
    this.hintButton.addEventListener('click', () => this.showHint());
    this.hintExplainButton?.addEventListener('click', () => this.explainHint());
    this.explainMoveButton?.addEventListener('click', () => this.explainPlayedMove());
    this.hintWalkthroughReturn?.addEventListener('click', () => this.closeHintWalkthrough());
    this.saveButton?.addEventListener('click', () => this.showSaveDialog());
    this.flipButton.addEventListener('click', () => this.flipBoard());
    this.editorButton.addEventListener('click', () => this.handleEditorButton());
    this.streamButton.addEventListener('click', () => this.handleStreamButton());
    this.coachToggle?.addEventListener('click', () => this.toggleAnalysis());
    this.showEvalToggle?.addEventListener('change', () => {
      updateSettings({ showEval: this.showEvalToggle.checked });
      this.applyLiveOptions();
    });
    this.commentarySelect?.addEventListener('change', () => {
      updateSettings({ commentaryLevel: this.commentarySelect.value });
      this.applyLiveOptions({ depthChanged: true });
    });
    this.narrationSelect?.addEventListener('change', () => {
      const enabled = this.narrationSelect.value !== 'off';
      updateSettings({ speechEnabled: enabled });
      if (!enabled) this.app.speech?.cancel?.();
    });
    this.rivalSelect?.addEventListener('change', () => {
      this.changeRivalSelection(this.rivalSelect.value);
    });
    this.restartButton?.addEventListener('click', () => this.restartGame());
    this.tutorSelect.addEventListener('change', () => {
      if (!this.game) return;
      const tutor = getTutor(this.tutorSelect.value);
      this.game.tutorProfile = tutor.id;
      if (this.gameConfig) this.gameConfig.tutorId = tutor.id;
      this.regenerateCoachEntries();
      this.renderCoachPanel();
      this.app.saveSessionFor(this.game);
    });
    this.tabButtons.forEach((button) => {
      button.addEventListener('click', () => this.setTab(button.dataset.gameTab));
    });
    this.root.addEventListener('click', (event) => {
      const detail = event.target.closest('[data-action]');
      if (detail) this[detail.dataset.action]?.();
    });
    this.board.root.addEventListener('click', () => {
      if (this.hintWalkthrough) this.closeHintWalkthrough();
    });
  }

  async copyGameText() {
    if (!this.game) return;
    try {
      const copied = await copyText(this.game.toShareText({ commentaryLevel: getSettings().commentaryLevel }));
      if (!copied) throw new Error('copy-failed');
      showToast(t('game.copiedGameToast'), 'success', 4000);
    } catch {
      showToast(t('game.copyGameError'), 'error', 3200);
    }
  }

  openPasteGameDialog() {
    this.app.showImportPgnDialog({ sharedOnly: true });
  }

  async startNew(options = {}) {
    this.stopHintWalkthrough({ restore: false });
    this.closeMoveExplanation({ restore: false });
    this.redoStack = [];
    this.lastHint = null;
    this.app.speech?.cancel?.();
    this.app.speech?.recover?.();
    this.hintToken += 1;
    this.closeInlineEditor({ restore: false });
    const startFen = options.startFen ?? STANDARD_START_FEN;
    const chess960 = Boolean(options.chess960);
    const startIssue = enginePositionIssue(startFen);
    if (startIssue) {
      showToast(t(enginePositionErrorMessageKey(startIssue)), 'error', 6000);
      return false;
    }
    this.stopTimer();
    this.searchToken += 1;
    this.bookPanel.clear();
    this.analysisToken += 1;
    this.engineBusy = false;
    this.resultHandled = false;
    this.currentAnalysis = null;
    this.annotated = new Set();
    this.adviceSeen = new Set();
    this.arrows = [];
    this.analysisErrorShown = false;
    this.streamVariationFen = null;
    const color = options.color === 'b' ? 'b' : 'w';
    const timeControl = getTimeControl(options.timeControlId ?? 'none');
    const game = new Game({
      mode: options.mode === 'tutorial' ? 'tutorial' : 'engine',
      levelId: options.levelId ?? getSettings().preferredLevel,
      playerColor: color,
      tutorProfile: options.tutorId ?? getSettings().preferredTutor,
      rivalId: options.rivalId ?? getSettings().preferredRival ?? 'standard',
      commentaryLevel: getSettings().commentaryLevel || 'normal',
      timeControl,
      startFen,
      chess960,
      diamond: chess960 || isStandardStartFen(startFen),
      diamondLossReason: chess960 || isStandardStartFen(startFen) ? '' : 'customStart',
    });
    this.game = game;
    this.app.activeGame = game;
    recordDiagnostic('game_start', {
      rival: game.rivalId,
      level: game.levelId,
      chess960,
      timeControl: timeControl.id,
      playerColor: color,
    });
    this.lastCommentaryLevel = normalizeCommentaryLevel(getSettings().commentaryLevel || 'normal');
    this.orientation = color === 'b' ? 'b' : 'w';
    this.gameConfig = {
      mode: game.mode,
      color,
      levelId: game.levelId,
      timeControlId: timeControl.id,
      tutorId: game.tutorProfile,
      rivalId: game.rivalId,
      startFen,
      chess960,
    };
    this.analysisEnabled = this.needsAnalysis();
    this.loadedGame = false;
    this.resetGameAnalysis();
    this.coachDot.hidden = true;
    this.board.setOrientation(this.orientation, { animate: false });
    this.evalBar.setOrientation(this.orientation);
    this.board.clearSelection();
    this.board.setArrows([]);
    this.setTab('moves');
    this.renderAll({ animate: false });
    this.app.saveSessionFor(game);
    this.app.playSound('start');
    if (getSettings().speechEnabled) {
      const intro = buildGameIntro({
        mode: game.mode,
        playerColor: color,
        tutorId: game.tutorProfile,
        rivalId: game.rivalId,
        levelId: game.levelId,
        timeControl: game.timeControl,
        customStart: chess960 || startFen !== new Chess().fen(),
        chess960,
        commentaryLevel: getSettings().commentaryLevel,
      });
      if (intro) this.app.speak(intro, { silent: true });
    }
    await this.initializeEngine();
    if (this.viewActive) {
      // No se arranca el reloj hasta el primer movimiento; el intervalo queda a la espera.
      this.startTimer();
    }
    if (this.game.isEngineTurn) {
      await this.maybeEngineMove();
    } else {
      this.startAnalysisPipeline();
    }
  }

  async resume(record) {
    this.stopHintWalkthrough({ restore: false });
    this.redoStack = [];
    this.lastHint = null;
    this.app.speech?.cancel?.();
    this.app.speech?.recover?.();
    this.hintToken += 1;
    this.closeInlineEditor({ restore: false });
    this.stopTimer();
    this.searchToken += 1;
    this.bookPanel.clear();
    this.analysisToken += 1;
    this.engineBusy = false;
    this.resultHandled = Boolean(record.termination) || (record.result && record.result !== '*');
    this.currentAnalysis = null;
    this.annotated = new Set();
    this.adviceSeen = new Set();
    this.arrows = [];
    this.analysisErrorShown = false;
    this.streamVariationFen = null;
    const game = Game.fromPgn(record.pgn, {
      id: record.id,
      createdAt: record.createdAt,
      mode: record.mode === 'tutorial' ? 'tutorial' : 'engine',
      levelId: record.levelId ?? getSettings().preferredLevel,
      playerColor: record.playerColor ?? 'w',
      tutorProfile: record.tutorProfile ?? getSettings().preferredTutor,
      rivalId: record.rivalId ?? 'standard',
      commentaryMax: record.commentaryMax ?? record.commentaryLevel ?? 'normal',
      timeControl: record.timeControl,
      clocks: record.clocks,
      elapsed: record.elapsed,
      coachEntries: record.coachEntries,
      termination: record.termination,
      diamond: Boolean(record.diamond),
      diamondLossReason: record.diamondLossReason ?? (record.diamond ? '' : 'other'),
      chess960: record.chess960 ?? undefined,
      startFen: record.startFen,
    });
    game.title = hasCustomGameTitle(record) ? record.title : '';
    this.game = game;
    this.app.activeGame = game;
    recordDiagnostic('game_resume', {
      rival: game.rivalId,
      level: game.levelId,
      ply: game.ply,
      timeControl: game.timeControl.id,
    });
    this.lastCommentaryLevel = normalizeCommentaryLevel(getSettings().commentaryLevel || 'normal');
    this.orientation = game.playerColor === 'b' ? 'b' : 'w';
    this.gameConfig = {
      mode: game.mode,
      color: game.playerColor,
      levelId: game.levelId,
      timeControlId: game.timeControl.id,
      tutorId: game.tutorProfile,
      rivalId: game.rivalId,
      startFen: record.startFen || game.startFen || game.getHeaders?.().FEN || STANDARD_START_FEN,
      chess960: Boolean(game.chess960),
    };
    this.analysisEnabled = this.needsAnalysis();
    this.loadedGame = true;
    this.resetGameAnalysis();
    this.coachDot.hidden = true;
    this.board.setOrientation(this.orientation, { animate: false });
    this.evalBar.setOrientation(this.orientation);
    this.ensureCoachEntries();
    this.renderAll({ animate: false });
    this.app.saveSessionFor(game);
    if (this.analysisEnabled && game.ply > 0) this.startBackgroundGameAnalysis();
    await this.initializeEngine();
    if (this.viewActive) {
      this.game.resumeClock();
      this.startTimer();
    }
    if (this.game.isEngineTurn) {
      await this.maybeEngineMove();
    } else if (!this.game.isOver) {
      this.startAnalysisPipeline();
    }
    if (this.game.isOver) {
      this.setEngineStatus('ready');
    }
  }

  activate() {
    this.viewActive = true;
    if (!this.game) return;
    this.analysisEnabled = this.needsAnalysis();
    this.syncLiveOptions();
    this.game.resumeClock();
    this.startTimer();
    this.renderAll({ animate: false });
    this.renderClocks();
    if (this.activeTab === 'book') this.bookPanel.load();
    if (this.game.isEngineTurn && this.engineBusy === false) this.maybeEngineMove();
    else if (!this.game.isOver) this.startAnalysisPipeline({ annotateLast: false });
    if (this.loadedGame && this.analysisEnabled && this.game.ply > 0 && this.gameAnalysisPhase === 'idle') {
      this.startBackgroundGameAnalysis();
    }
  }

  deactivate() {
    this.stopHintWalkthrough({ restore: false });
    this.closeMoveExplanation({ restore: false });
    this.app.speech?.cancel?.();
    this.hintToken += 1;
    this.clearNarrationBoardCues();
    this.closeInlineEditor({ restore: false });
    if (this.game?.isOver) this.saveFinishedGameAnalysis();
    this.viewActive = false;
    this.stopTimer();
    this.bookPanel.cancel();
    this.stopBackgroundGameAnalysis();
    if (this.game) {
      this.game.pauseClock();
      this.app.flushSession();
    }
    this.searchToken += 1;
    this.analysisToken += 1;
    this.engineBusy = false;
    this.playEngine?.cancelActive?.();
  }

  handleVisibility(visible) {
    if (!this.viewActive || !this.game) return;
    if (visible) {
      this.app.speech?.recover?.();
      if (this.hintWalkthrough) {
        this.renderClocks();
        return;
      }
      this.game.resumeClock();
      this.startTimer();
      this.renderClocks();
    } else {
      this.game.pauseClock();
      this.stopTimer();
      this.app.flushSession();
    }
  }

  async initializeEngine() {
    this.setEngineStatus('loading');
    try {
      const engine = await this.app.ensurePlayEngine();
      this.playEngine = engine;
      await engine.setOption('UCI_Chess960', this.game?.chess960 ? 'true' : 'false');
      await engine.newGame();
      this.setEngineStatus('ready');
      if (this.game?.isEngineTurn && this.viewActive) await this.maybeEngineMove();
    } catch (error) {
      console.error(error);
      this.setEngineStatus('error');
      showToast(t('game.engineErrorText'), 'error', 6000);
    }
  }

  setEngineStatus(state, { depth = null } = {}) {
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
      depthEl.textContent = depth ? t('game.depthBadge', { depth }) : t('common.thinking');
    } else if (state === 'error') {
      dot.classList.add('is-error');
      text.textContent = t('game.engineOffline');
      depthEl.textContent = '';
    } else {
      text.textContent = t('game.stockfishBadge');
      depthEl.textContent = '';
    }
  }

  setTab(tab) {
    if (tab === 'book' && this.game && this.activeTab !== 'book') this.breakDiamond('book');
    this.activeTab = tab;
    this.tabButtons.forEach((button) => {
      const active = button.dataset.gameTab === tab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    this.tabPanels.forEach((panel) => {
      const active = panel.dataset.gamePanel === tab;
      panel.hidden = !active;
      panel.classList.toggle('is-active', active);
    });
    if (tab === 'coach') this.coachDot.hidden = true;
    if (tab === 'book') this.bookPanel.load();
    else this.bookPanel.cancel();
  }

  handleSelect(square) {
    if (!this.game || !this.game.isHumanTurn || this.game.isOver || this.promotionOpen || this.hintWalkthrough) return;
    const moves = this.game.legalMovesFrom(square);
    this.board.setLegalMoves(moves);
  }

  async handleBoardMove(payload) {
    if (!this.game || !this.game.isHumanTurn || this.game.isOver || this.promotionOpen || this.hintWalkthrough) return;
    let promotion = payload.promotion;
    if (payload.needsPromotion) {
      this.promotionOpen = true;
      this.board.setInteractive(false);
      const choice = await promotionDialog(this.game.playerColor, getSettings().pieceSet);
      this.promotionOpen = false;
      this.board.setInteractive(true);
      if (!choice) {
        this.renderBoard({ animate: false });
        return;
      }
      promotion = choice;
    }
    const move = this.game.move({ from: payload.from, to: payload.to, promotion });
    if (!move) {
      this.app.playSound('illegal');
      return;
    }
    this.arrows = [];
    this.board.setArrows([]);
    this.afterMove(move, { byEngine: false });
  }

  afterMove(move, { byEngine }) {
    if (!this.game) return;
    if (this.hintWalkthrough) this.stopHintWalkthrough({ restore: false });
    this.redoStack = [];
    this.lastHint = null;
    this.hintToken += 1;
    // Cualquier jugada nueva invalida la locución anterior: se corta de inmediato.
    this.app.speech?.cancel?.();
    this.clearNarrationBoardCues();
    this.ensureGameAnalysisArrays();
    const check = this.game.inCheck();
    const over = this.game.isOver;
    if (over) this.app.playSound('gameEnd');
    else if (move.promotion) this.app.playSound('promote');
    else if (check) this.app.playSound('check');
    else if (move.captured) this.app.playSound('capture');
    else if (move.flags.includes('k') || move.flags.includes('q')) this.app.playSound('castle');
    else this.app.playSound('move');

    this.currentAnalysis = this.app.getAnalystCached(this.game.fen, Boolean(this.game.chess960));
    if (this.currentAnalysis) this.storeGameAnalysis(this.game.ply, this.currentAnalysis);
    recordDiagnostic('move', {
      san: move.san,
      ply: this.game.ply,
      color: move.color,
      byEngine: Boolean(byEngine),
      rival: this.game.rivalId,
      level: this.game.levelId,
      over,
    });
    this.generateCoachEntry(this.game.ply - 1, move);
    this.renderAll({ animate: true, lastMove: move });
    this.app.saveSessionFor(this.game);
    if (this.analysisEnabled && this.game.ply > 0) this.startBackgroundGameAnalysis({ restart: true });
    if (this.activeTab !== 'coach') this.coachDot.hidden = false;
    if (this.activeTab === 'book' && !over) this.bookPanel.load();

    if (over) {
      this.handleGameOver();
      return;
    }
    if (this.game.isEngineTurn) {
      this.maybeEngineMove();
    } else {
      this.startAnalysisPipeline({ annotateLast: false });
    }
    if (this.analysisEnabled && this.shouldAnnotate()) this.annotateMove(this.game.ply - 1);
  }

  generateCoachEntry(ply, move) {
    if (!this.game || !this.commentaryEnabled()) return;
    const opening = this.game.chess960 ? null : detectOpening(this.game.chess.history().slice(0, ply + 1));
    const existing = this.game.getCoachEntry(ply);
    const quality = existing?.quality ?? null;
    const beforeAnalysis = this.app.getAnalystCached(move.before, Boolean(this.game?.chess960));
    const previousOpening = this.game.chess960 || ply === 0 ? null : detectOpening(this.game.chess.history().slice(0, ply));
    const transposition = this.game.chess960
      ? null
      : findOpeningTransposition(this.game.chess.history().slice(0, ply + 1), move.after, { previousOpening });
    const text = describeMove({
      move,
      fenBefore: move.before,
      fenAfter: move.after,
      ply,
      quality,
      beforeAnalysis,
      opening,
      previousOpening,
      transposition,
      commentaryLevel: getSettings().commentaryLevel,
      playerColor: this.game.playerColor,
      tutorId: this.game.tutorProfile,
      suppressOpeningThreats: true,
    });
    const willAnnotate = this.analysisEnabled && this.shouldAnnotate() && !this.game.isOver;
    const finalText = willAnnotate ? text : this.dedupeAdvice(text);
    this.game.setCoachEntry(ply, { san: move.san, color: move.color, text: finalText, quality });
    if (this.viewActive && this.commentaryEnabled() && getSettings().speechEnabled && !willAnnotate && this.shouldNarrateMove(move)) {
      this.speakWithBoardCues(
        this.spokenComment(move, ply, quality, opening, previousOpening, finalText, beforeAnalysis),
        { move, fenAfter: move.after, coachText: finalText, silent: true },
      );
    }
  }

  speakWithBoardCues(text, { move = null, fenAfter = null, coachText = text, force = false, silent = true } = {}) {
    const boardMatches = Boolean(this.board && this.game && move && move.after && this.game.fen === move.after);
    if (boardMatches) {
      const token = ++this.narrationCueToken;
      const show = () => {
        if (token !== this.narrationCueToken || this.game?.fen !== move.after) return;
        const threatsLevel = normalizeCommentaryLevel(getSettings().commentaryLevel || 'normal') === 'threats';
        const threatSquares = threatsLevel
          ? moveThreatAnalysis({ move, fenBefore: move.before, fenAfter: fenAfter ?? move.after }).all.map((item) => item.square)
          : [];
        showBoardNarrationCues(this.board, {
          text: coachText,
          move,
          fenAfter,
          alternatives: [],
          threatSquares,
        });
      };
      queueMicrotask(show);
      const speaking = this.app.speak(text, { force, silent });
      Promise.resolve(speaking).finally(() => {
        if (token !== this.narrationCueToken) return;
        queueMicrotask(() => {
          if (token === this.narrationCueToken) this.syncPersistentThreatMarks();
        });
      });
      return speaking;
    }
    return this.app.speak(text, { force, silent });
  }

  clearNarrationBoardCues() {
    this.narrationCueToken += 1;
    clearBoardNarrationCues(this.board);
  }

  persistentThreatSquares() {
    if (!this.game || normalizeCommentaryLevel(getSettings().commentaryLevel || 'normal') !== 'threats') return [];
    const move = this.game.lastMove;
    if (!move?.before || !move?.after) return [];
    return moveThreatAnalysis({ move, fenBefore: move.before, fenAfter: move.after }).all.map((item) => item.square);
  }

  syncPersistentThreatMarks() {
    if (!this.board) return;
    if (this.streamVariationFen || this.inlineEditor) {
      this.board.setThreatSquares([]);
      return;
    }
    this.board.setThreatSquares(this.persistentThreatSquares());
  }

  /** Lee en voz alta una entrada del tutor anunciando siempre la jugada antes del comentario. */
  speakCoachEntry(entry, fallbackText = null) {
    const text = entry?.text ?? fallbackText ?? '';
    if (!entry) {
      if (text) this.app.speak(text, { force: true });
      return;
    }
    const game = this.game;
    const ply = Number.isInteger(entry.ply) ? entry.ply : -1;
    const move = game && ply >= 0 ? game.moveLog[ply] ?? null : null;
    if (!game || (!move && !entry.san)) {
      if (text) this.app.speak(text, { force: true });
      return;
    }
    const history = game.chess.history();
    const previous = ply > 0 ? game.moveLog[ply - 1] ?? null : null;
    const playerColor = game.playerColor;
    const opening = game.chess960 || ply < 0 ? null : detectOpening(history.slice(0, ply + 1));
    const previousOpening = game.chess960 || ply === 0 ? null : detectOpening(history.slice(0, ply));
    const spoken = buildSpokenMove({
      san: entry.san ?? move.san,
      previousSan: previous?.san ?? null,
      previousIsPlayer: previous ? previous.color === playerColor : false,
      isPlayer: playerColor == null || (move?.color ?? entry.color) === playerColor,
      quality: entry.quality ?? null,
      opening,
      previousOpening,
      commentaryLevel: getSettings().commentaryLevel,
      coachText: text,
      move,
    });
    this.speakWithBoardCues(spoken, { move, fenAfter: move?.after ?? null, coachText: text, force: true, silent: false });
  }

  spokenComment(move, ply, quality, opening, previousOpening, coachText, beforeAnalysis = null) {
    if (!this.game) return coachText;
    const previous = this.game.moveLog[ply - 1] ?? null;
    const playerColor = this.game.playerColor;
    return buildSpokenMove({
      san: move.san,
      previousSan: previous?.san ?? null,
      previousIsPlayer: previous ? previous.color === playerColor : false,
      isPlayer: playerColor == null || move.color === playerColor,
      quality,
      opening,
      previousOpening,
      commentaryLevel: getSettings().commentaryLevel,
      coachText,
      move,
      beforeAnalysis,
    });
  }

  dedupeAdvice(text) {
    if (!text) return text;
    const keys = [
      'coach.tutorOpeningOut',
      'coach.tutorOpeningDevelop',
      'coach.tutorTacticalDefault',
      'coach.tutorTacticalOpponent',
      'coach.tutorTacticalOwn',
      'coach.tutorPositionalKing',
      'coach.tutorPositionalDevelop',
      'coach.tutorPositionalCenter',
    ];
    let result = text;
    for (const key of keys) {
      const phrase = t(key);
      if (!phrase || !result.includes(phrase)) continue;
      if (this.adviceSeen.has(phrase)) result = result.replace(phrase, ' ');
      else this.adviceSeen.add(phrase);
    }
    return result.replace(/\s+/g, ' ').trim();
  }

  shouldNarrateMove(move) {
    if (!this.game || !move || !this.commentaryEnabled()) return false;
    return move.color !== this.game.playerColor || Boolean(getSettings().narratePlayerMoves);
  }

  ensureCoachEntries() {
    if (!this.game) return;
    const comments = new Map(
      this.game.chess.getComments().map((item) => [item.fen, item.comment]),
    );
    const historySan = this.game.chess.history();
    this.game.moveLog.forEach((move, index) => {
      const existing = this.game.getCoachEntry(index);
      if (existing?.text) {
        if (existing.quality) this.annotated.add(index);
        return;
      }
      const quality = existing?.quality ?? null;
      const opening = this.game.chess960 ? null : detectOpening(historySan.slice(0, index + 1));
      const text =
        comments.get(move.after) ||
        describeMove({
          move,
          fenBefore: move.before,
          fenAfter: move.after,
          ply: index,
          quality,
          beforeAnalysis: this.app.getAnalystCached(move.before, Boolean(this.game?.chess960)),
          opening,
          previousOpening: this.game.chess960 || index === 0 ? null : detectOpening(historySan.slice(0, index)),
          commentaryLevel: getSettings().commentaryLevel,
          playerColor: this.game.playerColor,
          tutorId: this.game.tutorProfile,
          suppressOpeningThreats: true,
        });
      this.game.setCoachEntry(index, { san: move.san, color: move.color, text, quality });
      if (quality) this.annotated.add(index);
    });
  }

  startAnalysisPipeline({ annotateLast = true } = {}) {
    if (!this.analysisEnabled || !this.game || this.game.isOver) {
      this.updateEvalDisplay();
      return;
    }
    this.ensureAnalyst()
      .then(() => {
        if (!this.game || !this.analysisEnabled) return;
        this.requestCurrentAnalysis(this.game.fen);
        if (annotateLast && this.game.ply > 0 && this.shouldAnnotate()) this.annotateMove(this.game.ply - 1);
      })
      .catch(() => {});
  }

  async ensureAnalyst() {
    if (this.analystReady) return this.app.analyst;
    try {
      const analyst = await this.app.ensureAnalyst();
      this.analystReady = true;
      return analyst;
    } catch (error) {
      console.error(error);
      if (!this.analysisErrorShown) {
        this.analysisErrorShown = true;
        showToast(t('toast.engineError'), 'error', 5000);
      }
      this.analysisEnabled = false;
      this.updateCoachToggle();
      throw error;
    }
  }

  async requestCurrentAnalysis(fen = this.game?.fen) {
    if (!fen || !this.analysisEnabled) return null;
    const cached = this.app.getAnalystCached(fen, Boolean(this.game?.chess960));
    if (cached) {
      if (this.game?.fen === fen) this.applyCurrentAnalysis(cached);
      return cached;
    }
    const requestId = ++this.analysisRequestId;
    try {
      const analyst = await this.ensureAnalyst();
      const analysis = await analyst.analyze(fen, {
        profile: 'game',
        priority: 9,
        chess960: Boolean(this.game?.chess960),
        onUpdate: (partial) => {
          if (requestId === this.analysisRequestId && this.game?.fen === fen) {
            this.applyCurrentAnalysis(partial);
          }
        },
      });
      if (this.game?.fen === fen) this.applyCurrentAnalysis(analysis);
      else this.storeGameAnalysisByFen(fen, analysis);
      return analysis;
    } catch {
      return null;
    }
  }

  applyCurrentAnalysis(analysis) {
    this.currentAnalysis = analysis;
    if (this.game && analysis?.fen === this.game.fen) this.storeGameAnalysis(this.game.ply, analysis);
    this.updateEvalDisplay();
  }

  updateEvalDisplay() {
    if (!this.game) return;
    if (!getSettings().showEval) {
      this.evalBar.setAnalysis(null);
      this.evalText.textContent = '—';
      this.evalDepth.textContent = '';
      return;
    }
    const analysis = this.currentAnalysis ?? this.app.getAnalystCached(this.game.fen, Boolean(this.game.chess960));
    if (!analysis) {
      this.evalBar.setAnalysis(null);
      this.evalText.textContent = '—';
      this.evalDepth.textContent = t('game.analyzing');
      return;
    }
    this.evalBar.setAnalysis(analysis);
    this.evalText.textContent = evalTextFromAnalysis(analysis);
    this.evalDepth.textContent = t('game.depthBadge', { depth: analysis.depth });
  }

  commentaryEnabled() {
    return (getSettings().commentaryLevel || 'normal') !== 'off';
  }

  needsAnalysis() {
    return Boolean(getSettings().showEval) || this.commentaryEnabled();
  }

  syncLiveOptions() {
    const settings = getSettings();
    if (this.showEvalToggle) this.showEvalToggle.checked = Boolean(settings.showEval);
    if (this.commentarySelect) this.commentarySelect.value = settings.commentaryLevel || 'normal';
    if (this.narrationSelect) this.narrationSelect.value = settings.speechEnabled ? 'full' : 'off';
    if (this.rivalSelect && this.game) {
      this.rivalSelect.value = this.rivalSelectValue();
    }
    const streamLabel = t(settings.expandedGameTools ? 'stream.openButton' : 'stream.compactTitle');
    const streamSpan = this.streamButton?.querySelector('span');
    if (streamSpan) streamSpan.textContent = streamLabel;
    this.streamButton?.setAttribute('title', streamLabel);
  }

  /** Aplica en caliente los cambios de evaluación y profundidad de comentarios. */
  applyLiveOptions({ depthChanged = false } = {}) {
    if (!this.game) return;
    const level = normalizeCommentaryLevel(getSettings().commentaryLevel || 'normal');
    const previousLevel = this.lastCommentaryLevel;
    const levelChanged = previousLevel !== null && previousLevel !== level;
    this.lastCommentaryLevel = level;
    if (levelChanged && !this.game.isOver) {
      if (commentaryLevelRank(level) > commentaryLevelRank(previousLevel)) {
        this.game.noteCommentaryLevel(level);
        this.breakDiamond('commentary');
      } else {
        this.game.noteCommentaryLevel(level);
      }
    }
    const wasEnabled = this.analysisEnabled;
    this.analysisEnabled = this.needsAnalysis();
    this.syncLiveOptions();
    const commentary = this.commentaryEnabled();
    const commentsStarted = levelChanged && previousLevel === 'off' && commentary;
    if (commentary && (depthChanged || levelChanged)) this.regenerateCoachEntries();
    this.syncPersistentThreatMarks();
    this.updateEvalDisplay();
    this.updateCoachToggle();
    this.renderCoachPanel();
    if (this.analysisEnabled && (!wasEnabled || depthChanged || levelChanged)) {
      this.startAnalysisPipeline({ annotateLast: commentsStarted });
      if (commentary && this.game.ply > 0 && commentsStarted) this.annotateMove(this.game.ply - 1);
    } else if (!this.analysisEnabled) {
      this.currentAnalysis = null;
      this.updateEvalDisplay();
    }
    this.handleGameAnalysisState();
    this.renderGameAnalysis();
  }

  shouldAnnotate() {
    return this.commentaryEnabled();
  }

  async annotateMove(ply) {
    if (!this.game || !this.analysisEnabled || !this.shouldAnnotate() || this.annotated.has(ply)) return;
    const gameRef = this.game;
    const move = gameRef.moveLog[ply];
    if (!move) return;
    this.annotated.add(ply);
    try {
      const analyst = await this.ensureAnalyst();
      const [before, after] = await Promise.all([
        analyst.analyze(move.before, { profile: 'game', priority: 6, chess960: Boolean(gameRef.chess960) }),
        analyst.analyze(move.after, { profile: 'game', priority: 6, chess960: Boolean(gameRef.chess960) }),
      ]);
      if (this.game !== gameRef) return;
      this.storeGameAnalysis(ply, before);
      this.storeGameAnalysis(ply + 1, after);
      const quality = classifyMove({
        before,
        after,
        move,
        fenBefore: move.before,
        fenAfter: move.after,
      });
      if (!quality) {
        this.annotated.delete(ply);
        this.speakCoachFallback(gameRef, ply, move);
        return;
      }
      const historySan = gameRef.chess.history();
      const opening = gameRef.chess960 ? null : detectOpening(historySan.slice(0, ply + 1));
      const previousOpening = gameRef.chess960 || ply === 0 ? null : detectOpening(historySan.slice(0, ply));
      const transposition = gameRef.chess960
        ? null
        : findOpeningTransposition(historySan.slice(0, ply + 1), move.after, { previousOpening });
      const text = describeMove({
        move,
        fenBefore: move.before,
        fenAfter: move.after,
        ply,
        quality,
        beforeAnalysis: before,
        opening,
        previousOpening,
        transposition,
        commentaryLevel: getSettings().commentaryLevel,
        playerColor: gameRef.playerColor,
        tutorId: gameRef.tutorProfile,
        suppressOpeningThreats: true,
      });
      const finalText = this.dedupeAdvice(text);
      gameRef.setCoachEntry(ply, {
        san: move.san,
        color: move.color,
        text: finalText,
        quality,
        bestSan: quality.bestSan,
      });
      this.renderMoveList();
      this.renderCoachPanel();
      if (this.activeTab !== 'coach') this.coachDot.hidden = false;
      this.app.saveSessionFor(gameRef);
      if (gameRef === this.game && ply === gameRef.ply - 1) {
        this.board.showQualityBadge(move.to, quality);
      }
      if (
        this.viewActive
        && this.game === gameRef
        && ply === gameRef.ply - 1
        && gameRef.fen === move.after
        && getSettings().speechEnabled
        && this.shouldNarrateMove(move)
      ) {
        this.speakWithBoardCues(
          this.spokenComment(move, ply, quality, opening, previousOpening, finalText, before),
          { move, fenAfter: move.after, coachText: finalText, silent: true },
        );
      }
    } catch {
      this.annotated.delete(ply);
      const moveAgain = this.game?.moveLog?.[ply];
      if (moveAgain) this.speakCoachFallback(this.game, ply, moveAgain);
    }
  }

  speakCoachFallback(gameRef, ply, move) {
    if (!this.viewActive || !getSettings().speechEnabled || !this.shouldNarrateMove(move)) return;
    if (gameRef !== this.game || ply !== gameRef.ply - 1 || gameRef.fen !== move.after) return;
    const entry = gameRef.getCoachEntry(ply);
    const raw = entry?.text;
    const text = this.dedupeAdvice(raw) ?? '';
    const opening = gameRef.chess960 ? null : detectOpening(gameRef.chess.history().slice(0, ply + 1));
    const previous = this.game.moveLog[ply - 1] ?? null;
    const playerColor = this.game.playerColor;
    const spoken = buildSpokenMove({
      san: move.san,
      previousSan: previous?.san ?? null,
      previousIsPlayer: previous ? previous.color === playerColor : false,
      isPlayer: playerColor == null || move.color === playerColor,
      quality: entry?.quality ?? null,
      opening,
      commentaryLevel: getSettings().commentaryLevel,
      coachText: text,
      move,
    });
    this.speakWithBoardCues(spoken, { move, fenAfter: move.after, coachText: text, silent: true });
  }

  async maybeEngineMove() {
    if (!this.game || !this.game.isEngineTurn || this.game.isOver || this.engineBusy) return;
    if (!this.viewActive && !this.game) return;
    const issue = enginePositionIssue(this.game.fen);
    if (issue) {
      this.setEngineStatus('error');
      showToast(t(enginePositionErrorMessageKey(issue)), 'error', 6000);
      return;
    }
    const token = ++this.searchToken;
    this.engineBusy = true;
    const startedAt = performance.now();
    recordDiagnostic('engine_move_start', { rival: this.game.rivalId, level: this.game.levelId, ply: this.game.ply });
    this.arrows = [];
    this.board.setArrows([]);
    this.setEngineStatus('thinking');
    const level = getLevel(this.game.levelId);
    try {
      const engine = this.playEngine?.ready ? this.playEngine : await this.app.ensurePlayEngine();
      this.playEngine = engine;
      if (token !== this.searchToken || !this.game?.isEngineTurn) return;
      const rival = getRival(this.game.rivalId);
      const humanRival = rival.id !== 'standard';
      const standardProfile = humanRival ? null : getStandardLevelProfile(this.game.levelId);
      const profile = humanRival ? humanProfileForGame(rival, this.game.levelId) : standardProfile;
      if (humanRival && !this.game.chess960) {
        const memoryMove = await chooseHumanMemoryMove({
          fen: this.game.fen,
          profile,
          ply: this.game.ply,
          timeControlId: this.game.timeControl.id,
        });
        if (token !== this.searchToken || !this.game?.isEngineTurn) return;
        if (memoryMove) {
          const applied = this.game.move({
            from: memoryMove.from,
            to: memoryMove.to,
            promotion: memoryMove.promotion,
          });
          if (applied) {
            recordDiagnostic('engine_move_done', {
              source: memoryMove.source ?? 'memory',
              san: applied.san,
              ms: Math.round(performance.now() - startedAt),
            });
            this.setEngineStatus('ready');
            this.afterMove(applied, { byEngine: true });
            return;
          }
        }
      }
      const searchConfig = profile
        ? { depth: profile.depth, movetime: profile.movetime, multipv: profile.multipv, skill: 20 }
        : { depth: null, movetime: level.movetime, multipv: 1, skill: level.skill };
      const history = this.game.engineHistory();
      const result = await engine.search({
        fen: history.fen,
        moves: history.moves,
        ...searchConfig,
        chess960: Boolean(this.game.chess960),
        timeout: 60000,
        onInfo: (info) => {
          if (token !== this.searchToken) return;
          this.engineThinkingDepth = info.depth ?? 0;
          this.setEngineStatus('thinking', { depth: info.depth });
        },
      });
      if (token !== this.searchToken || !this.game || this.game.isOver || !this.game.isEngineTurn) return;
      let chosenMove = result.move;
      if (profile) {
        const timed = this.game.timeControl.initial != null;
        const timePressure = timed
          ? timePressureFactor(this.game.clocks[this.game.turn], this.game.timeControl.initial)
          : 0;
        const chosen = chooseRivalMove({ lines: result.lines, fen: this.game.fen, profile, timePressure });
        if (chosen) chosenMove = { from: chosen.from, to: chosen.to, promotion: chosen.promotion };
      }
      if (!chosenMove) throw new Error('El motor no devolvió una jugada');
      const applied = this.game.move(chosenMove);
      if (applied) {
        recordDiagnostic('engine_move_done', {
          source: humanRival ? 'stockfish-human' : (standardProfile ? 'stockfish-contextual' : 'stockfish'),
          san: applied.san,
          ms: Math.round(performance.now() - startedAt),
        });
        this.setEngineStatus('ready');
        this.afterMove(applied, { byEngine: true });
      }
    } catch (error) {
      console.error(error);
      recordDiagnostic('engine_move_error', { message: error?.message ?? String(error) });
      if (token === this.searchToken) {
        this.setEngineStatus('error');
        const message = error?.code === 'unsupported-position'
          ? t(enginePositionErrorMessageKey(error.issue))
          : t('game.engineErrorText');
        showToast(message, 'error', 6000);
      }
    } finally {
      if (token === this.searchToken) this.engineBusy = false;
    }
  }

  clearHintAlternativeArrow() {
    this.hintArrowToken += 1;
    if (this.hintArrowTimer) window.clearTimeout(this.hintArrowTimer);
    this.hintArrowTimer = null;
    this.board?.setNarrationArrows?.([]);
  }

  showHintAlternativeArrow(alternative) {
    const move = alternative?.move;
    if (!move?.from || !move?.to) return;
    const token = this.hintArrowToken;
    if (this.hintArrowTimer) window.clearTimeout(this.hintArrowTimer);
    this.board.setNarrationArrows([{ from: move.from, to: move.to }]);
    this.hintArrowTimer = window.setTimeout(() => {
      this.hintArrowTimer = null;
      if (token === this.hintArrowToken) this.board?.setNarrationArrows?.([]);
    }, 500);
  }

  speakHintWithAlternativeArrows(hint, token, fen, tracker = null) {
    if (!hint?.speech) return;
    const markSpoken = () => {
      if (tracker && token === this.hintToken && this.viewActive && this.game?.fen === fen) {
        tracker.hintSpoken = true;
      }
    };
    const alternatives = (hint.alternatives ?? []).filter((item) => item?.move?.from && item?.move?.to);
    if (!alternatives.length) {
      this.app.speak(hint.speech, { force: true, silent: true, onStart: markSpoken });
      return;
    }
    const cues = findSpeechCueIndices(hint.speech, alternatives.map((item) => item.moveName));
    const sync = createSpeechSync(this.app, hint.speech, {
      enabled: true,
      speakOptions: { force: true },
      onStart: markSpoken,
    });
    const run = async () => {
      for (let index = 0; index < alternatives.length; index += 1) {
        const cue = cues[index];
        if (!Number.isFinite(cue)) continue;
        await sync.waitForCue(cue);
        if (
          token !== this.hintToken
          || !this.viewActive
          || this.game?.fen !== fen
          || !sync.state.started
          || sync.state.result === false
        ) return;
        tracker?.mentionedAlternatives?.add(hintSanKey(alternatives[index].san));
        this.showHintAlternativeArrow(alternatives[index]);
      }
    };
    run().catch(() => {});
  }

  async showHint() {
    if (!this.game || this.game.isOver || !this.game.isHumanTurn || this.hintWalkthrough) return;
    recordDiagnostic('hint_start', { ply: this.game.ply, rival: this.game.rivalId, level: this.game.levelId });
    this.breakDiamond('hint');
    this.clearHintAlternativeArrow();
    this.lastHint = null;
    this.updateButtons();
    const token = ++this.hintToken;
    const gameRef = this.game;
    const fen = gameRef.fen;
    this.hintButton.disabled = true;
    showToast(t('game.hintSearching'), 'info', 1600);
    try {
      const analyst = await this.ensureAnalyst();
      const history = gameRef.engineHistory();
      const analysis = await analyst.analyze(fen, {
        profile: 'game',
        priority: 12,
        chess960: Boolean(gameRef.chess960),
        history: history.moves.length ? history : null,
      });
      if (
        token !== this.hintToken
        || this.game !== gameRef
        || !this.game
        || this.game.isOver
        || this.game.fen !== fen
        || !this.game.isHumanTurn
        || !this.viewActive
      ) return;
      if (analysis.bestMove) {
        recordDiagnostic('hint_done', { ply: gameRef.ply, depth: analysis.depth ?? null, bestSan: analysis.bestSan ?? '' });
        this.arrows = [
          {
            from: analysis.bestMove.from,
            to: analysis.bestMove.to,
            color: 'rgba(224, 177, 92, .92)',
            width: 0.18,
          },
        ];
        this.board.setArrows(this.arrows);
        const san = analysis.bestSan ?? analysis.bestMove.from + analysis.bestMove.to;
        const hint = buildHintExplanation({ analysis, fen });
        const tracker = {
          analysis,
          hint,
          fen,
          game: gameRef,
          hintSpoken: false,
          mentionedAlternatives: new Set(),
        };
        this.lastHint = tracker;
        showToast(t('game.hintText', { san: hint?.san ?? san }), 'success', 3000);
        this.speakHintWithAlternativeArrows(hint, token, fen, tracker);
      } else {
        this.lastHint = null;
        showToast(t('game.hintUnavailable'), 'info');
      }
    } catch (error) {
      recordDiagnostic('hint_error', { message: error?.message ?? String(error) });
      if (token === this.hintToken && this.viewActive) showToast(t('game.hintUnavailable'), 'info');
    } finally {
      if (token === this.hintToken) this.updateButtons();
    }
  }

  checkSquareForFen(fen) {
    try {
      const chess = new Chess(fen);
      if (!chess.inCheck()) return null;
      const color = chess.turn();
      for (const row of chess.board()) {
        for (const cell of row) {
          if (cell?.type === 'k' && cell.color === color) return cell.square;
        }
      }
    } catch {
    }
    return null;
  }

  captureRedoSnapshot() {
    return {
      coachEntries: (this.game?.coachEntries ?? []).map((entry) => ({ ...entry })),
      annotated: new Set(this.annotated),
      gameAnalyses: [...(this.gameAnalyses ?? [])],
      gameQualities: [...(this.gameQualities ?? [])],
    };
  }

  applyRedoSnapshot(snapshot) {
    if (!snapshot) return;
    this.game.coachEntries = snapshot.coachEntries.map((entry) => ({ ...entry }));
    this.annotated = new Set(snapshot.annotated);
    this.gameAnalyses = [...snapshot.gameAnalyses];
    this.gameQualities = [...snapshot.gameQualities];
  }

  stopHintWalkthrough({ restore = true } = {}) {
    const state = this.hintWalkthrough;
    if (!state) return;
    this.walkthroughToken += 1;
    this.hintWalkthrough = null;
    this.app.speech?.cancel?.();
    this.board?.setNarrationArrows?.([]);
    if (this.hintWalkthroughPanel) this.hintWalkthroughPanel.hidden = true;
    this.sidePanel?.classList.remove('is-hint-walkthrough');
    this.root?.classList.remove('is-hint-walkthrough');
    if (restore && this.game === state.game && this.viewActive) {
      this.renderAll({ animate: false });
      if (state.wasClockRunning && this.game && !this.game.isOver) {
        this.game.resumeClock();
        this.startTimer();
      }
    } else {
      this.updateButtons();
    }
  }

  closeHintWalkthrough() {
    this.stopHintWalkthrough({ restore: true });
  }

  async explainHint() {
    if (!this.game || this.hintWalkthrough || this.moveExplanation || this.moveExplanationLoading || !this.viewActive || this.game.isOver || !this.game.isHumanTurn) return;
    const hintState = this.lastHint;
    if (
      !hintState
      || hintState.game !== this.game
      || hintState.fen !== this.game.fen
      || !hintState.analysis?.bestMove
    ) return;
    const gameRef = this.game;
    const fen = gameRef.fen;
    recordDiagnostic('hint_explain_start', { ply: gameRef.ply, san: hintState.hint?.san ?? '' });
    this.breakDiamond('hint');
    this.clearHintAlternativeArrow();
    this.hintToken += 1;
    this.app.speech?.cancel?.();
    const token = ++this.walkthroughToken;
    const wasClockRunning = Boolean(gameRef.clockRunning && !gameRef.isOver);
    if (gameRef.clockRunning) gameRef.pauseClock();
    this.stopTimer();
    const state = {
      game: gameRef,
      fen,
      wasClockRunning,
      token,
      ready: false,
      finished: false,
      transcriptStarted: false,
      walkthrough: null,
      tracker: hintState,
    };
    this.hintWalkthrough = state;
    this.root.classList.add('is-hint-walkthrough');
    this.sidePanel?.classList.add('is-hint-walkthrough');
    this.board.setInteractive(false);
    this.board.setArrows([]);
    this.board.setNarrationArrows?.([]);
    if (this.hintWalkthroughPanel) this.hintWalkthroughPanel.hidden = false;
    if (this.hintWalkthroughTitle) {
      this.hintWalkthroughTitle.textContent = t('game.hintWalkthroughTitle', { san: hintState.hint?.san ?? '' });
    }
    if (this.hintWalkthroughProgress) this.hintWalkthroughProgress.textContent = '';
    if (this.hintWalkthroughCaption) this.hintWalkthroughCaption.textContent = t('game.hintExplainPreparing');
    this.updateButtons();
    const isCurrent = () => (
      this.hintWalkthrough === state
      && state.token === token
      && this.viewActive
      && this.game === gameRef
      && gameRef.fen === fen
    );
    try {
      const keyReplies = findKeyReplies({ analysis: hintState.analysis, fen });
      let keyReplyAnalyses = null;
      if (keyReplies.length) {
        try {
          const analyst = await this.ensureAnalyst();
          if (!isCurrent()) return;
          const reply = keyReplies[0];
          const replyAnalysis = await analyst.analyze(reply.fenAfter, {
            profile: 'game',
            priority: 14,
            depth: 12,
            movetime: 500,
            multipv: 1,
            chess960: Boolean(gameRef.chess960),
          });
          if (!isCurrent()) return;
          keyReplyAnalyses = { [reply.san]: replyAnalysis };
        } catch (error) {
          recordDiagnostic('hint_explain_reply_error', { message: error?.message ?? String(error) });
        }
      }
      if (!isCurrent()) return;
      const walkthrough = buildHintWalkthrough({
        analysis: hintState.analysis,
        fen,
        hint: hintState.hint,
        keyReplyAnalyses,
        repeatIntro: Boolean(hintState.hintSpoken),
        mentionedAlternatives: hintState.mentionedAlternatives ?? null,
      });
      if (!walkthrough) {
        showToast(t('game.hintExplainUnavailable'), 'info');
        this.stopHintWalkthrough({ restore: true });
        return;
      }
      state.walkthrough = walkthrough;
      state.ready = true;
      recordDiagnostic('hint_explain_ready', { steps: walkthrough.totalSteps });
      await this.playHintWalkthrough(state, token);
    } catch (error) {
      recordDiagnostic('hint_explain_error', { message: error?.message ?? String(error) });
      if (this.hintWalkthrough?.token === token) {
        showToast(t('game.hintExplainUnavailable'), 'info');
        this.stopHintWalkthrough({ restore: true });
      }
    }
  }

  async playHintWalkthrough(state, token) {
    const walkthrough = state.walkthrough;
    if (!walkthrough) return;
    const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
    const isCurrent = () => (
      this.hintWalkthrough === state
      && state.token === token
      && this.viewActive
      && this.game === state.game
      && this.game?.fen === state.fen
    );
    const total = Math.max(1, walkthrough.totalSteps);
    let current = 0;
    const appendLine = (caption, progress = null, done = false) => {
      if (this.hintWalkthroughCaption) {
        if (!state.transcriptStarted) {
          this.hintWalkthroughCaption.textContent = '';
          state.transcriptStarted = true;
        }
        for (const line of this.hintWalkthroughCaption.querySelectorAll('.is-current')) {
          line.classList.remove('is-current');
        }
        const line = document.createElement('p');
        line.className = `hint-walkthrough-line is-current${done ? ' is-done' : ''}`;
        line.textContent = caption;
        this.hintWalkthroughCaption.append(line);
      }
      if (this.hintWalkthroughProgress && progress != null) {
        this.hintWalkthroughProgress.textContent = progress;
      }
    };
    const animateStep = async (step) => {
      if (!isCurrent()) return false;
      if (step.kind === 'alternative') {
        state.tracker?.mentionedAlternatives?.add(hintSanKey(step.san));
      }
      if (step.quiet) {
        this.board.setPosition(step.fenBefore, {
          animate: false,
          lastMove: null,
          check: this.checkSquareForFen(step.fenBefore),
        });
        this.board.setNarrationArrows?.([{ from: step.move.from, to: step.move.to }]);
        await wait(120);
        if (!isCurrent()) return false;
        this.board.setPosition(step.fenAfter, {
          move: step.move,
          lastMove: { from: step.move.from, to: step.move.to },
          check: this.checkSquareForFen(step.fenAfter),
          animate: true,
        });
        this.board.setNarrationArrows?.([{ from: step.move.from, to: step.move.to }]);
        await wait(520);
        return isCurrent();
      }
      current += 1;
      appendLine(step.caption, t('game.hintWalkthroughProgress', { current: Math.min(current, total), total }));
      const speechPromise = this.app.speak(step.speech, { force: true, silent: true });
      await wait(180);
      if (!isCurrent()) return false;
      this.board.setPosition(step.fenAfter, {
        move: step.move,
        lastMove: { from: step.move.from, to: step.move.to },
        check: this.checkSquareForFen(step.fenAfter),
        animate: true,
      });
      this.board.setNarrationArrows?.([{ from: step.move.from, to: step.move.to }]);
      const spoken = await speechPromise;
      if (!isCurrent()) return false;
      await wait(spoken ? 300 : 1700);
      return isCurrent();
    };
    const playScene = async (steps) => {
      if (!isCurrent()) return false;
      this.board.setPosition(walkthrough.startFen, {
        animate: false,
        lastMove: null,
        check: this.checkSquareForFen(walkthrough.startFen),
      });
      this.board.setNarrationArrows?.([]);
      await wait(160);
      for (const step of steps) {
        if (!(await animateStep(step))) return false;
      }
      return isCurrent();
    };
    if (!(await playScene(walkthrough.mainSteps))) return;
    if (walkthrough.keyBranch?.steps?.length && !(await playScene(walkthrough.keyBranch.steps))) return;
    for (const alternative of walkthrough.alternatives ?? []) {
      const steps = alternative.replyStep ? [alternative, alternative.replyStep] : [alternative];
      if (!(await playScene(steps))) return;
    }
    if (!isCurrent()) return;
    appendLine(walkthrough.closingSpeech, t('game.hintWalkthroughProgress', { current: total, total }));
    const closing = this.app.speak(walkthrough.closingSpeech, { force: true, silent: true });
    const closingSpoken = await closing;
    if (!isCurrent()) return;
    if (!closingSpoken) await wait(300);
    if (!isCurrent()) return;
    state.finished = true;
    appendLine(t('game.hintWalkthroughDone'), null, true);
  }

  toggleAnalysis() {
    if (!this.game) return;
    this.analysisEnabled = !this.analysisEnabled;
    this.updateCoachToggle();
    if (this.analysisEnabled) {
      this.startAnalysisPipeline();
      this.renderCoachPanel();
    } else {
      this.currentAnalysis = null;
      this.updateEvalDisplay();
    }
  }

  updateCoachToggle() {
    if (!this.coachToggle) return;
    this.coachToggle.innerHTML = `${icon('cpu')}<span>${t(this.analysisEnabled ? 'game.coachDisable' : 'game.coachEnable')}</span>`;
  }

  async undo() {
    if (!this.game || this.game.ply === 0) {
      showToast(t('game.undoEmpty'), 'info');
      return;
    }
    if (this.hintWalkthrough) return;
    const beforePly = this.game.ply;
    const snapshot = this.captureRedoSnapshot();
    this.app.speech?.cancel?.();
    this.hintToken += 1;
    this.clearNarrationBoardCues();
    this.clearHintAlternativeArrow();
    this.lastHint = null;
    recordDiagnostic('undo', { fromPly: this.game.ply, rival: this.game.rivalId, level: this.game.levelId });
    this.breakDiamond('undo');
    this.searchToken += 1;
    this.analysisToken += 1;
    this.engineBusy = false;
    this.playEngine?.cancelActive?.();
    let undone = 0;
    const historySteps = [];
    while (this.game.ply > 0 && undone < 2) {
      const undoneMove = this.game.undo();
      if (!undoneMove) break;
      historySteps.push({ fen: this.game.fen, san: undoneMove.san });
      undone += 1;
      if (this.game.isHumanTurn || this.game.isOver) break;
      if (undone >= 2) break;
    }
    const removed = beforePly - this.game.ply;
    if (removed > 0) this.redoStack.push({ plies: removed, ...snapshot });
    if (!this.game.isHumanTurn && this.game.ply === 0 && this.game.isEngineTurn) {
      this.game.started = true;
    }
    this.resultHandled = false;
    this.arrows = [];
    this.board.setArrows([]);
    this.currentAnalysis = null;
    this.stopBackgroundGameAnalysis();
    this.game.coachEntries = this.game.coachEntries.filter((entry) => entry.ply < this.game.ply);
    this.annotated = new Set([...this.annotated].filter((ply) => ply < this.game.ply));
    this.gameAnalyses = this.gameAnalyses.slice(0, this.game.ply + 1);
    this.gameQualities = this.gameQualities.slice(0, this.game.ply);
    this.ensureGameAnalysisArrays();
    if (this.game.ply === 0) this.game.restoreDiamondAtStart();
    this.renderAll({ animate: false, skipBoard: true });
    this.updateEvalDisplay();
    this.app.saveSessionFor(this.game);
    this.app.playSound('move');
    showToast(t('game.undoDone'), 'info', 1800);
    if (historySteps.length && this.board?.options?.animate) {
      const token = ++this.historyAnimationToken;
      await this.playHistorySteps(historySteps, token);
      if (this.historyAnimationToken !== token) return;
    }
    this.renderBoard({ animate: false });
    this.updateButtons();
    this.game.resumeClock();
    this.startTimer();
    if (this.game.isEngineTurn) {
      this.maybeEngineMove();
    } else {
      this.startAnalysisPipeline();
    }
    if (this.analysisEnabled && this.game.ply > 0) this.startBackgroundGameAnalysis({ restart: true });
  }

  async redo() {
    if (!this.game || this.hintWalkthrough) return;
    if (!this.redoStack?.length || !(this.game.redoLog?.length)) {
      showToast(t('game.redoEmpty'), 'info');
      return;
    }
    const batch = this.redoStack[this.redoStack.length - 1];
    this.app.speech?.cancel?.();
    this.hintToken += 1;
    this.clearNarrationBoardCues();
    this.clearHintAlternativeArrow();
    this.lastHint = null;
    this.searchToken += 1;
    this.analysisToken += 1;
    this.engineBusy = false;
    this.playEngine?.cancelActive?.();
    let redone = 0;
    const historySteps = [];
    for (let index = 0; index < batch.plies && this.game.redoLog.length; index += 1) {
      const redoneMove = this.game.redo();
      if (!redoneMove) break;
      historySteps.push({ fen: this.game.fen, san: redoneMove.san });
      redone += 1;
    }
    if (!redone) {
      this.updateButtons();
      return;
    }
    this.redoStack.pop();
    if (redone === batch.plies) this.applyRedoSnapshot(batch);
    this.breakDiamond('redo');
    this.resultHandled = false;
    this.arrows = [];
    this.board.setArrows([]);
    this.currentAnalysis = this.app.getAnalystCached(this.game.fen, Boolean(this.game.chess960));
    this.ensureGameAnalysisArrays();
    recordDiagnostic('redo', {
      toPly: this.game.ply,
      plies: redone,
      rival: this.game.rivalId,
      level: this.game.levelId,
    });
    this.renderAll({ animate: false, skipBoard: true });
    this.updateEvalDisplay();
    this.app.saveSessionFor(this.game);
    this.app.playSound('move');
    showToast(t('game.redoDone'), 'info', 1800);
    if (historySteps.length && this.board?.options?.animate) {
      const token = ++this.historyAnimationToken;
      await this.playHistorySteps(historySteps, token);
      if (this.historyAnimationToken !== token) return;
    }
    this.renderBoard({ animate: false });
    this.updateButtons();
    if (this.game.isOver) {
      this.handleGameOver();
      return;
    }
    this.game.resumeClock();
    this.startTimer();
    if (this.game.isEngineTurn) {
      this.maybeEngineMove();
    } else {
      this.startAnalysisPipeline();
    }
    if (this.analysisEnabled && this.game.ply > 0) this.startBackgroundGameAnalysis({ restart: true });
  }

  flipBoard() {
    this.orientation = this.orientation === 'w' ? 'b' : 'w';
    this.board.setOrientation(this.orientation);
    this.evalBar.setOrientation(this.orientation);
    this.board.setArrows(this.arrows);
    this.renderPlayerBars();
  }

  handleKey(event) {
    if (!this.game) return false;
    if (this.inlineEditor) {
      if (event.key === 'Escape') { this.closeInlineEditor(); return true; }
      return false;
    }
    if (this.hintWalkthrough) {
      if (event.key === 'Escape') {
        this.closeHintWalkthrough();
        return true;
      }
      return false;
    }
    const key = event.key.toLowerCase();
    if (key === 'u') {
      this.undo();
      return true;
    }
    if (key === 'h') {
      this.showHint();
      return true;
    }
    if (key === 'f') {
      this.flipBoard();
      return true;
    }
    if (event.key === 'Escape') {
      this.board.clearSelection();
      return true;
    }
    return false;
  }

  startTimer() {
    this.stopTimer();
    if (!this.game || this.game.isOver || !this.viewActive) return;
    this.timer = window.setInterval(() => {
      if (!this.game) return;
      const status = this.game.tick();
      this.renderClocks();
      if (status === 'flag') this.handleGameOver();
    }, 150);
  }

  stopTimer() {
    if (this.timer) window.clearInterval(this.timer);
    this.timer = null;
  }

  renderClocks() {
    if (!this.game) return;
    for (const color of ['w', 'b']) {
      const element = this.clockEls[color];
      if (!element) continue;
      const active = !this.game.isOver && this.game.turn === color;
      const timed = this.game.timeControl.initial != null;
      const value = timed ? (this.game.clocks[color] ?? 0) : (this.game.elapsed?.[color] ?? 0);
      const low = timed && value < 20000;
      element.textContent = formatClock(value, low);
      element.classList.toggle('is-active', active);
      element.classList.toggle('is-low', low && active);
      element.classList.toggle('is-countup', !timed);
    }
  }

  /** Devuelve las jugadas y las FEN de la partida actual para la gráfica y el informe. */
  gameAnalysisTimeline() {
    const moves = this.game?.moveLog ?? [];
    const startFen = moves[0]?.before ?? this.game?.startFen ?? STANDARD_START_FEN;
    return {
      moves,
      positions: [startFen, ...moves.map((move) => move.after ?? startFen)],
    };
  }

  ensureGameAnalysisArrays() {
    if (!this.game) {
      this.gameAnalyses = [];
      this.gameQualities = [];
      return;
    }
    const positionCount = this.game.ply + 1;
    const moveCount = this.game.ply;
    if (this.gameAnalyses.length > positionCount) this.gameAnalyses.length = positionCount;
    while (this.gameAnalyses.length < positionCount) this.gameAnalyses.push(null);
    if (this.gameQualities.length > moveCount) this.gameQualities.length = moveCount;
    while (this.gameQualities.length < moveCount) this.gameQualities.push(null);
  }

  resetGameAnalysis() {
    window.clearTimeout(this.finishedAnalysisTimer);
    this.finishedAnalysisTimer = null;
    this.gameAnalysisRunner?.stop();
    this.gameAnalysisRunId += 1;
    this.gameAnalyses = [];
    this.gameQualities = [];
    this.gameAnalysisPhase = 'idle';
    this.gameAnalysisProgress = { done: 0, total: 0 };
    this.narrationCueToken = 0;
    this.ensureGameAnalysisArrays();
    this.renderGameAnalysis();
  }

  recomputeGameQualities(centerIndex) {
    if (!this.game) return;
    for (const moveIndex of [centerIndex - 1, centerIndex]) {
      if (moveIndex < 0 || moveIndex >= this.game.moveLog.length) continue;
      const before = this.gameAnalyses[moveIndex];
      const after = this.gameAnalyses[moveIndex + 1];
      if (!before || !after) continue;
      const depth = Math.min(before.depth ?? 0, after.depth ?? 0);
      const existing = this.gameQualities[moveIndex];
      if (existing && (existing.depthUsed ?? 0) >= depth) continue;
      const move = this.game.moveLog[moveIndex];
      const quality = classifyMove({
        before,
        after,
        move,
        fenBefore: move.before,
        fenAfter: move.after,
      });
      if (!quality) continue;
      quality.depthUsed = depth;
      this.gameQualities[moveIndex] = quality;
    }
  }

  storeGameAnalysis(index, analysis) {
    if (!this.game || !analysis) return;
    this.ensureGameAnalysisArrays();
    if (index < 0 || index >= this.gameAnalyses.length) return;
    const previous = this.gameAnalyses[index];
    if (previous && !analysis.terminal && (previous.depth ?? 0) > (analysis.depth ?? 0)) return;
    this.gameAnalyses[index] = analysis;
    this.recomputeGameQualities(index);
    this.renderGameAnalysis();
  }

  storeGameAnalysisByFen(fen, analysis) {
    if (!this.game || !analysis) return;
    const { positions } = this.gameAnalysisTimeline();
    const index = positions.indexOf(fen);
    if (index >= 0) this.storeGameAnalysis(index, analysis);
  }

  drawGameAnalysisGraph() {
    drawEvaluationGraph(this.analysisGraph, {
      analyses: this.gameAnalyses,
      qualities: this.gameQualities,
      activeIndex: this.game?.ply ?? -1,
      emptyEl: this.analysisGraphEmpty,
      height: 120,
    });
  }

  renderGameAnalysis() {
    if (!this.analysisPanel) return;
    const visible = Boolean(this.game && this.analysisEnabled);
    this.analysisPanel.hidden = !visible;
    if (!visible) return;
    const { done, total } = this.gameAnalysisProgress;
    let status = '';
    if (this.gameAnalysisPhase === 'quick') status = t('game.analysisStatusQuick', { done, total });
    else if (this.gameAnalysisPhase === 'refine') status = t('game.analysisStatusRefine', { done, total });
    else if (this.gameAnalysisPhase === 'done') status = t('game.analysisStatusDone');
    else if (this.gameAnalysisPhase === 'error') status = t('game.analysisStatusError');
    else status = t('game.analysisStatusLive');
    if (this.analysisStatus) this.analysisStatus.textContent = status;
    const { moves } = this.gameAnalysisTimeline();
    const report = moves.length ? buildReport({ moves }, this.gameAnalyses, this.gameQualities) : null;
    if (this.analysisStats) {
      this.analysisStats.textContent = report && report.analyzedMoves > 0
        ? t('game.analysisStats', {
          white: formatAccuracy(report.stats.w.accuracy),
          black: formatAccuracy(report.stats.b.accuracy),
          done: report.analyzedMoves,
          total: report.totalMoves,
        })
        : '';
    }
    this.drawGameAnalysisGraph();
  }

  startBackgroundGameAnalysis({ restart = false } = {}) {
    if (!this.game || !this.analysisEnabled || this.game.ply === 0) return;
    if (!restart && (this.gameAnalysisPhase === 'quick' || this.gameAnalysisPhase === 'refine')) return;
    if (restart) this.gameAnalysisRunner.stop();
    const gameRef = this.game;
    const runId = ++this.gameAnalysisRunId;
    const { positions } = this.gameAnalysisTimeline();
    if (!positions.length) return;
    this.gameAnalysisPhase = 'quick';
    this.diagAnalysisPhase = null;
    this.gameAnalysisProgress = { done: 0, total: positions.length };
    this.renderGameAnalysis();
    this.gameAnalysisRunner.start({
      positions,
      chess960: Boolean(gameRef.chess960),
      quick: GAME_ANALYSIS_QUICK,
      refine: GAME_ANALYSIS_REFINE,
      getAnalysis: (index) => (this.game === gameRef ? this.gameAnalyses[index] ?? null : null),
      onUpdate: (index, analysis) => {
        if (this.game !== gameRef || runId !== this.gameAnalysisRunId) return;
        this.storeGameAnalysis(index, analysis);
        if (this.viewActive && index === gameRef.ply) {
          this.currentAnalysis = analysis;
          this.updateEvalDisplay();
        }
        if (gameRef.isOver) this.scheduleFinishedAnalysisSave();
      },
      onPhase: (state) => {
        if (this.game !== gameRef || runId !== this.gameAnalysisRunId) return;
        if (state.phase !== this.diagAnalysisPhase) {
          this.diagAnalysisPhase = state.phase;
          recordDiagnostic('game_analysis_phase', { phase: state.phase, done: state.done, total: state.total });
        }
        this.gameAnalysisPhase = state.phase;
        this.gameAnalysisProgress = { done: state.done, total: state.total };
        this.renderGameAnalysis();
        if (state.phase === 'done' && gameRef.isOver) this.saveFinishedGameAnalysis();
      },
      onError: () => {
        if (this.game !== gameRef || runId !== this.gameAnalysisRunId) return;
        this.gameAnalysisPhase = 'error';
        this.renderGameAnalysis();
      },
    });
  }

  stopBackgroundGameAnalysis() {
    const running = this.gameAnalysisPhase === 'quick' || this.gameAnalysisPhase === 'refine';
    this.gameAnalysisRunner?.stop();
    this.gameAnalysisRunId += 1;
    if (running) {
      this.gameAnalysisPhase = 'idle';
      this.renderGameAnalysis();
    }
  }

  handleGameAnalysisState() {
    if (!this.game) return;
    if (!this.analysisEnabled) {
      this.stopBackgroundGameAnalysis();
      return;
    }
    if (this.game.ply > 0 && (this.gameAnalysisPhase === 'idle' || this.gameAnalysisPhase === 'error')) {
      this.startBackgroundGameAnalysis();
    }
  }

  async playHistorySteps(steps, token) {
    if (!steps?.length || !this.board?.options?.animate) return;
    for (const step of steps) {
      if (this.historyAnimationToken !== token) return;
      this.board.setPosition(step.fen, { reverse: true, animate: true, lastMove: null, check: null });
      await new Promise((resolve) => setTimeout(resolve, 220));
    }
  }

  renderAll({ animate = false, lastMove = null, reverse = false, skipBoard = false } = {}) {
    if (!this.game) return;
    this.syncLiveOptions();
    this.applyAppearance();
    this.renderHeader();
    if (!skipBoard) this.renderBoard({ animate, lastMove, reverse });
    this.renderPlayerBars();
    this.renderMoveList();
    this.renderCoachPanel();
    this.renderStatus();
    this.renderTutorSelect();
    this.updateEvalDisplay();
    this.updateCoachToggle();
    this.renderClocks();
    this.updateButtons();
    this.renderOpening();
    this.renderDiamondBadge();
    this.renderGameAnalysis();
  }

  applyAppearance() {
    const settings = getSettings();
    applyBoardAppearance(this.board.root, settings, this.board);
  }

  renderHeader() {
    const game = this.game;
    const level = getLevel(game.levelId);
    const rival = getRival(game.rivalId);
    const humanRival = rival.id !== 'standard';
    const rivalDetail = rival.id === HUMAN_RIVAL_ID
      ? `${humanRatingLabel(game.levelId)} Lichess`
      : `${rival.elo} Elo`;
    this.modePill.textContent = game.chess960 ? 'Chess960' : t('game.modeEngine');
    this.levelPill.textContent = humanRival ? `${t(`rivals.${rival.id}.name`)} · ${rivalDetail}` : t(`level.${level.id}.name`);
    this.titleEl.textContent = humanRival ? t(`rivals.${rival.id}.name`) : t('game.vsEngine');
    const timeLabel = game.timeControl.initial == null
      ? t('time.none')
      : `${game.timeControl.label} · ${t(getTimeControl(game.timeControl.id).detailKey)}`;
    const colorLabel = game.playerColor === 'w' ? t('common.white') : t('common.black');
    if (this.timePill) this.timePill.textContent = timeLabel;
    const variantLabel = game.chess960 ? ' · Chess960' : '';
    this.subtitleEl.textContent = `${colorLabel}${variantLabel} · ${timeLabel} · ${t('game.coachForceMax')}`;
  }

  renderBoard({ animate = false, lastMove = null, reverse = false } = {}) {
    const game = this.game;
    if (this.inlineEditor) {
      this.board.setInteractive(false);
      return;
    }
    const variationFen = this.streamVariationFen;
    const move = variationFen ? null : (lastMove ?? game.lastMove);
    const checkSquare = variationFen ? null : (game.inCheck() ? game.kingSquare(game.turn) : null);
    const highlightLast = getSettings().highlightLastMove;
    const reverseAnimate = !variationFen && reverse;
    this.board.setPosition(variationFen || game.fen, {
      move: !variationFen && animate && !reverseAnimate ? move : null,
      reverse: reverseAnimate,
      lastMove: move && highlightLast ? { from: move.from, to: move.to } : null,
      check: checkSquare,
      animate: !variationFen && (animate || reverseAnimate),
    });
    this.board.setArrows(variationFen ? [] : this.arrows);
    if (variationFen) this.board.setThreatSquares([]);
    else this.syncPersistentThreatMarks();
    const canMove = !variationFen && this.viewActive && game.isHumanTurn && !game.isOver && !this.promotionOpen;
    this.board.setInteractive(canMove);
    this.board.setSelectableColor(canMove ? game.playerColor : null);
  }

  /** Muestra temporalmente una variación del estudio de emisión sin tocar la partida oficial. */
  setStreamVariation(preview) {
    const fen = preview?.fen || null;
    if (this.streamVariationFen === fen) return;
    this.streamVariationFen = fen;
    if (!this.game) return;
    this.renderBoard({ animate: false });
  }

  renderPlayerBars() {
    const game = this.game;
    const settings = getSettings();
    const level = getLevel(game.levelId);
    const bottomColor = this.orientation;
    const topColor = oppositeColor(bottomColor);
    const material = game.getMaterial().diff;
    const captured = game.getCaptured();
    const showClock = getSettings().showClocks !== false;

    const rival = getRival(game.rivalId);
    const humanRival = rival.id !== 'standard';
    const fill = (container, color) => {
      const isPlayer = color === game.playerColor;
      const timed = game.timeControl.initial != null;
      const low = showClock && timed && game.turn === color && (game.clocks[color] ?? 0) < 20000;
      const name = isPlayer ? t('game.you') : humanRival ? t(`rivals.${rival.id}.name`) : t('game.engineName');
      const rivalDetail = rival.id === HUMAN_RIVAL_ID
        ? `${humanRatingLabel(game.levelId)} Lichess`
        : `${rival.elo} Elo`;
      const subtitle = isPlayer
        ? t(color === 'w' ? 'common.white' : 'common.black')
        : humanRival
          ? `${rivalDetail} · ${t('game.humanSimulated')}`
          : `${t(`level.${level.id}.name`)} · ${t('game.stockfishBadge')}`;
      renderPlayerBar(container, {
        name,
        subtitle,
        rivalId: !isPlayer && humanRival ? rival.avatar : null,
        color,
        active: !game.isOver && game.turn === color,
        captured: captured[color],
        material: Math.max(0, material * (color === 'w' ? 1 : -1)),
        clockMs: timed ? game.clocks[color] : (game.elapsed?.[color] ?? 0),
        countUp: !timed,
        showClock,
        low,
        pieceSet: settings.pieceSet,
        isEngine: !isPlayer,
      });
      container.dataset.color = color;
      this.clockEls[color] = container.querySelector('.clock-pill');
    };
    fill(this.playerTop, topColor);
    fill(this.playerBottom, bottomColor);
  }

  renderMoveList() {
    if (!this.game) return;
    const qualities = this.game.moveLog.map((_, index) => this.game.getCoachEntry(index)?.quality ?? null);
    renderMoveList(this.moveList, {
      moves: this.game.moveLog,
      qualities,
      activeMoveIndex: this.game.moveLog.length - 1,
      clickable: false,
    });
    this.moveCount.textContent = this.game.ply ? String(Math.ceil(this.game.ply / 2)) : '';
  }

  renderTutorSelect() {
    if (!this.game || !this.tutorSelect) return;
    const tutor = getTutor(this.game.tutorProfile);
    this.tutorSelect.innerHTML = TUTORS.map((item) => `<option value="${item.id}">${t(`tutors.${item.id}.name`)}</option>`).join('');
    this.tutorSelect.value = tutor.id;
    const label = this.tutorSelect.closest('.coach-type-field') ?? this.tutorSelect.closest('.tutor-select');
    if (label) label.title = `${t('game.coachTypeLabel')}: ${t(`tutors.${tutor.id}.description`)}`;
  }

  renderTutorAvatar() {
    if (!this.tutorAvatar) return;
    const tutor = getTutor(this.game?.tutorProfile ?? getSettings().preferredTutor);
    const profile = this.app.speech.getAvatarProfile(this.app.settings.language);
    this.tutorAvatar.setGender(profile.gender === 'male' || profile.gender === 'female' ? profile.gender : 'neutral');
    if (this.coachAvatarName) this.coachAvatarName.textContent = t(`tutors.${tutor.id}.name`);
    if (this.coachAvatarVoice) {
      const voiceLabel = profile.engine === 'piper'
        ? t(profile.voiceId?.startsWith('es_') ? 'settings.speechPiperVoiceEs' : 'settings.speechPiperVoiceEn')
        : (profile.voiceName || t('settings.speechUsingSystem'));
      this.coachAvatarVoice.textContent = voiceLabel;
    }
  }

  setTutorSpeaking(speaking) {
    this.tutorAvatar?.setSpeaking(speaking);
    this.coachAvatarRow?.classList.toggle('is-speaking', Boolean(speaking));
  }

  setTutorAmplitude(value) {
    this.tutorAvatar?.setAmplitude(value);
  }

  renderCoachPanel() {
    if (!this.game) return;
    this.renderTutorAvatar();
    const entries = this.game.coachEntries;
    renderCoachFeed(this.coachFeed, entries, this.game.playerColor, {
      onSpeak: (text, entry) => this.speakCoachEntry(entry, text),
      onExplainMove: (entry) => this.explainPlayedMove(entry.ply),
    });
    const tutor = getTutor(this.game.tutorProfile);
    const intro = document.createElement('article');
    intro.className = 'coach-entry is-engine coach-tutor-intro';
    intro.innerHTML = `<div class="coach-entry-head"><span class="coach-move"><svg class="ic"><use href="#i-${tutor.icon}"></use></svg>${t(`tutors.${tutor.id}.name`)}</span></div><p>${t(`tutors.${tutor.id}.description`)}</p>`;
    this.coachFeed.prepend(intro);
    const opening = this.game.chess960 ? null : detectOpening(this.game.chess.history());
    if (opening) {
      const card = document.createElement('article');
      card.className = 'coach-entry is-engine';
      const heading = document.createElement('div');
      heading.className = 'coach-entry-head';
      const label = document.createElement('span');
      label.className = 'coach-move';
      label.textContent = `${t('analysis.coachOpening')} · ${openingDisplayName(opening, document.documentElement.lang)}`;
      const eco = document.createElement('span');
      eco.className = 'coach-side';
      eco.textContent = opening.eco;
      heading.append(label, eco);
      const text = document.createElement('p');
      text.textContent = openingIdea(opening, document.documentElement.lang);
      card.append(heading, text);
      this.coachFeed.prepend(card);
    }
    const endgame = analyzeEndgame(this.game.chess);
    if (endgame) {
      const card = endgameCard(endgame);
      if (card) this.coachFeed.append(card);
    }
    if (this.game.isOver) {
      const comment = buildResultSpeech({ result: this.game.result, playerColor: this.game.playerColor });
      if (comment) {
        const card = document.createElement('article');
        card.className = 'coach-entry is-engine is-game-result';
        card.innerHTML = `<div class="coach-entry-head"><span class="coach-move">${t('game.gameOverTitle')}</span><span class="coach-side">${icon('trophy')}</span></div><p></p>`;
        card.querySelector('p').textContent = comment;
        this.coachFeed.append(card);
      }
    }
  }

  renderOpening() {
    const opening = this.game.chess960 ? null : detectOpening(this.game.chess.history());
    this.openingName.textContent = opening
      ? openingDisplayName(opening, document.documentElement.lang)
      : t('game.openingUnknown');
    this.openingName.title = opening ? `${opening.eco} · ${openingIdea(opening, document.documentElement.lang)}` : '';
  }

  renderStatus() {
    const game = this.game;
    let text = '';
    let chip = '';
    if (game.isOver) {
      const result = game.result;
      text = this.resultSentence(result);
      chip = text;
    } else if (game.isHumanTurn) {
      text = t('game.turnYou');
      chip = t('game.turnYou');
    } else {
      text = t('game.turnEngine');
      chip = t('game.turnEngine');
    }
    if (!game.isOver && game.inCheck()) {
      text = `${t('game.turnCheck')} ${text}`;
      chip = t('game.turnCheck');
    }
    this.statusText.textContent = text;
    this.turnChip.textContent = chip;
    this.turnChip.classList.toggle('is-engine', !game.isOver && !game.isHumanTurn);
    this.turnChip.classList.toggle('is-check', !game.isOver && game.inCheck());
    this.statusFooter?.classList.toggle('is-engine', !game.isOver && !game.isHumanTurn);
    this.renderResultBanner();
  }

  resultPresentation(result) {
    const draw = !result.winner;
    const won = Boolean(result.winner && result.winner === this.game.playerColor);
    const tone = draw ? 'draw' : won ? 'win' : 'loss';
    const reasonKey = result.reason && REASON_KEYS[result.reason] ? result.reason : 'unknown';
    const reason = t(REASON_KEYS[reasonKey]);
    const heading = draw ? t('game.resultDraw') : won ? t('game.resultWin') : t('game.resultLoss');
    const messageKey = `game.endMessage.${reasonKey}`;
    const message = t(messageKey);
    const iconName = draw ? 'flag' : won ? 'trophy' : 'flag-check';
    const reasonIcon = REASON_ICONS[reasonKey] ?? 'flag';
    return { tone, won, draw, reasonKey, reason, heading, message, iconName, reasonIcon };
  }

  renderResultBanner() {
    if (!this.resultBanner) return;
    if (!this.game?.isOver) {
      this.resultBanner.hidden = true;
      this.resultBanner.innerHTML = '';
      this.resultBanner.className = 'game-result-banner';
      return;
    }
    const info = this.resultPresentation(this.game.result);
    this.resultBanner.hidden = false;
    this.resultBanner.className = `game-result-banner is-${info.tone} reason-${info.reasonKey}`;
    this.resultBanner.innerHTML = `
      <span class="game-result-banner-icon">${icon(info.iconName)}</span>
      <div class="game-result-banner-copy">
        <span class="game-result-banner-kicker">${t('game.resultKicker')}</span>
        <strong>${info.heading}</strong>
        <span class="game-result-banner-reason">${icon(info.reasonIcon)}${info.reason}</span>
        <p>${info.message}</p>
        <span class="result-commentary">${escapeHtml(t('library.commentarySummary', { level: commentaryLevelLabel(this.game.commentaryMax) }))}</span>
        ${this.diamondBadgeHtml('result-banner-diamond')}
      </div>
    `;
  }

  closeMoveExplanation({ restore = false } = {}) {
    this.moveExplanationToken += 1;
    this.moveExplanationLoading = false;
    const active = this.moveExplanation;
    this.moveExplanation = null;
    if (active) active.close({ restore });
    this.updateButtons();
  }

  async explainPlayedMove(ply = (this.game?.ply ?? 0) - 1) {
    const gameRef = this.game;
    if (
      !gameRef
      || !this.viewActive
      || this.moveExplanation
      || this.moveExplanationLoading
      || this.hintWalkthrough
      || this.engineBusy
      || !(gameRef.isHumanTurn || gameRef.isOver)
    ) return;
    const move = gameRef.moveLog[ply];
    if (!move?.before || !move?.after) return;
    const entry = gameRef.getCoachEntry(ply) ?? null;
    const quality = entry?.quality ?? this.gameQualities[ply] ?? null;
    let ideaText = entry?.text ?? '';
    if (!ideaText) {
      try {
        ideaText = describeMove({
          move,
          fenBefore: move.before,
          fenAfter: move.after,
          ply,
          quality,
          beforeAnalysis: this.app.getAnalystCached(move.before, Boolean(gameRef.chess960)),
          opening: gameRef.chess960 ? null : detectOpening(gameRef.chess.history().slice(0, ply + 1)),
          previousOpening: gameRef.chess960 || ply === 0 ? null : detectOpening(gameRef.chess.history().slice(0, ply)),
          commentaryLevel: getSettings().commentaryLevel,
          playerColor: gameRef.playerColor,
          tutorId: gameRef.tutorProfile,
        });
      } catch {
        ideaText = '';
      }
    }
    const wasClockRunning = Boolean(gameRef.clockRunning && !gameRef.isOver);
    this.stopTimer();
    if (gameRef.clockRunning) gameRef.pauseClock();
    this.app.speech?.cancel?.();
    this.clearNarrationBoardCues();
    const token = ++this.moveExplanationToken;
    this.moveExplanationLoading = true;
    this.board.setInteractive(false);
    this.updateButtons();
    showToast(t('game.moveExplainPreparing'), 'info', 1600);
    const restoreGame = () => {
      if (!this.viewActive || this.game !== gameRef) return;
      this.renderAll({ animate: false });
      if (wasClockRunning && !gameRef.isOver) {
        gameRef.resumeClock();
        this.startTimer();
      }
    };
    const isCurrent = () => (
      token === this.moveExplanationToken
      && this.viewActive
      && this.game === gameRef
      && !this.moveExplanation
      && !this.hintWalkthrough
    );
    const result = await prepareMoveExplanation({
      app: this.app,
      fenBefore: move.before,
      fenAfter: move.after,
      move,
      quality,
      ideaText,
      context: 'game',
      humanContext: true,
      chess960: Boolean(gameRef.chess960),
      beforeAnalysis: this.app.getAnalystCached(move.before, Boolean(gameRef.chess960)),
      afterAnalysis: this.app.getAnalystCached(move.after, Boolean(gameRef.chess960)),
      isCurrent,
      prepareAnalyst: () => this.app.ensureAnalyst(),
    });
    if (token !== this.moveExplanationToken) return;
    this.moveExplanationLoading = false;
    if (!isCurrent()) {
      this.updateButtons();
      return;
    }
    if (!result) {
      this.updateButtons();
      showToast(t('game.moveExplainUnavailable'), 'info');
      restoreGame();
      return;
    }
    this.moveExplanation = openMoveWalkthrough({
      app: this.app,
      board: this.board,
      walkthrough: result.walkthrough,
      titleSan: move.san,
      onClose: () => {
        this.moveExplanation = null;
        this.updateButtons();
        restoreGame();
      },
    });
    this.updateButtons();
  }

  updateButtons() {
    if (!this.game) return;
    const busy = Boolean(this.hintWalkthrough || this.moveExplanation || this.moveExplanationLoading);
    const redoPlies = (this.redoStack ?? []).reduce((total, batch) => total + (batch.plies ?? 1), 0);
    const hasRedo = redoPlies > 0 && (this.game.redoLog?.length ?? 0) > 0;
    if (this.redoButton) {
      this.redoButton.hidden = !hasRedo;
      this.redoButton.disabled = busy || !hasRedo;
      if (!hasRedo && document.activeElement === this.redoButton) this.redoButton.blur();
      const redoTitle = hasRedo ? t('game.redoTitle', { count: redoPlies }) : t('common.redo');
      this.redoButton.title = redoTitle;
      this.redoButton.setAttribute('aria-label', redoTitle);
    }
    const disableUndo = busy || this.game.ply === 0;
    // Desenfocar antes de deshabilitar evita que el navegador desplace la página al perder el foco.
    if (disableUndo && document.activeElement === this.undoButton) this.undoButton.blur();
    this.undoButton.disabled = disableUndo;
    const canExplain = Boolean(
      this.lastHint
      && this.lastHint.game === this.game
      && this.lastHint.fen === this.game.fen
      && !this.game.isOver
      && this.game.isHumanTurn
      && !busy,
    );
    if (this.hintExplainButton) {
      this.hintExplainButton.hidden = !canExplain;
      this.hintExplainButton.disabled = !canExplain;
      if (!canExplain && document.activeElement === this.hintExplainButton) this.hintExplainButton.blur();
    }
    const hasMove = Boolean(this.game.ply > 0 && this.game.moveLog.length);
    const canExplainMove = hasMove && !busy && !this.engineBusy && (this.game.isHumanTurn || this.game.isOver);
    if (this.explainMoveButton) {
      this.explainMoveButton.hidden = !hasMove;
      this.explainMoveButton.disabled = !canExplainMove;
      if (!canExplainMove && document.activeElement === this.explainMoveButton) this.explainMoveButton.blur();
    }
    const disableHint = busy || this.game.isOver || !this.game.isHumanTurn;
    if (disableHint) {
      if (document.activeElement === this.hintButton) this.hintButton.blur();
    }
    this.hintButton.disabled = disableHint;
    if (this.saveButton) this.saveButton.disabled = busy;
    if (this.flipButton) this.flipButton.disabled = busy;
    if (this.editorButton) this.editorButton.disabled = busy;
    if (this.streamButton) this.streamButton.disabled = busy;
    if (this.restartButton) this.restartButton.disabled = busy;
  }

  resultSentence(result) {
    const reason = t(REASON_KEYS[result.reason] ?? 'reason.unknown');
    if (!result.winner) return `${t('game.resultDraw')} · ${reason}`;
    if (result.winner === this.game.playerColor) return `${t('game.resultWin')} · ${reason}`;
    return `${t('game.resultLoss')} · ${reason}`;
  }

  scheduleFinishedAnalysisSave() {
    if (!this.game?.isOver) return;
    window.clearTimeout(this.finishedAnalysisTimer);
    this.finishedAnalysisTimer = window.setTimeout(() => {
      this.finishedAnalysisTimer = null;
      this.saveFinishedGameAnalysis();
    }, 350);
  }

  saveFinishedGameAnalysis() {
    window.clearTimeout(this.finishedAnalysisTimer);
    this.finishedAnalysisTimer = null;
    if (!this.game?.isOver || !this.gameAnalyses.some(Boolean)) return null;
    const snapshot = buildAnalysisSnapshot(this.gameAnalyses, this.gameQualities, 'balanced');
    return this.app.saveGameAnalysis?.(this.game, snapshot) ?? null;
  }

  handleGameOver() {
    if (!this.game || this.resultHandled) return;
    this.resultHandled = true;
    recordDiagnostic('game_over', { result: this.game.result.pgn, reason: this.game.result.reason, ply: this.game.ply });
    this.searchToken += 1;
    this.engineBusy = false;
    this.stopTimer();
    this.game.pauseClock();
    this.setEngineStatus('ready');
    this.renderAll({ animate: false });
    this.app.autoSaveGame(this.game);
    this.saveFinishedGameAnalysis();
    showToast(t('game.autoSavedToast'), 'success', 2600);
    const speech = buildResultSpeech({ result: this.game.result, playerColor: this.game.playerColor });
    if (speech) this.app.speak(speech, { silent: true });
    window.setTimeout(() => this.showGameOverDialog(), 420);
  }

  showGameOverDialog() {
    if (!this.game) return;
    const game = this.game;
    const result = game.result;
    const info = this.resultPresentation(result);
    const pieceSet = getSettings().pieceSet;
    const kingColor = info.tone === 'loss' ? oppositeColor(game.playerColor) : game.playerColor;
    const pieces = info.draw
      ? `<img class="result-piece" src="assets/pieces/${pieceAssetName(pieceSet, 'wK')}" alt=""><span class="result-piece-sep"></span><img class="result-piece" src="assets/pieces/${pieceAssetName(pieceSet, 'bK')}" alt="">`
      : `<img class="result-piece is-winner" src="assets/pieces/${pieceAssetName(pieceSet, `${kingColor}K`)}" alt="">`;
    const body = document.createElement('div');
    body.className = `game-result-body is-${info.tone} reason-${info.reasonKey}`;
    body.innerHTML = `
      <div class="game-result-visual" aria-hidden="true">
        <span class="game-result-rays"></span>
        <div class="game-result-pieces">${pieces}</div>
        <span class="game-result-icon">${icon(info.iconName)}</span>
      </div>
      <span class="game-result-kicker">${t('game.resultKicker')}</span>
      <h3>${info.heading}</h3>
      <span class="game-result-reason">${icon(info.reasonIcon)}${info.reason}</span>
      <p class="game-result-message">${info.message}</p>
      <div class="result-meta">
        <span>${game.chess960 ? 'Chess960 · ' : ''}${moveCountLabel(game.ply)}</span>
        <span>${t('app.name')} · ${formatDate(game.createdAt)}</span>
        <span>${t('library.commentarySummary', { level: commentaryLevelLabel(game.commentaryMax) })}</span>
        <span>${t(this.analysisEnabled ? 'game.autoSavedAnalysisToast' : 'game.autoSavedToast')}</span>
      </div>
      <div class="result-diamond">${this.diamondBadgeHtml('result-dialog-diamond')}</div>
    `;
    const actions = [
      { label: t('common.newGame'), variant: 'btn-ghost', onClick: () => this.startNew({ ...(this.gameConfig ?? {}), startFen: STANDARD_START_FEN, chess960: false }) },
      { label: t('game.analyzeGame'), variant: 'btn-primary', primary: true, onClick: () => this.app.openAnalysisGame(game, game.title) },
    ];
    showModal({
      title: t('game.gameOverTitle'),
      body,
      className: `modal-result result-${info.tone} result-reason-${info.reasonKey}`,
      actions,
      onClose: () => {
        this.resultHandled = true;
      },
    });
  }

  showGameMenu() {
    if (!this.game) return;
    const actions = [];
    actions.push({
      label: `${icon('save')}${t('game.menuSave')}`,
      variant: 'btn-ghost',
      onClick: () => this.showSaveDialog(),
    });
    actions.push({
      label: `${icon('chart')}${t('game.menuAnalyze')}`,
      variant: 'btn-ghost',
      onClick: () => this.app.openAnalysisGame(this.game, this.game.title),
    });
    actions.push({
      label: `${icon('copy')}${t('game.copyGame')}`,
      variant: 'btn-ghost',
      onClick: () => this.copyGameText(),
    });
    actions.push({
      label: `${icon('upload')}${t('game.menuPaste')}`,
      variant: 'btn-ghost',
      onClick: () => this.openPasteGameDialog(),
    });
    if (!this.game.isOver) {
      actions.push({
        label: `${icon('door')}${t('game.menuClose')}`,
        variant: 'btn-ghost',
        onClick: () => this.showCloseGameDialog(),
      });
      actions.push({
        label: `${icon('flag')}${t('game.menuResign')}`,
        variant: 'btn-ghost',
        onClick: async () => {
          const confirmed = await confirmDialog({
            title: t('game.resignConfirmTitle'),
            message: t('game.resignConfirmText'),
            confirmLabel: t('game.resignConfirmAction'),
            danger: true,
          });
          if (confirmed) {
            this.searchToken += 1;
            this.playEngine?.cancelActive?.();
            this.game.resign(this.game.playerColor);
            this.handleGameOver();
          }
        },
      });
    }
    actions.push({
      label: `${icon('edit')}${t('boardEditor.title')}`,
      variant: 'btn-ghost',
      onClick: () => this.openBoardEditor(),
    });
    actions.push({
      label: `${icon('refresh')}${t('game.menuRestart')}`,
      variant: 'btn-ghost',
      onClick: () => this.restartGame(),
    });
    actions.push({
      label: `${icon('plus')}${t('game.menuNew')}`,
      variant: 'btn-ghost',
      onClick: async () => {
        const confirmed = await confirmDialog({
          title: t('game.newGameConfirmTitle'),
          message: t('game.newGameConfirmText'),
          confirmLabel: t('common.confirm'),
        });
        if (confirmed) this.startNew({ ...(this.gameConfig ?? {}), startFen: STANDARD_START_FEN, chess960: false });
      },
    });
    actions.push({
      label: `${icon('settings')}${t('game.menuSettings')}`,
      variant: 'btn-ghost',
      onClick: () => this.app.navigate('settings'),
    });
    actions.push({
      label: `${icon('home')}${t('game.menuHome')}`,
      variant: 'btn-ghost',
      onClick: () => this.app.navigate('home'),
    });
    showModal({ title: t('game.menu'), body: '<div class="menu-note"></div>', actions, className: 'modal-menu' });
  }

  /** Pregunta si guardar la partida actual y la reinicia con la misma configuración. */
  restartGame() {
    if (!this.game) return;
    const gameRef = this.game;
    const body = document.createElement('div');
    body.innerHTML = `<p class="modal-text">${t('game.restartText')}</p>`;
    let modal;
    modal = showModal({
      title: t('game.restartTitle'),
      body,
      className: 'modal-small modal-restart-game',
      actions: [
        { label: t('common.cancel'), variant: 'btn-ghost', close: false, onClick: () => modal.close() },
        { label: t('game.restartDiscard'), variant: 'btn-danger', close: false, onClick: () => { modal.close(); this.restartCurrentGame(gameRef, false); } },
        { label: t('game.restartSave'), variant: 'btn-primary', primary: true, close: false, onClick: () => { modal.close(); this.restartCurrentGame(gameRef, true); } },
      ],
    });
  }

  restartCurrentGame(gameRef, save) {
    if (!this.game || this.game !== gameRef) return;
    if (save) {
      const record = this.app.saveGame(this.game, this.game.title || undefined);
      if (!record) {
        showToast(t('library.saveFailed'), 'error');
        return;
      }
    } else {
      this.app.discardGameRecord?.(this.game);
    }
    this.startNew(this.gameConfig ?? {});
  }

  rivalSelectValue() {
    if (!this.game) return '';
    if (this.game.rivalId === 'standard' || this.game.rivalId === HUMAN_RIVAL_ID) {
      return `${this.game.rivalId}:${this.game.levelId}`;
    }
    return this.game.rivalId;
  }

  populateRivalSelect() {
    if (!this.rivalSelect) return;
    this.rivalSelect.replaceChildren();
    for (const level of LEVELS) {
      const option = document.createElement('option');
      option.value = `standard:${level.id}`;
      option.textContent = `${t('rivals.standard.name')} · ${t(`level.${level.id}.name`)}`;
      this.rivalSelect.append(option);
    }
    for (const level of LEVELS) {
      const option = document.createElement('option');
      option.value = `${HUMAN_RIVAL_ID}:${level.id}`;
      option.textContent = `${t('rivals.humano.name')} · ${t(`level.${level.id}.name`)} (${humanRatingLabel(level.id)} Lichess)`;
      this.rivalSelect.append(option);
    }
    for (const rival of RIVALS.filter((item) => item.id !== 'standard' && item.id !== HUMAN_RIVAL_ID)) {
      const option = document.createElement('option');
      option.value = rival.id;
      option.textContent = `${t(`rivals.${rival.id}.name`)} · ${rival.elo} Elo`;
      this.rivalSelect.append(option);
    }
    if (this.game) this.rivalSelect.value = this.rivalSelectValue();
  }

  diamondReasonLabel(reason) {
    return t(`diamond.reason.${reason || 'other'}`);
  }

  diamondConditionsTitle() {
    return t(this.game?.chess960 ? 'diamond.conditionsChess960' : 'diamond.conditions');
  }

  diamondBadgeHtml(extraClass = '') {
    if (!this.game) return '';
    const active = Boolean(this.game.diamond);
    const reason = this.diamondReasonLabel(this.game.diamondLossReason);
    const title = active ? this.diamondConditionsTitle() : t('diamond.lostTitle', { reason });
    const label = active ? t('diamond.badge') : t('diamond.lostWithReason', { reason });
    return `<span class="diamond-badge${active ? '' : ' is-lost'}${extraClass ? ` ${extraClass}` : ''}" title="${title}">${icon('diamond')}<span>${label}</span></span>`;
  }

  renderDiamondBadge() {
    if (!this.diamondBadge || !this.game) return;
    const active = Boolean(this.game.diamond);
    const reason = this.diamondReasonLabel(this.game.diamondLossReason);
    this.diamondBadge.className = `diamond-badge${active ? '' : ' is-lost'}`;
    this.diamondBadge.title = active ? this.diamondConditionsTitle() : t('diamond.lostTitle', { reason });
    this.diamondBadge.innerHTML = `${icon('diamond')}<span>${active ? t('diamond.badge') : t('diamond.lostBadge')}</span>`;
    if (this.diamondHelp) {
      this.diamondHelp.textContent = active ? t('diamond.help') : t('diamond.lostHelp', { reason });
    }
  }

  /** Retira la Partida Brillante al usar una ayuda y avisa al jugador. */
  breakDiamond(reason = 'other') {
    if (!this.game || !this.game.diamond) return;
    const changed = this.game.breakDiamond(reason);
    if (!changed) return;
    this.app.saveSessionFor(this.game);
    this.renderDiamondBadge();
    showToast(t('diamond.lostToast', { reason: this.diamondReasonLabel(reason) }), 'info', 3200);
  }

  /** Cambia el nivel de Stockfish durante la partida; solo invalida la Partida Brillante si ya empezó. */
  changeLevel(levelId) {
    if (!this.game || !LEVELS.some((level) => level.id === levelId) || this.game.levelId === levelId) return;
    if (this.game.ply > 0) this.breakDiamond('level');
    this.game.levelId = levelId;
    if (this.gameConfig) this.gameConfig.levelId = levelId;
    updateSettings({ preferredLevel: levelId }, { silent: true });
    this.afterOpponentChange();
  }

  /** Cambia el rival durante la partida; solo invalida la Partida Brillante si ya empezó. */
  changeRival(rivalId) {
    const rival = getRival(rivalId);
    if (!this.game || this.game.rivalId === rival.id) return;
    if (this.game.ply > 0) this.breakDiamond('rival');
    this.game.rivalId = rival.id;
    if (this.gameConfig) this.gameConfig.rivalId = rival.id;
    updateSettings({ preferredRival: rival.id }, { silent: true });
    this.afterOpponentChange();
  }

  /** El desplegable único de Rival incluye Stockfish con cada nivel y los perfiles humanos. */
  changeRivalSelection(value) {
    if (!this.game) return;
    const selection = String(value ?? '');
    for (const rivalId of ['standard', HUMAN_RIVAL_ID]) {
      const prefix = `${rivalId}:`;
      if (!selection.startsWith(prefix)) continue;
      const levelId = selection.slice(prefix.length);
      if (!LEVELS.some((level) => level.id === levelId)) return;
      const rivalChanged = this.game.rivalId !== rivalId;
      const levelChanged = this.game.levelId !== levelId;
      if (!rivalChanged && !levelChanged) return;
      if (this.game.ply > 0) this.breakDiamond(rivalChanged ? 'rival' : 'level');
      this.game.rivalId = rivalId;
      this.game.levelId = levelId;
      if (this.gameConfig) {
        this.gameConfig.rivalId = rivalId;
        this.gameConfig.levelId = levelId;
      }
      updateSettings({ preferredRival: rivalId, preferredLevel: levelId }, { silent: true });
      this.afterOpponentChange();
      return;
    }
    this.changeRival(selection);
  }

  afterOpponentChange() {
    if (!this.game) return;
    this.app.saveSessionFor(this.game);
    this.syncLiveOptions();
    this.renderHeader();
    this.renderPlayerBars();
    if (this.game.isEngineTurn && !this.game.isOver && !this.engineBusy) {
      this.maybeEngineMove();
    }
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

  /** Botón «Emitir o grabar»: barra compacta por defecto o paleta flotante ampliada. */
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

  /** Botón «Configurar posición»: paleta arrastrable inline por defecto o editor en ventana. */
  handleEditorButton() {
    if (this.inlineEditor) {
      this.closeInlineEditor();
      return;
    }
    this.breakDiamond('position');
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
    if (!this.game || this.inlineEditor) return;
    this.app.speech?.cancel?.();
    this.inlineTools.hidden = false;
    this.inlineStreamHost.hidden = true;
    this.inlineStreamHost.replaceChildren();
    this.inlineEditorHost.hidden = false;
    this.inlineEditor = new InlineBoardEditor({
      container: this.inlineEditorHost,
      board: this.board,
      initialFen: this.game.fen,
      turn: this.game.turn,
      pieceSet: getSettings().pieceSet,
      applyLabel: t('boardEditor.play'),
      allowChess960: true,
      allowPlayerColor: true,
      playerColor: this.game.playerColor ?? this.gameConfig?.color ?? null,
      onApply: (fen, meta) => this.applyInlineEditor(fen, meta),
      onCancel: () => this.closeInlineEditor(),
    });
    this.editorButton?.classList.add('is-active');
    this.editorButton?.setAttribute('aria-pressed', 'true');
    this.updateInlineToolsVisibility();
  }

  applyInlineEditor(fen, meta = {}) {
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
    const settings = getSettings();
    const config = this.gameConfig ?? {};
    const chess960 = Boolean(meta.chess960);
    this.closeInlineEditor({ restore: true });
    this.app.startGame({
      mode: config.mode === 'tutorial' ? 'tutorial' : 'engine',
      color: meta.color === 'b' || meta.color === 'w' ? meta.color : chess.turn(),
      levelId: config.levelId ?? settings.preferredLevel,
      timeControlId: config.timeControlId ?? settings.preferredTime ?? 'none',
      tutorId: config.tutorId ?? settings.preferredTutor,
      rivalId: config.rivalId ?? settings.preferredRival ?? 'standard',
      startFen: fen,
      chess960,
    });
    return true;
  }


  closeInlineEditor({ restore = true } = {}) {
    if (!this.inlineEditor) return;
    this.inlineEditor.destroy();
    this.inlineEditor = null;
    this.editorButton?.classList.remove('is-active');
    this.editorButton?.setAttribute('aria-pressed', 'false');
    this.updateInlineToolsVisibility();
    if (restore && this.game) this.renderBoard({ animate: false });
  }

  /** Abre el editor visual desde la posición actual y permite jugar o analizar la posición resultante. */
  openBoardEditor() {
    this.breakDiamond('position');
    this.app.speech?.cancel?.();
    const settings = getSettings();
    const config = this.gameConfig ?? {};
    const fen = this.game?.fen || STANDARD_START_FEN;
    openBoardEditorDialog({
      fen,
      engineApply: true,
      allowChess960: true,
      playerColor: this.game?.playerColor ?? config.color ?? null,
      onPlay: (value, meta = {}) => {
        const chess = new Chess(value);
        this.app.startGame({
          mode: config.mode === 'tutorial' ? 'tutorial' : 'engine',
          color: meta.color === 'b' || meta.color === 'w' ? meta.color : chess.turn(),
          levelId: config.levelId ?? settings.preferredLevel,
          timeControlId: config.timeControlId ?? settings.preferredTime ?? 'none',
          tutorId: config.tutorId ?? settings.preferredTutor,
          rivalId: config.rivalId ?? settings.preferredRival ?? 'standard',
          startFen: value,
          chess960: Boolean(meta.chess960),
        });
      },
      onAnalyze: (value, meta = {}) => {
        if (meta.chess960) return;
        const chess = new Chess(value);
        this.app.openAnalysisPgn(chess.pgn(), t('boardEditor.title'));
      },
    });
  }

  showCloseGameDialog() {
    if (!this.game || this.game.isOver) return;
    const body = document.createElement('div');
    body.innerHTML = `<p class="modal-text">${t('game.closeText')}</p>`;
    showModal({
      title: t('game.closeTitle'),
      body,
      className: 'modal-small modal-close-game',
      actions: [
        { label: t('common.cancel'), variant: 'btn-ghost', onClick: () => {} },
        {
          label: t('game.closeLose'),
          variant: 'btn-danger',
          onClick: async () => {
            const closed = await this.app.closeActiveGame('lose');
            if (closed) showToast(t('game.closeLostToast'), 'success');
          },
        },
        {
          label: t('game.closeSave'),
          variant: 'btn-primary',
          primary: true,
          onClick: async () => {
            const closed = await this.app.closeActiveGame('save');
            if (!closed) {
              showToast(t('library.saveFailed'), 'error');
              return;
            }
            showToast(t('game.closeSavedToast'), 'success');
          },
        },
      ],
    });
  }

  showSaveDialog() {
    if (!this.game) return;
    const body = document.createElement('div');
    const note = document.createElement('p');
    note.className = 'modal-text';
    note.textContent = t('game.savePositionText');
    const label = document.createElement('label');
    label.className = 'field-label';
    label.textContent = t('game.saveNameLabel');
    label.htmlFor = 'game-save-title';
    const input = document.createElement('input');
    input.id = 'game-save-title';
    input.type = 'text';
    input.value = this.game.title ?? '';
    input.placeholder = t('game.saveNamePlaceholder');
    label.append(input);
    body.append(note, label);
    let modal;
    const saveCurrent = () => {
      const title = input.value.trim();
      const record = this.app.saveGame(this.game, title || undefined);
      if (!record) showToast(t('library.saveFailed'), 'error');
      return record;
    };
    modal = showModal({
      title: t('game.saveDialogTitle'),
      body,
      className: 'modal-small modal-save-position',
      actions: [
        { label: t('common.cancel'), variant: 'btn-ghost', close: false, onClick: () => modal.close() },
        {
          label: t('game.saveAndExit'),
          variant: 'btn-ghost',
          close: false,
          onClick: async () => {
            if (!saveCurrent()) return;
            modal.close();
            const closed = await this.app.closeActiveGame('save');
            if (closed) showToast(t('game.closeSavedToast'), 'success');
          },
        },
        {
          label: t('game.saveAndAnalyze'),
          variant: 'btn-secondary',
          close: false,
          onClick: () => {
            if (!saveCurrent()) return;
            modal.close();
            this.app.openAnalysisGame(this.game, this.game.title);
          },
        },
        {
          label: t('game.saveAndStay'),
          variant: 'btn-primary',
          primary: true,
          close: false,
          onClick: () => {
            if (!saveCurrent()) return;
            modal.close();
            showToast(t('game.savePositionSuccess'), 'success');
          },
        },
      ],
    });
    setTimeout(() => input.focus(), 50);
  }

  closeCurrent() {
    this.app.speech?.cancel?.();
    this.closeInlineEditor({ restore: false });
    this.stopTimer();
    this.bookPanel.clear();
    this.searchToken += 1;
    this.analysisToken += 1;
    this.engineBusy = false;
    this.playEngine?.cancelActive?.();
    if (this.game) this.game.pauseClock();
    this.game = null;
    this.streamVariationFen = null;
    this.resultHandled = false;
    this.currentAnalysis = null;
    this.analysisEnabled = false;
    this.loadedGame = false;
    this.resetGameAnalysis();
    this.arrows = [];
    this.board.clearSelection();
    this.board.setArrows([]);
    this.coachFeed.innerHTML = '';
    this.moveList.innerHTML = '';
    if (this.resultBanner) {
      this.resultBanner.hidden = true;
      this.resultBanner.innerHTML = '';
    }
  }

  refresh() {
    if (!this.game) return;
    this.applyLiveOptions();
    this.renderAll({ animate: false });
    this.updateCoachToggle();
    this.updateEvalDisplay();
    if (this.activeTab === 'book') this.bookPanel.load();
  }

  refreshAppearance() {
    if (!this.game) return;
    this.renderAll({ animate: false });
  }

  refreshLanguage() {
    if (!this.game) return;
    this.populateRivalSelect();
    this.regenerateCoachEntries();
    this.renderAll({ animate: false });
    if (this.activeTab === 'book') this.bookPanel.load();
  }

  regenerateCoachEntries() {
    if (!this.game || !this.commentaryEnabled()) return;
    const history = this.game.chess.history();
    this.game.moveLog.forEach((move, index) => {
      const existing = this.game.getCoachEntry(index);
      const quality = existing?.quality ?? null;
      const opening = this.game.chess960 ? null : detectOpening(history.slice(0, index + 1));
      const text = describeMove({
        move,
        fenBefore: move.before,
        fenAfter: move.after,
        ply: index,
        quality,
        beforeAnalysis: this.app.getAnalystCached(move.before, Boolean(this.game?.chess960)),
        opening,
        previousOpening: this.game.chess960 || index === 0 ? null : detectOpening(history.slice(0, index)),
        commentaryLevel: getSettings().commentaryLevel,
        playerColor: this.game.playerColor,
        tutorId: this.game.tutorProfile,
      });
      this.game.setCoachEntry(index, {
        ...(existing ?? {}),
        san: move.san,
        color: move.color,
        text,
        quality,
      });
    });
  }
}
