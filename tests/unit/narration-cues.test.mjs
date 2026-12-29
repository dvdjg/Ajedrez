import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../vendor/chessjs/chess.js';
import { describeMove } from '../../src/core/coach.js';
import { buildAnalysisNarration, normalizeAnalysisNarrationMode, shouldNarrateAnalysisMove } from '../../src/core/analysisNarration.js';
import { detectOpening } from '../../src/core/openings.js';
import {
  detectMajorSacrifice,
  legalAttackers,
  moveThreatAnalysis,
  narrationCuesForMove,
  pinAnalysis,
  threatSquaresFromText,
} from '../../src/core/narrationCues.js';

test('cues de narración: extrae casillas amenazadas de frases de amenaza o debilidad', () => {
  const text = 'Peón a h6. Esta jugada amenaza el alfil de g5. Crea una doble amenaza sobre Caballo en c6, Alfil en f8. Debilidad: Caballo en f3 queda sin defensa suficiente.';
  assert.deepEqual(threatSquaresFromText(text), ['g5', 'c6', 'f8', 'f3']);
  assert.deepEqual(threatSquaresFromText('Peón a e4. Desarrolla el caballo a f3.'), []);
  assert.deepEqual(threatSquaresFromText('It threatens the knight on f6.'), ['f6']);
});

test('cues de narración: detecta sacrificio de dama o torre sin compensación inmediata', () => {
  const queenGame = new Chess();
  for (const san of ['e4', 'e5', 'Qh5', 'Nc6', 'Qxf7+']) queenGame.move(san);
  const queenMove = queenGame.history({ verbose: true }).at(-1);
  assert.deepEqual(detectMajorSacrifice(queenMove, queenMove.after), { square: 'f7', piece: 'q', loss: 8 });

  const rookGame = new Chess('4k3/5p2/8/8/8/8/8/5RK1 w - - 0 1');
  const rookMove = rookGame.move('Rxf7');
  assert.deepEqual(detectMajorSacrifice(rookMove, rookMove.after), { square: 'f7', piece: 'r', loss: 4 });

  const tradeGame = new Chess('3qk3/8/8/8/8/8/8/3QK3 w - - 0 1');
  const tradeMove = tradeGame.move('Qxd8+');
  assert.equal(detectMajorSacrifice(tradeMove, tradeMove.after), null);

  const minorGame = new Chess();
  for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Nxd5', 'Nxf7']) minorGame.move(san);
  const minorMove = minorGame.history({ verbose: true }).at(-1);
  assert.equal(detectMajorSacrifice(minorMove, minorMove.after), null);
});

test('cues de narración: combina amenazas y bombazo en el mismo paso', () => {
  const cues = narrationCuesForMove({
    move: null,
    fenAfter: null,
    text: 'Amenaza la dama en d8.',
  });
  assert.deepEqual(cues.threatSquares, ['d8']);
  assert.equal(cues.majorSacrifice, null);
});

test('coach: una apertura normal como Bb5 no se anuncia como transposición', () => {
  const chess = new Chess();
  let move = null;
  for (const san of ['e4', 'e5', 'Nf3', 'Nc6']) move = chess.move(san);
  const previousOpening = detectOpening(chess.history());
  const fenBefore = chess.fen();
  move = chess.move('Bb5');
  const opening = detectOpening(chess.history());
  const text = describeMove({
    move,
    fenBefore,
    fenAfter: move.after,
    ply: 4,
    quality: null,
    beforeAnalysis: null,
    opening,
    previousOpening,
    playerColor: null,
    commentaryLevel: 'extended',
  });
  assert.ok(text.includes('Apertura Española'));
  assert.ok(!text.includes('transpone'));
  const withTransposition = describeMove({
    move,
    fenBefore,
    fenAfter: move.after,
    ply: 4,
    quality: null,
    beforeAnalysis: null,
    opening,
    previousOpening,
    transposition: { name: 'Apertura Italiana' },
    playerColor: null,
    commentaryLevel: 'extended',
  });
  assert.ok(withTransposition.includes('transpone a otra variante: Apertura Italiana'));
});

