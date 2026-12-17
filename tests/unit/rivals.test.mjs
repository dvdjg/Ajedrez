import test from 'node:test';
import assert from 'node:assert/strict';
import { RIVALS, chooseRivalMove } from '../../src/core/rivals.js';

test('rivales simulados: perfiles válidos y elección MultiPV legal', () => {
  assert.ok(RIVALS.length >= 6);
  const lines = [
    { pv: ['e2e4', 'e7e5'], cp: 30 },
    { pv: ['d2d4', 'd7d5'], cp: 5 },
    { pv: ['g1f3', 'g8f6'], cp: -30 },
  ];
  const profile = RIVALS.find((item) => item.id === 'club');
  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  for (let i = 0; i < 20; i += 1) {
    const chosen = chooseRivalMove({ lines, fen, profile, random: () => (i % 10) / 10 });
    assert.ok(chosen, 'debe elegir jugada');
    assert.match(chosen.uci, /^[a-h][1-8][a-h][1-8]/);
    assert.ok(chosen.lossCp >= 0);
  }
});
