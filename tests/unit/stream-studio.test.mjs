import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addArrow,
  addShape,
  adjustPollVote,
  appendGhostMove,
  buildStreamUrl,
  clearAnnotations,
  createEffect,
  createLiveState,
  decodeSceneParam,
  deleteScene,
  displayFen,
  encodeSceneParam,
  eraseAnnotationsAt,
  eraseAnnotationsAtPoint,
  loadLiveState,
  loadScenes,
  normalizeLiveState,
  saveLiveState,
  saveScene,
  saveStreamPrefs,
  loadStreamPrefs,
  sceneToState,
  setGhostIndex,
  setPoll,
  STANDARD_FEN,
} from '../../src/core/streamStudio.js';
import { parseTwitchLine } from '../../src/core/twitchChat.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
    clear: () => data.clear(),
  };
}

test.beforeEach(() => {
  globalThis.localStorage = memoryStorage();
});

test('estado de emisión: flechas, formas, borrador y limpieza sin tocar partida', () => {
  let state = createLiveState();
  assert.equal(displayFen(state), STANDARD_FEN);
  state = addArrow(state, { from: 'e2', to: 'e4', color: '#e3c56b', width: 0.1 });
  state = addShape(state, { kind: 'circle', square: 'e4', color: '#ff6464' });
  state = addShape(state, { kind: 'text', square: 'd5', text: 'Jugada clave', color: '#57a7ff' });
  assert.equal(state.arrows.length, 1);
  assert.equal(state.shapes.length, 2);
  state = eraseAnnotationsAt(state, 'e4');
  assert.equal(state.arrows.length, 0);
  assert.equal(state.shapes.length, 1);
  state = clearAnnotations(state);
  assert.deepEqual(state.arrows, []);
  assert.deepEqual(state.shapes, []);
});

