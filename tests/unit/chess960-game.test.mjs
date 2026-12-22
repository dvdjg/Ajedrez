import test from 'node:test';
import assert from 'node:assert/strict';
import { VariantChess } from '../../src/core/variantChess.js';
import { Game, isChess960Pgn } from '../../src/core/game.js';

test('VariantChess permite enrocar con rey y torre en columnas Chess960 y deshacer', () => {
  const chess = new VariantChess('1r4kr/8/8/8/8/8/8/1R4KR w KQkq - 0 1');
  const kingside = chess.moves({ square: 'g1', verbose: true }).find((move) => move.flags.includes('k'));
  assert.ok(kingside);
  assert.equal(kingside.san, 'O-O');
  assert.equal(kingside.to, 'h1');
  const moved = chess.move({ from: 'g1', to: 'h1' });
  assert.equal(moved.san, 'O-O');
  assert.ok(chess.fen().startsWith('1r4kr/8/8/8/8/8/8/1R3RK1 b kq'));
  assert.equal(moved.before.split(' ')[0], '1r4kr/8/8/8/8/8/8/1R4KR');
  assert.equal(moved.after, chess.fen());
  const undone = chess.undo();
  assert.equal(undone.san, 'O-O');
  assert.equal(chess.fen(), '1r4kr/8/8/8/8/8/8/1R4KR w KQkq - 0 1');
});

test('VariantChess enroca desde el rey en d1 a g1/c1 con torres b1/g1', () => {
  const short = new VariantChess('4k3/8/8/8/8/8/8/1R1K2R1 w KQkq - 0 1');
  const castleShort = short.moves({ square: 'd1', verbose: true }).find((move) => move.san === 'O-O');
  assert.ok(castleShort);
  const shortMove = short.move({ from: 'd1', to: castleShort.to });
  assert.equal(shortMove.san, 'O-O');
  assert.ok(short.fen().startsWith('4k3/8/8/8/8/8/8/1R3RK1 b - -'));
  const long = new VariantChess('4k3/8/8/8/8/8/8/1R1K2R1 w KQkq - 0 1');
  const castleLong = long.moves({ square: 'd1', verbose: true }).find((move) => move.san === 'O-O-O');
  assert.ok(castleLong);
  const longMove = long.move({ from: 'd1', to: castleLong.to });
  assert.equal(longMove.san, 'O-O-O');
  assert.ok(long.fen().startsWith('4k3/8/8/8/8/8/8/2KR2R1 b - -'));
});

test('Game Chess960 conserva reglas, PGN, etiquetas y restauración', () => {
  const startFen = '4k3/8/8/8/8/8/8/1R1K2R1 w KQ - 0 1';
  const game = new Game({ chess960: true, startFen, playerColor: 'w' });
  assert.equal(game.diamond, true);
  assert.equal(game.diamondLossReason, '');
  game.applyHeaders();
  const move = game.move({ from: 'd1', to: 'g1' });
  assert.equal(move.san, 'O-O');
  assert.equal(move.flags.includes('k'), true);
  const record = game.toRecord();
  assert.equal(record.chess960, true);
  assert.equal(record.diamond, true);
  assert.equal(record.startFen, startFen);
  assert.equal(isChess960Pgn(record.pgn), true);
  assert.match(record.pgn, /\[Variant "Chess960"\]/);
  assert.match(record.pgn, /\[FEN "4k3\/8\/8\/8\/8\/8\/8\/1R1K2R1 w KQ - 0 1"\]/);
  const restored = Game.fromPgn(record.pgn, record);
  assert.equal(restored.chess960, true);
  assert.equal(restored.diamond, true);
  assert.equal(restored.startFen, startFen);
  assert.equal(restored.fen, game.fen);
  assert.equal(restored.moveLog[0].san, 'O-O');
  restored.undo();
  assert.equal(restored.ply, 0);
  assert.equal(restored.fen, startFen);
});

test('el texto compartido conserva Chess960, el enroque y la posición', () => {
  const startFen = '4k3/8/8/8/8/8/8/1R1K2R1 w KQ - 0 1';
  const game = new Game({ chess960: true, startFen, playerColor: 'w', rivalId: 'club' });
  game.move({ from: 'd1', to: 'g1' });
  const text = game.toShareText();
  const restored = Game.fromShareText(text);
  assert.ok(restored);
  assert.equal(restored.chess960, true);
  assert.equal(restored.startFen, startFen);
  assert.equal(restored.fen, game.fen);
  assert.equal(restored.moveLog[0].san, 'O-O');
  assert.equal(restored.rivalId, 'club');
  assert.equal(restored.diamond, false);
  assert.equal(restored.diamondLossReason, 'restored');
});
