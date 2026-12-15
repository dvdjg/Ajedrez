/**
 * @file server/lobbyHub.js
 * @summary Autoridad de salas: miembros, asientos, partida, chat, moderación, voz y reconexión.
 * @requires chess.js, crypto y un servidor de sockets compatible.
 * @usedBy server.mjs y deploy/cloudflare/src/index.js.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { randomBytes, randomUUID } from 'node:crypto';
import { Chess } from '../vendor/chessjs/chess.js';
import { VariantChess } from '../src/core/variantChess.js';
import { generate960Position } from '../src/core/chess960.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_MEMBERS = 8;
const MAX_LOG = 120;
const MAX_NAME = 24;
const MAX_CHAT = 500;
const DISCONNECT_GRACE_MS = 120000;
const OWNER_GRACE_MS = 12000;
const PING_INTERVAL_MS = 25000;
const MAX_MESSAGES_PER_WINDOW = 60;
const RATE_WINDOW_MS = 10000;
const CHAT_COOLDOWN_MS = 500;

/**
 * Autoridad de salas en memoria. Mantiene miembros, asientos, partida, chat y voz.
 * Lo usan server.mjs (Node) y deploy/cloudflare/src/index.js (Worker).
 * Requiere un objeto servidor con `.on('connection')` y sockets con `.on/.send/.close/.ping`;
 * en Cloudflare se pasa `{ heartbeat: false }` porque el runtime gestiona los ping/pong.
 */
export class LobbyHub {
  constructor(webSocketServer, options = {}) {
    this.lobbies = new Map();
    this.sessions = new Map();
    this.webSocketServer = webSocketServer;
    webSocketServer.on('connection', (socket) => this.handleConnection(socket));
    // El adaptador de Cloudflare no puede emitir pings de protocolo nativos; allí el
    // cliente mantiene la conexión con su ping JSON y el runtime responde los control frames.
    if (options.heartbeat !== false) {
      this.heartbeat = setInterval(() => this.pingAll(), PING_INTERVAL_MS);
      this.heartbeat.unref?.();
    }
  }

  handleConnection(socket) {
    socket.isAlive = true;
    socket.on('pong', () => {
      socket.isAlive = true;
    });
    socket.on('message', (data) => this.handleMessage(socket, data));
    socket.on('close', () => this.handleClose(socket));
    socket.on('error', () => {});
    this.send(socket, { type: 'hello', serverTime: Date.now() });
  }

  pingAll() {
    for (const socket of this.webSocketServer.clients) {
      if (socket.isAlive === false) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      try {
        socket.ping();
      } catch {}
    }
  }

  handleMessage(socket, raw) {
    let message;
    try {
      message = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!message || typeof message !== 'object' || typeof message.type !== 'string') return;
    const session = this.sessions.get(socket);
    if (session && !this.allowMessage(session)) {
      this.send(socket, { type: 'error', code: 'rate-limit', message: 'Demasiados mensajes' });
      return;
    }
    if (!session) {
      if (message.type === 'create') return this.createLobby(socket, message);
      if (message.type === 'join') return this.joinLobby(socket, message);
      if (message.type === 'resume') return this.resumeLobby(socket, message);
      this.send(socket, { type: 'error', code: 'no-lobby', message: 'No estás en una sala' });
      return;
    }
    const lobby = this.lobbies.get(session.lobbyId);
    const member = lobby?.members.get(session.memberId);
    if (!lobby || !member) {
      this.sessions.delete(socket);
      this.send(socket, { type: 'error', code: 'lobby-closed', message: 'La sala ya no existe' });
      return;
    }
    member.lastSeen = Date.now();
    switch (message.type) {
      case 'leave':
        this.removeMember(lobby, member, 'leave');
        this.closeSocket(socket, 1000, 'left');
        break;
      case 'ping':
        this.send(socket, { type: 'pong', t: message.t });
        break;
      case 'sync':
        this.sendJoined(socket, lobby, member, false);
        break;
      case 'move':
        this.move(lobby, member, message);
        break;
      case 'resign':
        this.resign(lobby, member);
        break;
      case 'offer-draw':
        this.offerDraw(lobby, member);
        break;
      case 'accept-draw':
        this.acceptDraw(lobby, member);
        break;
      case 'decline-draw':
        this.declineDraw(lobby, member);
        break;
      case 'chat':
        this.chat(lobby, member, message.text);
        break;
      case 'take-seat':
        this.takeSeat(lobby, member, message.color);
        break;
      case 'leave-seat':
        this.leaveSeat(lobby, member);
        break;
      case 'new-game':
        this.newGame(lobby, member);
        break;
      case 'moderate':
        this.moderate(lobby, member, message);
        break;
      case 'kick':
        this.kick(lobby, member, message.memberId);
        break;
      case 'voice':
        this.setVoiceActive(lobby, member, Boolean(message.active));
        break;
      case 'voice-signal':
        this.relayVoiceSignal(lobby, member, message);
        break;
      default:
        break;
    }
  }

