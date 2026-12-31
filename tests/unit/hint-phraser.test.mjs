import test from 'node:test';
import assert from 'node:assert/strict';
import { HintPhraser, hintPhraser } from '../../src/core/hintPhraser.js';

const es = () => new HintPhraser('es');

test('constructor de frases: compone efectos con concordancia de género y conectores', () => {
  const phraser = es();
  assert.equal(
    phraser.effect([
      { type: 'capture', piece: 'p', square: 'e4' },
      { type: 'check' },
    ]),
    'captura el peón en e4 y da jaque',
  );
  assert.equal(
    phraser.effect([
      { type: 'check' },
      { type: 'threats', targets: [{ piece: 'r', square: 'e8' }], defender: { type: 'q', square: 'b8' } },
    ]),
    'da jaque y ataca la torre en e8, pero está defendida por la dama en b8',
  );
  assert.equal(
    phraser.effect([
      { type: 'threats', targets: [{ piece: 'n', square: 'f6' }], defender: { type: 'p', square: 'g7' } },
    ]),
    'ataca el caballo en f6, pero está defendido por el peón en g7',
  );
  const seenDefenders = new Set();
  const threatFact = {
    type: 'threats',
    targets: [{ piece: 'r', square: 'e8' }],
    defender: { type: 'q', square: 'b8' },
  };
  assert.equal(
    phraser.effect([threatFact], { seenDefenders }),
    'ataca la torre en e8, pero está defendida por la dama en b8',
  );
  assert.equal(
    phraser.effect([threatFact], { seenDefenders }),
    'ataca la torre en e8, pero como ya vimos, está defendida por la dama en b8',
  );
  assert.equal(
    phraser.repeatHint({ moveName: 'Peón captura en e4', explanation: 'Captura el peón.' }),
    'Retomamos la pista que te acabo de dar: Peón captura en e4. Captura el peón.',
  );
  assert.equal(
    phraser.effect([{ type: 'leavesAttack', piece: 'r', square: 'b5' }]),
    'aparta la torre de b5, donde recibía un ataque',
  );
  assert.equal(
    phraser.effect([{ type: 'pin', piece: 'n', square: 'e5', target: 'k' }]),
    'clava el caballo en e5 contra el rey',
  );
  assert.equal(
    phraser.effect([{ type: 'pin', piece: 'r', square: 'e5', target: 'q' }]),
    'clava la torre en e5 contra la dama',
  );
  assert.equal(
    phraser.effect([{ type: 'passedPawn', square: 'e5' }]),
    'crea un peón pasado en e5',
  );
  assert.equal(phraser.effect([{ type: 'checkmate' }]), 'da jaque mate');
  assert.equal(phraser.effect([{ type: 'positional' }]), 'es una mejora posicional de la línea principal');
  assert.equal(
    phraser.effect([
      { type: 'capture', piece: 'r', square: 'e8' },
      { type: 'promotion', piece: 'q', square: 'e8' },
      { type: 'castle' },
      { type: 'escapeCheck' },
    ]),
    'captura la torre en e8, corona la dama en e8, enroca y resguarda al rey y sale del jaque',
  );
});

