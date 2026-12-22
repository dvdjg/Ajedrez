/**
 * @file src/ui/gameBookPanel.js
 * @summary Pestaña «Jugadas reales» de la partida: árbol de maestros, evaluación, partidas de Lichess y repertorio.
 * @requires Chess, lichess, coach, quality, repertoire, i18n, render y componentes de GameView.
 * @usedBy GameView.
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { fetchOpeningExplorer } from '../core/lichess.js';
import { detectOpening } from '../core/openings.js';
import { classifyMove } from '../core/quality.js';
import { enginePositionIssue, enginePositionErrorMessageKey } from '../core/positionSupport.js';
import { STANDARD_START_FEN } from '../core/startPositions.js';
import { getDueRepertoire } from '../core/repertoire.js';
import { formatPercent, formatShare, friendlyMoveName } from '../core/moveText.js';
import { t } from '../core/i18n/index.js';
import { evalTextFromAnalysis } from './render.js';
import { showToast } from './components.js';
import { openRepertoireDialog, openSaveRepertoireDialog } from './repertoireView.js';

const EVAL_OPTIONS = { profile: 'normal', depth: 16, movetime: 1600 };
const MAX_EVAL_BRANCHES = 4;

/**
 * Panel de la pestaña «Jugadas reales» de una partida. Reúne el explorador de maestros de Lichess
 * integrado en la partida: respuestas habituales, evaluación Stockfish, partidas reales enlazadas,
 * repertorio y una síntesis del tutor. Mantiene tokens para descartar respuestas de posiciones anteriores.
 */
export class GameBookPanel {
  /** @param {{app: object, game?: object|null, gameConfig?: object|null}} view Vista propietaria del panel. */
  constructor(view, options = {}) {
    this.view = view;
    this.root = options.root ?? document;
    this.prefix = options.prefix ?? 'game-book-';
    this.isActive = options.isActive ?? (() => this.view.activeTab === 'book');
    const el = (name) => this.root.querySelector(`#${this.prefix}${name}`);
    this.content = el('content');
    this.openingEl = el('opening');
    this.evaluateButton = el('evaluate');
    this.engineStatusEl = el('engine-status');
    this.evalSummaryEl = el('eval-summary');
    this.engineLinesEl = el('engine-lines');
    this.gamesEl = el('games');
    this.saveButton = el('save-line');
    this.repertoireButton = el('open-repertoire');
    this.repertoireDue = el('repertoire-due');
    this.token = 0;
    this.evalToken = 0;
    this.selected = null;
    this.data = null;
    this.openingName = '';
    this.evaluationCache = new Map();
    this.content?.addEventListener('click', (event) => {
      const playButton = event.target.closest('[data-book-play]');
      if (playButton) {
        this.play(playButton.dataset.bookPlay);
        return;
      }
      const preview = event.target.closest('[data-book-preview]');
      if (preview) this.preview(preview.dataset.bookPreview);
    });
    this.evaluateButton?.addEventListener('click', () => this.evaluatePosition());
    this.saveButton?.addEventListener('click', () => this.saveLine());
    this.repertoireButton?.addEventListener('click', () => {
      openRepertoireDialog({ onChange: () => this.updateRepertoireBadge() });
    });
    this.updateRepertoireBadge();
  }

  /** Invalida las peticiones en curso incrementando los tokens de la instancia. */
  cancel() {
    this.token += 1;
    this.evalToken += 1;
  }

  /** Cancela cargas pendientes y vacía el contenido de la pestaña. */
  clear() {
    this.cancel();
    this.selected = null;
    this.data = null;
    this.openingName = '';
    this.evaluationCache.clear();
    this.content?.replaceChildren();
    this.clearEvaluationUi();
    this.renderGames(null);
    if (this.openingEl) this.openingEl.textContent = '';
    this.updateActions();
  }

  /** Sustituye el contenido por un mensaje de estado en texto plano. */
  message(text) {
    if (!this.content) return;
    const p = document.createElement('p');
    p.className = 'field-help';
    p.textContent = text;
    this.content.replaceChildren(p);
  }

  setEngineStatus(message = '', error = false) {
    if (!this.engineStatusEl) return;
    this.engineStatusEl.hidden = !message;
    this.engineStatusEl.textContent = message || '';
    this.engineStatusEl.classList.toggle('is-error', Boolean(error));
  }