  allowMessage(session) {
    const now = Date.now();
    if (now - session.windowStart > RATE_WINDOW_MS) {
      session.windowStart = now;
      session.windowCount = 0;
    }
    session.windowCount += 1;
    return session.windowCount <= MAX_MESSAGES_PER_WINDOW;
  }

  createLobby(socket, message) {
    const name = sanitizeName(message.name);
    const variant = message.variant === '960' ? '960' : 'standard';
    const startFen = variant === '960'
      ? this.validateStartFen(message.startFen, '960') || generate960Position().fen
      : this.validateStartFen(message.startFen);
    const code = this.generateCode();
    const member = this.createMember(name, socket, true);
    const lobby = {
      code,
      createdAt: Date.now(),
      ownerId: member.id,
      members: new Map([[member.id, member]]),
      order: [member.id],
      seats: { w: member.id, b: null },
      variant,
      startFen,
      chess: this.createChess(variant, startFen),
      started: false,
      result: null,
      gameVersion: 0,
      drawOffer: null,
      log: [],
      timers: new Map(),
    };
    member.seat = 'w';
    this.lobbies.set(code, lobby);
    this.attachSession(socket, lobby, member);
    this.addEvent(lobby, 'create', { name });
    this.sendJoined(socket, lobby, member, true);
  }

  joinLobby(socket, message) {
    const code = String(message.code ?? '').trim().toUpperCase();
    const name = sanitizeName(message.name);
    const token = String(message.token ?? '');
    const lobby = this.lobbies.get(code);
    if (!lobby) {
      this.send(socket, { type: 'error', code: 'lobby-not-found', message: 'Sala no encontrada' });
      return;
    }
    if (token) {
      const existing = [...lobby.members.values()].find((member) => member.token === token);
      if (existing) {
        this.attachMember(socket, lobby, existing, name);
        return;
      }
    }
    if (lobby.members.size >= MAX_MEMBERS) {
      this.send(socket, { type: 'error', code: 'lobby-full', message: 'La sala está llena' });
      return;
    }
    const member = this.createMember(name, socket, false);
    lobby.members.set(member.id, member);
    lobby.order.push(member.id);
    if (!lobby.started) {
      const seat = this.emptySeatForJoin(lobby);
      if (seat) {
        lobby.seats[seat] = member.id;
        member.seat = seat;
      }
    }
    this.attachSession(socket, lobby, member);
    this.addEvent(lobby, 'join', { name });
    this.sendJoined(socket, lobby, member, true);
    this.broadcastState(lobby);
    this.maybeStart(lobby);
  }

  resumeLobby(socket, message) {
    const code = String(message.code ?? '').trim().toUpperCase();
    const token = String(message.token ?? '');
    const lobby = this.lobbies.get(code);
    if (!lobby) {
      this.send(socket, { type: 'error', code: 'lobby-not-found', message: 'Sala no encontrada' });
      return;
    }
    const member = [...lobby.members.values()].find((item) => item.token === token);
    if (!member) {
      this.send(socket, { type: 'error', code: 'resume-failed', message: 'No se pudo recuperar la sesión' });
      return;
    }
    this.attachMember(socket, lobby, member, member.name);
  }

