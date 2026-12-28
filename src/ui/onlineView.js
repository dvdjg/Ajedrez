/**
 * @file src/ui/onlineView.js
 * @summary Vista de salas online: entrada, tablero autoritativo, chat, miembros, moderación, reconexión y voz.
 * @requires OnlineClient, VoiceChat, ChessBoard, protocolo /ws y i18n.
 * @usedBy App y HomeView.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { STANDARD_START_FEN, startPositionForFen } from '../core/startPositions.js';
import { enginePositionIssue, enginePositionErrorMessageKey } from '../core/positionSupport.js';
import { VariantChess } from '../core/variantChess.js';
import { generate960Position } from '../core/chess960.js';
import { t } from '../core/i18n/index.js';
import { getSettings, updateSettings } from '../core/settings.js';
import { describeMove } from '../core/coach.js';
import { findOpeningTransposition } from '../core/openingTranspositions.js';
import { classifyMove } from '../core/quality.js';
import { detectOpening } from '../core/openings.js';
import { buildSpokenMove } from '../core/tutorSpeech.js';
import { oppositeColor } from '../core/util.js';
import { ChessBoard } from './board.js';
import { openBoardEditorDialog } from './boardEditorView.js';
import { confirmDialog, icon, promotionDialog, showToast } from './components.js';
import { applyBoardAppearance, renderMoveList, renderPlayerBar } from './render.js';
import { OnlineClient } from './onlineClient.js';
import { moveThreatAnalysis } from '../core/narrationCues.js';
import { clearBoardNarrationCues, showBoardNarrationCues } from './narrationMarks.js';
import { VoiceChat } from './voiceChat.js';

const DEFAULT_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const NAME_KEY = 'ajedrez.online.name';
const TOKEN_PREFIX = 'ajedrez.online.token.';
const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

const EVENT_KEYS = {
  create: 'online.event.create',
  join: 'online.event.join',
  leave: 'online.event.leave',
  reconnect: 'online.event.reconnect',
  disconnect: 'online.event.disconnect',
  owner: 'online.event.owner',
  seat: 'online.event.seat',
  unseat: 'online.event.unseat',
  gameStart: 'online.event.gameStart',
  gameEnd: 'online.event.gameEnd',
  kick: 'online.event.kick',
  moderation: 'online.event.moderation',
  drawOffer: 'online.event.drawOffer',
  drawDeclined: 'online.event.drawDeclined',
};

const ERROR_KEYS = {
  'lobby-not-found': 'online.errorLobbyNotFound',
  'lobby-full': 'online.errorLobbyFull',
  'resume-failed': 'online.errorResume',
  'chat-muted': 'online.errorChatMuted',
  'voice-muted': 'online.errorVoiceMuted',
  'not-owner': 'online.errorNotOwner',
  'game-active': 'online.errorGameActive',
  'game-paused': 'online.errorGamePaused',
  'game-inactive': 'online.errorGameInactive',
  'not-your-turn': 'online.errorTurn',
  spectator: 'online.errorSpectator',
  'stale-state': 'online.errorStale',
  'illegal-move': 'online.errorIllegal',
  'seats-empty': 'online.errorSeatsEmpty',
  'players-offline': 'online.errorPlayersOffline',
};

function normalizeCode(value) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function normalizeName(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);
}

function seatLabel(color) {
  return t(color === 'w' ? 'common.white' : 'common.black');
}

function kingSquare(game, color) {
  for (const row of game.board()) {
    for (const cell of row) {
      if (cell && cell.type === 'k' && cell.color === color) return cell.square;
    }
  }
  return null;
}

function languageLocale() {
  return getSettings().language || 'es';
}

function reasonLabel(reason) {
  const key = `reason.${reason ?? 'unknown'}`;
  const value = t(key);
  return value === key ? t('reason.unknown') : value;
}

function timeLabel(timestamp) {
  try {
    return new Date(timestamp).toLocaleTimeString(languageLocale(), {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

/**
 * Vista online: entrada por código/enlace, tablero autoritativo, chat, miembros,
 * moderación, reconexión y voz. La instancia `App` la conserva entre pantallas.
 * Requiere OnlineClient, VoiceChat, el tablero, DOM de #screen-online y el protocolo /ws.
 */
export class OnlineView {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('screen-online');
    this.entry = document.getElementById('online-entry');
    this.room = document.getElementById('online-room');
    this.nameInput = document.getElementById('online-name');
    this.codeInput = document.getElementById('online-code');
    this.createButton = document.getElementById('online-create');
    this.openEditorButton = document.getElementById('online-open-editor');
    this.startNote = document.getElementById('online-start-note');
    this.streamButton = document.getElementById('btn-online-stream');
    this.inlineTools = document.getElementById('online-inline-tools');
    this.inlineStreamHost = document.getElementById('online-inline-stream');
    this.c960Toggle = document.getElementById('online-c960');
    this.joinButton = document.getElementById('online-join');
    this.entryStatus = document.getElementById('online-entry-status');
    this.backButton = document.getElementById('online-back');
    this.leaveButton = document.getElementById('online-leave');
    this.copyButton = document.getElementById('online-copy-link');
    this.codePill = document.getElementById('online-code-pill');
    this.connectionPill = document.getElementById('online-connection');
    this.connectionLabel = this.connectionPill?.querySelector('span:last-child');
    this.title = document.getElementById('online-title');
    this.subtitle = document.getElementById('online-subtitle');
    this.roomTitle = document.getElementById('online-room-title');
    this.ownerName = document.getElementById('online-owner-name');
    this.banner = document.getElementById('online-banner');
    this.bannerText = document.getElementById('online-banner-text');
    this.resyncButton = document.getElementById('online-resync');
    this.boardRoot = document.getElementById('online-board');
    this.playerTop = document.getElementById('online-player-top');
    this.playerBottom = document.getElementById('online-player-bottom');
    this.statusChip = document.getElementById('online-status-chip');
    this.statusText = document.getElementById('online-game-status');
    this.flipButton = document.getElementById('online-flip');
    this.narratorSelect = document.getElementById('online-narrator');
    this.resignButton = document.getElementById('online-resign');
    this.offerDrawButton = document.getElementById('online-offer-draw');
    this.acceptDrawButton = document.getElementById('online-accept-draw');
    this.declineDrawButton = document.getElementById('online-decline-draw');
    this.newGameButton = document.getElementById('online-new-game');
    this.takeWhiteButton = document.getElementById('online-take-white');
    this.takeBlackButton = document.getElementById('online-take-black');
    this.leaveSeatButton = document.getElementById('online-leave-seat');
    this.chatLog = document.getElementById('online-log');
    this.chatForm = document.getElementById('online-chat-form');
    this.chatInput = document.getElementById('online-chat-input');
    this.chatSend = document.getElementById('online-chat-send');
    this.chatNote = document.getElementById('online-chat-note');
    this.membersEl = document.getElementById('online-members');
    this.voiceJoinButton = document.getElementById('online-voice-join');
    this.voiceLeaveButton = document.getElementById('online-voice-leave');
    this.micButton = document.getElementById('online-mic-toggle');
    this.deafenButton = document.getElementById('online-deafen-toggle');
    this.voiceNote = document.getElementById('online-voice-note');
    this.linkInput = document.getElementById('online-link-input');
    this.linkCopyButton = document.getElementById('online-link-copy');
    this.movesEl = document.getElementById('online-moves');
    this.resultEl = document.getElementById('online-result');

    this.client = null;
    this.code = null;
    this.token = null;
    this.selfId = null;
    this.ownerId = null;
    this.members = [];
    this.seats = { w: null, b: null };
    this.snapshot = null;
    this.game = null;
    this.gameData = null;
    this.gameVersion = 0;
    this.drawOffer = null;
    this.log = [];
    this.inRoom = false;
    this.connected = false;
    this.synced = false;
    this.connectionState = 'idle';
    this.entryBusy = false;
    this.roomVariant = 'standard';
    this.roomStartFen = null;
    this.selectedStartFen = STANDARD_START_FEN;
    this.pendingMove = false;
    this.promotionOpen = false;
    this.chatMuted = false;
    this.voiceMuted = false;
    this.voiceEnabled = false;
    this.voiceJoining = false;
    this.micMuted = false;
    this.deafened = false;
    this.orientation = 'w';
    this.streamVariationFen = null;
    this.lastSeat = null;
    this.lastRenderedFen = null;
    this.lastVerbose = null;
    this.captured = { w: [], b: [] };
    this.materialDiff = 0;
    this.gameInitialized = false;
    this.activeTab = 'chat';
    this.serverInfo = null;
    this.serverReady = true;
    this.shareLink = '';
    this.resumeAttempted = false;
    this.voice = new VoiceChat({
      sendSignal: (to, data) => this.client?.send({ type: 'voice-signal', to, data }),
      onState: () => this.renderVoice(),
      onError: (error) => this.handleVoiceError(error),
    });

