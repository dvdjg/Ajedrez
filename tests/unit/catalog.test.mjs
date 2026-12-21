import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../vendor/chessjs/chess.js';
import { CATALOG_CATEGORIES, CATALOG_ITEMS } from '../../src/core/catalog.js';
import { OPENINGS } from '../../src/core/openings.js';
import { buildVariationTree, isVariationItem } from '../../src/core/catalogVariations.js';
import { branchProbabilities } from '../../src/core/lessonTraversal.js';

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

test('catálogo de aperturas: el árbol común ofrece alternativas legales con probabilidades que suman 100', () => {
  const espanola = CATALOG_ITEMS.find((item) => item.id === 'espanola');
  assert.equal(isVariationItem(espanola), true);
  const tree = buildVariationTree(espanola);
  assert.ok(tree.length > 1);
  const initialProbabilities = branchProbabilities(tree);
  assert.equal(initialProbabilities.reduce((sum, value) => sum + value, 0), 100);
  assert.ok(initialProbabilities.every((value) => value > 0));
  for (let index = 1; index < initialProbabilities.length; index += 1) {
    assert.ok(initialProbabilities[index - 1] >= initialProbabilities[index]);
  }
  assert.ok(tree.some((branch) => branch.san === 'e4'));
  assert.ok(tree.some((branch) => branch.san === 'd4'));

  let branchPoints = 0;
  let branchesAtCurrent = tree;
  for (const san of espanola.moves.split(/\s+/)) {
    const node = branchesAtCurrent.find((branch) => branch.san === san);
    assert.ok(node, `falta ${san} en el árbol de la Española`);
    branchesAtCurrent = node.children;
    if (branchesAtCurrent.length > 1) branchPoints += 1;
  }
  assert.ok(branchPoints >= 3);

  let nodes = 0;
  const walk = (branches, fen) => {
    for (const branch of branches) {
      nodes += 1;
      const chess = new Chess(fen);
      const moved = chess.move(branch.san);
      assert.ok(moved, `jugada ilegal en el árbol: ${branch.san}`);
      assert.ok(branch.probability > 0);
      if (branch.children.length) walk(branch.children, chess.fen());
    }
  };
  walk(tree, new Chess().fen());
  assert.ok(nodes > 100);
});

test('catálogo: las fichas sin árbol de aperturas mantienen su cadena lineal', () => {
  const historica = CATALOG_ITEMS.find((item) => item.id === 'opera');
  assert.equal(isVariationItem(historica), false);
  const tree = buildVariationTree(historica);
  let branches = tree;
  let count = 0;
  for (const san of historica.moves.split(/\s+/)) {
    assert.equal(branches.length, 1);
    assert.equal(branches[0].san, san);
    branches = branches[0].children;
    count += 1;
  }
  assert.equal(count, historica.moves.split(/\s+/).length);
  assert.equal(branches.length, 0);
});
