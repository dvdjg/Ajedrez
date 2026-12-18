/**
 * @file src/core/twitchChat.js
 * @summary Lectura anónima de chat público de Twitch por IRC WebSocket y parser testable de líneas.
 * @requires WebSocket opcional y DOM no requerido.
 * @usedBy BroadcastView.
 * @see docs/REFERENCIA_CODIGO.md
 */

const IRC_URL = 'wss://irc-ws.chat.twitch.tv:443';

function parseTags(rawTags) {
  const tags = {};
  for (const pair of String(rawTags ?? '').split(';')) {
    const [key, ...rest] = pair.split('=');
    if (!key) continue;
    tags[key] = rest.join('=');
  }
  return tags;
}

function unescapeTag(value) {
  return String(value ?? '')
    .replace(/\\s/g, ' ')
    .replace(/\\:/g, ';')
    .replace(/\\r/g, '\r')
    .replace(/\\n/g, '\n')
    .replace(/\\\\/g, '\\');
}

/** Interpreta una línea IRC de Twitch y devuelve mensaje, ping u otra línea. */
export function parseTwitchLine(line) {
  const text = String(line ?? '').replace(/\r?\n$/, '');
  if (!text) return { type: 'other' };
  if (text === 'PING :tmi.twitch.tv' || text.startsWith('PING ')) {
    return { type: 'ping', token: text.replace(/^PING\s+:?/, '') };
  }
  let rest = text;
  let tags = {};
  if (rest.startsWith('@')) {
    const space = rest.indexOf(' ');
    tags = parseTags(rest.slice(1, space));
    rest = rest.slice(space + 1);
  }
  if (rest.startsWith(':')) {
    const space = rest.indexOf(' ');
    rest = rest.slice(space + 1);
  }
  const match = rest.match(/^PRIVMSG\s+#([a-zA-Z0-9_]+)\s+:(.*)$/);
  if (!match) return { type: 'other' };
  const message = String(match[2] ?? '').trim().slice(0, 300);
  return {
    type: 'privmsg',
    channel: match[1].toLowerCase(),
    user: unescapeTag(tags['display-name']) || (rest.split('!')[0] ?? 'viewer').replace(/^:/, ''),
    color: /^#[0-9a-f]{6}$/i.test(tags.color ?? '') ? tags.color : '',
    message,
  };
}

/** Cliente IRC anónimo mínimo para mostrar el chat público de un canal en la emisión. */
export class TwitchChatReader {
  constructor({ channel = '', onMessage = null, onStatus = null } = {}) {
    this.channel = '';
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.socket = null;
    this.closed = true;
    this.retryTimer = null;
    this._keepAlive = false;
    this.setChannel(channel);
  }

  setChannel(channel) {
    const clean = String(channel ?? '').trim().replace(/^#/, '').toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (clean === this.channel) return;
    this.channel = clean;
    if (this._keepAlive) {
      this.disconnectSocket();
      if (this.channel) this.connect();
    }
  }

  connect() {
    if (!this.channel || !this.closed) return;
    if (typeof WebSocket === 'undefined') {
      this.onStatus?.('unsupported');
      return;
    }
    this.closed = false;
    try {
      this.socket = new WebSocket(IRC_URL);
    } catch {
      this.closed = true;
      this.onStatus?.('error');
      return;
    }
    const socket = this.socket;
    this.onStatus?.('connecting');
    socket.addEventListener('open', () => {
      if (this.socket !== socket) return;
      socket.send('CAP REQ :twitch.tv/tags');
      socket.send('PASS SCHMOOPIIE');
      socket.send(`NICK justinfan${Math.floor(Math.random() * 90000 + 10000)}`);
      socket.send(`JOIN #${this.channel}`);
      this.onStatus?.('connected');
    });
    socket.addEventListener('message', (event) => {
      if (this.socket !== socket) return;
      for (const line of String(event.data ?? '').split(/\r?\n/)) {
        const parsed = parseTwitchLine(line);
        if (parsed.type === 'ping') {
          try { socket.send(`PONG :${parsed.token || 'tmi.twitch.tv'}`); } catch {}
        } else if (parsed.type === 'privmsg' && parsed.message) {
          this.onMessage?.(parsed);
        }
      }
    });
    socket.addEventListener('close', () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.closed = true;
      this.onStatus?.('disconnected');
      this.scheduleRetry();
    });
    socket.addEventListener('error', () => {
      if (this.socket !== socket) return;
      this.onStatus?.('error');
      try { socket.close(); } catch {}
    });
  }

  scheduleRetry() {
    if (!this._keepAlive || this.retryTimer || !this.channel) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this._keepAlive && this.closed && this.channel) this.connect();
    }, 5000);
  }

  /** Activa la conexión y la reconexión automática. */
  setKeepAlive(value) {
    this._keepAlive = Boolean(value);
    if (!this._keepAlive) {
      this.disconnectSocket();
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    } else if (this.channel && this.closed) {
      this.connect();
    }
  }

  disconnectSocket() {
    const socket = this.socket;
    this.socket = null;
    this.closed = true;
    try { socket?.close(); } catch {}
  }

  disconnect() {
    this._keepAlive = false;
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.disconnectSocket();
  }
}
