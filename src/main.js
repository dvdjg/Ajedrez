/**
 * @file src/main.js
 * @summary Compositor de la aplicación: crea las vistas, coordina motores, sonido, voz, sesión y navegación.
 * @requires DOM completo, vistas del proyecto y navegador con módulos ES.
 * @usedBy index.html; todas las vistas; window.ajedrezApp.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../vendor/chessjs/chess.js';
import {
  LANGUAGES,
  applyStaticTranslations,
  onLanguageChange,
  setLanguage,
  t,
} from './core/i18n/index.js';
import { Game, hasGameShareTag, isChess960Pgn } from './core/game.js';
import { EngineClient } from './core/engine.js';
import { Analyst } from './core/analyst.js';
import {
  FONT_SIZES,
  PAGE_ZOOMS,
  applySettings,
  getSettings,
  loadSettings,
  onSettingsChange,
  resetSettings,
  updateSettings,
} from './core/settings.js';
import {
  clearGameRecords,
  clearSession,
  deleteGameRecord,
  exportAllGames,
  listGames,
  loadSession,
  saveGameRecord,
  saveSession,
} from './core/storage.js';
import { downloadText, escapeHtml, isEditableTarget } from './core/util.js';
import { isNewerVersion, resolveUpdateUrl } from './core/updateCheck.js';
import { STANDARD_START_FEN } from './core/startPositions.js';
import { enginePositionIssue, enginePositionErrorMessageKey } from './core/positionSupport.js';
import { confirmDialog, icon, showModal, showToast } from './ui/components.js';
import { SoundPlayer } from './ui/sounds.js';
import { SpeechPlayer, normalizeSpeechText } from './ui/speech.js';
import { showErrorReportDialog } from './ui/errorReportView.js';
import { openFeedbackDialog } from './ui/feedbackView.js';
import {
  buildDiagnosticsReport,
  clearDiagnosticLog,
  hasPreviousAbnormalDiagnostics,
  initDiagnostics,
  recordDiagnostic,
} from './core/diagnostics.js';
import { HomeView } from './ui/homeView.js';
import { GameView } from './ui/gameView.js';
import { AnalysisView } from './ui/analysisView.js';
import { LibraryView } from './ui/libraryView.js';
import { SettingsView } from './ui/settingsView.js';
import { OnlineView } from './ui/onlineView.js';
import { HistoryView } from './ui/historyView.js';
import { CatalogView } from './ui/catalogView.js';
import { ProfileView } from './ui/profileView.js';
import { TournamentsView } from './ui/tournamentsView.js';
import { StreamView } from './ui/streamView.js';
import { startStreamBroadcast } from './ui/streamBroadcastView.js';
import { startStreamRemote } from './ui/streamRemoteView.js';

/**
 * Compositor de la aplicación. Mantiene el estado global de vistas, motores y navegación.
 * Lo instancia el arranque del módulo; las vistas reciben esta instancia como `app`.
 * Requiere el DOM de index.html y los servicios de settings, speech y storage.
 */
class App {
  constructor() {
    this.settings = loadSettings();
    this.lastLanguage = this.settings.language;
    this.updatePromptOpen = false;
    this.updateDismissed = null;
    this.debug = new URLSearchParams(location.search).has('debug');
    this.sound = new SoundPlayer();
    this.speech = new SpeechPlayer();
    this.speech.onSpeakStart = () => {
      this.hideVoiceLoadingIndicator();
      this.views.game?.setTutorSpeaking?.(true);
    };
    this.speech.onSpeakEnd = () => this.views.game?.setTutorSpeaking?.(false);
    this.speech.onAmplitude = (value) => this.views.game?.setTutorAmplitude?.(value);
    this.speechPrewarming = false;
    this.speechPrewarmPromise = null;
    this.speechPrewarmVoiceId = null;
    this.speechWarmupTimer = null;
    this.speechPrepares = new Map();
    this.voiceSynthesisShown = false;
    this.voiceInitialSynthesisDone = false;
    this.voiceSynthesisDoneVoiceId = '';
    this.views = {};
    this.currentScreen = 'home';
    this.navStack = [];
    this.sessionRecord = loadSession();
    this.activeGame = null;
    this.playEngine = null;
    this.playEnginePromise = null;
    this.analysisEngine = null;
    this.analysisEnginePromise = null;
    this.analyst = null;
    this.analystPromise = null;
    this.gameAnalysisEngine = null;
    this.gameAnalyst = null;
    this.gameAnalystPromise = null;
    this.sessionTimer = null;
    this.streamController = null;
  }

  async boot() {
    applySettings(this.settings);
    setLanguage(this.settings.language, { silent: true });
    applyStaticTranslations(document);
    const params = new URLSearchParams(location.search);
    if (params.get('broadcast') === '1') {
      this.registerOfflineWorker();
      this.streamController = startStreamBroadcast(this, params);
      return;
    }
    if (params.get('remote') === '1') {
      this.registerOfflineWorker();
      this.streamController = startStreamRemote(this, params);
      return;
    }
    this.sound.setEnabled(this.settings.sound);
    this.sound.setVolume(this.settings.soundVolume ?? 1);
    initDiagnostics({
      version: document.querySelector('meta[name="ajedrez-version"]')?.content ?? '',
      language: this.settings.language,
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      standalone: window.matchMedia?.('(display-mode: standalone)')?.matches ?? false,
      capacitor: Boolean(window.Capacitor?.isNativePlatform?.()),
      hardwareConcurrency: navigator.hardwareConcurrency ?? null,
      deviceMemory: navigator.deviceMemory ?? null,
      screen: typeof screen !== 'undefined' ? `${screen.width}x${screen.height}` : '',
    });
    this.configureSpeech(this.settings);
    this.populateLanguageSelects();
    this.populateFontSelects();
    this.populatePageZoomSelects();
    this.bindHeader();
    this.bindGlobalKeys();
    this.bindNavigation();
    this.bindSoundWidget();
    this.buildViews();
    this.speech.onVoicesChanged = () => this.views.settings?.refreshSpeechVoices?.();
    const unlockSpeech = () => this.speech.piper.unlockAudio();
    document.addEventListener('pointerdown', unlockSpeech, { capture: true, passive: true });
    document.addEventListener('keydown', unlockSpeech, { capture: true });
    this.speech.onStatus = (status) => {
      this.views.settings?.handleSpeechStatus?.(status);
      this.updateVoiceLoadingIndicator(status);
    };
    onSettingsChange((settings) => this.handleSettingsChange(settings));
    onLanguageChange(() => this.refreshLanguage());
    this.showScreen('home');
    this.views.home.activate();
    this.scheduleNeuralSpeechWarmup();
    this.updateBackButtons();
    this.registerOfflineWorker();
    this.checkForUpdates();
    window.setInterval(() => this.checkForUpdates(), 30 * 60 * 1000);
    this.applyHeaderState();
    if (new URLSearchParams(location.search).get('sala')) this.navigate('online');
    if (hasPreviousAbnormalDiagnostics()) {
      showToast(t('settings.diagnosticsPreviousToast'), 'info', 6500);
    }
    window.addEventListener('pagehide', () => {
      this.flushSession();
      this.views.online?.handlePageHide?.();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.views.game?.handleVisibility(false);
      else {
        this.views.game?.handleVisibility(true);
        this.checkForUpdates();
      }
    });
    window.addEventListener('online', () => this.checkForUpdates());
  }

