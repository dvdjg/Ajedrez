/**
 * @file src/ui/gameBookPanel.js
 * @summary Pestaña Base de la partida: respuestas habituales de Lichess para la posición actual.
 * @requires Chess, lichess, i18n y componentes de GameView.
 * @usedBy GameView.
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { fetchOpeningExplorer } from '../core/lichess.js';
import { t } from '../core/i18n/index.js';
import { formatPercent, formatShare, friendlyMoveName } from '../core/moveText.js';

/**
 * Panel de la pestaña «Base» de una partida. Consulta la base de maestros de Lichess para la FEN
 * actual, muestra porcentajes por jugada y permite previsualizar o jugar una respuesta sugerida.
 * Mantiene un token de petición para descartar respuestas de posiciones anteriores.
 */
export class GameBookPanel {
  /** @param {{game: object|null, playBookMove?: Function}} view Vista de partida propietaria. */
  constructor(view) {
    this.view = view;
    this.content = document.getElementById('game-book-content');
    this.token = 0;
    this.selected = null;
    this.content?.addEventListener('click', (event) => {
      const playButton = event.target.closest('[data-book-play]');
      if (playButton) {
        this.play(playButton.dataset.bookPlay);
        return;
      }
      const preview = event.target.closest('[data-book-preview]');
      if (preview) this.preview(preview.dataset.bookPreview);
    });
  }

  /** Invalida las peticiones en curso incrementando el token de la instancia. */
  cancel() {
    this.token += 1;
  }

  /** Cancela cargas pendientes y vacía el contenido de la pestaña. */
  clear() {
    this.cancel();
    this.selected = null;
    this.content?.replaceChildren();
  }

  /** Sustituye el contenido por un mensaje de estado en texto plano. */
  message(text) {
    if (!this.content) return;
    const p = document.createElement('p');
    p.className = 'field-help';
    p.textContent = text;
    this.content.replaceChildren(p);
  }

  /** Carga las respuestas habituales para la posición actual si la partida sigue activa. */
  async load() {
    const game = this.view.game;
    if (!game || !this.content) return;
    const token = ++this.token;
    const fen = game.fen;
    this.selected = null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.message(t('game.bookOffline'));
      return;
    }
    this.message(t('game.bookLoading'));
    try {
      const data = await fetchOpeningExplorer(fen);
      if (token !== this.token || this.view.game !== game || game.fen !== fen || this.view.activeTab !== 'book') return;
      this.render(data);
    } catch (error) {
      console.error(error);
      if (token !== this.token || this.view.game !== game || game.fen !== fen) return;
      this.message(t('game.bookOffline'));
    }
  }

  render(data) {
    if (!this.content) return;
    this.content.replaceChildren();
    const moves = Array.isArray(data?.moves) ? data.moves.slice(0, 5) : [];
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
      row.className = 'game-book-row';
      row.dataset.bookSan = move.san;

      const main = document.createElement('button');
      main.type = 'button';
      main.className = 'game-book-main';
      main.dataset.bookPreview = move.san;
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
}