  attachMember(socket, lobby, member, name) {
    const timers = lobby.timers;
    if (timers.has(`disc:${member.id}`)) {
      clearTimeout(timers.get(`disc:${member.id}`));
      timers.delete(`disc:${member.id}`);
    }
    if (member.id === lobby.ownerId && timers.has(`owner:${lobby.code}`)) {
      clearTimeout(timers.get(`owner:${lobby.code}`));
      timers.delete(`owner:${lobby.code}`);
    }
    if (member.socket && member.socket !== socket) {
      this.send(member.socket, { type: 'session-moved', message: 'La sesión se ha abierto en otro dispositivo' });
      this.closeSocket(member.socket, 4001, 'session-moved');
    }
    member.socket = socket;
    member.connected = true;
    member.lastSeen = Date.now();
    if (name) member.name = name;
    this.attachSession(socket, lobby, member);
    this.addEvent(lobby, 'reconnect', { name: member.name });
    this.sendJoined(socket, lobby, member, false);
    this.broadcastState(lobby);
    this.maybeStart(lobby);
  }

  attachSession(socket, lobby, member) {
    this.sessions.set(socket, {
      lobbyId: lobby.code,
      memberId: member.id,
      windowStart: Date.now(),
      windowCount: 0,
      lastChat: 0,
    });
    // Un socket nuevo cancela la cuenta atrás de abandono del miembro que vuelve.
    if (member.disconnectTimer) {
      clearTimeout(member.disconnectTimer);
      member.disconnectTimer = null;
    }
  }

  createMember(name, socket, owner) {
    return {
      id: randomUUID(),
      token: randomBytes(24).toString('base64url'),
      name,
      socket,
      connected: true,
      joinedAt: Date.now(),
      lastSeen: Date.now(),
      seat: null,
      chatMuted: false,
      voiceMuted: false,
      voiceActive: false,
      disconnectTimer: null,
      owner,
    };
  }

  emptySeatForJoin(lobby) {
    if (!lobby.seats.w) return 'w';
    if (!lobby.seats.b) return 'b';
    return null;
  }

  handleClose(socket) {
    const session = this.sessions.get(socket);
    if (!session) return;
    this.sessions.delete(socket);
    const lobby = this.lobbies.get(session.lobbyId);
    const member = lobby?.members.get(session.memberId);
    if (!lobby || !member || member.socket !== socket) return;
    member.connected = false;
    member.socket = null;
    member.voiceActive = false;
    member.lastSeen = Date.now();
    this.broadcastState(lobby);
    this.addEvent(lobby, 'disconnect', { name: member.name });
    // El owner tiene una gracia corta (12 s) para reconectar antes de transferir
    // la propiedad; el resto de miembros conserva la gracia larga (2 min).
    if (member.id === lobby.ownerId) {
      const timer = setTimeout(() => {
        if (lobby.ownerId !== member.id || member.connected) return;
        this.transferOwner(lobby, member);
      }, OWNER_GRACE_MS);
      timer.unref?.();
      lobby.timers.set(`owner:${lobby.code}`, timer);
    }
    const timer = setTimeout(() => {
      if (member.connected) return;
      this.removeMember(lobby, member, 'timeout');
    }, DISCONNECT_GRACE_MS);
    timer.unref?.();
    member.disconnectTimer = timer;
    lobby.timers.set(`disc:${member.id}`, timer);
  }

