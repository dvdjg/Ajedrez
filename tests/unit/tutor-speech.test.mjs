import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSpokenMove, buildStudyMoveSpeech, buildGameIntro, buildResultSpeech, buildRivalIntro, buildTimeControlSpeech } from '../../src/core/tutorSpeech.js';
import { describeMove } from '../../src/core/coach.js';
import { normalizeSpeechText, SpeechPlayer, WebSpeechProvider } from '../../src/ui/speech.js';
import { PiperProvider, splitSpeechChunks } from '../../src/ui/piper.js';
import { TUTOR_SPEECH_PHRASES } from '../../src/core/tutorSpeechPhrases.js';

test('amenazas y debilidades se orientan según quién mueve', () => {
  const tutor = buildSpokenMove({
    san: 'Nf6', isPlayer: false, neutral: false,
    coachText: 'Amenaza el caballo en e4. Debilidad: el caballo en c3 queda sin defensa suficiente.',
  });
  assert.match(tutor, /amenaza tu caballo en e4/);
  assert.match(tutor, /Debilidad: mi caballo en c3/);
  const player = buildSpokenMove({ san: 'Nf6', isPlayer: true, coachText: 'Amenaza la dama en d8.' });
  assert.match(player, /amenaza su dama en d8/);
  const online = buildSpokenMove({ san: 'Nf6', neutral: true, coachText: 'Amenaza el caballo en e4.' });
  assert.match(online, /amenaza el caballo en e4/);
  assert.doesNotMatch(online, /amenazas|amenazo/);
});

test('jugada propia arriesgada usa posesivo del que mueve', () => {
  const tutor = buildSpokenMove({
    san: 'Nc3', isPlayer: false,
    coachText: 'Es arriesgada: el caballo en c3 queda expuesta.',
  });
  assert.match(tutor, /Es arriesgada: mi caballo en c3 queda expuesta\./);
});


test('Aprender canta siempre la jugada y su color antes del comentario natural', () => {
  const pawn = buildStudyMoveSpeech({ san: 'e4', color: 'w', coachText: 'Ocupa el centro con el peón de e4.' });
  assert.match(pawn, /^Juegan las blancas: Peón a e4\./);
  assert.match(pawn, /El peón ocupa el centro y abre líneas para las piezas\./);
  assert.doesNotMatch(pawn, /peón de e4/);
  assert.match(buildStudyMoveSpeech({ san: 'exd5' }), /^Peón captura en d5\.$/);
  assert.match(buildStudyMoveSpeech({ san: 'Nf3' }), /^Caballo a f3\.$/);
  assert.match(buildStudyMoveSpeech({ san: 'O-O' }), /^Enrocar corto\.$/);
  assert.match(buildStudyMoveSpeech({ san: 'Nf3', color: 'w', coachText: 'Desarrolla el caballo a f3, una casilla natural que apunta al centro.' }), /^Juegan las blancas: Caballo a f3\. El caballo queda en una casilla natural que apunta al centro\.$/);
  const continued = buildStudyMoveSpeech({ color: 'b', omitMove: true, coachText: 'Ocupa el centro con el peón de e5.' });
  assert.match(continued, /^Juegan las negras\. El peón ocupa el centro/);
  const duplicated = buildStudyMoveSpeech({ san: 'a6', color: 'b', coachText: 'Amenaza el alfil en b5. Avanza el peón a a6. Amenaza el alfil de b5.' });
  assert.match(duplicated, /^Juegan las negras: Peón a a6\./);
  assert.equal((duplicated.match(/amenaza el alfil/gi) ?? []).length, 1);
  assert.doesNotMatch(duplicated, /avanza el peón a a6/i);
  assert.equal(buildStudyMoveSpeech({ san: '', coachText: 'Sin jugadas.' }), 'Sin jugadas.');
});

