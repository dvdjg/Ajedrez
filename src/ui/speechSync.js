/**
 * @file src/ui/speechSync.js
 * @summary Sincroniza la animación del tablero con los límites de palabra de la voz (Web Speech y Piper).
 * @requires speech.js (normalizeSpeechText).
 * @usedBy LessonsView y CatalogView.
 */

import { normalizeSpeechText } from './speech.js';

/** Devuelve los índices de carácter (en el texto normalizado) donde empieza cada frase de jugada. */
export function findSpeechCueIndices(text, phrases = []) {
  const source = normalizeSpeechText(text).toLowerCase();
  let from = 0;
  return (phrases ?? []).map((phrase) => {
    const needle = normalizeSpeechText(phrase).toLowerCase();
    if (!needle) return null;
    const index = source.indexOf(needle, from);
    if (index < 0) return null;
    from = index + needle.length;
    return index;
  });
}

/**
 * Lanza la locución y expone esperas por posición del texto. Si el motor no emite
 * límites de palabra, estima el instante según los caracteres hasta la jugada.
 */
export function createSpeechSync(app, text, { enabled = true, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), speakOptions = {}, onStart = null } = {}) {
  const state = { started: false, finished: false, boundarySeen: false, lastBoundary: -1, result: null };
  const startWaiters = new Set();
  const checkWaiters = new Set();
  const notifyCheck = () => {
    for (const waiter of [...checkWaiters]) waiter.check();
  };
  const handleStart = () => {
    if (state.started) return;
    state.started = true;
    onStart?.();
    for (const waiter of [...startWaiters]) waiter.start();
    startWaiters.clear();
  };
  const onBoundary = (event) => {
    const index = Number(event?.charIndex);
    if (!Number.isFinite(index)) return;
    state.boundarySeen = true;
    if (index > state.lastBoundary) {
      state.lastBoundary = index;
      notifyCheck();
    }
  };

  let speechPromise;
  if (!enabled) {
    speechPromise = Promise.resolve(false);
  } else {
    try {
      speechPromise = Promise.resolve(app.speak(text, { silent: true, ...speakOptions, onStart: handleStart, onBoundary })).catch(() => false);
    } catch {
      speechPromise = Promise.resolve(false);
    }
    speechPromise.then((result) => {
      state.finished = true;
      state.result = result;
      notifyCheck();
    });
  }

  const waitForCue = (charIndex, { fallbackDelay = 160, charsPerSecond = 14 } = {}) => {
    if (!enabled) return Promise.resolve(wait(fallbackDelay));
    const target = Number.isFinite(charIndex) ? Math.max(0, charIndex) : 0;
    if (state.lastBoundary >= target) return Promise.resolve(true);
    return new Promise((resolve) => {
      if (state.finished) {
        if (state.started && state.lastBoundary >= target) return resolve(true);
        Promise.resolve(wait(fallbackDelay)).then(() => resolve(true));
        return;
      }
      let done = false;
      let fallbackScheduled = false;
      let noStartId = null;
      const timers = new Set();
      const addTimer = (fn, ms) => {
        const id = setTimeout(() => {
          timers.delete(id);
          fn();
        }, ms);
        timers.add(id);
        return id;
      };
      const clearTimer = (id) => {
        if (id == null) return;
        clearTimeout(id);
        timers.delete(id);
      };
      const finish = () => {
        if (done) return;
        done = true;
        for (const id of timers) clearTimeout(id);
        timers.clear();
        startWaiters.delete(waiter);
        checkWaiters.delete(waiter);
        resolve(true);
      };
      const estimated = Math.max(0, Math.round((target / Math.max(1, charsPerSecond)) * 1000));
      const waiter = {
        start: () => {
          if (done) return;
          clearTimer(noStartId);
          if (target <= 0) {
            addTimer(finish, 40);
          } else {
            addTimer(() => {
              if (done || state.boundarySeen) return;
              const remaining = Math.max(80, estimated - 350);
              addTimer(() => {
                if (!state.boundarySeen) finish();
              }, remaining);
            }, 350);
          }
          addTimer(finish, Math.max(3500, estimated * 2 + 1200));
        },
        check: () => {
          if (done) return;
          if (state.finished) {
            clearTimer(noStartId);
            if (state.started) finish();
            else if (!fallbackScheduled) {
              fallbackScheduled = true;
              Promise.resolve(wait(fallbackDelay)).then(() => finish());
            }
            return;
          }
          if (state.lastBoundary >= target) finish();
        },
      };
      if (state.started) waiter.start();
      else noStartId = addTimer(finish, 5000);
      checkWaiters.add(waiter);
      if (!state.started) startWaiters.add(waiter);
    });
  };

  return { speech: speechPromise, waitForCue, state };
}
