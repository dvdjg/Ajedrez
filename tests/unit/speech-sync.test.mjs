import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSpeechText } from '../../src/ui/speech.js';
import { createSpeechSync, findSpeechCueIndices } from '../../src/ui/speechSync.js';

test('sincronización de voz: localiza las jugadas en el texto normalizado que lee el motor', () => {
  const text = 'Con las negras, Peón a a6. Después, las blancas con Alfil a a4.';
  const normalized = normalizeSpeechText(text).toLowerCase();
  const indices = findSpeechCueIndices(text, ['Peón a a6', 'Alfil a a4']);
  assert.equal(indices.length, 2);
  assert.equal(indices[0], normalized.indexOf(normalizeSpeechText('Peón a a6').toLowerCase()));
  assert.equal(indices[1], normalized.indexOf(normalizeSpeechText('Alfil a a4').toLowerCase()));
  assert.equal(normalized.slice(indices[0]).startsWith('peón a, a6'), true);
});

test('sincronización de voz: la animación espera al límite de palabra de la jugada', async () => {
  let callbacks = null;
  let finishSpeech = null;
  const app = {
    speak: (text, options) => {
      callbacks = options;
      return new Promise((resolve) => { finishSpeech = resolve; });
    },
  };
  const sync = createSpeechSync(app, 'Juegan las blancas: Peón a e4.', { enabled: true, wait: () => Promise.resolve() });
  const target = findSpeechCueIndices('Juegan las blancas: Peón a e4.', ['Peón a e4'])[0];
  let settled = false;
  const cue = sync.waitForCue(target, { fallbackDelay: 160 }).then(() => { settled = true; });
  callbacks.onStart();
  await Promise.resolve();
  assert.equal(settled, false);
  callbacks.onBoundary({ charIndex: 0 });
  await Promise.resolve();
  assert.equal(settled, false);
  callbacks.onBoundary({ charIndex: target });
  await cue;
  assert.equal(settled, true);
  finishSpeech(true);
});