test('flags de chess.js como string no rompen la narración (jaque mate final)', async () => {
  const { Chess } = await import('../../vendor/chessjs/chess.js');
  const chess = new Chess();
  const moves = 'e4 e5 Bc4 Nf6 Nc3 c6 Nf3 b5 Bb3 Qc7 d3 a5 Bg5 a4 Bxf6 gxf6 Bxf7+ Ke7 Bh5 a3 Nh4 Qa5 Qb1 axb2 Qxb2 Na6 O-O Nc5 Nf5+ Ke6 d4 Qa3 Nxb5 Qa5 c4 Nd3 d5+ cxd5 cxd5#'.split(' ');
  let last;
  for (const san of moves) last = chess.move(san);
  assert.equal(chess.isCheckmate(), true);
  assert.equal(typeof last.flags, 'string');
  assert.doesNotThrow(() => buildSpokenMove({
    san: last.san, isPlayer: true, move: last, quality: { key: 'best' }, coachText: 'Es jaque mate.',
  }));
});


test('el narrador ampliado no añade coletillas genéricas sin contenido', () => {
  const spoken = buildSpokenMove({
    san: 'e4',
    isPlayer: true,
    commentaryLevel: 'extended',
    coachText: 'Toma el centro y abre líneas para las piezas.',
  });
  assert.doesNotMatch(spoken, /mirar un poco|profundizar un poco|detalles de la posición/i);
  assert.match(spoken, /Toma el centro/);
});

test('el narrador no lee las aclaraciones entre paréntesis', () => {
  const spoken = normalizeSpeechText('Avanza el caballo a d7. Más sólida era dxe4 capturando el peón de e4 (+0,5).');
  assert.equal(spoken, 'Avanza el caballo a d7. Más sólida era dxe4 capturando el peón de, e4.');
  assert.equal(normalizeSpeechText('Jugada sólida (mejor que la anterior) y activa.'), 'Jugada sólida y activa.');
});

test('el narrador comenta el final y felicita al ganador sin felicitarse a sí mismo', () => {
  const win = buildResultSpeech({ result: { over: true, winner: 'w', reason: 'checkmate' }, playerColor: 'w' });
  const loss = buildResultSpeech({ result: { over: true, winner: 'b', reason: 'checkmate' }, playerColor: 'w' });
  const stalemate = buildResultSpeech({ result: { over: true, winner: null, reason: 'stalemate' }, playerColor: 'w' });
  assert.match(win, /Enhorabuena/);
  assert.match(win, /jaque mate/);
  assert.doesNotMatch(loss, /Enhorabuena/);
  assert.match(loss, /esta vez gano yo/);
  assert.match(stalemate, /Rey ahogado/);
  assert.match(stalemate, /tablas/);
});
test('el narrador anuncia el ritmo de juego al iniciar la partida', () => {
  assert.match(buildTimeControlSpeech({ id: 'none', label: '∞', initial: null, increment: 0 }), /sin límite/);
  const blitz = buildTimeControlSpeech({ id: '3-2', label: '3 + 2', initial: 180, increment: 2 });
  assert.match(blitz, /Blitz/);
  assert.match(blitz, /3 \+ 2/);
  const intro = buildRivalIntro({
    tutorId: 'balanced', rivalId: 'standard', levelId: 'intermedio',
    timeControl: { id: '10-0', label: '10 + 0', initial: 600, increment: 0 },
  });
  assert.match(intro, /^El ritmo de juego es Rápida: 10 \+ 0\./);
  assert.match(intro, /Voy a ser tu tutor/);
});

test('el narrador solo pausa ante una casilla si la letra anterior coincide con la de la casilla', () => {
  assert.equal(normalizeSpeechText('El peón de e4 es pasado.'), 'El peón de, e4 es pasado.');
  assert.equal(normalizeSpeechText('Lleva el peón a a4.'), 'Lleva el peón a, a4.');
  assert.equal(normalizeSpeechText('Lleva el peón a e4.'), 'Lleva el peón a e4.');
  assert.equal(normalizeSpeechText('Desarrolla el caballo a d7 y captura dxe4.'), 'Desarrolla el caballo a d7 y captura dxe4.');
  assert.equal(normalizeSpeechText('Casilla e4, peón de e4.'), 'Casilla e4, peón de, e4.');
});

