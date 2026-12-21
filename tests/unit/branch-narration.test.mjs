import test from 'node:test';
import assert from 'node:assert/strict';
import { LESSONS, START_FEN } from '../../src/core/lessons.js';
import {
  formatBranchNarration,
  relevantBranchNarration,
  selectRelevantBranches,
} from '../../src/core/branchNarration.js';

test('narración de variantes: filtra >15 %, máximo 3 y conserva el orden de la rama', () => {
  const branches = [
    { san: 'a', probability: 25 },
    { san: 'b', probability: 24 },
    { san: 'c', probability: 23 },
    { san: 'd', probability: 20 },
    { san: 'e', probability: 8 },
  ];
  assert.deepEqual(selectRelevantBranches(branches).map((entry) => entry.branch.san), ['a', 'b', 'c']);
  const strict = selectRelevantBranches([{ san: 'main', probability: 85 }, { san: 'edge', probability: 15 }]);
  assert.deepEqual(strict.map((entry) => entry.branch.san), ['main']);
  assert.equal(strict[0].probability, 85);
});

test('narración de variantes: muestra continuación breve y transposición relevante', () => {
  const narration = relevantBranchNarration({
    branches: LESSONS[0].tree,
    currentFen: START_FEN,
    currentSans: [],
  });
  assert.deepEqual(narration.map((entry) => entry.branch.san), ['e4', 'd4', 'Nf3']);
  assert.deepEqual(narration.map((entry) => entry.probability), [40, 30, 20]);
  assert.deepEqual(narration[0].continuation, ['e5', 'Nf3', 'Nc6']);
  assert.equal(narration[1].continuation.length, 3);
  assert.equal(narration[2].continuation.length, 3);
  assert.equal(narration[2].transposition?.name, "Queen's Pawn Game: Symmetrical Variation");
  const spoken = narration.map((entry) => formatBranchNarration(entry)).join(' ');
  assert.ok(spoken.includes('Lo más jugado en esta posición es Peón a e4, que seguiría con Peón a e5, Caballo a f3, Caballo a c6.'));
  assert.ok(spoken.includes('También se suele jugar Peón a d4, que seguiría con Peón a d5, Peón a c4, Peón a e6.'));
  assert.ok(spoken.includes('Otra variante habitual pero menos frecuente es Caballo a f3'));
  assert.ok(spoken.includes("transpone a Queen's Pawn Game: Symmetrical Variation"));
  assert.ok(!spoken.includes('aproximadamente un'));
  assert.ok(!spoken.includes('10 %'));
});