test('amenazas: solo se comentan en nivel Amenazas; detecta descubiertos y no repite las mantenidas', () => {
  const chess = new Chess('4k3/8/8/4p3/8/8/6P1/4K1N1 w - - 0 1');
  const fenBefore = chess.fen();
  const move = chess.move('Nf3');
  const common = {
    move, fenBefore, fenAfter: move.after, ply: 2, quality: null, beforeAnalysis: null,
    opening: null, previousOpening: null, playerColor: null, tutorId: 'balanced',
  };
  const normal = describeMove({ ...common, commentaryLevel: 'normal' });
  const extended = describeMove({ ...common, commentaryLevel: 'extended' });
  const threats = describeMove({ ...common, commentaryLevel: 'threats' });
  assert.doesNotMatch(normal, /amenaza/i);
  assert.doesNotMatch(extended, /amenaza/i);
  assert.match(threats, /amenaza/i);
  assert.match(threats, /e5/);

  // Descubierto: el caballo deja paso a la torre sobre la dama negra.
  const discovered = new Chess('4k3/4q3/8/8/8/8/4N3/K3R3 w - - 0 1');
  const discoveredBefore = discovered.fen();
  const discoveredMove = discovered.move('Nd4');
  const discoveredAnalysis = moveThreatAnalysis({
    move: discoveredMove,
    fenBefore: discoveredBefore,
    fenAfter: discoveredMove.after,
  });
  assert.ok(discoveredAnalysis.created.some((item) => item.square === 'e7'));
  assert.ok(!discoveredAnalysis.maintained.some((item) => item.square === 'e7'));
  const discoveredText = describeMove({
    move: discoveredMove,
    fenBefore: discoveredBefore,
    fenAfter: discoveredMove.after,
    ply: 0,
    quality: null,
    beforeAnalysis: null,
    opening: null,
    previousOpening: null,
    playerColor: null,
    commentaryLevel: 'threats',
  });
  assert.match(discoveredText, /amenaza/i);
  assert.match(discoveredText, /dama en e7/i);

  // Mantenida: el caballo en f3 ya amenazaba e5 antes de mover el peón a3.
  const maintained = new Chess('4k3/8/8/4p3/8/5N2/P7/4K3 w - - 0 1');
  const maintainedBefore = maintained.fen();
  const maintainedMove = maintained.move('a3');
  const maintainedAnalysis = moveThreatAnalysis({
    move: maintainedMove,
    fenBefore: maintainedBefore,
    fenAfter: maintainedMove.after,
  });
  assert.ok(maintainedAnalysis.all.some((item) => item.square === 'e5'));
  assert.ok(maintainedAnalysis.maintained.some((item) => item.square === 'e5'));
  assert.ok(!maintainedAnalysis.created.some((item) => item.square === 'e5'));
  const maintainedText = describeMove({
    move: maintainedMove,
    fenBefore: maintainedBefore,
    fenAfter: maintainedMove.after,
    ply: 0,
    quality: null,
    beforeAnalysis: null,
    opening: null,
    previousOpening: null,
    playerColor: null,
    commentaryLevel: 'threats',
  });
  assert.doesNotMatch(maintainedText, /amenaza/i);
  assert.doesNotMatch(maintainedText, /e5/);
});

test('narración de análisis: modos, errores con alternativa y amenazas completas con descubiertos', () => {
  assert.equal(normalizeAnalysisNarrationMode('nope'), 'key');
  assert.equal(shouldNarrateAnalysisMove('off', { key: 'blunder' }), false);
  assert.equal(shouldNarrateAnalysisMove('key', { key: 'good' }), false);
  assert.equal(shouldNarrateAnalysisMove('key', { key: 'inaccuracy' }), true);
  assert.equal(shouldNarrateAnalysisMove('key', { key: 'best' }), true);
  assert.equal(shouldNarrateAnalysisMove('full', { key: 'good' }), true);

  const chess = new Chess();
  chess.move('e4');
  chess.move('e5');
  const beforeFen = chess.fen();
  const blunderMove = chess.move('Qh5');
  const beforeAnalysis = {
    fen: beforeFen,
    bestSan: 'Nf3',
    bestMove: { from: 'g1', to: 'f3' },
    scoreWhiteCp: 20,
    lines: [{ pvSan: ['Nf3', 'Nc6'], scoreWhiteCp: 20 }],
  };
  const errorNarration = buildAnalysisNarration({
    move: blunderMove,
    ply: 2,
    quality: { key: 'mistake', symbol: '?' },
    beforeAnalysis,
    mode: 'key',
  });
  assert.match(errorNarration.speech, /Juegan las blancas/);
  assert.match(errorNarration.speech, /no vio una continuación más sólida/i);
  assert.match(errorNarration.speech, /(Nf3|Caballo)/);
  assert.equal(errorNarration.alternative?.moves?.[0], 'Nf3');
  assert.ok(errorNarration.alternative?.moves?.length > 1);

  const discovered = new Chess('4k3/4q3/8/8/8/8/4N3/K3R3 w - - 0 1');
  const discoveredBefore = discovered.fen();
  const discoveredMove = discovered.move('Nd4');
  const full = buildAnalysisNarration({
    move: discoveredMove,
    ply: 0,
    quality: null,
    beforeAnalysis: { bestSan: 'Nd4', bestMove: null, scoreWhiteCp: 0, lines: [] },
    mode: 'full',
  });
  assert.ok(full.threatSquares.includes('e7'));
  assert.match(full.speech, /amenaza/i);
  assert.match(full.speech, /dama en e7/i);
  const key = buildAnalysisNarration({
    move: discoveredMove,
    ply: 0,
    quality: null,
    beforeAnalysis: { bestSan: 'Nd4', bestMove: null, scoreWhiteCp: 0, lines: [] },
    mode: 'key',
  });
  assert.deepEqual(key.threatSquares, []);
  assert.equal(discoveredBefore.length > 0, true);
});

