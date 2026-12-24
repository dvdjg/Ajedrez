import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { PIECE_SETS, PIECE_SET_EXTENSIONS, pieceFileExtension, pieceAssetName } from '../../src/core/settings.js';
import { normalizeLiveState } from '../../src/core/streamStudio.js';
import es from '../../src/core/i18n/es.js';
import en from '../../src/core/i18n/en.js';
import fr from '../../src/core/i18n/fr.js';
import de from '../../src/core/i18n/de.js';
import it from '../../src/core/i18n/it.js';
import ru from '../../src/core/i18n/ru.js';
import ro from '../../src/core/i18n/ro.js';
import ca from '../../src/core/i18n/ca.js';
import gl from '../../src/core/i18n/gl.js';
import eu from '../../src/core/i18n/eu.js';
import pt from '../../src/core/i18n/pt.js';

const PIECES = ['bB', 'bK', 'bN', 'bP', 'bQ', 'bR', 'wB', 'wK', 'wN', 'wP', 'wQ', 'wR'];
const PIECE_BASE = new URL('../../assets/pieces/', import.meta.url);
const NEW_SETS = ['tatiana', 'staunty', 'monarchy', 'governor', 'gioco', 'fresca'];
const NEW_LABEL_KEYS = ['piecesTatiana', 'piecesStaunty', 'piecesMonarchy', 'piecesGovernor', 'piecesGioco', 'piecesFresca'];
const DICTIONARIES = { es, en, fr, de, it, ru, ro, ca, gl, eu, pt };

test('el catálogo incluye los catorce estilos de piezas y resuelve SVG o WebP', () => {
  assert.deepEqual(PIECE_SETS.map((set) => set.id), [
    'merida',
    'cburnett',
    'chessnut',
    'rhosgfx',
    'firi',
    'spatial',
    'kiwen-suwi',
    'mpchess',
    ...NEW_SETS,
  ]);
  assert.deepEqual(PIECE_SET_EXTENSIONS, { monarchy: 'webp' });
  assert.equal(pieceFileExtension('monarchy'), 'webp');
  assert.equal(pieceFileExtension('governor'), 'svg');
  assert.equal(pieceAssetName('monarchy', 'wK'), 'monarchy/wK.webp');
  assert.equal(pieceAssetName('tatiana', 'bQ'), 'tatiana/bQ.svg');
  assert.equal(normalizeLiveState({ board: { pieceSet: 'monarchy' } }).board.pieceSet, 'monarchy');
  assert.equal(normalizeLiveState({ board: { pieceSet: 'governor' } }).board.pieceSet, 'governor');
  assert.equal(normalizeLiveState({ board: { pieceSet: 'inexistente' } }).board.pieceSet, 'merida');
});

test('los catorce estilos tienen sus doce piezas y las nuevas se importaron sin modificar como SVG o WebP', () => {
  for (const set of PIECE_SETS) {
    for (const code of PIECES) {
      const file = new URL(pieceAssetName(set.id, code), PIECE_BASE);
      assert.equal(existsSync(file), true, `${set.id}/${code} no existe`);
      assert.ok(statSync(file).size > 100, `${set.id}/${code} está vacío`);
    }
  }
  for (const id of NEW_SETS.filter((set) => set !== 'monarchy')) {
    const body = readFileSync(new URL(`${id}/wN.svg`, PIECE_BASE), 'utf8');
    assert.match(body, /<svg\b/);
  }
  const monarchy = readFileSync(new URL('monarchy/wN.webp', PIECE_BASE));
  assert.equal(monarchy.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(monarchy.subarray(8, 12).toString('ascii'), 'WEBP');
});

test('los diccionarios traducen los nombres nuevos y avisan de las licencias CC BY-NC-SA 4.0', () => {
  for (const [language, dictionary] of Object.entries(DICTIONARIES)) {
    for (const key of NEW_LABEL_KEYS) {
      assert.equal(typeof dictionary.settings[key], 'string', `${language}.${key}`);
      assert.ok(dictionary.settings[key].length > 0);
    }
    assert.match(dictionary.settings.licensePieces, /CC BY-NC-SA 4\.0/, language);
    assert.match(dictionary.settings.licensePieces, /Governor \(AGPLv3\+\)/, language);
    assert.match(dictionary.settings.licensePiecesNonCommercial, /CC BY-NC-SA 4\.0/, language);
    assert.match(dictionary.settings.licensePiecesNonCommercial, /GPLv3/, language);
    assert.match(dictionary.settings.licenseProject, /GPLv3/, language);
  }
});
