import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHintWalkthrough, findKeyReplies } from '../../src/core/hintWalkthrough.js';

const POSITION_FEN = '1q2r1k1/5n2/4p3/1r1p1p1N/3PP1pP/2P5/6P1/4QRK1 b - - 0 1';
const POSITION_ANALYSIS = {
  bestMove: { from: 'd5', to: 'e4' },
  bestSan: 'dxe4',
  scoreWhiteCp: -430,
  lines: [
    { multipv: 1, scoreWhiteCp: -430, pvSan: ['dxe4', 'c4', 'Rb3', 'Qd2', 'e3'] },
    { multipv: 2, scoreWhiteCp: -403, pvSan: ['Kh8', 'e5', 'Rb7'] },
    { multipv: 3, scoreWhiteCp: -369, pvSan: ['Kf8', 'e5', 'Qa7'] },
  ],
};
const KEY_REPLY_ANALYSIS = {
  bestSan: 'Kg7',
  lines: [{ scoreWhiteCp: -475, pvSan: ['Kg7', 'Nh5+'] }],
};

test('explicación de pista: detecta el fork Nf6+ y explica que la torre está defendida', () => {
  const replies = findKeyReplies({ analysis: POSITION_ANALYSIS, fen: POSITION_FEN, excludeSan: 'c4' });
  assert.equal(replies.length, 1);
  assert.equal(replies[0].san, 'Nf6+');
  assert.equal(replies[0].check, true);
  assert.match(replies[0].effect, /da jaque/i);
  assert.match(replies[0].effect, /ataca la torre en e8/i);
  assert.match(replies[0].effect, /está defendida por la dama en b8/i);
});

test('explicación de pista: construye línea principal, variante incómoda y alternativas con voz natural', () => {
  const walkthrough = buildHintWalkthrough({
    analysis: POSITION_ANALYSIS,
    fen: POSITION_FEN,
    keyReplyAnalyses: { 'Nf6+': KEY_REPLY_ANALYSIS },
  });
  assert.ok(walkthrough);
  assert.equal(walkthrough.mainSteps.length, 3);
  assert.equal(walkthrough.mainSteps[0].san, 'dxe4');
  assert.equal(walkthrough.mainSteps[0].actor, 'mover');
  assert.match(walkthrough.mainSteps[0].effect, /captura el peón en e4/i);
  assert.match(walkthrough.mainSteps[0].effect, /crea un peón pasado en e4/i);
  assert.match(walkthrough.mainSteps[0].speech, /Prueba Peón captura en e4/i);
  assert.equal(walkthrough.mainSteps[1].san, 'c4');
  assert.equal(walkthrough.mainSteps[1].actor, 'opponent');
  assert.match(walkthrough.mainSteps[1].speech, /Si el rival responde Peón a c4/i);
  assert.match(walkthrough.mainSteps[1].effect, /ataca la torre en b5/i);
  assert.equal(walkthrough.mainSteps[2].san, 'Rb3');
  assert.match(walkthrough.mainSteps[2].effect, /aparta la torre de b5, donde recibía un ataque/i);
  assert.match(walkthrough.mainSteps[2].speech, /Con esta continuación, Stockfish confirma que sales claramente mejor/);
  assert.match(walkthrough.mainSteps[2].speech, /^Después, Torre a b3/);

  assert.ok(walkthrough.keyBranch);
  assert.equal(walkthrough.keyBranch.steps[0].quiet, true);
  assert.equal(walkthrough.keyBranch.steps[1].san, 'Nf6+');
  assert.match(walkthrough.keyBranch.steps[1].speech, /Otra posibilidad es que el rival juegue Caballo a f6/i);
  assert.match(walkthrough.keyBranch.steps[1].speech, /está defendida por la dama en b8/i);
  assert.match(walkthrough.keyBranch.steps[1].speech, /Stockfish la considera algo inferior/i);
  assert.equal(walkthrough.keyBranch.steps[2].san, 'Kg7');
  assert.match(walkthrough.keyBranch.steps[2].speech, /Tú respondes Rey a g7/i);
  assert.match(walkthrough.keyBranch.steps[2].speech, /sigue contando con la defensa de la dama en b8/i);
  assert.equal(walkthrough.keyBranch.steps[3].san, 'Nxe8+');
  assert.match(walkthrough.keyBranch.steps[3].speech, /Si el rival insiste y toma la torre: Caballo captura en e8/i);
  assert.equal(walkthrough.keyBranch.steps[4].san, 'Qxe8');
  assert.match(walkthrough.keyBranch.steps[4].speech, /Tú recapturas: Dama captura en e8/i);
  assert.match(walkthrough.keyBranch.steps[4].speech, /No es que entregar la calidad compense el peón/i);
  assert.match(walkthrough.keyBranch.steps[4].speech, /conservas una ventaja material de 3 puntos/i);
  assert.match(walkthrough.keyBranch.steps[4].speech, /en su línea principal el rival no toma la torre y tú conservas la ventaja/i);
  assert.match(walkthrough.keyBranch.steps[4].speech, /Aunque la dama salga de b8 para recapturar/i);

  assert.equal(walkthrough.alternatives.length, 2);
  assert.equal(walkthrough.alternatives[0].san, 'Kh8');
  assert.match(walkthrough.alternatives[0].speech, /Rey a h8.*casi igual de buena/i);
  assert.equal(walkthrough.alternatives[0].replyStep.san, 'e5');
  assert.equal(walkthrough.alternatives[0].replyStep.actor, 'opponent');
  assert.match(walkthrough.alternatives[0].replyStep.speech, /El rival respondería Peón a e5/i);
  assert.equal(walkthrough.alternatives[1].san, 'Kf8');
  assert.match(walkthrough.alternatives[1].speech, /Rey a f8.*algo peor/i);
  assert.equal(walkthrough.alternatives[1].replyStep.san, 'e5');
  assert.equal(walkthrough.totalSteps, 11);
  assert.match(walkthrough.closingSpeech, /volver a la posición/i);
});

