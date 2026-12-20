/**
 * @file src/ui/explorerView.js
 * @summary Explorador de aperturas en árbol: datos de Lichess, evaluación profunda de Stockfish, tutor y juego.
 * @requires Chess, lichess, coach, openings, quality, ChessBoard, EvalBar, App y componentes.
 * @usedBy App.
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { fetchOpeningExplorer } from '../core/lichess.js';
import { describeMove } from '../core/coach.js';
import { buildStudyMoveSpeech } from '../core/tutorSpeech.js';
import { detectOpening } from '../core/openings.js';
import { classifyMove } from '../core/quality.js';
import { getSettings } from '../core/settings.js';
import { getLanguage, t } from '../core/i18n/index.js';
import { formatPercent, formatShare, friendlyMoveName } from '../core/moveText.js';
import { humanizeTutorText } from '../core/tutorSpeechHumanize.js';
import { getDueRepertoire } from '../core/repertoire.js';
import { openRepertoireDialog, openSaveRepertoireDialog } from './repertoireView.js';
import { openBoardEditorDialog } from './boardEditorView.js';
import { enginePositionIssue, enginePositionErrorMessageKey } from '../core/positionSupport.js';
import { EvalBar, promotionDialog, showToast } from './components.js';
import { ChessBoard } from './board.js';
import { applyBoardAppearance, evalTextFromAnalysis } from './render.js';

const EVAL_OPTIONS = { profile: 'normal', depth: 16, movetime: 1600 };
const MAX_EVAL_BRANCHES = 4;

/** Explorador con árbol de variantes, evaluación por nodo y puente directo a análisis y juego. */
export class ExplorerView {
  constructor(app) {
    this.app = app;
    this.boardEl = document.getElementById('explorer-board');
    this.statusEl = document.getElementById('explorer-status');
    this.openingEl = document.getElementById('explorer-opening');
    this.statsEl = document.getElementById('explorer-stats');
    this.movesEl = document.getElementById('explorer-moves');
    this.pathEl = document.getElementById('explorer-path');
    this.evaluateButton = document.getElementById('explorer-evaluate');
    this.engineStatusEl = document.getElementById('explorer-engine-status');
    this.engineLinesEl = document.getElementById('explorer-engine-lines');
    this.evalSummaryEl = document.getElementById('explorer-eval-summary');
    this.gamesEl = document.getElementById('explorer-games');
    this.saveLineButton = document.getElementById('explorer-save-line');
    this.repertoireButton = document.getElementById('explorer-open-repertoire');
    this.repertoireDue = document.getElementById('explorer-repertoire-due');
    this.tutorEl = document.getElementById('explorer-tutor');
    this.chess = new Chess();
    this.stack = [];
    this.explorer = null;
    this.loading = false;
    this.requestToken = 0;
    this.evalToken = 0;
    this.promotionOpen = false;
    this.tutorText = '';
    this.tutorSpokenText = '';
    this.currentAnalysis = null;
    this.evaluationCache = new Map();
    this.board = new ChessBoard(this.boardEl, {
      interactive: true,
      orientation: 'w',
      pieceSet: getSettings().pieceSet,
      showCoordinates: true,
      animate: true,
      onSelect: (square) => this.handleSelect(square),
      onMove: (move) => this.handleBoardMove(move),
    });
    this.evalBar = new EvalBar(document.getElementById('explorer-evalbar-slot'), { orientation: 'w' });
    this.applyAppearance();
    this.bind();
  }

