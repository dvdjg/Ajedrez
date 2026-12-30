import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_EVENTS,
  buildDiagnosticsReport,
  clearDiagnosticLog,
  getDiagnosticsSnapshot,
  hasPreviousAbnormalDiagnostics,
  initDiagnostics,
  recordDiagnostic,
  stopDiagnosticsForTests,
} from '../../src/core/diagnostics.js';

const KEY = 'ajedrez.diagnostics.v1';

function installEnv(initial = {}) {
  const store = new Map(Object.entries(initial));
  const localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  const listeners = {};
  const win = {
    localStorage,
    addEventListener: (name, fn) => {
      (listeners[name] ??= []).push(fn);
    },
  };
  const doc = {
    visibilityState: 'visible',
    addEventListener() {},
    getElementsByTagName: () => ({ length: 120 }),
  };
  const previous = {
    localStorage: globalThis.localStorage,
    window: globalThis.window,
    document: globalThis.document,
  };
  globalThis.localStorage = localStorage;
  globalThis.window = win;
  globalThis.document = doc;
  return {
    store,
    fire: (name) => (listeners[name] ?? []).forEach((fn) => fn()),
    restore() {
      stopDiagnosticsForTests();
      if (previous.localStorage === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = previous.localStorage;
      if (previous.window === undefined) delete globalThis.window;
      else globalThis.window = previous.window;
      if (previous.document === undefined) delete globalThis.document;
      else globalThis.document = previous.document;
    },
  };
}

test('diagnostics records events, truncates details and keeps a bounded log', (t) => {
  const env = installEnv();
  t.after(() => env.restore());
  initDiagnostics({ version: '1.49.10', language: 'es' });
  recordDiagnostic('screen', { name: 'game' });
  for (let index = 0; index < 150; index += 1) {
    recordDiagnostic('move', { san: 'e4', index, long: 'x'.repeat(500) });
  }
  const snapshot = getDiagnosticsSnapshot();
  assert.equal(snapshot.events.length, MAX_EVENTS);
  assert.equal(snapshot.events.at(-1).long.length, 240);
  assert.equal(snapshot.context.version, '1.49.10');
  assert.equal(JSON.parse(env.store.get(KEY)).events.length, MAX_EVENTS);
});

test('diagnostics flags an abnormal previous session and clears it on demand', (t) => {
  const env = installEnv({
    [KEY]: JSON.stringify({
      v: 1,
      bootAt: 1000,
      clean: false,
      context: { version: '1.38.3' },
      events: [{ t: 2000, type: 'game_over' }],
      memory: [{ t: 2500, usedMB: 910.5, reason: 'interval' }],
    }),
  });
  t.after(() => env.restore());
  initDiagnostics({ version: '1.49.10' });
  assert.equal(hasPreviousAbnormalDiagnostics(), true);
  const snapshot = getDiagnosticsSnapshot();
  assert.equal(snapshot.previousUnclean.version, '1.38.3');
  assert.equal(snapshot.previousUnclean.memory.usedMB, 910.5);
  const report = JSON.parse(buildDiagnosticsReport());
  assert.equal(report.schema, 1);
  assert.equal(report.previousUnclean.lastEventType, 'game_over');

  clearDiagnosticLog();
  const cleared = getDiagnosticsSnapshot();
  assert.equal(cleared.events.length, 0);
  assert.equal(cleared.memory.length, 0);
  assert.equal(cleared.previousUnclean, null);
});

test('diagnostics marks a clean pagehide and does not report it as abnormal', (t) => {
  const env = installEnv();
  t.after(() => env.restore());
  initDiagnostics({ version: '1.49.10' });
  env.fire('pagehide');
  const saved = JSON.parse(env.store.get(KEY));
  assert.equal(saved.clean, true);
  assert.equal(typeof saved.lastCleanAt, 'number');
  stopDiagnosticsForTests();
  initDiagnostics({ version: '1.49.10' });
  assert.equal(hasPreviousAbnormalDiagnostics(), false);
});