test('jugadas fantasma legales se reproducen por pasos y no cambian la FEN base', () => {
  let state = createLiveState();
  const afterE4 = appendGhostMove(state, { from: 'e2', to: 'e4' });
  assert.ok(afterE4);
  state = appendGhostMove(afterE4, { from: 'e7', to: 'e5' });
  assert.equal(state.baseFen, STANDARD_FEN);
  assert.equal(state.ghostMoves.length, 2);
  assert.equal(state.ghostIndex, 2);
  assert.equal(displayFen(state), 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
  state = setGhostIndex(state, 1);
  assert.equal(displayFen(state), 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
  assert.equal(appendGhostMove(state, { from: 'a2', to: 'a5' }), null);
  const illegal = appendGhostMove(state, { from: 'e2', to: 'e7' });
  assert.equal(illegal, null);
});

test('normalización descarta formas inválidas y protege los límites de encuestas y efectos', () => {
  const state = normalizeLiveState({
    baseFen: STANDARD_FEN,
    arrows: [{ from: 'e2', to: 'e2' }, { from: 'a1', to: 'h8', color: 'javascript:alert(1)' }],
    shapes: [{ kind: 'circle', square: 'zz' }, { kind: 'text', square: 'e4', text: '<b>hola</b>' }],
    stage: { aspect: '99:1', background: 'ultra', logo: 'http://example.test/logo.png' },
    board: { woodLight: 'nogal', woodDark: 'inventada', woodGrain: 'vertical' },
    poll: { visible: true, question: 'Q', options: [{ label: 'A', votes: 10000000 }, { label: '' }, { label: 'B', votes: -5 }] },
    effect: { type: 'unknown', square: 'a1' },
  });
  assert.equal(state.arrows.length, 1);
  assert.match(state.arrows[0].color, /^#/);
  assert.equal(state.shapes.length, 1);
  assert.equal(state.stage.aspect, 'board');
  assert.equal(state.stage.logo, '');
  assert.equal(state.poll.options.length, 2);
  assert.equal(state.poll.options[0].votes, 999999);
  assert.equal(state.poll.options[1].votes, 0);
  assert.equal(state.effect, null);
  assert.equal(state.board.woodLight, 'nogal');
  assert.equal(state.board.woodDark, 'none');
  assert.equal(state.board.woodGrain, 'vertical');
  assert.equal(normalizeLiveState({ baseFen: STANDARD_FEN, board: { woodGrain: 'diagonal' } }).board.woodGrain, 'horizontal');
});

test('escenas: guardar, cargar, eliminar y conservar pizarra y secuencia', () => {
  let state = createLiveState();
  state = addArrow(state, { from: 'g1', to: 'f3', color: '#e3c56b' });
  state = appendGhostMove(state, { from: 'g1', to: 'f3' });
  state = setPoll(state, '¿Mejor jugada?', 'Cf3\ne4');
  const saved = saveScene(state, 'Apertura');
  assert.ok(saved);
  assert.equal(loadScenes().length, 1);
  const restored = sceneToState(loadScenes()[0]);
  assert.equal(restored.arrows.length, 1);
  assert.equal(restored.ghostMoves.length, 1);
  assert.equal(restored.poll.options[1].label, 'e4');
  deleteScene(saved.id);
  assert.equal(loadScenes().length, 0);
});

test('enlaces de escena, preferencias y estado en vivo sobreviven al viaje', () => {
  let state = createLiveState();
  state = addArrow(state, { from: 'd2', to: 'd4', color: '#52d69a' });
  state = appendGhostMove(state, { from: 'd2', to: 'd4' });
  const encoded = encodeSceneParam(state);
  const decoded = decodeSceneParam(encoded);
  assert.equal(decoded.arrows[0].from, 'd2');
  assert.equal(displayFen(decoded), displayFen(state));
  assert.equal(buildStreamUrl('https://example.test/Ajedrez/?debug=1', { broadcast: '1', room: 'abc12345' }), 'https://example.test/Ajedrez/?debug=1&broadcast=1&room=abc12345');
  saveLiveState(state);
  assert.equal(loadLiveState().arrows.length, 1);
  saveStreamPrefs({ effectDuration: 'long', effectIntensity: 'strong', effectSound: false });
  assert.deepEqual(loadStreamPrefs(), { effectDuration: 'long', effectIntensity: 'strong', effectSound: false });
});

test('trazos libres: flechas y formas por coordenadas, lápiz y borrado por punto', () => {
  let state = createLiveState();
  state = addArrow(state, { x1: 1.25, y1: 2.5, x2: 5.75, y2: 6.25, color: '#ff6464' });
  assert.equal(state.arrows.length, 1);
  assert.equal(state.arrows[0].from, 'b6');
  assert.equal(state.arrows[0].to, 'f2');
  assert.equal(state.arrows[0].x1, 1.25);
  state = addShape(state, {
    kind: 'stroke',
    points: [{ x: 1, y: 1 }, { x: 1.5, y: 1.8 }, { x: 2, y: 2 }],
    color: '#57a7ff',
    width: 0.08,
  });
  state = addShape(state, { kind: 'circle', x1: 2, y1: 2, x2: 4, y2: 5, color: '#52d69a' });
  assert.equal(state.shapes.length, 2);
  assert.equal(state.shapes[0].kind, 'stroke');
  assert.equal(state.shapes[0].points.length, 3);
  assert.equal(state.shapes[1].kind, 'circle');
  assert.equal(state.shapes[1].x2, 4);
  const erased = eraseAnnotationsAtPoint(state, { x: 1.5, y: 1.8 });
  assert.equal(erased.shapes.some((shape) => shape.kind === 'stroke'), false);
  assert.equal(erased.shapes.some((shape) => shape.kind === 'circle'), true);
  assert.equal(erased.arrows.length, 1);
  assert.equal(normalizeLiveState({ baseFen: STANDARD_FEN, shapes: [{ kind: 'stroke', points: [{ x: 1, y: 1 }] }] }).shapes.length, 0);
});

test('la evaluación Stockfish del estado se normaliza y sobrevive en escenas', () => {
  const state = normalizeLiveState({
    baseFen: STANDARD_FEN,
    eval: { fen: STANDARD_FEN, scoreWhiteCp: 42.4, mateForWhite: null, depth: 15.8 },
  });
  assert.deepEqual(state.eval, { fen: STANDARD_FEN, scoreWhiteCp: 42.4, mateForWhite: null, depth: 15 });
  assert.equal(normalizeLiveState({ baseFen: STANDARD_FEN, eval: { fen: 'invalido', scoreWhiteCp: 1 } }).eval, null);
  const saved = saveScene(state, 'Con evaluación');
  assert.equal(loadScenes().find((scene) => scene.id === saved.id).state.eval.scoreWhiteCp, 42.4);
  deleteScene(saved.id);
});

test('votos de encuesta y creación de efectos', () => {
  let state = setPoll(createLiveState(), 'Elige', 'A\nB');
  state.poll.visible = true;
  state = adjustPollVote(state, 0, 1);
  state = adjustPollVote(state, 0, 1);
  state = adjustPollVote(state, 1, -1);
  assert.equal(state.poll.options[0].votes, 2);
  assert.equal(state.poll.options[1].votes, 0);
  const fx = createEffect('explosion', { square: 'e4', duration: 500, intensity: 3 });
  assert.equal(fx.type, 'explosion');
  assert.equal(fx.square, 'e4');
  assert.equal(fx.duration, 500);
  assert.equal(createEffect('desconocido'), null);
});

test('parser de chat de Twitch extrae usuario, color y mensaje', () => {
  const bs = String.fromCharCode(92);
  const line = `@badges=;color=#FF0000;display-name=David${bs}sJ;mod=0 :david!david@david.tmi.twitch.tv PRIVMSG #canal :¡Jugada brillante!`;
  const parsed = parseTwitchLine(line);
  assert.equal(parsed.type, 'privmsg');
  assert.equal(parsed.channel, 'canal');
  assert.equal(parsed.user, 'David J');
  assert.equal(parsed.color, '#FF0000');
  assert.equal(parsed.message, '¡Jugada brillante!');
  assert.equal(parseTwitchLine('PING :tmi.twitch.tv').type, 'ping');
  assert.equal(parseTwitchLine('otra cosa').type, 'other');
});
