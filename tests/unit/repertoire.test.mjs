import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addRepertoireLine,
  getDueRepertoire,
  loadRepertoire,
  removeRepertoireLine,
  reviewRepertoireLine,
} from '../../src/core/repertoire.js';

function memoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
}

const FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('guardar líneas evita duplicados y permite eliminarlas', () => {
  globalThis.localStorage = memoryStorage();
  const first = addRepertoireLine({ name: 'Italiana', startFen: FEN, moves: ['e4', 'e5', 'Nf3'] });
  assert.equal(first.duplicate, false);
  assert.equal(first.entry.name, 'Italiana');
  assert.equal(loadRepertoire().length, 1);
  const repeated = addRepertoireLine({ name: 'Otra', startFen: FEN, moves: ['e4', 'e5', 'Nf3'] });
  assert.equal(repeated.duplicate, true);
  assert.equal(loadRepertoire().length, 1);
  assert.equal(removeRepertoireLine(first.entry.id), true);
  assert.equal(loadRepertoire().length, 0);
});

test('repetición espaciada programa otra vez, bien y fácil', () => {
  globalThis.localStorage = memoryStorage();
  const { entry } = addRepertoireLine({ name: 'Centro', startFen: FEN, moves: ['e4'] });
  const now = 1_800_000_000_000;
  const again = reviewRepertoireLine(entry.id, 'again', now);
  assert.equal(again.intervalDays, 0);
  assert.equal(again.lapses, 1);
  assert.equal(again.dueAt, now + 10 * 60 * 1000);
  assert.equal(getDueRepertoire(loadRepertoire(), now + 1000).length, 0);
  assert.equal(getDueRepertoire(loadRepertoire(), now + 11 * 60 * 1000).length, 1);
  const good = reviewRepertoireLine(entry.id, 'good', now + 20 * 60 * 1000);
  assert.equal(good.intervalDays, 1);
  assert.equal(good.reps, 1);
  assert.equal(good.dueAt, now + 20 * 60 * 1000 + 24 * 60 * 60 * 1000);
  const goodAgain = reviewRepertoireLine(entry.id, 'good', good.dueAt);
  assert.ok(goodAgain.intervalDays > 1);
  const easy = reviewRepertoireLine(entry.id, 'easy', goodAgain.dueAt);
  assert.ok(easy.intervalDays > goodAgain.intervalDays);
  assert.equal(easy.ease > 2.5, true);
});
