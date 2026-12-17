/**
 * @file src/ui/explorerView.js
 * @summary Explorador online de aperturas (Lichess), navegación con tutor, análisis, jugar desde la posición e importación PGN.
 * @requires Chess, lichess, coach, openings, ChessBoard, App y componentes.
 * @usedBy App.
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { fetchLichessPgn, fetchOpeningExplorer } from '../core/lichess.js';
import { describeMove } from '../core/coach.js';
import { detectOpening } from '../core/openings.js';
import { getSettings } from '../core/settings.js';
import { getLanguage, piece, t } from '../core/i18n/index.js';
import { humanizeTutorText } from '../core/tutorSpeechHumanize.js';
import { promotionDialog, showToast } from './components.js';
import { ChessBoard } from './board.js';
import { applyBoardAppearance } from './render.js';

/** Explorador de posiciones con datos online de Lichess y acciones de tutor, análisis y juego. */
export class ExplorerView {
  constructor(app) {
    this.app = app;
    this.boardEl = document.getElementById('explorer-board');
    this.statusEl = document.getElementById('explorer-status');
    this.openingEl = document.getElementById('explorer-opening');
    this.statsEl = document.getElementById('explorer-stats');
    this.movesEl = document.getElementById('explorer-moves');
    this.tutorEl = document.getElementById('explorer-tutor');
    this.chess = new Chess();
    this.stack = [];
    this.explorer = null;
    this.loading = false;
    this.requestToken = 0;
    this.promotionOpen = false;
    this.tutorText = '';
    this.board = new ChessBoard(this.boardEl, {
      interactive: true,
      orientation: 'w',
      pieceSet: getSettings().pieceSet,
      showCoordinates: true,
      animate: true,
      onSelect: (square) => this.handleSelect(square),
      onMove: (move) => this.handleBoardMove(move),
    });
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
    this.movesEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-explorer-san]');
      if (button) this.playSan(button.dataset.explorerSan);
    });
  }

  activate() {
    this.applyAppearance();
    this.render({ fetchStats: true });
  }

  deactivate() {
    this.requestToken += 1;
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

  reset() {
    this.chess = new Chess();
    this.stack = [];
    this.explorer = null;
    this.render({ fetchStats: true });
  }

  render({ fetchStats = true } = {}) {
    const chess = this.chess;
    this.board.setPosition(chess.fen(), { animate: false });
    this.board.setLegalMoves([]);
    this.board.setSelectableColor(chess.turn());
    const last = this.stack[this.stack.length - 1];
    this.board.setLastMove(last ? { from: last.from, to: last.to } : null);
    this.board.setCheck(chess.inCheck() ? findKingSquare(chess, chess.turn()) : null);
    this.statusEl.textContent = chess.isGameOver()
      ? t('explorer.gameOver')
      : t('explorer.turn', { color: t(chess.turn() === 'w' ? 'common.white' : 'common.black') });
    document.getElementById('explorer-back-move').disabled = !this.stack.length;
    document.getElementById('explorer-analyze').disabled = !this.stack.length;
    this.renderTutor();
    if (fetchStats) this.loadExplorer();
    else this.renderExplorer();
  }

  renderTutor() {
    const last = this.stack[this.stack.length - 1];
    this.tutorText = last ? last.text : t('explorer.tutorStart');
    this.tutorEl.textContent = this.tutorText;
  }

  async loadExplorer() {
    const token = ++this.requestToken;
    this.loading = true;
    this.explorer = null;
    this.openingEl.textContent = t('explorer.loading');
    this.statsEl.textContent = '';
    this.movesEl.innerHTML = '';
    try {
      const data = await fetchOpeningExplorer(this.chess.fen());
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
      this.movesEl.innerHTML = '';
    }
  }

  renderExplorer() {
    const data = this.explorer;
    if (!data) {
      const local = detectOpening(this.chess.history());
      this.openingEl.textContent = local?.name ?? t('explorer.offline');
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
        white: pct(data.white, total),
        draw: pct(data.draws, total),
        black: pct(data.black, total),
      })
      : t('explorer.noGames');
    this.movesEl.innerHTML = '';
    const moves = Array.isArray(data.moves) ? data.moves.slice(0, 12) : [];
    if (!moves.length) {
      const empty = document.createElement('p');
      empty.className = 'field-help';
      empty.textContent = t('explorer.noMoves');
      this.movesEl.append(empty);
      return;
    }
    for (const move of moves) {
      const moveTotal = (move.white ?? 0) + (move.draws ?? 0) + (move.black ?? 0);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'explorer-move';
      button.dataset.explorerSan = move.san;
      const friendly = friendlyMoveName(move.san);
      const name = document.createElement('strong');
      name.textContent = friendly;
      const notation = document.createElement('span');
      notation.className = 'explorer-move-san';
      notation.textContent = t('explorer.moveChip', { san: move.san });
      const meta = document.createElement('span');
      meta.textContent = t('explorer.moveStats', {
        total: moveTotal.toLocaleString(locale),
        white: pct(move.white, moveTotal),
        draw: pct(move.draws, moveTotal),
        black: pct(move.black, moveTotal),
      });
      const cta = document.createElement('span');
      cta.className = 'explorer-move-cta';
      cta.textContent = t('explorer.viewMove');
      button.setAttribute('aria-label', `${friendly}. ${t('explorer.viewMove')}`);
      button.append(name, notation, meta);
      if (move.opening?.name) {
        const opening = document.createElement('small');
        opening.textContent = `${move.opening.eco ? `${move.opening.eco} ` : ''}${move.opening.name}`;
        button.append(opening);
      }
      button.append(cta);
      this.movesEl.append(button);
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
    this.chess = probe;
    this.stack.push({ from: move.from, to: move.to, san: move.san, color: move.color, ply: beforeSan.length, text });
    this.render({ fetchStats: true });
    if (getSettings().speechEnabled) this.app.speak(humanizeTutorText(text, getLanguage()), { silent: true });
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
    if (!this.stack.length) return;
    this.stack.pop();
    const replay = new Chess();
    this.stack.forEach((item) => {
      try { replay.move(item.san); } catch {}
    });
    this.chess = replay;
    this.render({ fetchStats: true });
  }

  analyze() {
    const pgn = this.chess.pgn();
    const title = this.openingEl.textContent?.trim() || t('explorer.title');
    this.app.openAnalysisPgn(pgn, title);
  }

  playFromHere(mode = 'engine') {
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
    this.app.speak(humanizeTutorText(this.tutorText, getLanguage()), { silent: true });
  }

  async importPgn() {
    const input = this.pgnInput.value.trim();
    if (!input) {
      showToast(t('explorer.importNeeded'), 'info');
      return;
    }
    this.importStatus.textContent = t('explorer.importing');
    try {
      const { pgn, id } = await fetchLichessPgn(input);
      const probe = new Chess();
      probe.loadPgn(pgn);
      this.app.openAnalysisPgn(pgn, `Lichess · ${id}`);
    } catch (error) {
      console.error(error);
      this.importStatus.textContent = t('explorer.importError');
    }
  }
}

function friendlyMoveName(san) {
  const clean = String(san ?? '').replace(/[+#]/g, '');
  if (clean.startsWith('O-O-O')) return t('explorer.castleLong');
  if (clean.startsWith('O-O')) return t('explorer.castleShort');
  const letter = /^[NBRQK]/.test(clean) ? clean[0] : 'p';
  const rest = letter === 'p' ? clean : clean.slice(1);
  const capture = rest.includes('x');
  const target = rest.replace('x', '').match(/[a-h][1-8]/)?.[0] ?? '';
  const rawName = piece(letter.toLowerCase(), 'nom');
  const stripped = String(rawName).replace(/^(el|la|los|las|le|les|the|der|die|das|il|lo)\s+/i, '');
  const name = stripped.charAt(0).toUpperCase() + stripped.slice(1);
  return capture
    ? t('explorer.moveCapture', { piece: name, square: target })
    : t('explorer.moveTo', { piece: name, square: target });
}

function pct(value, total) {
  if (!total) return '0%';
  return `${Math.round(((value ?? 0) / total) * 100)}%`;
}

function findKingSquare(chess, color) {
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell?.type === 'k' && cell.color === color) return cell.square;
    }
  }
  return null;
}