test('el narrador presenta tipo de partida, modalidad, color, rival, nivel y ritmo al iniciar', () => {
  const tutorial = buildGameIntro({
    mode: 'tutorial', playerColor: 'w', tutorId: 'balanced', rivalId: 'standard', levelId: 'intermedio',
    timeControl: { id: '3-2', label: '3 + 2', initial: 180, increment: 2 },
  });
  assert.match(tutorial, /^Vamos a jugar una partida de ajedrez estándar\./);
  assert.match(tutorial, /Modalidad: con tutor\. Jugarás con las blancas\./);
  assert.match(tutorial, /Voy a ser tu tutor: Equilibrado\./);
  assert.match(tutorial, /Tu rival será Stockfish clásico\./);
  assert.match(tutorial, /Nivel: Intermedio\./);
  assert.match(tutorial, /El ritmo de juego es Blitz: 3 \+ 2\./);
  assert.match(tutorial, /Te iré comentando las jugadas\.$/);
  const motor = buildGameIntro({
    mode: 'engine', playerColor: 'w', rivalId: 'standard', levelId: 'intermedio',
    timeControl: { id: '5-0', label: '5 + 0', initial: 300, increment: 0 },
  });
  assert.match(motor, /Modalidad: contra el motor\. Jugarás con las blancas\./);
  assert.match(motor, /Tu rival será Stockfish clásico\./);
  assert.doesNotMatch(motor, /Voy a ser tu tutor/);
  const custom = buildGameIntro({
    mode: 'engine', playerColor: 'b', rivalId: 'bruto',
    timeControl: { id: 'none', label: '∞', initial: null, increment: 0 }, customStart: true,
  });
  assert.match(custom, /^Vas a jugar una partida de ajedrez desde una posición personalizada\./);
  assert.match(custom, /Modalidad: contra un rival humano simulado\. Jugarás con las negras\./);
  assert.match(custom, /Te enfrentarás a El Bruto\./);
  assert.match(custom, /El ritmo de juego es sin límite\./);
  const chess960Normal = buildGameIntro({
    mode: 'engine', playerColor: 'w', rivalId: 'standard', levelId: 'intermedio', chess960: true,
  });
  assert.match(chess960Normal, /^Vas a jugar una partida de Chess960, el ajedrez aleatorio de Fischer/);
  assert.match(chess960Normal, /Modalidad: contra el motor\. Jugarás con las blancas\./);
  assert.doesNotMatch(chess960Normal, /enroque|g1 o c1/);
  const chess960Extended = buildGameIntro({
    mode: 'engine', playerColor: 'w', rivalId: 'standard', levelId: 'intermedio', chess960: true, commentaryLevel: 'extended',
  });
  assert.match(chess960Extended, /partida de Chess960/);
  assert.match(chess960Extended, /enroque/);
  assert.match(chess960Extended, /rey a g1 o c1 y la torre a f1 o d1/);
});

test('la explicación no nombra otra jugada mejor cuando mueve el rival, pero sí cuando mueve el jugador', async () => {
  const { Chess } = await import('../../vendor/chessjs/chess.js');
  const chess = new Chess();
  const fenBefore = chess.fen();
  const played = chess.move('e4');
  const beforeAnalysis = { bestSan: 'd4', scoreWhiteCp: 20 };
  const quality = { key: 'mistake', bestSan: 'd4', cpLoss: 150 };
  const common = {
    move: played, fenBefore, fenAfter: chess.fen(), ply: 0, quality, beforeAnalysis,
    opening: null, commentaryLevel: 'normal',
  };
  const human = describeMove({ ...common, playerColor: 'w' });
  assert.match(human, /Más sólida era d4/);
  const rival = describeMove({ ...common, playerColor: 'b' });
  assert.doesNotMatch(rival, /Más sólida era|Stockfish prefería|\bd4\b/);
});

