/**
 * @file deploy/cloudflare/src/index.js
 * @summary Worker de Cloudflare, adaptador WebSocket y Durable Object del hub.
 * @requires Wrangler, binding LOBBY_HUB, binding ASSETS y nodejs_compat.
 * @usedBy Cloudflare Workers; cliente OnlineClient.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { LobbyHub } from '../../../server/lobbyHub.js';
import { tournamentsApi } from './tournaments.js';
import { adminFeedbackApi, feedbackApi } from './feedback.js';
import { streamApi } from './stream.js';

const HUB_NAME = 'global';

/**
 * Traduce un WebSocket de Cloudflare a la interfaz de socket que espera LobbyHub.
 * Cloudflare entrega eventos por `addEventListener`; LobbyHub espera `.on/.send/.close`.
 */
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

/**
 * Shim mínimo de WebSocketServer para reutilizar LobbyHub sin el paquete `ws`.
 * Solo implementa lo que el hub usa: `.clients`, `.on('connection')` y el alta de conexiones.
 */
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

/**
 * Durable Object que aloja el hub. Usa WebSockets estándar (no Hibernation API)
 * para conservar en memoria las salas y los timers mientras hay conexiones.
 * Se instancia una vez por nombre lógico; el Worker usa el nombre `global`.
 */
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
    // El par devuelve dos extremos: el cliente vuelve en la respuesta 101 y el
    // servidor se acepta con la API estándar para que el objeto siga activo.
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    const adapter = new SocketAdapter(server, this.server.clients);
    this.server.connect(adapter);
    return new Response(null, { status: 101, webSocket: client });
  }
}

/** Worker de entrada: enruta /ws al Durable Object y sirve APIs y assets. */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Un único objeto `global` contiene todas las salas. El protocolo existente
    // crea la sala después de conectar, por lo que no se conoce el código en el upgrade.
    if (url.pathname === '/ws') {
      const id = env.LOBBY_HUB.idFromName(HUB_NAME);
      return env.LOBBY_HUB.get(id).fetch(request);
    }
    if (url.pathname === '/api/health') {
      return json({ ok: true, online: true });
    }
    if (url.pathname.startsWith('/api/stream/')) {
      return streamApi(request, env, url);
    }
    if (url.pathname.startsWith('/api/profile')) {
      return profileApi(request, env, url);
    }
    if (url.pathname.startsWith('/api/friends')) {
      return friendsApi(request, env, url);
    }
    if (url.pathname.startsWith('/api/tournaments')) {
      return tournamentsApi(request, env, url);
    }
    if (url.pathname.startsWith('/api/notifications')) {
      return notificationsApi(request, env, url);
    }
    if (url.pathname === '/api/error-report') {
      return errorReportApi(request, env);
    }
    if (url.pathname === '/api/feedback' || url.pathname === '/api/feedback/mine') {
      return feedbackApi(request, env, url);
    }
    if (url.pathname.startsWith('/api/admin/feedback')) {
      return adminFeedbackApi(request, env, url);
    }
    if (url.pathname === '/admin/feedback' || url.pathname === '/admin/feedback/') {
      if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'method-not-allowed' }, 405);
      const assetRequest = new Request(new URL('/admin/feedback.html', url), { method: request.method });
      return env.ASSETS.fetch(assetRequest);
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

function clipText(value, maxLength) {
  return String(value ?? '').trim().slice(0, maxLength);
}

