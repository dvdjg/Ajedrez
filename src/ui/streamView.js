/**
 * @file src/ui/streamView.js
 * @summary Estudio de emisión integrado: paleta sobre la partida o análisis activo, pizarra, variaciones, escenas y sala OBS.
 * @requires StreamBoardOverlay, streamStudio, streamSync, streamExport, settings, i18n y componentes.
 * @usedBy App.
 * @see docs/REFERENCIA_CODIGO.md y docs/ROADMAP_EMISION.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { t } from '../core/i18n/index.js';
import { spokenMoveName } from '../core/tutorSpeech.js';
import { getSettings, getBoardTheme } from '../core/settings.js';
import { copyText, escapeHtml } from '../core/util.js';
import {
  EFFECT_DURATIONS,
  EFFECT_INTENSITIES,
  STREAM_ASPECTS,
  STREAM_BACKGROUNDS,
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
  deleteScene,
  displayFen,
  effectDefinition,
  encodeSceneParam,
  eraseAnnotationsAtPoint,
  loadLiveState,
  loadScenes,
  loadStreamPrefs,
  loadStreamRoom,
  normalizeLiveState,
  resetPollVotes,
  restoreAnnotationSnapshot,
  saveLiveState,
  saveScene,
  saveStreamPrefs,
  sceneToState,
  setGhostIndex,
  setPoll,
} from '../core/streamStudio.js';
import { StreamPublisher } from '../core/streamSync.js';
import { icon, showToast, confirmDialog } from './components.js';
import { StreamBoardOverlay } from './streamOverlay.js';
import { evalTextFromAnalysis } from './render.js';
import { exportScenePng, exportSceneWebM } from './streamExport.js';

const WIDTHS = { thin: 0.06, medium: 0.095, thick: 0.14 };
const DRAW_TOOLS = ['arrow', 'line', 'circle', 'box', 'pen', 'text', 'eraser', 'ghost'];

function e(key) {
  return escapeHtml(t(key));
}

function pointSquare(point) {
  const x = Math.min(7.999, Math.max(0, Number(point?.x) || 0));
  const y = Math.min(7.999, Math.max(0, Number(point?.y) || 0));
  return `${'abcdefgh'[Math.floor(x)]}${8 - Math.floor(y)}`;
}

/** Controlador del estudio de emisión superpuesto a la partida o repetición activa. */
export class StreamView {
  constructor(app) {
    this.app = app;
    this.active = false;
    this.state = loadLiveState();
    this.prefs = loadStreamPrefs();
    this.room = loadStreamRoom();
    this.scenes = loadScenes();
    this.publisher = null;
    this.palette = null;
    this.paletteAbort = null;
    this.overlay = null;
    this.source = null;
    this.compactMode = false;
    this.compactContainer = null;
    this.compactHint = null;
    this.tool = 'hand';
    this.pendingEffect = null;
    this.drag = null;
    this.color = STREAM_COLORS[0];
    this.width = 'medium';
    this.pendingSquare = null;
    this.ghostSelected = null;
    this.targetSquare = 'e4';
    this.history = [];
    this.redoStack = [];
    this.marksByFen = new Map();
    this.timer = null;
    this.evalSeq = 0;
    this.evalFull = null;
    this.requestedFen = '';
    this.connectionStatus = { state: 'idle' };
    this.exporting = false;
  }

  isOpen() {
    return this.active;
  }

  toggle() {
    if (this.active) this.closePalette();
    else this.openPalette();
  }

  /** Abre la versión simplificada: barra compacta bajo los botones del tablero activo. */
  openCompact(container) {
    if (!container) return;
    this.openPalette({ compact: true, container });
  }

  /** Abre la paleta (o la barra compacta) sobre la partida/análisis; no cambia de pantalla. */
  openPalette(options = {}) {
    if (this.active) return;
    const source = this.resolveSource();
    if (!source) {
      showToast(t('stream.openHint'), 'info', 2800);
      return;
    }
    this.active = true;
    this.source = source;
    this.prefs = loadStreamPrefs();
    this.room = loadStreamRoom();
    this.scenes = loadScenes();
    this.tool = 'hand';
    this.pendingEffect = null;
    this.drag = null;
    this.pendingSquare = null;
    this.ghostSelected = null;
    this.history = [];
    this.redoStack = [];
    this.evalSeq += 1;
    this.evalFull = null;
    this.requestedFen = '';
    this.connectionStatus = { state: 'idle' };
    this.compactMode = Boolean(options.compact && options.container);
    this.compactContainer = this.compactMode ? options.container : null;
    this.state = normalizeLiveState({
      ...this.syncBoardAppearance(loadLiveState(this.state.baseFen)),
      ghostMoves: [],
      ghostIndex: 0,
      effect: null,
      eval: null,
    }, this.state.baseFen);

    this.paletteAbort = new AbortController();
    if (this.compactMode) this.buildCompact();
    else this.buildPalette();
    this.attachOverlay(source.boardRoot);
    this.syncSource({ force: true, initial: true });
    if (this.compactMode) this.renderCompactUi();
    else this.renderStateUi();

    this.publisher = new StreamPublisher({
      room: this.room,
      onCommand: (command) => this.handleRemoteCommand(command),
      onStatus: (status) => this.updateRoomStatus(status),
    });
    this.publisher.start();
    this.publisher.publish(this.state);
    this.timer = window.setInterval(() => this.syncSource(), 180);

    this.setTriggerButtons(true);
  }

  setTriggerButtons(active) {
    for (const id of ['stream-button', 'btn-game-stream', 'btn-analysis-stream', 'btn-online-stream']) {
      const button = document.getElementById(id);
      if (!button) continue;
      button.classList.toggle('is-active', Boolean(active));
      button.setAttribute('aria-pressed', String(Boolean(active)));
    }
  }

  closePalette() {
    if (!this.active) return;
    this.active = false;
    this.drag = null;
    this.pendingEffect = null;
    window.clearInterval(this.timer);
    this.timer = null;
    this.evalSeq += 1;
    this.clearPendingHighlight();
    this.source?.board?.clearSelection?.();
    this.source?.view?.setStreamVariation?.(null);
    this.overlay?.destroy();
    this.overlay = null;
    this.paletteAbort?.abort();
    this.paletteAbort = null;
    this.palette?.remove();
    this.palette = null;
    if (this.compactContainer) {
      this.compactContainer.hidden = true;
      this.compactContainer.replaceChildren();
      const parent = this.compactContainer.closest('.game-inline-tools');
      if (parent) {
        parent.hidden = ![...parent.children].some((child) => (
          child !== this.compactContainer && !child.hidden && child.childElementCount > 0
        ));
      }
    }
    this.compactMode = false;
    this.compactContainer = null;
    this.compactHint = null;
    this.publisher?.stop();
    this.publisher = null;
    this.ghostSelected = null;
    this.pendingSquare = null;
    this.source = null;
    this.requestedFen = '';
    this.evalFull = null;
    this.state = normalizeLiveState({
      ...this.state,
      ghostMoves: [],
      ghostIndex: 0,
      effect: null,
      eval: null,
    }, this.state.baseFen);
    saveLiveState(this.state);
    this.setTriggerButtons(false);
  }