  clearEvaluationUi() {
    this.setEngineStatus('');
    if (this.evalSummaryEl) {
      this.evalSummaryEl.hidden = true;
      this.evalSummaryEl.textContent = '';
    }
    if (this.engineLinesEl) {
      this.engineLinesEl.hidden = true;
      this.engineLinesEl.replaceChildren();
    }
    if (this.evaluateButton) this.evaluateButton.disabled = true;
  }

  updateActions() {
    const hasMoves = Boolean(this.view.game?.moveLog?.length) && !this.view.game?.chess960;
    if (this.saveButton) this.saveButton.disabled = !hasMoves;
    this.updateRepertoireBadge();
  }

  updateRepertoireBadge() {
    if (!this.repertoireDue) return;
    const due = getDueRepertoire().length;
    this.repertoireDue.hidden = !due;
    this.repertoireDue.textContent = String(due);
  }

  /** Carga las respuestas habituales y las partidas reales para la posición actual. */
  async load() {
    const game = this.view.game;
    if (!game || !this.content) return;
    const token = ++this.token;
    const evalToken = ++this.evalToken;
    const fen = game.fen;
    this.selected = null;
    this.data = null;
    this.clearEvaluationUi();
    this.renderGames(null);
    this.updateActions();
    if (game.chess960) {
      this.message(t('game.bookChess960Unavailable'));
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.message(t('game.bookOffline'));
      return;
    }
    this.message(t('game.bookLoading'));
    try {
      const data = await fetchOpeningExplorer(fen, { topGames: 3 });
      if (token !== this.token || evalToken !== this.evalToken || this.view.game !== game || game.fen !== fen || !this.isActive()) return;
      this.data = data;
      this.render(data);
    } catch (error) {
      console.error(error);
      if (token !== this.token || evalToken !== this.evalToken || this.view.game !== game || game.fen !== fen) return;
      this.message(t('game.bookOffline'));
    }
  }

  openingLabel(data, game) {
    const opening = data?.opening ?? detectOpening(game?.chess?.history?.() ?? []);
    if (!opening?.name) return '';
    return `${opening.eco ? `${opening.eco} · ` : ''}${opening.name}`;
  }