    this.board = new ChessBoard(this.boardRoot, {
      interactive: false,
      orientation: 'w',
      onSelect: (square) => this.handleSelect(square),
      onMove: (move) => this.handleBoardMove(move),
    });
    applyBoardAppearance(this.boardRoot, getSettings(), this.board);
    this.bind();
    this.renderEntry();
  }

  bind() {
    this.createButton.addEventListener('click', () => this.createFromForm());
    this.openEditorButton.addEventListener('click', () => this.openBoardEditor());
    this.c960Toggle?.addEventListener('change', () => this.renderStartPositionNote());
    this.streamButton?.addEventListener('click', () => this.handleStreamButton());
    this.joinButton.addEventListener('click', () => this.joinFromForm());
    this.codeInput.addEventListener('input', () => {
      const normalized = normalizeCode(this.codeInput.value);
      if (this.codeInput.value !== normalized) this.codeInput.value = normalized;
    });
    this.codeInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.joinFromForm();
      }
    });
    this.nameInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      if (this.codeInput.value.trim()) this.joinFromForm();
      else this.createFromForm();
    });
    this.backButton.addEventListener('click', () => this.app.navigateBack());
    this.leaveButton.addEventListener('click', () => this.leaveAndExit());
    this.copyButton.addEventListener('click', () => this.copyShareLink());
    this.linkCopyButton.addEventListener('click', () => this.copyShareLink());
    this.resyncButton.addEventListener('click', () => this.client?.sync());
    this.flipButton.addEventListener('click', () => this.flipBoard());
    this.narratorSelect?.addEventListener('change', () => {
      updateSettings({ onlineNarrator: this.narratorSelect.value });
      if (this.narratorSelect.value === 'off') this.app.speech?.cancel?.();
    });
    this.resignButton.addEventListener('click', () => this.resign());
    this.offerDrawButton.addEventListener('click', () => this.sendCommand({ type: 'offer-draw' }));
    this.acceptDrawButton.addEventListener('click', () => this.sendCommand({ type: 'accept-draw' }));
    this.declineDrawButton.addEventListener('click', () => this.sendCommand({ type: 'decline-draw' }));
    this.newGameButton.addEventListener('click', () => this.sendCommand({ type: 'new-game' }));
    this.takeWhiteButton.addEventListener('click', () => this.sendCommand({ type: 'take-seat', color: 'w' }));
    this.takeBlackButton.addEventListener('click', () => this.sendCommand({ type: 'take-seat', color: 'b' }));
    this.leaveSeatButton.addEventListener('click', () => this.sendCommand({ type: 'leave-seat' }));
    this.chatForm.addEventListener('submit', (event) => {
      event.preventDefault();
      this.sendChat();
    });
    this.root.querySelectorAll('[data-online-tab]').forEach((button) => {
      button.addEventListener('click', () => this.selectTab(button.dataset.onlineTab, { focus: true }));
    });
    this.membersEl.addEventListener('click', (event) => this.handleMemberAction(event));
    this.voiceJoinButton.addEventListener('click', () => this.joinVoice());
    this.voiceLeaveButton.addEventListener('click', () => this.leaveVoice());
    this.micButton.addEventListener('click', () => this.toggleMic());
    this.deafenButton.addEventListener('click', () => this.toggleDeafen());
  }

  activate() {
    const queryCode = normalizeCode(new URLSearchParams(location.search).get('sala'));
    const name = localStorage.getItem(NAME_KEY) ?? '';
    if (name) this.nameInput.value = name;
    if (queryCode) this.codeInput.value = queryCode;
    this.fetchServerInfo();
    if (this.inRoom) {
      this.renderRoom({ animateGame: false });
      return;
    }
    this.renderEntry();
    if (queryCode && !this.resumeAttempted) {
      const token = localStorage.getItem(TOKEN_PREFIX + queryCode);
      if (token) {
        this.resumeAttempted = true;
        this.startEntry({ mode: 'resume', code: queryCode, token, name: name || t('online.guestName') }, { resume: true });
        return;
      }
    }
    if (queryCode) {
      this.entryStatus.textContent = t('online.inviteHint', { code: queryCode });
      this.entryStatus.hidden = false;
      setTimeout(() => this.nameInput.focus(), 80);
    }
  }

  isInRoom() {
    return this.inRoom;
  }

  deactivate() {
    if (this.inRoom) return;
    if (this.client || this.entryBusy) {
      this.entryBusy = false;
      this.closeClient();
      this.setEntryBusy(false);
      this.entryStatus.textContent = '';
      this.entryStatus.hidden = true;
    }
  }

  showEntry(show) {
    this.entry.hidden = !show;
    this.room.hidden = show;
  }

  readName() {
    return normalizeName(this.nameInput.value) || t('online.guestName');
  }

  async fetchServerInfo() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.serverInfo = null;
      this.serverReady = false;
      if (!this.inRoom) {
        this.entryStatus.textContent = t('online.noInternet');
        this.entryStatus.hidden = false;
      }
      this.setEntryBusy(this.entryBusy);
      return;
    }
    const configuredHub = window.AJEDREZ_HUB_URL || document.querySelector('meta[name="ajedrez-hub-url"]')?.content;
    if (configuredHub) {
      // En una app estática (Pages/APK) el hub vive en otro origen. No se consulta
      // /api/server-info local: se asume disponible y el WebSocket confirmará.
      this.serverInfo = { online: true, origin: new URL(configuredHub, location.href).origin };
      this.serverReady = true;
      this.setEntryBusy(this.entryBusy);
      if (this.inRoom) this.updateShareLink();
      return;
    }
    try {
      const response = await fetch('/api/server-info', { cache: 'no-store' });
      if (!response.ok) throw new Error(String(response.status));
      this.serverInfo = await response.json();
      this.serverReady = Boolean(this.serverInfo?.online);
    } catch {
      this.serverInfo = null;
      this.serverReady = false;
      if (!this.inRoom) {
        this.entryStatus.textContent = t('online.serverUnavailable');
        this.entryStatus.hidden = false;
      }
    }
    this.setEntryBusy(this.entryBusy);
    if (this.inRoom) this.updateShareLink();
  }

  /** Configura la posición inicial solo para la próxima sala estándar que se cree. */
  openBoardEditor() {
    openBoardEditorDialog({
      fen: this.selectedStartFen,
      applyLabel: t('boardEditor.usePosition'),
      engineApply: true,
      onApply: (value) => {
        this.selectedStartFen = value;
        if (this.c960Toggle) this.c960Toggle.checked = false;
        this.renderStartPositionNote();
      },
    });
  }

  renderStartPositionNote() {
    if (!this.startNote) return;
    if (this.c960Toggle?.checked) {
      this.startNote.textContent = t('online.startPosition960');
      return;
    }
    const preset = startPositionForFen(this.selectedStartFen);
    const label = preset ? t(preset.labelKey) : t('boardEditor.customPosition');
    this.startNote.textContent = t('online.startPositionSelected', { position: label });
  }

  createFromForm() {
    if (this.entryBusy) return;
    if (!this.ensureOnlineAvailable()) return;
    const name = this.readName();
    this.nameInput.value = name;
    localStorage.setItem(NAME_KEY, name);
    const chess960 = Boolean(this.c960Toggle?.checked);
    const startFen = chess960 ? generate960Position().fen : this.selectedStartFen;
    if (!chess960) {
      const issue = enginePositionIssue(startFen);
      if (issue) {
        showToast(t(enginePositionErrorMessageKey(issue)), 'error', 6000);
        return;
      }
    }
    this.startEntry({ mode: 'create', name, variant: chess960 ? '960' : 'standard', startFen });
  }

  joinFromForm() {
    if (this.entryBusy) return;
    if (!this.ensureOnlineAvailable()) return;
    const code = normalizeCode(this.codeInput.value);
    if (code.length !== 6) {
      this.showEntryError(t('online.errorCode'));
      this.codeInput.focus();
      return;
    }
    const name = this.readName();
    this.nameInput.value = name;
    localStorage.setItem(NAME_KEY, name);
    const token = localStorage.getItem(TOKEN_PREFIX + code);
    this.startEntry({ mode: 'join', code, name, token });
  }

  ensureOnlineAvailable() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.showEntryError(t('online.noInternet'));
      return false;
    }
    if (!this.serverReady) {
      this.showEntryError(t('online.serverUnavailable'));
      this.fetchServerInfo();
      return false;
    }
    return true;
  }

  startEntry(identity, options = {}) {
    if (this.entryBusy) return;
    if (!this.ensureOnlineAvailable()) return;
    this.entryBusy = true;
    this.pendingMove = false;
    this.closeClient();
    this.stopVoice({ send: false });
    this.showEntry(true);
    this.entryStatus.textContent = options.resume ? t('online.resuming') : t('online.connecting');
    this.entryStatus.hidden = false;
    this.setEntryBusy(true);
    this.connectionState = 'connecting';
    this.renderConnection();
    const client = new OnlineClient({
      onMessage: (message) => {
        if (this.client === client) this.handleMessage(message);
      },
      onStatus: (status) => {
        if (this.client === client) this.handleStatus(status);
      },
    });
    this.client = client;
    client.connect(identity);
  }

  closeClient() {
    const client = this.client;
    this.client = null;
    if (client) client.close();
    this.connected = false;
    this.synced = false;
    this.connectionState = 'idle';
  }

  setEntryBusy(busy) {
    // Los botones siguen activos: si el servidor no está disponible, el clic muestra un aviso.
    this.createButton.disabled = Boolean(busy);
    this.joinButton.disabled = Boolean(busy);
    this.nameInput.disabled = Boolean(busy);
    this.codeInput.disabled = Boolean(busy);
  }

  showEntryError(message) {
    this.entryStatus.textContent = message;
    this.entryStatus.hidden = false;
  }

  handleStatus(status) {
    const wasConnected = this.connected;
    this.connected = status.state === 'connected';
    this.connectionState = status.state;
    if (status.latency != null) this.latency = status.latency;
    if (!this.connected) this.synced = false;
    if (!this.connected && this.inRoom) {
      this.pendingMove = false;
      if (wasConnected) this.stopVoice({ send: false });
    }
    if (!this.inRoom) {
      if (status.state === 'connected') {
        this.entryStatus.textContent = t('online.handshake');
        this.entryStatus.hidden = false;
      } else if (status.state === 'reconnecting') {
        this.entryStatus.textContent = t('online.reconnecting');
        this.entryStatus.hidden = false;
      } else if (status.state === 'closed') {
        this.entryStatus.textContent = t('online.offline');
        this.entryStatus.hidden = false;
      }
    }
    if (this.inRoom) {
      this.renderConnection();
      this.renderChatState();
      this.renderVoice();
      this.renderPosition(false);
      this.renderToolbar();
    }
  }

  handleMessage(message) {
    switch (message.type) {
      case 'joined':
        this.handleJoined(message);
        break;
      case 'state':
        this.handleState(message);
        break;
      case 'game':
        this.handleGame(message.game);
        break;
      case 'log':
        this.handleLog(message.entry);
        break;
      case 'moderation':
        this.handleModeration(message);
        break;
      case 'voice-signal':
        this.voice.handleSignal(message.from, message.data);
        break;
      case 'error':
        this.handleError(message);
        break;
      case 'kicked':
        this.handleKicked();
        break;
      case 'lobby-closed':
        this.handleLobbyClosed();
        break;
      case 'session-moved':
        this.handleSessionMoved();
        break;
      default:
        break;
    }
  }

  handleJoined(message) {
    const wasInRoom = this.inRoom;
    this.inRoom = true;
    this.entryBusy = false;
    this.code = message.code;
    this.selfId = message.selfId ?? message.snapshot?.selfId ?? this.selfId;
    if (message.token) {
      this.token = message.token;
      localStorage.setItem(TOKEN_PREFIX + this.code, this.token);
    } else {
      this.token = localStorage.getItem(TOKEN_PREFIX + this.code) ?? this.token;
    }
    this.applySnapshot(message.snapshot);
    this.voice.setSelfId(this.selfId);
    this.entryStatus.textContent = '';
    this.entryStatus.hidden = true;
    this.setEntryBusy(false);
    this.showEntry(false);
    this.updateUrl(this.code);
    this.updateShareLink();
    // `synced` separa «socket abierto» de «snapshot recibido»: entre reconnect y joined
    // la UI queda bloqueada para no enviar jugadas contra un estado obsoleto.
    this.connectionState = 'connected';
    this.connected = true;
    this.synced = true;
    this.banner.hidden = true;
    this.selectTab(this.activeTab || 'chat');
    if (!wasInRoom) {
      this.chatInput.value = '';
      this.selectedStartFen = STANDARD_START_FEN;
      this.renderStartPositionNote();
    }
    this.renderConnection();
    this.renderRoom({ animateGame: false });
    const self = this.selfMember();
    if (self?.name) {
      this.nameInput.value = self.name;
      localStorage.setItem(NAME_KEY, self.name);
    }
  }

  handleState(state) {
    if (state.variant) this.roomVariant = state.variant === '960' ? '960' : 'standard';
    if (state.startFen !== undefined) this.roomStartFen = state.startFen;
    this.ownerId = state.ownerId;
    this.seats = { ...state.seats };
    this.members = Array.isArray(state.members) ? state.members : this.members;
    this.drawOffer = state.drawOffer ?? null;
    this.updateSelfFlags();
    this.syncOrientation();
    this.renderHeader();
    this.renderPlayers();
    this.renderStatus();
    this.renderToolbar();
    this.renderMembers();
    this.renderVoice();
    this.renderChatState();
    this.renderPosition(false);
    this.syncVoicePeers();
  }

  handleGame(gameData) {
    if (!gameData) return;
    if (gameData.variant) this.roomVariant = gameData.variant === '960' ? '960' : 'standard';
    if (gameData.startFen !== undefined) this.roomStartFen = gameData.startFen;
    this.applyGame(gameData, { animate: true });
    this.renderPlayers();
    this.renderStatus();
    this.renderToolbar();
    this.renderMoves();
    this.renderResult();
    this.renderPosition(true);
  }

  async narrateOnlineMove(gameData, isVariant) {
    const level = getSettings().onlineNarrator ?? 'off';
    if (level === 'off') return;
    const lastSan = this.lastVerbose?.san ?? gameData.lastMove?.san;
    if (!lastSan) return;
    const token = (this.narrateToken = (this.narrateToken ?? 0) + 1);
    try {
      const sans = Array.isArray(gameData.history) ? gameData.history : [];
      const before = isVariant ? new VariantChess(gameData.startFen) : new Chess();
      for (const san of sans.slice(0, -1)) {
        try { before.move(san); } catch { break; }
      }
      const fenBefore = before.fen();
      const fenAfter = gameData.fen;
      const moveObj = { ...this.lastVerbose, before: fenBefore, after: fenAfter };
      const opening = isVariant ? null : detectOpening(sans);
      const previousOpening = !isVariant && sans.length > 1 ? detectOpening(sans.slice(0, -1)) : null;
      const transposition = isVariant ? null : findOpeningTransposition(sans, fenAfter, { previousOpening });
      const analyst = await this.app.ensureAnalyst();
      const [beforeAnalysis, afterAnalysis] = await Promise.all([
        analyst.analyze(fenBefore, { profile: 'game', priority: 7 }),
        analyst.analyze(fenAfter, { profile: 'game', priority: 7 }),
      ]);
      if (token !== this.narrateToken || !this.inRoom) return;
      const quality = classifyMove({ before: beforeAnalysis, after: afterAnalysis, move: moveObj, fenBefore, fenAfter });
      const coachLevel = level === 'normal' ? 'normal' : level;
      const coachText = describeMove({
        move: moveObj, fenBefore, fenAfter, ply: Math.max(0, sans.length - 1), quality,
        beforeAnalysis, opening, previousOpening, transposition, playerColor: null, commentaryLevel: coachLevel,
        neutral: true, suppressOpeningThreats: true,
      });
      const spoken = buildSpokenMove({
        san: lastSan, neutral: true, quality, opening, previousOpening,
        commentaryLevel: level === 'normal' ? 'normal' : 'extended', coachText, move: moveObj, beforeAnalysis,
      });
      const ending = gameData.result ? this.onlineResultSpeech(gameData) : '';
      const boardMatches = this.lastRenderedFen === fenAfter;
      if (boardMatches) {
        const threatSquares = level === 'threats'
          ? moveThreatAnalysis({ move: moveObj, fenBefore, fenAfter }).all.map((item) => item.square)
          : [];
        showBoardNarrationCues(this.board, {
          text: coachText,
          move: moveObj,
          fenAfter,
          alternatives: [],
          threatSquares,
        });
      }
      const speaking = this.app.speak([spoken, ending].filter(Boolean).join(' '), { silent: true, force: true });
      if (boardMatches) Promise.resolve(speaking).finally(() => clearBoardNarrationCues(this.board));
    } catch (error) {
      console.warn('Narrador online no disponible', error);
    }
  }

  onlineResultSpeech(gameData) {
    const result = gameData?.result;
    if (!result) return '';
    const reason = reasonLabel(result.reason);
    if (!result.winner) {
      return result.reason === 'stalemate'
        ? t('game.resultSpeechStalemate')
        : t('game.resultSpeechDraw', { reason });
    }
    const member = this.memberById(this.seats[result.winner]);
    const name = member?.name ?? seatLabel(result.winner);
    return t('online.resultSpeechWinner', { name, reason });
  }

  narrateOnlineResult(gameData) {
    const level = getSettings().onlineNarrator ?? 'off';
    if (level === 'off') return;
    const speech = this.onlineResultSpeech(gameData);
    if (speech) this.app.speak(speech, { silent: true, force: true });
  }

  handleLog(entry) {
    if (!entry) return;
    const key = entry.type === 'chat' ? entry.id : `${entry.event}|${entry.at}|${entry.params?.name ?? ''}`;
    if (!this.log.some((item) => (item.type === 'chat' ? item.id : `${item.event}|${item.at}|${item.params?.name ?? ''}`) === key)) {
      this.log.push(entry);
      if (this.log.length > 200) this.log.splice(0, this.log.length - 200);
    }
    this.renderLog();
  }

  handleModeration(message) {
    if (typeof message.chatMuted === 'boolean') this.chatMuted = message.chatMuted;
    if (typeof message.voiceMuted === 'boolean') this.voiceMuted = message.voiceMuted;
    if (this.voiceMuted) {
      this.stopVoice({ send: false });
      showToast(t('online.voiceMutedHost'), 'info', 3200);
    }
    if (this.chatMuted) showToast(t('online.chatMutedToast'), 'info', 3200);
    this.renderChatState();
    this.renderVoice();
    this.renderMembers();
  }

  handleError(message) {
    const key = ERROR_KEYS[message.code];
    const text = key ? t(key) : t('online.actionFailed');
    if (message.code === 'chat-muted') {
      this.chatMuted = true;
      this.renderChatState();
      this.renderMembers();
    }
    if (message.code === 'voice-muted') {
      this.voiceMuted = true;
      this.stopVoice({ send: false });
      this.renderVoice();
      this.renderMembers();
    }
    if (['stale-state', 'not-your-turn', 'illegal-move'].includes(message.code)) {
      this.pendingMove = false;
      this.client?.sync();
      this.renderPosition(false);
      this.renderToolbar();
    }
    if (!this.inRoom) {
      const code = normalizeCode(this.codeInput.value);
      if (['lobby-not-found', 'resume-failed', 'lobby-full'].includes(message.code)) this.forgetToken(code);
      this.entryBusy = false;
      this.closeClient();
      this.showEntry(true);
      this.setEntryBusy(false);
      this.codeInput.value = code;
      this.showEntryError(text);
      this.renderEntry();
      return;
    }
    if (['lobby-not-found', 'resume-failed'].includes(message.code)) {
      this.forgetToken(this.code);
      this.failRoom(text, { code: this.code });
      return;
    }
    showToast(text, 'error', 3400);
  }

  handleKicked() {
    const code = this.code;
    this.forgetToken(code);
    this.failRoom(t('online.errorKicked'), { code });
  }

  handleLobbyClosed() {
    const code = this.code;
    this.forgetToken(code);
    this.failRoom(t('online.errorClosed'), { code });
  }

  handleSessionMoved() {
    const code = this.code;
    this.forgetToken(code);
    this.failRoom(t('online.errorSessionMoved'), { code });
  }

  failRoom(message, options = {}) {
    const code = options.code ?? this.code;
    this.closeClient();
    this.stopVoice({ send: false });
    this.resetRoom({ code });
    if (message) {
      this.showEntryError(message);
      showToast(message, 'info', 3600);
    }
  }

  forgetToken(code) {
    if (code) localStorage.removeItem(TOKEN_PREFIX + code);
    if (this.code === code) this.token = null;
  }

  applySnapshot(snapshot) {
    if (!snapshot) return;
    this.snapshot = snapshot;
    this.ownerId = snapshot.ownerId;
    this.seats = { ...snapshot.seats };
    this.members = Array.isArray(snapshot.members) ? snapshot.members : [];
    this.selfId = snapshot.selfId ?? this.selfId;
    this.log = Array.isArray(snapshot.log) ? [...snapshot.log] : [];
    this.updateSelfFlags();
    this.syncOrientation();
    this.roomVariant = snapshot.game?.variant === '960' ? '960' : (snapshot.variant === '960' ? '960' : 'standard');
    this.roomStartFen = snapshot.game?.startFen ?? snapshot.startFen ?? this.roomStartFen;
    this.applyGame(snapshot.game, { animate: false, initial: true });
  }

  updateSelfFlags() {
    const self = this.selfMember();
    if (self) {
      this.chatMuted = Boolean(self.chatMuted);
      this.voiceMuted = Boolean(self.voiceMuted);
    }
    if (this.voiceMuted && this.voiceEnabled) this.stopVoice({ send: false });
  }

  syncOrientation() {
    const selfSeat = this.selfSeat();
    if (selfSeat && selfSeat !== this.lastSeat) {
      this.orientation = selfSeat;
      this.board.setOrientation(selfSeat);
    }
    this.lastSeat = selfSeat;
  }

  applyGame(gameData, options = {}) {
    if (!gameData) return;
    const previous = this.gameData;
    const previousStarted = Boolean(previous?.started);
    const previousResult = previous?.result;
    const previousSan = previous?.lastMove?.san ?? null;
    const previousFen = this.game?.fen() ?? null;
    const initial = Boolean(options.initial);
    const isNewMove = !initial && Boolean(previous) && Boolean(gameData.lastMove) && Boolean(gameData.started) && gameData.lastMove.san !== previousSan;
    this.gameData = gameData;
    this.gameVersion = Number(gameData.version) || 0;
    this.drawOffer = gameData.drawOffer ?? null;
    // El servidor envía FEN, PGN e historial. En Chess960 se reconstruye con VariantChess
    // desde la posición inicial y las jugadas SAN; en ajedrez estándar se conserva el PGN.
    const isVariant = gameData.variant === '960' || this.roomVariant === '960';
    let nextGame;
    let verbose;
    if (isVariant) {
      const startFen = gameData.startFen ?? this.roomStartFen ?? undefined;
      nextGame = new VariantChess(startFen);
      const sans = Array.isArray(gameData.history) ? gameData.history : [];
      if (sans.length) nextGame.replay(sans, startFen);
      if (gameData.fen && nextGame.fen() !== gameData.fen) nextGame.load(gameData.fen);
      verbose = nextGame.history({ verbose: true });
    } else {
      nextGame = new Chess();
      let loadedPgn = false;
      if (gameData.pgn) {
        try {
          nextGame.loadPgn(gameData.pgn);
          loadedPgn = nextGame.fen() === (gameData.fen || DEFAULT_FEN);
        } catch {
          loadedPgn = false;
        }
      }
      if (!loadedPgn) nextGame.load(gameData.fen || DEFAULT_FEN);
      verbose = nextGame.history({ verbose: true });
    }
    this.lastVerbose = verbose[verbose.length - 1] ?? null;
    const fenChanged = previousFen !== nextGame.fen();
    const resultChanged = Boolean(gameData.result) && !previousResult;
    if (this.gameInitialized && (fenChanged || resultChanged)) {
      if (gameData.started && !previousStarted) this.app.playSound('start');
      else if (gameData.result) this.app.playSound('gameEnd');
      else if (gameData.lastMove && gameData.lastMove.san !== previousSan) {
        if (nextGame.inCheck()) this.app.playSound('check');
        else if (this.lastVerbose?.captured) this.app.playSound('capture');
        else if (this.lastVerbose?.promotion) this.app.playSound('promote');
        else this.app.playSound('move');
      }
    }
    this.game = nextGame;
    this.gameInitialized = true;
    this.pendingMove = false;
    this.captured = { w: [], b: [] };
    for (const move of verbose) {
      if (move.captured) this.captured[move.color].push(move.captured);
    }
    let white = 0;
    let black = 0;
    for (const row of nextGame.board()) {
      for (const cell of row) {
        if (!cell) continue;
        const value = PIECE_VALUE[cell.type] ?? 0;
        if (cell.color === 'w') white += value;
        else black += value;
      }
    }
    this.materialDiff = white - black;
    if (initial) this.lastRenderedFen = null;
    if (isNewMove) {
      this.app.speech?.cancel?.();
      clearBoardNarrationCues(this.board);
      this.narrateOnlineMove(gameData, isVariant);
    }
    else if (resultChanged) this.narrateOnlineResult(gameData);
  }

  renderRoom(options = {}) {
    if (!this.inRoom) {
      this.renderEntry();
      return;
    }
    this.entry.hidden = true;
    this.room.hidden = false;
    this.renderHeader();
    this.renderPosition(Boolean(options.animateGame));
    this.renderPlayers();
    this.renderStatus();
    this.renderToolbar();
    this.renderMoves();
    this.renderResult();
    this.renderLog();
    this.renderMembers();
    this.renderVoice();
    this.renderChatState();
    this.renderConnection();
  }

  renderEntry() {
    if (!this.entry || this.inRoom) return;
    this.entry.hidden = false;
    this.room.hidden = true;
    this.codePill.hidden = true;
    this.connectionPill.hidden = true;
    this.copyButton.hidden = true;
    this.leaveButton.hidden = true;
    this.title.textContent = t('online.title');
    this.subtitle.textContent = t('online.subtitle');
    this.renderStartPositionNote();
    this.setEntryBusy(this.entryBusy);
    if (!this.entryStatus.textContent) this.entryStatus.hidden = true;
  }

  renderHeader() {
    const streamLabel = t(getSettings().expandedGameTools ? 'stream.openButton' : 'stream.compactTitle');
    const streamSpan = this.streamButton?.querySelector('span');
    if (streamSpan) streamSpan.textContent = streamLabel;
    this.streamButton?.setAttribute('title', streamLabel);
    this.codePill.hidden = false;
    this.codePill.textContent = this.code ? t('online.roomTitle', { code: this.code }) : '';
    this.connectionPill.hidden = false;
    this.copyButton.hidden = false;
    this.leaveButton.hidden = false;
    this.title.textContent = this.code ? t('online.roomTitle', { code: this.code }) : t('online.title');
    const owner = this.memberById(this.ownerId);
    this.subtitle.textContent = owner ? t('online.ownerLine', { name: owner.name }) : t('online.subtitle');
    this.roomTitle.textContent = this.code ?? '—';
    this.ownerName.textContent = owner?.name ?? '—';
    this.updateShareLink();
  }

  /** Pinta estado de conexión y muestra el banner si falta sincronizar tras reconectar. */
  renderConnection() {
    if (!this.inRoom) return;
    const states = {
      connecting: t('online.connecting'),
      connected: t('online.connected'),
      reconnecting: t('online.reconnecting'),
      closed: t('online.offline'),
      idle: t('online.offline'),
    };
    const syncing = Boolean(this.connected && !this.synced);
    const label = syncing ? t('online.syncing') : states[this.connectionState] ?? t('online.offline');
    this.connectionPill.hidden = false;
    this.connectionPill.classList.toggle('is-online', this.connected && !syncing);
    this.connectionPill.classList.toggle('is-warn', !this.connected || syncing);
    this.connectionPill.classList.toggle('is-off', !this.connected && this.connectionState !== 'reconnecting');
    if (this.connectionLabel) this.connectionLabel.textContent = label;
    const showBanner = !this.connected || syncing;
    this.banner.hidden = !showBanner;
    this.bannerText.textContent = !this.connected
      ? (this.connectionState === 'connecting' ? t('online.connecting') : t('online.reconnecting'))
      : t('online.syncing');
    this.resyncButton.disabled = !this.connected;
  }

  renderPosition(animate) {
    if (!this.game) return;
    const actualFen = this.game.fen();
    const variationFen = this.streamVariationFen;
    const fen = variationFen || actualFen;
    if (this.boardRoot) this.boardRoot.setAttribute('aria-label', t('game.board'));
    this.board.setOrientation(this.orientation);
    if (this.lastRenderedFen !== fen) {
      const settings = getSettings();
      const last = variationFen ? null : this.gameData?.lastMove;
      const check = variationFen ? null : (this.game.inCheck() ? kingSquare(this.game, this.game.turn()) : null);
      this.board.setPosition(fen, {
        move: !variationFen && animate && settings.animations ? this.lastVerbose : null,
        lastMove: last && settings.highlightLastMove ? { from: last.from, to: last.to } : null,
        check,
        animate: !variationFen && animate && settings.animations,
      });
      this.lastRenderedFen = fen;
    }
    const canMove = !variationFen && this.canMove();
    this.board.setSelectableColor(canMove ? this.selfSeat() : null);
    this.board.setInteractive(canMove);
  }

  /** Muestra una variación del estudio de emisión sin modificar la partida online. */
  setStreamVariation(preview) {
    const fen = preview?.fen || null;
    if (this.streamVariationFen === fen) return;
    this.streamVariationFen = fen;
    this.lastRenderedFen = null;
    this.renderPosition(false);
  }

  renderPlayers() {
    const bottomColor = this.orientation;
    const topColor = oppositeColor(bottomColor);
    const settings = getSettings();
    const turn = this.game?.turn();
    const activeGame = Boolean(this.gameData?.started && !this.gameData?.result);
    const fill = (container, color) => {
      const memberId = this.seats[color];
      const member = this.memberById(memberId);
      const colorText = seatLabel(color);
      const isSelf = member && member.id === this.selfId;
      const isOwner = member && member.id === this.ownerId;
      const subtitleParts = [];
      if (member && !member.connected) subtitleParts.push(t('online.disconnected'));
      subtitleParts.push(colorText);
      if (isOwner) subtitleParts.push(t('online.owner'));
      if (isSelf) subtitleParts.push(t('online.you'));
      const material = color === 'w' ? Math.max(0, this.materialDiff) : Math.max(0, -this.materialDiff);
      const captured = member ? this.captured[color] : [];
      renderPlayerBar(container, {
        name: member?.name ?? t('online.emptySeat'),
        subtitle: subtitleParts.join(' · '),
        color,
        active: Boolean(activeGame && member?.connected && turn === color),
        captured,
        material,
        showClock: false,
        pieceSet: settings.pieceSet,
      });
      container.dataset.color = color;
      container.classList.toggle('is-offline', Boolean(member && !member.connected));
      container.classList.toggle('is-empty', !member);
    };
    fill(this.playerTop, topColor);
    fill(this.playerBottom, bottomColor);
  }

  renderStatus() {
    let chip = '';
    let text = '';
    const result = this.gameData?.result;
    const started = Boolean(this.gameData?.started);
    const selfSeat = this.selfSeat();
    const seatsFull = Boolean(this.seats.w && this.seats.b);
    const offline = this.offlineSeatName();
    const turn = this.game?.turn();
    if (result) {
      chip = t('online.finished');
      text = this.resultSummary();
    } else if (!seatsFull) {
      chip = t('online.waiting');
      text = t('online.waitingPlayers');
    } else if (offline) {
      chip = t('online.paused');
      text = t('online.pausedText', { name: offline });
    } else if (!started) {
      chip = t('online.preparing');
      text = t('online.preparingText');
    } else if (this.pendingMove) {
      chip = t('online.sending');
      text = t('online.sendingText');
    } else if (turn === selfSeat) {
      chip = t('online.yourTurn');
      text = t('online.makeMove');
    } else {
      const turnMember = this.memberById(this.seats[turn]);
      chip = t('online.turn');
      text = turnMember ? t('online.turnPlayer', { name: turnMember.name }) : t('online.waiting');
    }
    if (!result && this.drawOffer) {
      const offerText = this.drawOffer.by === this.selfId ? t('online.drawOfferSelf') : t('online.drawOfferOther');
      text = `${text} ${offerText}`.trim();
    }
    this.statusChip.textContent = chip;
    this.statusChip.classList.toggle('is-your-turn', Boolean(started && !result && turn === selfSeat));
    this.statusText.textContent = text;
  }

  renderToolbar() {
    if (this.narratorSelect) this.narratorSelect.value = getSettings().onlineNarrator ?? 'off';
    const selfSeat = this.selfSeat();
    const isOwner = this.selfId === this.ownerId;
    const started = Boolean(this.gameData?.started);
    const result = this.gameData?.result;
    const bothConnected = this.bothSeatsConnected();
    const offer = this.drawOffer;
    const offerByOther = Boolean(offer && offer.by !== this.selfId);
    this.resignButton.hidden = !(started && !result && selfSeat);
    this.offerDrawButton.hidden = !(started && !result && selfSeat && !offer);
    this.acceptDrawButton.hidden = !(started && !result && selfSeat && offerByOther);
    this.declineDrawButton.hidden = !(started && !result && selfSeat && offerByOther);
    this.newGameButton.hidden = !(result && isOwner);
    this.newGameButton.disabled = !this.connected || !bothConnected;
    this.takeWhiteButton.hidden = Boolean(selfSeat || this.seats.w || started);
    this.takeBlackButton.hidden = Boolean(selfSeat || this.seats.b || started);
    this.leaveSeatButton.hidden = !(selfSeat && !started);
    this.flipButton.disabled = false;
    const ready = this.connected && this.synced;
    this.resignButton.disabled = !ready;
    this.offerDrawButton.disabled = !ready;
    this.acceptDrawButton.disabled = !ready;
    this.declineDrawButton.disabled = !ready;
    this.leaveSeatButton.disabled = !ready;
    this.takeWhiteButton.disabled = !ready;
    this.takeBlackButton.disabled = !ready;
    this.newGameButton.disabled = !ready || !bothConnected;
  }

  renderMoves() {
    const moves = this.game?.history({ verbose: true }) ?? [];
    renderMoveList(this.movesEl, {
      moves,
      activeMoveIndex: moves.length - 1,
      clickable: false,
    });
  }

  renderResult() {
    const result = this.gameData?.result;
    if (!result) {
      this.resultEl.hidden = true;
      this.resultEl.innerHTML = '';
      return;
    }
    const winner = result.winner ? this.memberById(this.seats[result.winner]) : null;
    const title = result.winner
      ? t('online.winner', { name: winner?.name ?? seatLabel(result.winner) })
      : t('game.resultDraw');
    const reason = reasonLabel(result.reason);
    const selfSeat = this.selfSeat();
    const tone = !result.winner ? 'draw' : selfSeat ? (result.winner === selfSeat ? 'win' : 'loss') : 'neutral';
    const iconName = !result.winner
      ? (result.reason === 'stalemate' ? 'flag' : 'flag')
      : (result.reason === 'timeout' ? 'clock' : 'trophy');
    this.resultEl.className = `online-result is-${tone} reason-${result.reason ?? 'unknown'}`;
    this.resultEl.hidden = false;
    this.resultEl.innerHTML = `<span class="online-result-icon">${icon(iconName)}</span><div class="online-result-text"><strong></strong><small></small></div>`;
    this.resultEl.querySelector('strong').textContent = title;
    this.resultEl.querySelector('small').textContent = reason;
  }

  renderLog() {
    if (!this.chatLog || !this.inRoom) return;
    const nearBottom = this.chatLog.scrollHeight - this.chatLog.scrollTop - this.chatLog.clientHeight < 80;
    this.chatLog.innerHTML = '';
    if (!this.log.length) {
      const empty = document.createElement('p');
      empty.className = 'online-log-empty';
      empty.textContent = t('online.chatEmpty');
      this.chatLog.append(empty);
    }
    for (const entry of this.log) {
      if (entry.type === 'chat') {
        const article = document.createElement('article');
        article.className = 'online-chat-entry';
        if (entry.memberId === this.selfId) article.classList.add('is-self');
        const head = document.createElement('div');
        head.className = 'online-chat-head';
        const name = document.createElement('strong');
        name.textContent = entry.name ?? '';
        const time = document.createElement('time');
        time.textContent = timeLabel(entry.at);
        head.append(name, time);
        const body = document.createElement('p');
        body.textContent = entry.text ?? '';
        article.append(head, body);
        this.chatLog.append(article);
      } else {
        const text = this.eventText(entry);
        if (!text) continue;
        const row = document.createElement('div');
        row.className = 'online-log-event';
        const time = document.createElement('time');
        time.textContent = timeLabel(entry.at);
        const body = document.createElement('span');
        body.textContent = text;
        row.append(time, body);
        this.chatLog.append(row);
      }
    }
    if (nearBottom) this.chatLog.scrollTop = this.chatLog.scrollHeight;
  }

  renderMembers() {
    if (!this.membersEl || !this.inRoom) return;
    const members = [...this.members].sort((a, b) => {
      if (a.id === this.ownerId) return -1;
      if (b.id === this.ownerId) return 1;
      if (a.seat && b.seat) return a.seat.localeCompare(b.seat);
      if (a.seat) return -1;
      if (b.seat) return 1;
      return (a.joinedAt ?? 0) - (b.joinedAt ?? 0);
    });
    this.membersEl.innerHTML = '';
    for (const member of members) {
      const card = document.createElement('article');
      card.className = 'online-member';
      if (member.id === this.selfId) card.classList.add('is-self');
      if (!member.connected) card.classList.add('is-offline');
      const avatar = document.createElement('span');
      avatar.className = 'online-avatar';
      avatar.textContent = (member.name ?? '?').slice(0, 1).toUpperCase();
      const info = document.createElement('div');
      info.className = 'online-member-info';
      const nameRow = document.createElement('div');
      nameRow.className = 'online-member-name';
      const name = document.createElement('strong');
      name.textContent = member.name ?? '';
      nameRow.append(name);
      if (member.id === this.ownerId) nameRow.append(this.badge(t('online.owner'), 'gold'));
      if (member.id === this.selfId) nameRow.append(this.badge(t('online.you'), 'soft'));
      const meta = document.createElement('span');
      meta.className = 'online-member-meta';
      const parts = [member.seat ? seatLabel(member.seat) : t('online.spectator')];
      if (!member.connected) parts.push(t('online.disconnected'));
      if (member.chatMuted) parts.push(t('online.chatMutedShort'));
      if (member.voiceMuted) parts.push(t('online.voiceMutedShort'));
      meta.textContent = parts.join(' · ');
      info.append(nameRow, meta);
      if (member.voiceActive) {
        const voiceBadge = document.createElement('span');
        voiceBadge.className = 'online-voice-badge';
        voiceBadge.innerHTML = `${icon('mic')}<span>${t('online.inVoice')}</span>`;
        info.append(voiceBadge);
      }
      card.append(avatar, info);
      if (this.selfId === this.ownerId && member.id !== this.selfId) {
        const actions = document.createElement('div');
        actions.className = 'online-member-actions';
        actions.append(
          this.memberActionButton(member.id, 'chat', 'book', member.chatMuted ? 'online.unmuteChat' : 'online.muteChat'),
          this.memberActionButton(member.id, 'voice', member.voiceMuted ? 'mic-off' : 'mic', member.voiceMuted ? 'online.unmuteVoice' : 'online.muteVoice'),
          this.memberActionButton(member.id, 'kick', 'trash', 'online.kick', true),
        );
        card.append(actions);
      }
      this.membersEl.append(card);
    }
  }

  badge(text, variant) {
    const span = document.createElement('span');
    span.className = `pill pill-${variant === 'gold' ? 'gold' : 'soft'} online-mini-pill`;
    span.textContent = text;
    return span;
  }

  memberActionButton(memberId, action, iconName, labelKey, danger = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `online-member-action${danger ? ' danger' : ''}`;
    button.dataset.onlineAction = action;
    button.dataset.memberId = memberId;
    button.innerHTML = `${icon(iconName)}<span></span>`;
    button.querySelector('span').textContent = t(labelKey);
    button.setAttribute('aria-label', t(labelKey));
    button.title = t(labelKey);
    button.disabled = !this.connected;
    return button;
  }

  renderVoice() {
    if (!this.voiceJoinButton) return;
    const supported = Boolean(navigator.mediaDevices?.getUserMedia);
    const secure = window.isSecureContext;
    const available = supported && secure;
    this.voiceJoinButton.hidden = this.voiceEnabled || !available || this.voiceMuted;
    this.voiceLeaveButton.hidden = !this.voiceEnabled;
    this.micButton.hidden = !this.voiceEnabled;
    this.deafenButton.hidden = !this.voiceEnabled;
    this.voiceJoinButton.disabled = !this.connected || !this.synced || !available || this.voiceMuted || this.voiceJoining;
    this.micButton.innerHTML = icon(this.micMuted ? 'mic-off' : 'mic');
    this.deafenButton.innerHTML = icon(this.deafened ? 'headphones-off' : 'headphones');
    this.micButton.title = t(this.micMuted ? 'online.micUnmute' : 'online.micMute');
    this.micButton.setAttribute('aria-label', this.micButton.title);
    this.micButton.classList.toggle('is-active', this.micMuted);
    this.deafenButton.title = t(this.deafened ? 'online.undeafen' : 'online.deafen');
    this.deafenButton.setAttribute('aria-label', this.deafenButton.title);
    this.deafenButton.classList.toggle('is-active', this.deafened);
    let note = t('online.voiceHint');
    if (!supported) note = t('online.voiceUnavailable');
    else if (!secure) note = t('online.voiceSecure');
    else if (this.voiceMuted) note = t('online.voiceMutedHost');
    else if (this.voiceJoining) note = t('online.voiceJoining');
    else if (this.voiceEnabled) note = t('online.voiceOn');
    this.voiceNote.textContent = note;
    this.voiceNote.classList.toggle('is-error', !supported || !secure || this.voiceMuted);
    this.voiceNote.classList.toggle('is-ok', this.voiceEnabled && !this.voiceMuted);
  }

  renderChatState() {
    if (!this.chatInput) return;
    const disabled = !this.inRoom || !this.connected || !this.synced || this.chatMuted;
    this.chatInput.disabled = disabled;
    this.chatSend.disabled = disabled;
    this.chatForm.classList.toggle('is-disabled', disabled);
    this.chatNote.hidden = !this.chatMuted;
  }

  render() {
    if (this.inRoom) this.renderRoom({ animateGame: false });
    else this.renderEntry();
  }

  refreshLanguage() {
    if (this.inRoom) this.renderRoom({ animateGame: false });
    else {
      this.renderEntry();
      if (this.entryStatus.textContent) this.entryStatus.hidden = false;
    }
  }

  refreshAppearance() {
    applyBoardAppearance(this.boardRoot, getSettings(), this.board);
    this.board.setOrientation(this.orientation);
    this.renderPosition(false);
    this.renderPlayers();
  }

  handlePageHide() {
    this.closeClient();
    this.voice.disable();
  }

  updateUrl(code) {
    const url = new URL(location.href);
    if (code) url.searchParams.set('sala', code);
    else url.searchParams.delete('sala');
    history.replaceState(null, '', url);
  }

  updateShareLink() {
    this.shareLink = this.buildShareLink();
    if (this.linkInput) this.linkInput.value = this.shareLink;
  }

  buildShareLink() {
    if (!this.code) return '';
    const publicUrl = window.AJEDREZ_PUBLIC_URL || document.querySelector('meta[name="ajedrez-public-url"]')?.content;
    if (publicUrl) return `${publicUrl.replace(/\/$/, '')}/?sala=${encodeURIComponent(this.code)}`;
    let base = location.origin;
    const localHost = ['localhost', '127.0.0.1'].includes(location.hostname);
    if (localHost && this.serverInfo?.lanUrls?.length && !this.serverInfo.secure) {
      base = this.serverInfo.lanUrls[0].replace(/\/$/, '');
    }
    return `${base}/?sala=${encodeURIComponent(this.code)}`;
  }

  async copyShareLink() {
    const link = this.shareLink || this.buildShareLink();
    if (!link) {
      showToast(t('online.shareUnavailable'), 'info', 2200);
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      showToast(t('online.linkCopied'), 'success', 1800);
    } catch {
      this.linkInput.value = link;
      this.linkInput.focus();
      this.linkInput.select();
      showToast(t('online.copyManually'), 'info', 2800);
    }
  }

  selectTab(tab, options = {}) {
    if (!['chat', 'people', 'moves'].includes(tab)) return;
    this.activeTab = tab;
    this.root.querySelectorAll('[data-online-tab]').forEach((button) => {
      const active = button.dataset.onlineTab === tab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    this.root.querySelectorAll('[data-online-panel]').forEach((panel) => {
      const active = panel.dataset.onlinePanel === tab;
      panel.classList.toggle('is-active', active);
      panel.hidden = !active;
    });
    if (options.focus && tab === 'chat' && this.connected && !this.chatMuted) {
      setTimeout(() => this.chatInput.focus(), 60);
    }
  }

  handleSelect(square) {
    if (!this.canMove()) return;
    let moves = [];
    try {
      moves = this.game.moves({ square, verbose: true });
    } catch {
      moves = [];
    }
    this.board.setLegalMoves(moves);
  }

  async handleBoardMove(payload) {
    if (!this.canMove()) return;
    let promotion = payload.promotion;
    if (payload.needsPromotion) {
      this.promotionOpen = true;
      this.board.setInteractive(false);
      promotion = await promotionDialog(this.selfSeat(), getSettings().pieceSet);
      this.promotionOpen = false;
      if (!promotion) {
        this.renderPosition(false);
        return;
      }
    }
    const sent = this.client?.send({
      type: 'move',
      from: payload.from,
      to: payload.to,
      promotion,
      version: this.gameVersion,
    });
    if (!sent) {
      showToast(t('online.errorSend'), 'error', 2600);
      this.renderPosition(false);
      return;
    }
    this.pendingMove = true;
    this.board.setInteractive(false);
    this.renderStatus();
  }

  sendChat() {
    if (!this.inRoom || !this.connected || !this.synced || this.chatMuted) return;
    const text = this.chatInput.value.trim();
    if (!text) return;
    const sent = this.client?.send({ type: 'chat', text });
    if (sent) {
      this.chatInput.value = '';
      this.chatInput.focus();
    } else {
      showToast(t('online.errorSend'), 'error', 2600);
    }
  }

  sendCommand(command) {
    if (!this.connected || !this.synced) {
      showToast(t('online.errorOffline'), 'error', 2600);
      return;
    }
    if (!this.client?.send(command)) showToast(t('online.errorSend'), 'error', 2600);
  }

  async resign() {
    const confirmed = await confirmDialog({
      title: t('online.resignConfirmTitle'),
      message: t('online.resignConfirmText'),
      confirmLabel: t('online.resign'),
    });
    if (confirmed) this.sendCommand({ type: 'resign' });
  }

  flipBoard() {
    this.orientation = oppositeColor(this.orientation);
    this.board.setOrientation(this.orientation);
    this.board.clearSelection();
    this.renderPlayers();
  }

  async joinVoice() {
    if (this.voiceEnabled || this.voiceJoining || !this.connected || !this.synced) return;
    if (this.voiceMuted) {
      showToast(t('online.voiceMutedHost'), 'info', 2800);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
      showToast(t('online.voiceUnavailable'), 'info', 3200);
      return;
    }
    this.voiceJoining = true;
    this.renderVoice();
    const enabled = await this.voice.enable();
    this.voiceJoining = false;
    if (!enabled) {
      this.renderVoice();
      return;
    }
    this.voice.setSelfId(this.selfId);
    this.voice.setLocalMuted(false);
    this.micMuted = false;
    this.deafened = false;
    this.voice.setDeafened(false);
    const sent = this.client?.send({ type: 'voice', active: true });
    if (!sent) {
      this.stopVoice({ send: false });
      showToast(t('online.errorSend'), 'error', 2600);
      return;
    }
    this.voiceEnabled = true;
    this.syncVoicePeers();
    this.renderVoice();
    this.renderMembers();
  }

  leaveVoice() {
    this.stopVoice({ send: true });
    this.renderMembers();
  }

  stopVoice({ send = false } = {}) {
    if (send && this.connected) this.client?.send({ type: 'voice', active: false });
    this.voiceEnabled = false;
    this.voiceJoining = false;
    this.micMuted = false;
    this.deafened = false;
    this.voice.setLocalMuted(false);
    this.voice.setDeafened(false);
    this.voice.disable();
    this.renderVoice();
  }

  toggleMic() {
    if (!this.voiceEnabled) return;
    this.micMuted = !this.micMuted;
    this.voice.setLocalMuted(this.micMuted);
    this.renderVoice();
  }

  toggleDeafen() {
    if (!this.voiceEnabled) return;
    this.deafened = !this.deafened;
    this.voice.setDeafened(this.deafened);
    this.renderVoice();
  }

  syncVoicePeers() {
    if (!this.voiceEnabled) return;
    const peers = this.members
      .filter((member) => member.id !== this.selfId && member.connected && member.voiceActive)
      .map((member) => member.id);
    this.voice.setPeerState(peers);
  }

  handleVoiceError(error) {
    const text = String(error ?? '');
    let message = t('online.voiceError');
    if (text === 'unsupported') message = t('online.voiceUnavailable');
    else if (/NotAllowed|Permission/i.test(text)) message = t('online.micDenied');
    else if (/NotFound|Devices/i.test(text)) message = t('online.micMissing');
    showToast(message, 'error', 3600);
    this.voiceJoining = false;
    this.renderVoice();
  }

  async handleMemberAction(event) {
    const button = event.target.closest?.('[data-online-action]');
    if (!button || !this.connected || !this.synced) return;
    const memberId = button.dataset.memberId;
    const member = this.memberById(memberId);
    if (!member) return;
    const action = button.dataset.onlineAction;
    if (action === 'kick') {
      const confirmed = await confirmDialog({
        title: t('online.kickConfirmTitle'),
        message: t('online.kickConfirmText', { name: member.name }),
        confirmLabel: t('online.kick'),
      });
      if (confirmed) this.client?.send({ type: 'kick', memberId });
      return;
    }
    if (action === 'chat') {
      this.client?.send({ type: 'moderate', memberId, chatMuted: !member.chatMuted });
      return;
    }
    if (action === 'voice') {
      this.client?.send({ type: 'moderate', memberId, voiceMuted: !member.voiceMuted });
    }
  }

  handleStreamButton() {
    const stream = this.app.views.stream;
    if (stream?.isOpen()) {
      stream.closePalette();
      this.updateInlineToolsVisibility();
      return;
    }
    if (getSettings().expandedGameTools) {
      stream?.openPalette();
      return;
    }
    this.inlineTools.hidden = false;
    this.inlineStreamHost.hidden = false;
    stream?.openCompact(this.inlineStreamHost);
    this.updateInlineToolsVisibility();
  }

  updateInlineToolsVisibility() {
    if (!this.inlineTools) return;
    const visible = Boolean(this.inlineStreamHost && !this.inlineStreamHost.hidden && this.inlineStreamHost.childElementCount > 0);
    this.inlineTools.hidden = !visible;
  }

  async leaveAndExit() {
    if (this.inRoom) {
      const confirmed = await confirmDialog({
        title: t('online.leaveConfirmTitle'),
        message: t('online.leaveConfirmText'),
        confirmLabel: t('online.leave'),
      });
      if (!confirmed) return;
      this.leaveRoom({ silent: true });
    }
    this.app.navigate('home');
  }

  leaveRoom({ silent = false } = {}) {
    if (this.app.views.stream?.isOpen()) {
      this.app.views.stream.closePalette();
      this.updateInlineToolsVisibility();
    }
    const code = this.code;
    if (code) localStorage.removeItem(TOKEN_PREFIX + code);
    const client = this.client;
    this.client = null;
    if (client) client.leave();
    this.stopVoice({ send: false });
    this.resetRoom({ code });
    if (!silent) this.showEntryError(t('online.leftRoom'));
    this.updateUrl(null);
  }

  resetRoom({ code = null } = {}) {
    this.narrateToken = (this.narrateToken ?? 0) + 1;
    this.roomVariant = 'standard';
    this.roomStartFen = null;
    this.inRoom = false;
    this.entryBusy = false;
    this.selfId = null;
    this.ownerId = null;
    this.members = [];
    this.seats = { w: null, b: null };
    this.snapshot = null;
    this.game = null;
    this.gameData = null;
    this.gameVersion = 0;
    this.drawOffer = null;
    this.log = [];
    this.pendingMove = false;
    this.promotionOpen = false;
    this.chatMuted = false;
    this.voiceMuted = false;
    this.voiceEnabled = false;
    this.connected = false;
    this.synced = false;
    this.connectionState = 'idle';
    this.gameInitialized = false;
    this.lastRenderedFen = null;
    this.lastSeat = null;
    this.streamVariationFen = null;
    this.orientation = 'w';
    this.shareLink = '';
    this.lastVerbose = null;
    this.captured = { w: [], b: [] };
    this.materialDiff = 0;
    this.board.setInteractive(false);
    this.board.setOrientation('w');
    this.board.setPosition(DEFAULT_FEN, { animate: false });
    this.playerTop.innerHTML = '';
    this.playerBottom.innerHTML = '';
    this.movesEl.innerHTML = '';
    this.resultEl.innerHTML = '';
    this.resultEl.hidden = true;
    this.membersEl.innerHTML = '';
    this.chatLog.innerHTML = '';
    this.statusChip.textContent = '';
    this.statusText.textContent = '';
    this.linkInput.value = '';
    this.code = null;
    this.token = null;
    if (code) this.codeInput.value = code;
    this.entryStatus.textContent = '';
    this.entryStatus.hidden = true;
    this.renderEntry();
    this.updateUrl(null);
  }

  selfMember() {
    return this.members.find((member) => member.id === this.selfId) ?? null;
  }

  memberById(id) {
    return id ? this.members.find((member) => member.id === id) ?? null : null;
  }

  selfSeat() {
    if (!this.selfId) return null;
    if (this.seats.w === this.selfId) return 'w';
    if (this.seats.b === this.selfId) return 'b';
    return null;
  }

  bothSeatsConnected() {
    const white = this.memberById(this.seats.w);
    const black = this.memberById(this.seats.b);
    return Boolean(white?.connected && black?.connected);
  }

  offlineSeatName() {
    if (!this.seats.w || !this.seats.b) return null;
    const white = this.memberById(this.seats.w);
    const black = this.memberById(this.seats.b);
    if (white && !white.connected) return white.name;
    if (black && !black.connected) return black.name;
    return null;
  }

  /** El tablero solo acepta jugadas si hay sesión sincronizada, turno propio y ambos asientos conectados. */
  canMove() {
    if (!this.inRoom || !this.connected || !this.synced || !this.gameData?.started || this.gameData.result) return false;
    if (this.pendingMove || this.promotionOpen) return false;
    const selfSeat = this.selfSeat();
    if (!selfSeat || this.game?.turn() !== selfSeat) return false;
    return this.bothSeatsConnected();
  }

  resultSummary() {
    const result = this.gameData?.result;
    if (!result) return '';
    const reason = reasonLabel(result.reason);
    if (!result.winner) return `${t('game.resultDraw')} · ${reason}`;
    const member = this.memberById(this.seats[result.winner]);
    const name = member?.name ?? seatLabel(result.winner);
    return `${t('online.winner', { name })} · ${reason}`;
  }

  eventText(entry) {
    const key = EVENT_KEYS[entry?.event];
    if (!key) return '';
    const params = { ...(entry.params ?? {}) };
    if (params.color === 'w' || params.color === 'b') params.color = seatLabel(params.color);
    return t(key, params);
  }
}