test('constructor de frases: monta pasos y variantes con piezas y evaluación', () => {
  const phraser = es();
  assert.equal(
    phraser.stepMove({ actor: 'opponent', moveName: 'Peón a c4', effect: 'ataca la torre en b5' }),
    'Si el rival responde Peón a c4: ataca la torre en b5.',
  );
  assert.equal(
    phraser.stepMove({ actor: 'mover', moveName: 'Torre a b3', effect: 'mejora la posición' }),
    'Después, Torre a b3: mejora la posición.',
  );
  assert.equal(
    phraser.keyReply({ moveName: 'Caballo a f6', effect: 'da jaque' }),
    'Otra posibilidad es que el rival juegue Caballo a f6: da jaque.',
  );
  assert.equal(
    phraser.keyReply({
      moveName: 'Caballo a f6',
      effect: 'da jaque',
      assessment: phraser.keyReplyAssessment(45),
    }),
    'Otra posibilidad es que el rival juegue Caballo a f6: da jaque. Stockfish la considera algo inferior.',
  );
  assert.equal(phraser.keyReplyAssessment(150), 'Stockfish la considera bastante inferior.');
  assert.equal(phraser.keyReplyAssessment(-30), 'Stockfish la valora muy cerca de la principal.');
  assert.equal(
    phraser.keyStillDefended({
      moveName: 'Rey a g7',
      effect: 'sale del jaque',
      square: 'e8',
      defender: 'la dama',
      defSquare: 'b8',
    }),
    'Tú respondes Rey a g7: sale del jaque. La pieza atacada en e8 sigue contando con la defensa de la dama en b8.',
  );
  assert.equal(
    phraser.alternative({ moveName: 'Rey a h8', lossCp: 27 }),
    'Otra opción que Stockfish considera es Rey a h8, aunque es casi igual de buena.',
  );
  assert.equal(
    phraser.alternative({ moveName: 'Rey a h8', lossCp: 27, repeat: true }),
    'Volvemos a la alternativa que ya te mencioné: Rey a h8, aunque es casi igual de buena.',
  );
  assert.equal(
    phraser.alternative({ moveName: 'Rey a f8', lossCp: 27, repeat: true, other: true }),
    'Volvemos a la otra alternativa que ya te mencioné: Rey a f8, aunque es casi igual de buena.',
  );
  assert.equal(
    phraser.alternativeReply({ moveName: 'Peón a e5' }),
    'El rival respondería Peón a e5.',
  );
  assert.equal(
    phraser.alternative({ moveName: 'Rey a h8', lossCp: 260 }),
    'Otra opción que Stockfish considera es Rey a h8, aunque es mucho peor.',
  );
  assert.equal(
    phraser.alternativeReply({ moveName: 'Peón a e5', effect: 'ataca la torre en b5' }),
    'El rival respondería Peón a e5: ataca la torre en b5.',
  );
  assert.equal(
    phraser.threatAnswered({ pieceType: 'r', square: 'b5' }),
    'La amenaza sobre la torre en b5 queda resuelta.',
  );
  assert.match(
    phraser.threatRemains({ pieceType: 'n', square: 'g5' }),
    /^Aunque la amenaza sobre el caballo en g5 sigue ahí/,
  );
  assert.match(phraser.lineOutcome({ moverCp: 180 }), /sales claramente mejor/);
  assert.match(phraser.lineOutcome({ moverCp: 60 }), /sales con ventaja/);
  assert.match(phraser.lineOutcome({ moverCp: 0 }), /mantiene la igualdad/);
  assert.match(phraser.lineOutcome({ moverCp: -80 }), /mejor forma de resistir/);
});

test('constructor de frases: el veredicto del sacrificio se ensambla según la línea y el balance', () => {
  const phraser = es();
  const base = {
    moveName: 'Peón captura en e4',
    pieceType: 'r',
  };
  const noToma = phraser.exchangeVerdict({ ...base, points: 3, pvTakes: 'no', queenFrom: 'b8', compensatesPawn: true });
  assert.match(noToma, /^No es que entregar la calidad compense el peón: tú ya estabas por delante y aun después del cambio, conservas una ventaja material de 3 puntos\./);
  assert.match(noToma, /Por eso Stockfish prefiere Peón captura en e4: en su línea principal el rival no toma la torre y tú conservas la ventaja\./);
  assert.match(noToma, /Aunque la dama salga de b8 para recapturar, el cambio no le da la vuelta a la partida\./);
  assert.doesNotMatch(noToma, /Stockfish prefiere.*aunque en su línea/);

  const toma = phraser.exchangeVerdict({ ...base, points: 2.5, pvTakes: 'yes' });
  assert.match(toma, /conservas una ventaja material de 2,5 puntos/);
  assert.match(toma, /Stockfish prefiere Peón captura en e4 aunque en su línea principal el rival llega a tomar la torre: el cambio no le da la vuelta a la partida\./);
  assert.doesNotMatch(toma, /Aunque la dama salga/);

  const desconocido = phraser.exchangeVerdict({ ...base, points: 1, pvTakes: 'unknown' });
  assert.match(desconocido, /conservas una ventaja material de 1 punto/);
  assert.match(desconocido, /Por eso Stockfish prefiere Peón captura en e4: incluso si el rival toma la torre y tú recapturas, mantienes la ventaja\./);

  const sinPeon = phraser.exchangeVerdict({ ...base, points: 3, pvTakes: 'no' });
  assert.match(sinPeon, /^No es que entregar la calidad sea el objetivo de la jugada:/);
  assert.doesNotMatch(sinPeon, /compense el peón/);
});

test('constructor de frases: variante inglesa sin piezas dependientes del idioma global', () => {
  const phraser = new HintPhraser('en');
  assert.equal(
    phraser.alternative({ moveName: 'Kh8', lossCp: 10 }),
    'Another option Stockfish considers is Kh8, though it is almost as good.',
  );
  const verdict = phraser.exchangeVerdict({
    points: 3,
    moveName: 'dxe4',
    pieceType: 'r',
    pvTakes: 'no',
  });
  assert.match(verdict, /in its main line the opponent does not take/);
  assert.match(verdict, /you keep the advantage/);
  assert.equal(hintPhraser('es').closing(), 'Esa es la idea de la pista. Puedes volver a la posición cuando quieras.');
});
