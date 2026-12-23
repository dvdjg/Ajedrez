import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../vendor/chessjs/chess.js';
import { CATALOG_CATEGORIES, CATALOG_ITEMS } from '../../src/core/catalog.js';
import { OPENINGS } from '../../src/core/openings.js';
import { buildVariationTree, isVariationItem, openingFamilyKey, resetVariationLinesForTests } from '../../src/core/catalogVariations.js';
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

test('catálogo de aperturas: la Española fuerza su familia Bb5 y no mezcla la Italiana', () => {
  const espanola = CATALOG_ITEMS.find((item) => item.id === 'espanola');
  assert.equal(isVariationItem(espanola), true);
  const tree = buildVariationTree(espanola);
  assert.equal(tree.length, 1);

  // La ruta inicial de la ficha es la Española: e4 e5 Nf3 Nc6 Bb5 sin ramas ajenas.
  let branches = tree;
  const familyPath = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'];
  for (const san of familyPath) {
    assert.equal(branches.length, 1, `antes de ${san} no debe haber ramas ajenas`);
    assert.equal(branches[0].san, san);
    branches = branches[0].children;
  }
  assert.ok(branches.length > 1);
  assert.ok(!branches.some((branch) => branch.san === 'Bc4'));
  const initialProbabilities = branchProbabilities(branches);
  assert.equal(initialProbabilities.reduce((sum, value) => sum + value, 0), 100);
  assert.ok(initialProbabilities.every((value) => value > 0));
  for (let index = 1; index < initialProbabilities.length; index += 1) {
    assert.ok(initialProbabilities[index - 1] >= initialProbabilities[index]);
  }

  let branchPoints = 0;
  let branchesAtCurrent = branches;
  for (const san of espanola.moves.split(/\s+/).slice(familyPath.length)) {
    const node = branchesAtCurrent.find((branch) => branch.san === san);
    if (!node) break;
    branchesAtCurrent = node.children;
    if (branchesAtCurrent.length > 1) branchPoints += 1;
  }
  assert.ok(branchPoints >= 1);

  let nodes = 0;
  const walk = (items, fen) => {
    for (const branch of items) {
      nodes += 1;
      const chess = new Chess(fen);
      const moved = chess.move(branch.san);
      assert.ok(moved, `jugada ilegal en el árbol: ${branch.san}`);
      assert.ok(branch.probability > 0);
      if (branch.children.length) walk(branch.children, chess.fen());
    }
  };
  walk(tree, new Chess().fen());
  assert.ok(nodes > 10);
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

const childSans = (item, path) => {
  let nodes = buildVariationTree(item);
  for (const san of path) {
    const node = nodes.find((branch) => branch.san === san);
    assert.ok(node, `${item.id}: falta ${san} tras ${path.join(' ')}`);
    nodes = node.children;
  }
  return nodes.map((branch) => branch.san);
};

test('catálogo de aperturas: cada ficha restringe las alternativas a su propia familia', () => {
  const item = (id) => CATALOG_ITEMS.find((entry) => entry.id === id);
  resetVariationLinesForTests();

  assert.deepEqual(childSans(item('legal'), ['e4', 'e5', 'Nf3', 'd6']).sort(), ['Bc4']);
  assert.deepEqual(childSans(item('petrov'), ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5']).sort(), ['d6']);
  assert.deepEqual(childSans(item('stafford'), ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5']).sort(), ['Nc6']);
  assert.deepEqual(childSans(item('evans'), ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']).sort(), ['b4']);
  assert.ok(!childSans(item('evans'), ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']).includes('d3'));

  const philidorChildren = childSans(item('philidor'), ['e4', 'e5', 'Nf3', 'd6']);
  assert.ok(philidorChildren.includes('d4'));
  assert.ok(!philidorChildren.includes('Bc4'));

  const cerradaChildren = childSans(item('siciliana-cerrada'), ['e4', 'c5', 'Nc3', 'Nc6']);
  assert.ok(cerradaChildren.includes('g3'));
  assert.ok(!cerradaChildren.includes('f4'));

  const slavChildren = childSans(item('eslava'), ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3']);
  assert.ok(slavChildren.includes('dxc4'));
  assert.ok(!slavChildren.includes('e6'));
});

test('familias de apertura: claves canónicas ES/EN y sin mezclar parientes cercanos', () => {
  assert.equal(openingFamilyKey('Apertura Española o Ruy López'), 'espanola');
  assert.equal(openingFamilyKey('Ruy Lopez: Berlin Defense'), 'espanola');
  assert.equal(openingFamilyKey('Ataque Marshall'), 'espanola');
  assert.equal(openingFamilyKey('Defensa Petrov'), 'petrov');
  assert.equal(openingFamilyKey("Petrov's Defense: Classical Attack"), 'petrov');
  assert.equal(openingFamilyKey('Gambito Stafford'), 'stafford');
  assert.equal(openingFamilyKey("Petrov's Defense: Stafford Gambit"), 'stafford');
  assert.equal(openingFamilyKey('Mate de Legal'), 'legal');
  assert.equal(openingFamilyKey('Defensa Philidor'), 'philidor');
  assert.equal(openingFamilyKey('Defensa Eslava'), 'eslava');
  assert.equal(openingFamilyKey('Semi-Slav Defense: Quiet Variation'), 'semieslava');
  assert.equal(openingFamilyKey('Siciliana cerrada'), 'siciliana-cerrada');
  assert.equal(openingFamilyKey('Sicilian Defense: Closed'), 'siciliana-cerrada');
  assert.equal(openingFamilyKey('Siciliana, ataque Grand Prix'), 'siciliana-grand-prix');
  assert.equal(openingFamilyKey('Gambito Evans'), 'evans');
  assert.equal(openingFamilyKey('Italian Game: Evans Gambit'), 'evans');
  assert.equal(openingFamilyKey('French Defense: Reversed Philidor Formation'), 'francesa');
});