async function errorReportApi(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== 'POST') return json({ error: 'method-not-allowed' }, 405);
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  try {
    const raw = await request.text();
    if (raw.length > 20000) return json({ error: 'payload-too-large' }, 413);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: 'invalid-json' }, 400);
    }
    const message = clipText(body?.message, 2000);
    if (!message) return json({ error: 'message-required' }, 400);
    const context = clipText(body?.context, 200);
    const name = clipText(body?.name, 80);
    const stack = clipText(body?.stack, 8000);
    const version = clipText(body?.version, 40);
    const url = clipText(body?.url, 500);
    const platform = clipText(body?.platform, 200);
    const language = clipText(body?.language, 20);
    const reportId = typeof body?.id === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(body.id)
      ? body.id
      : `err-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const details = JSON.stringify(body ?? {}).slice(0, 12000);
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS error_reports (
        id TEXT PRIMARY KEY,
        created_at INTEGER NOT NULL,
        app_version TEXT,
        context TEXT,
        name TEXT,
        message TEXT NOT NULL,
        stack TEXT,
        url TEXT,
        platform TEXT,
        language TEXT,
        details_json TEXT NOT NULL DEFAULT '{}'
      )`,
    ).run();
    await env.DB.prepare(
      `INSERT INTO error_reports (id, created_at, app_version, context, name, message, stack, url, platform, language, details_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(reportId, Date.now(), version, context, name, message, stack, url, platform, language, details).run();
    return json({ ok: true, id: reportId }, 201);
  } catch (error) {
    console.error('error-report failed', error);
    return json({ error: 'server-error' }, 500);
  }
}

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}


const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

async function hashToken(token) {
  const bytes = new TextEncoder().encode(String(token));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function bearerToken(request) {
  const header = request.headers.get('Authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

function cleanUsername(value) {
  const username = String(value ?? '').trim().toLowerCase();
  return /^[a-z0-9_]{3,20}$/.test(username) ? username : '';
}

function normalizeRecovery(value) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function publicProfile(row, includeStats = true) {
  let avatar = {};
  let visibility = { stats: true, achievements: true };
  try { avatar = JSON.parse(row.avatar_json || '{}'); } catch {}
  try { visibility = { ...visibility, ...(JSON.parse(row.visibility_json || '{}')) }; } catch {}
  const profile = {
    id: row.id,
    username: row.username,
    displayName: row.display_name || '',
    bio: row.bio || '',
    avatar,
    visibility,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (includeStats && visibility.stats) {
    profile.stats = { clean: row.clean_count ?? 0, assisted: row.assisted_count ?? 0, total: row.total_count ?? 0 };
  }
  return profile;
}

async function profileWithStats(env, where, value) {
  const row = await env.DB.prepare(
    `SELECT p.*, COUNT(pr.activity_key) AS total_count,
      SUM(CASE WHEN pr.clean_best = 1 THEN 1 ELSE 0 END) AS clean_count,
      SUM(CASE WHEN pr.clean_best = 0 AND pr.assisted_best = 1 THEN 1 ELSE 0 END) AS assisted_count
     FROM profiles p LEFT JOIN progress pr ON pr.profile_id = p.id
     WHERE ${where} GROUP BY p.id LIMIT 1`,
  ).bind(value).first();
  return row;
}

async function profileApi(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  try {
    if (request.method === 'GET' && url.pathname === '/api/profile/me') {
      const token = bearerToken(request);
      if (!token) return json({ error: 'unauthorized' }, 401);
      const hash = await hashToken(token);
      const row = await profileWithStats(env, 'p.token_hash = ?', hash);
      if (!row) return json({ error: 'not-found' }, 404);
      const progress = await env.DB.prepare('SELECT * FROM progress WHERE profile_id = ?').bind(row.id).all();
      return json({ profile: publicProfile(row, true), progress: progress.results ?? [] });
    }
    if (request.method === 'GET' && url.pathname.startsWith('/api/profile/')) {
      const username = cleanUsername(decodeURIComponent(url.pathname.slice('/api/profile/'.length)));
      if (!username) return json({ error: 'invalid-username' }, 400);
      const row = await profileWithStats(env, 'p.username = ? COLLATE NOCASE', username);
      if (!row) return json({ error: 'not-found' }, 404);
      return json({ profile: publicProfile(row, true) });
    }
    if (request.method === 'POST' && url.pathname === '/api/profile/recover') {
      const body = await request.json().catch(() => null);
      const username = cleanUsername(body?.username);
      const code = normalizeRecovery(body?.recoveryCode);
      const newToken = String(body?.newToken ?? '');
      if (!username || code.length < 8 || newToken.length < 16) return json({ error: 'invalid-recovery' }, 400);
      const row = await env.DB.prepare('SELECT * FROM profiles WHERE username = ? COLLATE NOCASE').bind(username).first();
      if (!row?.recovery_hash || row.recovery_hash !== await hashToken(code)) return json({ error: 'invalid-recovery' }, 401);
      const newHash = await hashToken(newToken);
      await env.DB.prepare('UPDATE profiles SET token_hash = ?, updated_at = ? WHERE id = ?').bind(newHash, Date.now(), row.id).run();
      const updated = await profileWithStats(env, 'p.id = ?', row.id);
      const progress = await env.DB.prepare('SELECT * FROM progress WHERE profile_id = ?').bind(row.id).all();
      return json({ profile: publicProfile(updated, true), progress: progress.results ?? [] });
    }
    if (request.method === 'POST' && url.pathname === '/api/profile/sync') {
      const length = Number(request.headers.get('content-length') ?? 0);
      if (length > 65536) return json({ error: 'payload-too-large' }, 413);
      const body = await request.json().catch(() => null);
      const token = String(body?.token ?? '');
      if (token.length < 16) return json({ error: 'invalid-token' }, 400);
      const data = body?.profile ?? {};
      const username = cleanUsername(data.username);
      if (!username) return json({ error: 'invalid-username' }, 400);
      const displayName = String(data.displayName ?? '').trim().slice(0, 40);
      const bio = String(data.bio ?? '').trim().slice(0, 160);
      const avatarJson = JSON.stringify(data.avatar ?? {});
      const visibilityJson = JSON.stringify({ stats: Boolean(data.visibility?.stats ?? true), achievements: Boolean(data.visibility?.achievements ?? true) });
      const hash = await hashToken(token);
      const recovery = normalizeRecovery(body?.recoveryCode);
      const recoveryHash = recovery.length >= 8 ? await hashToken(recovery) : null;
      const now = Date.now();
      let existing = await env.DB.prepare('SELECT * FROM profiles WHERE token_hash = ?').bind(hash).first();
      if (!existing) {
        const taken = await env.DB.prepare('SELECT id FROM profiles WHERE username = ? COLLATE NOCASE').bind(username).first();
        if (taken) return json({ error: 'username-taken' }, 409);
        const id = crypto.randomUUID();
        await env.DB.prepare(
          `INSERT INTO profiles (id, username, token_hash, recovery_hash, display_name, bio, avatar_json, visibility_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(id, username, hash, recoveryHash, displayName, bio, avatarJson, visibilityJson, now, now).run();
      } else {
        const taken = await env.DB.prepare('SELECT id FROM profiles WHERE username = ? COLLATE NOCASE AND id != ?').bind(username, existing.id).first();
        if (taken) return json({ error: 'username-taken' }, 409);
        await env.DB.prepare(
          'UPDATE profiles SET username = ?, display_name = ?, bio = ?, avatar_json = ?, visibility_json = ?, recovery_hash = COALESCE(?, recovery_hash), updated_at = ? WHERE id = ?',
        ).bind(username, displayName, bio, avatarJson, visibilityJson, recoveryHash, now, existing.id).run();
      }
      const row = await profileWithStats(env, 'p.token_hash = ?', hash);
      const records = body?.progress?.records ?? {};
      const statements = [];
      for (const [key, record] of Object.entries(records).slice(0, 300)) {
        if (!record || !record.id) continue;
        statements.push(env.DB.prepare(
          `INSERT INTO progress (profile_id, activity_key, type, ref_id, title, level, clean_best, assisted_best, attempts, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(profile_id, activity_key) DO UPDATE SET
             clean_best = MAX(clean_best, excluded.clean_best),
             assisted_best = MAX(assisted_best, excluded.assisted_best),
             attempts = excluded.attempts, title = excluded.title, level = excluded.level, updated_at = excluded.updated_at`,
        ).bind(row.id, key, String(record.type ?? ''), String(record.id), String(record.title ?? ''), String(record.level ?? ''), record.cleanBest ? 1 : 0, record.assistedBest ? 1 : 0, Number(record.attempts ?? 1), Number(record.lastAt ?? now)));
      }
      if (statements.length) await env.DB.batch(statements);
      const finalRow = await profileWithStats(env, 'p.id = ?', row.id);
      return json({ profile: publicProfile(finalRow, true), synced: true });
    }
    return json({ error: 'not-found' }, 404);
  } catch (error) {
    console.error(error);
    return json({ error: 'server-error', detail: String(error?.message ?? error) }, 500);
  }
}


