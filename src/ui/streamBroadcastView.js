/**
 * @file src/ui/streamBroadcastView.js
 * @summary Fuente de emisión para OBS: escena limpia a pantalla completa con estado en vivo y chat de Twitch.
 * @requires StreamStage, StreamSubscriber, streamStudio, twitchChat y DOM.
 * @usedBy App con ?broadcast=1.
 * @see docs/REFERENCIA_CODIGO.md y docs/ROADMAP_EMISION.md
 */

import { t } from '../core/i18n/index.js';
import {
  decodeSceneParam,
  loadLiveState,
  readRoomFromInput,
} from '../core/streamStudio.js';
import { StreamSubscriber } from '../core/streamSync.js';
import { TwitchChatReader } from '../core/twitchChat.js';
import { StreamStage } from './streamStage.js';

/** Inicia la fuente de emisión en modo solo lectura para OBS Browser Source o segunda ventana. */
export function startStreamBroadcast(app, params = new URLSearchParams()) {
  document.documentElement.classList.add('stream-broadcast-html');
  document.body.classList.add('stream-page', 'stream-broadcast-page');
  const existing = document.getElementById('stream-broadcast-root');
  existing?.remove();
  const root = document.createElement('div');
  root.id = 'stream-broadcast-root';
  root.className = 'stream-broadcast-root';
  const host = document.createElement('div');
  host.className = 'stream-broadcast-host';
  root.append(host);
  document.body.append(root);

  const staticScene = decodeSceneParam(params.get('scene'));
  const room = readRoomFromInput(params.get('room'));
  const initial = staticScene || loadLiveState();
  const stage = new StreamStage(host, { state: initial, mode: 'broadcast' });
  stage.setWaiting(Boolean(room && !staticScene), t('stream.waiting'));

  let lastEffectId = initial.effect?.id ?? '';
  let subscriber = null;
  let chatChannel = '';
  const chatReader = new TwitchChatReader({
    onMessage: (message) => {
      stage.setChatStatus('');
      stage.addChatMessage(message);
    },
    onStatus: (status) => {
      if (status === 'connecting' && stage.currentState?.chat?.enabled) stage.setChatStatus('connecting');
      else if (status === 'connected') stage.setChatStatus('');
    },
  });

  function syncChat(state) {
    const enabled = Boolean(state.chat?.enabled && state.chat?.channel);
    if (!enabled) {
      if (chatChannel) {
        chatReader.disconnect();
        chatChannel = '';
      }
      stage.updateChatVisibility();
      return;
    }
    if (state.chat.channel !== chatChannel) {
      chatReader.setChannel(state.chat.channel);
      chatChannel = state.chat.channel;
    }
    chatReader.setKeepAlive(true);
    stage.updateChatVisibility();
  }

  function applyState(state, meta = {}) {
    stage.setState(state);
    stage.setWaiting(false);
    if (state.effect?.id && state.effect.id !== lastEffectId) {
      lastEffectId = state.effect.id;
      if (!meta.initial && !state.overlayHidden) stage.playEffect(state.effect);
    } else if (state.effect?.id) {
      lastEffectId = state.effect.id;
    }
    syncChat(state);
  }

  if (!staticScene) {
    subscriber = new StreamSubscriber({
      room,
      onState: applyState,
      onStatus: (status) => {
        stage.root.dataset.sync = status?.state || 'idle';
      },
    });
    subscriber.start();
  } else {
    syncChat(initial);
  }

  window.addEventListener('pagehide', () => {
    subscriber?.stop();
    chatReader.disconnect();
  }, { once: true });

  return {
    stage,
    subscriber,
    chatReader,
    destroy() {
      subscriber?.stop();
      chatReader.disconnect();
      stage.destroy();
      root.remove();
      document.body.classList.remove('stream-page', 'stream-broadcast-page');
      document.documentElement.classList.remove('stream-broadcast-html');
    },
  };
}
