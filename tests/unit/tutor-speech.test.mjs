import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSpokenMove } from '../../src/core/tutorSpeech.js';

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
