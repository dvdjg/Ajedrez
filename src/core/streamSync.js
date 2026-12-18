/**
 * @file src/core/streamSync.js
 * @summary Sincronización en vivo del Modo emisión: Worker/D1 con respaldo BroadcastChannel + localStorage.
 * @requires fetch, BroadcastChannel/localStorage opcionales y resolveHubBase.
 * @usedBy StreamView, BroadcastView, RemoteView y tests.
 * @see docs/REFERENCIA_CODIGO.md y docs/ROADMAP_EMISION.md
 */

import { resolveHubBase } from './hub.js';
import {
  STREAM_CHANNEL,
  STREAM_EVENT_KEY,
  loadLiveState,
  normalizeLiveState,
  readRoomFromInput,
} from './streamStudio.js';

const POLL_STATE_MS = 420;
const POLL_COMMAND_MS = 420;

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function streamApiUrl(room, suffix = '') {
  const clean = readRoomFromInput(room);
  if (!clean) return '';
  const base = resolveHubBase();
  if (!base) return '';
  return `${base}/api/stream/${encodeURIComponent(clean)}${suffix}`;
}

function postStreamEvent(message) {
  const payload = { ...message, eventId: uid('evt'), at: Date.now() };
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(STREAM_CHANNEL);
      channel.postMessage(payload);
      channel.close();
    }
  } catch {}
  try {
    localStorage.setItem(STREAM_EVENT_KEY, JSON.stringify(payload));
  } catch {}
  return payload;
}

function subscribeStreamEvents(handler) {
  const cleanups = [];
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(STREAM_CHANNEL);
      channel.onmessage = (event) => handler?.(event.data);
      cleanups.push(() => {
        try { channel.close(); } catch {}
      });
    } catch {}
  }
  if (typeof window !== 'undefined') {
    const onStorage = (event) => {
      if (event.key !== STREAM_EVENT_KEY || !event.newValue) return;
      try {
        handler?.(JSON.parse(event.newValue));
      } catch {}
    };
    window.addEventListener('storage', onStorage);
    cleanups.push(() => window.removeEventListener('storage', onStorage));
  }
  return () => {
    for (const cleanup of cleanups) cleanup();
  };
}

