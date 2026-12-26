import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, buildGameShareText, hasGameShareTag, parseGameShareMeta } from '../../src/core/game.js';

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

test('deshacer y rehacer restauran jugadas, relojes y limpian la pila al mover', () => {
  const game = new Game({ timeControl: { id: 'test', initial: 60, increment: 2 }, playerColor: 'w' });
  game.started = true;
  game.clockRunning = true;
  game.lastTick = 1000;
  game.move({ from: 'e2', to: 'e4' }, { now: 1500 });
  game.move({ from: 'e7', to: 'e5' }, { now: 2000 });
  const clocksAfter = { ...game.clocks };
  const elapsedAfter = { ...game.elapsed };
  const logEntry = game.moveLog[1];

  game.undo();
  assert.equal(game.ply, 1);
  assert.equal(game.redoLog.length, 1);
  assert.equal(game.redo().san, 'e5');
  assert.equal(game.ply, 2);
  assert.deepEqual(game.clocks, clocksAfter);
  assert.deepEqual(game.elapsed, elapsedAfter);
  assert.equal(game.moveLog.length, 2);
  assert.equal(game.moveLog[1], logEntry);
  assert.equal(game.redoLog.length, 0);
  assert.equal(game.redo(), null);

  game.undo();
  game.undo();
  assert.equal(game.ply, 0);
  assert.equal(game.redoLog.length, 2);
  assert.equal(game.redo().san, 'e4');
  assert.equal(game.ply, 1);
  assert.equal(game.redo().san, 'e5');
  assert.equal(game.ply, 2);

  game.undo();
  game.move({ from: 'c7', to: 'c5' });
  assert.equal(game.redoLog.length, 0);
  assert.equal(game.redo(), null);
  assert.equal(game.moveLog.at(-1).san, 'c5');
});

test('rehacer recupera el final de la partida y loadPgn limpia la pila', () => {
  const game = new Game({ playerColor: 'w' });
  game.move({ from: 'f2', to: 'f3' });
  game.move({ from: 'e7', to: 'e5' });
  game.move({ from: 'g2', to: 'g4' });
  game.move({ from: 'd8', to: 'h4' });
  assert.equal(game.isOver, true);
  assert.equal(game.result.reason, 'checkmate');
  game.undo();
  assert.equal(game.isOver, false);
  assert.equal(game.redoLog.length, 1);
  assert.equal(game.redo().san, 'Qh4#');
  assert.equal(game.isOver, true);
  assert.equal(game.result.reason, 'checkmate');

  const restored = Game.fromPgn(game.toPgn(), { playerColor: 'w' });
  assert.equal(restored.redoLog.length, 0);
  assert.equal(restored.ply, 4);
});