async function authProfile(request, env) {
  const token = bearerToken(request);
  if (!token) return null;
  const hash = await hashToken(token);
  return env.DB.prepare('SELECT * FROM profiles WHERE token_hash = ?').bind(hash).first();
}

async function friendsApi(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  try {
    const me = await authProfile(request, env);
    if (!me) return json({ error: 'unauthorized' }, 401);
    if (request.method === 'GET' && url.pathname === '/api/friends') {
      const rows = await env.DB.prepare(
        `SELECT f.requester_id, f.addressee_id, f.status, f.created_at AS since, p.*
         FROM friendships f JOIN profiles p ON p.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
         WHERE (f.requester_id = ? OR f.addressee_id = ?) AND f.status IN ('pending','accepted')`,
      ).bind(me.id, me.id, me.id).all();
      const friends = [];
      const incoming = [];
      const outgoing = [];
      for (const row of rows.results ?? []) {
        const profile = publicProfile(row, true);
        const entry = { profile, since: row.since };
        if (row.status === 'accepted') friends.push(entry);
        else if (row.addressee_id === me.id) incoming.push(entry);
        else outgoing.push(entry);
      }
      return json({ friends, incoming, outgoing });
    }
    const body = await request.json().catch(() => null);
    const targetName = cleanUsername(body?.username);
    if (!targetName) return json({ error: 'invalid-username' }, 400);
    const target = await env.DB.prepare('SELECT * FROM profiles WHERE username = ? COLLATE NOCASE').bind(targetName).first();
    if (!target) return json({ error: 'not-found' }, 404);
    if (target.id === me.id) return json({ error: 'self' }, 400);
    const existing = await env.DB.prepare(
      'SELECT * FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)',
    ).bind(me.id, target.id, target.id, me.id).first();
    if (request.method === 'POST' && url.pathname === '/api/friends/request') {
      if (existing?.status === 'blocked') return json({ error: 'blocked' }, 403);
      if (existing?.status === 'accepted') return json({ ok: true, status: 'accepted' });
      if (existing?.status === 'pending') {
        if (existing.addressee_id === me.id) {
          await env.DB.prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE requester_id = ? AND addressee_id = ?").bind(Date.now(), target.id, me.id).run();
          return json({ ok: true, status: 'accepted' });
        }
        return json({ ok: true, status: 'pending' });
      }
      const now = Date.now();
      await env.DB.prepare("INSERT INTO friendships (requester_id, addressee_id, status, created_at, updated_at) VALUES (?, ?, 'pending', ?, ?)").bind(me.id, target.id, now, now).run();
      await addNotification(env, target.id, 'friend-request', `Nueva solicitud de amistad de @${me.username}`, 'profile');
      return json({ ok: true, status: 'pending' });
    }
    if (request.method === 'POST' && url.pathname === '/api/friends/respond') {
      if (!existing || existing.status !== 'pending' || existing.addressee_id !== me.id) return json({ error: 'no-request' }, 404);
      if (body?.accept) {
        await env.DB.prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE requester_id = ? AND addressee_id = ?").bind(Date.now(), target.id, me.id).run();
        await addNotification(env, target.id, 'friend-accepted', `@${me.username} ha aceptado tu solicitud de amistad`, 'profile');
        return json({ ok: true, status: 'accepted' });
      }
      await env.DB.prepare('DELETE FROM friendships WHERE requester_id = ? AND addressee_id = ?').bind(target.id, me.id).run();
      return json({ ok: true, status: 'removed' });
    }
    if (request.method === 'POST' && url.pathname === '/api/friends/remove') {
      await env.DB.prepare('DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)').bind(me.id, target.id, target.id, me.id).run();
      return json({ ok: true });
    }
    if (request.method === 'POST' && url.pathname === '/api/friends/block') {
      await env.DB.prepare('DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)').bind(me.id, target.id, target.id, me.id).run();
      const now = Date.now();
      await env.DB.prepare("INSERT INTO friendships (requester_id, addressee_id, status, created_at, updated_at) VALUES (?, ?, 'blocked', ?, ?)").bind(me.id, target.id, now, now).run();
      return json({ ok: true });
    }
    return json({ error: 'not-found' }, 404);
  } catch (error) {
    console.error(error);
    return json({ error: 'server-error', detail: String(error?.message ?? error) }, 500);
  }
}


async function addNotification(env, profileId, type, text, link = null) {
  await env.DB.prepare('INSERT INTO notifications (id, profile_id, type, text, link, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), profileId, type, String(text).slice(0, 240), link, Date.now()).run();
}

async function notificationsApi(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  try {
    const me = await authProfile(request, env);
    if (!me) return json({ error: 'unauthorized' }, 401);
    if (request.method === 'GET') {
      const rows = await env.DB.prepare('SELECT * FROM notifications WHERE profile_id = ? ORDER BY created_at DESC LIMIT 30').bind(me.id).all();
      return json({ notifications: rows.results ?? [] });
    }
    if (request.method === 'POST' && url.pathname === '/api/notifications/read') {
      await env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE profile_id = ?').bind(me.id).run();
      return json({ ok: true });
    }
    return json({ error: 'not-found' }, 404);
  } catch (error) {
    console.error(error);
    return json({ error: 'server-error' }, 500);
  }
}
