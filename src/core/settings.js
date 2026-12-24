/**
 * @file src/core/settings.js
 * @summary Ajustes persistentes, temas, piezas, apariencia y suscripción a cambios.
 * @requires localStorage y DOM.
 * @usedBy App, todas las vistas y SpeechPlayer.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { isSupportedLanguage, setLanguage } from './i18n/index.js';

const SETTINGS_KEY = 'ajedrez.settings.v1';

export const BOARD_THEMES = [
  { id: 'bosque', nameKey: 'settings.themeForest', light: '#ebecd0', dark: '#779556', accent: '#e3c56b', label: '#1f2b22' },
  { id: 'madera', nameKey: 'settings.themeWood', light: '#f0d9b5', dark: '#b58863', accent: '#e5b65a', label: '#3a2a1c' },
  { id: 'oceano', nameKey: 'settings.themeOcean', light: '#dee3e6', dark: '#8ca2ad', accent: '#8fd0d8', label: '#1c2d33' },
  { id: 'marmol', nameKey: 'settings.themeMarble', light: '#e9e6df', dark: '#a8a49c', accent: '#9bb7d4', label: '#2a2824' },
  { id: 'noche', nameKey: 'settings.themeNight', light: '#4a5058', dark: '#272b31', accent: '#e0b15c', label: '#eef0f2' },
  { id: 'coral', nameKey: 'settings.themeCoral', light: '#f2d5cf', dark: '#c98b7e', accent: '#f0d08a', label: '#3b2521' },
  { id: 'custom', nameKey: 'settings.themeCustom', light: '#f0d9b5', dark: '#b58863', accent: '#e3c56b', label: '#2a2118' },
];

export const WOOD_TEXTURES = [
  { id: 'roble', nameKey: 'settings.woodOak', file: 'roble.svg', verticalFile: 'roble-vertical.svg' },
  { id: 'nogal', nameKey: 'settings.woodWalnut', file: 'nogal.svg', verticalFile: 'nogal-vertical.svg' },
  { id: 'cerezo', nameKey: 'settings.woodCherry', file: 'cerezo.svg', verticalFile: 'cerezo-vertical.svg' },
  { id: 'arce', nameKey: 'settings.woodMaple', file: 'arce.svg', verticalFile: 'arce-vertical.svg' },
  { id: 'pino', nameKey: 'settings.woodPine', file: 'pino.svg', verticalFile: 'pino-vertical.svg' },
  { id: 'ebano', nameKey: 'settings.woodEbony', file: 'ebano.svg', verticalFile: 'ebano-vertical.svg' },
];
export const WOOD_GRAINS = ['horizontal', 'vertical'];

export const FONT_SIZES = [
  { id: 'small', labelKey: 'settings.textSizeSmall', short: 'A−' },
  { id: 'normal', labelKey: 'settings.textSizeNormal', short: 'A' },
  { id: 'large', labelKey: 'settings.textSizeLarge', short: 'A+' },
  { id: 'xlarge', labelKey: 'settings.textSizeXLarge', short: 'A++' },
  { id: 'xxlarge', labelKey: 'settings.textSizeXXLarge', short: 'A+++' },
];

export const PAGE_ZOOMS = [
  { id: '80', scale: 0.8, label: '80 %', short: '80%' },
  { id: '90', scale: 0.9, label: '90 %', short: '90%' },
  { id: '100', scale: 1, label: '100 %', short: '100%' },
  { id: '110', scale: 1.1, label: '110 %', short: '110%' },
  { id: '125', scale: 1.25, label: '125 %', short: '125%' },
  { id: '150', scale: 1.5, label: '150 %', short: '150%' },
];

export const PIECE_SETS = [
  { id: 'merida', nameKey: 'settings.piecesMerida' },
  { id: 'cburnett', nameKey: 'settings.piecesClassic' },
  { id: 'chessnut', nameKey: 'settings.piecesModern' },
  { id: 'rhosgfx', nameKey: 'settings.piecesRhosgfx' },
  { id: 'firi', nameKey: 'settings.piecesFiri' },
  { id: 'spatial', nameKey: 'settings.piecesSpatial' },
  { id: 'kiwen-suwi', nameKey: 'settings.piecesKiwen' },
  { id: 'mpchess', nameKey: 'settings.piecesMpchess' },
  { id: 'tatiana', nameKey: 'settings.piecesTatiana' },
  { id: 'staunty', nameKey: 'settings.piecesStaunty' },
  { id: 'monarchy', nameKey: 'settings.piecesMonarchy' },
  { id: 'governor', nameKey: 'settings.piecesGovernor' },
  { id: 'gioco', nameKey: 'settings.piecesGioco' },
  { id: 'fresca', nameKey: 'settings.piecesFresca' },
];

export const PIECE_SET_EXTENSIONS = Object.freeze({ monarchy: 'webp' });

export function pieceFileExtension(pieceSet) {
  return PIECE_SET_EXTENSIONS[pieceSet] ?? 'svg';
}

export function pieceAssetName(pieceSet, code) {
  return `${pieceSet}/${code}.${pieceFileExtension(pieceSet)}`;
}

export const DEFAULT_SETTINGS = {
  version: 4,
  language: 'es',
  fontSize: 'normal',
  pageZoom: '100',
  appearance: 'auto',
  boardTheme: 'bosque',
  pieceSet: 'merida',
  woodLight: 'none',
  woodDark: 'none',
  woodGrain: 'horizontal',
  customBoard: { light: '#f0d9b5', dark: '#b58863', accent: '#e3c56b' },
  showCoordinates: true,
  showLegalMoves: true,
  animations: true,
  highlightLastMove: true,
  sound: true,
  soundVolume: 1,
  showClocks: true,
  clockDesign: 'classic',
  showEval: true,
  autoTutor: true,
  showArrows: true,
  preferredLevel: 'intermedio',
  preferredColor: 'w',
  preferredTime: 'none',
  preferredTutor: 'balanced',
  preferredRival: 'standard',
  speechEnabled: true,
  narratePlayerMoves: true,
  expandedGameTools: false,
  commentaryLevel: 'normal',
  onlineNarrator: 'off',
  checkUpdates: true,
  speechEngine: 'auto',
  speechVoice: '',
  speechPiperVoice: '',
  speechVolume: 1,
};

let cache = null;
const listeners = new Set();

export function loadSettings() {
  if (cache) return cache;
  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') ?? {};
  } catch {
    stored = {};
  }
  cache = {
    ...DEFAULT_SETTINGS,
    ...stored,
    customBoard: { ...DEFAULT_SETTINGS.customBoard, ...(stored.customBoard ?? {}) },
  };
  // Migración v1→v2: la narración automática pasa a estar activa por defecto.
  // Se aplica una sola vez; después el usuario puede desactivarla en Ajustes.
  if ((stored.version ?? 1) < 2) {
    cache.speechEnabled = true;
    cache.version = 2;
    persist();
  }
  if ((stored.version ?? 1) < 3) {
    // v3: el rival por defecto del tutor vuelve a Stockfish clásico si había quedado un perfil humano.
    if (!stored.preferredRival || stored.preferredRival === 'garrulo') cache.preferredRival = 'standard';
    cache.version = 3;
    persist();
  }
  if ((stored.version ?? 1) < 4) {
    // v4: la posición inicial deja de ser global; se elige por partida en Configurar posición.
    delete cache.startPositionId;
    delete cache.customStartFen;
    cache.version = 4;
    persist();
  }
  delete cache.analysisDepth;
  if (!isSupportedLanguage(cache.language)) cache.language = DEFAULT_SETTINGS.language;
  if (!FONT_SIZES.some((font) => font.id === cache.fontSize)) cache.fontSize = DEFAULT_SETTINGS.fontSize;
  if (!PAGE_ZOOMS.some((zoom) => zoom.id === cache.pageZoom)) cache.pageZoom = DEFAULT_SETTINGS.pageZoom;
  if (!PIECE_SETS.some((set) => set.id === cache.pieceSet)) cache.pieceSet = DEFAULT_SETTINGS.pieceSet;
  if (!WOOD_TEXTURES.some((wood) => wood.id === cache.woodLight)) cache.woodLight = 'none';
  if (!WOOD_TEXTURES.some((wood) => wood.id === cache.woodDark)) cache.woodDark = 'none';
  if (!WOOD_GRAINS.includes(cache.woodGrain)) cache.woodGrain = 'horizontal';
  const soundVolume = Number(cache.soundVolume);
  cache.soundVolume = Number.isFinite(soundVolume)
    ? Math.min(1, Math.max(0, soundVolume))
    : DEFAULT_SETTINGS.soundVolume;
  const speechVolume = Number(cache.speechVolume);
  cache.speechVolume = Number.isFinite(speechVolume)
    ? Math.min(1, Math.max(0, speechVolume))
    : DEFAULT_SETTINGS.speechVolume;
  cache.expandedGameTools = Boolean(cache.expandedGameTools);
  return cache;
}

export function getSettings() {
  return loadSettings();
}

/** Fusiona ajustes, persiste y notifica a los suscriptores salvo `options.silent`. */
export function updateSettings(patch, options = {}) {
  const next = typeof patch === 'function' ? patch(loadSettings()) : patch;
  cache = {
    ...loadSettings(),
    ...next,
    customBoard: { ...loadSettings().customBoard, ...(next.customBoard ?? {}) },
  };
  persist();
  applySettings(cache);
  if (!options.silent) {
    for (const listener of listeners) listener(cache);
  }
  return cache;
}

