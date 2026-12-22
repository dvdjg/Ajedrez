import test from 'node:test';
import assert from 'node:assert/strict';
import { GameAnalysisRunner } from '../../src/core/gameAnalysisRunner.js';
import { Game } from '../../src/core/game.js';

test('GameAnalysisRunner hace pasada rápida completa y después refinado', async () => {
  const calls = [];
  const updates = [];
  const store = [];
  const phases = [];
  const analyst = {
    async analyze(fen, options) {
      calls.push({ fen, depth: options.depth, profile: options.profile });
      return { fen, depth: options.depth, scoreWhiteCp: 0 };
    },
  };
  const runner = new GameAnalysisRunner(async () => analyst);
  await new Promise((resolve) => {
    runner.start({
      positions: ['fen1', 'fen2'],
      quick: { profile: 'gameQuick', depth: 4, movetime: 1, multipv: 1 },
      refine: { profile: 'gameRefine', depth: 8, movetime: 1, multipv: 1 },
      getAnalysis: (index) => store[index] ?? null,
      onUpdate: (index, analysis, phase) => {
        store[index] = analysis;
        updates.push([index, phase, analysis.depth]);
      },
      onPhase: (state) => {
        phases.push(`${state.phase}:${state.done}/${state.total}`);
        if (state.phase === 'done') resolve();
      },
    });
  });
  assert.deepEqual(calls.map((item) => `${item.fen}:${item.depth}`), ['fen1:4', 'fen2:4', 'fen1:8', 'fen2:8']);
  assert.deepEqual(updates, [[0, 'quick', 4], [1, 'quick', 4], [0, 'refine', 8], [1, 'refine', 8]]);
  assert.equal(phases.at(-1), 'done:2/2');
});

test('GameAnalysisRunner.stop descarta el arranque pendiente antes de crear el analista', async () => {
  let resolveAnalyst;
  const pending = new Promise((resolve) => { resolveAnalyst = resolve; });
  const phases = [];
  let analyzed = 0;
  const runner = new GameAnalysisRunner(() => pending);
  runner.start({
    positions: ['fen1'],
    quick: { profile: 'gameQuick', depth: 4, movetime: 1, multipv: 1 },
    refine: { profile: 'gameRefine', depth: 8, movetime: 1, multipv: 1 },
    onPhase: (state) => phases.push(state.phase),
  });
  runner.stop();
  resolveAnalyst({
    async analyze() {
      analyzed += 1;
      return { depth: 8 };
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(analyzed, 0);
  assert.deepEqual(phases, []);
  assert.equal(runner.phase, 'idle');
});

test('la Partida Diamante se recupera al deshacer hasta la posición inicial válida', () => {
  const game = new Game({ playerColor: 'w' });
  game.breakDiamond('hint');
  assert.equal(game.diamond, false);
  assert.equal(game.restoreDiamondAtStart(), true);
  assert.equal(game.diamond, true);
  assert.equal(game.diamondLossReason, '');
  game.move({ from: 'e2', to: 'e4' });
  game.breakDiamond('undo');
  assert.equal(game.restoreDiamondAtStart(), false);
  game.undo();
  assert.equal(game.restoreDiamondAtStart(), true);
  assert.equal(game.diamond, true);
  const custom = new Game({ playerColor: 'w', startFen: '7k/8/8/8/8/8/8/K7 w - - 0 1' });
  assert.equal(custom.diamond, false);
  assert.equal(custom.restoreDiamondAtStart(), false);
  const chess960 = new Game({ playerColor: 'w', chess960: true, startFen: '4k3/8/8/8/8/8/8/1R1K2R1 w KQ - 0 1' });
  chess960.breakDiamond('flip');
  assert.equal(chess960.restoreDiamondAtStart(), true);
  assert.equal(chess960.diamond, true);
});
