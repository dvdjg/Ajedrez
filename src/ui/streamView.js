/**
 * @file src/ui/streamView.js
 * @summary Modo emisión: pizarra de anotaciones, jugadas fantasma, efectos, escenas, encuestas, chat y exportación.
 * @requires StreamStage, streamStudio, streamSync, streamExport, twitchChat, settings, i18n y componentes.
 * @usedBy App.
 * @see docs/REFERENCIA_CODIGO.md y docs/ROADMAP_EMISION.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { t } from '../core/i18n/index.js';
import { getSettings, getBoardTheme } from '../core/settings.js';
import { activeStartFen } from '../core/startPositions.js';
import { copyText, escapeHtml } from '../core/util.js';
import {
  EFFECT_DURATIONS,
  EFFECT_INTENSITIES,
  STREAM_COLORS,
  STREAM_EFFECTS,
  addArrow,
  addShape,
  adjustPollVote,
  appendGhostMove,
  annotationSnapshot,
  buildStreamUrl,
  clearAnnotations,
  clearGhost,
  createEffect,
  displayFen,
  effectDefinition,
  encodeSceneParam,
  eraseAnnotationsAt,
  loadLiveState,
  loadScenes,
  loadStreamPrefs,
  loadStreamRoom,
  resetPollVotes,
  restoreAnnotationSnapshot,
  saveLiveState,
  saveScene,
  saveStreamPrefs,
  deleteScene,
  sceneToState,
  setGhostIndex,
  setPoll,
  normalizeLiveState,
  STREAM_ASPECTS,
  STREAM_BACKGROUNDS,
} from '../core/streamStudio.js';
import { StreamPublisher } from '../core/streamSync.js';
import { TwitchChatReader } from '../core/twitchChat.js';
import { icon, showToast, confirmDialog } from './components.js';
import { StreamStage } from './streamStage.js';
import { exportScenePng, exportSceneWebM } from './streamExport.js';

const WIDTHS = { thin: 0.06, medium: 0.095, thick: 0.14 };

function e(key) {
  return escapeHtml(t(key));
}

/** Vista de dirección del Modo emisión. */
export class StreamView {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('screen-stream');
    // Compatibilidad con HTML antiguo cacheado junto a un JS nuevo: crear el contenedor si falta.
    if (!this.root) {
      this.root = document.createElement('section');
      this.root.id = 'screen-stream';
      this.root.className = 'screen';
      (document.getElementById('screens') ?? document.body).append(this.root);
    }
    this.state = loadLiveState();
    this.prefs = loadStreamPrefs();
    this.room = loadStreamRoom();
    this.scenes = loadScenes();
    this.publisher = null;
    this.chatReader = null;
    this.stage = null;
    this.abort = null;
    this.tool = 'arrow';
    this.color = STREAM_COLORS[0];
    this.width = 'medium';
    this.pendingSquare = null;
    this.ghostSelected = null;
    this.targetSquare = 'e4';
    this.history = [];
    this.redoStack = [];
    this.effectTimer = null;
    this.exporting = false;
    this.active = false;
    this.connectionStatus = { state: 'idle' };
    this.buildShell();
  }

  template() {
    const tools = [
      ['arrow', 'arrow', 'stream.toolArrow'],
      ['line', 'line', 'stream.toolLine'],
      ['circle', 'circle', 'stream.toolCircle'],
      ['box', 'box', 'stream.toolBox'],
      ['text', 'text', 'stream.toolText'],
      ['eraser', 'eraser', 'stream.toolEraser'],
      ['ghost', 'ghost', 'stream.toolGhost'],
    ];
    const toolButtons = tools.map(([id, , key]) => `
      <button class="stream-tool-btn" type="button" data-stream-tool="${id}" title="${e(key)}">
        <span class="stream-tool-glyph stream-glyph-${id}"></span><span>${e(key)}</span>
      </button>
    `).join('');
    const effectButtons = STREAM_EFFECTS.map((fx, index) => `
      <button class="stream-effect-btn" type="button" data-stream-effect="${fx.id}" title="${e(fx.labelKey)} (${index + 1})">
        ${icon(fx.icon)}<span>${e(fx.labelKey)}</span><kbd>${index + 1}</kbd>
      </button>
    `).join('');
    const colorButtons = STREAM_COLORS.map((color) => `
      <button class="stream-color-btn" type="button" data-stream-color="${color}" aria-label="${color}" style="--swatch:${color}"></button>
    `).join('');
    const aspectOptions = STREAM_ASPECTS.map((id) => `<option value="${id}">${e(`stream.aspect_${id.replace(':', 'x')}`)}</option>`).join('');
    const backgroundOptions = STREAM_BACKGROUNDS.map((id) => `<option value="${id}">${e(`stream.background_${id}`)}</option>`).join('');
    return `
      <div class="screen-head stream-head">
        <button class="icon-btn" type="button" id="stream-back" aria-label="${e('common.back')}" data-i18n-aria="common.back" hidden>${icon('arrow-left')}</button>
        <div class="screen-head-title">
          <div class="badge-row">
            <span class="pill">${icon('video')}${e('stream.eyebrow')}</span>
            <span class="pill pill-soft" id="stream-connection-pill">${e('stream.statusLocal')}</span>
          </div>
          <h1>${e('stream.title')}</h1>
          <p>${e('stream.subtitle')}</p>
        </div>
        <div class="head-actions">
          <button class="btn btn-ghost btn-sm" type="button" id="stream-open-broadcast">${icon('external')}<span>${e('stream.openBroadcast')}</span></button>
          <button class="btn btn-secondary btn-sm" type="button" id="stream-copy-obs">${icon('copy')}<span>${e('stream.copyObs')}</span></button>
        </div>
      </div>
      <div class="stream-layout">
        <div class="stream-main">
          <div class="stream-preview-wrap">
            <div id="stream-preview" class="stream-preview"></div>
            <p class="field-help stream-help">${e('stream.canvasHelp')}</p>
          </div>
          <div class="stream-toolbar-card">
            <div class="stream-toolbar-row">
              <div class="stream-tools" role="toolbar" aria-label="${e('stream.toolsLabel')}">${toolButtons}</div>
              <div class="stream-history-actions">
                <button class="btn btn-ghost btn-sm" type="button" id="stream-undo" title="${e('stream.undo')}">${icon('undo')}<span>${e('stream.undo')}</span></button>
                <button class="btn btn-ghost btn-sm" type="button" id="stream-redo" title="${e('stream.redo')}">${icon('redo')}<span>${e('stream.redo')}</span></button>
                <button class="btn btn-ghost btn-sm" type="button" id="stream-clear">${icon('trash')}<span>${e('stream.clearMarks')}</span></button>
                <button class="btn btn-ghost btn-sm" type="button" id="stream-hide">${icon('eye')}<span id="stream-hide-label">${e('stream.hideOverlay')}</span></button>
              </div>
            </div>
            <div class="stream-toolbar-row stream-toolbar-options">
              <div class="stream-color-group" role="group" aria-label="${e('stream.colorLabel')}">${colorButtons}</div>
              <label class="stream-inline-field"><span>${e('stream.widthLabel')}</span>
                <select id="stream-width">
                  <option value="thin">${e('stream.widthThin')}</option>
                  <option value="medium">${e('stream.widthMedium')}</option>
                  <option value="thick">${e('stream.widthThick')}</option>
                </select>
              </label>
              <label class="stream-inline-field stream-text-field"><span>${e('stream.textLabel')}</span>
                <input type="text" id="stream-text-value" maxlength="60" placeholder="${e('stream.textPlaceholder')}">
              </label>
              <span class="stream-target-chip" id="stream-target-label"></span>
            </div>
            <div class="stream-ghost-bar">
              <span class="stream-ghost-label" id="stream-ghost-label"></span>
              <div class="stream-ghost-actions">
                <button class="btn btn-ghost btn-sm" type="button" id="stream-ghost-prev" title="${e('stream.ghostPrev')}">${icon('chevron-left')}<span>${e('stream.ghostPrev')}</span></button>
                <button class="btn btn-ghost btn-sm" type="button" id="stream-ghost-next" title="${e('stream.ghostNext')}">${e('stream.ghostNext')}${icon('chevron-right')}</button>
                <button class="btn btn-ghost btn-sm" type="button" id="stream-ghost-reset">${icon('refresh')}<span>${e('stream.ghostReset')}</span></button>
              </div>
            </div>
          </div>
        </div>
        <aside class="stream-side-panel">
          <section class="card stream-panel-card">
            <h2>${icon('broadcast')}${e('stream.positionSection')}</h2>
            <p class="field-help">${e('stream.positionHelp')}</p>
            <div class="stream-button-row">
              <button class="btn btn-secondary btn-sm" type="button" id="stream-take-current">${icon('target')}<span>${e('stream.takeCurrent')}</span></button>
              <button class="btn btn-ghost btn-sm" type="button" id="stream-flip">${icon('flip')}<span>${e('stream.flip')}</span></button>
            </div>
            <code class="stream-fen" id="stream-current-fen"></code>
          </section>
          <section class="card stream-panel-card">
            <h2>${icon('sparkles')}${e('stream.effectsSection')}</h2>
            <p class="field-help">${e('stream.effectsHelp')}</p>
            <div class="stream-effects-grid" id="stream-effects-grid">${effectButtons}</div>
            <div class="stream-inline-grid">
              <label class="stream-inline-field"><span>${e('stream.durationLabel')}</span>
                <select id="stream-effect-duration">
                  <option value="short">${e('stream.durationShort')}</option>
                  <option value="normal">${e('stream.durationNormal')}</option>
                  <option value="long">${e('stream.durationLong')}</option>
                </select>
              </label>
              <label class="stream-inline-field"><span>${e('stream.intensityLabel')}</span>
                <select id="stream-effect-intensity">
                  <option value="soft">${e('stream.intensitySoft')}</option>
                  <option value="normal">${e('stream.intensityNormal')}</option>
                  <option value="strong">${e('stream.intensityStrong')}</option>
                </select>
              </label>
            </div>
            <label class="toggle-row stream-toggle-row"><span><strong>${e('stream.effectSound')}</strong></span><input type="checkbox" id="stream-effect-sound"><span class="switch"></span></label>
          </section>
          <section class="card stream-panel-card">
            <h2>${icon('settings')}${e('stream.stageSection')}</h2>
            <div class="stream-inline-grid">
              <label class="stream-inline-field"><span>${e('stream.aspectLabel')}</span><select id="stream-aspect">${aspectOptions}</select></label>
              <label class="stream-inline-field"><span>${e('stream.backgroundLabel')}</span><select id="stream-background">${backgroundOptions}</select></label>
            </div>
            <label class="stream-field"><span>${e('stream.titleLabel')}</span><input type="text" id="stream-stage-title" maxlength="80" placeholder="${e('stream.defaultTitle')}"></label>
            <label class="stream-field"><span>${e('stream.captionLabel')}</span><input type="text" id="stream-caption" maxlength="180" placeholder="${e('stream.captionPlaceholder')}"></label>
            <div class="stream-inline-grid">
              <label class="stream-inline-field stream-color-input"><span>${e('stream.accentLabel')}</span><input type="color" id="stream-accent" value="#e3c56b"></label>
              <label class="stream-inline-field"><span>${e('stream.logoLabel')}</span><input type="file" id="stream-logo-file" accept="image/*"></label>
            </div>
            <div class="stream-button-row">
              <button class="btn btn-ghost btn-sm" type="button" id="stream-logo-remove">${e('stream.logoRemove')}</button>
            </div>
            <div class="stream-checkbox-row">
              <label class="stream-check"><input type="checkbox" id="stream-show-brand"><span>${e('stream.showBrand')}</span></label>
              <label class="stream-check"><input type="checkbox" id="stream-show-coords"><span>${e('stream.showCoords')}</span></label>
            </div>
          </section>
          <section class="card stream-panel-card">
            <h2>${icon('poll')}${e('stream.pollSection')}</h2>
            <label class="stream-field"><span>${e('stream.pollQuestion')}</span><input type="text" id="stream-poll-question" maxlength="140" placeholder="${e('stream.pollQuestionPlaceholder')}"></label>
            <label class="stream-field"><span>${e('stream.pollOptions')}</span><textarea id="stream-poll-options" rows="3" maxlength="300" placeholder="${e('stream.pollOptionsPlaceholder')}"></textarea></label>
            <div class="stream-button-row">
              <button class="btn btn-secondary btn-sm" type="button" id="stream-poll-apply">${icon('check')}<span>${e('stream.pollApply')}</span></button>
              <button class="btn btn-ghost btn-sm" type="button" id="stream-poll-reset">${icon('refresh')}<span>${e('stream.pollReset')}</span></button>
            </div>
            <label class="toggle-row stream-toggle-row"><span><strong>${e('stream.pollVisible')}</strong></span><input type="checkbox" id="stream-poll-visible"><span class="switch"></span></label>
            <div class="stream-poll-controls" id="stream-poll-controls"></div>
          </section>
          <section class="card stream-panel-card">
            <h2>${icon('message')}${e('stream.chatSection')}</h2>
            <p class="field-help">${e('stream.chatHelp')}</p>
            <label class="toggle-row stream-toggle-row"><span><strong>${e('stream.chatEnabled')}</strong></span><input type="checkbox" id="stream-chat-enabled"><span class="switch"></span></label>
            <label class="stream-field"><span>${e('stream.chatChannel')}</span><input type="text" id="stream-chat-channel" maxlength="40" placeholder="${e('stream.chatChannelPlaceholder')}"></label>
          </section>
          <section class="card stream-panel-card">
            <h2>${icon('link')}${e('stream.roomSection')}</h2>
            <p class="field-help">${e('stream.roomHelp')}</p>
            <div class="stream-url-row"><span>${e('stream.roomCode')}</span><code id="stream-room-code"></code></div>
            <label class="stream-field"><span>${e('stream.obsUrl')}</span><div class="stream-url-copy"><input type="text" id="stream-obs-url" readonly><button class="btn btn-ghost btn-sm" type="button" data-copy-target="stream-obs-url">${icon('copy')}</button></div></label>
            <label class="stream-field"><span>${e('stream.remoteUrl')}</span><div class="stream-url-copy"><input type="text" id="stream-remote-url" readonly><button class="btn btn-ghost btn-sm" type="button" data-copy-target="stream-remote-url">${icon('copy')}</button></div></label>
            <div class="stream-button-row">
              <a class="btn btn-ghost btn-sm" id="stream-open-remote" target="_blank" rel="noopener">${icon('external')}<span>${e('stream.openRemote')}</span></a>
              <button class="btn btn-ghost btn-sm" type="button" id="stream-share-scene">${icon('share')}<span>${e('stream.shareScene')}</span></button>
              <button class="btn btn-ghost btn-sm" type="button" id="stream-narrate">${icon('volume')}<span>${e('stream.narrate')}</span></button>
            </div>
          </section>
          <section class="card stream-panel-card">
            <h2>${icon('layers')}${e('stream.scenesSection')}</h2>
            <div class="stream-scene-save">
              <input type="text" id="stream-scene-name" maxlength="60" placeholder="${e('stream.sceneNamePlaceholder')}">
              <button class="btn btn-primary btn-sm" type="button" id="stream-scene-save">${icon('save')}<span>${e('stream.saveScene')}</span></button>
            </div>
            <div class="stream-scene-list" id="stream-scene-list"></div>
          </section>
          <section class="card stream-panel-card">
            <h2>${icon('download')}${e('stream.exportSection')}</h2>
            <p class="field-help">${e('stream.exportHelp')}</p>
            <div class="stream-button-row">
              <button class="btn btn-secondary btn-sm" type="button" id="stream-export-png">${icon('download')}<span>${e('stream.exportPng')}</span></button>
              <button class="btn btn-secondary btn-sm" type="button" id="stream-export-webm">${icon('video')}<span>${e('stream.exportWebm')}</span></button>
            </div>
            <p class="field-help stream-shortcuts">${e('stream.shortcutsHelp')}</p>
          </section>
        </aside>
      </div>
    `;
  }

  buildShell() {
    this.abort?.abort();
    this.abort = new AbortController();
    this.stage?.destroy();
    this.root.innerHTML = this.template();
    this.cacheElements();
    this.stage = new StreamStage(this.preview, { state: this.syncBoardAppearance(this.state), mode: 'studio' });
    this.stage.board.root.addEventListener('click', (event) => this.onBoardClick(event), { signal: this.abort.signal });
    this.bindEvents();
    this.renderAllUi();
  }

  cacheElements() {
    this.preview = this.root.querySelector('#stream-preview');
    this.connectionPill = this.root.querySelector('#stream-connection-pill');
    this.targetLabel = this.root.querySelector('#stream-target-label');
    this.ghostLabel = this.root.querySelector('#stream-ghost-label');
    this.ghostPrev = this.root.querySelector('#stream-ghost-prev');
    this.ghostNext = this.root.querySelector('#stream-ghost-next');
    this.ghostReset = this.root.querySelector('#stream-ghost-reset');
    this.hideLabel = this.root.querySelector('#stream-hide-label');
    this.pollControls = this.root.querySelector('#stream-poll-controls');
    this.sceneList = this.root.querySelector('#stream-scene-list');
    this.currentFenEl = this.root.querySelector('#stream-current-fen');
    this.liveFenEl = null;
  }

  bindEvents() {
    const signal = this.abort.signal;
    const root = this.root;
    root.addEventListener('click', (event) => this.handleClick(event), { signal });
    root.addEventListener('change', (event) => this.handleChange(event), { signal });
    root.addEventListener('input', (event) => this.handleInput(event), { signal });
  }

  handleClick(event) {
    const target = event.target.closest('button, a');
    if (!target || !this.root.contains(target)) return;
    const tool = target.dataset.streamTool;
    if (tool) { this.setTool(tool); return; }
    const effect = target.dataset.streamEffect;
    if (effect) { this.triggerEffect(effect); return; }
    const color = target.dataset.streamColor;
    if (color) { this.color = color; this.updateToolUi(); return; }
    const vote = target.dataset.pollVote;
    if (vote != null) {
      this.pushHistory();
      const delta = Number(target.dataset.pollDelta) || 1;
      this.updateState(adjustPollVote(this.state, Number(vote), delta));
      return;
    }
    const sceneLoad = target.dataset.sceneLoad;
    if (sceneLoad) { this.loadScene(sceneLoad); return; }
    const sceneDelete = target.dataset.sceneDelete;
    if (sceneDelete) { this.removeScene(sceneDelete); return; }
    const copyTarget = target.dataset.copyTarget;
    if (copyTarget) {
      const input = this.root.querySelector(`#${copyTarget}`);
      copyText(input?.value ?? '').then(() => showToast(t('stream.copied'), 'success', 1800));
      return;
    }
    switch (target.id) {
      case 'stream-back':
        this.app.navigateBack();
        break;
      case 'stream-open-broadcast':
        window.open(this.broadcastUrl(), '_blank', 'noopener');
        break;
      case 'stream-copy-obs':
        copyText(this.broadcastUrl()).then(() => showToast(t('stream.obsCopied'), 'success', 1800));
        break;
      case 'stream-undo': this.undo(); break;
      case 'stream-redo': this.redo(); break;
      case 'stream-clear': this.clearMarks(); break;
      case 'stream-hide': this.toggleHide(); break;
      case 'stream-take-current': this.takeCurrentPosition(); break;
      case 'stream-flip': this.flip(); break;
      case 'stream-ghost-prev': this.stepGhost(-1); break;
      case 'stream-ghost-next': this.stepGhost(1); break;
      case 'stream-ghost-reset': this.clearGhostSequence(); break;
      case 'stream-logo-remove': this.removeLogo(); break;
      case 'stream-poll-apply': this.applyPoll(); break;
      case 'stream-poll-reset': this.pushHistory(); this.updateState(resetPollVotes(this.state)); this.renderPollControls(); break;
      case 'stream-scene-save': this.saveCurrentScene(); break;
      case 'stream-share-scene': this.copySceneLink(); break;
      case 'stream-narrate': this.narrateScene(); break;
      case 'stream-export-png': this.runExport('png'); break;
      case 'stream-export-webm': this.runExport('webm'); break;
      default: break;
    }
  }

  handleInput(event) {
    const el = event.target;
    if (!el?.id) return;
    if (el.id === 'stream-stage-title') this.updateStageField({ title: el.value });
    else if (el.id === 'stream-caption') this.updateStageField({ caption: el.value });
    else if (el.id === 'stream-accent') this.updateStageField({ accent: el.value });
    else if (el.id === 'stream-poll-question') this.pollDraft = { ...(this.pollDraft ?? {}), question: el.value };
    else if (el.id === 'stream-poll-options') this.pollDraft = { ...(this.pollDraft ?? {}), options: el.value };
  }

  handleChange(event) {
    const el = event.target;
    if (!el?.id) return;
    switch (el.id) {
      case 'stream-width': this.width = WIDTHS[el.value] ? el.value : 'medium'; break;
      case 'stream-effect-duration':
        this.prefs = saveStreamPrefs({ ...this.prefs, effectDuration: el.value });
        break;
      case 'stream-effect-intensity':
        this.prefs = saveStreamPrefs({ ...this.prefs, effectIntensity: el.value });
        break;
      case 'stream-effect-sound':
        this.prefs = saveStreamPrefs({ ...this.prefs, effectSound: el.checked });
        break;
      case 'stream-aspect': this.updateStageField({ aspect: el.value }); break;
      case 'stream-background': this.updateStageField({ background: el.value }); break;
      case 'stream-show-brand': this.updateStageField({ showBrand: el.checked }); break;
      case 'stream-show-coords': this.updateStageField({ showCoords: el.checked }); break;
      case 'stream-logo-file': this.handleLogoFile(el); break;
      case 'stream-poll-visible': this.setPollVisible(el.checked); break;
      case 'stream-chat-enabled': this.updateChatField({ enabled: el.checked, channel: this.root.querySelector('#stream-chat-channel').value }); break;
      case 'stream-chat-channel': this.updateChatField({ enabled: this.root.querySelector('#stream-chat-enabled').checked, channel: el.value }); break;
      case 'stream-scene-name': break;
      default: break;
    }
  }

  syncBoardAppearance(state) {
    const settings = getSettings();
    const theme = getBoardTheme(settings);
    return normalizeLiveState({
      ...state,
      board: {
        pieceSet: settings.pieceSet,
        light: theme.light,
        dark: theme.dark,
        accent: theme.accent,
        label: theme.label,
      },
    }, state.baseFen);
  }

  updateStageField(patch) {
    const next = normalizeLiveState({ ...this.state, stage: { ...this.state.stage, ...patch }, updatedAt: Date.now() }, this.state.baseFen);
    this.updateState(next);
  }

  updateChatField(patch) {
    const merged = { ...this.state.chat, ...patch };
    const next = normalizeLiveState({ ...this.state, chat: merged, updatedAt: Date.now() }, this.state.baseFen);
    this.updateState(next);
    this.renderChatUi();
  }

  updateState(next, { publish = true } = {}) {
    this.state = normalizeLiveState({ ...next, updatedAt: Date.now() }, this.state?.baseFen);
    saveLiveState(this.state);
    if (publish) this.publisher?.publish(this.state);
    this.stage?.setState(this.syncStageOnly());
    this.afterStateChange();
    return this.state;
  }

  syncStageOnly() {
    return this.state;
  }

  afterStateChange() {
    this.updateToolUi();
    this.updateGhostUi();
    this.updateHideUi();
    if (this.currentFenEl) this.currentFenEl.textContent = displayFen(this.state);
    this.syncChatPreview();
  }

  renderAllUi() {
    const settings = getSettings();
    const stage = this.state.stage;
    this.root.querySelector('#stream-aspect').value = stage.aspect;
    this.root.querySelector('#stream-background').value = stage.background;
    this.root.querySelector('#stream-stage-title').value = stage.title;
    this.root.querySelector('#stream-caption').value = stage.caption;
    this.root.querySelector('#stream-accent').value = stage.accent;
    this.root.querySelector('#stream-show-brand').checked = stage.showBrand;
    this.root.querySelector('#stream-show-coords').checked = stage.showCoords;
    this.root.querySelector('#stream-width').value = this.width;
    this.root.querySelector('#stream-effect-duration').value = this.prefs.effectDuration;
    this.root.querySelector('#stream-effect-intensity').value = this.prefs.effectIntensity;
    this.root.querySelector('#stream-effect-sound').checked = this.prefs.effectSound;
    this.root.querySelector('#stream-chat-enabled').checked = this.state.chat.enabled;
    this.root.querySelector('#stream-chat-channel').value = this.state.chat.channel;
    this.root.querySelector('#stream-poll-question').value = this.state.poll.question;
    this.root.querySelector('#stream-poll-options').value = this.state.poll.options.map((item) => item.label).join('\n');
    this.root.querySelector('#stream-poll-visible').checked = this.state.poll.visible;
    this.pollDraft = { question: this.state.poll.question, options: this.state.poll.options.map((item) => item.label).join('\n') };
    this.root.querySelector('#stream-text-value').value = this.root.querySelector('#stream-text-value').value || '';
    this.renderRoomUi();
    this.renderSceneList();
    this.renderPollControls();
    this.renderChatUi();
    this.updateToolUi();
    this.updateGhostUi();
    this.updateHideUi();
    if (this.currentFenEl) this.currentFenEl.textContent = displayFen(this.state);
    this.syncChatPreview();
  }

  renderRoomUi() {
    const obsUrl = this.broadcastUrl();
    const remoteUrl = buildStreamUrl(location.href, { remote: '1', room: this.room });
    this.root.querySelector('#stream-room-code').textContent = this.room.toUpperCase();
    this.root.querySelector('#stream-obs-url').value = obsUrl;
    this.root.querySelector('#stream-remote-url').value = remoteUrl;
    const remoteLink = this.root.querySelector('#stream-open-remote');
    if (remoteLink) remoteLink.href = remoteUrl;
  }

  broadcastUrl() {
    return buildStreamUrl(location.href, { broadcast: '1', room: this.room });
  }

  sceneShareUrl() {
    return buildStreamUrl(location.href, { broadcast: '1', scene: encodeSceneParam(this.state) });
  }

  updateToolUi() {
    this.root.querySelectorAll('[data-stream-tool]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.streamTool === this.tool);
    });
    this.root.querySelectorAll('[data-stream-color]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.streamColor === this.color);
    });
    if (this.targetLabel) this.targetLabel.textContent = t('stream.targetSquare', { square: this.targetSquare });
    if (this.root.querySelector('#stream-reconnect')) return;
  }

  updateGhostUi() {
    const total = this.state.ghostMoves.length;
    const index = this.state.ghostIndex;
    if (this.ghostLabel) {
      this.ghostLabel.textContent = total
        ? t('stream.ghostStep', { current: index, total })
        : t('stream.ghostEmpty');
    }
    if (this.ghostPrev) this.ghostPrev.disabled = index <= 0;
    if (this.ghostNext) this.ghostNext.disabled = index >= total;
    if (this.ghostReset) this.ghostReset.disabled = total === 0 && index === 0;
  }

  updateHideUi() {
    if (!this.hideLabel) return;
    this.hideLabel.textContent = this.state.overlayHidden ? t('stream.showOverlay') : t('stream.hideOverlay');
    const button = this.root.querySelector('#stream-hide');
    button?.classList.toggle('is-active', this.state.overlayHidden);
    if (this.root.querySelector('#stream-undo')) {
      this.root.querySelector('#stream-undo').disabled = this.history.length === 0;
      this.root.querySelector('#stream-redo').disabled = this.redoStack.length === 0;
    }
  }

  renderSceneList() {
    if (!this.sceneList) return;
    this.sceneList.replaceChildren();
    if (!this.scenes.length) {
      const empty = document.createElement('p');
      empty.className = 'field-help';
      empty.textContent = t('stream.noScenes');
      this.sceneList.append(empty);
      return;
    }
    for (const scene of this.scenes) {
      const row = document.createElement('div');
      row.className = 'stream-scene-item';
      const name = document.createElement('span');
      name.textContent = scene.name;
      const actions = document.createElement('span');
      actions.className = 'stream-scene-actions';
      const load = document.createElement('button');
      load.type = 'button';
      load.className = 'btn btn-ghost btn-xs';
      load.dataset.sceneLoad = scene.id;
      load.textContent = t('stream.loadScene');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn-ghost btn-xs danger';
      remove.dataset.sceneDelete = scene.id;
      remove.textContent = t('common.delete');
      actions.append(load, remove);
      row.append(name, actions);
      this.sceneList.append(row);
    }
  }

  renderPollControls() {
    if (!this.pollControls) return;
    const options = this.state.poll.options ?? [];
    this.pollControls.replaceChildren();
    if (!options.length) return;
    const total = options.reduce((sum, item) => sum + item.votes, 0);
    options.forEach((option, index) => {
      const row = document.createElement('div');
      row.className = 'stream-poll-edit-row';
      const label = document.createElement('span');
      label.className = 'stream-poll-edit-label';
      label.textContent = option.label;
      const votes = document.createElement('strong');
      votes.textContent = `${option.votes} · ${total ? Math.round((option.votes / total) * 100) : 0}%`;
      const minus = document.createElement('button');
      minus.type = 'button';
      minus.className = 'btn btn-ghost btn-xs';
      minus.dataset.pollVote = String(index);
      minus.dataset.pollDelta = '-1';
      minus.textContent = '−1';
      const plus = document.createElement('button');
      plus.type = 'button';
      plus.className = 'btn btn-secondary btn-xs';
      plus.dataset.pollVote = String(index);
      plus.dataset.pollDelta = '1';
      plus.textContent = '+1';
      row.append(label, votes, minus, plus);
      this.pollControls.append(row);
    });
  }

  renderChatUi() {
    const enabled = this.root.querySelector('#stream-chat-enabled');
    const channel = this.root.querySelector('#stream-chat-channel');
    if (enabled) enabled.checked = this.state.chat.enabled;
    if (channel && document.activeElement !== channel) channel.value = this.state.chat.channel;
  }

  setPollVisible(visible) {
    const next = normalizeLiveState({
      ...this.state,
      poll: { ...this.state.poll, visible: Boolean(visible) && this.state.poll.options.length > 0 },
      updatedAt: Date.now(),
    }, this.state.baseFen);
    this.updateState(next);
    this.renderPollControls();
  }

  applyPoll() {
    const question = this.root.querySelector('#stream-poll-question').value;
    const options = this.root.querySelector('#stream-poll-options').value;
    const next = setPoll(this.state, question, options);
    next.poll.visible = next.poll.options.length > 0;
    this.updateState(next);
    this.root.querySelector('#stream-poll-visible').checked = next.poll.visible;
    this.renderPollControls();
  }

  pushHistory() {
    this.history.push(annotationSnapshot(this.state));
    if (this.history.length > 30) this.history.shift();
    this.redoStack = [];
    this.updateHideUi();
  }

  undo() {
    if (!this.history.length) return;
    this.redoStack.push(annotationSnapshot(this.state));
    const snapshot = this.history.pop();
    this.ghostSelected = null;
    this.stage?.board.clearSelection();
    this.updateState(restoreAnnotationSnapshot(this.state, snapshot));
    this.updateHideUi();
  }

  redo() {
    if (!this.redoStack.length) return;
    this.history.push(annotationSnapshot(this.state));
    const snapshot = this.redoStack.pop();
    this.ghostSelected = null;
    this.stage?.board.clearSelection();
    this.updateState(restoreAnnotationSnapshot(this.state, snapshot));
    this.updateHideUi();
  }

  setTool(tool) {
    if (!['arrow', 'line', 'circle', 'box', 'text', 'eraser', 'ghost'].includes(tool)) return;
    this.tool = tool;
    this.pendingSquare = null;
    this.ghostSelected = null;
    this.clearPendingHighlight();
    this.stage?.board.clearSelection();
    this.updateToolUi();
  }

  clearPendingHighlight() {
    if (!this.stage) return;
    this.stage.board.root.querySelectorAll('.stream-pending-source').forEach((el) => el.classList.remove('stream-pending-source'));
    this.pendingSquare = null;
  }

  highlightPending(square) {
    this.clearPendingHighlight();
    this.pendingSquare = square;
    const el = this.stage?.board.root.querySelector(`.cb-square[data-square="${square}"]`);
    if (el) el.classList.add('stream-pending-source');
  }

  onBoardClick(event) {
    const squareEl = event.target.closest?.('.cb-square[data-square]');
    if (!squareEl) return;
    const square = squareEl.dataset.square;
    this.targetSquare = square;
    this.updateToolUi();
    if (this.tool === 'arrow' || this.tool === 'line') {
      if (!this.pendingSquare) {
        this.highlightPending(square);
        return;
      }
      if (this.pendingSquare === square) {
        this.clearPendingHighlight();
        return;
      }
      const from = this.pendingSquare;
      this.clearPendingHighlight();
      this.pushHistory();
      if (this.tool === 'arrow') {
        this.updateState(addArrow(this.state, {
          from,
          to: square,
          color: this.color,
          width: WIDTHS[this.width] ?? 0.095,
          opacity: 0.68,
        }));
      } else {
        this.updateState(addShape(this.state, {
          kind: 'line',
          square: from,
          to: square,
          color: this.color,
          width: Math.min(0.1, WIDTHS[this.width] ?? 0.08),
          opacity: 0.72,
        }));
      }
      return;
    }
    if (this.tool === 'circle' || this.tool === 'box') {
      this.pushHistory();
      this.updateState(addShape(this.state, {
        kind: this.tool,
        square,
        color: this.color,
        width: Math.max(0.05, (WIDTHS[this.width] ?? 0.085) * 0.9),
        opacity: 0.82,
      }));
      return;
    }
    if (this.tool === 'text') {
      const input = this.root.querySelector('#stream-text-value');
      const text = input.value.trim().slice(0, 60) || t('stream.defaultText');
      this.pushHistory();
      this.updateState(addShape(this.state, { kind: 'text', square, text, color: this.color, opacity: 0.95 }));
      return;
    }
    if (this.tool === 'eraser') {
      const next = eraseAnnotationsAt(this.state, square);
      if (next !== this.state) {
        this.pushHistory();
        this.updateState(next);
      }
      return;
    }
    if (this.tool === 'ghost') this.handleGhostSquare(square);
  }

  handleGhostSquare(square) {
    const chess = new Chess();
    try {
      chess.load(displayFen(this.state));
    } catch {
      return;
    }
    if (this.ghostSelected) {
      const moves = chess.moves({ square: this.ghostSelected, verbose: true }).filter((move) => move.to === square);
      if (moves.length) {
        const chosen = moves.find((move) => move.promotion === 'q') ?? moves[0];
        const next = appendGhostMove(this.state, { from: this.ghostSelected, to: square, promotion: chosen.promotion });
        if (next) {
          this.pushHistory();
          this.ghostSelected = null;
          this.stage.board.clearSelection();
          this.updateState(next);
          return;
        }
      }
    }
    const piece = chess.get(square);
    if (piece && piece.color === chess.turn()) {
      this.ghostSelected = square;
      this.stage.board.selectSquare(square);
      this.stage.board.setLegalMoves(chess.moves({ square, verbose: true }));
    } else {
      this.ghostSelected = null;
      this.stage.board.clearSelection();
    }
  }

  stepGhost(delta) {
    if (!this.state.ghostMoves.length) return;
    const next = setGhostIndex(this.state, this.state.ghostIndex + delta);
    if (next.ghostIndex === this.state.ghostIndex) return;
    this.ghostSelected = null;
    this.stage.board.clearSelection();
    this.updateState(next);
  }

  clearGhostSequence() {
    if (!this.state.ghostMoves.length && this.state.ghostIndex === 0) return;
    this.pushHistory();
    this.ghostSelected = null;
    this.stage.board.clearSelection();
    this.updateState(clearGhost(this.state));
  }

  clearMarks() {
    if (!this.state.arrows.length && !this.state.shapes.length) return;
    this.pushHistory();
    this.clearPendingHighlight();
    this.updateState(clearAnnotations(this.state));
  }

  toggleHide() {
    const overlayHidden = !this.state.overlayHidden;
    if (overlayHidden) this.stage?.clearEffects();
    this.updateState(normalizeLiveState({
      ...this.state,
      overlayHidden,
      effect: overlayHidden ? null : this.state.effect,
      updatedAt: Date.now(),
    }, this.state.baseFen));
  }

  takeCurrentPosition() {
    const fen = this.captureCurrentFen();
    if (!fen) return;
    let next = normalizeLiveState({
      ...this.state,
      baseFen: fen,
      ghostMoves: [],
      ghostIndex: 0,
      updatedAt: Date.now(),
    }, fen);
    next = this.syncBoardAppearance(next);
    this.ghostSelected = null;
    this.stage?.board.clearSelection();
    this.updateState(next);
    showToast(t('stream.positionTaken'), 'success', 2200);
  }

  captureCurrentFen() {
    const active = this.app.activeGame;
    if (active?.fen) return active.fen;
    const analysis = this.app.views.analysis;
    if (analysis?.timeline?.positions?.length) {
      const previewFen = analysis.preview?.fen;
      const current = analysis.timeline.positions[analysis.currentIndex]?.fen;
      return previewFen || current || null;
    }
    const explorer = this.app.views.explorer;
    if (explorer?.chess?.fen) return explorer.chess.fen();
    return activeStartFen(getSettings());
  }

  flip() {
    this.updateState({ ...this.state, orientation: this.state.orientation === 'w' ? 'b' : 'w' });
  }

  triggerEffect(type) {
    const def = effectDefinition(type);
    if (!def) return;
    const effect = createEffect(type, {
      square: this.targetSquare,
      duration: EFFECT_DURATIONS[this.prefs.effectDuration] ?? EFFECT_DURATIONS.normal,
      intensity: EFFECT_INTENSITIES[this.prefs.effectIntensity] ?? EFFECT_INTENSITIES.normal,
      sound: this.prefs.effectSound,
    });
    if (!effect) return;
    this.updateState({ ...this.state, effect });
    this.stage?.playEffect(effect);
    if (this.prefs.effectSound && def.sound) this.app.playSound(def.sound);
  }

  handleLogoFile(input) {
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast(t('stream.logoInvalid'), 'error', 2600);
      input.value = '';
      return;
    }
    if (file.size > 260000) {
      showToast(t('stream.logoTooLarge'), 'error', 2800);
      input.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result.startsWith('data:image/')) return;
      this.updateStageField({ logo: result });
    };
    reader.readAsDataURL(file);
  }

  removeLogo() {
    this.updateStageField({ logo: '' });
    const input = this.root.querySelector('#stream-logo-file');
    if (input) input.value = '';
  }

  saveCurrentScene() {
    const input = this.root.querySelector('#stream-scene-name');
    const name = input?.value.trim() || t('stream.defaultSceneName', { n: this.scenes.length + 1 });
    const scene = saveScene(this.state, name);
    if (!scene) {
      showToast(t('stream.sceneSaveError'), 'error', 2800);
      return;
    }
    this.scenes = loadScenes();
    if (input) input.value = '';
    this.renderSceneList();
    showToast(t('stream.sceneSaved', { name: scene.name }), 'success', 2200);
  }

  loadScene(id) {
    const scene = this.scenes.find((item) => item.id === id);
    if (!scene) return;
    this.ghostSelected = null;
    this.pendingSquare = null;
    this.stage?.board.clearSelection();
    this.stage?.clearEffects();
    this.history = [];
    this.redoStack = [];
    this.updateState(sceneToState(scene, this.state.baseFen));
    this.renderAllUi();
    showToast(t('stream.sceneLoaded', { name: scene.name }), 'success', 2200);
  }

  async removeScene(id) {
    const scene = this.scenes.find((item) => item.id === id);
    if (!scene) return;
    const confirmed = await confirmDialog({
      title: t('stream.deleteSceneTitle'),
      message: t('stream.deleteSceneMessage', { name: scene.name }),
      confirmLabel: t('common.delete'),
      danger: true,
    });
    if (!confirmed) return;
    this.scenes = deleteScene(id);
    this.renderSceneList();
  }

  copySceneLink() {
    copyText(this.sceneShareUrl()).then(() => showToast(t('stream.sceneLinkCopied'), 'success', 2000));
  }

  /** Lee con la voz configurada el rótulo y el resumen de la escena o secuencia fantasma. */
  narrateScene() {
    const title = this.state.stage.title || t('stream.defaultTitle');
    const caption = this.state.stage.caption;
    const line = this.state.ghostMoves.map((move) => move.san).join(', ');
    const summary = line ? t('stream.ghostSummary', { count: this.state.ghostMoves.length, line }) : '';
    const text = [title, caption, summary].filter(Boolean).join('. ');
    if (!text) {
      showToast(t('stream.nothingToNarrate'), 'info', 2200);
      return;
    }
    if (!getSettings().speechEnabled) {
      showToast(t('stream.narrationDisabled'), 'info', 2400);
      return;
    }
    this.app.speak(text, { force: true });
  }

  async runExport(kind) {
    if (this.exporting) return;
    this.exporting = true;
    const buttons = [this.root.querySelector('#stream-export-png'), this.root.querySelector('#stream-export-webm')];
    buttons.forEach((button) => { if (button) button.disabled = true; });
    const state = normalizeLiveState(this.state);
    const name = `escena-emision-${this.room}`;
    try {
      if (kind === 'png') {
        await exportScenePng(state, name);
        showToast(t('stream.exportPngDone'), 'success', 2200);
      } else {
        showToast(t('stream.exportWebmWorking'), 'info', 1800);
        await exportSceneWebM(state, name);
        showToast(t('stream.exportWebmDone'), 'success', 2200);
      }
    } catch (error) {
      console.warn('Stream export failed', error);
      showToast(kind === 'webm' && error?.message === 'webm-unsupported' ? t('stream.webmUnsupported') : t('stream.exportError'), 'error', 3200);
    } finally {
      this.exporting = false;
      buttons.forEach((button) => { if (button) button.disabled = false; });
    }
  }

  updateRoomStatus(status) {
    this.connectionStatus = status || { state: 'idle' };
    if (!this.connectionPill) return;
    if (status?.state === 'connected') {
      this.connectionPill.textContent = t('stream.statusSynced');
      this.connectionPill.dataset.state = 'connected';
    } else if (status?.state === 'local') {
      this.connectionPill.textContent = t('stream.statusLocal');
      this.connectionPill.dataset.state = 'local';
    } else {
      this.connectionPill.textContent = t('stream.statusIdle');
      this.connectionPill.dataset.state = 'idle';
    }
  }

  activate() {
    if (this.active) return;
    this.active = true;
    this.state = this.syncBoardAppearance(loadLiveState(this.state.baseFen));
    this.room = loadStreamRoom();
    this.scenes = loadScenes();
    this.prefs = loadStreamPrefs();
    this.stage?.setState(this.state);
    this.renderAllUi();
    this.publisher = new StreamPublisher({
      room: this.room,
      onCommand: (command) => this.handleRemoteCommand(command),
      onStatus: (status) => this.updateRoomStatus(status),
    });
    this.publisher.start();
    this.publisher.publish(this.state);
    this.chatReader = new TwitchChatReader({
      onMessage: (message) => {
        this.stage?.setChatStatus('');
        this.stage?.addChatMessage(message);
      },
      onStatus: (status) => {
        if (status === 'connecting') this.stage?.setChatStatus('connecting');
        else if (status === 'connected') this.stage?.setChatStatus('');
      },
    });
    this.syncChatPreview();
  }

  deactivate() {
    if (!this.active) return;
    this.active = false;
    this.publisher?.stop();
    this.publisher = null;
    this.chatReader?.disconnect();
    this.chatReader = null;
    this.clearPendingHighlight();
    this.stage?.board.clearSelection();
    this.ghostSelected = null;
    this.stage?.clearEffects();
  }

  refresh() {
    this.state = this.syncBoardAppearance(this.state);
    this.stage?.setState(this.state);
    this.updateRoomStatus(this.publisher ? this.connectionStatus : { state: 'idle' });
    if (this.active) this.publisher?.publish(this.state);
    this.renderAllUi();
  }

  refreshLanguage() {
    const wasActive = this.active;
    this.buildShell();
    this.stage?.setState(this.state);
    if (wasActive) {
      this.publisher?.publish(this.state);
      this.syncChatPreview();
    }
  }

  refreshAppearance() {
    this.state = this.syncBoardAppearance(this.state);
    this.stage?.setState(this.state);
  }

  syncChatPreview() {
    if (!this.chatReader) return;
    const enabled = Boolean(this.state.chat.enabled && this.state.chat.channel);
    if (!enabled) {
      this.chatReader.disconnect();
      this.stage?.updateChatVisibility();
      return;
    }
    this.chatReader.setChannel(this.state.chat.channel);
    this.chatReader.setKeepAlive(true);
    this.stage?.updateChatVisibility();
  }

  handleRemoteCommand(command) {
    if (!command?.type || !this.active) return;
    switch (command.type) {
      case 'effect': this.triggerEffect(command.effectType || 'explosion'); break;
      case 'tool': this.setTool(command.tool); break;
      case 'ghost-prev': this.stepGhost(-1); break;
      case 'ghost-next': this.stepGhost(1); break;
      case 'ghost-clear': this.clearGhostSequence(); break;
      case 'clear': this.clearMarks(); break;
      case 'undo': this.undo(); break;
      case 'redo': this.redo(); break;
      case 'toggle-hide': this.toggleHide(); break;
      case 'flip': this.flip(); break;
      case 'scene': this.loadScene(command.sceneId); break;
      default: break;
    }
  }

  handleKey(event) {
    if (this.root.querySelector('.modal-backdrop')) return false;
    const key = event.key.toLowerCase();
    const effectIndex = Number(event.key) - 1;
    if (Number.isInteger(effectIndex) && effectIndex >= 0 && effectIndex < STREAM_EFFECTS.length) {
      this.triggerEffect(STREAM_EFFECTS[effectIndex].id);
      return true;
    }
    const tools = { a: 'arrow', l: 'line', c: 'circle', b: 'box', t: 'text', e: 'eraser', g: 'ghost' };
    if (tools[key]) { this.setTool(tools[key]); return true; }
    if (key === 'u') { this.undo(); return true; }
    if (key === 'y') { this.redo(); return true; }
    if (key === 'x') { this.clearMarks(); return true; }
    if (key === 'h') { this.toggleHide(); return true; }
    if (key === 'f') { this.flip(); return true; }
    if (key === '[') { this.stepGhost(-1); return true; }
    if (key === ']') { this.stepGhost(1); return true; }
    if (key === 'r') { this.clearGhostSequence(); return true; }
    return false;
  }
}
