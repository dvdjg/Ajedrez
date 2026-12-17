import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG_NOTES } from '../../src/core/catalogNotes.js';
import { CATALOG_ITEMS } from '../../src/core/catalog.js';

test('todas las reseñas corresponden a fichas existentes', () => {
  const ids = new Set(CATALOG_ITEMS.map((item) => item.id));
  for (const id of Object.keys(CATALOG_NOTES)) {
    assert.ok(ids.has(id), `reseña sin ficha: ${id}`);
    assert.ok(CATALOG_NOTES[id].review?.length > 20);
  }
});