test('la voz omite la alternativa tentadora cuando mueve el rival', () => {
  const beforeAnalysis = {
    bestSan: 'Nf3',
    lines: [
      { scoreWhiteCp: 100, pvSan: ['Nf3', 'd5'] },
      { scoreWhiteCp: 0, pvSan: ['d4', 'd5'] },
    ],
  };
  const common = {
    san: 'e4', move: { color: 'w', san: 'e4', flags: [], piece: 'p' }, quality: null,
    commentaryLevel: 'extended', beforeAnalysis, coachText: '',
  };
  const human = buildSpokenMove({ ...common, isPlayer: true });
  assert.match(human, /Parece buena idea|A primera vista/);
  const rival = buildSpokenMove({ ...common, isPlayer: false });
  assert.doesNotMatch(rival, /Parece buena idea|A primera vista/);
});

test('la voz neuronal divide textos largos en fragmentos breves para encadenar la síntesis', () => {
  const long = `${'Primera frase de prueba. '.repeat(3)}${'Una cláusula bastante larga con varias palabras para obligar a partir por espacios, '.repeat(3)}y el final.`;
  const chunks = splitSpeechChunks(long, 90);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length <= 90));
  assert.equal(chunks.join(' ').replace(/\s+/g, ' '), long.replace(/\s+/g, ' ').trim());
  assert.deepEqual(splitSpeechChunks('Texto corto.', 90), ['Texto corto.']);
  assert.deepEqual(splitSpeechChunks('   ', 90), []);
});

test('la voz neuronal separa la primera frase para empezar antes y agrupa el resto', () => {
  const text = 'Juegan las blancas: Peón a e4. Ocupa el centro con el peón de e4. Stockfish confirma la idea.';
  const chunks = splitSpeechChunks(text, 150);
  assert.equal(chunks[0], 'Juegan las blancas: Peón a e4.');
  assert.equal(chunks.length, 2);
  assert.equal(chunks[1], 'Ocupa el centro con el peón de e4. Stockfish confirma la idea.');
  assert.equal(chunks.join(' '), text);
  const longFirst = 'Primera frase deliberadamente larga para comprobar que se respeta el límite de caracteres sin mezclarla con la siguiente. Segunda frase.';
  const parts = splitSpeechChunks(longFirst, 60);
  assert.equal(parts[0], 'Primera frase deliberadamente larga para comprobar que se');
  assert.ok(parts.every((chunk) => chunk.length <= 60));
  assert.equal(parts.join(' '), longFirst);
});

test('PiperProvider encola todas las frases antes de empezar a reproducir la primera', async () => {
  const provider = Object.create(PiperProvider.prototype);
  provider.generation = 0;
  provider.volume = 1;
  provider.loading = new Set();
  provider.loaded = new Set();
  provider.ended = true;
  provider.onStart = null;
  provider.cancel = () => {};
  provider.finishSpeaking = () => { provider.finished = true; };
  const events = [];
  const requests = [];
  provider.requestChunk = (text) => {
    events.push(`request:${text}`);
    return new Promise((resolve) => { requests.push({ text, resolve }); });
  };
  provider.startChunk = async (wav, volume, generation, meta) => {
    events.push(`play:${meta.text}`);
    return { started: true, done: Promise.resolve(true), stop() {} };
  };
  const promise = provider.speak('Primera frase. Segunda frase. Tercera frase.', {
    language: 'es',
    voiceId: 'es_ES-davefx-medium',
  });
  assert.deepEqual(events, [
    'request:Primera frase.',
    'request:Segunda frase. Tercera frase.',
  ]);
  requests[1].resolve([2]);
  requests[0].resolve([1]);
  await promise;
  assert.deepEqual(events, [
    'request:Primera frase.',
    'request:Segunda frase. Tercera frase.',
    'play:Primera frase.',
    'play:Segunda frase. Tercera frase.',
  ]);
  assert.equal(provider.finished, true);
});

