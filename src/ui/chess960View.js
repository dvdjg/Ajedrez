/**
 * @file src/ui/chess960View.js
 * @summary Modo Chess960 opcional: posición aleatoria, reglas con enroque 960 y partida contra Stockfish.
 * @requires Chess960, ChessBoard, EngineClient y componentes.
 * @usedBy App.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess, generate960Position, makeFen, parseFen } from '../core/chess960.js';
import { makeSanAndPlay } from '../../vendor/chessops/chess960.js';
import { getSettings, updateSettings } from '../core/settings.js';
import { describeMove } from '../core/coach.js';
import { buildStudyMoveSpeech } from '../core/tutorSpeech.js';
import { piece, t } from '../core/i18n/index.js';
import { promotionDialog, showToast } from './components.js';
import { ChessBoard } from './board.js';
import { applyBoardAppearance } from './render.js';

/** Modo Chess960 local contra Stockfish. Mantiene reglas y enroque mediante chessops. */
export class Chess960View {
  constructor(app) {
    this.app = app;
    this.boardEl = document.getElementById('c960-board');
    this.statusEl = document.getElementById('c960-status');
    this.layoutEl = document.getElementById('c960-layout-text');
    this.movesEl = document.getElementById('c960-moves');
    this.newButton = document.getElementById('c960-new');
    this.narratorToggle = document.getElementById('c960-narrator');
    this.listenButton = document.getElementById('c960-listen');
    this.lastComment = '';
    this.lastSpoken = '';
    this.engineBusy = false;
    this.gameToken = 0;
    this.engine = null;
    this.playerColor = 'w';
    this.colorChoice = 'w';
    this.pos = null;
    this.moves = [];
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
    document.getElementById('c960-back').addEventListener('click', () => this.app.navigateBack());
    this.newButton.addEventListener('click', () => this.newGame());
    this.narratorToggle.addEventListener('change', () => {
      updateSettings({ speechEnabled: this.narratorToggle.checked });
      if (!this.narratorToggle.checked) this.app.speech?.cancel?.();
    });
    this.listenButton.addEventListener('click', () => this.repeatComment());
    document.getElementById('c960-color').addEventListener('click', (event) => {
      const button = event.target.closest('[data-c960-color]');
      if (!button) return;
      this.setColorChoice(button.dataset.c960Color);
    });
    this.boardEl.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  activate() {
    this.applyAppearance();
    if (!this.pos) this.newGame();
    else this.render();
  }

  deactivate() {
    this.gameToken += 1;
    this.app.speech?.cancel?.();
  }

  refresh() {
    this.applyAppearance();
    this.render();
  }

  refreshLanguage() {
    this.applyAppearance();
    this.render();
  }

  refreshAppearance() {
    this.applyAppearance();
  }

  applyAppearance() {
    applyBoardAppearance(this.boardEl, getSettings(), this.board);
  }

  syncColorButtons() {
    document.querySelectorAll('#c960-color [data-c960-color]').forEach((button) => {
      const active = button.dataset.c960Color === this.colorChoice;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-checked', String(active));
    });
  }

  setColorChoice(choice) {
    this.colorChoice = choice;
    this.syncColorButtons();
    this.newGame();
  }

  newGame() {
    const generated = generate960Position();
    this.startPosition(generated.fen);
  }

  /** Inicia una partida Chess960 desde una FEN concreta (por ejemplo, generada en Configurar posición). */
  startFromFen(fen, { color = null } = {}) {
    if (color === 'w' || color === 'b') {
      this.colorChoice = color;
      this.syncColorButtons();
    }
    return this.startPosition(fen);
  }

  startPosition(fen) {
    let position;
    try {
      const setup = parseFen(String(fen ?? '').trim()).unwrap();
      position = Chess.fromSetup(setup).unwrap();
    } catch {
      return false;
    }
    this.gameToken += 1;
    this.pos = position;
    this.startFen = makeFen(position.toSetup());
    this.moves = [];
    this.lastComment = '';
    this.lastSpoken = '';
    this.app.speech?.cancel?.();
    this.playerColor = this.colorChoice === 'random'
      ? (Math.random() < 0.5 ? 'w' : 'b')
      : this.colorChoice;
    this.engineBusy = false;
    this.board.setInteractive(true);
    this.board.setOrientation(this.playerColor);
    this.render();
    if (this.turnColor() !== this.playerColor) this.engineMove();
    return true;
  }

  turnColor() {
    return this.pos?.turn === 'white' ? 'w' : 'b';
  }

  render() {
    if (!this.pos) return;
    const fen = makeFen(this.pos.toSetup());
    this.board.setPosition(fen, { animate: false });
    this.board.setLegalMoves([]);
    this.board.setSelectableColor(this.turnColor());
    this.layoutEl.textContent = this.describeLayout(fen);
    this.narratorToggle.checked = Boolean(getSettings().speechEnabled);
    this.listenButton.disabled = !this.lastSpoken;
    this.movesEl.innerHTML = '';
    this.moves.forEach((move, index) => {
      const item = document.createElement('span');
      item.className = 'c960-move';
      const number = Math.floor(index / 2) + 1;
      item.textContent = `${index % 2 === 0 ? number + '.' : number + '...'} ${move}`;
      this.movesEl.append(item);
    });
    const outcome = this.pos.outcome();
    if (outcome) {
      const winner = outcome.winner === 'white' ? t('common.white') : outcome.winner === 'black' ? t('common.black') : '';
      this.statusEl.textContent = winner
        ? t('c960.winner', { color: winner })
        : this.pos.isCheckmate() ? t('c960.checkmate') : t('c960.draw');
      this.board.setInteractive(false);
      return;
    }
    if (this.pos.isCheck()) {
      this.board.setCheck(findKingSquare(this.pos, this.pos.turn));
    } else {
      this.board.setCheck(null);
    }
    const turn = this.pos.turn === 'white' ? t('common.white') : t('common.black');
    this.statusEl.textContent = this.engineBusy ? t('c960.thinking') : t('c960.turn', { color: turn });
    this.board.setInteractive(!this.engineBusy && this.turnColor() === this.playerColor);
  }

  describeLayout(fen) {
    const backRank = String(fen ?? '').split(' ')[0]?.split('/')?.[7] ?? '';
    if (!backRank) return '';
    const entries = [];
    let file = 0;
    for (const symbol of backRank) {
      if (/[1-8]/.test(symbol)) {
        file += Number(symbol);
        continue;
      }
      const type = symbol.toLowerCase();
      const raw = piece(type, 'nom');
      const stripped = String(raw).replace(/^(el|la|los|las|le|les|the|der|die|das|il|lo)\s+/i, '');
      const name = stripped.charAt(0).toUpperCase() + stripped.slice(1);
      const square = `${'abcdefgh'[file]}1`;
      entries.push(t('c960.pieceAt', { piece: name, square }));
      file += 1;
    }
    return entries.join(' · ');
  }

  handleSelect(square) {
    if (!this.pos || this.engineBusy) return;
    this.board.setLegalMoves(this.legalMovesFrom(square));
  }

  legalMovesFrom(from) {
    const moves = [];
    if (!this.pos) return moves;
    const piece = this.pos.board.get(squareIndex(from));
    if (!piece || piece.color !== this.pos.turn) return moves;
    for (const to of this.pos.dests(squareIndex(from))) {
      const base = { from, to: squareName(to) };
      if (piece.role === 'pawn' && (to < 8 || to >= 56)) {
        for (const promotion of ['q', 'r', 'b', 'n']) moves.push({ ...base, promotion });
      } else {
        moves.push(base);
      }
      if (piece.role === 'king' && fileOf(to) !== fileOf(squareIndex(from))) {
        const kingTo = castlingKingTo(this.pos.turn, fileOf(to) > fileOf(squareIndex(from)));
        moves.push({ from, to: squareName(kingTo) });
      }
    }
    return moves;
  }

  handleBoardMove(payload) {
    if (!this.pos || this.engineBusy || this.turnColor() !== this.playerColor) return;
    if (payload.needsPromotion) {
      promotionDialog('w', getSettings().pieceSet).then((choice) => {
        if (choice) this.applyUserMove(payload.from, payload.to, choice);
      });
      return;
    }
    this.applyUserMove(payload.from, payload.to, payload.promotion);
  }

  applyUserMove(from, to, promotion) {
    const move = this.findMove(from, to, promotion);
    if (!move) {
      this.app.playSound?.('illegal');
      this.render();
      return;
    }
    this.playMove(move, this.playerColor);
    this.render();
    if (!this.pos.outcome()) this.engineMove();
  }

  playMove(move, color) {
    this.app.speech?.cancel?.();
    const fenBefore = makeFen(this.pos.toSetup());
    const piece = this.pos.board.get(move.from);
    const target = this.pos.board.get(move.to);
    const castling = piece?.role === 'king' && target?.role === 'rook' && target.color === piece.color;
    const capture = target && !castling ? target.role : (piece?.role === 'pawn' && (move.from % 8 !== move.to % 8) && !target ? 'pawn' : undefined);
    const san = makeSanAndPlay(this.pos, move);
    const fenAfter = makeFen(this.pos.toSetup());
    this.moves.push(san);
    this.lastMove = move;
    this.board.setLastMove({ from: squareName(move.from), to: squareName(move.to) });
    const flags = [];
    if (castling) flags.push((move.to % 8) > (move.from % 8) ? 'k' : 'q');
    if (capture) flags.push('c');
    if (move.promotion) flags.push('p');
    const descriptor = {
      san,
      from: squareName(move.from),
      to: squareName(move.to),
      color: color === 'w' ? 'w' : 'b',
      piece: roleLetter(piece?.role ?? 'pawn'),
      captured: capture ? roleLetter(capture) : undefined,
      promotion: move.promotion ? roleLetter(move.promotion) : undefined,
      flags,
      before: fenBefore,
      after: fenAfter,
    };
    const text = describeMove({
      move: descriptor,
      fenBefore,
      fenAfter,
      ply: this.moves.length - 1,
      quality: null,
      beforeAnalysis: null,
      opening: null,
      previousOpening: null,
      playerColor: null,
      commentaryLevel: getSettings().commentaryLevel,
    });
    this.lastComment = text || '';
    this.lastSpoken = buildStudyMoveSpeech({ san, coachText: this.lastComment });
    this.render();
    if (this.lastSpoken && getSettings().speechEnabled) {
      this.app.speak(this.lastSpoken, { silent: true });
    }
    if (color === 'w') this.engineBusy = false;
  }

  repeatComment() {
    if (this.lastSpoken && getSettings().speechEnabled) {
      this.app.speak(this.lastSpoken, { silent: true });
    }
  }

  findMove(from, to, promotion) {
    const fromIndex = squareIndex(from);
    const toIndex = squareIndex(to);
    const piece = this.pos.board.get(fromIndex);
    if (!piece || piece.color !== this.pos.turn) return null;
    for (const target of this.pos.dests(fromIndex)) {
      if (target === toIndex) return { from: fromIndex, to: target, promotion: promotion || undefined };
      if (piece.role === 'king' && fileOf(target) !== fileOf(fromIndex)) {
        const side = fileOf(target) > fileOf(fromIndex);
        if (castlingKingTo(this.pos.turn, side) === toIndex) return { from: fromIndex, to: target };
      }
    }
    return null;
  }

  async engineMove() {
    const token = ++this.gameToken;
    this.engineBusy = true;
    this.render();
    try {
      const engine = await this.ensureEngine();
      if (token !== this.gameToken) return;
      const fen = makeFen(this.pos.toSetup());
      const result = await engine.search({ fen, depth: 12, movetime: 1000, skill: 5, timeout: 30000 });
      if (token !== this.gameToken || !result.move) return;
      const best = result.move;
      const move = this.findMove(best.from, best.to, best.promotion);
      if (!move) return;
      this.engineBusy = false;
      this.playMove(move, this.playerColor === 'w' ? 'b' : 'w');
      if (!this.pos.outcome() && this.turnColor() !== this.playerColor) this.engineMove();
      this.render();
    } catch (error) {
      console.error(error);
      if (token === this.gameToken) {
        this.engineBusy = false;
        this.statusEl.textContent = t('c960.engineError');
        showToast(t('c960.engineError'), 'error');
        this.render();
      }
    }
  }

  async ensureEngine() {
    if (!this.engine) {
      this.engine = await this.app.ensurePlayEngine();
    }
    await this.engine.setOption('UCI_Chess960', true);
    await this.engine.newGame();
    return this.engine;
  }
}

function roleLetter(role) {
  return { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' }[role] ?? 'p';
}

function squareIndex(name) {
  return 'abcdefgh'.indexOf(name[0]) + (Number(name[1]) - 1) * 8;
}

function squareName(index) {
  return 'abcdefgh'[index % 8] + String(Math.floor(index / 8) + 1);
}

function fileOf(index) {
  return index % 8;
}

function castlingKingTo(color, kingside) {
  return color === 'white' ? (kingside ? 6 : 2) : (kingside ? 62 : 58);
}

function findKingSquare(position, color) {
  const square = position.board.kingOf(color);
  return square == null ? null : squareName(square);
}
