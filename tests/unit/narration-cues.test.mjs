import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../vendor/chessjs/chess.js';
import { describeMove } from '../../src/core/coach.js';
import { detectOpening } from '../../src/core/openings.js';
import {
  detectMajorSacrifice,
  moveThreatAnalysis,
  narrationCuesForMove,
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
  const chess = new Chess();
  chess.move('e4');
  chess.move('e5');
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
