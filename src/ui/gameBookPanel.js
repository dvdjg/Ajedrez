/**
 * @file src/ui/gameBookPanel.js
 * @summary Pestaña Base de la partida: respuestas habituales de Lichess para la posición actual.
 * @requires Chess, lichess, i18n y componentes de GameView.
 * @usedBy GameView.
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { fetchOpeningExplorer } from '../core/lichess.js';
import { piece, t } from '../core/i18n/index.js';

export class GameBookPanel {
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

  cancel() {
    this.token += 1;
  }

  clear() {
    this.cancel();
    this.selected = null;
    this.content?.replaceChildren();
  }

  message(text) {
    if (!this.content) return;
    const p = document.createElement('p');
    p.className = 'field-help';
    p.textContent = text;
    this.content.replaceChildren(p);
  }

  async load() {
    const game = this.view.game;
    if (!game || !this.content) return;
    const token = ++this.token;
    const fen = game.fen;
    this.selected = null;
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
        white: pctBook(data.white, total),
        draw: pctBook(data.draws, total),
        black: pctBook(data.black, total),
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
      name.textContent = bookMoveName(move.san);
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
      meta.textContent = `${moveTotal.toLocaleString(locale)} · ${pctBook(move.white, moveTotal)} / ${pctBook(move.draws, moveTotal)} / ${pctBook(move.black, moveTotal)}`;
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

function bookMoveName(san) {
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

function formatShare(value, total) {
  if (!total) return '0%';
  const rounded = Math.round(((value ?? 0) / total) * 100);
  return value > 0 && rounded === 0 ? '<1%' : `${rounded}%`;
}

function pctBook(value, total) {
  if (!total) return '0%';
  return `${Math.round(((value ?? 0) / total) * 100)}%`;
}
