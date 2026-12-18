/**
 * @file deploy/cloudflare/src/stream.js
 * @summary API D1 para sincronizar el Modo emisión: estado en vivo y comandos remotos por sala.
 * @requires binding D1 DB y fetch estándar.
 * @usedBy deploy/cloudflare/src/index.js.
 * @see docs/REFERENCIA_CODIGO.md y docs/ROADMAP_EMISION.md
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};
const ROOM_RE = /^[a-z0-9]{4,24}$/i;
let tableReady = false;

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS },
  });
}

async function ensureTable(env) {
  if (tableReady) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS stream_sessions (
      room TEXT PRIMARY KEY,
      state_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      command_json TEXT,
      command_id TEXT
    )`,
  ).run();
  tableReady = true;
}

function clip(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

export async function streamApi(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  const match = url.pathname.match(/^\/api\/stream\/([^/]+)(\/command)?\/?$/);
  if (!match) return json({ error: 'not-found' }, 404);
  const room = decodeURIComponent(match[1]);
  if (!ROOM_RE.test(room)) return json({ error: 'invalid-room' }, 400);
  const commandPath = Boolean(match[2]);
  try {
    await ensureTable(env);
    if (commandPath && request.method === 'GET') {
      const row = await env.DB.prepare(
        'SELECT command_json, command_id FROM stream_sessions WHERE room = ?',
      ).bind(room).first();
      if (!row?.command_json || !row?.command_id) return json({ command: null });
      await env.DB.prepare(
        'UPDATE stream_sessions SET command_json = NULL, command_id = NULL WHERE room = ? AND command_id = ?',
      ).bind(room, row.command_id).run();
      let command = null;
      try { command = JSON.parse(row.command_json); } catch {}
      return json({ command });
    }
    if (commandPath && request.method === 'POST') {
      const raw = await request.text();
      if (raw.length > 6000) return json({ error: 'payload-too-large' }, 413);
      let body;
      try { body = JSON.parse(raw); } catch { return json({ error: 'invalid-json' }, 400); }
      const command = body?.command;
      if (!command || typeof command !== 'object' || !clip(command.type, 40)) return json({ error: 'command-required' }, 400);
      const clean = { ...command, id: clip(command.id, 60) || `cmd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, at: Number(command.at) || Date.now() };
      const result = await env.DB.prepare(
        'UPDATE stream_sessions SET command_json = ?, command_id = ? WHERE room = ?',
      ).bind(JSON.stringify(clean).slice(0, 4000), clean.id, room).run();
      if (!result?.meta?.changes) return json({ error: 'room-not-found' }, 404);
      return json({ ok: true, id: clean.id });
    }
    if (request.method === 'POST' && !commandPath) {
      const raw = await request.text();
      if (raw.length > 140000) return json({ error: 'payload-too-large' }, 413);
      let body;
      try { body = JSON.parse(raw); } catch { return json({ error: 'invalid-json' }, 400); }
      if (!body?.state || typeof body.state !== 'object') return json({ error: 'state-required' }, 400);
      const stateJson = JSON.stringify(body.state).slice(0, 120000);
      const now = Date.now();
      await env.DB.prepare(
        `INSERT INTO stream_sessions (room, state_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(room) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`,
      ).bind(room, stateJson, now).run();
      return json({ ok: true, updatedAt: now });
    }
    if (request.method === 'GET' && !commandPath) {
      const row = await env.DB.prepare(
        'SELECT state_json, updated_at FROM stream_sessions WHERE room = ?',
      ).bind(room).first();
      if (!row?.state_json) return json({ error: 'not-found' }, 404);
      let state = null;
      try { state = JSON.parse(row.state_json); } catch {}
      if (!state) return json({ error: 'invalid-state' }, 500);
      return json({ state, updatedAt: row.updated_at });
    }
    return json({ error: 'method-not-allowed' }, 405);
  } catch (error) {
    console.error('stream-api failed', error);
    return json({ error: 'server-error' }, 500);
  }
}