test('explicación de pista: reconoce la pista, la alternativa y la defensa ya comentadas', () => {
  const walkthrough = buildHintWalkthrough({
    analysis: POSITION_ANALYSIS,
    fen: POSITION_FEN,
    repeatIntro: true,
    mentionedAlternatives: new Set(['Kh8']),
    keyReplyAnalyses: { 'Nf6+': KEY_REPLY_ANALYSIS },
  });
  assert.ok(walkthrough);
  assert.match(walkthrough.mainSteps[0].speech, /^Retomamos la pista que te acabo de dar: Peón captura en e4/i);
  assert.match(walkthrough.keyBranch.steps[1].speech, /pero como ya vimos, está defendida por la dama en b8/i);
  assert.match(walkthrough.alternatives[0].speech, /^Volvemos a la alternativa que ya te mencioné: Rey a h8/);
  assert.match(walkthrough.alternatives[1].speech, /^Otra opción que Stockfish considera es Rey a f8/);
  assert.match(walkthrough.alternatives[0].replyStep.speech, /^El rival respondería Peón a e5/);
});

test('explicación de pista: la segunda alternativa repetida usa «la otra» y las no mencionadas no usan «Volvemos»', () => {
  const withoutMentions = buildHintWalkthrough({
    analysis: POSITION_ANALYSIS,
    fen: POSITION_FEN,
    keyReplyAnalyses: { 'Nf6+': KEY_REPLY_ANALYSIS },
  });
  assert.doesNotMatch(withoutMentions.alternatives[0].speech, /^Volvemos/);
  assert.doesNotMatch(withoutMentions.alternatives[1].speech, /^Volvemos/);
  const bothMentioned = buildHintWalkthrough({
    analysis: POSITION_ANALYSIS,
    fen: POSITION_FEN,
    mentionedAlternatives: new Set(['Kh8', 'Kf8']),
    keyReplyAnalyses: { 'Nf6+': KEY_REPLY_ANALYSIS },
  });
  assert.match(bothMentioned.alternatives[0].speech, /^Volvemos a la alternativa que ya te mencioné: Rey a h8/);
  assert.match(bothMentioned.alternatives[1].speech, /^Volvemos a la otra alternativa que ya te mencioné: Rey a f8/);
});