test('PiperProvider conserva el volumen actualizado en los fragmentos siguientes', async () => {
  const provider = Object.create(PiperProvider.prototype);
  Object.assign(provider, {
    generation: 0,
    counter: 0,
    pending: new Map(),
    loaded: new Set(),
    loading: new Set(),
    ended: true,
    volume: 1,
    playbackVolume: 1,
    worker: { postMessage() {} },
    source: null,
    analyser: null,
    gainNode: null,
    chunkDone: null,
    amplitudeFrame: null,
    audioContext: null,
    onStatus: null,
    onStart: null,
    onEnd: null,
    onAmplitude: null,
  });
  const played = [];
  let firstStarted;
  const firstStartedPromise = new Promise((resolve) => { firstStarted = resolve; });
  let releaseFirst;
  provider.requestChunk = () => Promise.resolve(new ArrayBuffer(4));
  provider.startChunk = async (wav, volume, generation, meta) => {
    played.push({ text: meta.text, volume });
    if (played.length === 1) {
      firstStarted();
      return { started: true, done: new Promise((resolve) => { releaseFirst = resolve; }), stop() {} };
    }
    return { started: true, done: Promise.resolve(true), stop() {} };
  };
  const speaking = provider.speak('Primera frase. Segunda frase.', {
    language: 'es',
    voiceId: 'es_ES-davefx-medium',
  });
  await firstStartedPromise;
  assert.equal(played[0].volume, 1);
  provider.gainNode = { gain: { value: 1 } };
  provider.setVolume(0.35);
  assert.equal(provider.gainNode.gain.value, 0.35);
  releaseFirst();
  assert.equal(await speaking, true);
  assert.equal(played.length, 2);
  assert.deepEqual(played, [
    { text: 'Primera frase.', volume: 1 },
    { text: 'Segunda frase.', volume: 0.35 },
  ]);
});

class FakeUtterance {
  constructor(text) {
    this.text = text;
    FakeUtterance.created.push(this);
  }
}
FakeUtterance.created = [];

function installFakeSynth() {
  FakeUtterance.created = [];
  const spoken = [];
  const events = { cancels: 0 };
  const synth = {
    speaking: false,
    paused: false,
    getVoices: () => [{ voiceURI: 'es-local', name: 'Español', lang: 'es-ES', localService: true }],
    addEventListener() {},
    cancel() {
      events.cancels += 1;
      this.speaking = false;
    },
    resume() {
      this.paused = false;
      return Promise.resolve();
    },
    speak(utterance) {
      spoken.push(utterance.text);
      this.speaking = true;
    },
  };
  const previousWindow = globalThis.window;
  const previousUtterance = globalThis.SpeechSynthesisUtterance;
  const previousDocument = globalThis.document;
  globalThis.window = { speechSynthesis: synth, SpeechSynthesisUtterance: FakeUtterance };
  globalThis.SpeechSynthesisUtterance = FakeUtterance;
  if (previousDocument === undefined) globalThis.document = { querySelector: () => null };
  return {
    synth,
    spoken,
    events,
    restore() {
      if (previousWindow === undefined) delete globalThis.window;
      else globalThis.window = previousWindow;
      if (previousUtterance === undefined) delete globalThis.SpeechSynthesisUtterance;
      else globalThis.SpeechSynthesisUtterance = previousUtterance;
      if (previousDocument === undefined) delete globalThis.document;
      else globalThis.document = previousDocument;
    },
  };
}

test('SpeechPlayer.setEnabled solo cancela al desactivar una voz que estaba activa', () => {
  const player = Object.create(SpeechPlayer.prototype);
  player.enabled = false;
  let cancels = 0;
  player.cancel = () => { cancels += 1; };
  player.setEnabled(false);
  assert.equal(cancels, 0);
  player.setEnabled(true);
  assert.equal(cancels, 0);
  player.setEnabled(true);
  assert.equal(cancels, 0);
  player.setEnabled(false);
  assert.equal(cancels, 1);
});

