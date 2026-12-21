import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../vendor/chessjs/chess.js';
import { describeMove } from '../../src/core/coach.js';
import { detectOpening } from '../../src/core/openings.js';
import {
  detectMajorSacrifice,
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