test('explicación de pista: descarta una respuesta incómoda que Stockfish ve como grave para el rival', () => {
  const walkthrough = buildHintWalkthrough({
    analysis: POSITION_ANALYSIS,
    fen: POSITION_FEN,
    keyReplyAnalyses: {
      'Nf6+': {
        bestSan: 'Kg7',
        scoreWhiteCp: -900,
        lines: [{ scoreWhiteCp: -900, pvSan: ['Kg7', 'Nh5+'] }],
      },
    },
  });
  assert.ok(walkthrough);
  assert.equal(walkthrough.keyBranch, null);
  assert.equal(walkthrough.totalSteps, 7);
});

test('explicación de pista: adapta el balance si la línea principal sí toma la torre', () => {
  const walkthrough = buildHintWalkthrough({
    analysis: POSITION_ANALYSIS,
    fen: POSITION_FEN,
    keyReplyAnalyses: {
      'Nf6+': {
        bestSan: 'Kg7',
        scoreWhiteCp: -475,
        lines: [{ scoreWhiteCp: -475, pvSan: ['Kg7', 'Nxe8+'] }],
      },
    },
  });
  assert.ok(walkthrough?.keyBranch);
  const recapture = walkthrough.keyBranch.steps.at(-1);
  assert.match(recapture.speech, /Stockfish prefiere Peón captura en e4 aunque en su línea principal el rival llega a tomar la torre/i);
});

test('explicación de pista: una jugada de mate no inventa variantes ni respuestas', () => {
  const fen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
  const analysis = {
    bestMove: { from: 'd1', to: 'd8' },
    bestSan: 'Rd8#',
    scoreWhiteCp: 100000,
    lines: [{ scoreWhiteCp: 100000, pvSan: ['Rd8#'] }],
  };
  const walkthrough = buildHintWalkthrough({ analysis, fen });
  assert.ok(walkthrough);
  assert.equal(walkthrough.mainSteps.length, 1);
  assert.equal(walkthrough.mainSteps[0].san, 'Rd8#');
  assert.match(walkthrough.mainSteps[0].effect, /jaque mate/i);
  assert.equal(walkthrough.keyBranch, null);
  assert.equal(walkthrough.alternatives.length, 0);
  assert.equal(walkthrough.totalSteps, 1);
});

test('explicación de pista: si tras responder sigue una pieza amenazada, continúa la línea hasta resolverla', () => {
  const analysis = {
    ...POSITION_ANALYSIS,
    lines: [
      { multipv: 1, scoreWhiteCp: -430, pvSan: ['dxe4', 'c4', 'Ng5', 'cxb5', 'Qxb5'] },
      ...POSITION_ANALYSIS.lines.slice(1),
    ],
  };
  const walkthrough = buildHintWalkthrough({ analysis, fen: POSITION_FEN });
  assert.ok(walkthrough);
  assert.deepEqual(walkthrough.mainSteps.map((step) => step.san), ['dxe4', 'c4', 'Ng5', 'cxb5', 'Qxb5']);
  assert.equal(walkthrough.mainSteps.at(-1).actor, 'mover');
  assert.match(walkthrough.mainSteps.at(-1).speech, /Dama captura en b5/);
  assert.match(walkthrough.mainSteps.at(-1).speech, /Aunque la amenaza sobre el caballo en g5 sigue ahí/);
  assert.match(walkthrough.mainSteps.at(-1).speech, /Stockfish confirma que sales claramente mejor/);
});

test('explicación de pista: no termina la línea principal en una amenaza del rival sin respuesta', () => {
  const analysis = {
    ...POSITION_ANALYSIS,
    lines: [
      { multipv: 1, scoreWhiteCp: -430, pvSan: ['dxe4', 'c4', 'Rb3', 'Qd2'] },
      ...POSITION_ANALYSIS.lines.slice(1),
    ],
  };
  const walkthrough = buildHintWalkthrough({ analysis, fen: POSITION_FEN });
  assert.ok(walkthrough);
  assert.deepEqual(walkthrough.mainSteps.map((step) => step.san), ['dxe4', 'c4', 'Rb3']);
  assert.equal(walkthrough.mainSteps.at(-1).actor, 'mover');
  assert.match(walkthrough.mainSteps.at(-1).speech, /Con esta continuación, Stockfish confirma/);
});
