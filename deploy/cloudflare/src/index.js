import { LobbyHub } from '../../../server/lobbyHub.js';

const HUB_NAME = 'global';

class SocketAdapter {
  constructor(socket, clients) {
    this.socket = socket;
    this.clients = clients;
    this.listeners = new Map();
    this.readyState = 1;
    this.isAlive = true;
    socket.addEventListener('message', (event) => this.emit('message', event.data));
    socket.addEventListener('close', () => {
      this.readyState = 3;
      this.clients.delete(this);
      this.emit('close');
    });
    socket.addEventListener('error', () => this.emit('error'));
  }

  on(event, handler) {
    const handlers = this.listeners.get(event) ?? [];
    handlers.push(handler);
    this.listeners.set(event, handlers);
    return this;
  }

  emit(event, data) {
    const handlers = this.listeners.get(event) ?? [];
    for (const handler of handlers) {
      try {
        handler(data);
      } catch (error) {
        console.error('WebSocket handler failed', error);
      }
    }
  }

  send(data) {
    if (this.socket.readyState !== 1) return;
    try {
      this.socket.send(data);
    } catch {}
  }

  close(code = 1000, reason = '') {
    try {
      this.socket.close(code, reason);
    } catch {}
  }

  terminate() {
    this.close(1000, 'terminated');
  }

  ping() {}
}

class SocketServer {
  constructor() {
    this.clients = new Set();
    this.connectionHandler = null;
  }

  on(event, handler) {
    if (event === 'connection') this.connectionHandler = handler;
  }

  connect(adapter) {
    this.clients.add(adapter);
    this.connectionHandler?.(adapter);
  }
}

export class LobbyHubDurableObject {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.server = new SocketServer();
    this.hub = new LobbyHub(this.server, { heartbeat: false });
  }

  async fetch(request) {
    const upgrade = request.headers.get('Upgrade');
    if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    const adapter = new SocketAdapter(server, this.server.clients);
    this.server.connect(adapter);
    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/ws') {
      const id = env.LOBBY_HUB.idFromName(HUB_NAME);
      return env.LOBBY_HUB.get(id).fetch(request);
    }
    if (url.pathname === '/api/health') {
      return json({ ok: true, online: true });
    }
    if (url.pathname === '/api/server-info') {
      return json({
        online: true,
        protocol: url.protocol.replace(':', ''),
        port: url.port ? Number(url.port) : null,
        secure: url.protocol === 'https:',
        origin: url.origin,
        lanUrls: [],
      });
    }
    return env.ASSETS.fetch(request);
  },
};

function json(value) {
  return new Response(JSON.stringify(value), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
