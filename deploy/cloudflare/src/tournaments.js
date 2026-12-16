/**
 * @file deploy/cloudflare/src/tournaments.js
 * @summary API de torneos MVP (liga round-robin) con D1: crear, listar, unirse, iniciar y reportar resultados.
 * @requires env.DB (D1) y profiles con token_hash.
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS_HEADERS },
  });
}

async function hashToken(token) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(token)));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function authProfile(request, env) {
  const header = request.headers.get('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return null;
  return env.DB.prepare('SELECT * FROM profiles WHERE token_hash = ?').bind(await hashToken(token)).first();
}

function cleanName(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
}

function roundRobinRounds(ids) {
  const list = ids.slice();
  if (list.length % 2) list.push(null);
  const rounds = [];
  const n = list.length;
  for (let round = 0; round < n - 1; round += 1) {
    const pairs = [];
    for (let i = 0; i < n / 2; i += 1) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (a && b) pairs.push(round % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop());
  }
  return rounds;
}

async function tournamentDetails(env, id) {
  const tournament = await env.DB.prepare('SELECT * FROM tournaments WHERE id = ?').bind(id).first();
  if (!tournament) return null;
  const players = await env.DB.prepare(
    `SELECT tp.profile_id, tp.role, tp.status, p.username, p.display_name, p.avatar_json
     FROM tournament_players tp JOIN profiles p ON p.id = tp.profile_id
     WHERE tp.tournament_id = ? ORDER BY tp.joined_at`,
  ).bind(id).all();
  const matches = await env.DB.prepare(
    `SELECT m.*, w.username AS white_username, b.username AS black_username
     FROM tournament_matches m
     LEFT JOIN profiles w ON w.id = m.white_id
     LEFT JOIN profiles b ON b.id = m.black_id
     WHERE m.tournament_id = ? ORDER BY m.round, m.created_at`,
  ).bind(id).all();
  let config = {};
  try { config = JSON.parse(tournament.config_json || '{}'); } catch {}
  return { ...tournament, config, players: players.results ?? [], matches: matches.results ?? [] };
}

export async function tournamentsApi(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (!env.DB) return json({ error: 'db-unavailable' }, 503);
  try {
    const parts = url.pathname.split('/').filter(Boolean);
    const id = parts[2] ?? null;
    const action = parts[3] ?? null;
    const me = await authProfile(request, env);
    if (request.method === 'GET' && !id) {
      const rows = await env.DB.prepare(
        `SELECT t.*, (SELECT COUNT(*) FROM tournament_players tp WHERE tp.tournament_id = t.id) AS player_count
         FROM tournaments t WHERE t.visibility = 'public' OR t.organizer_id = ? ORDER BY t.created_at DESC LIMIT 50`,
      ).bind(me?.id ?? '').all();
      const tournaments = (rows.results ?? []).map((row) => {
        let config = {};
        try { config = JSON.parse(row.config_json || '{}'); } catch {}
        return { ...row, config };
      });
      return json({ tournaments });
    }
    if (request.method === 'POST' && !id) {
      if (!me) return json({ error: 'unauthorized' }, 401);
      const body = await request.json().catch(() => null);
      const name = cleanName(body?.name);
      if (name.length < 3) return json({ error: 'invalid-name' }, 400);
      const description = String(body?.description ?? '').trim().slice(0, 300);
      const visibility = body?.visibility === 'private' ? 'private' : 'public';
      const now = Date.now();
      const tid = crypto.randomUUID();
      await env.DB.batch([
        env.DB.prepare("INSERT INTO tournaments (id, organizer_id, name, description, format, visibility, status, config_json, created_at, updated_at) VALUES (?, ?, ?, ?, 'round-robin', ?, 'registration', ?, ?, ?)").bind(tid, me.id, name, description, visibility, JSON.stringify({ timeControl: String(body?.timeControl ?? '10-0') }), now, now),
        env.DB.prepare("INSERT INTO tournament_players (tournament_id, profile_id, role, status, joined_at) VALUES (?, ?, 'admin', 'registered', ?)").bind(tid, me.id, now),
      ]);
      return json({ tournament: await tournamentDetails(env, tid) });
    }
    if (request.method === 'GET' && id && !action) {
      const details = await tournamentDetails(env, id);
      if (!details) return json({ error: 'not-found' }, 404);
      return json({ tournament: details });
    }
    if (request.method === 'POST' && id && action === 'join') {
      if (!me) return json({ error: 'unauthorized' }, 401);
      const tournament = await env.DB.prepare('SELECT * FROM tournaments WHERE id = ?').bind(id).first();
      if (!tournament) return json({ error: 'not-found' }, 404);
      if (tournament.status !== 'registration') return json({ error: 'closed' }, 409);
      await env.DB.prepare("INSERT OR IGNORE INTO tournament_players (tournament_id, profile_id, role, status, joined_at) VALUES (?, ?, 'player', 'registered', ?)").bind(id, me.id, Date.now()).run();
      return json({ tournament: await tournamentDetails(env, id) });
    }
    if (request.method === 'POST' && id && action === 'start') {
      if (!me) return json({ error: 'unauthorized' }, 401);
      const tournament = await env.DB.prepare('SELECT * FROM tournaments WHERE id = ?').bind(id).first();
      if (!tournament) return json({ error: 'not-found' }, 404);
      if (tournament.organizer_id !== me.id) return json({ error: 'not-admin' }, 403);
      if (tournament.status !== 'registration') return json({ error: 'already-started' }, 409);
      const players = await env.DB.prepare('SELECT profile_id FROM tournament_players WHERE tournament_id = ? ORDER BY joined_at').bind(id).all();
      const ids = (players.results ?? []).map((row) => row.profile_id);
      if (ids.length < 2) return json({ error: 'need-players' }, 400);
      const rounds = roundRobinRounds(ids);
      const now = Date.now();
      const statements = [];
      rounds.forEach((pairs, roundIndex) => {
        for (const [white, black] of pairs) {
          statements.push(env.DB.prepare("INSERT INTO tournament_matches (id, tournament_id, round, white_id, black_id, status, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?)").bind(crypto.randomUUID(), id, roundIndex + 1, white, black, now));
        }
      });
      statements.push(env.DB.prepare("UPDATE tournaments SET status = 'active', updated_at = ? WHERE id = ?").bind(now, id));
      await env.DB.batch(statements);
      return json({ tournament: await tournamentDetails(env, id) });
    }
    if (request.method === 'POST' && id && action === 'match') {
      if (!me) return json({ error: 'unauthorized' }, 401);
      const tournament = await env.DB.prepare('SELECT * FROM tournaments WHERE id = ?').bind(id).first();
      if (!tournament) return json({ error: 'not-found' }, 404);
      if (tournament.organizer_id !== me.id) return json({ error: 'not-admin' }, 403);
      const body = await request.json().catch(() => null);
      const result = ['white', 'black', 'draw'].includes(body?.result) ? body.result : null;
      if (!result) return json({ error: 'invalid-result' }, 400);
      const match = await env.DB.prepare('SELECT * FROM tournament_matches WHERE id = ? AND tournament_id = ?').bind(String(body?.matchId ?? ''), id).first();
      if (!match) return json({ error: 'not-found' }, 404);
      await env.DB.prepare("UPDATE tournament_matches SET result = ?, status = 'finished' WHERE id = ?").bind(result, match.id).run();
      const pending = await env.DB.prepare("SELECT COUNT(*) AS count FROM tournament_matches WHERE tournament_id = ? AND status != 'finished'").bind(id).first();
      if ((pending?.count ?? 0) === 0) {
        await env.DB.prepare("UPDATE tournaments SET status = 'finished', updated_at = ? WHERE id = ?").bind(Date.now(), id).run();
      }
      return json({ tournament: await tournamentDetails(env, id) });
    }
    return json({ error: 'not-found' }, 404);
  } catch (error) {
    console.error(error);
    return json({ error: 'server-error', detail: String(error?.message ?? error) }, 500);
  }
}