test('narración de análisis: detecta y canta clavadas absolutas al rey y parciales a la dama', () => {
  const absolute = new Chess('4k3/8/8/2b5/8/8/3N4/4K3 b - - 0 1');
  const absoluteBefore = absolute.fen();
  const absoluteMove = absolute.move('Bb4');
  const absolutePins = pinAnalysis({
    move: absoluteMove,
    fenBefore: absoluteBefore,
    fenAfter: absoluteMove.after,
  });
  const absolutePin = absolutePins.created.find((pin) => pin.square === 'd2');
  assert.equal(absolutePin?.type, 'absolute');
  assert.equal(absolutePin?.target, 'k');
  assert.equal(absolutePin?.attackerSquare, 'b4');
  const absoluteNarration = buildAnalysisNarration({
    move: absoluteMove, ply: 2, quality: null, beforeAnalysis: null, mode: 'full',
  });
  assert.ok(absoluteNarration.pins.created.some((pin) => pin.square === 'd2' && pin.type === 'absolute'));
  assert.match(absoluteNarration.speech, /clavada absoluta/i);
  assert.match(absoluteNarration.speech, /caballo en d2/i);
  assert.match(absoluteNarration.speech, /rey/i);

  const partial = new Chess('k7/8/8/2b5/8/8/3N4/4Q2K b - - 0 1');
  const partialBefore = partial.fen();
  const partialMove = partial.move('Bb4');
  const partialPins = pinAnalysis({
    move: partialMove,
    fenBefore: partialBefore,
    fenAfter: partialMove.after,
  });
  const partialPin = partialPins.created.find((pin) => pin.square === 'd2');
  assert.equal(partialPin?.type, 'partial');
  assert.equal(partialPin?.target, 'q');
  const partialNarration = buildAnalysisNarration({
    move: partialMove, ply: 2, quality: null, beforeAnalysis: null, mode: 'full',
  });
  assert.ok(partialNarration.pins.created.some((pin) => pin.square === 'd2' && pin.type === 'partial'));
  assert.match(partialNarration.speech, /clavada parcial/i);
  assert.match(partialNarration.speech, /dama/i);
  const keyNarration = buildAnalysisNarration({
    move: partialMove, ply: 2, quality: null, beforeAnalysis: null, mode: 'key',
  });
  assert.deepEqual(keyNarration.pins, { all: [], created: [], maintained: [] });
  assert.doesNotMatch(keyNarration.speech, /clavada/i);
});

test('una pieza clavada no cuenta como atacante ni deja expuesta a otra pieza', () => {
  const before = 'rn3rk1/1b2q1p1/pppbpnQ1/5N2/2P3p1/P1N5/1P1BPP1P/2K1RB1R w - - 0 1';
  const chess = new Chess(before);
  const move = chess.move({ from: 'f5', to: 'h6' });
  const after = chess.fen();
  assert.equal(move.san, 'Nh6+');
  assert.deepEqual(legalAttackers(new Chess(after), 'h6', 'b'), []);
  const text = describeMove({
    move,
    fenBefore: before,
    fenAfter: after,
    ply: 10,
    quality: { key: 'book' },
    opening: null,
    playerColor: 'b',
    tutorId: 'tactical',
    commentaryLevel: 'threats',
  });
  assert.doesNotMatch(text, /h6.*(expuest|sin defensa|arriesgada)|Debilidad:.*h6/i);
});
