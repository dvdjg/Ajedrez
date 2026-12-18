import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANALYSIS_SNAPSHOT_VERSION,
  buildAnalysisSnapshot,
  restoreAnalysisSnapshot,
} from '../../src/core/analysisSnapshot.js';

test('el análisis completo se serializa y se restaura con jugadas y evaluaciones', () => {
  const analyses = [
    {
      fen: 'fen0', turn: 'w', depth: 18, scoreWhiteCp: 25, mateForWhite: null,
      bestSan: 'e4', bestMove: { from: 'e2', to: 'e4' }, bestUci: 'e2e4',
      profile: { depth: 18, multipv: 3, movetime: 2000 },
      lines: [{ multipv: 1, depth: 18, pv: ['e2e4'], pvSan: ['e4'], scoreWhiteCp: 25, mateForWhite: null, extra: 'drop' }],
      onUpdate: () => {},
    },
    {
      fen: 'fen1', turn: 'b', depth: 18, scoreWhiteCp: 15, mateForWhite: null,
      bestSan: 'e5', bestMove: { from: 'e7', to: 'e5' }, bestUci: 'e7e5',
      profile: { depth: 18, multipv: 3, movetime: 2000 },
      lines: [],
    },
  ];
  const qualities = [{ key: 'best', symbol: '★', cpLoss: 5, bestSan: 'e4' }, null];
  const snapshot = buildAnalysisSnapshot(analyses, qualities, 'balanced');
  const json = JSON.parse(JSON.stringify(snapshot));
  assert.equal(json.version, ANALYSIS_SNAPSHOT_VERSION);
  assert.equal(JSON.stringify(json).includes('drop'), false);
  const restored = restoreAnalysisSnapshot(json, 2, 2);
  assert.equal(restored.depthKey, 'balanced');
  assert.equal(restored.analyses.length, 2);
  assert.equal(restored.analyses[0].top.pvSan[0], 'e4');
  assert.equal(restored.analyses[0].bestMove.to, 'e4');
  assert.equal(restored.analyses[1].scoreWhiteCp, 15);
  assert.equal(restored.qualities.length, 1);
  assert.equal(restored.qualities[0].key, 'best');
  assert.equal(restored.qualities[1], null);
});

test('un análisis guardado incompatible no se aplica a otra partida', () => {
  const snapshot = buildAnalysisSnapshot([], [], 'deep');
  assert.equal(restoreAnalysisSnapshot(snapshot, 3, 2), null);
  assert.equal(restoreAnalysisSnapshot({ version: 99 }, 3, 2), null);
});
