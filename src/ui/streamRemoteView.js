/**
 * @file src/ui/streamRemoteView.js
 * @summary Mando remoto para el Modo emisión: efectos, herramientas, pasos fantasma y pánico desde otra pestaña o móvil.
 * @requires streamSync, streamStudio, StreamStage, i18n, util y DOM.
 * @usedBy App con ?remote=1.
 * @see docs/REFERENCIA_CODIGO.md y docs/ROADMAP_EMISION.md
 */

import { t } from '../core/i18n/index.js';
import { escapeHtml } from '../core/util.js';
import {
  STREAM_EFFECTS,
  STREAM_ROOM_KEY,
  STREAM_TOOLS,
  loadLiveState,
  readRoomFromInput,
} from '../core/streamStudio.js';
import { StreamSubscriber, sendStreamCommand } from '../core/streamSync.js';
import { icon } from './components.js';
import { StreamStage } from './streamStage.js';

function e(key) {
  return escapeHtml(t(key));
}

/** Arranca el mando remoto en una página mínima y lo conecta a la sala indicada. */
export function startStreamRemote(app, params = new URLSearchParams()) {
  document.documentElement.classList.add('stream-remote-html');
  document.body.classList.add('stream-page', 'stream-remote-page');
  const initialRoom = readRoomFromInput(params.get('room'))
    || readRoomFromInput((() => { try { return localStorage.getItem(STREAM_ROOM_KEY) ?? ''; } catch { return ''; } })())
    || '';
  const root = document.createElement('div');
  root.id = 'stream-remote-root';
  root.className = 'stream-remote-root';
  root.innerHTML = `
    <header class="stream-remote-head">
      <div>
        <span class="eyebrow">${e('stream.remoteEyebrow')}</span>
        <h1>${e('stream.remoteTitle')}</h1>
      </div>
      <span class="pill pill-soft" id="remote-status">${e('stream.remoteDisconnected')}</span>
    </header>
    <section class="stream-remote-room">
      <label for="remote-room">${e('stream.roomCode')}</label>
      <div class="stream-url-copy">
        <input type="text" id="remote-room" maxlength="24" value="${escapeHtml(initialRoom)}" placeholder="${e('stream.roomPlaceholder')}">
        <button class="btn btn-secondary btn-sm" type="button" id="remote-connect">${icon('refresh')}<span>${e('stream.remoteConnect')}</span></button>
      </div>
      <p class="field-help">${e('stream.remoteHelp')}</p>
    </section>
    <div class="stream-remote-preview" id="remote-preview"></div>
    <section class="stream-remote-section">
      <h2>${e('stream.effectsSection')}</h2>
      <div class="stream-effects-grid remote-effects">
        ${STREAM_EFFECTS.map((fx) => `<button class="stream-effect-btn" type="button" data-remote-effect="${fx.id}">${icon(fx.icon)}<span>${e(fx.labelKey)}</span></button>`).join('')}
      </div>
    </section>
    <section class="stream-remote-section">
      <h2>${e('stream.toolsLabel')}</h2>
      <div class="stream-remote-grid">
        ${STREAM_TOOLS.map((tool) => `<button class="btn btn-secondary btn-sm" type="button" data-remote-tool="${tool}">${e(`stream.tool${tool[0].toUpperCase()}${tool.slice(1)}`)}</button>`).join('')}
      </div>
    </section>
    <section class="stream-remote-section">
      <h2>${e('stream.ghostSection')}</h2>
      <div class="stream-remote-grid">
        <button class="btn btn-secondary btn-sm" type="button" data-remote-command="ghost-prev">${icon('chevron-left')}<span>${e('stream.ghostPrev')}</span></button>
        <button class="btn btn-secondary btn-sm" type="button" data-remote-command="ghost-next">${e('stream.ghostNext')}${icon('chevron-right')}</button>
        <button class="btn btn-ghost btn-sm" type="button" data-remote-command="ghost-clear">${icon('refresh')}<span>${e('stream.ghostReset')}</span></button>
      </div>
    </section>
    <section class="stream-remote-section">
      <h2>${e('stream.remoteQuick')}</h2>
      <div class="stream-remote-grid">
        <button class="btn btn-ghost btn-sm" type="button" data-remote-command="undo">${icon('undo')}<span>${e('stream.undo')}</span></button>
        <button class="btn btn-ghost btn-sm" type="button" data-remote-command="redo">${icon('redo')}<span>${e('stream.redo')}</span></button>
        <button class="btn btn-ghost btn-sm" type="button" data-remote-command="flip">${icon('flip')}<span>${e('stream.flip')}</span></button>
        <button class="btn btn-ghost btn-sm" type="button" data-remote-command="clear">${icon('trash')}<span>${e('stream.clearMarks')}</span></button>
        <button class="btn btn-danger btn-sm" type="button" data-remote-command="toggle-hide">${icon('eye')}<span>${e('stream.remotePanic')}</span></button>
      </div>
    </section>
    <p class="stream-remote-feedback" id="remote-feedback" role="status"></p>
  `;
  document.body.append(root);

  const statusEl = root.querySelector('#remote-status');
  const roomInput = root.querySelector('#remote-room');
  const feedbackEl = root.querySelector('#remote-feedback');
  const previewHost = root.querySelector('#remote-preview');
  const preview = new StreamStage(previewHost, { state: loadLiveState(), mode: 'remote' });
  let room = initialRoom;
  let subscriber = null;
  let lastEffectId = null;

  function setStatus(text, state = 'idle') {
    statusEl.textContent = text;
    statusEl.dataset.state = state;
  }

  function setRoom(nextRoom) {
    const clean = readRoomFromInput(nextRoom);
    if (!clean) {
      setStatus(t('stream.remoteInvalidRoom'), 'error');
      return;
    }
    room = clean;
    roomInput.value = clean;
    const url = new URL(location.href);
    url.searchParams.set('room', clean);
    history.replaceState(null, '', url);
    startSubscriber();
  }

  function startSubscriber() {
    subscriber?.stop();
    subscriber = null;
    if (!room) {
      setStatus(t('stream.remoteDisconnected'), 'idle');
      return;
    }
    setStatus(t('stream.remoteConnecting'), 'idle');
    subscriber = new StreamSubscriber({
      room,
      onState: (state, meta) => {
        preview.setState(state);
        setStatus(t('stream.remoteConnected'), 'connected');
        if (state.effect?.id && state.effect.id !== lastEffectId) {
          lastEffectId = state.effect.id;
          if (!meta?.initial) preview.playEffect(state.effect);
        } else if (state.effect?.id) {
          lastEffectId = state.effect.id;
        }
      },
      onStatus: (status) => {
        if (status?.state === 'connected') setStatus(t('stream.remoteConnected'), 'connected');
        else if (status?.state === 'local') setStatus(t('stream.remoteLocal'), 'local');
      },
    });
    subscriber.start();
  }

  async function send(command) {
    if (!room) {
      setStatus(t('stream.remoteInvalidRoom'), 'error');
      return;
    }
    const sent = await sendStreamCommand(room, command);
    if (sent) {
      feedbackEl.textContent = t('stream.remoteSent', { action: command.type });
      setTimeout(() => { if (feedbackEl.textContent) feedbackEl.textContent = ''; }, 1400);
    }
  }

  root.addEventListener('click', (event) => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.id === 'remote-connect') {
      setRoom(roomInput.value);
      return;
    }
    if (target.dataset.remoteEffect) {
      send({ type: 'effect', effectType: target.dataset.remoteEffect });
      return;
    }
    if (target.dataset.remoteTool) {
      root.querySelectorAll('[data-remote-tool]').forEach((button) => button.classList.toggle('is-active', button === target));
      send({ type: 'tool', tool: target.dataset.remoteTool });
      return;
    }
    if (target.dataset.remoteCommand) send({ type: target.dataset.remoteCommand });
  }, { capture: true });

  if (!room) {
    setStatus(t('stream.remoteDisconnected'), 'idle');
  } else {
    startSubscriber();
  }

  window.addEventListener('pagehide', () => {
    subscriber?.stop();
    preview.destroy();
  }, { once: true });

  return { preview, send };
}
