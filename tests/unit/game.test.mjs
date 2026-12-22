import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../../src/core/game.js';

test('partida sin tiempo: mover, contar tiempo transcurrido y deshacer', () => {
  const game = new Game({ timeControl: { id: 'none', initial: null, increment: 0 }, playerColor: 'w' });
  game.started = true;
  game.clockRunning = true;
  game.lastTick = 1000;
  const move = game.move({ from: 'e2', to: 'e4' }, { now: 1500 });
  assert.equal(move.san, 'e4');
  assert.equal(game.moveLog.length, 1);
  assert.equal(game.moveLog[0].san, 'e4');
  assert.equal(game.elapsed.w, 500);
  assert.equal(game.clocks.w, null);
  assert.equal(game.clockRunning, true);
  game.undo();
  assert.equal(game.ply, 0);
  assert.equal(game.elapsed.w, 0);
  assert.equal(game.moveLog.length, 0);
});

test('partida con tiempo: descuenta reloj, incremento y bandera', () => {
  const game = new Game({ timeControl: { id: 'test', initial: 60, increment: 2 }, playerColor: 'w' });
  game.started = true;
  game.clockRunning = true;
  game.lastTick = 1000;
  game.move({ from: 'e2', to: 'e4' }, { now: 1500 });
  assert.equal(game.clocks.w, 61500);
  game.move({ from: 'e7', to: 'e5' }, { now: 2000 });
  assert.equal(game.clocks.b, 61500);
  game.clocks.w = 50;
  game.lastTick = 3000;
  assert.equal(game.tick(3100), 'flag');
  assert.equal(game.isOver, true);
  assert.equal(game.result.winner, 'b');
  assert.equal(game.result.reason, 'timeout');
});

test('loadPgn conserva relojes y elapsed; toRecord los serializa', () => {
  const game = new Game({ timeControl: { id: 'none', initial: null, increment: 0 }, playerColor: 'w' });
  game.started = true;
  game.clockRunning = true;
  game.lastTick = 1000;
  game.move({ from: 'e2', to: 'e4' }, { now: 2000 });
  const record = game.toRecord();
  assert.equal(record.elapsed.w, 1000);
  const restored = Game.fromPgn(record.pgn, { timeControl: record.timeControl, elapsed: record.elapsed });
  assert.equal(restored.elapsed.w, 1000);
  assert.equal(restored.moveLog.length, 1);
});


test('toRecord solo guarda el título si el jugador lo escribe', () => {
  const game = new Game({ playerColor: 'w' });
  const unnamed = game.toRecord();
  assert.equal(unnamed.title, '');
  assert.equal(unnamed.customTitle, false);
  game.title = 'Mi partida memorable';
  const named = game.toRecord();
  assert.equal(named.title, 'Mi partida memorable');
  assert.equal(named.customTitle, true);
});

test('hasCustomGameTitle distingue títulos propios de los automáticos antiguos', async () => {
  const { hasCustomGameTitle } = await import('../../src/core/titles.js');
  const createdAt = new Date(2026, 11, 18, 14, 5, 0).getTime();
  const legacy = {
    white: 'Tú',
    black: 'Stockfish · Intermedio',
    createdAt,
    title: 'Tú vs Stockfish · Intermedio · 14:05',
  };
  assert.equal(hasCustomGameTitle(legacy), false);
  assert.equal(hasCustomGameTitle({ ...legacy, title: 'Tú vs Stockfish · Intermedio · 14:05', customTitle: false }), false);
  assert.equal(hasCustomGameTitle({ ...legacy, title: 'Mi apertura', customTitle: true }), true);
  assert.equal(hasCustomGameTitle({ white: 'Tú', black: 'Stockfish', title: 'Título propio', createdAt }), true);
  assert.equal(hasCustomGameTitle({ title: '', white: 'Tú', black: 'Stockfish', createdAt }), false);
});

test('el reloj no corre hasta el primer movimiento y se congela al deshacer hasta el inicio', () => {
  const game = new Game({ timeControl: { id: '3-2', initial: 180, increment: 2 }, playerColor: 'w' });
  assert.equal(game.clockRunning, false);
  assert.equal(game.tick(1000), 'stopped');
  assert.equal(game.clocks.w, 180000);
  assert.equal(game.clocks.b, 180000);
  const move = game.move({ from: 'e2', to: 'e4' }, { now: 5000 });
  assert.equal(move.san, 'e4');
  assert.equal(game.clockRunning, true);
  assert.equal(game.clocks.w, 182000);
  assert.equal(game.tick(6000), 'ok');
  assert.equal(game.clocks.b, 179000);
  game.undo();
  assert.equal(game.ply, 0);
  assert.equal(game.started, false);
  assert.equal(game.clockRunning, false);
  assert.equal(game.clocks.w, 180000);
  assert.equal(game.clocks.b, 180000);
  assert.equal(game.tick(9000), 'stopped');
});

test('Partida Diamante: empieza en la posición estándar, se pierde con ayudas y persiste en el registro', () => {
  const standard = new Game({ playerColor: 'w' });
  assert.equal(standard.diamond, true);
  assert.equal(standard.diamondLossReason, '');
  const cleanRecord = standard.toRecord();
  assert.equal(cleanRecord.diamond, true);
  assert.equal(cleanRecord.diamondLossReason, '');
  assert.equal(standard.breakDiamond('hint'), true);
  assert.equal(standard.diamond, false);
  assert.equal(standard.diamondLossReason, 'hint');
  assert.equal(standard.breakDiamond('undo'), false);
  assert.equal(standard.diamondLossReason, 'hint');
  const lostRecord = standard.toRecord();
  assert.equal(lostRecord.diamond, false);
  assert.equal(lostRecord.diamondLossReason, 'hint');
  const restored = Game.fromPgn(lostRecord.pgn, { ...lostRecord });
  assert.equal(restored.diamond, false);
  assert.equal(restored.diamondLossReason, 'hint');
  const custom = new Game({ startFen: '7k/8/8/8/8/8/8/K7 w - - 0 1', playerColor: 'w' });
  assert.equal(custom.diamond, false);
  assert.equal(custom.diamondLossReason, 'customStart');
});

test('nivel máximo de comentarios: conserva el pico, no baja y persiste en el registro', () => {
  const game = new Game({ playerColor: 'w', commentaryLevel: 'normal' });
  assert.equal(game.commentaryMax, 'normal');
  assert.equal(game.noteCommentaryLevel('off'), false);
  assert.equal(game.commentaryMax, 'normal');
  assert.equal(game.noteCommentaryLevel('extended'), true);
  assert.equal(game.commentaryMax, 'extended');
  assert.equal(game.noteCommentaryLevel('normal'), false);
  assert.equal(game.commentaryMax, 'extended');
  const record = game.toRecord();
  assert.equal(record.commentaryMax, 'extended');
  const resumed = Game.fromPgn(record.pgn, record);
  assert.equal(resumed.commentaryMax, 'extended');
});