test('WebSpeechProvider encadena jugadas rápidas solo con la última y aísla eventos viejos', async () => {
  const fake = installFakeSynth();
  try {
    const provider = new WebSpeechProvider();
    const ends = [];
    provider.onEnd = (completed) => ends.push(completed);
    assert.equal(provider.speak('Primera jugada.', { language: 'es' }), true);
    assert.equal(provider.speak('Segunda jugada.', { language: 'es' }), true);
    assert.deepEqual(ends, [false]);
    await new Promise((resolve) => setTimeout(resolve, 90));
    assert.deepEqual(fake.spoken, ['Segunda jugada.']);
    const [first, second] = FakeUtterance.created;
    first.onstart?.();
    assert.equal(provider.speaking, false);
    first.onend?.();
    assert.deepEqual(ends, [false]);
    second.onstart?.();
    assert.equal(provider.speaking, true);
    second.onend?.();
    assert.deepEqual(ends, [false, true]);
    assert.equal(provider.speaking, false);
    assert.equal(provider.active, false);
  } finally {
    fake.restore();
  }
});

test('WebSpeechProvider no se queda colgado si falla antes de empezar y acepta la siguiente', async () => {
  const fake = installFakeSynth();
  try {
    const provider = new WebSpeechProvider();
    const ends = [];
    provider.onEnd = (completed) => ends.push(completed);
    provider.speak('Locución fallida.', { language: 'es' });
    await new Promise((resolve) => setTimeout(resolve, 60));
    const failed = FakeUtterance.created.at(-1);
    failed.onerror?.({ error: 'synthesis-failed' });
    assert.deepEqual(ends, [false]);
    assert.equal(provider.active, false);
    assert.equal(provider.speak('Locución recuperada.', { language: 'es' }), true);
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.deepEqual(fake.spoken, ['Locución fallida.', 'Locución recuperada.']);
    const recovered = FakeUtterance.created.at(-1);
    recovered.onstart?.();
    recovered.onend?.();
    assert.deepEqual(ends, [false, true]);
    assert.equal(provider.active, false);
  } finally {
    fake.restore();
  }
});

test('PiperProvider cancela la locución anterior y reproduce solo la última', async () => {
  const provider = Object.create(PiperProvider.prototype);
  Object.assign(provider, {
    generation: 0,
    counter: 0,
    pending: new Map(),
    loaded: new Set(),
    loading: new Set(),
    ended: true,
    volume: 1,
    worker: { postMessage() {} },
    source: null,
    analyser: null,
    gainNode: null,
    chunkDone: null,
    amplitudeFrame: null,
    audioContext: null,
    onStart: null,
    onEnd: null,
    onAmplitude: null,
  });
  const controls = [];
  const played = [];
  provider.requestChunk = (text) => {
    const id = ++provider.counter;
    const promise = new Promise((resolve, reject) => {
      provider.pending.set(id, { resolve, reject, voiceId: 'x' });
      controls.push({ id, text, resolve });
    });
    return promise.then((result) => (result && result.wav ? result.wav : false));
  };
  provider.startChunk = async (wav, volume, generation, meta) => {
    played.push(meta.text);
    return { started: true, done: Promise.resolve(true), stop() {} };
  };
  const first = provider.speak('Primera frase.', { language: 'es', voiceId: 'es_ES-davefx-medium' });
  const second = provider.speak('Segunda frase.', { language: 'es', voiceId: 'es_ES-davefx-medium' });
  assert.equal(controls.length, 2);
  controls[1].resolve({ wav: new ArrayBuffer(4) });
  assert.equal(await first, false);
  assert.equal(await second, true);
  assert.deepEqual(played, ['Segunda frase.']);
});