  removeMember(lobby, member, reason) {
    if (!lobby.members.has(member.id)) return;
    if (member.disconnectTimer) clearTimeout(member.disconnectTimer);
    lobby.timers.delete(`disc:${member.id}`);
    if (lobby.timers.has(`owner:${lobby.code}`)) {
      clearTimeout(lobby.timers.get(`owner:${lobby.code}`));
      lobby.timers.delete(`owner:${lobby.code}`);
    }
    const wasSeated = member.seat;
    if (wasSeated) {
      lobby.seats[wasSeated] = null;
      member.seat = null;
    }
    lobby.members.delete(member.id);
    lobby.order = lobby.order.filter((id) => id !== member.id);
    if (member.socket) {
      this.sessions.delete(member.socket);
      this.closeSocket(member.socket, 1000, reason);
      member.socket = null;
    }
    // Abandonar una partida en curso la cierra por abandono; si era espectador
    // o la sala no había empezado, no se toca el resultado.
    if (lobby.started && (reason === 'leave' || reason === 'kick' || reason === 'timeout')) {
      const winner = wasSeated === 'w' ? 'b' : wasSeated === 'b' ? 'w' : null;
      lobby.result = {
        winner,
        reason: reason === 'timeout' ? 'abandonment' : 'abandonment',
      };
      lobby.started = false;
      lobby.drawOffer = null;
      this.addEvent(lobby, 'gameEnd', { winner, reason: 'abandonment' });
      this.broadcastGame(lobby);
    }
    this.addEvent(lobby, reason === 'kick' ? 'kick' : 'leave', { name: member.name });
    if (member.id === lobby.ownerId || !lobby.ownerId) {
      this.transferOwner(lobby, member);
    }
    if (!lobby.members.size) {
      this.deleteLobby(lobby);
      return;
    }
    this.broadcastState(lobby);
    this.broadcastGame(lobby);
    this.maybeStart(lobby);
  }

  transferOwner(lobby, previousOwner = null) {
    if (!lobby.members.size) return;
    const candidates = lobby.order
      .map((id) => lobby.members.get(id))
      .filter((member) => member && member.id !== previousOwner?.id && member.connected);
    const fallback = lobby.order
      .map((id) => lobby.members.get(id))
      .filter((member) => member && member.id !== previousOwner?.id);
    const next = candidates[0] ?? fallback[0];
    if (!next) {
      if (!lobby.members.size) this.deleteLobby(lobby);
      return;
    }
    lobby.ownerId = next.id;
    next.owner = true;
    if (previousOwner) previousOwner.owner = false;
    this.addEvent(lobby, 'owner', { name: next.name });
    this.broadcastState(lobby);
  }

  deleteLobby(lobby) {
    for (const timer of lobby.timers.values()) clearTimeout(timer);
    lobby.timers.clear();
    for (const member of lobby.members.values()) {
      if (member.socket) {
        this.send(member.socket, { type: 'lobby-closed', message: 'La sala se ha cerrado' });
        this.closeSocket(member.socket, 1000, 'lobby-closed');
        this.sessions.delete(member.socket);
      }
    }
    this.lobbies.delete(lobby.code);
  }

  maybeStart(lobby) {
    if (lobby.started || lobby.result) return;
    const white = lobby.seats.w ? lobby.members.get(lobby.seats.w) : null;
    const black = lobby.seats.b ? lobby.members.get(lobby.seats.b) : null;
    if (!white || !black || !white.connected || !black.connected) return;
    this.startGame(lobby);
  }

  validateStartFen(value, variant = 'standard') {
    if (!value) return null;
    try {
      if (variant === '960') {
        const probe = new VariantChess(String(value));
        return probe.fen() ? String(value) : null;
      }
      const probe = new Chess(String(value));
      return probe.fen() ? String(value) : null;
    } catch {
      return null;
    }
  }

  createChess(variant, startFen) {
    try {
      if (variant === '960') return new VariantChess(startFen || undefined);
      return startFen ? new Chess(startFen) : new Chess();
    } catch {
      return variant === '960' ? new VariantChess() : new Chess();
    }
  }

  startGame(lobby) {
    lobby.chess = this.createChess(lobby.variant, lobby.startFen);
    lobby.started = true;
    lobby.result = null;
    lobby.drawOffer = null;
    lobby.gameVersion += 1;
    this.addEvent(lobby, 'gameStart', {});
    this.broadcastState(lobby);
    this.broadcastGame(lobby);
  }

