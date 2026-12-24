import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHintExplanation } from '../../src/core/hintExplanation.js';

function makeAnalysis(fen, { move, san, scoreWhiteCp = 0, mateForWhite = null, lines = null }) {
  const bestMove = {
    from: move.slice(0, 2),
    to: move.slice(2, 4),
    ...(move.length > 4 ? { promotion: move[4] } : {}),
  };
  const lineList = lines ?? [{ scoreWhiteCp, mateForWhite, pvSan: [san] }];
  return {
    fen,
    turn: fen.split(/\s+/)[1],
    bestMove,
    bestSan: san,
    scoreWhiteCp: lineList[0]?.scoreWhiteCp ?? scoreWhiteCp,
    mateForWhite: lineList[0]?.mateForWhite ?? mateForWhite,
    top: lineList[0],
    lines: lineList,
  };
}

test('pista: explica el mate y habla la jugada con su nombre natural', () => {
  const fen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
  const analysis = makeAnalysis(fen, {
    move: 'd1d8',
    san: 'Rd8#',
    scoreWhiteCp: 100000,
    mateForWhite: 1,
    lines: [{ scoreWhiteCp: 100000, mateForWhite: 1, pvSan: ['Rd8#'] }],
  });
  const hint = buildHintExplanation({ analysis, fen });
  assert.equal(hint.san, 'Rd8#');
  assert.match(hint.reason, /Da jaque mate/i);
  assert.match(hint.moveName, /Torre a d8/i);
  assert.match(hint.speech, /^Prueba Torre a d8\. Da jaque mate/i);
});

test('pista: justifica una captura limpia con evaluación y MultiPV', () => {
  const fen = '4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1';
  const analysis = makeAnalysis(fen, {
    move: 'e4d5',
    san: 'exd5',
    lines: [
      { scoreWhiteCp: 900, mateForWhite: null, pvSan: ['exd5'] },
      { scoreWhiteCp: 100, mateForWhite: null, pvSan: ['e5'] },
    ],
  });
  const hint = buildHintExplanation({ analysis, fen });
  assert.match(hint.reason, /Captura la dama en d5 y gana material sin represalia inmediata/i);
  assert.match(hint.support, /claramente mejor para ti/i);
  assert.match(hint.support, /siguiente mejor opción queda claramente por detrás/i);
  assert.match(hint.speech, /^Prueba Peón captura en d5\. Captura la dama en d5/i);
  assert.deepEqual(hint.alternatives, []);
  assert.doesNotMatch(hint.speech, /También es buena alternativa|También son buenas alternativas/);
});

test('pista: detecta una doble amenaza del peón', () => {
  const fen = '4k3/8/2n1b3/8/3P4/8/8/4K3 w - - 0 1';
  const analysis = makeAnalysis(fen, {
    move: 'd4d5',
    san: 'd5',
    lines: [
      { scoreWhiteCp: 30, mateForWhite: null, pvSan: ['d5'] },
      { scoreWhiteCp: 10, mateForWhite: null, pvSan: ['Kd2'] },
    ],
  });
  const hint = buildHintExplanation({ analysis, fen });
  assert.match(hint.reason, /Crea una doble amenaza/i);
  assert.match(hint.reason, /caballo en c6/i);
  assert.match(hint.reason, /alfil en e6/i);
  assert.match(hint.support, /diferencia con la siguiente opción es pequeña/i);
  assert.equal(hint.alternatives.length, 1);
  assert.equal(hint.alternatives[0].san, 'Kd2');
  assert.deepEqual(hint.alternatives[0].move, { from: 'e1', to: 'd2' });
  assert.match(hint.speech, /También es buena alternativa: Rey a d2\./i);
});

test('pista: comenta hasta tres jugadas buenas y descarta las que no están cerca', () => {
  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const analysis = makeAnalysis(fen, {
    move: 'g1f3',
    san: 'Nf3',
    lines: [
      { multipv: 1, scoreWhiteCp: 25, mateForWhite: null, pvSan: ['Nf3'] },
      { multipv: 2, scoreWhiteCp: 20, mateForWhite: null, pvSan: ['d4'] },
      { multipv: 3, scoreWhiteCp: 0, mateForWhite: null, pvSan: ['e4'] },
      { multipv: 4, scoreWhiteCp: -5, mateForWhite: null, pvSan: ['c4'] },
    ],
  });
  const hint = buildHintExplanation({ analysis, fen });
  assert.deepEqual(hint.alternatives.map((item) => item.san), ['d4', 'e4']);
  assert.deepEqual(hint.alternatives.map((item) => item.move), [
    { from: 'd2', to: 'd4' },
    { from: 'e2', to: 'e4' },
  ]);
  assert.deepEqual(hint.alternatives.map((item) => item.lossCp), [5, 25]);
  assert.match(hint.speech, /También son buenas alternativas: Peón a d4, Peón a e4\./i);
  assert.doesNotMatch(hint.speech, /Peón a c4/);
});

test('pista: explica cuando la jugada resuelve una amenaza propia', () => {
  const fen = '4k3/8/4p3/3N4/8/8/8/4K3 w - - 0 1';
  const analysis = makeAnalysis(fen, {
    move: 'd5f4',
    san: 'Nf4',
    lines: [
      { scoreWhiteCp: 20, mateForWhite: null, pvSan: ['Nf4'] },
      { scoreWhiteCp: -10, mateForWhite: null, pvSan: ['Nf6+'] },
    ],
  });
  const hint = buildHintExplanation({ analysis, fen });
  assert.match(hint.reason, /Resuelve la amenaza sobre el caballo en d5/i);
  assert.match(hint.speech, /Resuelve la amenaza/i);
});

test('pista: reconoce el enroque como jugada estratégica', () => {
  const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
  const analysis = makeAnalysis(fen, {
    move: 'e1g1',
    san: 'O-O',
    lines: [
      { scoreWhiteCp: 10, mateForWhite: null, pvSan: ['O-O'] },
      { scoreWhiteCp: 0, mateForWhite: null, pvSan: ['Kd1'] },
    ],
  });
  const hint = buildHintExplanation({ analysis, fen });
  assert.match(hint.reason, /Enroca: pone al rey a salvo y activa la torre/i);
  assert.match(hint.support, /cerca del equilibrio/i);
});