test('PiperProvider reinicia el Worker caído y rechaza pendientes para recuperarse', async () => {
  const provider = Object.create(PiperProvider.prototype);
  Object.assign(provider, {
    pending: new Map(),
    loaded: new Set(['es_ES-davefx-medium']),
    loading: new Set(['es_ES-davefx-medium']),
    source: null,
    chunkDone: null,
    ended: false,
    onEnd: null,
  });
  let terminated = 0;
  let rejected = null;
  let ended = null;
  provider.worker = { terminate() { terminated += 1; } };
  provider.onEnd = (completed) => { ended = completed; };
  provider.pending.set(1, { reject: (error) => { rejected = error; } });
  provider.handleWorkerFailure(new Error('Worker caído'));
  assert.equal(provider.worker, null);
  assert.equal(terminated, 1);
  assert.equal(provider.loaded.size, 0);
  assert.equal(provider.loading.size, 0);
  assert.equal(provider.pending.size, 0);
  assert.match(rejected?.message ?? '', /Worker caído/);
  assert.equal(ended, false);
});

test('SpeechPlayer resuelve como cancelada una locución reemplazada y completa la última', async () => {
  const fake = installFakeSynth();
  try {
    const player = new SpeechPlayer();
    assert.equal(player.resolveEngine('es'), 'web');
    const first = player.speak('Primera locución.', { language: 'es' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = player.speak('Segunda locución.', { language: 'es' });
    assert.equal(await first, false);
    await new Promise((resolve) => setTimeout(resolve, 80));
    const latest = FakeUtterance.created.at(-1);
    assert.equal(latest.text, 'Segunda locución.');
    latest.onstart?.();
    latest.onend?.();
    assert.equal(await second, true);
  } finally {
    fake.restore();
  }
});

test('las frases del tutor en español no dejan coletillas sueltas como «fíjate bien»', () => {
  const phrases = TUTOR_SPEECH_PHRASES.es;
  for (const value of [...phrases.reply, ...phrases.special]) {
    assert.doesNotMatch(value, /fíjate bien/i);
  }
  assert.match(phrases.reply.join(' '), /contesto con \{move\}/);
  assert.ok(phrases.special.includes('Hay un detalle importante que comentar.'));
});

test('la narración neutral o del rival no especula con jugadas aún no realizadas', () => {
  const beforeAnalysis = {
    bestSan: 'd4',
    lines: [
      { scoreWhiteCp: 20, pvSan: ['d4', 'd5'] },
      { scoreWhiteCp: -80, pvSan: ['Nf3', 'e5'] },
    ],
  };
  const move = { color: 'w', san: 'e4' };
  const neutral = buildSpokenMove({
    san: 'e4',
    move,
    neutral: true,
    isPlayer: true,
    commentaryLevel: 'extended',
    beforeAnalysis,
    quality: { key: 'good' },
    coachText: '',
  });
  assert.doesNotMatch(neutral, /Parece buena idea|A primera vista|Nf3|e5|d4/i);
  const rival = buildSpokenMove({
    san: 'e4',
    move,
    isPlayer: false,
    commentaryLevel: 'extended',
    beforeAnalysis,
    quality: { key: 'good' },
    coachText: '',
  });
  assert.doesNotMatch(rival, /Parece buena idea|A primera vista|Nf3|e5|d4/i);
  const neutralCoach = describeMove({
    move: { ...move, from: 'e2', to: 'e4', piece: 'p', flags: [] },
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    ply: 0,
    quality: { key: 'mistake' },
    beforeAnalysis,
    playerColor: null,
    neutral: true,
    commentaryLevel: 'normal',
  });
  assert.doesNotMatch(neutralCoach, /Stockfish prefería|Más sólida era|Antes de mover|Completa el desarrollo/i);
});

test('el narrador no anuncia respuestas del motor ni amenazas en jugadas de apertura', () => {
  const es = TUTOR_SPEECH_PHRASES.es;
  assert.ok(es.tutor.every((phrase) => !/responder/i.test(phrase)));
  assert.ok(es.player.length && es.reply.length);
  for (let index = 0; index < 12; index += 1) {
    const spoken = buildSpokenMove({ san: 'e4', isPlayer: false, previousSan: null, coachText: '' });
    assert.doesNotMatch(spoken, /Voy a responder/i);
  }
});
