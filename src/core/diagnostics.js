/**
 * @file src/core/diagnostics.js
 * @summary Registro local de diagnóstico: últimas acciones, errores, tareas lentas, memoria y cierres anormales.
 * @requires localStorage, performance y DOM opcionales.
 * @usedBy App, GameView, EngineClient, SettingsView y tests.
 */

const STORAGE_KEY = 'ajedrez.diagnostics.v1';
const MAX_EVENTS = 120;
const MAX_MEMORY = 80;
const MEMORY_INTERVAL_MS = 15000;
let state = null;
let initialized = false;
let memoryTimer = null;
let longTaskObserver = null;

function storage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function clip(value, max = 240) {
  return String(value ?? '').slice(0, max);
}

function sanitizeDetail(detail, depth = 0) {
  if (detail == null) return detail;
  if (typeof detail === 'string') return clip(detail);
  if (typeof detail === 'number' || typeof detail === 'boolean') return detail;
  if (detail instanceof Error) {
    return { message: clip(detail.message), name: detail.name, stack: clip(detail.stack, 500) };
  }
  if (depth >= 2) return clip(JSON.stringify(detail), 400);
  if (Array.isArray(detail)) return detail.slice(0, 8).map((item) => sanitizeDetail(item, depth + 1));
  if (typeof detail === 'object') {
    const out = {};
    for (const [key, value] of Object.entries(detail).slice(0, 20)) {
      out[key] = sanitizeDetail(value, depth + 1);
    }
    return out;
  }
  return clip(detail);
}

function loadState() {
  try {
    const raw = storage()?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function persist() {
  if (!state) return;
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
  }
}

function pushEvent(type, detail = {}) {
  if (!state) return;
  const event = { t: Date.now(), type: clip(type, 60), ...sanitizeDetail(detail) };
  state.events.push(event);
  if (state.events.length > MAX_EVENTS) state.events.splice(0, state.events.length - MAX_EVENTS);
  persist();
}

export function recordDiagnostic(type, detail = {}) {
  pushEvent(type, detail);
}

function sampleMemory(reason = 'interval') {
  if (!state) return;
  const memory = typeof performance !== 'undefined' ? performance.memory : null;
  if (!memory && typeof document === 'undefined') return;
  const sample = {
    t: Date.now(),
    reason,
    usedMB: memory ? Math.round((memory.usedJSHeapSize ?? 0) / 104857.6) / 10 : null,
    totalMB: memory ? Math.round((memory.totalJSHeapSize ?? 0) / 104857.6) / 10 : null,
    limitMB: memory ? Math.round((memory.jsHeapSizeLimit ?? 0) / 104857.6) / 10 : null,
    nodes: typeof document !== 'undefined' ? document.getElementsByTagName('*').length : null,
    visible: typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : null,
  };
  state.memory.push(sample);
  if (state.memory.length > MAX_MEMORY) state.memory.splice(0, state.memory.length - MAX_MEMORY);
  persist();
}

function markCleanClose() {
  if (!state || state.clean) return;
  state.clean = true;
  state.lastCleanAt = Date.now();
  pushEvent('pagehide', { clean: true });
}

export function initDiagnostics(context = {}) {
  if (initialized) return getDiagnosticsSnapshot();
  const saved = loadState();
  const abnormal = saved && saved.clean === false && saved.bootAt
    ? {
        bootAt: saved.bootAt,
        lastEventAt: saved.events?.at(-1)?.t ?? saved.bootAt,
        lastEventType: saved.events?.at(-1)?.type ?? '',
        version: saved.context?.version ?? '',
        memory: saved.memory?.at(-1) ?? null,
      }
    : null;
  state = {
    v: 1,
    bootAt: Date.now(),
    sessionId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    clean: false,
    context: sanitizeDetail(context),
    events: Array.isArray(saved?.events) ? saved.events.slice(-MAX_EVENTS) : [],
    memory: Array.isArray(saved?.memory) ? saved.memory.slice(-MAX_MEMORY) : [],
    previousUnclean: abnormal,
  };
  initialized = true;
  pushEvent('boot', { version: context.version ?? '', previousUnclean: Boolean(abnormal) });
  if (abnormal) {
    pushEvent('previous_session_abnormal', abnormal);
  }
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    window.addEventListener('pagehide', markCleanClose);
    window.addEventListener('beforeunload', markCleanClose);
    document.addEventListener('visibilitychange', () => {
      recordDiagnostic('visibility', { state: document.visibilityState });
      if (document.visibilityState === 'visible') sampleMemory('visible');
    });
    if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
      longTaskObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.duration >= 250) {
            recordDiagnostic('longtask', { ms: Math.round(entry.duration), name: entry.name || 'main' });
          }
        }
      });
      try {
        longTaskObserver.observe({ entryTypes: ['longtask'] });
      } catch {
      }
    }
    sampleMemory('boot');
    if (typeof setInterval === 'function') {
      memoryTimer = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') sampleMemory('interval');
      }, MEMORY_INTERVAL_MS);
    }
  }
  persist();
  return getDiagnosticsSnapshot();
}

export function getDiagnosticsSnapshot() {
  return state ? JSON.parse(JSON.stringify(state)) : null;
}

export function hasPreviousAbnormalDiagnostics() {
  return Boolean(state?.previousUnclean);
}

export function clearDiagnosticLog() {
  if (!state) return;
  state.events = [];
  state.memory = [];
  state.previousUnclean = null;
  persist();
}

export function buildDiagnosticsReport(snapshot = getDiagnosticsSnapshot()) {
  return JSON.stringify({
    schema: 1,
    generatedAt: new Date().toISOString(),
    ...(snapshot ?? {}),
  }, null, 2);
}

export function stopDiagnosticsForTests() {
  if (memoryTimer) clearInterval(memoryTimer);
  memoryTimer = null;
  try { longTaskObserver?.disconnect(); } catch {}
  longTaskObserver = null;
  state = null;
  initialized = false;
}

export { MAX_EVENTS, MAX_MEMORY };
