import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../vendor/chessjs/chess.js';
import {
  findOpeningTransposition,
  hashTranspositionKey,
  normalizeMoveSequence,
  normalizeTranspositionFen,
  transpositionIndexSize,
} from '../../src/core/openingTranspositions.js';

function positionAfter(sans) {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return chess.fen();
}

test('transposiciones: detecta Cuatro Caballos y Giuoco Pianissimo por otro orden de jugadas', () => {
  const fourKnights = ['e4', 'e5', 'Nf3', 'Nf6', 'Nc3', 'Nc6'];
  assert.deepEqual(findOpeningTransposition(fourKnights, positionAfter(fourKnights)), {
    name: 'Apertura de los Cuatro Caballos',
  });
  const pianissimo = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6', 'O-O'];
  assert.equal(findOpeningTransposition(pianissimo, positionAfter(pianissimo))?.name, 'Italian Game: Classical Variation, Giuoco Pianissimo');
});

test('transposiciones: no avisa en la línea canónica ni repite el mismo destino', () => {
  const kingsGambit = ['e4', 'e5', 'f4'];
  assert.equal(findOpeningTransposition(kingsGambit, positionAfter(kingsGambit)), null);
  const spanish = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'];
  assert.equal(findOpeningTransposition(spanish, positionAfter(spanish)), null);
  const fourKnights = ['e4', 'e5', 'Nf3', 'Nf6', 'Nc3', 'Nc6'];
  assert.equal(findOpeningTransposition(fourKnights, positionAfter(fourKnights), {
    previousTransposition: { name: 'Apertura de los Cuatro Caballos' },
  }), null);
});

test('transposiciones: normaliza SAN, posición FEN e índice amplio', () => {
  assert.equal(normalizeMoveSequence(['Bb5+', 'Nc6#']), 'Bb5 Nc6');
  assert.equal(normalizeTranspositionFen('8/8/8/8/8/8/8/8 w - - 12 40'), '8/8/8/8/8/8/8/8 w - -');
  assert.equal(hashTranspositionKey('abc'), hashTranspositionKey('abc'));
  assert.notEqual(hashTranspositionKey('abc'), hashTranspositionKey('abd'));
  assert.ok(transpositionIndexSize() > 3800);
});
