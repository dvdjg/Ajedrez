/**
 * @file deploy/cloudflare/src/feedback.js
 * @summary API de sugerencias/comentarios y administración protegida con ADMIN_TOKEN.
 * @requires Cloudflare D1 (binding DB) y secreto ADMIN_TOKEN.
 * @usedBy deploy/cloudflare/src/index.js.
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const CATEGORIES = new Set(['suggestion', 'bug', 'other']);
const STATUSES = new Set(['received', 'reviewing', 'answered', 'closed']);

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS feedback (
    id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    nickname TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'suggestion',
    message TEXT NOT NULL,
    page TEXT NOT NULL DEFAULT '',
    app_version TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'received',
    admin_reply TEXT NOT NULL DEFAULT '',
    replied_at INTEGER,
    client_token_hash TEXT NOT NULL,
    ip_hash TEXT NOT NULL DEFAULT ''
  )`,
  'CREATE INDEX IF NOT EXISTS idx_feedback_created ON feedback(created_at)',
  'CREATE INDEX IF NOT EXISTS idx_feedback_token ON feedback(client_token_hash, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_feedback_status ON feedback(status, created_at)',
];

let schemaReady = null;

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

function clip(value, maxLength) {
  return String(value ?? '').trim().slice(0, maxLength);
}

async function hashText(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function bearerToken(request) {
  const header = request.headers.get('Authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

function adminTokenValid(request, env) {
  const expected = String(env.ADMIN_TOKEN ?? '');
  const supplied = bearerToken(request);
  if (!expected || !supplied || expected.length !== supplied.length) return false;
  let diff = 0;
  for (let index = 0; index < expected.length; index += 1) {
    diff |= expected.charCodeAt(index) ^ supplied.charCodeAt(index);
  }
  return diff === 0;
}

function ensureSchema(env) {
  if (!env.DB) return Promise.reject(new Error('db-unavailable'));
  if (!schemaReady) {
    schemaReady = env.DB.batch(SCHEMA.map((sql) => env.DB.prepare(sql))).catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

function clientTokenValid(token) {
  return /^[a-f0-9]{32,128}$/i.test(String(token ?? ''));
}

function publicFeedback(row) {
  return {
    id: row.id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    nickname: row.nickname,
    category: row.category,
    message: row.message,
    page: row.page,
    version: row.app_version,
    language: row.language,
    status: row.status,
    adminReply: row.admin_reply || '',
    repliedAt: row.replied_at || null,
  };
}

export async function feedbackApi(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  const token = bearerToken(request);
  if (!clientTokenValid(token)) return json({ error: 'invalid-client-token' }, 400);
  try {
    const tokenHash = await hashText(token);
    if (request.method === 'POST' && url.pathname === '/api/feedback') {
      const raw = await request.text();
      if (raw.length > 12000) return json({ error: 'payload-too-large' }, 413);
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return json({ error: 'invalid-json' }, 400);
      }
      if (clip(body?.website, 120)) return json({ ok: true, id: 'ignored', status: 'received' }, 201);
      const message = String(body?.message ?? '').trim();
      if (message.length < 5 || message.length > 1500) return json({ error: 'invalid-message' }, 400);
      const nickname = String(body?.nickname ?? '').trim();
      if (nickname.length < 2 || nickname.length > 40) return json({ error: 'invalid-nickname' }, 400);
      const category = CATEGORIES.has(body?.category) ? body.category : 'suggestion';
      const page = clip(body?.page, 120);
      const appVersion = clip(body?.version, 40);
      const language = clip(body?.language, 20);
      const ip = request.headers.get('CF-Connecting-IP')
        || request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim()
        || '';
      const ipHash = ip ? (await hashText(ip)).slice(0, 24) : '';
      await ensureSchema(env);
      const now = Date.now();
      const tokenRate = await env.DB.prepare(
        'SELECT COUNT(*) AS count FROM feedback WHERE client_token_hash = ? AND created_at > ?',
      ).bind(tokenHash, now - 3600000).first();
      if (Number(tokenRate?.count ?? 0) >= 5) return json({ error: 'rate-limit' }, 429);
      if (ipHash) {
        const ipRate = await env.DB.prepare(
          'SELECT COUNT(*) AS count FROM feedback WHERE ip_hash = ? AND created_at > ?',
        ).bind(ipHash, now - 3600000).first();
        if (Number(ipRate?.count ?? 0) >= 20) return json({ error: 'rate-limit' }, 429);
      }
      const id = crypto.randomUUID ? crypto.randomUUID() : `fb-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      await env.DB.prepare(
        `INSERT INTO feedback (id, created_at, updated_at, nickname, category, message, page, app_version, language, status, client_token_hash, ip_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'received', ?, ?)`,
      ).bind(id, now, now, nickname, category, message, page, appVersion, language, tokenHash, ipHash).run();
      return json({ ok: true, id, status: 'received', createdAt: now }, 201);
    }
    if (request.method === 'GET' && url.pathname === '/api/feedback/mine') {
      await ensureSchema(env);
      const rows = await env.DB.prepare(
        'SELECT * FROM feedback WHERE client_token_hash = ? ORDER BY created_at DESC LIMIT 50',
      ).bind(tokenHash).all();
      return json({ items: (rows.results ?? []).map(publicFeedback) });
    }
    return json({ error: 'not-found' }, 404);
  } catch (error) {
    console.error('feedback api failed', error);
    return json({ error: 'server-error' }, 500);
  }
}

export async function adminFeedbackApi(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  if (!env.ADMIN_TOKEN) return json({ error: 'admin-not-configured' }, 503);
  if (!adminTokenValid(request, env)) return json({ error: 'unauthorized' }, 401);
  try {
    await ensureSchema(env);
    if (request.method === 'GET' && (url.pathname === '/api/admin/feedback' || url.pathname === '/api/admin/feedback/')) {
      const status = url.searchParams.get('status') ?? '';
      const category = url.searchParams.get('category') ?? '';
      const query = clip(url.searchParams.get('q') ?? '', 120);
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 50));
      const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
      const clauses = [];
      const bindings = [];
      if (STATUSES.has(status)) {
        clauses.push('status = ?');
        bindings.push(status);
      }
      if (CATEGORIES.has(category)) {
        clauses.push('category = ?');
        bindings.push(category);
      }
      if (query) {
        clauses.push('(nickname LIKE ? OR message LIKE ? OR admin_reply LIKE ?)');
        const like = `%${query}%`;
        bindings.push(like, like, like);
      }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS total FROM feedback ${where}`).bind(...bindings).first();
      const rows = await env.DB.prepare(
        `SELECT * FROM feedback ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      ).bind(...bindings, limit, offset).all();
      return json({ items: (rows.results ?? []).map(publicFeedback), total: Number(totalRow?.total ?? 0) });
    }
    const match = url.pathname.match(/^\/api\/admin\/feedback\/([^/]+)(?:\/reply)?$/);
    if (request.method === 'POST' && match) {
      const id = decodeURIComponent(match[1]);
      const raw = await request.text();
      if (raw.length > 16000) return json({ error: 'payload-too-large' }, 413);
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return json({ error: 'invalid-json' }, 400);
      }
      const row = await env.DB.prepare('SELECT * FROM feedback WHERE id = ?').bind(id).first();
      if (!row) return json({ error: 'not-found' }, 404);
      let adminReply = row.admin_reply ?? '';
      let repliedAt = row.replied_at ?? null;
      if (body?.adminReply !== undefined) {
        const reply = String(body.adminReply ?? '').trim();
        if (reply.length > 3000) return json({ error: 'reply-too-long' }, 400);
        adminReply = reply;
        repliedAt = reply ? (row.replied_at || Date.now()) : null;
      }
      let status = STATUSES.has(body?.status) ? body.status : row.status;
      if (adminReply && status === 'received') status = 'answered';
      const now = Date.now();
      await env.DB.prepare(
        'UPDATE feedback SET admin_reply = ?, status = ?, replied_at = ?, updated_at = ? WHERE id = ?',
      ).bind(adminReply, status, repliedAt, now, id).run();
      const updated = await env.DB.prepare('SELECT * FROM feedback WHERE id = ?').bind(id).first();
      return json({ ok: true, item: publicFeedback(updated) });
    }
    return json({ error: 'not-found' }, 404);
  } catch (error) {
    console.error('admin feedback api failed', error);
    return json({ error: 'server-error' }, 500);
  }
}
