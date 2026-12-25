import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HUMAN_RIVAL_ID,
  buildOfflineHumanBook,
  chooseHumanMemoryMove,
  chooseLichessOpeningMove,
  getHumanLevelProfile,
  humanProfileForGame,
  humanRatingBand,
  humanRatingLabel,
  pickBookMoveFromBook,
  pickLichessMoveFromData,
  resetHumanRivalCachesForTests,
} from '../../src/core/humanRival.js';
import { RIVALS, chooseRivalMove, getRival } from '../../src/core/rivals.js';
import { fetchLichessExplorer } from '../../src/core/lichess.js';

test('nuevo rival Humano Lichess con ocho niveles y perfiles recalibrados', () => {
  const human = getRival(HUMAN_RIVAL_ID);
  assert.equal(human.id, 'humano');
  assert.equal(human.avatar, 'humano');
  assert.ok(RIVALS.some((rival) => rival.id === 'garrulo'));
  const levels = ['aprendiz', 'principiante', 'aficionado', 'intermedio', 'avanzado', 'experto', 'maestro', 'gran-maestro'];
  const bands = levels.map((level) => humanRatingBand(level));
  assert.deepEqual(bands, [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200]);
  assert.deepEqual(levels.map(humanRatingLabel), ['<1000', '1000–1199', '1200–1399', '1400–1599', '1600–1799', '1800–1999', '2000–2199', '2200+']);
  const low = humanProfileForGame(human, 'aprendiz');
  const high = humanProfileForGame(human, 'gran-maestro');
  assert.equal(low.rating, 0);
  assert.equal(high.rating, 2200);
  assert.ok(high.depth > low.depth);
  assert.ok(high.memoryPlies > low.memoryPlies);
  assert.ok(high.blunderChance < low.blunderChance);
  assert.equal(humanProfileForGame(getRival('club'), 'aprendiz').id, 'club');
  assert.equal(getHumanLevelProfile('intermedio').memoryChance, 0.85);
});

test('libro local de memoria: responde a la apertura de alfil según la posición y pondera patrones', () => {
  const entries = [
    { moves: 'e4 e5 Bc4 Nf6' },
    { moves: 'e4 e5 Bc4 Nf6' },
    { moves: 'e4 e5 Bc4 Bc5' },
    { moves: 'e4 e5 Bc4 d6' },
    { moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6' },
  ];
  const book = buildOfflineHumanBook(entries);
  const afterBc4 = 'rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq - 1 2';
  const first = pickBookMoveFromBook(book, afterBc4, () => 0.05);
  assert.equal(first.san, 'Nf6');
  const later = pickBookMoveFromBook(book, afterBc4.replace(' - 1 2', ' - 7 9'), () => 0.9);
  assert.equal(later.san, 'd6');
  assert.ok(book.get('rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq -').total >= 3);
  assert.equal(pickBookMoveFromBook(book, '8/8/8/8/8/8/8/K6k w - - 0 1', () => 0), null);
});

test('memoria offline usa el libro y permite mezclar con el modelo del nivel', async () => {
  const entries = [{ moves: 'e4 e5 Bc4 Nf6' }, { moves: 'e4 e5 Bc4 Bc5' }];
  const book = buildOfflineHumanBook(entries);
  const profile = { ...getHumanLevelProfile('intermedio'), memoryChance: 1, memoryPlies: 12 };
  const afterBc4 = 'rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq - 1 2';
  const move = await chooseHumanMemoryMove({
    fen: afterBc4,
    profile,
    ply: 3,
    allowOnline: false,
    book,
    random: () => 0.1,
  });
  assert.equal(move.san, 'Nf6');
  assert.equal(move.source, 'offline');
  assert.equal(await chooseHumanMemoryMove({ fen: afterBc4, profile, ply: 14, allowOnline: false, book }), null);
});

test('Lichess exige token solo para /lichess y envía franja y ritmo sin poner el token en la URL', async () => {
  await assert.rejects(() => fetchLichessExplorer('8/8/8/8/8/8/8/K6k w - - 0 1'), (error) => error.code === 'no-token');
  let captured = null;
  const fetchImpl = async (url, init) => {
    captured = { url, init };
    return { ok: true, json: async () => ({ moves: [{ uci: 'e2e4', white: 10, draws: 2, black: 8 }] }) };
  };
  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const data = await fetchLichessExplorer(fen, {
    token: 'secreto-local',
    ratings: [1400],
    speeds: ['rapid'],
    fetchImpl,
  });
  assert.equal(data.moves[0].uci, 'e2e4');
  assert.match(captured.url, /^https:\/\/explorer\.lichess\.ovh\/lichess\?/);
  assert.match(captured.url, /ratings%5B%5D=1400/);
  assert.match(captured.url, /speeds%5B%5D=rapid/);
  assert.equal(captured.url.includes('secreto-local'), false);
  assert.equal(captured.init.headers.Authorization, 'Bearer secreto-local');
  const denied = await fetchLichessExplorer(fen, {
    token: 'bad',
    fetchImpl: async () => ({ ok: false, status: 401 }),
  }).catch((error) => error);
  assert.equal(denied.code, 'unauthorized');
});

test('elección desde datos Lichess: pondera frecuencias reales, valida legalidad y usa caché', async () => {
  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const data = {
    moves: [
      { uci: 'e2e4', white: 60, draws: 20, black: 20 },
      { uci: 'd2d4', white: 15, draws: 5, black: 5 },
      { uci: 'e2e5', white: 999, draws: 0, black: 0 },
    ],
  };
  assert.equal(pickLichessMoveFromData(data, fen, () => 0.01, 8).san, 'e4');
  assert.equal(pickLichessMoveFromData(data, fen, () => 0.85, 8).san, 'd4');
  assert.equal(pickLichessMoveFromData(data, fen, () => 0.99, 8).san, 'd4');
  assert.equal(pickLichessMoveFromData(data, fen, () => 0, 200), null);

  resetHumanRivalCachesForTests();
  const profile = getHumanLevelProfile('intermedio');
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return { ok: true, json: async () => data };
  };
  const now = 100000;
  const first = await chooseLichessOpeningMove({
    fen, profile, timeControlId: '10-0', token: 'token', fetchImpl, now, random: () => 0.01,
  });
  assert.equal(first.san, 'e4');
  assert.equal(calls, 1);
  const cached = await chooseLichessOpeningMove({
    fen, profile, timeControlId: '10-0', token: 'token', fetchImpl, now: now + 5000, random: () => 0.85,
  });
  assert.equal(cached.san, 'd4');
  assert.equal(calls, 1);
  const throttled = await chooseLichessOpeningMove({
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1 w Qkq - 0 1',
    profile,
    timeControlId: '10-0',
    token: 'token',
    fetchImpl,
    now: now + 1000,
  });
  assert.equal(throttled, null);
  assert.equal(calls, 1);
  resetHumanRivalCachesForTests();
});

test('la presión de reloj aumenta la probabilidad de error humana', () => {
  const lines = [
    { pv: ['e2e4'], cp: 20 },
    { pv: ['d2d4'], cp: -280 },
  ];
  const profile = { temperature: 60, maxLossCp: 100, blunderChance: 0.3, blunderMaxLossCp: 500, habits: [] };
  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const calm = chooseRivalMove({ lines, fen, profile, random: () => 0.35, timePressure: 0 });
  const hurried = chooseRivalMove({ lines, fen, profile, random: () => 0.35, timePressure: 1 });
  assert.equal(calm.uci, 'e2e4');
  assert.equal(hurried.uci, 'd2d4');
  assert.equal(hurried.blunder, true);
});