async function fetchJson(url, options = {}, timeout = 1500) {
  if (!url || typeof fetch !== 'function') throw new Error('sync-unavailable');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { ...options, cache: 'no-store', signal: controller.signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || `HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/** Publica el estado y escucha los comandos del mando remoto mientras el Modo emisión está abierto. */
export class StreamPublisher {
  constructor({ room, onCommand = null, onStatus = null } = {}) {
    this.room = readRoomFromInput(room);
    this.onCommand = onCommand;
    this.onStatus = onStatus;
    this.running = false;
    this.started = false;
    this.commandTimer = null;
    this.unsubscribe = null;
    this.pendingState = null;
    this.pushing = false;
    this.seenCommands = new Set();
    this.lastCommandId = '';
    this.handleLocalEvent = (event) => {
      if (!event || event.room !== this.room) return;
      if (event.type === 'command' && event.command) this.receiveCommand(event.command, 'local');
    };
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.unsubscribe = subscribeStreamEvents(this.handleLocalEvent);
    this.pollCommands();
  }

  stop() {
    this.running = false;
    clearTimeout(this.commandTimer);
    this.commandTimer = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.onStatus?.({ state: 'idle', mode: 'local' });
  }

  publish(state) {
    const normalized = normalizeLiveState(state);
    this.pendingState = normalized;
    try { localStorage.setItem('ajedrez.stream.live.v1', JSON.stringify(normalized)); } catch {}
    postStreamEvent({ type: 'state', room: this.room, state: normalized });
    if (!this.pushing) this.flushPublish();
    return normalized;
  }

  async flushPublish() {
    this.pushing = true;
    try {
      while (this.pendingState && this.room) {
        const state = this.pendingState;
        this.pendingState = null;
        const url = streamApiUrl(this.room);
        if (!url) break;
        try {
          await fetchJson(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ state }),
          }, 2000);
          this.onStatus?.({ state: 'connected', mode: 'cloud' });
        } catch {
          this.onStatus?.({ state: 'local', mode: 'local' });
        }
      }
    } finally {
      this.pushing = false;
    }
  }

  receiveCommand(command, source = 'poll') {
    if (!command?.id || this.seenCommands.has(command.id)) return;
    this.seenCommands.add(command.id);
    if (this.seenCommands.size > 80) {
      const oldest = this.seenCommands.values().next().value;
      this.seenCommands.delete(oldest);
    }
    this.lastCommandId = command.id;
    if (Date.now() - (Number(command.at) || Date.now()) > 12000) return;
    this.onCommand?.(command, source);
  }

  async pollCommands() {
    if (!this.running) return;
    if (!this.started) this.started = true;
    const url = streamApiUrl(this.room, '/command');
    if (url) {
      try {
        const data = await fetchJson(url, { method: 'GET' }, 1300);
        if (data?.command) this.receiveCommand(data.command, 'poll');
        if (!this.lastCommandId && data?.lastCommandId) this.lastCommandId = data.lastCommandId;
        this.onStatus?.({ state: 'connected', mode: 'cloud' });
      } catch (error) {
        if (error?.status && error.status !== 404) this.onStatus?.({ state: 'local', mode: 'local' });
        else if (!error?.status) this.onStatus?.({ state: 'local', mode: 'local' });
      }
    } else {
      this.onStatus?.({ state: 'local', mode: 'local' });
    }
    if (this.running) this.commandTimer = setTimeout(() => this.pollCommands(), POLL_COMMAND_MS);
  }
}

/** Recibe el estado en vivo para OBS o una segunda ventana. */
export class StreamSubscriber {
  constructor({ room, onState = null, onStatus = null } = {}) {
    this.room = readRoomFromInput(room);
    this.onState = onState;
    this.onStatus = onStatus;
    this.running = false;
    this.timer = null;
    this.unsubscribe = null;
    this.firstRemote = true;
    this.lastSignature = '';
    this.handleLocalEvent = (event) => {
      if (!event || event.room !== this.room) return;
      if (event.type === 'state' && event.state) {
        try {
          this.onState?.(normalizeLiveState(event.state), { initial: false, source: 'local' });
        } catch {}
      }
    };
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.unsubscribe = subscribeStreamEvents(this.handleLocalEvent);
    if (this.room) {
      this.pollState();
    } else {
      try {
        this.onState?.(loadLiveState(), { initial: true, source: 'local' });
      } catch {}
    }
  }

  stop() {
    this.running = false;
    clearTimeout(this.timer);
    this.timer = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  async pollState() {
    if (!this.running) return;
    const url = streamApiUrl(this.room);
    if (url) {
      try {
        const data = await fetchJson(url, { method: 'GET' }, 1300);
        if (data?.state) {
          const state = normalizeLiveState(data.state);
          const initial = this.firstRemote;
          this.firstRemote = false;
          this.onStatus?.({ state: 'connected', mode: 'cloud' });
          this.onState?.(state, { initial, source: 'cloud' });
        }
      } catch (error) {
        if (!error?.status) this.onStatus?.({ state: 'local', mode: 'local' });
      }
    }
    if (this.running) this.timer = setTimeout(() => this.pollState(), POLL_STATE_MS);
  }
}

/** Envía un comando desde el mando remoto; usa HTTP y respaldo local. */
export async function sendStreamCommand(room, command) {
  const clean = readRoomFromInput(room);
  const full = { ...(command ?? {}), id: command?.id ?? uid('cmd'), at: command?.at ?? Date.now() };
  if (clean) postStreamEvent({ type: 'command', room: clean, command: full });
  const url = streamApiUrl(clean, '/command');
  if (url) {
    try {
      await fetchJson(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: full }),
      }, 1800);
    } catch {}
  }
  return full;
}

/** Envía un estado estático o una orden rápida desde una segunda ventana sin abrir el Modo emisión. */
export function publishStreamEvent(room, event) {
  const clean = readRoomFromInput(room);
  if (!clean || !event) return null;
  return postStreamEvent({ ...event, room: clean });
}