  render(data) {
    if (!this.content) return;
    const game = this.view.game;
    const fen = game?.fen ?? '';
    this.content.replaceChildren();
    this.openingName = this.openingLabel(data, game);
    if (this.openingEl) this.openingEl.textContent = this.openingName;
    this.updateActions();
    this.renderGames(data);
    this.renderEvaluationUi();
    const moves = Array.isArray(data?.moves) ? data.moves.slice(0, 5) : [];
    if (this.evaluateButton) this.evaluateButton.disabled = !moves.length;
    if (!moves.length) {
      this.message(t('game.bookNoMoves'));
      return;
    }
    const locale = document.documentElement.lang || 'es';
    const total = (data.white ?? 0) + (data.draws ?? 0) + (data.black ?? 0);
    if (total > 0) {
      const summary = document.createElement('p');
      summary.className = 'field-help';
      summary.textContent = t('explorer.stats', {
        total: total.toLocaleString(locale),
        white: formatPercent(data.white, total),
        draw: formatPercent(data.draws, total),
        black: formatPercent(data.black, total),
      });
      this.content.append(summary);
    }
    for (const move of moves) {
      const moveTotal = (move.white ?? 0) + (move.draws ?? 0) + (move.black ?? 0);
      const share = total ? Math.round((moveTotal / total) * 100) : 0;
      const shareText = formatShare(moveTotal, total);
      const row = document.createElement('div');
      row.className = `game-book-row${this.selected === move.san ? ' is-selected' : ''}`;
      row.dataset.bookSan = move.san;

      const main = document.createElement('button');
      main.type = 'button';
      main.className = 'game-book-main';
      main.dataset.bookPreview = move.san;
      main.setAttribute('aria-label', `${friendlyMoveName(move.san)}. ${t('explorer.moveStatSummary', {
        total: moveTotal.toLocaleString(locale),
        white: formatPercent(move.white, moveTotal),
        draw: formatPercent(move.draws, moveTotal),
        black: formatPercent(move.black, moveTotal),
      })}`);
      const top = document.createElement('span');
      top.className = 'game-book-top';
      const name = document.createElement('strong');
      name.textContent = friendlyMoveName(move.san);
      const san = document.createElement('span');
      san.className = 'game-book-san';
      san.textContent = move.san;
      const pctEl = document.createElement('span');
      pctEl.className = 'game-book-share';
      pctEl.textContent = shareText;
      top.append(name, san, pctEl);
      const bar = document.createElement('span');
      bar.className = 'game-book-bar';
      const fill = document.createElement('span');
      fill.style.width = `${Math.max(4, share)}%`;
      bar.append(fill);
      const scores = document.createElement('span');
      scores.className = 'game-book-scores';
      for (const [key, value] of [['white', move.white], ['draw', move.draws], ['black', move.black]]) {
        const part = document.createElement('span');
        part.className = `game-book-score-${key}`;
        part.style.width = `${moveTotal ? ((value ?? 0) / moveTotal) * 100 : 0}%`;
        scores.append(part);
      }
      const meta = document.createElement('span');
      meta.className = 'game-book-meta';
      meta.textContent = `${moveTotal.toLocaleString(locale)} · ${formatPercent(move.white, moveTotal)} / ${formatPercent(move.draws, moveTotal)} / ${formatPercent(move.black, moveTotal)}`;
      main.append(top, bar, scores, meta);
      if (move.opening?.name) {
        const opening = document.createElement('small');
        opening.className = 'game-book-opening';
        opening.textContent = `${move.opening.eco ? `${move.opening.eco} · ` : ''}${move.opening.name}`;
        main.append(opening);
      }
      const verdictRow = this.moveEvaluationRow(fen, move);
      if (verdictRow) main.append(verdictRow);
      row.append(main);
      if (this.canPlay(move.san)) {
        const play = document.createElement('button');
        play.type = 'button';
        play.className = 'btn btn-secondary btn-xs game-book-play';
        play.dataset.bookPlay = move.san;
        play.textContent = t('game.bookPlay');
        row.append(play);
      }
      this.content.append(row);
    }
  }