  newGame(lobby, member) {
    if (member.id !== lobby.ownerId) return this.errorTo(member, 'not-owner', 'Solo el propietario puede iniciar una partida');
    const white = lobby.seats.w ? lobby.members.get(lobby.seats.w) : null;
    const black = lobby.seats.b ? lobby.members.get(lobby.seats.b) : null;
    if (!white || !black) return this.errorTo(member, 'seats-empty', 'Faltan jugadores');
    if (!white.connected || !black.connected) return this.errorTo(member, 'players-offline', 'Hay un jugador desconectado');
    this.startGame(lobby);
  }

  takeSeat(lobby, member, color) {
    const seat = color === 'w' || color === 'b' ? color : null;
    if (!seat) return;
    if (lobby.started) return this.errorTo(member, 'game-active', 'La partida ya está en marcha');
    if (lobby.seats[seat] && lobby.seats[seat] !== member.id) return this.errorTo(member, 'seat-taken', 'Ese asiento está ocupado');
    if (member.seat && member.seat !== seat) lobby.seats[member.seat] = null;
    lobby.seats[seat] = member.id;
    member.seat = seat;
    this.addEvent(lobby, 'seat', { name: member.name, color: seat });
    this.broadcastState(lobby);
    this.maybeStart(lobby);
  }

  leaveSeat(lobby, member) {
    if (!member.seat) return;
    if (lobby.started) return this.errorTo(member, 'game-active', 'No puedes dejar el asiento durante la partida');
    lobby.seats[member.seat] = null;
    member.seat = null;
    this.addEvent(lobby, 'unseat', { name: member.name });
    this.broadcastState(lobby);
  }

  move(lobby, member, message) {
    if (!lobby.started || lobby.result) return this.errorTo(member, 'game-inactive', 'La partida no está activa');
    if (!member.seat) return this.errorTo(member, 'spectator', 'Los espectadores no pueden mover');
    const white = lobby.seats.w ? lobby.members.get(lobby.seats.w) : null;
    const black = lobby.seats.b ? lobby.members.get(lobby.seats.b) : null;
    if (!white?.connected || !black?.connected) return this.errorTo(member, 'game-paused', 'La partida está en pausa');
    if (lobby.chess.turn() !== member.seat) return this.errorTo(member, 'not-your-turn', 'No es tu turno');
    // La versión es un control optimista: si el cliente jugó sobre una instantánea
    // antigua se rechaza y se le reenvía el snapshot actual en vez de adivinar.
    if (Number.isInteger(message.version) && message.version !== lobby.gameVersion) {
      this.errorTo(member, 'stale-state', 'La partida ha cambiado');
      this.sendJoined(member.socket, lobby, member, false);
      return;
    }
    const from = String(message.from ?? '');
    const to = String(message.to ?? '');
    const promotion = message.promotion ? String(message.promotion) : undefined;
    let applied = null;
    try {
      applied = lobby.chess.move({ from, to, promotion });
    } catch {
      applied = null;
    }
    if (!applied) return this.errorTo(member, 'illegal-move', 'Movimiento ilegal');
    lobby.gameVersion += 1;
    lobby.drawOffer = null;
    const result = evaluateChess(lobby.chess);
    if (result) {
      lobby.result = result;
      lobby.started = false;
      this.addEvent(lobby, 'gameEnd', result);
    }
    this.broadcastGame(lobby);
    if (result) this.broadcastState(lobby);
  }

  resign(lobby, member) {
    if (!lobby.started || !member.seat) return;
    const winner = member.seat === 'w' ? 'b' : 'w';
    lobby.result = { winner, reason: 'resignation' };
    lobby.started = false;
    lobby.drawOffer = null;
    this.addEvent(lobby, 'gameEnd', lobby.result);
    this.broadcastGame(lobby);
    this.broadcastState(lobby);
  }

  offerDraw(lobby, member) {
    if (!lobby.started || !member.seat) return;
    lobby.drawOffer = { by: member.id, at: Date.now() };
    this.addEvent(lobby, 'drawOffer', { name: member.name });
    this.broadcastState(lobby);
  }

