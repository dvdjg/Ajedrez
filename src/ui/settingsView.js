/**
 * @file src/ui/settingsView.js
 * @summary Ajustes de apariencia, tablero, piezas, motor, análisis, sonido y voz.
 * @requires settings, ChessBoard, SpeechPlayer y componentes.
 * @usedBy App.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { t } from '../core/i18n/index.js';
import { getSettings, updateSettings, resetSettings } from '../core/settings.js';
import { BOARD_THEMES, PIECE_SETS } from '../core/settings.js';
import { confirmDialog, showToast } from './components.js';
import { ChessBoard } from './board.js';
import { applyBoardAppearance } from './render.js';
import { voiceMatchesLanguage } from './speech.js';
import { isValidStartFen, START_POSITIONS } from '../core/startPositions.js';
import { enginePositionIssue, enginePositionErrorMessageKey } from '../core/positionSupport.js';
import { openBoardEditorDialog } from './boardEditorView.js';

const PREVIEW_MOVES = 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be7 f3 O-O';

/** Ajustes de apariencia, tablero, piezas, motor, análisis, sonido y voz con previsualización. */
export class SettingsView {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('screen-settings');
    this.boardThemes = document.getElementById('settings-themes');
    this.piecesGrid = document.getElementById('settings-pieces');
    this.appearanceGroup = document.getElementById('settings-appearance');
    this.customColors = document.getElementById('settings-custom-colors');
    this.previewContainer = document.getElementById('settings-preview');
    this.depthSelect = document.getElementById('settings-depth');
    this.speechToggle = document.getElementById('settings-speech');
    this.speechEngine = document.getElementById('settings-speech-engine');
    this.speechVoice = document.getElementById('settings-speech-voice');
    this.speechNote = document.getElementById('settings-speech-note');
    this.speechTest = document.getElementById('settings-speech-test');
    this.speechVolume = document.getElementById('settings-speech-volume');
    this.speechVolumeValue = document.getElementById('settings-speech-volume-value');
    this.narratePlayer = document.getElementById('settings-narrate-player');
    this.commentaryLevel = document.getElementById('settings-commentary-level');
    this.updateChecks = document.getElementById('settings-update-checks');
    this.showClocksToggle = document.getElementById('settings-show-clocks');
    this.clockDesignSelect = document.getElementById('settings-clock-design');
    this.startPositionSelect = document.getElementById('settings-start-position');
    this.customFenInput = document.getElementById('settings-custom-fen');
    this.applyFenButton = document.getElementById('settings-apply-fen');
    this.speechDownloadRow = document.getElementById('settings-speech-download-row');
    this.speechDownload = document.getElementById('settings-speech-download');
    this.speechDownloadLabel = document.getElementById('settings-speech-download-label');
    this.speechPackNote = document.getElementById('settings-speech-pack-note');
    this.downloadVoiceId = null;
    this.downloadingVoice = false;
    this.downloadCheck = 0;
    this.bind();
    this.buildPreview();
    this.renderThemes();
    this.renderPieces();
    this.refresh();
  }

  bind() {
    document.getElementById('settings-back').addEventListener('click', () => this.app.navigateBack());
    this.boardThemes.addEventListener('click', (event) => {
      const button = event.target.closest('[data-theme]');
      if (!button) return;
      updateSettings({ boardTheme: button.dataset.theme });
    });
    this.piecesGrid.addEventListener('click', (event) => {
      const button = event.target.closest('[data-pieces]');
      if (!button) return;
      updateSettings({ pieceSet: button.dataset.pieces });
    });
    this.appearanceGroup.addEventListener('click', (event) => {
      const button = event.target.closest('[data-appearance]');
      if (!button) return;
      updateSettings({ appearance: button.dataset.appearance });
    });
    document.getElementById('settings-light-square').addEventListener('input', (event) => this.setCustomColor('light', event.target.value));
    document.getElementById('settings-dark-square').addEventListener('input', (event) => this.setCustomColor('dark', event.target.value));
    document.getElementById('settings-accent').addEventListener('input', (event) => this.setCustomColor('accent', event.target.value));
    const toggles = {
      'settings-coordinates': 'showCoordinates',
      'settings-legal-moves': 'showLegalMoves',
      'settings-last-move': 'highlightLastMove',
      'settings-animations': 'animations',
      'settings-sound': 'sound',
      'settings-show-eval': 'showEval',
      'settings-auto-tutor': 'autoTutor',
      'settings-arrows': 'showArrows',
      'settings-expanded-tools': 'expandedGameTools',
    };
    for (const [id, key] of Object.entries(toggles)) {
      document.getElementById(id).addEventListener('change', (event) => {
        updateSettings({ [key]: event.target.checked });
      });
    }
    this.depthSelect.addEventListener('change', () => {
      updateSettings({ analysisDepth: this.depthSelect.value });
    });
    this.startPositionSelect.addEventListener('change', () => {
      if (this.startPositionSelect.value === 'custom') {
        const fen = this.customFenInput.value.trim();
        if (!isValidStartFen(fen)) {
          showToast(t('settings.startPositionInvalid'), 'info');
          return;
        }
        const issue = enginePositionIssue(fen);
        if (issue) {
          showToast(t(enginePositionErrorMessageKey(issue)), 'error', 6000);
          return;
        }
      }
      updateSettings({ startPositionId: this.startPositionSelect.value });
    });
    this.applyFenButton.addEventListener('click', () => {
      const fen = this.customFenInput.value.trim();
      if (!isValidStartFen(fen)) {
        showToast(t('settings.startPositionInvalid'), 'error');
        return;
      }
      const issue = enginePositionIssue(fen);
      if (issue) {
        showToast(t(enginePositionErrorMessageKey(issue)), 'error', 6000);
        return;
      }
      updateSettings({ startPositionId: 'custom', customStartFen: fen });
      this.startPositionSelect.value = 'custom';
      showToast(t('settings.startPositionSaved'), 'success');
    });
    document.getElementById('settings-open-editor').addEventListener('click', () => this.openBoardEditor());
    this.speechToggle.addEventListener('change', () => {
      updateSettings({ speechEnabled: this.speechToggle.checked });
    });
    this.speechEngine.addEventListener('change', () => {
      updateSettings({ speechEngine: this.speechEngine.value });
    });
    this.speechVolume.addEventListener('input', () => {
      const percent = Number(this.speechVolume.value);
      this.speechVolumeValue.textContent = `${percent}%`;
      this.app.speech.setVolume(percent / 100);
    });
    this.speechVolume.addEventListener('change', () => {
      updateSettings({ speechVolume: Number(this.speechVolume.value) / 100 });
    });
    this.speechVoice.addEventListener('change', () => {
      const mode = getSettings().speechEngine;
      if (mode === 'piper') updateSettings({ speechPiperVoice: this.speechVoice.value });
      else if (mode === 'system') updateSettings({ speechVoice: this.speechVoice.value });
    });
    this.showClocksToggle.addEventListener('change', () => {
      updateSettings({ showClocks: this.showClocksToggle.checked });
    });
    this.clockDesignSelect.addEventListener('change', () => {
      updateSettings({ clockDesign: this.clockDesignSelect.value });
    });
    this.updateChecks.addEventListener('change', () => {
      const enabled = this.updateChecks.checked;
      updateSettings({ checkUpdates: enabled });
      if (enabled) this.app.checkForUpdates?.();
    });
    this.narratePlayer.addEventListener('change', () => {
      updateSettings({ narratePlayerMoves: this.narratePlayer.checked });
    });
    this.commentaryLevel.addEventListener('change', () => {
      updateSettings({ commentaryLevel: this.commentaryLevel.value });
    });
    this.speechDownload.addEventListener('click', () => this.downloadSpeechVoice());
    this.speechTest.addEventListener('click', () => {
      if (!this.app.speech.supported) {
        showToast(t('settings.speechUnsupported'), 'info');
        return;
      }
      this.app.speak(t('settings.speechTestText'), { force: true });
    });
    document.getElementById('settings-reset').addEventListener('click', async () => {
      const confirmed = await confirmDialog({
        title: t('settings.resetTitle'),
        message: t('settings.resetText'),
        confirmLabel: t('settings.resetSettings'),
      });
      if (!confirmed) return;
      resetSettings();
      this.refresh();
      showToast(t('settings.resetDone'), 'success');
    });
    document.getElementById('settings-clear-games').addEventListener('click', async () => {
      const confirmed = await confirmDialog({
        title: t('settings.clearGamesTitle'),
        message: t('settings.clearGamesText'),
        confirmLabel: t('common.delete'),
        danger: true,
      });
      if (!confirmed) return;
      this.app.clearSavedGames();
      showToast(t('settings.clearGamesDone'), 'success');
    });
    document.getElementById('settings-export').addEventListener('click', () => this.app.exportAllGames());
    document.getElementById('settings-check-updates').addEventListener('click', () => this.app.checkForUpdates?.({ manual: true }));
    document.getElementById('settings-licenses').addEventListener('click', () => this.app.showLicenses());
  }

  buildPreview() {
    const chess = new Chess();
    for (const san of PREVIEW_MOVES.split(' ')) chess.move(san);
    this.previewBoard = new ChessBoard(this.previewContainer, {
      fen: chess.fen(),
      interactive: false,
      orientation: 'w',
      showCoordinates: true,
      pieceSet: getSettings().pieceSet,
      animate: false,
    });
    applyBoardAppearance(this.previewContainer, getSettings(), this.previewBoard);
  }

  activate() {
    this.refresh();
  }

  refresh() {
    const settings = getSettings();
    this.root.querySelectorAll('[data-i18n]').forEach((element) => {
      element.textContent = t(element.dataset.i18n);
    });
    this.root.querySelectorAll('[data-i18n-html]').forEach((element) => {
      element.innerHTML = t(element.dataset.i18nHtml);
    });
    this.refreshThemes(settings);
    this.refreshPieces(settings);
    this.refreshAppearanceButtons(settings);
    this.refreshToggles(settings);
    this.depthSelect.value = settings.analysisDepth;
    this.commentaryLevel.value = settings.commentaryLevel;
    this.speechToggle.checked = settings.speechEnabled;
    const speechPercent = Math.round((settings.speechVolume ?? 1) * 100);
    this.speechVolume.value = String(speechPercent);
    this.speechVolumeValue.textContent = `${speechPercent}%`;
    this.narratePlayer.checked = settings.narratePlayerMoves;
    this.startPositionSelect.value = START_POSITIONS.some((item) => item.id === settings.startPositionId) || settings.startPositionId === 'custom' ? settings.startPositionId : 'standard';
    this.customFenInput.value = settings.customStartFen || '';
    this.refreshSpeechVoices(settings);
    this.refreshSpeechDownload(settings);
    document.getElementById('settings-light-square').value = settings.customBoard.light;
    document.getElementById('settings-dark-square').value = settings.customBoard.dark;
    document.getElementById('settings-accent').value = settings.customBoard.accent;
    applyBoardAppearance(this.previewContainer, settings, this.previewBoard);
    this.customColors.classList.toggle('is-custom', settings.boardTheme === 'custom');
    document.querySelectorAll('[data-language-select]').forEach((select) => {
      select.value = settings.language;
    });
  }

  refreshLanguage() {
    this.refresh();
  }

  async refreshSpeechDownload(settings = getSettings()) {
    const piper = this.app.speech?.piper;
    const mode = this.speechEngine.value;
    const voiceId = this.speechVoice.value || piper?.voiceForLanguage(settings.language);
    const show = Boolean(piper?.supported && piper?.hasRemoteBase() && mode === 'piper' && voiceId);
    this.downloadVoiceId = show ? voiceId : null;
    this.speechDownloadRow.hidden = !show;
    if (!show) {
      this.speechPackNote.textContent = '';
      return;
    }
    const checkId = ++this.downloadCheck;
    const cached = await piper.isVoiceCached(voiceId);
    if (checkId !== this.downloadCheck || this.downloadingVoice) return;
    this.speechDownload.hidden = cached;
    this.speechDownload.disabled = cached;
    this.speechDownloadLabel.textContent = t('settings.speechDownload');
    this.speechPackNote.textContent = cached ? t('settings.speechDownloadReady') : t('settings.speechDownloadNeeded');
  }

  async downloadSpeechVoice() {
    const piper = this.app.speech?.piper;
    const voiceId = this.downloadVoiceId;
    if (!piper || !voiceId || this.downloadingVoice) return;
    this.downloadingVoice = true;
    this.speechDownload.disabled = true;
    this.speechDownloadLabel.textContent = t('settings.speechDownloading');
    this.speechPackNote.textContent = t('settings.speechDownloading');
    try {
      await piper.downloadVoice(voiceId, {
        onProgress: (loaded, total) => {
          if (this.downloadVoiceId !== voiceId || !total) return;
          this.speechPackNote.textContent = `${t('settings.speechDownloading')} ${Math.min(100, Math.round((loaded / total) * 100))}%`;
        },
      });
      showToast(t('settings.speechDownloaded'), 'success');
    } catch (error) {
      console.warn('No se pudo descargar la voz', error);
      showToast(t('settings.speechDownloadError'), 'error', 3600);
    } finally {
      this.downloadingVoice = false;
      await this.refreshSpeechDownload(getSettings());
    }
  }

  renderThemes() {
    this.boardThemes.innerHTML = '';
    for (const theme of BOARD_THEMES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'theme-option';
      button.dataset.theme = theme.id;
      const colors = theme.id === 'custom' ? getSettings().customBoard : theme;
      button.innerHTML = `
        <span class="theme-swatch">
          <span style="--swatch-light:${colors.light}"></span>
          <span style="--swatch-dark:${colors.dark}"></span>
          <span style="--swatch-dark:${colors.dark}"></span>
          <span style="--swatch-light:${colors.light}"></span>
        </span>
        <span class="theme-option-name">${t(theme.nameKey)}</span>
      `;
      this.boardThemes.append(button);
    }
  }

  refreshThemes(settings) {
    this.boardThemes.querySelectorAll('[data-theme]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.theme === settings.boardTheme);
      const name = button.querySelector('.theme-option-name');
      const theme = BOARD_THEMES.find((item) => item.id === button.dataset.theme);
      if (name && theme) name.textContent = t(theme.nameKey);
    });
  }

  renderPieces() {
    this.piecesGrid.innerHTML = '';
    for (const set of PIECE_SETS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'piece-option';
      button.dataset.pieces = set.id;
      button.innerHTML = `
        <img src="assets/pieces/${set.id}/wN.svg" alt="">
        <img src="assets/pieces/${set.id}/bK.svg" alt="">
        <span>${t(set.nameKey)}</span>
      `;
      this.piecesGrid.append(button);
    }
  }

  refreshSpeechVoices(settings = getSettings()) {
    const supported = Boolean(this.app.speech?.supported);
    this.speechToggle.disabled = !supported;
    this.speechEngine.disabled = !supported;
    const piperSupported = Boolean(this.app.speech?.piper?.supported);
    const modes = [
      ['auto', t('settings.speechEngineAuto')],
      ['system', t('settings.speechEngineSystem')],
    ];
    if (piperSupported) modes.push(['piper', t('settings.speechEnginePiper')]);
    this.speechEngine.innerHTML = modes.map(([value, label]) => `<option value="${value}">${label}</option>`).join('');
    const selectedMode = settings.speechEngine === 'piper' && !piperSupported ? 'auto' : settings.speechEngine;
    this.speechEngine.value = selectedMode;
    if (!supported) {
      this.speechVoice.innerHTML = '';
      this.speechVoice.disabled = true;
      this.speechTest.disabled = true;
      this.speechNote.textContent = t('settings.speechUnsupported');
      return;
    }
    const mode = selectedMode;
    const webVoices = this.app.getSpeechVoices()
      .filter((voice) => voiceMatchesLanguage(voice, settings.language))
      .sort((a, b) => (a.lang ?? '').localeCompare(b.lang ?? '') || (a.name ?? '').localeCompare(b.name ?? ''));
    const piperVoices = piperSupported
      ? this.app.getPiperVoices().filter((voice) => voice.lang === settings.language)
      : [];
    this.speechVoice.innerHTML = '';
    this.speechVoice.disabled = mode === 'auto';
    const auto = document.createElement('option');
    auto.value = '';
    auto.textContent = t('settings.speechAutomatic');
    this.speechVoice.append(auto);
    if (mode === 'piper') {
      if (!piperVoices.length) {
        this.speechVoice.disabled = true;
        this.speechTest.disabled = true;
        this.speechNote.textContent = t('settings.speechPiperLanguageUnsupported');
        return;
      }
      for (const voice of piperVoices) {
        const option = document.createElement('option');
        option.value = voice.id;
        option.textContent = t(voice.labelKey);
        this.speechVoice.append(option);
      }
      this.speechVoice.value = piperVoices.some((voice) => voice.id === settings.speechPiperVoice)
        ? settings.speechPiperVoice
        : '';
      this.speechTest.disabled = false;
      this.speechNote.textContent = t('settings.speechPiperHelp');
      return;
    }
    for (const voice of webVoices) {
      const option = document.createElement('option');
      option.value = voice.voiceURI;
      option.textContent = `${voice.name} — ${voice.lang}`;
      this.speechVoice.append(option);
    }
    if (mode === 'system') {
      this.speechVoice.disabled = false;
      if (settings.speechVoice && webVoices.some((voice) => voice.voiceURI === settings.speechVoice)) {
        this.speechVoice.value = settings.speechVoice;
      }
      const available = webVoices.length > 0;
      this.speechTest.disabled = !available;
      this.speechNote.textContent = available ? '' : t('settings.speechNoLanguageVoice');
    } else {
      this.speechVoice.disabled = true;
      const available = webVoices.length > 0 || piperVoices.length > 0;
      this.speechTest.disabled = !available;
      this.speechNote.textContent = webVoices.length
        ? t('settings.speechUsingSystem')
        : piperVoices.length
          ? t('settings.speechUsingPiper')
          : t('settings.speechNoLanguageVoice');
    }
  }

  refreshPieces(settings) {
    this.piecesGrid.querySelectorAll('[data-pieces]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.pieces === settings.pieceSet);
      const set = PIECE_SETS.find((item) => item.id === button.dataset.pieces);
      const label = button.querySelector('span');
      if (set && label) label.textContent = t(set.nameKey);
    });
  }

  refreshAppearanceButtons(settings) {
    this.appearanceGroup.querySelectorAll('[data-appearance]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.appearance === settings.appearance);
    });
  }

  refreshToggles(settings) {
    document.getElementById('settings-coordinates').checked = settings.showCoordinates;
    document.getElementById('settings-legal-moves').checked = settings.showLegalMoves;
    document.getElementById('settings-last-move').checked = settings.highlightLastMove;
    document.getElementById('settings-animations').checked = settings.animations;
    document.getElementById('settings-sound').checked = settings.sound;
    document.getElementById('settings-expanded-tools').checked = Boolean(settings.expandedGameTools);
    document.getElementById('settings-show-eval').checked = settings.showEval;
    document.getElementById('settings-auto-tutor').checked = settings.autoTutor;
    document.getElementById('settings-arrows').checked = settings.showArrows;
    this.updateChecks.checked = settings.checkUpdates;
    this.showClocksToggle.checked = settings.showClocks !== false;
    this.clockDesignSelect.value = settings.clockDesign || 'classic';
  }

  openBoardEditor() {
    const selected = this.startPositionSelect.value;
    const preset = START_POSITIONS.find((item) => item.id === selected);
    const current = selected === 'custom' ? this.customFenInput.value.trim() : preset?.fen;
    const fen = isValidStartFen(current) ? current : START_POSITIONS[0].fen;
    openBoardEditorDialog({
      fen,
      applyLabel: t('settings.editorApply'),
      engineApply: true,
      onApply: (value) => {
        this.customFenInput.value = value;
        updateSettings({ startPositionId: 'custom', customStartFen: value });
        this.startPositionSelect.value = 'custom';
        showToast(t('settings.startPositionSaved'), 'success');
      },
      onPlay: (value) => {
        const chess = new Chess(value);
        this.app.startGame({
          mode: 'engine',
          color: chess.turn(),
          startFen: value,
          levelId: getSettings().preferredLevel,
          tutorId: getSettings().preferredTutor,
        });
      },
      onAnalyze: (value) => {
        const chess = new Chess(value);
        this.app.openAnalysisPgn(chess.pgn(), t('boardEditor.title'));
      },
    });
  }

  setCustomColor(kind, value) {
    const customBoard = { ...getSettings().customBoard, [kind]: value };
    updateSettings({ customBoard, boardTheme: 'custom' });
    this.renderThemes();
  }
}
