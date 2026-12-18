import test from 'node:test';
import assert from 'node:assert/strict';
import { enginePositionIssue, isEngineCompatibleFen } from '../../src/core/positionSupport.js';

test('posiciones estándar y extra de dama con peón ausente son compatibles con Stockfish', () => {
  assert.equal(enginePositionIssue('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), '');
  assert.equal(isEngineCompatibleFen('rnbqkbnr/pppppppp/8/8/4Q3/8/1PPPPPPP/RNBQKBNR w KQkq - 0 1'), true);
  assert.equal(enginePositionIssue('7k/8/8/8/8/8/3Q4/2QQK3 w - - 0 1'), '');
});

test('Stockfish rechaza piezas extra sin peones ausentes y más de 8 peones', () => {
  assert.equal(enginePositionIssue('rnbqkbnr/pppppppp/8/8/4Q3/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1'), 'piece-limit');
  assert.equal(enginePositionIssue('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBQR b KQkq - 0 1'), 'budget');
  assert.equal(enginePositionIssue('4k3/8/8/8/8/P7/PPPPPPPP/4K3 w - - 0 1'), 'pawns');
});

test('Stockfish rechaza reyes adyacentes y el rey del bando que no mueve en jaque', () => {
  assert.equal(enginePositionIssue('8/8/8/8/8/8/4k3/4K3 w - - 0 1'), 'king-capturable');
  assert.equal(enginePositionIssue('4k3/8/8/8/8/8/4r3/4K3 b - - 0 1'), 'king-capturable');
});

test('FEN estructuralmente inválida se detecta antes de enviarla al motor', () => {
  assert.equal(enginePositionIssue('8/8/8/8/8/8/8/8 w - - 0 1'), 'invalid');
  assert.equal(isEngineCompatibleFen('no-es-fen'), false);
});