  acceptDraw(lobby, member) {
    if (!lobby.started || !member.seat || !lobby.drawOffer) return;
    if (lobby.drawOffer.by === member.id) return;
    lobby.result = { winner: null, reason: 'agreement' };
    lobby.started = false;
    lobby.drawOffer = null;
    this.addEvent(lobby, 'gameEnd', lobby.result);
    this.broadcastGame(lobby);
    this.broadcastState(lobby);
  }

  declineDraw(lobby, member) {
    if (!lobby.drawOffer || lobby.drawOffer.by === member.id) return;
    lobby.drawOffer = null;
    this.addEvent(lobby, 'drawDeclined', { name: member.name });
    this.broadcastState(lobby);
  }

  chat(lobby, member, rawText) {
    const session = member.socket ? this.sessions.get(member.socket) : null;
    const now = Date.now();
    if (member.chatMuted) return this.errorTo(member, 'chat-muted', 'El anfitrión ha desactivado tu chat');
    if (session && now - session.lastChat < CHAT_COOLDOWN_MS) return;
    if (session) session.lastChat = now;
    const text = sanitizeText(rawText, MAX_CHAT);
    if (!text) return;
    const entry = {
      type: 'chat',
      id: randomUUID(),
      memberId: member.id,
      name: member.name,
      text,
      at: now,
    };
    this.pushLog(lobby, entry);
    this.broadcast(lobby, { type: 'log', entry });
  }

  moderate(lobby, member, message) {
    if (member.id !== lobby.ownerId) return this.errorTo(member, 'not-owner', 'Solo el propietario puede moderar');
    const target = lobby.members.get(String(message.memberId ?? ''));
    if (!target || target.id === lobby.ownerId) return;
    if (typeof message.chatMuted === 'boolean') target.chatMuted = message.chatMuted;
    if (typeof message.voiceMuted === 'boolean') {
      target.voiceMuted = message.voiceMuted;
      if (target.voiceMuted) target.voiceActive = false;
    }
    if (target.socket) {
      this.send(target.socket, {
        type: 'moderation',
        chatMuted: target.chatMuted,
        voiceMuted: target.voiceMuted,
      });
    }
    this.addEvent(lobby, 'moderation', {
      name: target.name,
      chatMuted: target.chatMuted,
      voiceMuted: target.voiceMuted,
    });
    this.broadcastState(lobby);
  }

  kick(lobby, member, targetId) {
    if (member.id !== lobby.ownerId) return this.errorTo(member, 'not-owner', 'Solo el propietario puede expulsar');
    const target = lobby.members.get(String(targetId ?? ''));
    if (!target || target.id === member.id) return;
    if (target.socket) {
      this.send(target.socket, { type: 'kicked', message: 'Te han expulsado de la sala' });
      this.closeSocket(target.socket, 4003, 'kicked');
    }
    this.removeMember(lobby, target, 'kick');
  }

  setVoiceActive(lobby, member, active) {
    if (active && member.voiceMuted) return this.errorTo(member, 'voice-muted', 'El anfitrión ha silenciado tu voz');
    if (member.voiceActive === active) return;
    member.voiceActive = active;
    this.broadcastState(lobby);
  }

  /** Relay de SDP/ICE; el audio nunca pasa por el servidor, solo la señalización. */
  relayVoiceSignal(lobby, member, message) {
    if (!member.voiceActive) return;
    const target = lobby.members.get(String(message.to ?? ''));
    if (!target?.socket || !target.connected) return;
    const data = message.data;
    if (!data || typeof data !== 'object' || JSON.stringify(data).length > 20000) return;
    this.send(target.socket, { type: 'voice-signal', from: member.id, data });
  }

  errorTo(member, code, message) {
    if (member.socket) this.send(member.socket, { type: 'error', code, message });
  }

  sendJoined(socket, lobby, member, includeToken) {
    this.send(socket, {
      type: 'joined',
      code: lobby.code,
      selfId: member.id,
      token: includeToken ? member.token : undefined,
      snapshot: this.snapshot(lobby, member.id),
    });
  }

