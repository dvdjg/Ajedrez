/**
 * @file src/ui/onlineClient.js
 * @summary Transporte WebSocket con identidad, token, ping JSON, reconexión y cierre.
 * @requires Navegador con WebSocket y servidor /ws compatible.
 * @usedBy OnlineView y VoiceChat.
 * @see docs/REFERENCIA_CODIGO.md
 */

/**
 * Calcula la URL del WebSocket. Sin configuración usa el mismo origen; para una app
 * estática (GitHub Pages) o un APK se puede indicar un Worker externo con la meta
 * `ajedrez-hub-url` o `window.AJEDREZ_HUB_URL`.
 */
function resolveHubUrl() {
  const configured = window.AJEDREZ_HUB_URL || document.querySelector('meta[name="ajedrez-hub-url"]')?.content;
  if (!configured) return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  const url = new URL(configured, location.href);
  if (url.protocol === 'https:') url.protocol = 'wss:';
  else if (url.protocol === 'http:') url.protocol = 'ws:';
  if (!url.pathname.endsWith('/ws')) url.pathname = `${url.pathname.replace(/\/$/, '')}/ws`;
  return url.href;
}

/**
 * Transporte WebSocket de la sala. Gestiona identidad create/join/resume, ping JSON,
 * reconexión con backoff y cierre manual. Lo usa OnlineView; el servidor debe exponer /ws.
 */
export class OnlineClient {
  constructor({ onMessage, onStatus } = {}) {
    this.onMessage = onMessage ?? (() => {});
    this.onStatus = onStatus ?? (() => {});
    this.socket = null;
    this.identity = null;
    this.manualClose = false;
    this.connected = false;
    this.reconnectTimer = null;
    this.pingTimer = null;
    this.attempt = 0;
    this.latency = null;
    this.url = resolveHubUrl();
  }

  connect(identity) {
    this.identity = identity;
    this.manualClose = false;
    this.open();
  }

  open() {
    if (!this.identity) return;
    this.clearReconnect();
    this.onStatus({ state: this.attempt ? 'reconnecting' : 'connecting', attempt: this.attempt });
    let socket;
    try {
      socket = new WebSocket(this.url);
    } catch (error) {
      this.onStatus({ state: 'error', error: String(error?.message ?? error) });
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
    socket.addEventListener('open', () => {
      if (this.socket !== socket) return;
      this.connected = true;
      const identity = this.identity;
      this.send(identity.mode === 'create'
        ? { type: 'create', name: identity.name, variant: identity.variant, startFen: identity.startFen }
        : identity.mode === 'join'
          // Al reconectar, la identidad ya es resume con el token recibido en joined.
        ? { type: 'join', code: identity.code, name: identity.name, token: identity.token }
          : { type: 'resume', code: identity.code, token: identity.token });
      this.startPing();
      this.onStatus({ state: 'connected', latency: this.latency });
    });
    socket.addEventListener('message', (event) => {
      let message;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (!message || typeof message.type !== 'string') return;
      if (message.type === 'joined') {
        this.identity = { mode: 'resume', code: message.code, token: message.token ?? this.identity?.token };
        this.attempt = 0;
      }
      if (message.type === 'pong') {
        this.latency = Math.max(0, Date.now() - Number(message.t || Date.now()));
        this.onStatus({ state: 'connected', latency: this.latency });
        return;
      }
      this.onMessage(message);
    });
    socket.addEventListener('close', () => {
      if (this.socket !== socket) return;
      this.connected = false;
      this.stopPing();
      this.onStatus({ state: this.manualClose ? 'closed' : 'reconnecting', attempt: this.attempt });
      if (!this.manualClose && this.identity) this.scheduleReconnect();
    });
    socket.addEventListener('error', () => {
      this.onStatus({ state: 'reconnecting', attempt: this.attempt });
    });
  }

  send(message) {
    if (!this.connected || this.socket?.readyState !== WebSocket.OPEN) return false;
    try {
      this.socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  /** Backoff 0,8 s → 16 s; el intento se reinicia cuando llega un snapshot joined. */
  scheduleReconnect() {
    this.clearReconnect();
    const delay = Math.min(16000, 800 * 2 ** Math.min(this.attempt, 4));
    this.attempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.open();
    }, delay);
  }

  clearReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  startPing() {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      this.send({ type: 'ping', t: Date.now() });
    }, 18000);
  }

  stopPing() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  sync() {
    this.send({ type: 'sync' });
  }

  leave() {
    this.manualClose = true;
    this.send({ type: 'leave' });
    this.clearReconnect();
    this.stopPing();
    this.connected = false;
    if (this.socket) {
      try {
        this.socket.close(1000, 'leave');
      } catch {}
      this.socket = null;
    }
    this.onStatus({ state: 'closed' });
  }

  close() {
    this.manualClose = true;
    this.clearReconnect();
    this.stopPing();
    this.connected = false;
    if (this.socket) {
      try {
        this.socket.close();
      } catch {}
      this.socket = null;
    }
  }
}