  renderGames(data) {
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

  /** Indica si la jugada sugerida se puede aplicar ahora en la partida. */
  canPlay(san) {
    const game = this.view.game;
    if (!game || !game.isHumanTurn || game.isOver) return false;
    try {
      const chess = new Chess(game.fen);
      const move = chess.move(san);
      return Boolean(move && move.color === game.playerColor);
    } catch {
      return false;
    }
  }

  /** Muestra en el tablero la posición resultante de una respuesta sugerida. */
  preview(san) {
    const game = this.view.game;
    if (!game) return;
    let move;
    try {
      const chess = new Chess(game.fen);
      move = chess.move(san);
    } catch {
      move = null;
    }
    if (!move) return;
    this.selected = san;
    this.content?.querySelectorAll('.game-book-row').forEach((row) => {
      row.classList.toggle('is-selected', row.dataset.bookSan === san);
    });
    this.view.arrows = [{ from: move.from, to: move.to, color: 'rgba(224, 177, 92, .92)', width: 0.18 }];
    this.view.board.setArrows(this.view.arrows);
  }

  /** Reproduce una respuesta sugerida en la partida cuando es legal en la posición actual. */
  play(san) {
    if (!this.canPlay(san)) return;
    const game = this.view.game;
    let move;
    try {
      const chess = new Chess(game.fen);
      move = chess.move(san);
    } catch {
      move = null;
    }
    if (!move) return;
    this.selected = null;
    this.view.handleBoardMove({ from: move.from, to: move.to, promotion: move.promotion });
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

  moveVerdict(fen, move) {
    const childFen = this.childFen(fen, move.san);
    const before = this.evaluationCache.get(fen);
    const after = childFen ? this.evaluationCache.get(childFen) : null;
    if (!before || !after) return null;
    try {
      const chess = new Chess(fen);
      const moveObj = chess.move(move.san);
      if (!moveObj) return null;
      return classifyMove({ before, after, move: moveObj, fenBefore: fen, fenAfter: childFen });
    } catch {
      return null;
    }
  }

  moveEvaluationRow(fen, move) {
    const childFen = this.childFen(fen, move.san);
    const childAnalysis = childFen ? this.evaluationCache.get(childFen) : null;
    const quality = this.moveVerdict(fen, move);
    if (!quality && !childAnalysis) return null;
    const verdicts = document.createElement('span');
    verdicts.className = 'explorer-node-verdicts';
    if (quality) {
      const badge = document.createElement('span');
      badge.className = `quality quality-${quality.key} explorer-verdict`;
      badge.textContent = `${quality.symbol} ${t(`quality.${quality.key}`)}`;
      verdicts.append(badge);
    }
    if (childAnalysis) {
      const evalBadge = document.createElement('span');
      evalBadge.className = 'explorer-node-eval';
      evalBadge.textContent = evalTextFromAnalysis(childAnalysis);
      verdicts.append(evalBadge);
    }
    return verdicts;
  }

  async analyzeFen(analyst, fen, priority) {
    if (this.evaluationCache.has(fen)) return this.evaluationCache.get(fen);
    const analysis = await analyst.analyze(fen, { ...EVAL_OPTIONS, priority });
    this.evaluationCache.set(fen, analysis);
    return analysis;
  }

  async evaluatePosition() {
    const game = this.view.game;
    if (!game || !this.data?.moves?.length) return;
    const issue = enginePositionIssue(game.fen);
    if (issue) {
      showToast(t(enginePositionErrorMessageKey(issue)), 'error', 6000);
      return;
    }
    const token = ++this.evalToken;
    const fen = game.fen;
    if (this.evaluateButton) this.evaluateButton.disabled = true;
    this.setEngineStatus(t('explorer.evaluating'));
    try {
      const analyst = await this.view.app.ensureAnalyst();
      await this.analyzeFen(analyst, fen, 9);
      if (token !== this.evalToken || this.view.game !== game || game.fen !== fen) return;
      this.renderEvaluationUi();
      if (this.data) this.render(this.data);
      const branches = this.data.moves.slice(0, MAX_EVAL_BRANCHES);
      for (let index = 0; index < branches.length; index += 1) {
        if (token !== this.evalToken) return;
        const branch = branches[index];
        const childFen = this.childFen(fen, branch.san);
        if (!childFen) continue;
        this.setEngineStatus(t('explorer.evaluatingBranch', { current: index + 1, total: branches.length }));
        await this.analyzeFen(analyst, childFen, 4);
        if (token !== this.evalToken) return;
        if (this.data) this.render(this.data);
      }
      if (token !== this.evalToken) return;
      this.setEngineStatus(t('explorer.evaluationDone'));
      if (this.evaluateButton) this.evaluateButton.disabled = false;
    } catch (error) {
      console.error(error);
      if (token !== this.evalToken) return;
      this.setEngineStatus(t('explorer.evaluateError'), true);
      if (this.evaluateButton) this.evaluateButton.disabled = false;
    }
  }

  renderEvaluationUi() {
    if (!this.evalSummaryEl) return;
    const game = this.view.game;
    const analysis = game ? this.evaluationCache.get(game.fen) : null;
    this.evalSummaryEl.hidden = !analysis;
    if (!analysis) {
      this.evalSummaryEl.textContent = '';
    } else {
      const evalText = evalTextFromAnalysis(analysis);
      const best = analysis.bestSan ? ` · ${t('explorer.bestMove', { san: friendlyMoveName(analysis.bestSan) })}` : '';
      this.evalSummaryEl.textContent = `${t('explorer.evalSummary', { eval: evalText, depth: analysis.depth ?? 0 })}${best}`;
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

  saveLine() {
    const game = this.view.game;
    if (!game || !game.moveLog.length) return;
    const moves = game.moveLog.map((move) => move.san);
    const startFen = this.view.gameConfig?.startFen || STANDARD_START_FEN;
    const openingText = this.openingName?.replace(/^[A-Z]\d{2} · /, '') || '';
    const name = openingText || `${t('repertoire.unnamed')} ${moves.slice(0, 4).join(' ')}`;
    openSaveRepertoireDialog({
      name,
      startFen,
      moves,
      onSaved: () => this.updateRepertoireBadge(),
    });
  }

}
