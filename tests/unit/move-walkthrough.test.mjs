import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMoveWalkthrough } from '../../src/core/moveWalkthrough.js';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('explicación de jugada: destaca un error grave, muestra la mejor opción y el castigo', () => {
  const walkthrough = buildMoveWalkthrough({
    fenBefore: START_FEN,
    move: { san: 'g4', color: 'w' },
    beforeAnalysis: {
      bestSan: 'Nf3',
      scoreWhiteCp: 20,
      lines: [
        { scoreWhiteCp: 20, pvSan: ['Nf3', 'd5'] },
        { scoreWhiteCp: 15, pvSan: ['e4', 'e5'] },
        { scoreWhiteCp: 10, pvSan: ['d4', 'd5'] },
      ],
    },
    afterAnalysis: {
      bestSan: 'e5',
      scoreWhiteCp: -350,
      lines: [{ scoreWhiteCp: -350, pvSan: ['e5', 'Nf3'] }],
    },
    quality: { key: 'blunder', cpLoss: 370, isBest: false },
    humanContext: true,
  });
  assert.ok(walkthrough);
  assert.equal(walkthrough.isBest, false);
  assert.equal(walkthrough.isBad, true);
  assert.equal(walkthrough.humanInteresting, false);
  assert.deepEqual(walkthrough.scenes.map((scene) => scene.id), [
    'played', 'best', 'punishment', 'alternative-0', 'alternative-1',
  ]);
  const playedSpeech = walkthrough.scenes[0].steps[0].speech;
  assert.match(playedSpeech, /^Vamos a explicar la jugada Peón a g4\./);
  assert.match(playedSpeech, /error grave/i);
  assert.match(playedSpeech, /Pierde alrededor de 3,7 puntos de evaluación/i);
  assert.equal(walkthrough.scenes[1].steps[0].san, 'Nf3');
  assert.match(walkthrough.scenes[1].steps[0].speech, /^Stockfish prefería Caballo a f3:/);
  assert.equal(walkthrough.scenes[1].steps[1].san, 'd5');
  assert.match(walkthrough.scenes[1].steps[1].speech, /^El rival responde Peón a d5:/);
  assert.equal(walkthrough.scenes[2].resetFen, walkthrough.playedFen);
  assert.equal(walkthrough.scenes[2].steps[0].san, 'e5');
  assert.match(walkthrough.scenes[2].steps[0].speech, /^Ahí está el problema: el rival responde Peón a e5:/);
  assert.match(walkthrough.scenes[3].steps[0].speech, /^Otra opción que Stockfish considera es Peón a e4/);
  assert.equal(walkthrough.totalSteps, 6);
  assert.match(walkthrough.closingSpeech, /Puedes volver a la posición/);
});

test('explicación de jugada: una alternativa humana no óptima se presenta como interesante sin castigo', () => {
  const walkthrough = buildMoveWalkthrough({
    fenBefore: START_FEN,
    move: { san: 'h3', color: 'w' },
    beforeAnalysis: {
      bestSan: 'e4',
      scoreWhiteCp: 20,
      lines: [
        { scoreWhiteCp: 20, pvSan: ['e4', 'e5'] },
        { scoreWhiteCp: 12, pvSan: ['d4', 'd5'] },
      ],
    },
    afterAnalysis: {
      bestSan: 'e5',
      scoreWhiteCp: 15,
      lines: [{ scoreWhiteCp: 15, pvSan: ['e5', 'd4'] }],
    },
    quality: { key: 'good', cpLoss: 5, isBest: false },
    ideaText: 'El peón de h3 prepara g4 y da aire al rey.',
    humanContext: true,
  });
  assert.ok(walkthrough);
  assert.equal(walkthrough.humanInteresting, true);
  assert.equal(walkthrough.isBad, false);
  const speech = walkthrough.scenes[0].steps[0].speech;
  assert.match(speech, /buena jugada/i);
  assert.match(speech, /No es la primera opción de Stockfish, pero es una jugada interesante para humanos/i);
  assert.match(speech, /El peón de h3 prepara g4 y da aire al rey/i);
  assert.equal(walkthrough.scenes.some((scene) => scene.id === 'punishment'), false);
  assert.equal(walkthrough.scenes[1].steps[0].san, 'e4');
});

test('explicación de jugada: si es la mejor muestra solo la jugada principal y alternativas', () => {
  const walkthrough = buildMoveWalkthrough({
    fenBefore: START_FEN,
    move: { san: 'e4', color: 'w' },
    beforeAnalysis: {
      bestSan: 'e4',
      scoreWhiteCp: 20,
      lines: [
        { scoreWhiteCp: 20, pvSan: ['e4', 'e5'] },
        { scoreWhiteCp: 10, pvSan: ['d4'] },
        { scoreWhiteCp: 5, pvSan: ['Nf3'] },
      ],
    },
    afterAnalysis: { bestSan: 'e5', scoreWhiteCp: 20, lines: [] },
    quality: { key: 'best', cpLoss: 0, isBest: true },
  });
  assert.ok(walkthrough);
  assert.equal(walkthrough.isBest, true);
  assert.equal(walkthrough.scenes[0].steps[0].speech.includes('la mejor jugada'), true);
  assert.equal(walkthrough.scenes.some((scene) => scene.id === 'best'), false);
  assert.equal(walkthrough.scenes.filter((scene) => scene.id.startsWith('alternative-')).length, 2);
  assert.equal(walkthrough.totalSteps, 3);
});

test('explicación de jugada: sin FEN o sin jugada legal no construye nada', () => {
  assert.equal(buildMoveWalkthrough({ fenBefore: START_FEN, move: { san: 'e5' } }), null);
  assert.equal(buildMoveWalkthrough({ fenBefore: 'invalid', move: { san: 'e4' } }), null);
});

test('explicación de jugada: adapta la introducción al contexto y no atribuye valoración sin análisis', () => {
  const contexts = [
    ['lesson', 'de esta lección'],
    ['catalog', 'de este ejemplo'],
    ['game', 'de la partida'],
  ];
  for (const [context, phrase] of contexts) {
    const walkthrough = buildMoveWalkthrough({
      fenBefore: START_FEN,
      move: { san: 'e4', color: 'w' },
      ideaText: 'Ocupa el centro y abre paso a las piezas.',
      context,
    });
    assert.ok(walkthrough);
    assert.equal(walkthrough.context, context);
    assert.equal(walkthrough.qualityKey, null);
    assert.equal(walkthrough.scenes.length, 1);
    assert.match(walkthrough.scenes[0].steps[0].speech, /^Vamos a explicar la jugada Peón a e4 /);
    assert.ok(walkthrough.scenes[0].steps[0].speech.includes(phrase));
    assert.ok(walkthrough.scenes[0].steps[0].speech.includes('Ocupa el centro y abre paso a las piezas.'));
    assert.doesNotMatch(walkthrough.scenes[0].steps[0].speech, /Stockfish/);
  }
});