test('Partida Brillante: empieza en la posición estándar, se pierde con ayudas y persiste en el registro', () => {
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

test('copiar partida como texto y recuperarla conserva todo salvo la Partida Brillante', () => {
  const game = new Game({
    mode: 'tutorial',
    levelId: 'avanzado',
    playerColor: 'b',
    tutorProfile: 'tactical',
    rivalId: 'garrulo',
    commentaryLevel: 'extended',
    timeControl: { id: '3-2', initial: 180, increment: 2 },
    title: 'Mi partida compartida',
  });
  game.move({ from: 'e2', to: 'e4' }, { now: 1000 });
  game.move({ from: 'e7', to: 'e5' }, { now: 2000 });
  game.clocks = { w: 170500, b: 175250 };
  game.elapsed = { w: 9500, b: 4750 };
  game.coachEntries = [{
    ply: 0,
    san: 'e4',
    color: 'w',
    text: 'Comentario ♙e4',
    quality: { key: 'best', symbol: '!' },
    bestSan: 'e4',
  }];
  const text = game.toShareText();
  const meta = parseGameShareMeta(text);
  assert.equal(hasGameShareTag(text), true);
  assert.equal(meta.diamond, undefined);
  assert.equal(meta.diamondLossReason, undefined);
  assert.equal(meta.commentaryLevel, 'extended');
  assert.equal(game.diamond, true);

  const restored = Game.fromShareText(text);
  assert.ok(restored);
  assert.equal(restored.fen, game.fen);
  assert.equal(restored.ply, 2);
  assert.equal(restored.mode, 'tutorial');
  assert.equal(restored.levelId, 'avanzado');
  assert.equal(restored.playerColor, 'b');
  assert.equal(restored.tutorProfile, 'tactical');
  assert.equal(restored.rivalId, 'garrulo');
  assert.equal(restored.commentaryMax, 'extended');
  assert.equal(restored.title, 'Mi partida compartida');
  assert.equal(restored.createdAt, game.createdAt);
  assert.deepEqual(restored.timeControl, game.timeControl);
  assert.deepEqual(restored.clocks, game.clocks);
  assert.deepEqual(restored.elapsed, game.elapsed);
  assert.deepEqual(restored.coachEntries, game.coachEntries);
  assert.equal(restored.diamond, false);
  assert.equal(restored.diamondLossReason, 'restored');
});

test('el texto compartido recupera una posición inicial personalizada sin jugadas', () => {
  const startFen = '7k/8/8/8/8/8/8/K7 w - - 0 1';
  const game = new Game({
    startFen,
    playerColor: 'b',
    levelId: 'maestro',
    rivalId: 'bruto',
    commentaryLevel: 'threats',
    title: 'Desde una FEN',
  });
  const text = game.toShareText();
  assert.match(text, /\[FEN "7k\/8\/8\/8\/8\/8\/8\/K7 w - - 0 1"\]/);
  const restored = Game.fromShareText(text);
  assert.ok(restored);
  assert.equal(restored.ply, 0);
  assert.equal(restored.fen, startFen);
  assert.equal(restored.startFen, startFen);
  assert.equal(restored.playerColor, 'b');
  assert.equal(restored.levelId, 'maestro');
  assert.equal(restored.rivalId, 'bruto');
  assert.equal(restored.commentaryMax, 'threats');
  assert.equal(restored.diamond, false);
  assert.equal(restored.diamondLossReason, 'restored');
});

test('buildGameShareText comparte registros guardados y rechaza etiquetas corruptas', () => {
  const game = new Game({ playerColor: 'w', title: 'Guardada' });
  const record = { ...game.toRecord(), diamond: true, diamondLossReason: '' };
  const text = buildGameShareText(record);
  assert.equal(parseGameShareMeta(text).title, 'Guardada');
  const restored = Game.fromShareText(text);
  assert.equal(restored.title, 'Guardada');
  assert.equal(restored.diamond, false);
  assert.equal(restored.diamondLossReason, 'restored');

  assert.equal(Game.fromShareText('1. e4 e5 *'), null);
  assert.equal(hasGameShareTag('[AjedrezEstado "no-es-base64"]'), true);
  assert.equal(Game.fromShareText('[Event "x"]\n[AjedrezEstado "%%%"]\n\n*'), null);
});

test('el texto compartido conserva el resultado y el motivo de una partida terminada', () => {
  const game = new Game({ playerColor: 'w', title: 'Rendición' });
  game.move({ from: 'e2', to: 'e4' });
  game.resign('w');
  assert.equal(game.result.pgn, '0-1');
  const restored = Game.fromShareText(game.toShareText());
  assert.ok(restored);
  assert.deepEqual(restored.termination, { winner: 'b', reason: 'resignation', result: 'b' });
  assert.equal(restored.result.pgn, '0-1');
  assert.equal(restored.isOver, true);
  assert.equal(restored.diamond, false);
  assert.equal(restored.diamondLossReason, 'restored');
});
test('capturas por bando y actualización al deshacer jugadas', () => {
  const game = new Game({ playerColor: 'w' });
  const play = (from, to) => {
    const move = game.move({ from, to });
    assert.ok(move, `${from}${to} debe ser legal`);
    return move;
  };
  play('e2', 'e4');
  play('d7', 'd5');
  play('e4', 'd5');
  assert.deepEqual(game.getCaptured(), { w: ['p'], b: [] });
  play('d8', 'd5');
  assert.deepEqual(game.getCaptured(), { w: ['p'], b: ['p'] });
  play('b1', 'c3');
  play('d5', 'd2');
  assert.deepEqual(game.getCaptured(), { w: ['p'], b: ['p', 'p'] });
  game.undo();
  assert.deepEqual(game.getCaptured(), { w: ['p'], b: ['p'] });
  game.undo();
  assert.deepEqual(game.getCaptured(), { w: ['p'], b: ['p'] });
  game.undo();
  assert.deepEqual(game.getCaptured(), { w: ['p'], b: [] });
  game.undo();
  assert.deepEqual(game.getCaptured(), { w: [], b: [] });
});
