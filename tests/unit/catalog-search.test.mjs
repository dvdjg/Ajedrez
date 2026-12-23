import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  loadOpeningDatabase,
  normalizeSearchText,
  openingMovesFromPgn,
  parseOpeningTsv,
  resetOpeningDatabaseForTests,
  searchCatalog,
  searchLocalCatalog,
  searchOpeningDatabase,
  searchQueryVariants,
} from '../../src/core/catalogSearch.js';
import { CATALOG_ITEMS } from '../../src/core/catalog.js';
import {
  buildVariationTree,
  isVariationItem,
  openingFamilyKey,
  registerVariationLines,
  resetVariationLinesForTests,
} from '../../src/core/catalogVariations.js';

const sampleTsv = [
  'eco\tname\tpgn',
  'B15\tCaro-Kann Defense: Alien Gambit\t1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nf6 5. Ng5 h6 6. Nxf7',
  'C47\tFour Knights Game: Halloween Gambit\t1. e4 e5 2. Nf3 Nc6 3. Nc3 Nf6 4. Nxe5',
  "C30\tKing's Gambit\t1. e4 e5 2. f4",
  '',
].join('\n');

test('búsqueda: normaliza acentos, mayúsculas y plurales de la consulta', () => {
  assert.equal(normalizeSearchText('Gambito de Rey'), 'gambito de rey');
  assert.equal(normalizeSearchText("King's Gambit"), 'kings gambit');
  assert.ok(searchQueryVariants('gambito de rey').includes('kings gambit'));
  assert.ok(searchQueryVariants('defensa francesa').includes('french defense'));
  assert.ok(searchQueryVariants("Alien Gambit").includes('alien gambit'));
});

test('búsqueda: convierte PGN abreviado a SAN y lee TSV de Lichess', () => {
  assert.equal(openingMovesFromPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5'), 'e4 e5 Nf3 Nc6 Bb5');
  const entries = parseOpeningTsv(sampleTsv);
  assert.equal(entries.length, 3);
  assert.deepEqual(entries[0], {
    eco: 'B15',
    name: 'Caro-Kann Defense: Alien Gambit',
    moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7',
  });
  assert.deepEqual(parseOpeningTsv('eco\tname\tpgn\n').length, 0);
});

test('búsqueda local: encuentra aperturas del libro por nombre en español', () => {
  const result = searchLocalCatalog('gambito de rey');
  assert.ok(result.results.length >= 2);
  const exact = result.results.find((item) => item.title === 'Gambito de Rey');
  assert.ok(exact);
  assert.equal(exact.moves, 'e4 e5 f4');
  assert.equal(exact.variation, true);
  assert.equal(isVariationItem(exact), true);
  assert.equal(searchLocalCatalog('halloween').total, 0);
});

test('búsqueda amplia: Halloween, Alien y nombres en español encuentran la base de Lichess', () => {
  const entries = parseOpeningTsv(sampleTsv);
  const halloween = searchOpeningDatabase('halloween', entries);
  assert.equal(halloween.total, 1);
  assert.equal(halloween.results[0].title, 'Four Knights Game: Halloween Gambit');
  const alien = searchOpeningDatabase('alien', entries);
  assert.equal(alien.results[0].title, 'Caro-Kann Defense: Alien Gambit');
  const spanish = searchOpeningDatabase('gambito de rey', entries);
  assert.equal(spanish.total, 1);
  assert.equal(spanish.results[0].title, "King's Gambit");
  const combined = searchCatalog('gambito de rey', { remoteEntries: entries });
  assert.ok(combined.local.total >= 2);
  assert.equal(combined.remote.total, 0);
});

test('base de aperturas: carga los cinco TSV locales y las líneas amplían el árbol', async () => {
  resetOpeningDatabaseForTests();
  const fetched = [];
  const files = {
    'a.tsv': 'eco\tname\tpgn\nA00\tAmar Opening\t1. Nh3',
    'b.tsv': sampleTsv.split('\n')[1].replace(/^[^\t]*\t[^\t]*\t/, ''),
    'c.tsv': sampleTsv,
    'd.tsv': 'eco\tname\tpgn\n',
    'e.tsv': 'eco\tname\tpgn\n',
  };
  const entries = await loadOpeningDatabase({
    fetchImpl: async (url) => {
      const file = String(url).split('/').pop();
      fetched.push(file);
      return { ok: true, text: async () => files[file] ?? 'eco\tname\tpgn\n' };
    },
  });
  assert.deepEqual(fetched.sort(), ['a.tsv', 'b.tsv', 'c.tsv', 'd.tsv', 'e.tsv']);
  assert.ok(entries.some((entry) => entry.name.includes('Halloween Gambit')));
  assert.ok(entries.some((entry) => entry.name.includes('Alien Gambit')));
  resetOpeningDatabaseForTests();

  const allFiles = ['a', 'b', 'c', 'd', 'e'].flatMap((file) => parseOpeningTsv(readFileSync(`assets/openings/${file}.tsv`, 'utf8')));
  assert.ok(allFiles.length > 3800);
  const remoteHalloween = searchOpeningDatabase('halloween', allFiles);
  assert.ok(remoteHalloween.results.some((item) => item.title === 'Four Knights Game: Halloween Gambit'));
  const remoteAlien = searchOpeningDatabase('alien', allFiles);
  assert.ok(remoteAlien.results.some((item) => item.title === 'Caro-Kann Defense: Alien Gambit'));

  resetVariationLinesForTests();
  registerVariationLines(allFiles);
  const remoteItem = remoteHalloween.results.find((item) => item.title === 'Four Knights Game: Halloween Gambit');
  assert.equal(isVariationItem(remoteItem), true);
  const tree = buildVariationTree(remoteItem);
  assert.equal(tree.length, 1);
  let branches = tree;
  for (const san of remoteItem.moves.split(/\s+/)) {
    const node = branches.find((branch) => branch.san === san);
    assert.ok(node, `falta ${san} en el árbol ampliado`);
    branches = node.children;
  }

  const childSans = (id, path) => {
    const item = CATALOG_ITEMS.find((entry) => entry.id === id);
    let nodes = buildVariationTree(item);
    for (const san of path) {
      const node = nodes.find((branch) => branch.san === san);
      assert.ok(node, `${id}: falta ${san}`);
      nodes = node.children;
    }
    return nodes.map((branch) => branch.san);
  };
  assert.equal(openingFamilyKey("Petrov's Defense: Stafford Gambit"), 'stafford');
  assert.equal(openingFamilyKey('Sicilian Defense: Closed'), 'siciliana-cerrada');
  assert.equal(openingFamilyKey('French Defense: Reversed Philidor Formation'), 'francesa');
  assert.deepEqual(childSans('legal', ['e4', 'e5', 'Nf3', 'd6']), ['Bc4']);
  assert.deepEqual(childSans('stafford', ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5']), ['Nc6']);
  assert.ok(!childSans('petrov', ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5']).includes('Nc6'));
  assert.ok(!childSans('evans', ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']).includes('d3'));
  assert.deepEqual(childSans('evans', ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']), ['b4']);
  assert.ok(!childSans('siciliana-cerrada', ['e4', 'c5', 'Nc3', 'Nc6']).includes('f4'));
  assert.ok(!childSans('eslava', ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3']).includes('e6'));
  const spanish = childSans('espanola', ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
  assert.ok(spanish.includes('a6'));
  assert.ok(spanish.includes('Nf6'));
  assert.ok(!spanish.includes('Bc4'));
  resetVariationLinesForTests();
});