  /**
   * Registra el service worker que precarga la app para uso offline.
   * No se registra dentro de Capacitor (los archivos ya están empaquetados) ni en
   * contextos inseguros; un fallo no debe impedir jugar con conexión.
   */
  registerOfflineWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (window.Capacitor?.isNativePlatform?.()) return;
    window.addEventListener('load', () => {
      const script = new URL('../sw.js', import.meta.url);
      navigator.serviceWorker.register(script).catch((error) => {
        console.warn('No se pudo registrar el service worker offline', error);
      });
    }, { once: true });
  }

  /** Comprueba version.json y, si hay una versión nueva, pregunta antes de recargar. */
  async checkForUpdates({ manual = false } = {}) {
    if (this.updatePromptOpen) return;
    if (!manual && !getSettings().checkUpdates) return;
    const local = document.querySelector('meta[name="ajedrez-version"]')?.content;
    if (!local) return;
    if (manual) showToast(t('app.checkingUpdates'), 'info', 1500);
    try {
      const native = Boolean(window.Capacitor?.isNativePlatform?.()) || /^(capacitor|file):$/.test(location.protocol);
      const publicUrl = window.AJEDREZ_PUBLIC_URL || document.querySelector('meta[name="ajedrez-public-url"]')?.content || '';
      const endpoint = resolveUpdateUrl({ publicUrl, native, baseUrl: document.baseURI });
      const response = await fetch(`${endpoint}${endpoint.includes('?') ? '&' : '?'}t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();
      const remote = String(data?.version ?? '').trim();
      if (!remote || !isNewerVersion(remote, local) || remote === this.updateDismissed) {
        if (manual) showToast(t('app.noUpdates'), 'info', 2200);
        return;
      }
      this.promptUpdate(remote, local);
    } catch {
      if (manual) showToast(t('app.updateCheckError'), 'error', 3000);
    }
  }

  promptUpdate(version, current) {
    this.updatePromptOpen = true;
    showModal({
      title: t('app.updateAvailableTitle'),
      body: `<p class="modal-text">${escapeHtml(t('app.updateAvailableText', { version, current }))}</p>`,
      actions: [
        {
          label: t('app.updateLater'),
          variant: 'btn-ghost',
          close: true,
          onClick: () => {
            this.updateDismissed = version;
            this.updatePromptOpen = false;
          },
        },
        {
          label: t('app.updateNow'),
          variant: 'btn-primary',
          primary: true,
          close: true,
          onClick: () => {
            this.updatePromptOpen = false;
            this.applyUpdate();
          },
        },
      ],
      onClose: () => {
        this.updatePromptOpen = false;
      },
    });
  }

  async applyUpdate() {
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      if (registration) {
        await registration.update();
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
    } catch {}
    window.location.reload();
  }

  buildViews() {
    this.views.home = new HomeView(this);
    this.views.game = new GameView(this);
    this.views.analysis = new AnalysisView(this);
    this.views.library = new LibraryView(this);
    this.views.settings = new SettingsView(this);
    this.views.online = new OnlineView(this);
    this.views.history = new HistoryView(this);
    this.views.catalog = new CatalogView(this);
    this.views.profile = new ProfileView(this);
    this.views.tournaments = new TournamentsView(this);
    this.views.stream = new StreamView(this);
  }

  bindNavigation() {
    document.querySelectorAll('[data-nav]').forEach((element) => {
      element.addEventListener('click', () => {
        const target = element.dataset.nav;
        if (target === 'game') this.navigate('game');
        else if (target === 'analysis') this.openAnalysisLanding();
        else this.navigate(target);
      });
    });
    document.getElementById('help-button').addEventListener('click', () => this.showHelp());
    document.getElementById('stream-button')?.addEventListener('click', () => this.views.stream.toggle());
  }

  bindSoundWidget() {
    const button = document.getElementById('sound-toggle');
    const panel = document.getElementById('sound-panel');
    const enabled = document.getElementById('sound-enabled');
    const range = document.getElementById('sound-volume');
    const output = document.getElementById('sound-volume-value');
    if (!button || !panel || !enabled || !range || !output) return;
    this.soundWidget = { button, panel, enabled, range, output };
    const setOpen = (open) => {
      panel.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
    };
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      setOpen(panel.hidden);
    });
    document.addEventListener('pointerdown', (event) => {
      if (!panel.hidden && !event.target.closest('#sound-widget')) setOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !panel.hidden) {
        setOpen(false);
        button.focus();
      }
    });
    enabled.addEventListener('change', () => {
      this.updateSetting({ sound: enabled.checked });
      showToast(t(enabled.checked ? 'toast.soundOn' : 'toast.soundOff'), 'info', 1800);
    });
    range.addEventListener('input', () => {
      const percent = Number(range.value);
      output.textContent = `${percent}%`;
      this.sound.setVolume(percent / 100);
      this.applySpeechOutput({ soundVolume: percent / 100 });
      this.renderSoundIcon();
    });
    range.addEventListener('change', () => {
      this.updateSetting({ soundVolume: Number(range.value) / 100 });
    });
  }

  renderSoundIcon() {
    const button = document.getElementById('sound-toggle');
    if (!button) return;
    const active = this.settings.sound && this.sound.volume > 0;
    button.innerHTML = `<svg class="ic"><use href="#i-${active ? 'volume' : 'volume-x'}"></use></svg>`;
  }

  bindHeader() {
    document.querySelectorAll('[data-language-select]').forEach((select) => {
      select.addEventListener('change', () => {
        this.updateSetting({ language: select.value });
        showToast(t('toast.languageChanged'), 'success', 1800);
      });
    });
    document.querySelectorAll('[data-font-size-select]').forEach((select) => {
      select.addEventListener('change', () => {
        this.updateSetting({ fontSize: select.value });
      });
    });
    document.querySelectorAll('[data-page-zoom-select]').forEach((select) => {
      select.addEventListener('change', () => {
        this.updateSetting({ pageZoom: select.value });
      });
    });
  }

  populateLanguageSelects() {
    document.querySelectorAll('[data-language-select]').forEach((select) => {
      select.innerHTML = '';
      for (const language of LANGUAGES) {
        const option = document.createElement('option');
        option.value = language.code;
        option.textContent = language.label;
        select.append(option);
      }
      select.value = this.settings.language;
    });
  }

  populateFontSelects() {
    document.querySelectorAll('[data-font-size-select]').forEach((select) => {
      select.innerHTML = '';
      const compact = select.dataset.compact === 'true';
      for (const option of FONT_SIZES) {
        const item = document.createElement('option');
        item.value = option.id;
        item.textContent = compact ? option.short : t(option.labelKey);
        if (compact) item.title = t(option.labelKey);
        select.append(item);
      }
      select.value = this.settings.fontSize || 'normal';
    });
  }

  populatePageZoomSelects() {
    document.querySelectorAll('[data-page-zoom-select]').forEach((select) => {
      select.innerHTML = '';
      const compact = select.dataset.compact === 'true';
      for (const zoom of PAGE_ZOOMS) {
        const item = document.createElement('option');
        item.value = zoom.id;
        item.textContent = compact ? zoom.short : zoom.label;
        select.append(item);
      }
      select.value = this.settings.pageZoom || '100';
    });
  }

  applyHeaderState() {
    document.querySelectorAll('[data-page-zoom-select]').forEach((select) => {
      if (select.value !== this.settings.pageZoom) select.value = this.settings.pageZoom || '100';
      select.setAttribute('title', t('nav.pageZoom'));
    });
    document.querySelectorAll('[data-language-select]').forEach((select) => {
      if (select.value !== this.settings.language) select.value = this.settings.language;
    });
    document.querySelectorAll('[data-font-size-select]').forEach((select) => {
      if (select.value !== this.settings.fontSize) select.value = this.settings.fontSize || 'normal';
      select.setAttribute('title', t('nav.textSize'));
    });
    this.renderSoundIcon();
    const soundButton = document.getElementById('sound-toggle');
    if (soundButton) {
      soundButton.setAttribute('aria-label', t('nav.soundSettings'));
      soundButton.setAttribute('aria-expanded', String(!document.getElementById('sound-panel')?.hidden));
    }
    if (this.soundWidget) {
      const percent = Math.round((this.settings.soundVolume ?? 1) * 100);
      this.soundWidget.enabled.checked = Boolean(this.settings.sound);
      this.soundWidget.range.value = String(percent);
      this.soundWidget.output.textContent = `${percent}%`;
    }
  }

  updateSetting(patch) {
    updateSettings(patch);
  }

  handleSettingsChange(settings) {
    const previousSettings = this.settings ?? {};
    const speechChanged = ['language', 'speechEnabled', 'speechEngine', 'speechVoice', 'speechPiperVoice', 'speechVolume', 'sound', 'soundVolume']
      .some((key) => previousSettings[key] !== settings[key]);
    const languageChanged = settings.language !== this.lastLanguage;
    this.settings = settings;
    this.lastLanguage = settings.language;
    this.sound.setEnabled(settings.sound);
    this.sound.setVolume(settings.soundVolume ?? 1);
    if (speechChanged) {
      this.configureSpeech(settings);
      this.scheduleNeuralSpeechWarmup();
    }
    this.views.game?.renderTutorAvatar?.();
    this.applyHeaderState();
    if (languageChanged) this.refreshLanguage();
    this.views.game?.refreshAppearance();
    this.views.analysis?.refreshAppearance();
    this.views.online?.refreshAppearance?.();
    this.views.catalog?.refreshAppearance?.();
    this.views.stream?.refreshAppearance?.();
    const view = this.views[this.currentScreen];
    view?.refresh?.();
  }

  refreshLanguage() {
    applyStaticTranslations(document);
    this.populateFontSelects();
    this.populatePageZoomSelects();
    this.applyHeaderState();
    for (const name of ['home', 'game', 'analysis', 'library', 'settings', 'online', 'history', 'catalog', 'profile', 'tournaments', 'stream']) {
      if (name === 'stream') this.views.stream?.refreshLanguage?.();
      else this.views[name]?.refreshLanguage?.();
    }
  }

  bindGlobalKeys() {
    document.addEventListener('keydown', (event) => {
      if (isEditableTarget(event.target) || modalIsOpen()) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (this.views.stream?.isOpen?.() && this.views.stream.handleKey(event)) {
        event.preventDefault();
        return;
      }
      const key = event.key;
      if (this.currentScreen === 'game') {
        if (this.views.game.handleKey(event)) event.preventDefault();
      } else if (this.currentScreen === 'analysis') {
        if (this.views.analysis.handleKey(event)) event.preventDefault();
      } else if (this.currentScreen === 'stream') {
        if (this.views.stream.handleKey(event)) event.preventDefault();
      }
    });
  }

  async navigate(name, options = {}) {
    if (name === 'stream') {
      this.views.stream.toggle();
      return;
    }
    if (name === 'lessons') {
      name = 'catalog';
      options = { ...options, category: 'lecciones' };
    }
    if (!this.views[name]) name = 'home';
    recordDiagnostic('screen', { name });
    const fromHistory = Boolean(options.fromHistory);
    // Salir de una sala online exige confirmación antes de tocar el historial:
    // si el usuario cancela, navigateBack debe conservar la pila intacta.
    if (this.currentScreen === 'online' && name !== 'online') {
      if (this.views.online?.isInRoom()) {
        const confirmed = await confirmDialog({
          title: t('online.leaveConfirmTitle'),
          message: t('online.leaveConfirmText'),
          confirmLabel: t('online.leave'),
        });
        if (!confirmed) return;
        this.views.online.leaveRoom({ silent: true });
      } else {
        this.views.online?.deactivate?.();
      }
    }
    if (name !== this.currentScreen) this.views.stream?.closePalette?.();
    if (name === this.currentScreen) {
      if (options.category) this.views[name].selectCategory?.(options.category);
      if (name === 'home') this.views.home.refresh();
      if (name === 'library') this.views.library.refresh();
      if (name === 'settings') this.views.settings.refresh();
      if (name === 'analysis') this.views.analysis.refresh();
      if (name === 'online') this.views.online.refresh();
      if (name === 'history') this.views.history.refresh();
      if (name === 'catalog') this.views.catalog.refresh();
      if (name === 'profile') this.views.profile.refresh();
      if (name === 'tournaments') this.views.tournaments.refresh();
      if (name === 'stream') this.views.stream.refresh();
      return;
    }
    // La pila guarda solo pantallas distintas de Inicio. Al volver atrás se elimina
    // la pantalla destino y las posteriores; al navegar a una ya visitada se recorta
    // el historial para evitar ciclos A -> B -> A -> B con las flechas.
    if (fromHistory) {
      const index = this.navStack.lastIndexOf(name);
      this.navStack = index >= 0 ? this.navStack.slice(0, index) : [];
    } else if (name === 'home') {
      this.navStack = [];
    } else {
      const index = this.navStack.lastIndexOf(name);
      if (index >= 0) this.navStack = this.navStack.slice(0, index);
      else if (this.currentScreen !== 'home') {
        this.navStack.push(this.currentScreen);
        if (this.navStack.length > 20) this.navStack.shift();
      }
    }
    if (this.currentScreen === 'game' && name !== 'game') {
      this.views.game.deactivate();
    }
    if (this.currentScreen === 'analysis' && name !== 'analysis') {
      this.views.analysis.deactivate();
    }
    if (this.currentScreen === 'stream' && name !== 'stream') {
      this.views.stream.deactivate();
    }
    if (options.category) {
      this.views[name].categoryId = options.category;
    }
    this.showScreen(name);
    this.views[name].activate?.();
    this.updateBackButtons();
  }

  /** Vuelve a la pantalla anterior de la pila; sin historial no navega. */
  async navigateBack() {
    const previous = this.navStack[this.navStack.length - 1];
    if (!previous) return;
    await this.navigate(previous, { fromHistory: true });
  }

  updateBackButtons() {
    const canGoBack = this.navStack.length > 0;
    for (const id of ['game-back', 'analysis-back', 'online-back', 'library-back', 'settings-back', 'history-back', 'catalog-back', 'profile-back', 'tournaments-back', 'stream-back']) {
      const button = document.getElementById(id);
      if (button) button.hidden = !canGoBack;
    }
  }

  showScreen(name) {
    document.querySelectorAll('.screen').forEach((screen) => {
      screen.classList.toggle('is-active', screen.id === `screen-${name}`);
    });
    document.querySelectorAll('[data-nav]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.nav === name);
    });
    this.currentScreen = name;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async startGame(options = {}) {
    const startFen = options.startFen ?? STANDARD_START_FEN;
    const startIssue = enginePositionIssue(startFen);
    if (startIssue) {
      showToast(t(enginePositionErrorMessageKey(startIssue)), 'error', 6000);
      return false;
    }
    if (this.activeGame && !this.activeGame.isOver && this.activeGame.ply > 0) {
      const confirmed = await confirmDialog({
        title: t('game.newGameConfirmTitle'),
        message: t('game.newGameConfirmText'),
        confirmLabel: t('common.confirm'),
      });
      if (!confirmed) return;
    }
    this.navigate('game');
    await this.views.game.startNew(options);
  }

  async continueSession() {
    const record = this.sessionRecord ?? loadSession();
    if (!record) {
      this.views.home.refresh();
      return;
    }
    if (record.result && record.result !== '*') {
      this.openAnalysisRecord(record);
      return;
    }
    this.navigate('game');
    await this.views.game.resume(record);
  }

  async closeActiveGame(outcome = 'save') {
    const game = this.activeGame;
    if (!game) return false;
    window.clearTimeout(this.sessionTimer);
    this.sessionTimer = null;
    if (outcome === 'lose') {
      const winner = game.playerColor === 'w' ? 'b' : 'w';
      game.end(winner, 'abandonment');
      this.autoSaveGame(game);
    } else {
      const record = this.saveGame(game, game.title || undefined);
      if (!record) return false;
    }
    this.activeGame = null;
    this.sessionRecord = null;
    clearSession();
    this.views.game?.closeCurrent?.();
    this.views.library?.refresh?.();
    this.views.home?.refresh?.();
    await this.navigate('home');
    return true;
  }

  openAnalysisGame(game, title = '') {
    if (!game) return;
    if (game.chess960) {
      showToast(t('analysis.chess960Unavailable'), 'info', 5000);
      return;
    }
    const pgn = game.toPgn();
    const normalized = pgn.trim();
    const record = listGames().find((item) => item.id === game.id)
      ?? listGames().find((item) => String(item.pgn ?? '').trim() === normalized)
      ?? null;
    this.views.analysis.loadPgn(pgn, {
      title: title || game.title,
      tutorProfile: game.tutorProfile,
      playerColor: game.playerColor,
      record,
    });
    this.navigate('analysis', { keepLoaded: true });
  }

  openAnalysisRecord(record) {
    if (!record) return;
    if (record.chess960 || isChess960Pgn(record.pgn)) {
      showToast(t('analysis.chess960Unavailable'), 'info', 5000);
      return;
    }
    this.views.analysis.loadRecord(record);
    this.navigate('analysis', { keepLoaded: true });
  }

  openAnalysisPgn(pgn, title = '') {
    if (isChess960Pgn(pgn)) {
      showToast(t('analysis.chess960Unavailable'), 'info', 5000);
      return;
    }
    this.views.analysis.loadPgn(pgn, { title });
    this.navigate('analysis', { keepLoaded: true });
  }

  openAnalysisLanding() {
    this.views.analysis?.showLanding?.();
    return this.navigate('analysis', { keepLoaded: true });
  }

  openAnalysisCurrent() {
    return this.openAnalysisLanding();
  }

  withStoredAnalysis(record) {
    if (!record || record.analysis) return record;
    const existing = listGames().find((game) => game.id === record.id);
    return existing?.analysis ? { ...record, analysis: existing.analysis } : record;
  }

  saveSessionFor(game) {
    if (!game || game !== this.activeGame) return;
    window.clearTimeout(this.sessionTimer);
    this.sessionTimer = window.setTimeout(() => {
      if (game !== this.activeGame) return;
      const record = this.withStoredAnalysis(game.toRecord());
      saveSession(record);
      this.sessionRecord = record;
      saveGameRecord(record);
      this.views.home?.refreshContinue?.();
      this.views.library?.refresh?.();
    }, 180);
  }

  flushSession() {
    if (this.activeGame) {
      const record = this.withStoredAnalysis(this.activeGame.toRecord());
      saveSession(record);
      saveGameRecord(record);
      this.sessionRecord = record;
    }
  }

  autoSaveGame(game) {
    if (!game) return null;
    const record = this.withStoredAnalysis(game.toRecord({ autoSaved: true }));
    saveGameRecord(record);
    saveSession(record);
    this.sessionRecord = record;
    this.views.home?.refreshContinue?.();
    this.views.library?.refresh?.();
    return record;
  }

  saveGame(game, title) {
    if (!game) return null;
    if (title) game.title = title;
    const record = this.withStoredAnalysis(game.toRecord({ autoSaved: false }));
    const saved = saveGameRecord(record);
    this.sessionRecord = record;
    saveSession(record);
    this.views.library?.refresh?.();
    this.views.home?.refreshContinue?.();
    return saved ? record : null;
  }

  saveGameAnalysis(game, snapshot) {
    if (!game || !snapshot) return null;
    const existing = listGames().find((item) => item.id === game.id);
    const fresh = game.toRecord({ autoSaved: existing?.autoSaved ?? true });
    const target = { ...(existing ?? {}), ...fresh, analysis: snapshot, updatedAt: Date.now() };
    saveGameRecord(target);
    if (this.activeGame === game || this.sessionRecord?.id === target.id) {
      this.sessionRecord = target;
      saveSession(target);
    }
    this.views.library?.refresh?.();
    this.views.home?.refresh?.();
    this.views.home?.refreshContinue?.();
    return target;
  }

  saveAnalysis({ pgn, title = '', record = null, snapshot = null } = {}) {
    if (!pgn || !snapshot) return null;
    const normalizedPgn = String(pgn).trim();
    let target = record ? { ...record } : null;
    if (this.activeGame) {
      let activePgn = '';
      try {
        activePgn = this.activeGame.toPgn().trim();
      } catch {
        activePgn = '';
      }
      if (activePgn === normalizedPgn) {
        const activeRecord = this.activeGame.toRecord();
        target = target ? { ...activeRecord, ...target } : activeRecord;
        if (title) target.title = title;
      }
    }
    if (!target) {
      const found = listGames().find((item) => String(item.pgn ?? '').trim() === normalizedPgn);
      if (found) target = { ...found };
    }
    if (!target) {
      const game = Game.fromPgn(pgn, { mode: 'analysis', playerColor: null });
      target = game.toRecord();
      if (title) target.title = title;
    }
    target.analysis = snapshot;
    target.updatedAt = Date.now();
    saveGameRecord(target);
    if (this.sessionRecord?.id === target.id) {
      this.sessionRecord = { ...this.sessionRecord, analysis: snapshot, updatedAt: target.updatedAt };
      saveSession(this.sessionRecord);
    }
    const stored = listGames().find((item) => item.id === target.id) ?? null;
    this.views.library?.refresh?.();
    this.views.home?.refresh?.();
    this.views.home?.refreshContinue?.();
    return stored;
  }

  /** Descarta el progreso de una partida y borra su autoguardado sin tocar la partida activa. */
  discardGameRecord(game) {
    if (!game) return;
    window.clearTimeout(this.sessionTimer);
    this.sessionTimer = null;
    deleteGameRecord(game.id);
    if (this.sessionRecord?.id === game.id) {
      clearSession();
      this.sessionRecord = null;
    }
    this.views.library?.refresh?.();
    this.views.home?.refreshContinue?.();
  }

  deleteGame(id) {
    const games = listGames();
    const remaining = games.filter((game) => game.id !== id);
    clearGameRecords();
    for (const game of remaining) saveGameRecord(game);
    if (this.activeGame?.id === id) {
      this.activeGame = null;
      window.clearTimeout(this.sessionTimer);
      this.sessionTimer = null;
    }
    if (this.sessionRecord?.id === id) {
      clearSession();
      this.sessionRecord = null;
    }
    this.views.library?.refresh?.();
    this.views.home?.refresh?.();
  }

  async ensurePlayEngine() {
    if (this.playEngine?.ready) return this.playEngine;
    if (this.playEngine && !this.playEngine.ready) this.playEngine = null;
    if (this.playEnginePromise) return this.playEnginePromise;
    const promise = this.createEngine('play').then((engine) => {
      this.playEngine = engine;
      return engine;
    }).catch((error) => {
      this.playEngine = null;
      throw error;
    }).finally(() => {
      if (this.playEnginePromise === promise) this.playEnginePromise = null;
    });
    this.playEnginePromise = promise;
    return promise;
  }

  async ensureAnalyst() {
    if (this.analyst?.engine?.ready) return this.analyst;
    if (this.analyst) {
      this.analyst = null;
      this.analysisEngine = null;
    }
    if (this.analysisEngine && !this.analysisEngine.ready) this.analysisEngine = null;
    if (this.analystPromise) return this.analystPromise;
    const promise = (async () => {
      if (!this.analysisEngine || !this.analysisEngine.ready) {
        this.analysisEngine = await this.createEngine('analysis');
      }
      const analyst = new Analyst(this.analysisEngine);
      await analyst.init();
      this.analyst = analyst;
      return analyst;
    })().catch((error) => {
      this.analyst = null;
      this.analysisEngine = null;
      throw error;
    }).finally(() => {
      if (this.analystPromise === promise) this.analystPromise = null;
    });
    this.analystPromise = promise;
    return promise;
  }

  /** Analyst en un Worker propio para el análisis rápido y de fondo de partidas completas. */
  async ensureGameAnalyst() {
    if (this.gameAnalyst?.engine?.ready) return this.gameAnalyst;
    if (this.gameAnalyst) this.gameAnalyst = null;
    if (this.gameAnalysisEngine && !this.gameAnalysisEngine.ready) this.gameAnalysisEngine = null;
    if (this.gameAnalystPromise) return this.gameAnalystPromise;
    const promise = (async () => {
      if (!this.gameAnalysisEngine || !this.gameAnalysisEngine.ready) {
        this.gameAnalysisEngine = await this.createEngine('game-analysis');
      }
      const analyst = new Analyst(this.gameAnalysisEngine);
      await analyst.init();
      this.gameAnalyst = analyst;
      return analyst;
    })().catch((error) => {
      this.gameAnalyst = null;
      this.gameAnalysisEngine = null;
      throw error;
    }).finally(() => {
      if (this.gameAnalystPromise === promise) this.gameAnalystPromise = null;
    });
    this.gameAnalystPromise = promise;
    return promise;
  }

  async createEngine(name) {
    const tryEngine = async (variant, timeout) => {
      const startedAt = performance.now();
      recordDiagnostic('engine_init_start', { name, variant });
      try {
        const engine = new EngineClient({ name, variant, debug: this.debug });
        await engine.init({ timeout });
        recordDiagnostic('engine_init_ok', { name, variant, ms: Math.round(performance.now() - startedAt) });
        return engine;
      } catch (error) {
        recordDiagnostic('engine_init_error', {
          name,
          variant,
          ms: Math.round(performance.now() - startedAt),
          message: error?.message ?? String(error),
        });
        throw error;
      }
    };
    try {
      return await tryEngine('wasm', 30000);
    } catch (error) {
      console.warn('WASM engine failed, trying ASM fallback', error);
      try {
        const engine = await tryEngine('asm', 90000);
        showToast(t('toast.engineFallback'), 'info', 5000);
        return engine;
      } catch (fallbackError) {
        console.error('Engine init failed', fallbackError);
        throw fallbackError;
      }
    }
  }

  playSound(type) {
    this.sound.play(type);
  }

  effectiveSpeechVolume(settings = this.settings, overrides = {}) {
    const sound = overrides.sound ?? settings.sound;
    if (!sound) return 0;
    const speechValue = Number(overrides.speechVolume ?? settings.speechVolume ?? 1);
    const masterValue = Number(overrides.soundVolume ?? settings.soundVolume ?? 1);
    const speechVolume = Number.isFinite(speechValue) ? Math.min(1, Math.max(0, speechValue)) : 1;
    const masterVolume = Number.isFinite(masterValue) ? Math.min(1, Math.max(0, masterValue)) : 1;
    return speechVolume * masterVolume;
  }

  applySpeechOutput(preview = {}) {
    this.speech.setVolume(this.effectiveSpeechVolume(this.settings, preview));
  }

  configureSpeech(settings) {
    this.speech.setLanguage(settings.language);
    this.speech.setEnabled(Boolean(settings.speechEnabled && settings.sound));
    this.speech.setMode(settings.speechEngine === 'system' ? 'web' : settings.speechEngine);
    this.speech.setWebVoice(settings.speechVoice);
    this.speech.setPiperVoice(settings.speechPiperVoice);
    this.speech.setVolume(this.effectiveSpeechVolume(settings));
  }

  resolveNeuralVoiceId(language = this.settings?.language) {
    const piper = this.speech?.piper;
    if (!piper?.supported) return null;
    const configured = this.speech.piperVoiceId;
    if (configured) {
      const voices = piper.getVoices?.() ?? [];
      if (voices.some((voice) => voice.id === configured && voice.lang === language)) return configured;
    }
    return piper.voiceForLanguage?.(language) ?? null;
  }

  shouldPrepareNeuralSpeech(settings = this.settings) {
    if (!settings) return false;
    if (settings.speechEngine !== 'piper') return false;
    if (!settings.speechEnabled || !settings.sound) return false;
    if (!this.speech?.piper?.supported) return false;
    return Boolean(this.resolveNeuralVoiceId(settings.language));
  }

  scheduleNeuralSpeechWarmup() {
    window.clearTimeout(this.speechWarmupTimer);
    this.speechWarmupTimer = null;
    if (!this.shouldPrepareNeuralSpeech()) {
      this.hideVoiceLoadingIndicator();
      return;
    }
    this.ensureNeuralVoiceReady().catch(() => {});
  }

  updateVoiceLoadingIndicator(status = {}) {
    const indicator = document.getElementById('voice-loading-indicator');
    if (!indicator) return;
    if (status.state === 'error') {
      this.voiceSynthesisShown = false;
      this.voiceInitialSynthesisDone = false;
      this.voiceSynthesisDoneVoiceId = '';
      this.hideVoiceLoadingIndicator();
      return;
    }
    if (status.voiceId && this.voiceSynthesisDoneVoiceId && status.voiceId !== this.voiceSynthesisDoneVoiceId) {
      this.voiceSynthesisShown = false;
      this.voiceInitialSynthesisDone = false;
      this.voiceSynthesisDoneVoiceId = '';
    }
    if (status.state === 'ready') {
      if (this.voiceSynthesisShown) {
        this.voiceInitialSynthesisDone = true;
        this.voiceSynthesisDoneVoiceId = status.voiceId || this.voiceSynthesisDoneVoiceId;
        this.voiceSynthesisShown = false;
      }
      this.hideVoiceLoadingIndicator();
      return;
    }
    if (this.voiceInitialSynthesisDone) return;
    if (status.state === 'loading' && status.voiceId && this.speech?.piper?.isLoaded?.(status.voiceId)) return;
    if (status.state !== 'loading' && status.state !== 'synthesizing') return;
    if (status.state === 'synthesizing') this.voiceSynthesisShown = true;
    const label = document.getElementById('voice-loading-label');
    const percentEl = document.getElementById('voice-loading-percent');
    const bar = document.getElementById('voice-loading-bar');
    const synthesizing = status.state === 'synthesizing';
    const hasProgress = !synthesizing && Number.isFinite(status.progress);
    const percent = hasProgress ? Math.max(0, Math.min(100, Math.round(status.progress * 100))) : null;
    indicator.hidden = false;
    indicator.classList.toggle('is-indeterminate', percent == null);
    if (label) {
      label.textContent = synthesizing
        ? t('settings.speechSynthesizing')
        : hasProgress
          ? t('settings.speechLoadingProgress', { percent })
          : t('settings.speechLoading');
    }
    if (percentEl) percentEl.textContent = percent == null ? '' : `${percent}%`;
    if (bar) bar.style.width = percent == null ? '' : `${percent}%`;
  }

  hideVoiceLoadingIndicator() {
    const indicator = document.getElementById('voice-loading-indicator');
    if (!indicator) return;
    indicator.hidden = true;
    indicator.classList.remove('is-indeterminate');
  }

  async ensureNeuralVoiceReady() {
    if (!this.shouldPrepareNeuralSpeech()) return false;
    const piper = this.speech.piper;
    const voiceId = this.resolveNeuralVoiceId();
    if (!voiceId) return false;
    if (piper.isLoaded?.(voiceId)) return true;
    if (this.speechPrewarmPromise && this.speechPrewarmVoiceId === voiceId) {
      return this.speechPrewarmPromise;
    }
    const previousPrewarming = this.speechPrewarming;
    this.speechPrewarming = true;
    const promise = Promise.resolve(piper.preload(voiceId))
      .catch(() => false)
      .finally(() => {
        this.speechPrewarming = previousPrewarming;
        if (this.speechPrewarmPromise === promise) {
          this.speechPrewarmPromise = null;
          this.speechPrewarmVoiceId = null;
        }
      });
    this.speechPrewarmPromise = promise;
    this.speechPrewarmVoiceId = voiceId;
    return promise;
  }

  /** Prepara en segundo plano la primera frase de una locución Piper y la cachea. */
  prepareSpeech(text, options = {}) {
    const normalized = normalizeSpeechText(text);
    if (!normalized || !this.shouldPrepareNeuralSpeech()) return Promise.resolve(false);
    const voiceId = this.resolveNeuralVoiceId();
    if (!voiceId) return Promise.resolve(false);
    const existing = this.speechPrepares.get(normalized);
    if (existing) return existing;
    const promise = this.ensureNeuralVoiceReady()
      .then((ready) => {
        if (!ready) return false;
        return this.speech.piper.prepareText(normalized, {
          ...options,
          voiceId,
          language: this.settings.language,
        });
      })
      .catch(() => false);
    this.speechPrepares.set(normalized, promise);
    promise.finally(() => {
      if (this.speechPrepares.get(normalized) === promise) this.speechPrepares.delete(normalized);
    });
    return promise;
  }

  speak(text, options = {}) {
    if (!this.speech.supported) {
      if (!options.silent) showToast(t('settings.speechUnsupported'), 'info');
      return Promise.resolve(false);
    }
    if (!this.settings.sound) return Promise.resolve(false);
    if (!options.force && !this.settings.speechEnabled) return Promise.resolve(false);
    const startSpeaking = () => this.speech.speak(text, {
      language: options.language ?? this.settings.language,
      onStatus: options.onStatus,
      onProgress: options.onProgress,
      onStart: options.onStart,
      onBoundary: options.onBoundary,
    }).then((ok) => {
      if (!ok && !options.silent) showToast(t('settings.speechNoLanguageVoice'), 'info');
      return ok;
    }).catch((error) => {
      console.error(error);
      recordDiagnostic('speech_error', { message: error?.message ?? String(error) });
      if (!options.silent) showToast(t('settings.speechError'), 'error');
      return false;
    });
    const normalized = normalizeSpeechText(text);
    const pendingPrepare = normalized ? this.speechPrepares.get(normalized) : null;
    if (!pendingPrepare) return startSpeaking();
    const requestBaseline = this.speech.requestId;
    return pendingPrepare.then(() => {
      if (this.speech.requestId !== requestBaseline) return false;
      return startSpeaking();
    });
  }

  getSpeechVoices() {
    return this.speech.getVoices();
  }

  getPiperVoices() {
    return this.speech.getPiperVoices();
  }

  getAnalystCached(fen, chess960 = false) {
    return this.analyst?.getCached(fen, 0, 3, chess960) ?? null;
  }

  showLanguageOptions() {
    const body = document.createElement('div');
    body.className = 'language-options';
    for (const language of LANGUAGES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `btn ${language.code === this.settings.language ? 'btn-primary' : 'btn-ghost'}`;
      button.textContent = language.label;
      button.addEventListener('click', () => {
        this.updateSetting({ language: language.code });
        showToast(t('toast.languageChanged'), 'success', 1500);
      });
      body.append(button);
    }
    showModal({ title: t('settings.languageLabel'), body, className: 'modal-small' });
  }

  showHelp() {
    const body = `
      <div class="help-sections">
        <section><h3>${icon('swords')}${t('help.moveTitle')}</h3><p>${t('help.moveText')}</p></section>
        <section><h3>${icon('graduation')}${t('help.tutorTitle')}</h3><p>${t('help.tutorText')}</p></section>
        <section><h3>${icon('chart')}${t('help.analysisTitle')}</h3><p>${t('help.analysisText')}</p></section>
        <section><h3>${icon('cpu')}${t('help.shortcutsTitle')}</h3><ul>
          <li>${t('help.shortcutArrows')}</li>
          <li>${t('help.shortcutHomeEnd')}</li>
          <li>${t('help.shortcutUndo')}</li>
          <li>${t('help.shortcutHint')}</li>
          <li>${t('help.shortcutFlip')}</li>
          <li>${t('help.shortcutEscape')}</li>
        </ul></section>
      </div>
    `;
    showModal({
      title: t('help.title'),
      body,
      actions: [
        { label: `${icon('edit')}${t('feedback.helpAction')}`, variant: 'btn-secondary', onClick: () => openFeedbackDialog() },
        { label: t('help.close'), variant: 'btn-primary', close: true },
      ],
    });
  }

  showLicenses() {
    const body = `
      <div class="license-list">
        <p class="license-author">${escapeHtml(t('settings.licenseAuthor'))}</p>
        <p>${t('settings.licenseIntro')}</p>
        <ul>
          <li>${t('settings.licenseStockfish')}</li>
          <li>${t('settings.licensePiper')}</li>
          <li>${t('settings.licenseChessjs')}</li>
          <li>${t('settings.licensePieces')}</li>
          <li>${t('settings.licensePiecesNonCommercial')}</li>
          <li>${t('settings.licenseFonts')}</li>
          <li>${t('settings.licenseIcons')}</li>
          <li>${t('settings.licenseProject')}</li>
        </ul>
      </div>
    `;
    showModal({ title: t('settings.licenseTitle'), body, actions: [{ label: t('common.close'), variant: 'btn-primary', close: true }] });
  }

  async restoreSharedGame(game) {
    if (!game) return null;
    if (this.activeGame && this.activeGame !== game && !this.activeGame.isOver && this.activeGame.ply > 0) {
      const confirmed = await confirmDialog({
        title: t('game.newGameConfirmTitle'),
        message: t('game.newGameConfirmText'),
        confirmLabel: t('common.confirm'),
      });
      if (!confirmed) return null;
    }
    this.speech?.cancel?.();
    if (game.sharedCommentaryLevel) updateSettings({ commentaryLevel: game.sharedCommentaryLevel });
    const record = game.toRecord();
    this.navigate('game');
    await this.views.game.resume(record);
    showToast(t('game.restoredToast'), 'success', 4000);
    return record;
  }

  showImportPgnDialog(options = {}) {
    const { saveToLibrary = false, onLoaded = null, sharedOnly = false } = options;
    const body = document.createElement('div');
    body.className = 'import-dialog';
    body.innerHTML = `
      <p class="modal-text">${t(sharedOnly ? 'game.pasteText' : 'analysis.importText')}</p>
      <label class="field-label" for="pgn-textarea">${sharedOnly ? t('game.pasteGame') : 'PGN'}</label>
      <textarea id="pgn-textarea" rows="8" placeholder="${escapeHtml(t(sharedOnly ? 'game.pastePlaceholder' : 'analysis.pgnPlaceholder'))}"></textarea>
      <div class="import-row">
        <label class="btn btn-ghost btn-sm file-button">
          ${icon('upload')}<span>${t('analysis.chooseFile')}</span>
          <input type="file" id="pgn-file" accept=".pgn,.txt,text/plain" hidden>
        </label>
        <span class="import-error" id="pgn-error" hidden></span>
      </div>
      ${sharedOnly ? '' : `<div class="import-url-block">
        <label class="field-label" for="pgn-url">${t('analysis.importUrlLabel')}</label>
        <div class="import-url-row">
          <input type="url" id="pgn-url" placeholder="${escapeHtml(t('analysis.importUrlPlaceholder'))}" autocomplete="off" spellcheck="false">
          <button class="btn btn-secondary btn-sm" type="button" id="pgn-url-load">${icon('download')}<span>${t('analysis.importUrlButton')}</span></button>
        </div>
        <p class="field-help">${t('analysis.importUrlHelp')}</p>
        <span class="import-error" id="pgn-url-error" hidden></span>
      </div>`}
    `;
    let modal;
    modal = showModal({
      title: t(sharedOnly ? 'game.pasteTitle' : 'analysis.importTitle'),
      body,
      className: 'modal-pgn',
      actions: [
        { label: t('common.cancel'), variant: 'btn-ghost', onClick: () => {} },
        {
          label: t(sharedOnly ? 'game.pasteAction' : 'analysis.loadPgn'),
          variant: 'btn-primary',
          primary: true,
          close: false,
          onClick: async () => {
            const textarea = body.querySelector('#pgn-textarea');
            const errorEl = body.querySelector('#pgn-error');
            const pgn = textarea.value.trim();
            if (!pgn) {
              errorEl.textContent = t(sharedOnly ? 'game.invalidShare' : 'analysis.invalidPgn');
              errorEl.hidden = false;
              return;
            }
            if (hasGameShareTag(pgn)) {
              let sharedGame = null;
              try {
                sharedGame = Game.fromShareText(pgn);
              } catch {
                sharedGame = null;
              }
              if (!sharedGame) {
                errorEl.textContent = t('game.invalidShare');
                errorEl.hidden = false;
                return;
              }
              modal.close();
              await this.restoreSharedGame(sharedGame);
              return;
            }
            if (sharedOnly) {
              errorEl.textContent = t('game.invalidShare');
              errorEl.hidden = false;
              return;
            }
            try {
              const probe = new Chess();
              probe.loadPgn(pgn);
              if (!probe.history().length && !probe.getHeaders().FEN) throw new Error('empty');
            } catch {
              errorEl.textContent = t('analysis.invalidPgn');
              errorEl.hidden = false;
              return;
            }
            let record = null;
            if (saveToLibrary) {
              const game = Game.fromPgn(pgn, { mode: 'analysis', playerColor: null });
              record = game.toRecord();
              saveGameRecord(record);
              this.views.library?.refresh?.();
              this.views.home?.refresh?.();
            }
            modal.close();
            showToast(t('analysis.importedToast'), 'success');
            if (onLoaded) onLoaded({ pgn, record });
            else if (record) this.openAnalysisRecord(record);
            else this.openAnalysisPgn(pgn);
          },
        },
      ],
    });
    const fileInput = body.querySelector('#pgn-file');
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      const text = await file.text();
      body.querySelector('#pgn-textarea').value = text;
    });
    const urlInput = body.querySelector('#pgn-url');
    const urlButton = body.querySelector('#pgn-url-load');
    const urlError = body.querySelector('#pgn-url-error');
    if (urlInput && urlButton && urlError) {
      urlButton.addEventListener('click', async () => {
        const raw = urlInput.value.trim();
        urlError.hidden = true;
        if (!/^https?:\/\//i.test(raw)) {
          urlError.textContent = t('analysis.importUrlInvalid');
          urlError.hidden = false;
          return;
        }
        urlButton.disabled = true;
        const label = urlButton.querySelector('span');
        if (label) label.textContent = t('analysis.importUrlLoading');
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
          const response = await fetch(raw, { cache: 'no-store', signal: controller.signal });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const text = (await response.text()).trim();
          if (!text) throw new Error('empty');
          body.querySelector('#pgn-textarea').value = text.slice(0, 500000);
          showToast(t('analysis.importUrlFetched'), 'success', 2200);
        } catch {
          urlError.textContent = t('analysis.importUrlError');
          urlError.hidden = false;
        } finally {
          clearTimeout(timer);
          urlButton.disabled = false;
          if (label) label.textContent = t('analysis.importUrlButton');
        }
      });
    }
    // No robar el foco si el usuario ya ha empezado a escribir en la URL u otro campo.
    setTimeout(() => {
      const textarea = body.querySelector('#pgn-textarea');
      if (!textarea) return;
      const active = document.activeElement;
      if (active && active !== document.body && body.contains(active) && active !== textarea) return;
      textarea.focus();
    }, 60);
  }

  clearSavedGames() {
    window.clearTimeout(this.sessionTimer);
    this.sessionTimer = null;
    this.activeGame = null;
    this.sessionRecord = null;
    this.views.game?.stopTimer?.();
    clearGameRecords();
    clearSession();
    this.views.library?.refresh?.();
    this.views.home?.refresh?.();
  }

  exportAllGames() {
    const games = listGames();
    if (!games.length) {
      showToast(t('toast.noSavedGames'), 'info');
      return;
    }
    downloadText('ajedrez-partidas.json', exportAllGames(), 'application/json');
    showToast(t('toast.saved'), 'success');
  }

  exportDiagnostics() {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    downloadText(`ajedrez-diagnostico-${stamp}.json`, buildDiagnosticsReport(), 'application/json');
    showToast(t('settings.diagnosticsDownloaded'), 'success');
  }

  clearDiagnosticsLog() {
    clearDiagnosticLog();
    this.views.settings?.refreshDiagnostics?.();
    showToast(t('settings.diagnosticsCleared'), 'success');
  }

  resetAllSettings() {
    resetSettings();
    this.settings = getSettings();
    this.views.settings?.refresh?.();
  }
}

function modalIsOpen() {
  return Boolean(document.querySelector('.modal-backdrop.visible'));
}

let errorDialogOpen = false;

function isIgnorableRuntimeError(error) {
  const message = String(error?.message ?? error ?? '');
  return /ResizeObserver loop|AbortError|NS_BINDING_ABORTED|The user aborted a request|Script error\./i.test(message);
}

function reportApplicationError(error, context, title) {
  if (errorDialogOpen || isIgnorableRuntimeError(error)) return;
  errorDialogOpen = true;
  const normalized = error instanceof Error ? error : new Error(String(error ?? 'Error'));
  recordDiagnostic('app_error', {
    message: normalized.message,
    context,
    stack: normalized.stack?.slice(0, 600) ?? '',
  });
  showErrorReportDialog(normalized, {
    context,
    title,
    onClose: () => {
      errorDialogOpen = false;
    },
  });
}

window.addEventListener('error', (event) => {
  if (!event.error) return;
  reportApplicationError(event.error, t('errors.runtimeContext'), t('errors.runtimeTitle'));
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason instanceof Error ? event.reason : new Error(String(event.reason ?? 'Error'));
  reportApplicationError(reason, t('errors.runtimeContext'), t('errors.runtimeTitle'));
});

const app = new App();
window.ajedrezApp = app;

app.boot().catch((error) => {
  console.error(error);
  reportApplicationError(error, t('errors.bootContext'), t('errors.bootTitle'));
});