  deactivate() {
    this.closePalette();
  }

  /** Lee la posición y orientación reales de la pantalla activa. */
  resolveSource() {
    const screen = this.app.currentScreen;
    if (screen === 'game') {
      const view = this.app.views.game;
      if (!view?.game || !view.board?.root) return null;
      return {
        kind: 'game',
        view,
        board: view.board,
        boardRoot: view.board.root,
        baseFen: view.game.fen,
        orientation: view.orientation === 'b' ? 'b' : 'w',
        label: t('stream.sourceGame'),
        index: null,
        total: null,
      };
    }
    if (screen === 'online') {
      const view = this.app.views.online;
      if (!view?.board?.root) return null;
      const fen = view.game?.fen?.() ?? view.gameData?.fen ?? new Chess().fen();
      return {
        kind: 'online',
        view,
        board: view.board,
        boardRoot: view.board.root,
        baseFen: fen,
        orientation: view.orientation === 'b' ? 'b' : 'w',
        label: t('stream.sourceOnline'),
        index: null,
        total: null,
      };
    }
    if (screen === 'analysis') {
      const view = this.app.views.analysis;
      const timeline = view?.timeline;
      const position = timeline?.positions?.[view.currentIndex];
      if (!view || !position || !view.board?.root) return null;
      return {
        kind: 'analysis',
        view,
        board: view.board,
        boardRoot: view.board.root,
        baseFen: position.fen,
        orientation: view.orientation === 'b' ? 'b' : 'w',
        label: t('stream.sourceReplay', { current: view.currentIndex, total: timeline.moves.length }),
        index: view.currentIndex,
        total: timeline.moves.length,
      };
    }
    return null;
  }

  /** Sigue la posición activa: nuevas jugadas, navegación de repetición o giros de tablero. */
  syncSource({ force = false, initial = false } = {}) {
    if (!this.active) return;
    const source = this.resolveSource();
    if (!source) {
      this.closePalette();
      return;
    }
    this.source = source;
    const baseChanged = source.baseFen !== this.state.baseFen;
    const orientation = source.orientation;
    if (baseChanged) {
      this.cancelDrag(false);
      this.pendingEffect = null;
      this.marksByFen.set(this.state.baseFen, {
        arrows: this.state.arrows.map((item) => ({ ...item })),
        shapes: this.state.shapes.map((item) => ({ ...item })),
      });
      const marks = this.marksByFen.get(source.baseFen) ?? { arrows: [], shapes: [] };
      this.pendingSquare = null;
      this.ghostSelected = null;
      this.clearPendingHighlight();
      source.board.clearSelection?.();
      source.view.setStreamVariation?.(null);
      this.history = [];
      this.redoStack = [];
      this.evalFull = null;
      this.requestedFen = '';
      this.updateState(normalizeLiveState({
        ...this.state,
        baseFen: source.baseFen,
        orientation,
        arrows: marks.arrows,
        shapes: marks.shapes,
        ghostMoves: [],
        ghostIndex: 0,
        effect: null,
        eval: null,
        updatedAt: Date.now(),
      }, source.baseFen));
      return;
    }
    if (this.state.orientation !== orientation) {
      this.updateState({ ...this.state, orientation });
      return;
    }
    if (force || initial) {
      this.afterStateChange(true);
      return;
    }
    this.updateSourceUi();
    this.syncEvaluationFromView();
  }

  attachOverlay(boardRoot) {
    this.overlay?.destroy();
    this.overlay = new StreamBoardOverlay(boardRoot);
    const signal = this.paletteAbort.signal;
    const hit = this.overlay.hit;
    hit.addEventListener('pointerdown', (event) => this.handleOverlayPointerDown(event), { signal });
    hit.addEventListener('pointermove', (event) => this.handleOverlayPointerMove(event), { signal });
    hit.addEventListener('pointerup', (event) => this.handleOverlayPointerUp(event), { signal });
    hit.addEventListener('pointercancel', () => this.cancelDrag(), { signal });
    this.overlay.setState(this.state, { drawing: this.overlayDrawing() });
  }

  overlayDrawing() {
    return this.tool !== 'hand' || Boolean(this.pendingEffect);
  }

