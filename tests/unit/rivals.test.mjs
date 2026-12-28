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

test('los niveles bajos estándar usan perfiles contextuales solo hasta aficionado', async () => {
  const { getStandardLevelProfile } = await import('../../src/core/rivals.js');
  assert.ok(getStandardLevelProfile('aprendiz'));
  assert.ok(getStandardLevelProfile('principiante'));
  assert.ok(getStandardLevelProfile('aficionado'));
  assert.equal(getStandardLevelProfile('intermedio'), null);
  assert.equal(getStandardLevelProfile('maestro'), null);
});

test('el despiste se reduce con una jugada clara y aumenta con muchas opciones sin dama ni rey', async () => {
  const { positionDiscipline } = await import('../../src/core/rivals.js');
  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const clearLines = [
    { pv: ['e2e4'], cp: 200 },
    { pv: ['d2d4'], cp: -100 },
  ];
  const closeLines = [
    { pv: ['e2e4'], cp: 20 },
    { pv: ['d2d4'], cp: 10 },
    { pv: ['g1f3'], cp: 0 },
    { pv: ['c2c4'], cp: -120 },
  ];
  const clear = positionDiscipline({ fen, lines: clearLines });
  const close = positionDiscipline({ fen, lines: closeLines });
  assert.ok(clear.factor < close.factor);
  assert.equal(clear.royal, false);
  const profile = { temperature: 50, maxLossCp: 50, blunderChance: 0.75, blunderMaxLossCp: 500, habits: [] };
  const clearChoice = chooseRivalMove({ lines: clearLines, fen, profile, random: () => 0.5 });
  const closeChoice = chooseRivalMove({ lines: closeLines, fen, profile, random: () => 0.5 });
  assert.equal(clearChoice.blunder, false);
  assert.equal(clearChoice.uci, 'e2e4');
  assert.equal(closeChoice.blunder, true);
  assert.equal(closeChoice.uci, 'c2c4');
});