  bind() {
    document.getElementById('explorer-back').addEventListener('click', () => this.app.navigateBack());
    document.getElementById('explorer-reset').addEventListener('click', () => this.reset());
    document.getElementById('explorer-back-move').addEventListener('click', () => this.back());
    document.getElementById('explorer-analyze').addEventListener('click', () => this.analyze());
    document.getElementById('explorer-play').addEventListener('click', () => this.playFromHere());
    document.getElementById('explorer-play-tutor').addEventListener('click', () => this.playFromHere('tutorial'));
    document.getElementById('explorer-listen').addEventListener('click', () => this.listen());
    document.getElementById('explorer-editor').addEventListener('click', () => this.openEditor());
    this.evaluateButton.addEventListener('click', () => this.evaluatePosition());
    this.saveLineButton.addEventListener('click', () => this.saveLine());
    this.repertoireButton.addEventListener('click', () => {
      openRepertoireDialog({ onChange: () => this.updateRepertoireBadge() });
    });
    this.movesEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-explorer-san]');
      if (button) this.playSan(button.dataset.explorerSan);
    });
    this.pathEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-explorer-ply]');
      if (button) this.goToPly(Number(button.dataset.explorerPly));
    });
  }

  activate() {
    this.applyAppearance();
    this.render({ fetchStats: true });
  }

  deactivate() {
    this.requestToken += 1;
    this.evalToken += 1;
  }

  refresh() {
    this.applyAppearance();
    this.render({ fetchStats: false });
  }

  refreshLanguage() {
    this.applyAppearance();
    this.render({ fetchStats: true });
  }

  refreshAppearance() {
    this.applyAppearance();
  }

  applyAppearance() {
    applyBoardAppearance(this.boardEl, getSettings(), this.board);
  }

  /** Vuelve a la posición inicial y limpia evaluación y selección. */
  reset() {
    this.requestToken += 1;
    this.evalToken += 1;
    this.chess = new Chess();
    this.stack = [];
    this.explorer = null;
    this.currentAnalysis = null;
    this.render({ fetchStats: true });
  }

  /**
   * Repinta tablero, ruta, evaluación y lista de jugadas.
   * @param {{fetchStats?: boolean}} options Si es falso, no consulta la base externa.
   */
  render({ fetchStats = true } = {}) {
    const chess = this.chess;
    const fen = chess.fen();
    this.currentAnalysis = this.evaluationCache.get(fen) ?? null;
    this.board.setPosition(fen, { animate: false });
    this.board.setLegalMoves([]);
    this.board.setSelectableColor(chess.turn());
    const last = this.stack[this.stack.length - 1];
    this.board.setLastMove(last ? { from: last.from, to: last.to } : null);
    this.board.setCheck(chess.inCheck() ? findKingSquare(chess, chess.turn()) : null);
    this.board.setArrows(this.arrowsFor(this.currentAnalysis));
    this.statusEl.textContent = chess.isGameOver()
      ? t('explorer.gameOver')
      : t('explorer.turn', { color: t(chess.turn() === 'w' ? 'common.white' : 'common.black') });
    document.getElementById('explorer-back-move').disabled = !this.stack.length;
    document.getElementById('explorer-analyze').disabled = !this.stack.length;
    this.evaluateButton.disabled = !this.explorer?.moves?.length;
    this.evalBar.setAnalysis(this.currentAnalysis);
    this.renderTutor();
    this.renderPath();
    this.renderEvaluationUi();
    this.updateRepertoireBadge();
    if (fetchStats) this.loadExplorer();
    else this.renderExplorer();
  }

  renderTutor() {
    const last = this.stack[this.stack.length - 1];
    this.tutorText = last ? last.text : t('explorer.tutorStart');
    this.tutorSpokenText = last
      ? (last.spoken || buildStudyMoveSpeech({ san: last.san, coachText: last.text }))
      : humanizeTutorText(this.tutorText, getLanguage());
    this.tutorEl.textContent = this.tutorText;
  }

  renderPath() {
    if (!this.pathEl) return;
    this.pathEl.replaceChildren();
    const start = document.createElement('button');
    start.type = 'button';
    start.className = `explorer-path-node${this.stack.length ? '' : ' is-active'}`;
    start.dataset.explorerPly = '0';
    start.textContent = t('explorer.start');
    this.pathEl.append(start);
    this.stack.forEach((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `explorer-path-node${index === this.stack.length - 1 ? ' is-active' : ''}`;
      button.dataset.explorerPly = String(index + 1);
      button.textContent = `${Math.floor(index / 2) + 1}${item.color === 'w' ? '.' : '…'} ${item.san}`;
      this.pathEl.append(button);
    });
  }

  updateRepertoireBadge() {
    if (this.saveLineButton) this.saveLineButton.disabled = !this.stack.length;
    if (this.repertoireDue) {
      const due = getDueRepertoire().length;
      this.repertoireDue.hidden = !due;
      this.repertoireDue.textContent = String(due);
    }
  }

  /** Carga una FEN concreta y actualiza la evaluación y las respuestas disponibles. */
  loadFen(fen) {
    this.evalToken += 1;
    this.requestToken += 1;
    this.chess = new Chess(fen);
    this.stack = [];
    this.explorer = null;
    this.currentAnalysis = this.evaluationCache.get(this.chess.fen()) ?? null;
    this.render({ fetchStats: true });
  }

  /** Abre el editor visual con la posición actual y aplica el resultado al confirmar. */
  openEditor() {
    openBoardEditorDialog({
      fen: this.chess.fen(),
      applyLabel: t('explorer.editorApply'),
      onApply: (fen) => this.loadFen(fen),
      onPlay: (fen) => {
        const chess = new Chess(fen);
        this.app.startGame({
          mode: 'engine',
          color: chess.turn(),
          startFen: fen,
          levelId: getSettings().preferredLevel,
          tutorId: getSettings().preferredTutor,
        });
      },
      onAnalyze: (fen) => {
        const chess = new Chess(fen);
        this.app.openAnalysisPgn(chess.pgn(), t('explorer.position'));
      },
    });
  }

  /** Guarda en el repertorio local la secuencia desde la posición inicial hasta la actual. */
  saveLine() {
    if (!this.stack.length) return;
    const moves = this.stack.map((item) => item.san);
    const startFen = new Chess().fen();
    const openingText = this.openingEl.textContent?.trim() ?? '';
    const isGeneric = !openingText || openingText === t('explorer.position') || openingText === t('explorer.loading') || openingText === t('explorer.offline');
    const name = isGeneric ? `${t('repertoire.unnamed')} ${moves.slice(0, 4).join(' ')}` : openingText;
    openSaveRepertoireDialog({
      name,
      startFen,
      moves,
      onSaved: () => this.updateRepertoireBadge(),
    });
  }

  setEngineStatus(message, { error = false } = {}) {
    if (!this.engineStatusEl) return;
    this.engineStatusEl.hidden = !message;
    this.engineStatusEl.textContent = message || '';
    this.engineStatusEl.classList.toggle('is-error', Boolean(error));
  }

  renderEvaluationUi() {
    const analysis = this.currentAnalysis;
    this.evalBar.setAnalysis(analysis);
    this.board.setArrows(this.arrowsFor(analysis));
    if (this.evalSummaryEl) {
      this.evalSummaryEl.hidden = !analysis;
      if (analysis) {
        const evalText = evalTextFromAnalysis(analysis);
        const best = analysis.bestSan ? ` · ${t('explorer.bestMove', { san: friendlyMoveName(analysis.bestSan) })}` : '';
        this.evalSummaryEl.textContent = `${t('explorer.evalSummary', { eval: evalText, depth: analysis.depth ?? 0 })}${best}`;
      } else {
        this.evalSummaryEl.textContent = '';
      }
    }
    if (this.engineLinesEl) {
      this.engineLinesEl.replaceChildren();
      const lines = analysis?.lines?.slice(0, 2) ?? [];
      this.engineLinesEl.hidden = !lines.length;
      for (const line of lines) {
        const row = document.createElement('div');
        row.className = 'explorer-engine-line';
        const score = document.createElement('span');
        score.className = 'explorer-engine-score';
        score.textContent = evalTextFromAnalysis(line);
        const pv = document.createElement('span');
        pv.className = 'explorer-engine-pv';
        pv.textContent = (line.pvSan ?? []).slice(0, 7).join(' ') || '—';
        row.append(score, pv);
        this.engineLinesEl.append(row);
      }
    }
  }

  arrowsFor(analysis) {
    const best = analysis?.bestMove;
    if (!best?.from || !best?.to) return [];
    return [{ from: best.from, to: best.to, color: 'rgba(224, 177, 92, .92)', width: 0.18 }];
  }

  async loadExplorer() {
    const token = ++this.requestToken;
    this.loading = true;
    this.explorer = null;
    this.openingEl.textContent = t('explorer.loading');
    this.statsEl.textContent = '';
    this.movesEl.replaceChildren();
    this.gamesEl.hidden = true;
    this.evaluateButton.disabled = true;
    this.setEngineStatus('');
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.loading = false;
      const local = detectOpening(this.chess.history());
      this.openingEl.textContent = local?.name ? local.name : t('explorer.offline');
      this.statsEl.textContent = t('explorer.offlineHelp');
      this.movesEl.replaceChildren();
      this.gamesEl.hidden = true;
      this.evaluateButton.disabled = true;
      return;
    }
    try {
      const data = await fetchOpeningExplorer(this.chess.fen(), { topGames: 3 });
      if (token !== this.requestToken) return;
      this.explorer = data;
      this.loading = false;
      this.renderExplorer();
    } catch (error) {
      console.error(error);
      if (token !== this.requestToken) return;
      this.loading = false;
      const local = detectOpening(this.chess.history());
      this.openingEl.textContent = local?.name ? local.name : t('explorer.offline');
      this.statsEl.textContent = t('explorer.offlineHelp');
      this.movesEl.replaceChildren();
      this.gamesEl.hidden = true;
      this.evaluateButton.disabled = true;
    }
  }

  renderExplorer() {
    const data = this.explorer;
    if (!data) {
      const local = detectOpening(this.chess.history());
      this.openingEl.textContent = local?.name ?? t('explorer.offline');
      this.renderPath();
      return;
    }
    const locale = document.documentElement.lang || 'es';
    const openingName = data.opening?.name || detectOpening(this.chess.history())?.name || t('explorer.position');
    const eco = data.opening?.eco ? `${data.opening.eco} · ` : '';
    this.openingEl.textContent = `${eco}${openingName}`;
    const total = (data.white ?? 0) + (data.draws ?? 0) + (data.black ?? 0);
    this.statsEl.textContent = total > 0
      ? t('explorer.stats', {
        total: total.toLocaleString(locale),
        white: formatPercent(data.white, total),
        draw: formatPercent(data.draws, total),
        black: formatPercent(data.black, total),
      })
      : t('explorer.noGames');
    this.renderMoves(data, total);
    this.renderExamples(data);
    const hasMoves = Array.isArray(data.moves) && data.moves.length > 0;
    this.evaluateButton.disabled = !hasMoves;
    this.renderPath();
    this.renderEvaluationUi();
  }

  renderMoves(data, positionTotal) {
    this.movesEl.replaceChildren();
    const moves = Array.isArray(data?.moves) ? data.moves.slice(0, 8) : [];
    if (!moves.length) {
      const empty = document.createElement('p');
      empty.className = 'field-help';
      empty.textContent = t('explorer.noMoves');
      this.movesEl.append(empty);
      return;
    }
    const locale = document.documentElement.lang || 'es';
    const total = positionTotal || moves.reduce((sum, move) => sum + moveTotalOf(move), 0);
    const fen = this.chess.fen();
    moves.forEach((move, index) => {
      const moveTotal = moveTotalOf(move);
      const popularity = total ? Math.round((moveTotal / total) * 100) : 0;
      const shareText = formatShare(moveTotal, total);
      const quality = this.moveVerdict(fen, move);
      const childFen = this.childFen(fen, move.san);
      const childAnalysis = childFen ? this.evaluationCache.get(childFen) : null;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `explorer-node${index === 0 ? ' is-mainline' : ''}`;
      button.dataset.explorerSan = move.san;
      button.style.setProperty('--popularity', `${Math.max(4, popularity)}%`);
      button.setAttribute('aria-label', `${friendlyMoveName(move.san)}. ${t('explorer.moveStatSummary', {
        total: moveTotal.toLocaleString(locale),
        white: formatPercent(move.white, moveTotal),
        draw: formatPercent(move.draws, moveTotal),
        black: formatPercent(move.black, moveTotal),
      })}`);

      const top = document.createElement('div');
      top.className = 'explorer-node-top';
      const rank = document.createElement('span');
      rank.className = 'explorer-node-rank';
      rank.textContent = index === 0 ? t('explorer.mainBranch') : `#${index + 1}`;
      const share = document.createElement('span');
      share.className = 'explorer-node-share';
      share.textContent = shareText;
      top.append(rank, share);

      const nameRow = document.createElement('div');
      nameRow.className = 'explorer-node-name';
      const name = document.createElement('strong');
      name.textContent = friendlyMoveName(move.san);
      const san = document.createElement('span');
      san.className = 'explorer-move-san';
      san.textContent = move.san;
      nameRow.append(name, san);

      const scoreBar = document.createElement('div');
      scoreBar.className = 'explorer-scorebar';
      scoreBar.title = t('explorer.moveStatSummary', {
        total: moveTotal.toLocaleString(locale),
        white: formatPercent(move.white, moveTotal),
        draw: formatPercent(move.draws, moveTotal),
        black: formatPercent(move.black, moveTotal),
      });
      for (const [key, value] of [['white', move.white], ['draw', move.draws], ['black', move.black]]) {
        const part = document.createElement('span');
        part.className = `explorer-score-${key}`;
        part.style.width = `${moveTotal ? (value / moveTotal) * 100 : 0}%`;
        scoreBar.append(part);
      }

      const meta = document.createElement('span');
      meta.className = 'explorer-node-meta';
      meta.textContent = `${moveTotal.toLocaleString(locale)} · ${formatPercent(move.white, moveTotal)} / ${formatPercent(move.draws, moveTotal)} / ${formatPercent(move.black, moveTotal)}`;

      const verdictRow = document.createElement('div');
      verdictRow.className = 'explorer-node-verdicts';
      if (quality) {
        const badge = document.createElement('span');
        badge.className = `quality quality-${quality.key} explorer-verdict`;
        badge.textContent = `${quality.symbol} ${t(`quality.${quality.key}`)}`;
        verdictRow.append(badge);
      }
      if (childAnalysis) {
        const evalBadge = document.createElement('span');
        evalBadge.className = 'explorer-node-eval';
        evalBadge.textContent = evalTextFromAnalysis(childAnalysis);
        verdictRow.append(evalBadge);
      }

      button.append(top, nameRow, scoreBar, meta);
      if (move.opening?.name) {
        const opening = document.createElement('small');
        opening.className = 'explorer-node-opening';
        opening.textContent = `${move.opening.eco ? `${move.opening.eco} · ` : ''}${move.opening.name}`;
        button.append(opening);
      }
      if (verdictRow.childElementCount) button.append(verdictRow);
      this.movesEl.append(button);
    });
  }

  renderExamples(data) {
    if (!this.gamesEl) return;
    this.gamesEl.replaceChildren();
    const games = Array.isArray(data?.topGames) ? data.topGames.slice(0, 3) : [];
    if (!games.length) {
      this.gamesEl.hidden = true;
      return;
    }
    this.gamesEl.hidden = false;
    const heading = document.createElement('h4');
    heading.textContent = t('explorer.exampleGames');
    const list = document.createElement('div');
    list.className = 'explorer-games-list';
    for (const game of games) {
      if (!game?.id) continue;
      const link = document.createElement('a');
      link.className = 'explorer-game-link';
      link.href = `https://lichess.org/${encodeURIComponent(game.id)}`;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      const white = game.white?.name ?? t('common.white');
      const black = game.black?.name ?? t('common.black');
      const year = game.year ? ` · ${game.year}` : '';
      link.textContent = `${white} — ${black}${year}`;
      list.append(link);
    }
    if (list.childElementCount) this.gamesEl.append(heading, list);
    else this.gamesEl.hidden = true;
  }

  moveVerdict(fen, move) {
    const childFen = this.childFen(fen, move.san);
    const before = this.evaluationCache.get(fen);
    const after = childFen ? this.evaluationCache.get(childFen) : null;
    if (!before || !after) return null;
    try {
      const chess = new Chess(fen);
      const moveObj = chess.move(move.san);
      if (!moveObj) return null;
      return classifyMove({
        before,
        after,
        move: moveObj,
        fenBefore: fen,
        fenAfter: childFen,
      });
    } catch {
      return null;
    }
  }

  childFen(fen, san) {
    try {
      const chess = new Chess(fen);
      const move = chess.move(san);
      return move ? chess.fen() : null;
    } catch {
      return null;
    }
  }

  async analyzeFen(analyst, fen, priority) {
    if (this.evaluationCache.has(fen)) return this.evaluationCache.get(fen);
    const analysis = await analyst.analyze(fen, { ...EVAL_OPTIONS, priority });
    this.evaluationCache.set(fen, analysis);
    return analysis;
  }

  /** Comprueba que la FEN actual puede enviarse a Stockfish antes de analizar o jugar. */
  ensureEnginePosition() {
    const issue = enginePositionIssue(this.chess.fen());
    if (!issue) return true;
    showToast(t(enginePositionErrorMessageKey(issue)), 'error', 6000);
    return false;
  }

  async evaluatePosition() {
    if (!this.explorer?.moves?.length) return;
    if (!this.ensureEnginePosition()) return;
    const token = ++this.evalToken;
    const fen = this.chess.fen();
    this.evaluateButton.disabled = true;
    this.setEngineStatus(t('explorer.evaluating'));
    try {
      const analyst = await this.app.ensureAnalyst();
      const before = await this.analyzeFen(analyst, fen, 9);
      if (token !== this.evalToken) return;
      this.currentAnalysis = before;
      this.renderEvaluationUi();
      if (this.explorer) this.renderMoves(this.explorer, (this.explorer.white ?? 0) + (this.explorer.draws ?? 0) + (this.explorer.black ?? 0));
      const branches = this.explorer.moves.slice(0, MAX_EVAL_BRANCHES);
      for (let index = 0; index < branches.length; index += 1) {
        if (token !== this.evalToken) return;
        const branch = branches[index];
        const childFen = this.childFen(fen, branch.san);
        if (!childFen) continue;
        this.setEngineStatus(t('explorer.evaluatingBranch', { current: index + 1, total: branches.length }));
        await this.analyzeFen(analyst, childFen, 4);
        if (token !== this.evalToken) return;
        if (this.explorer) this.renderMoves(this.explorer, (this.explorer.white ?? 0) + (this.explorer.draws ?? 0) + (this.explorer.black ?? 0));
      }
      if (token !== this.evalToken) return;
      this.setEngineStatus(t('explorer.evaluationDone'));
      this.evaluateButton.disabled = false;
    } catch (error) {
      console.error(error);
      if (token !== this.evalToken) return;
      this.setEngineStatus(t('explorer.evaluateError'), { error: true });
      this.evaluateButton.disabled = false;
    }
  }

  handleSelect(square) {
    if (this.promotionOpen) return;
    this.board.setLegalMoves(this.chess.moves({ square, verbose: true }));
  }

  async handleBoardMove(payload) {
    if (this.promotionOpen) return;
    let promotion = payload.promotion;
    if (payload.needsPromotion) {
      this.promotionOpen = true;
      this.board.setInteractive(false);
      promotion = await promotionDialog(this.chess.turn(), getSettings().pieceSet);
      this.promotionOpen = false;
      this.board.setInteractive(true);
      if (!promotion) {
        this.render({ fetchStats: false });
        return;
      }
    }
    const fenBefore = this.chess.fen();
    const beforeSan = this.chess.history();
    const probe = new Chess(fenBefore);
    let move;
    try {
      move = probe.move({ from: payload.from, to: payload.to, promotion });
    } catch {
      move = null;
    }
    if (!move) return;
    this.evalToken += 1;
    const opening = detectOpening([...beforeSan, move.san]);
    const previousOpening = beforeSan.length ? detectOpening(beforeSan) : null;
    const level = getSettings().commentaryLevel;
    const text = describeMove({
      move,
      fenBefore,
      fenAfter: probe.fen(),
      ply: beforeSan.length,
      quality: null,
      beforeAnalysis: null,
      opening,
      previousOpening,
      playerColor: null,
      commentaryLevel: level === 'normal' ? 'extended' : level,
    });
    const spoken = buildStudyMoveSpeech({ san: move.san, coachText: text });
    this.chess = probe;
    this.stack.push({ from: move.from, to: move.to, san: move.san, color: move.color, ply: beforeSan.length, text, spoken });
    this.render({ fetchStats: true });
    if (getSettings().speechEnabled) this.app.speak(spoken, { silent: true });
  }

  playSan(san) {
    const probe = new Chess(this.chess.fen());
    let move;
    try {
      move = probe.move(san);
    } catch {
      move = null;
    }
    if (!move) return;
    this.handleBoardMove({ from: move.from, to: move.to, promotion: move.promotion });
  }

  back() {
    this.goToPly(this.stack.length - 1);
  }

  goToPly(ply) {
    if (!Number.isFinite(ply) || ply < 0 || ply >= this.stack.length) return;
    this.evalToken += 1;
    this.requestToken += 1;
    this.stack = this.stack.slice(0, ply);
    const replay = new Chess();
    this.stack.forEach((item) => {
      try { replay.move(item.san); } catch {}
    });
    this.chess = replay;
    this.render({ fetchStats: true });
  }

  /** Abre la posición actual en la vista de análisis con la línea recorrida. */
  analyze() {
    if (!this.ensureEnginePosition()) return;
    const pgn = this.chess.pgn();
    const title = this.openingEl.textContent?.trim() || t('explorer.title');
    this.app.openAnalysisPgn(pgn, title);
  }

  /** Inicia una partida desde la FEN actual; `mode` decide motor o tutor. */
  playFromHere(mode = 'engine') {
    if (!this.ensureEnginePosition()) return;
    if (this.chess.isGameOver()) {
      showToast(t('explorer.gameOver'), 'info');
      return;
    }
    this.app.startGame({
      mode,
      color: this.chess.turn(),
      startFen: this.chess.fen(),
      levelId: getSettings().preferredLevel,
      tutorId: getSettings().preferredTutor,
    });
  }

  listen() {
    const text = this.tutorSpokenText || buildStudyMoveSpeech({ san: this.stack[this.stack.length - 1]?.san, coachText: this.tutorText });
    this.app.speak(text, { silent: true });
  }
}

function moveTotalOf(move) {
  return (move?.white ?? 0) + (move?.draws ?? 0) + (move?.black ?? 0);
}

function findKingSquare(chess, color) {
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell?.type === 'k' && cell.color === color) return cell.square;
    }
  }
  return null;
}