export function resetSettings() {
  cache = { ...DEFAULT_SETTINGS, customBoard: { ...DEFAULT_SETTINGS.customBoard } };
  persist();
  applySettings(cache);
  for (const listener of listeners) listener(cache);
  return cache;
}

export function onSettingsChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function applySettings(settings = loadSettings()) {
  document.documentElement.dataset.appearance = resolveAppearance(settings.appearance);
  document.documentElement.dataset.textSize = FONT_SIZES.some((font) => font.id === settings.fontSize) ? settings.fontSize : DEFAULT_SETTINGS.fontSize;
  const pageZoom = PAGE_ZOOMS.find((zoom) => zoom.id === settings.pageZoom) ?? PAGE_ZOOMS.find((zoom) => zoom.id === DEFAULT_SETTINGS.pageZoom);
  document.documentElement.dataset.pageZoom = pageZoom.id;
  document.documentElement.style.setProperty('--page-zoom', String(pageZoom.scale));
  document.documentElement.dataset.boardTheme = settings.boardTheme;
  document.documentElement.dataset.pieceSet = settings.pieceSet;
  document.documentElement.dataset.clockDesign = settings.clockDesign || 'classic';
  setLanguage(settings.language, { silent: true });
  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  if (media && !applySettings.listening) {
    applySettings.listening = true;
    media.addEventListener?.('change', () => {
      const current = loadSettings();
      if (current.appearance === 'auto') {
        document.documentElement.dataset.appearance = resolveAppearance('auto');
      }
    });
  }
}

export function getWoodTexture(id) {
  return WOOD_TEXTURES.find((wood) => wood.id === id) ?? null;
}

export function getBoardTheme(settings = loadSettings()) {
  const theme = BOARD_THEMES.find((item) => item.id === settings.boardTheme) ?? BOARD_THEMES[0];
  if (theme.id === 'custom') {
    return {
      ...theme,
      light: settings.customBoard.light,
      dark: settings.customBoard.dark,
      accent: settings.customBoard.accent,
    };
  }
  return theme;
}

export function resolveAppearance(appearance) {
  if (appearance === 'light' || appearance === 'dark') return appearance;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function persist() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(cache));
  } catch {
  }
}
