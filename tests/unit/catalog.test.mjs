import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../vendor/chessjs/chess.js';
import { CATALOG_CATEGORIES, CATALOG_ITEMS } from '../../src/core/catalog.js';
import { OPENINGS } from '../../src/core/openings.js';

test('catálogo: categorías y todas las posiciones/soluciones son legales', () => {
  assert.equal(CATALOG_CATEGORIES.length, 8);
  assert.ok(CATALOG_CATEGORIES.some((cat) => cat.id === 'lecciones'));
  assert.ok(CATALOG_ITEMS.length >= 60);
  const ids = new Set();
  for (const item of CATALOG_ITEMS) {
    assert.ok(!ids.has(item.id), `id duplicado ${item.id}`);
    ids.add(item.id);
    assert.ok(CATALOG_CATEGORIES.some((cat) => cat.id === item.category), `categoría inválida ${item.id}`);
    const chess = new Chess();
    if (item.fen) chess.load(item.fen);
    else for (const san of item.moves.split(/\s+/)) chess.move(san);
    if (item.solution) {
      const move = chess.move(item.solution);
      assert.ok(move, `solución ilegal ${item.id}`);
    }
  }
});


test('nombres de aperturas en español con tildes correctas', () => {
  assert.ok(OPENINGS.some((opening) => opening.name === 'Apertura del alfil, defensa Berlín'));
  assert.ok(!OPENINGS.some((opening) => opening.name.includes('defensa Berlin')));
});


test('las lecciones interactivas viven en Aprender sin fichas duplicadas en el catálogo', () => {
  assert.ok(CATALOG_CATEGORIES.some((cat) => cat.id === 'lecciones'));
  assert.equal(CATALOG_ITEMS.some((item) => item.category === 'lecciones'), false);
  for (const id of ['italiana', 'siciliana', 'qgd', 'gambito-rey']) {
    assert.equal(CATALOG_ITEMS.some((item) => item.id === id), false, `ficha duplicada ${id}`);
  }
});
