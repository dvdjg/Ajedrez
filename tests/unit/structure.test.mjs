import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPercent, formatShare, friendlyMoveName, figurineNotation, figurineSan } from '../../src/core/moveText.js';
import { normalizeHubBase } from '../../src/core/hub.js';
import { DEFAULT_SETTINGS, PAGE_ZOOMS, WOOD_TEXTURES, getWoodTexture } from '../../src/core/settings.js';

test('catálogo de texturas de madera: seis vetas SVG y ninguna por defecto', () => {
  assert.deepEqual(WOOD_TEXTURES.map((wood) => wood.id), ['roble', 'nogal', 'cerezo', 'arce', 'pino', 'ebano']);
  assert.ok(WOOD_TEXTURES.every((wood) => /^[a-z]+\.svg$/.test(wood.file)));
  assert.ok(WOOD_TEXTURES.every((wood) => wood.verticalFile === `${wood.id}-vertical.svg`));
  assert.equal(getWoodTexture('none'), null);
  assert.equal(getWoodTexture('nogal').file, 'nogal.svg');
  assert.equal(getWoodTexture('nogal').verticalFile, 'nogal-vertical.svg');
  assert.equal(getWoodTexture('inventada'), null);
});

test('zoom de página: opciones porcentuales y valor normal por defecto', () => {
  assert.deepEqual(PAGE_ZOOMS.map((zoom) => zoom.id), ['80', '90', '100', '110', '125', '150']);
  assert.equal(PAGE_ZOOMS.find((zoom) => zoom.id === '100').scale, 1);
  assert.equal(DEFAULT_SETTINGS.pageZoom, '100');
});

test('moveText genera etiquetas legibles y porcentajes coherentes', () => {
  const translate = (key, params = {}) => `${key}:${params.piece ?? ''}:${params.square ?? ''}`;
  assert.equal(friendlyMoveName('Nf6', translate), 'explorer.moveTo:Caballo:f6');
  assert.equal(friendlyMoveName('exd5', translate), 'explorer.moveCapture:Peón:d5');
  assert.equal(friendlyMoveName('O-O', translate), 'explorer.castleShort::');
  assert.equal(formatPercent(1, 3), '33%');
  assert.equal(formatPercent(0, 0), '0%');
  assert.equal(formatShare(1, 1000), '<1%');
  assert.equal(formatShare(600, 1000), '60%');
});

test('figurineSan usa símbolos blancos y negros para todas las piezas, incluidos peones y enroque', () => {
  assert.equal(figurineSan('Nf3'), '♞f3');
  assert.equal(figurineSan('Nf3', 'w'), '♘f3');
  assert.equal(figurineSan('Bxc6+', 'w'), '♗xc6+');
  assert.equal(figurineSan('O-O', 'w'), '♔O-O');
  assert.equal(figurineSan('O-O-O+', 'b'), '♚O-O-O+');
  assert.equal(figurineSan('e4', 'w'), '♙e4');
  assert.equal(figurineSan('exd5', 'b'), '♟exd5');
  assert.equal(figurineSan('e8=Q+', 'w'), '♙e8=♕+');
  assert.equal(figurineSan('e8=Q+', 'b'), '♟e8=♛+');
  assert.equal(figurineSan('Rxe1#', 'w'), '♖xe1#');
  assert.equal(figurineSan('Bxc6+'), '♝xc6+');
  assert.equal(figurineSan('O-O'), '♚O-O');
  assert.equal(figurineSan('e4'), '♟e4');
});

test('normalizeHubBase unifica orígenes HTTP y WebSocket', () => {
  assert.equal(normalizeHubBase('wss://hub.example.test/ws', 'http://localhost:4173'), 'https://hub.example.test');
  assert.equal(normalizeHubBase('ws://localhost:8787/ws', ''), 'http://localhost:8787');
  assert.equal(normalizeHubBase('', 'https://example.test/path'), 'https://example.test');
  assert.equal(normalizeHubBase('ruta-relativa', 'https://example.test/app'), 'https://example.test');
});

test('figurineNotation convierte jugadas SAN en glifos dentro de comentarios sin tocar casillas sueltas', () => {
  assert.equal(figurineNotation('Más sólida era Nf3; el peón de e4 queda defendido.', 'w', ['Nf3']), 'Más sólida era ♘f3; el peón de e4 queda defendido.');
  assert.equal(figurineNotation('Stockfish prefería d4; el peón de d4 queda protegido.', 'b', ['d4']), 'Stockfish prefería ♟d4; el peón de d4 queda protegido.');
  assert.equal(figurineNotation('Después de O-O y exd5, Bxc6+ gana.', 'w'), 'Después de ♔O-O y ♙exd5, ♗xc6+ gana.');
});