  syncOverlayInteraction() {
    this.overlay?.setDrawing(this.overlayDrawing());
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
        woodLight: settings.woodLight,
        woodDark: settings.woodDark,
        woodGrain: settings.woodGrain,
      },
    }, state.baseFen);
  }

  template() {
    const toolButtons = [
      ['hand', 'stream.toolHand', 'V'],
      ['arrow', 'stream.toolArrow', 'A'],
      ['line', 'stream.toolLine', 'L'],
      ['circle', 'stream.toolCircle', 'C'],
      ['box', 'stream.toolBox', 'B'],
      ['pen', 'stream.toolPen', 'P'],
      ['text', 'stream.toolText', 'T'],
      ['eraser', 'stream.toolEraser', 'E'],
      ['ghost', 'stream.toolGhost', 'G'],
    ].map(([id, key, shortcut]) => `
      <button class="stream-tool-btn" type="button" data-stream-tool="${id}" title="${e(key)} (${shortcut})">
        <span class="stream-tool-glyph stream-glyph-${id}"></span><span>${e(key)}</span><kbd>${shortcut}</kbd>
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
      <div class="stream-palette-card" role="region" aria-label="${e('stream.paletteTitle')}">
        <header class="stream-palette-head">
          <div class="stream-palette-title">
            <span class="eyebrow">${icon('video')}${e('stream.paletteKicker')}</span>
            <h2>${e('stream.paletteTitle')}</h2>
          </div>
          <div class="stream-palette-head-actions">
            <span class="pill pill-soft" id="stream-connection-pill">${e('stream.statusIdle')}</span>
            <button class="icon-btn" type="button" id="stream-close" aria-label="${e('stream.paletteClose')}" title="${e('stream.paletteClose')}">${icon('x')}</button>
          </div>
        </header>
        <div class="stream-palette-source">
          <span class="stream-source-chip" id="stream-source-label"></span>
          <span class="stream-eval-pill" id="stream-eval-pill" title="${e('stream.evalLabel')}">
            <span>Stockfish</span><strong>—</strong><small></small>
          </span>
        </div>
        <div class="stream-replay-controls" id="stream-replay-controls" hidden>
          <button class="btn btn-ghost btn-xs" type="button" id="stream-replay-first" title="${e('stream.replayFirst')}">${icon('chevrons-left')}<span>${e('stream.replayFirst')}</span></button>
          <button class="btn btn-ghost btn-xs" type="button" id="stream-replay-prev" title="${e('stream.replayPrev')}">${icon('chevron-left')}<span>${e('stream.replayPrev')}</span></button>
          <button class="btn btn-ghost btn-xs" type="button" id="stream-replay-next" title="${e('stream.replayNext')}"><span>${e('stream.replayNext')}</span>${icon('chevron-right')}</button>
          <button class="btn btn-ghost btn-xs" type="button" id="stream-replay-last" title="${e('stream.replayLast')}"><span>${e('stream.replayLast')}</span>${icon('chevrons-right')}</button>
        </div>
        <p class="field-help stream-palette-help">${e('stream.paletteHelp')}</p>

        <div class="stream-toolbar-card stream-palette-toolbar">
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
              <button class="btn btn-ghost btn-sm" type="button" id="stream-ghost-next" title="${e('stream.ghostNext')}"><span>${e('stream.ghostNext')}</span>${icon('chevron-right')}</button>
              <button class="btn btn-ghost btn-sm" type="button" id="stream-ghost-reset">${icon('refresh')}<span>${e('stream.ghostReset')}</span></button>
            </div>
          </div>
        </div>

        <div class="stream-palette-quick">
          <button class="btn btn-secondary btn-sm" type="button" id="stream-open-broadcast">${icon('external')}<span>${e('stream.openBroadcast')}</span></button>
          <button class="btn btn-ghost btn-sm" type="button" id="stream-copy-obs">${icon('copy')}<span>${e('stream.copyObs')}</span></button>
          <button class="btn btn-ghost btn-sm" type="button" id="stream-flip">${icon('flip')}<span>${e('stream.flip')}</span></button>
          <button class="btn btn-ghost btn-sm" type="button" id="stream-narrate">${icon('volume')}<span>${e('stream.narrate')}</span></button>
        </div>

        <details class="stream-palette-section" id="stream-effects-details">
          <summary>${icon('sparkles')}<span>${e('stream.effectsSection')}</span></summary>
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
        </details>

        <details class="stream-palette-section" id="stream-stage-details">
          <summary>${icon('settings')}<span>${e('stream.stageSection')}</span></summary>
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
        </details>

        <details class="stream-palette-section" id="stream-room-details">
          <summary>${icon('link')}<span>${e('stream.roomSection')}</span></summary>
          <p class="field-help">${e('stream.roomHelp')}</p>
          <div class="stream-url-row"><span>${e('stream.roomCode')}</span><code id="stream-room-code"></code></div>
          <label class="stream-field"><span>${e('stream.obsUrl')}</span><div class="stream-url-copy"><input type="text" id="stream-obs-url" readonly><button class="btn btn-ghost btn-sm" type="button" data-copy-target="stream-obs-url">${icon('copy')}</button></div></label>
          <label class="stream-field"><span>${e('stream.remoteUrl')}</span><div class="stream-url-copy"><input type="text" id="stream-remote-url" readonly><button class="btn btn-ghost btn-sm" type="button" data-copy-target="stream-remote-url">${icon('copy')}</button></div></label>
          <div class="stream-button-row">
            <a class="btn btn-ghost btn-sm" id="stream-open-remote" target="_blank" rel="noopener">${icon('external')}<span>${e('stream.openRemote')}</span></a>
            <button class="btn btn-ghost btn-sm" type="button" id="stream-share-scene">${icon('share')}<span>${e('stream.shareScene')}</span></button>
          </div>
        </details>

        <details class="stream-palette-section" id="stream-poll-details">
          <summary>${icon('poll')}<span>${e('stream.pollSection')}</span></summary>
          <label class="stream-field"><span>${e('stream.pollQuestion')}</span><input type="text" id="stream-poll-question" maxlength="140" placeholder="${e('stream.pollQuestionPlaceholder')}"></label>
          <label class="stream-field"><span>${e('stream.pollOptions')}</span><textarea id="stream-poll-options" rows="3" maxlength="300" placeholder="${e('stream.pollOptionsPlaceholder')}"></textarea></label>
          <div class="stream-button-row">
            <button class="btn btn-secondary btn-sm" type="button" id="stream-poll-apply">${icon('check')}<span>${e('stream.pollApply')}</span></button>
            <button class="btn btn-ghost btn-sm" type="button" id="stream-poll-reset">${icon('refresh')}<span>${e('stream.pollReset')}</span></button>
          </div>
          <label class="toggle-row stream-toggle-row"><span><strong>${e('stream.pollVisible')}</strong></span><input type="checkbox" id="stream-poll-visible"><span class="switch"></span></label>
          <div class="stream-poll-controls" id="stream-poll-controls"></div>
        </details>

        <details class="stream-palette-section" id="stream-chat-details">
          <summary>${icon('message')}<span>${e('stream.chatSection')}</span></summary>
          <p class="field-help">${e('stream.chatHelp')}</p>
          <label class="toggle-row stream-toggle-row"><span><strong>${e('stream.chatEnabled')}</strong></span><input type="checkbox" id="stream-chat-enabled"><span class="switch"></span></label>
          <label class="stream-field"><span>${e('stream.chatChannel')}</span><input type="text" id="stream-chat-channel" maxlength="40" placeholder="${e('stream.chatChannelPlaceholder')}"></label>
        </details>

        <details class="stream-palette-section" id="stream-scenes-details">
          <summary>${icon('layers')}<span>${e('stream.scenesSection')}</span></summary>
          <div class="stream-scene-save">
            <input type="text" id="stream-scene-name" maxlength="60" placeholder="${e('stream.sceneNamePlaceholder')}">
            <button class="btn btn-primary btn-sm" type="button" id="stream-scene-save">${icon('save')}<span>${e('stream.saveScene')}</span></button>
          </div>
          <div class="stream-scene-list" id="stream-scene-list"></div>
        </details>

        <details class="stream-palette-section" id="stream-export-details">
          <summary>${icon('download')}<span>${e('stream.exportSection')}</span></summary>
          <p class="field-help">${e('stream.exportHelp')}</p>
          <div class="stream-button-row">
            <button class="btn btn-secondary btn-sm" type="button" id="stream-export-png">${icon('download')}<span>${e('stream.exportPng')}</span></button>
            <button class="btn btn-secondary btn-sm" type="button" id="stream-export-webm">${icon('video')}<span>${e('stream.exportWebm')}</span></button>
          </div>
          <p class="field-help stream-shortcuts">${e('stream.shortcutsHelp')}</p>
        </details>
      </div>
    `;
  }

  compactTemplate() {
    const compactColors = ['#e3c56b', '#ff6464', '#57a7ff', '#52d69a'];
    const colorButtons = compactColors.map((color) => `
      <button class="stream-color-btn" type="button" data-stream-color="${color}" aria-label="${color}" style="--swatch:${color}"></button>
    `).join('');
    return `
      <div class="stream-compact-bar" id="stream-compact-bar" role="toolbar" aria-label="${e('stream.compactTitle')}">
        <span class="stream-compact-title">${icon('video')}<span>${e('stream.compactTitle')}</span></span>
        <div class="stream-compact-group">
          <button class="stream-compact-btn" type="button" data-stream-effect="explosion" title="${e('stream.effectExplosion')}">${icon('burst')}<span>${e('stream.effectExplosion')}</span></button>
          <button class="stream-compact-btn" type="button" data-stream-effect="lightning" title="${e('stream.effectLightning')}">${icon('zap')}<span>${e('stream.effectLightning')}</span></button>
        </div>
        <div class="stream-compact-group">
          <button class="stream-compact-btn" type="button" data-stream-tool="hand" title="${e('stream.toolHand')}"><span class="stream-tool-glyph stream-glyph-hand"></span><span>${e('stream.toolHand')}</span></button>
          <button class="stream-compact-btn" type="button" data-stream-tool="arrow" title="${e('stream.toolArrow')}"><span class="stream-tool-glyph stream-glyph-arrow"></span><span>${e('stream.toolArrow')}</span></button>
          <div class="stream-color-group" role="group" aria-label="${e('stream.colorLabel')}">${colorButtons}</div>
        </div>
        <div class="stream-compact-group">
          <button class="stream-compact-btn" type="button" data-stream-tool="eraser" title="${e('stream.toolEraser')}"><span class="stream-tool-glyph stream-glyph-eraser"></span><span>${e('stream.toolEraser')}</span></button>
          <button class="stream-compact-btn" type="button" id="stream-undo" title="${e('stream.undo')}">${icon('undo')}<span>${e('stream.undo')}</span></button>
          <button class="stream-compact-btn stream-compact-close" type="button" id="stream-close" title="${e('common.close')}">${icon('x')}<span>${e('common.close')}</span></button>
        </div>
        <span class="stream-compact-hint" id="stream-compact-hint" role="status"></span>
      </div>
    `;
  }

  buildCompact() {
    if (!this.compactContainer) return;
    this.palette?.remove();
    const root = document.createElement('div');
    root.className = 'stream-compact-root';
    root.innerHTML = this.compactTemplate();
    this.palette = root;
    this.cacheElements();
    this.compactHint = root.querySelector('#stream-compact-hint');
    root.addEventListener('click', (event) => this.handleClick(event), { signal: this.paletteAbort.signal });
    this.compactContainer.replaceChildren(root);
    this.compactContainer.hidden = false;
    const parent = this.compactContainer.closest('.game-inline-tools');
    if (parent) parent.hidden = false;
    this.renderCompactUi();
  }

  renderCompactUi() {
    if (!this.palette || !this.compactMode) return;
    this.palette.querySelectorAll('[data-stream-tool]').forEach((button) => {
      const active = button.dataset.streamTool === this.tool && !this.pendingEffect;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    this.palette.querySelectorAll('[data-stream-color]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.streamColor === this.color);
    });
    this.palette.querySelectorAll('[data-stream-effect]').forEach((button) => {
      const active = button.dataset.streamEffect === this.pendingEffect;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    const undo = this.palette.querySelector('#stream-undo');
    if (undo) undo.disabled = this.history.length === 0;
    if (!this.compactHint) return;
    if (this.pendingEffect) {
      const def = STREAM_EFFECTS.find((item) => item.id === this.pendingEffect);
      this.compactHint.textContent = t('stream.compactHintEffect', {
        effect: def ? t(def.labelKey) : this.pendingEffect,
      });
    } else if (this.tool === 'arrow') {
      this.compactHint.textContent = t('stream.compactHintArrow');
    } else if (this.tool === 'eraser') {
      this.compactHint.textContent = t('stream.compactHintEraser');
    } else {
      this.compactHint.textContent = t('stream.compactHintHand');
    }
  }

  buildPalette() {
    this.palette?.remove();
    const root = document.createElement('div');
    root.id = 'stream-palette';
    root.className = 'stream-palette';
    root.innerHTML = this.template();
    document.body.append(root);
    this.palette = root;
    this.cacheElements();
    root.addEventListener('click', (event) => this.handleClick(event), { signal: this.paletteAbort.signal });
    root.addEventListener('change', (event) => this.handleChange(event), { signal: this.paletteAbort.signal });
    root.addEventListener('input', (event) => this.handleInput(event), { signal: this.paletteAbort.signal });
    this.renderStateUi();
  }

  cacheElements() {
    const q = (selector) => this.palette.querySelector(selector);
    this.connectionPill = q('#stream-connection-pill');
    this.sourceLabel = q('#stream-source-label');
    this.evalPill = q('#stream-eval-pill');
    this.replayControls = q('#stream-replay-controls');
    this.replayFirst = q('#stream-replay-first');
    this.replayPrev = q('#stream-replay-prev');
    this.replayNext = q('#stream-replay-next');
    this.replayLast = q('#stream-replay-last');
    this.targetLabel = q('#stream-target-label');
    this.ghostLabel = q('#stream-ghost-label');
    this.ghostPrev = q('#stream-ghost-prev');
    this.ghostNext = q('#stream-ghost-next');
    this.ghostReset = q('#stream-ghost-reset');
    this.hideLabel = q('#stream-hide-label');
    this.pollControls = q('#stream-poll-controls');
    this.sceneList = q('#stream-scene-list');
    this.roomCode = q('#stream-room-code');
    this.obsUrl = q('#stream-obs-url');
    this.remoteUrl = q('#stream-remote-url');
    this.remoteLink = q('#stream-open-remote');
  }

  handleClick(event) {
    const target = event.target.closest('button, a');
    if (!target || !this.palette?.contains(target)) return;
    const tool = target.dataset.streamTool;
    if (tool) { this.setTool(tool); return; }
    const effect = target.dataset.streamEffect;
    if (effect) { this.armEffect(effect); return; }
    const color = target.dataset.streamColor;
    if (color) { this.color = color; this.renderStateUi(); return; }
    const vote = target.dataset.pollVote;
    if (vote != null) {
      this.pushHistory();
      const delta = Number(target.dataset.pollDelta) || 1;
      this.updateState(adjustPollVote(this.state, Number(vote), delta), { evaluate: false });
      return;
    }
    const sceneLoad = target.dataset.sceneLoad;
    if (sceneLoad) { this.loadScene(sceneLoad); return; }
    const sceneDelete = target.dataset.sceneDelete;
    if (sceneDelete) { this.removeScene(sceneDelete); return; }
    const copyTarget = target.dataset.copyTarget;
    if (copyTarget) {
      const input = this.palette.querySelector(`#${copyTarget}`);
      copyText(input?.value ?? '').then(() => showToast(t('stream.copied'), 'success', 1800));
      return;
    }
    switch (target.id) {
      case 'stream-close': this.closePalette(); break;
      case 'stream-replay-first': this.navigateReplay('first'); break;
      case 'stream-replay-prev': this.navigateReplay('prev'); break;
      case 'stream-replay-next': this.navigateReplay('next'); break;
      case 'stream-replay-last': this.navigateReplay('last'); break;
      case 'stream-open-broadcast':
        window.open(this.broadcastUrl(), '_blank', 'noopener');
        break;
      case 'stream-copy-obs':
        copyText(this.broadcastUrl()).then(() => showToast(t('stream.obsCopied'), 'success', 1800));
        break;
      case 'stream-flip': this.flip(); break;
      case 'stream-narrate': this.narrateScene(); break;
      case 'stream-undo': this.undo(); break;
      case 'stream-redo': this.redo(); break;
      case 'stream-clear': this.clearMarks(); break;
      case 'stream-hide': this.toggleHide(); break;
      case 'stream-ghost-prev': this.stepGhost(-1); break;
      case 'stream-ghost-next': this.stepGhost(1); break;
      case 'stream-ghost-reset': this.clearGhostSequence(); break;
      case 'stream-logo-remove': this.removeLogo(); break;
      case 'stream-poll-apply': this.applyPoll(); break;
      case 'stream-poll-reset':
        this.pushHistory();
        this.updateState(resetPollVotes(this.state), { evaluate: false });
        break;
      case 'stream-scene-save': this.saveCurrentScene(); break;
      case 'stream-share-scene': this.copySceneLink(); break;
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
      case 'stream-chat-enabled':
        if (el.checked && typeof navigator !== 'undefined' && navigator.onLine === false) {
          el.checked = false;
          showToast(t('stream.chatOffline'), 'info', 2800);
          break;
        }
        this.updateChatField({ enabled: el.checked, channel: this.palette.querySelector('#stream-chat-channel').value });
        break;
      case 'stream-chat-channel':
        this.updateChatField({ enabled: this.palette.querySelector('#stream-chat-enabled').checked, channel: el.value });
        break;
      default: break;
    }
  }

  updateStageField(patch) {
    const next = normalizeLiveState({
      ...this.state,
      stage: { ...this.state.stage, ...patch },
      updatedAt: Date.now(),
    }, this.state.baseFen);
    this.updateState(next, { evaluate: false });
  }

  updateChatField(patch) {
    const next = normalizeLiveState({
      ...this.state,
      chat: { ...this.state.chat, ...patch },
      updatedAt: Date.now(),
    }, this.state.baseFen);
    this.updateState(next, { evaluate: false });
  }

  updateState(next, { evaluate = true } = {}) {
    this.state = normalizeLiveState({ ...next, updatedAt: Date.now() }, next?.baseFen ?? this.state?.baseFen);
    saveLiveState(this.state);
    this.publisher?.publish(this.state);
    this.afterStateChange(evaluate);
    return this.state;
  }

  afterStateChange(evaluate = true) {
    if (!this.active) return;
    this.overlay?.setState(this.state, { drawing: this.overlayDrawing() });
    this.applySourceVariation();
    this.renderStateUi();
    if (evaluate) this.scheduleEvaluation(displayFen(this.state));
  }

  renderStateUi() {
    if (!this.palette) return;
    if (this.compactMode) {
      this.renderCompactUi();
      return;
    }
    this.palette.querySelectorAll('[data-stream-tool]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.streamTool === this.tool);
    });
    this.palette.querySelectorAll('[data-stream-color]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.streamColor === this.color);
    });
    this.palette.querySelectorAll('[data-stream-effect]').forEach((button) => {
      const active = button.dataset.streamEffect === this.pendingEffect;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    const width = this.palette.querySelector('#stream-width');
    if (width && width.value !== this.width) width.value = this.width;
    if (this.targetLabel) this.targetLabel.textContent = t('stream.targetSquare', { square: this.targetSquare });
    this.updateHideUi();
    this.updateGhostUi();
    const stage = this.state.stage;
    const setValue = (selector, value) => {
      const el = this.palette.querySelector(selector);
      if (el && document.activeElement !== el && el.value !== value) el.value = value;
    };
    const setChecked = (selector, value) => {
      const el = this.palette.querySelector(selector);
      if (el) el.checked = Boolean(value);
    };
    if (stage) {
      setValue('#stream-aspect', stage.aspect);
      setValue('#stream-background', stage.background);
      setValue('#stream-stage-title', stage.title);
      setValue('#stream-caption', stage.caption);
      setValue('#stream-accent', stage.accent);
      setChecked('#stream-show-brand', stage.showBrand);
      setChecked('#stream-show-coords', stage.showCoords);
    }
    setValue('#stream-effect-duration', this.prefs.effectDuration);
    setValue('#stream-effect-intensity', this.prefs.effectIntensity);
    setChecked('#stream-effect-sound', this.prefs.effectSound);
    setChecked('#stream-chat-enabled', this.state.chat.enabled);
    setValue('#stream-chat-channel', this.state.chat.channel);
    setValue('#stream-poll-question', this.state.poll.question);
    setValue('#stream-poll-options', this.state.poll.options.map((item) => item.label).join('\n'));
    setChecked('#stream-poll-visible', this.state.poll.visible);
    this.pollDraft = {
      question: this.state.poll.question,
      options: this.state.poll.options.map((item) => item.label).join('\n'),
    };
    this.renderRoomUi();
    this.renderSceneList();
    this.renderPollControls();
    this.updateSourceUi();
    this.updateEvalUi();
  }

  updateHideUi() {
    if (!this.hideLabel) return;
    this.hideLabel.textContent = this.state.overlayHidden ? t('stream.showOverlay') : t('stream.hideOverlay');
    this.palette.querySelector('#stream-hide')?.classList.toggle('is-active', this.state.overlayHidden);
    const undo = this.palette.querySelector('#stream-undo');
    const redo = this.palette.querySelector('#stream-redo');
    if (undo) undo.disabled = this.history.length === 0;
    if (redo) redo.disabled = this.redoStack.length === 0;
  }

  updateGhostUi() {
    const total = this.state.ghostMoves.length;
    const index = this.state.ghostIndex;
    if (this.ghostLabel) {
      this.ghostLabel.textContent = total
        ? t('stream.variationStep', { current: index, total })
        : t('stream.variationEmpty');
    }
    if (this.ghostPrev) this.ghostPrev.disabled = index <= 0;
    if (this.ghostNext) this.ghostNext.disabled = index >= total;
    if (this.ghostReset) this.ghostReset.disabled = total === 0 && index === 0;
  }

  updateSourceUi() {
    if (!this.palette || !this.source) return;
    if (this.sourceLabel) this.sourceLabel.textContent = this.source.label;
    const isReplay = this.source.kind === 'analysis';
    if (this.replayControls) this.replayControls.hidden = !isReplay;
    if (isReplay) {
      const index = this.source.view?.currentIndex ?? 0;
      const total = this.source.view?.timeline?.moves?.length ?? 0;
      if (this.replayFirst) this.replayFirst.disabled = index <= 0;
      if (this.replayPrev) this.replayPrev.disabled = index <= 0;
      if (this.replayNext) this.replayNext.disabled = index >= total;
      if (this.replayLast) this.replayLast.disabled = index >= total;
    }
  }

  updateEvalUi() {
    if (!this.evalPill) return;
    const evaluation = this.state.eval;
    const score = this.evalPill.querySelector('strong');
    const depth = this.evalPill.querySelector('small');
    if (score) score.textContent = evaluation ? evalTextFromAnalysis(evaluation) : '—';
    if (depth) depth.textContent = evaluation?.depth
      ? `d${evaluation.depth}`
      : (this.requestedFen ? t('stream.evalAnalyzing') : '');
  }

  renderRoomUi() {
    if (!this.palette) return;
    const obsUrl = this.broadcastUrl();
    const remoteUrl = buildStreamUrl(location.href, { remote: '1', room: this.room });
    if (this.roomCode) this.roomCode.textContent = this.room.toUpperCase();
    if (this.obsUrl) this.obsUrl.value = obsUrl;
    if (this.remoteUrl) this.remoteUrl.value = remoteUrl;
    if (this.remoteLink) this.remoteLink.href = remoteUrl;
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

  broadcastUrl() {
    return buildStreamUrl(location.href, { broadcast: '1', room: this.room });
  }

  sceneShareUrl() {
    return buildStreamUrl(location.href, { broadcast: '1', scene: encodeSceneParam(this.state) });
  }

  setTool(tool) {
    if (tool !== 'hand' && !DRAW_TOOLS.includes(tool)) return;
    this.cancelDrag(false);
    this.pendingEffect = null;
    this.tool = tool;
    this.pendingSquare = null;
    this.ghostSelected = null;
    this.clearPendingHighlight();
    this.source?.board?.clearSelection?.();
    this.syncOverlayInteraction();
    this.renderStateUi();
  }

  armEffect(type) {
    if (!effectDefinition(type)) return;
    this.cancelDrag(false);
    this.pendingEffect = this.pendingEffect === type ? null : type;
    if (this.pendingEffect) {
      this.tool = 'hand';
      this.pendingSquare = null;
      this.ghostSelected = null;
      this.clearPendingHighlight();
      this.source?.board?.clearSelection?.();
    }
    this.syncOverlayInteraction();
    this.renderStateUi();
  }

  clearPendingHighlight() {
    if (!this.source?.boardRoot) return;
    this.source.boardRoot.querySelectorAll('.stream-pending-source').forEach((el) => el.classList.remove('stream-pending-source'));
    this.pendingSquare = null;
  }

  highlightPending(square) {
    this.clearPendingHighlight();
    this.pendingSquare = square;
    const el = this.source?.boardRoot?.querySelector(`.cb-square[data-square="${square}"]`);
    if (el) el.classList.add('stream-pending-source');
  }

  /** Punto libre en coordenadas 0..8 orientadas como el tablero blanco. */
  pointFromPointer(event) {
    const rect = this.overlay?.hit.getBoundingClientRect();
    if (!rect?.width || !rect?.height) return null;
    const sx = Math.max(0, Math.min(0.9999, (event.clientX - rect.left) / rect.width)) * 8;
    const sy = Math.max(0, Math.min(0.9999, (event.clientY - rect.top) / rect.height)) * 8;
    const orientation = this.source?.board?.orientation === 'b' ? 'b' : 'w';
    return orientation === 'b' ? { x: 8 - sx, y: 8 - sy } : { x: sx, y: sy };
  }

  updateTargetFromPoint(point) {
    const square = pointSquare(point);
    if (square === this.targetSquare) return;
    this.targetSquare = square;
    if (this.targetLabel) this.targetLabel.textContent = t('stream.targetSquare', { square });
  }

  handleOverlayPointerDown(event) {
    if (!this.active) return;
    if (typeof event.button === 'number' && event.button !== 0) return;
    const point = this.pointFromPointer(event);
    if (!point) return;
    this.updateTargetFromPoint(point);
    if (this.pendingEffect) {
      event.preventDefault();
      const type = this.pendingEffect;
      this.pendingEffect = null;
      this.cancelDrag(false);
      this.triggerEffect(type, { square: this.targetSquare });
      return;
    }
    if (this.tool === 'hand') return;
    event.preventDefault();
    if (this.tool === 'ghost') {
      this.handleGhostSquare(this.targetSquare);
      return;
    }
    if (this.tool === 'text') {
      this.placeText(point);
      return;
    }
    if (this.tool === 'eraser') {
      this.startErase(point, event);
      return;
    }
    if (['arrow', 'line', 'circle', 'box', 'pen'].includes(this.tool)) {
      this.startDrag(point, event);
    }
  }

  startDrag(point, event) {
    this.cancelDrag(false);
    this.drag = {
      type: this.tool,
      pointerId: event.pointerId,
      start: { ...point },
      current: { ...point },
      points: [{ ...point }],
      erased: false,
    };
    try { this.overlay.hit.setPointerCapture(event.pointerId); } catch {}
  }

  startErase(point, event) {
    this.cancelDrag(false);
    this.drag = {
      type: 'eraser',
      pointerId: event.pointerId,
      start: { ...point },
      current: { ...point },
      points: [],
      erased: false,
    };
    try { this.overlay.hit.setPointerCapture(event.pointerId); } catch {}
    this.eraseDragPoint(point);
  }

  eraseDragPoint(point) {
    if (!this.drag) return;
    const next = eraseAnnotationsAtPoint(this.state, point);
    if (next === this.state) return;
    if (!this.drag.erased) {
      this.pushHistory();
      this.drag.erased = true;
    }
    this.updateState(next, { evaluate: false });
  }

  handleOverlayPointerMove(event) {
    if (!this.active || !this.drag) return;
    const point = this.pointFromPointer(event);
    if (!point) return;
    event.preventDefault();
    this.updateTargetFromPoint(point);
    this.drag.current = point;
    if (this.drag.type === 'eraser') {
      this.eraseDragPoint(point);
      return;
    }
    if (this.drag.type === 'pen') {
      const points = this.drag.points;
      const last = points[points.length - 1];
      if (!last || Math.hypot(point.x - last.x, point.y - last.y) >= 0.035) {
        points.push({ ...point });
        if (points.length > 320) points.shift();
      }
    }
    this.renderDragPreview();
  }

  handleOverlayPointerUp(event) {
    if (!this.drag) return;
    const drag = this.drag;
    const point = this.pointFromPointer(event);
    if (point) {
      drag.current = point;
      if (drag.type === 'pen') {
        const last = drag.points[drag.points.length - 1];
        if (!last || Math.hypot(point.x - last.x, point.y - last.y) >= 0.015) drag.points.push({ ...point });
      }
    }
    this.drag = null;
    try { this.overlay?.hit.releasePointerCapture?.(drag.pointerId); } catch {}
    if (drag.type === 'eraser') {
      if (!drag.erased) this.overlay?.setState(this.state, { drawing: this.overlayDrawing() });
      return;
    }
    const draft = this.buildDraft(drag);
    if (!draft) {
      this.overlay?.setState(this.state, { drawing: this.overlayDrawing() });
      return;
    }
    this.pushHistory();
    if (drag.type === 'arrow') this.updateState(addArrow(this.state, draft), { evaluate: false });
    else this.updateState(addShape(this.state, draft), { evaluate: false });
  }

  cancelDrag(render = true) {
    if (!this.drag) return;
    const pointerId = this.drag.pointerId;
    this.drag = null;
    try { this.overlay?.hit.releasePointerCapture?.(pointerId); } catch {}
    if (render && this.active) this.overlay?.setState(this.state, { drawing: this.overlayDrawing() });
  }

  placeText(point) {
    const input = this.palette.querySelector('#stream-text-value');
    const text = input.value.trim().slice(0, 60) || t('stream.defaultText');
    this.pushHistory();
    this.updateState(addShape(this.state, {
      kind: 'text',
      square: pointSquare(point),
      x1: point.x,
      y1: point.y,
      text,
      color: this.color,
      opacity: 0.95,
    }), { evaluate: false });
  }

  buildDraft(drag) {
    const start = drag.start;
    const end = drag.current;
    const base = { color: this.color };
    if (drag.type === 'arrow' || drag.type === 'line') {
      if (Math.hypot(end.x - start.x, end.y - start.y) < 0.12) return null;
      const from = pointSquare(start);
      const to = pointSquare(end);
      if (drag.type === 'arrow') {
        return {
          ...base, from, to,
          x1: start.x, y1: start.y, x2: end.x, y2: end.y,
          width: WIDTHS[this.width] ?? 0.095, opacity: 0.68, dashed: false,
        };
      }
      return {
        ...base, kind: 'line', square: from, to,
        x1: start.x, y1: start.y, x2: end.x, y2: end.y,
        width: Math.min(0.1, WIDTHS[this.width] ?? 0.08), opacity: 0.72, dashed: true,
      };
    }
    if (drag.type === 'circle' || drag.type === 'box') {
      const x1 = Math.min(start.x, end.x);
      const y1 = Math.min(start.y, end.y);
      const x2 = Math.max(start.x, end.x);
      const y2 = Math.max(start.y, end.y);
      if (x2 - x1 < 0.08 || y2 - y1 < 0.08) return null;
      return {
        ...base, kind: drag.type,
        square: pointSquare({ x: (x1 + x2) / 2, y: (y1 + y2) / 2 }),
        x1, y1, x2, y2,
        width: Math.max(0.05, (WIDTHS[this.width] ?? 0.085) * 0.9), opacity: 0.82,
      };
    }
    if (drag.type === 'pen') {
      if (drag.points.length < 2) return null;
      const points = drag.points.map((point) => ({ ...point }));
      return {
        ...base, kind: 'stroke', square: pointSquare(points[0]),
        points,
        x1: points[0].x, y1: points[0].y,
        x2: points[points.length - 1].x, y2: points[points.length - 1].y,
        width: Math.max(0.035, (WIDTHS[this.width] ?? 0.095) * 0.8), opacity: 0.9,
      };
    }
    return null;
  }

  renderDragPreview() {
    if (!this.overlay || !this.drag) return;
    const draft = this.buildDraft(this.drag);
    if (!draft) {
      this.overlay.setState(this.state, { drawing: true });
      return;
    }
    const preview = this.drag.type === 'arrow'
      ? { ...this.state, arrows: [...this.state.arrows, { ...draft, id: 'stream-drag-preview' }] }
      : { ...this.state, shapes: [...this.state.shapes, { ...draft, id: 'stream-drag-preview' }] };
    this.overlay.setState(preview, { drawing: true });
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
        const next = appendGhostMove(this.state, {
          from: this.ghostSelected,
          to: square,
          promotion: chosen.promotion,
        });
        if (next) {
          this.pushHistory();
          this.ghostSelected = null;
          this.clearPendingHighlight();
          this.source?.board?.clearSelection?.();
          this.updateState(next);
          return;
        }
      }
    }
    const piece = chess.get(square);
    if (piece && piece.color === chess.turn()) {
      this.ghostSelected = square;
      this.highlightPending(square);
    } else {
      this.ghostSelected = null;
      this.clearPendingHighlight();
      this.source?.board?.clearSelection?.();
    }
  }

  stepGhost(delta) {
    if (!this.state.ghostMoves.length) return;
    const next = setGhostIndex(this.state, this.state.ghostIndex + delta);
    if (next.ghostIndex === this.state.ghostIndex) return;
    this.ghostSelected = null;
    this.clearPendingHighlight();
    this.source?.board?.clearSelection?.();
    this.updateState(next);
  }

  clearGhostSequence() {
    if (!this.state.ghostMoves.length && this.state.ghostIndex === 0) return;
    this.pushHistory();
    this.ghostSelected = null;
    this.clearPendingHighlight();
    this.source?.board?.clearSelection?.();
    this.updateState(clearGhost(this.state));
  }

  /** Sale de la variación cuando el usuario navega por la repetición oficial. */
  clearGhostForNavigation() {
    if (!this.active) return;
    if (!this.state.ghostMoves.length && this.state.ghostIndex === 0) return;
    this.ghostSelected = null;
    this.clearPendingHighlight();
    this.updateState(clearGhost(this.state), { evaluate: false });
  }

  navigateReplay(direction) {
    const view = this.app.views.analysis;
    if (!this.active || this.source?.kind !== 'analysis' || !view?.timeline) return;
    this.clearGhostForNavigation();
    view.navigateStep(direction);
    this.source = this.resolveSource() ?? this.source;
    this.syncSource({ force: true });
  }

  flip() {
    if (!this.active || !this.source) return;
    if (this.source.kind === 'game') this.app.views.game?.flipBoard?.();
    else if (this.source.kind === 'analysis') this.app.views.analysis?.flip?.();
    this.syncSource({ force: true });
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
    this.clearPendingHighlight();
    this.updateState(restoreAnnotationSnapshot(this.state, snapshot));
    this.updateHideUi();
  }

  redo() {
    if (!this.redoStack.length) return;
    this.history.push(annotationSnapshot(this.state));
    const snapshot = this.redoStack.pop();
    this.ghostSelected = null;
    this.clearPendingHighlight();
    this.updateState(restoreAnnotationSnapshot(this.state, snapshot));
    this.updateHideUi();
  }

  clearMarks() {
    if (!this.state.arrows.length && !this.state.shapes.length) return;
    this.pushHistory();
    this.clearPendingHighlight();
    this.updateState(clearAnnotations(this.state), { evaluate: false });
  }

  toggleHide() {
    const overlayHidden = !this.state.overlayHidden;
    if (overlayHidden) {
      this.overlay?.clearEffects();
    }
    this.updateState(normalizeLiveState({
      ...this.state,
      overlayHidden,
      effect: overlayHidden ? null : this.state.effect,
      updatedAt: Date.now(),
    }, this.state.baseFen), { evaluate: false });
  }

  triggerEffect(type, options = {}) {
    const def = effectDefinition(type);
    if (!def) return;
    const square = options.square || this.targetSquare;
    if (options.square) this.targetSquare = square;
    this.pendingEffect = null;
    this.syncOverlayInteraction();
    const effect = createEffect(type, {
      square,
      duration: EFFECT_DURATIONS[this.prefs.effectDuration] ?? EFFECT_DURATIONS.normal,
      intensity: EFFECT_INTENSITIES[this.prefs.effectIntensity] ?? EFFECT_INTENSITIES.normal,
      sound: this.prefs.effectSound,
    });
    if (!effect) return;
    this.updateState({ ...this.state, effect }, { evaluate: false });
    this.overlay?.playEffect(effect);
    if (this.prefs.effectSound && def.sound) this.app.playSound(def.sound);
    this.renderStateUi();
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
    const input = this.palette?.querySelector('#stream-logo-file');
    if (input) input.value = '';
  }

  setPollVisible(visible) {
    const next = normalizeLiveState({
      ...this.state,
      poll: { ...this.state.poll, visible: Boolean(visible) && this.state.poll.options.length > 0 },
      updatedAt: Date.now(),
    }, this.state.baseFen);
    this.updateState(next, { evaluate: false });
  }

  applyPoll() {
    const question = this.palette.querySelector('#stream-poll-question').value;
    const options = this.palette.querySelector('#stream-poll-options').value;
    const next = setPoll(this.state, question, options);
    next.poll.visible = next.poll.options.length > 0;
    this.updateState(next, { evaluate: false });
  }

  saveCurrentScene() {
    const input = this.palette.querySelector('#stream-scene-name');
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
    this.clearPendingHighlight();
    this.source?.board?.clearSelection?.();
    this.overlay?.clearEffects();
    this.history = [];
    this.redoStack = [];
    const sameBase = scene.state.baseFen === this.state.baseFen;
    const loaded = sceneToState(scene, this.state.baseFen);
    this.updateState(normalizeLiveState({
      ...loaded,
      baseFen: this.state.baseFen,
      orientation: this.state.orientation,
      ghostMoves: sameBase ? loaded.ghostMoves : [],
      ghostIndex: sameBase ? loaded.ghostIndex : 0,
      eval: this.state.eval,
    }, this.state.baseFen));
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

  narrateScene() {
    const title = this.state.stage.title || t('stream.defaultTitle');
    const caption = this.state.stage.caption;
    const line = this.state.ghostMoves.map((move) => spokenMoveName(move.san)).join(', ');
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
    const buttons = [this.palette?.querySelector('#stream-export-png'), this.palette?.querySelector('#stream-export-webm')];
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

  /** Devuelve el análisis que ya tiene la vista activa para el FEN mostrado. */
  getViewAnalysis(fen) {
    if (!this.source || !fen) return null;
    if (this.source.kind === 'game') {
      const view = this.source.view;
      const analysis = view?.currentAnalysis;
      return analysis && view?.game?.fen === fen ? analysis : null;
    }
    if (this.source.kind === 'analysis') {
      if (this.state.ghostIndex > 0) return null;
      const view = this.source.view;
      const position = view?.timeline?.positions?.[view.currentIndex];
      if (position?.fen !== fen) return null;
      return view.currentAnalysis ?? view.analyses?.[view.currentIndex] ?? null;
    }
    return null;
  }

  syncEvaluationFromView() {
    if (!this.active || this.state.ghostIndex > 0) return;
    const shown = displayFen(this.state);
    const analysis = this.getViewAnalysis(shown);
    if (!analysis) return;
    const current = this.evalFull;
    if (!current || current.fen !== shown || (analysis.depth ?? 0) > (current.depth ?? 0)) {
      this.setEvalFromAnalysis(analysis, shown);
    }
  }

  scheduleEvaluation(fen) {
    if (!this.active) return;
    const shown = fen || displayFen(this.state);
    const viewAnalysis = this.getViewAnalysis(shown);
    if (viewAnalysis) {
      this.requestedFen = shown;
      this.setEvalFromAnalysis(viewAnalysis, shown);
      return;
    }
    if (shown === this.requestedFen && this.evalFull?.fen === shown) return;
    this.requestedFen = shown;
    const seq = ++this.evalSeq;
    const cached = this.app.getAnalystCached(shown);
    if (cached) {
      this.setEvalFromAnalysis(cached, shown);
      return;
    }
    this.evalFull = null;
    this.updateEvalUi();
    this.app.ensureAnalyst()
      .then((analyst) => analyst.analyze(shown, {
        profile: 'game',
        priority: 8,
        onUpdate: (partial) => {
          if (!this.active || seq !== this.evalSeq || this.requestedFen !== shown || displayFen(this.state) !== shown) return;
          this.setEvalFromAnalysis(partial, shown);
        },
      }))
      .then((analysis) => {
        if (!this.active || seq !== this.evalSeq || this.requestedFen !== shown || displayFen(this.state) !== shown) return;
        this.setEvalFromAnalysis(analysis, shown);
      })
      .catch(() => {});
  }

  setEvalFromAnalysis(analysis, fen) {
    if (!this.active || !analysis || displayFen(this.state) !== fen) return;
    this.evalFull = { ...analysis, fen };
    const normalized = {
      fen,
      scoreWhiteCp: analysis.scoreWhiteCp ?? 0,
      mateForWhite: analysis.mateForWhite ?? null,
      depth: analysis.depth ?? 0,
    };
    const previous = this.state.eval;
    const unchanged = previous
      && previous.fen === normalized.fen
      && previous.depth === normalized.depth
      && previous.scoreWhiteCp === normalized.scoreWhiteCp
      && previous.mateForWhite === normalized.mateForWhite;
    if (unchanged) {
      this.applySourceVariation();
      this.updateEvalUi();
      return;
    }
    this.updateState({ ...this.state, eval: normalized }, { evaluate: false });
  }

  /** Enseña la posición de la variación (si existe) en la vista activa y en OBS. */
  applySourceVariation() {
    const view = this.source?.view;
    if (!view?.setStreamVariation) return;
    if (this.state.ghostIndex <= 0) {
      view.setStreamVariation(null);
      return;
    }
    const fen = displayFen(this.state);
    view.setStreamVariation({
      fen,
      analysis: this.evalFull && this.evalFull.fen === fen ? this.evalFull : null,
      label: t('stream.variationStep', { current: this.state.ghostIndex, total: this.state.ghostMoves.length }),
      line: this.state.ghostMoves.slice(0, this.state.ghostIndex).map((move) => move.san).join(' '),
    });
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

  handleKey(event) {
    if (!this.active) return false;
    if (event.key === 'Escape') {
      this.closePalette();
      return true;
    }
    const key = event.key.toLowerCase();
    const effectIndex = Number(event.key) - 1;
    if (Number.isInteger(effectIndex) && effectIndex >= 0 && effectIndex < STREAM_EFFECTS.length) {
      this.armEffect(STREAM_EFFECTS[effectIndex].id);
      return true;
    }
    const tools = { v: 'hand', a: 'arrow', l: 'line', c: 'circle', b: 'box', p: 'pen', t: 'text', e: 'eraser', g: 'ghost' };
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

  refresh() {
    if (this.active) {
      this.ensurePalette();
      this.syncSource({ force: true });
    }
  }

  refreshLanguage() {
    if (!this.active) return;
    if (this.compactMode) this.buildCompact();
    else this.buildPalette();
    this.overlay?.setState(this.state, { drawing: this.overlayDrawing() });
    if (this.compactMode) this.renderCompactUi();
    else this.renderStateUi();
  }

  refreshAppearance() {
    if (!this.active) return;
    this.updateState(this.syncBoardAppearance(this.state), { evaluate: false });
  }

  /** Si el DOM perdió la paleta (cambio de idioma o recarga parcial), la vuelve a crear. */
  ensurePalette() {
    if (this.compactMode) {
      if (!this.palette || !this.compactContainer?.contains(this.palette)) this.buildCompact();
    } else if (!this.palette || !document.body.contains(this.palette)) {
      this.buildPalette();
    }
  }
}
