/**
 * @file server/streamRelay.js
 * @summary API en memoria del servidor local para sincronizar el Modo emisión y el mando remoto.
 * @requires node:http (request/response) y Map en memoria.
 * @usedBy server.mjs.
 * @see docs/REFERENCIA_CODIGO.md
 */

const ROOM_RE = /^[a-z0-9]{4,24}$/i;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};
const sessions = new Map();

function json(response, value, status = 200) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...CORS,
  });
  response.end(JSON.stringify(value));
}

function clip(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 150000) throw new Error('payload-too-large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function handleLocalStreamRequest(request, response, url) {
  if (request.method === 'OPTIONS') {
    response.writeHead(204, CORS);
    response.end();
    return;
  }
  const match = url.pathname.match(/^\/api\/stream\/([^/]+)(\/command)?\/?$/);
  if (!match) {
    json(response, { error: 'not-found' }, 404);
    return;
  }
  const room = decodeURIComponent(match[1]);
  if (!ROOM_RE.test(room)) {
    json(response, { error: 'invalid-room' }, 400);
    return;
  }
  const commandPath = Boolean(match[2]);
  try {
    if (commandPath && request.method === 'GET') {
      const session = sessions.get(room);
      if (!session?.command) {
        json(response, { command: null });
        return;
      }
      const command = session.command;
      session.command = null;
      json(response, { command });
      return;
    }
    if (commandPath && request.method === 'POST') {
      const length = Number(request.headers['content-length'] ?? 0);
      if (length > 8000) {
        json(response, { error: 'payload-too-large' }, 413);
        return;
      }
      const body = JSON.parse(await readBody(request));
      const command = body?.command;
      if (!command || typeof command !== 'object' || !clip(command.type, 40)) {
        json(response, { error: 'command-required' }, 400);
        return;
      }
      const session = sessions.get(room);
      if (!session) {
        json(response, { error: 'room-not-found' }, 404);
        return;
      }
      const clean = {
        ...command,
        id: clip(command.id, 60) || `cmd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        at: Number(command.at) || Date.now(),
      };
      session.command = clean;
      json(response, { ok: true, id: clean.id });
      return;
    }
    if (!commandPath && request.method === 'POST') {
      const length = Number(request.headers['content-length'] ?? 0);
      if (length > 160000) {
        json(response, { error: 'payload-too-large' }, 413);
        return;
      }
      const body = JSON.parse(await readBody(request));
      if (!body?.state || typeof body.state !== 'object') {
        json(response, { error: 'state-required' }, 400);
        return;
      }
      const stateJson = JSON.stringify(body.state);
      if (stateJson.length > 140000) {
        json(response, { error: 'payload-too-large' }, 413);
        return;
      }
      const previous = sessions.get(room);
      sessions.set(room, {
        stateJson,
        updatedAt: Date.now(),
        command: previous?.command ?? null,
      });
      json(response, { ok: true, updatedAt: sessions.get(room).updatedAt });
      return;
    }
    if (!commandPath && request.method === 'GET') {
      const session = sessions.get(room);
      if (!session?.stateJson) {
        json(response, { error: 'not-found' }, 404);
        return;
      }
      let state = null;
      try { state = JSON.parse(session.stateJson); } catch {}
      if (!state) {
        json(response, { error: 'invalid-state' }, 500);
        return;
      }
      json(response, { state, updatedAt: session.updatedAt });
      return;
    }
    json(response, { error: 'method-not-allowed' }, 405);
  } catch (error) {
    if (String(error?.message) === 'payload-too-large') {
      json(response, { error: 'payload-too-large' }, 413);
      return;
    }
    console.error('stream relay failed', error);
    json(response, { error: 'server-error' }, 500);
  }
}
