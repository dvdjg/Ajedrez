import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSpokenMove, buildResultSpeech, buildRivalIntro, buildTimeControlSpeech } from '../../src/core/tutorSpeech.js';
import { normalizeSpeechText } from '../../src/ui/speech.js';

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


test('el narrador no lee las aclaraciones entre paréntesis', () => {
  const spoken = normalizeSpeechText('Avanza el caballo a d7. Más sólida era dxe4 capturando el peón de e4 (+0,5).');
  assert.equal(spoken, 'Avanza el caballo a d7. Más sólida era dxe4 capturando el peón de e4.');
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
