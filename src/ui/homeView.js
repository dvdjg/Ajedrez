/**
 * @file src/ui/homeView.js
 * @summary Portada: configuración de partida, tablero de muestra, tutores, continuar y biblioteca reciente.
 * @requires DOM, settings, niveles, tutores, storage y ChessBoard.
 * @usedBy App.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { gamesCountLabel, getLanguage, moveCountLabel, t } from '../core/i18n/index.js';
import { LEVELS, TIME_CONTROLS } from '../core/levels.js';
import { openingDisplayName } from '../core/openings.js';
import { getSettings, updateSettings } from '../core/settings.js';
import { STANDARD_START_FEN } from '../core/startPositions.js';
import { CURIOSITIES } from '../core/curiosities.js';
import { listGames } from '../core/storage.js';
import { hasCustomGameTitle } from '../core/titles.js';
import { DEFAULT_TUTOR } from '../core/tutors.js';
import { DEFAULT_RIVAL, RIVALS, getRival } from '../core/rivals.js';
import { HUMAN_RIVAL_ID, humanRatingLabel } from '../core/humanRival.js';
import { rivalAvatarSvg } from './rivalAvatar.js';
import { loadProfile, loadProgress, getProgressStats } from '../core/profile.js';
import { renderProfileAvatar } from './avatar.js';
import { formatDate } from '../core/util.js';
import { icon, showToast } from './components.js';
import { openBoardEditorDialog } from './boardEditorView.js';
import { ChessBoard } from './board.js';
import { applyBoardAppearance, recordResultInfo } from './render.js';
import { diamondBadgeHtml } from './diamondBadge.js';
import { commentaryLevelLabel } from '../core/game.js';

const HERO_PGN_MOVES = 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be7 f3 O-O Qd2 Nbd7 O-O-O b5';

/** Portada: configuración de nueva partida, tablero de muestra, tutores, continuar y biblioteca reciente. */
export class HomeView {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('screen-home');
    this.color = getSettings().preferredColor ?? 'w';
    this.levelIndex = Math.max(1, LEVELS.findIndex((level) => level.id === getSettings().preferredLevel) + 1);
    this.timeControlId = getSettings().preferredTime ?? 'none';
    this.tutorId = getSettings().preferredTutor ?? DEFAULT_TUTOR;
    this.rivalId = getSettings().preferredRival ?? DEFAULT_RIVAL;
    this.currentViewSettings = getSettings();
    this.curiosityIndex = -1;
    this.cacheElements();
    this.bind();
    this.buildHeroBoard();
    this.bindHeroBoardResize();
  }

  cacheElements() {
    this.colorGroup = document.getElementById('home-color');
    this.levelRange = document.getElementById('home-level');
    this.levelName = document.getElementById('home-level-name');
    this.levelDescription = document.getElementById('home-level-description');
    this.levelElo = document.getElementById('home-level-elo');
    this.timeChips = document.getElementById('home-time');
    this.levelBlock = document.getElementById('home-level-block');
    this.levelLabel = document.getElementById('home-level-label');
    this.rivalNote = document.getElementById('home-rival-note');
    this.rivalPickHelp = document.getElementById('home-rival-pick-help');
    this.rivalGrid = document.getElementById('home-rival');
    this.rivalName = document.getElementById('home-rival-name');
    this.rivalDescription = document.getElementById('home-rival-description');
    this.continueSlot = document.getElementById('home-continue');
    this.libraryList = document.getElementById('home-library-list');
    this.librarySubtitle = document.getElementById('home-library-subtitle');
    this.installCard = document.getElementById('install-card');
    this.installButton = document.getElementById('install-pwa');
    this.installHint = document.getElementById('install-pwa-hint');
    this.deferredInstall = null;
    this.installAttempted = false;
  }

  bind() {
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      this.deferredInstall = event;
      this.installAttempted = false;
      this.refreshInstall();
    });
    window.addEventListener('appinstalled', () => {
      this.deferredInstall = null;
      this.installAttempted = false;
      this.refreshInstall();
      showToast(t('install.installedToast'), 'success', 3200);
    });
    this.installButton.addEventListener('click', async () => {
      const promptEvent = this.deferredInstall;
      if (!promptEvent) return;
      this.installButton.disabled = true;
      let choice = null;
      try {
        await Promise.resolve(promptEvent.prompt?.());
        choice = await Promise.resolve(promptEvent.userChoice ?? null);
      } catch {
        this.deferredInstall = null;
        this.installAttempted = true;
        this.installButton.disabled = false;
        showToast(t('install.promptError'), 'error', 4200);
        this.refreshInstall();
        return;
      }
      this.installButton.disabled = false;
      this.deferredInstall = null;
      if (choice?.outcome === 'accepted') {
        showToast(t('install.startedToast'), 'info', 3400);
      } else {
        this.installAttempted = true;
        showToast(t('install.dismissedToast'), 'info', 4200);
      }
      this.refreshInstall();
    });
    document.getElementById('hero-start')?.addEventListener('click', () => this.quickStart());
    document.getElementById('btn-start-engine')?.addEventListener('click', () => this.quickStart());
    document.getElementById('home-open-editor').addEventListener('click', () => this.openBoardEditor());
    document.getElementById('home-paste-game')?.addEventListener('click', () => this.app.showImportPgnDialog({ sharedOnly: true }));
    document.getElementById('card-tournaments').addEventListener('click', () => this.app.navigate('tournaments'));
    document.getElementById('card-profile').addEventListener('click', () => this.app.navigate('profile'));
    document.getElementById('card-catalog').addEventListener('click', () => this.app.navigate('catalog'));
    document.getElementById('card-history').addEventListener('click', () => this.app.navigate('history'));
    document.getElementById('card-analysis').addEventListener('click', () => this.app.openAnalysisCurrent());
    document.getElementById('card-online').addEventListener('click', () => this.app.navigate('online'));
    this.colorGroup.addEventListener('click', (event) => {
      const button = event.target.closest('[data-color]');
      if (!button) return;
      this.color = button.dataset.color;
      this.syncColor();
      updateSettings({ preferredColor: this.color }, { silent: true });
    });
    this.levelRange.addEventListener('input', () => {
      this.levelIndex = Number(this.levelRange.value);
      this.syncLevel();
      updateSettings({ preferredLevel: this.currentLevel.id }, { silent: true });
    });
    this.rivalGrid.addEventListener('click', (event) => {
      const button = event.target.closest('[data-rival]');
      if (!button) return;
      this.rivalId = getRival(button.dataset.rival).id;
      updateSettings({ preferredRival: this.rivalId }, { silent: true });
      this.syncRival();
    });
    this.libraryList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-game-id]');
      if (!button) return;
      const record = listGames().find((game) => game.id === button.dataset.gameId);
      if (record) this.app.openAnalysisRecord(record);
    });
    document.getElementById('home-curiosity-next')?.addEventListener('click', () => this.showCuriosity());
  }

  get currentLevel() {
    return LEVELS[Math.min(LEVELS.length - 1, Math.max(0, this.levelIndex - 1))];
  }

  buildHeroBoard() {
    const chess = new Chess();
    for (const san of HERO_PGN_MOVES.split(' ')) chess.move(san);
    this.heroBoard = new ChessBoard(document.getElementById('hero-board'), {
      fen: chess.fen(),
      interactive: false,
      orientation: 'w',
      showCoordinates: false,
      pieceSet: getSettings().pieceSet,
      animate: false,
    });
    this.applyHeroAppearance();
  }

  applyHeroAppearance() {
    const settings = getSettings();
    applyBoardAppearance(this.heroBoard.root, settings, this.heroBoard);
    this.heroBoard.setShowCoordinates(false);
    this.heroBoard.setInteractive(false);
  }

  bindHeroBoardResize() {
    this.resizeObserver = new ResizeObserver(() => this.applyHeroAppearance());
    this.resizeObserver.observe(this.heroBoard.root);
  }

  refreshInstall() {
    if (!this.installCard) return;
    const standalone = window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator.standalone === true;
    this.installCard.hidden = Boolean(standalone);
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const apkLink = document.getElementById('install-apk');
    if (ios && !standalone) {
      const title = this.installCard.querySelector('[data-i18n="install.title"]');
      if (title) title.textContent = t('install.iosTitle');
      this.installButton.hidden = true;
      if (apkLink) apkLink.hidden = true;
      if (this.installHint) {
        this.installHint.textContent = t('install.iosHint');
        this.installHint.hidden = false;
      }
      return;
    }
    const userAgent = navigator.userAgent ?? '';
    const edgeAndroid = /Android/i.test(userAgent) && /EdgA\/|Edg\//.test(userAgent);
    const title = this.installCard.querySelector('[data-i18n="install.title"]');
    if (title) title.textContent = t('install.title');
    if (apkLink) apkLink.hidden = false;
    this.installButton.hidden = !this.deferredInstall;
    if (this.installHint) {
      const hintKey = edgeAndroid
        ? (this.installAttempted ? 'install.edgeAndroidDismissed' : 'install.edgeAndroidHint')
        : 'install.pwaHint';
      this.installHint.textContent = t(hintKey);
      this.installHint.hidden = Boolean(this.deferredInstall) && !edgeAndroid;
    }
  }

  activate() {
    this.refreshInstall();
    this.refresh();
    this.showCuriosity();
  }

  showCuriosity() {
    if (!CURIOSITIES.length) return;
    let index = Math.floor(Math.random() * CURIOSITIES.length);
    if (CURIOSITIES.length > 1 && index === this.curiosityIndex) index = (index + 1) % CURIOSITIES.length;
    this.curiosityIndex = index;
    const language = getLanguage();
    const item = CURIOSITIES[index];
    const text = item[language] || item.es;
    const element = document.getElementById('home-curiosity-text');
    if (element) element.textContent = text;
  }

  refresh() {
    this.currentViewSettings = getSettings();
    this.root.querySelectorAll('[data-i18n]').forEach((element) => {
      element.textContent = t(element.dataset.i18n);
    });
    this.root.querySelectorAll('[data-i18n-html]').forEach((element) => {
      element.innerHTML = t(element.dataset.i18nHtml);
    });
    this.syncColor();
    this.syncLevel();
    this.renderRivals();
    this.syncRival();
    this.renderTimeControls();
    this.refreshContinue();
    this.refreshProfileCard();
    this.renderLibrary();
    this.applyHeroAppearance();
  }

  refreshLanguage() {
    this.refresh();
  }

  syncColor() {
    this.colorGroup.querySelectorAll('[data-color]').forEach((button) => {
      const active = button.dataset.color === this.color;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-checked', String(active));
    });
  }

  syncLevel() {
    const level = this.currentLevel;
    const rival = getRival(this.rivalId);
    this.levelRange.value = String(this.levelIndex);
    this.levelRange.style.setProperty('--fill', `${((this.levelIndex - 1) / (LEVELS.length - 1)) * 100}%`);
    this.levelLabel.textContent = rival.id === HUMAN_RIVAL_ID ? t('home.humanLevelLabel') : t('home.levelLabel');
    this.levelName.textContent = t(`level.${level.id}.name`);
    this.levelDescription.textContent = t(`level.${level.id}.description`);
    this.levelElo.textContent = rival.id === HUMAN_RIVAL_ID
      ? t('home.humanLevelStrength', { band: humanRatingLabel(level.id) })
      : t('home.levelStrength', { elo: level.elo });
  }

  refreshProfileCard() {
    const profile = loadProfile();
    const stats = getProgressStats(loadProgress());
    const avatar = document.getElementById('home-profile-avatar');
    if (avatar) avatar.innerHTML = renderProfileAvatar(profile.avatar);
    const name = document.getElementById('home-profile-name');
    if (name) name.textContent = profile.displayName || `@${profile.username}`;
    const bio = document.getElementById('home-profile-bio');
    if (bio) bio.textContent = profile.bio || `Logros limpios: ${stats.clean} · Actividades: ${stats.total}`;
  }

  renderRivals() {
    this.rivalGrid.innerHTML = '';
    const fixedIds = RIVALS.filter((rival) => rival.id !== 'standard' && rival.id !== HUMAN_RIVAL_ID).map((rival) => rival.id);
    const groups = [
      { id: 'engine', labelKey: 'home.rivalGroupEngine', metaKey: 'home.rivalMetaEngine', ids: ['standard'] },
      { id: 'human', labelKey: 'home.rivalGroupHuman', metaKey: 'home.rivalMetaHuman', ids: [HUMAN_RIVAL_ID] },
      { id: 'styles', labelKey: 'home.rivalGroupStyles', metaKey: 'home.rivalMetaFixed', ids: fixedIds },
    ];
    for (const group of groups) {
      const section = document.createElement('div');
      section.className = 'rival-group';
      section.dataset.rivalGroup = group.id;
      const label = document.createElement('span');
      label.className = 'rival-group-label';
      label.textContent = t(group.labelKey);
      const grid = document.createElement('div');
      grid.className = 'rival-grid';
      for (const rivalId of group.ids) {
        const rival = getRival(rivalId);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `rival-option rival-option-${group.id}`;
        button.dataset.rival = rival.id;
        button.setAttribute('role', 'radio');
        button.setAttribute('aria-checked', String(rival.id === this.rivalId));
        const avatar = document.createElement('span');
        avatar.className = 'rival-avatar';
        avatar.innerHTML = rivalAvatarSvg(rival.avatar);
        const text = document.createElement('span');
        text.className = 'rival-option-text';
        const name = document.createElement('span');
        name.className = 'rival-option-name';
        name.textContent = t(`rivals.${rival.id}.name`);
        const meta = document.createElement('small');
        meta.className = 'rival-option-meta';
        meta.textContent = t(group.metaKey);
        text.append(name, meta);
        button.append(avatar, text);
        grid.append(button);
      }
      section.append(label, grid);
      this.rivalGrid.append(section);
    }
  }

  syncRival() {
    const rival = getRival(this.rivalId);
    this.rivalGrid.querySelectorAll('[data-rival]').forEach((button) => {
      const active = button.dataset.rival === rival.id;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-checked', String(active));
    });
    this.rivalName.textContent = `${t(`rivals.${rival.id}.name`)}${rival.elo ? ` · ${rival.elo} Elo` : ''}${rival.id === HUMAN_RIVAL_ID ? ` · ${humanRatingLabel(this.currentLevel.id)} Lichess` : ''}`;
    this.rivalDescription.textContent = t(`rivals.${rival.id}.description`);
    const flexibleLevel = rival.id === 'standard' || rival.id === HUMAN_RIVAL_ID;
    this.levelBlock.hidden = !flexibleLevel;
    this.rivalNote.hidden = flexibleLevel;
    this.rivalPickHelp.hidden = false;
    this.syncLevel();
  }

  renderTimeControls() {
    this.timeChips.innerHTML = '';
    for (const control of TIME_CONTROLS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chip';
      button.dataset.time = control.id;
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', String(control.id === this.timeControlId));
      button.classList.toggle('is-active', control.id === this.timeControlId);
      const label = document.createElement('span');
      label.textContent = t(control.id === 'none' ? 'time.none' : control.label);
      const detail = document.createElement('small');
      detail.textContent = t(control.detailKey);
      button.append(label, detail);
      button.addEventListener('click', () => {
        this.timeControlId = control.id;
        updateSettings({ preferredTime: control.id }, { silent: true });
        this.renderTimeControls();
      });
      this.timeChips.append(button);
    }
  }

  refreshContinue() {
    const record = this.app.sessionRecord;
    if (!record) {
      this.continueSlot.hidden = true;
      return;
    }
    const finished = record.result && record.result !== '*';
    const moves = record.moves ?? 0;
    const result = recordResultInfo(record);
    this.continueSlot.hidden = false;
    this.continueSlot.innerHTML = `
      <span class="continue-icon">${icon(finished ? 'chart' : 'play')}</span>
      <div class="continue-info">
        <strong>${this.escape(hasCustomGameTitle(record) ? record.title : t('home.continueTitle'))}</strong>
        <small>${record.chess960 ? 'Chess960 · ' : ''}${moveCountLabel(moves)} · ${t(result.textKey)}${record.updatedAt ? ` · ${formatDate(record.updatedAt, true)}` : ''}</small>
      </div>
      <div class="continue-actions">
        <span class="result-badge ${result.kind}">${t(result.textKey)}</span>
        <button class="btn btn-secondary btn-sm" type="button" id="continue-session">${icon(finished ? 'chart' : 'play')}<span>${t(finished ? 'home.viewGame' : 'common.continue')}</span></button>
      </div>
    `;
    this.continueSlot.querySelector('#continue-session').addEventListener('click', () => {
      if (finished) this.app.openAnalysisRecord(record);
      else this.app.continueSession();
    });
  }

  renderLibrary() {
    const games = listGames().slice(0, 3);
    this.libraryList.innerHTML = '';
    this.librarySubtitle.textContent = games.length
      ? gamesCountLabel(listGames().length)
      : t('home.noGames');
    if (!games.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-inline';
      empty.innerHTML = `${t('home.noGames')} ${t('home.noGamesHint')}`;
      this.libraryList.append(empty);
      return;
    }
    for (const record of games) {
      const result = recordResultInfo(record);
      const card = document.createElement('button');
      card.type = 'button';
      const hasTitle = hasCustomGameTitle(record);
      card.className = `mini-game${hasTitle ? ' is-titled' : ''}`;
      card.dataset.gameId = record.id;
      const opening = record.opening
        ? openingDisplayName(record.opening, getLanguage())
        : record.chess960 ? t('library.chess960Start') : t('game.openingUnknown');
      const diamond = diamondBadgeHtml(record, { small: true });
      const commentary = record.commentaryMax
        ? t('library.commentarySummary', { level: commentaryLevelLabel(record.commentaryMax) })
        : '';
      card.innerHTML = `
        ${hasTitle ? `<span class="mini-game-title">${icon('book')}${this.escape(record.title)}</span>` : ''}
        <div class="mini-game-top">
          <span class="mini-game-players">${this.escape(record.white || t('common.white'))} — ${this.escape(record.black || t('common.black'))}</span>
          <span class="mini-game-badges"><span class="result-badge ${result.kind}">${t(result.textKey)}</span>${diamond}</span>
        </div>
        <span class="mini-game-opening">${this.escape(opening)}</span>
        <div class="mini-game-meta"><span>${moveCountLabel(record.moves ?? 0)}</span><span>·</span><span>${formatDate(record.updatedAt ?? record.createdAt)}</span>${commentary ? `<span>·</span><span class="mini-game-commentary">${this.escape(commentary)}</span>` : ''}</div>
      `;
      this.libraryList.append(card);
    }
  }

  /** Abre el editor visual para iniciar una partida con una apertura o FEN concreto. */
  openBoardEditor() {
    this.app.speech?.cancel?.();
    openBoardEditorDialog({
      fen: STANDARD_START_FEN,
      engineApply: true,
      allowChess960: true,
      playerColor: this.color === 'b' ? 'b' : 'w',
      onPlay: (fen, meta = {}) => {
        const chess = new Chess(fen);
        this.app.startGame({
          mode: 'engine',
          color: meta.color === 'b' || meta.color === 'w' ? meta.color : chess.turn(),
          startFen: fen,
          chess960: Boolean(meta.chess960),
          levelId: this.currentLevel.id,
          timeControlId: this.timeControlId,
          tutorId: this.tutorId,
          rivalId: this.rivalId,
        });
      },
      onAnalyze: (fen, meta = {}) => {
        if (meta.chess960) return;
        const chess = new Chess(fen);
        this.app.openAnalysisPgn(chess.pgn(), t('boardEditor.title'));
      },
    });
  }

  quickStart() {
    const color = this.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : this.color;
    this.app.startGame({
      mode: 'engine',
      startFen: STANDARD_START_FEN,
      color,
      levelId: this.currentLevel.id,
      timeControlId: this.timeControlId,
      tutorId: this.tutorId,
      rivalId: this.rivalId,
    });
  }

  escape(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }
}