  snapshot(lobby, selfId) {
    return {
      code: lobby.code,
      ownerId: lobby.ownerId,
      variant: lobby.variant ?? 'standard',
      startFen: lobby.startFen ?? null,
      selfId,
      seats: { ...lobby.seats },
      members: [...lobby.members.values()].map((member) => this.memberSummary(lobby, member)),
      log: lobby.log,
      game: this.gameSnapshot(lobby),
      serverTime: Date.now(),
    };
  }

  memberSummary(lobby, member) {
    return {
      id: member.id,
      name: member.name,
      connected: member.connected,
      seat: member.seat,
      owner: member.id === lobby.ownerId,
      chatMuted: member.chatMuted,
      voiceMuted: member.voiceMuted,
      voiceActive: member.voiceActive,
      joinedAt: member.joinedAt,
    };
  }

  gameSnapshot(lobby) {
    const verbose = lobby.chess.history({ verbose: true });
    const last = verbose[verbose.length - 1] ?? null;
    return {
      variant: lobby.variant ?? 'standard',
      startFen: lobby.chess.startFen ?? lobby.startFen ?? null,
      fen: lobby.chess.fen(),
      pgn: lobby.chess.pgn(),
      history: lobby.chess.history(),
      lastMove: last ? { from: last.from, to: last.to, san: last.san, color: last.color } : null,
      version: lobby.gameVersion,
      started: lobby.started,
      result: lobby.result,
      drawOffer: lobby.drawOffer,
      turn: lobby.chess.turn(),
      moveNumber: lobby.chess.moveNumber(),
    };
  }

  broadcastState(lobby) {
    this.broadcast(lobby, {
      type: 'state',
      ownerId: lobby.ownerId,
      variant: lobby.variant ?? 'standard',
      startFen: lobby.startFen ?? null,
      seats: { ...lobby.seats },
      members: [...lobby.members.values()].map((member) => this.memberSummary(lobby, member)),
      drawOffer: lobby.drawOffer,
    });
  }

  broadcastGame(lobby) {
    this.broadcast(lobby, { type: 'game', game: this.gameSnapshot(lobby) });
  }

  addEvent(lobby, event, params = {}) {
    const entry = { type: 'event', event, params, at: Date.now() };
    this.pushLog(lobby, entry);
    this.broadcast(lobby, { type: 'log', entry });
  }

  pushLog(lobby, entry) {
    lobby.log.push(entry);
    if (lobby.log.length > MAX_LOG) lobby.log.splice(0, lobby.log.length - MAX_LOG);
  }

  broadcast(lobby, message, exceptMemberId = null) {
    for (const member of lobby.members.values()) {
      if (!member.socket || !member.connected || member.id === exceptMemberId) continue;
      this.send(member.socket, message);
    }
  }

  send(socket, message) {
    if (!socket || socket.readyState !== 1) return;
    try {
      socket.send(JSON.stringify(message));
    } catch {}
  }

  closeSocket(socket, code, reason) {
    try {
      socket.close(code, reason);
    } catch {}
  }

  generateCode() {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      let code = '';
      for (let i = 0; i < 6; i += 1) {
        code += CODE_ALPHABET[randomBytes(1)[0] % CODE_ALPHABET.length];
      }
      if (!this.lobbies.has(code)) return code;
    }
    return `${Date.now().toString(36).slice(-6).toUpperCase()}`;
  }
}

function sanitizeName(value) {
  const name = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  return name || 'Invitado';
}

function sanitizeText(value, max) {
  return String(value ?? '').replace(/\u0000/g, '').trim().slice(0, max);
}

function evaluateChess(chess) {
  if (chess.isCheckmate()) {
    return { winner: chess.turn() === 'w' ? 'b' : 'w', reason: 'checkmate' };
  }
  if (chess.isStalemate()) return { winner: null, reason: 'stalemate' };
  if (chess.isInsufficientMaterial()) return { winner: null, reason: 'insufficient' };
  if (chess.isThreefoldRepetition()) return { winner: null, reason: 'repetition' };
  if (chess.isDrawByFiftyMoves?.()) return { winner: null, reason: 'fifty' };
  if (chess.isDraw()) return { winner: null, reason: 'draw' };
  return null;
}
