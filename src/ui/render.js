/**
 * @file src/ui/render.js
 * @summary Funciones de render sin estado para barras de jugador, listas de jugadas, coach, evaluación y finales.
 * @requires DOM, i18n, ajustes y chess.js.
 * @usedBy GameView, AnalysisView y OnlineView.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { t, piece } from '../core/i18n/index.js';
import { getBoardTheme, getWoodTexture, pieceAssetName } from '../core/settings.js';
import { formatClock, oppositeColor } from '../core/util.js';
import { rivalAvatarSvg } from './rivalAvatar.js';
import { figurineNotation, figurineSan } from '../core/moveText.js';

const PIECE_ORDER = { q: 0, r: 1, b: 2, n: 3, p: 4 };
const WOOD_TEXTURE_BASE = new URL('../../assets/textures/wood/', import.meta.url);

function woodTextureImage(id, vertical = false) {
  const wood = getWoodTexture(id);
  if (!wood) return 'none';
  return `url("${new URL(vertical ? wood.verticalFile : wood.file, WOOD_TEXTURE_BASE).href}")`;
}

/** Aplica las texturas de madera elegidas a las casillas claras y/u oscuras. */
export function applyBoardWood(root, settings) {
  if (!root) return;
  const vertical = settings?.woodGrain === 'vertical';
  const light = woodTextureImage(settings?.woodLight, vertical);
  const dark = woodTextureImage(settings?.woodDark, vertical);
  root.style.setProperty('--sq-light-wood', light);
  root.style.setProperty('--sq-dark-wood', dark);
  root.style.setProperty('--editor-light-wood', light);
  root.style.setProperty('--editor-dark-wood', dark);
}

/** Aplica tema, texturas, piezas, coordenadas, movimientos legales y animaciones a un tablero. */
export function applyBoardAppearance(root, settings, board = null) {
  const theme = getBoardTheme(settings);
  if (root) {
    root.style.setProperty('--sq-light', theme.light);
    root.style.setProperty('--sq-dark', theme.dark);
    root.style.setProperty('--board-accent', theme.accent);
    root.style.setProperty('--board-label', theme.label);
    applyBoardWood(root, settings);
  }
  if (board) {
    board.setPieceSet(settings.pieceSet);
    board.setShowCoordinates(settings.showCoordinates);
    board.setShowLegal(settings.showLegalMoves);
    board.setAnimations(settings.animations);
  }
}

export function renderPlayerBar(container, data) {
  if (!container) return;
  const {
    name,
    subtitle,
    color,
    active = false,
    captured = [],
    material = 0,
    clockMs = null,
    showClock = false,
    countUp = false,
    low = false,
    pieceSet = 'merida',
    isEngine = false,
    rivalId = null,
  } = data;
  container.innerHTML = '';
  container.classList.toggle('is-active', active);

  const identity = document.createElement('div');
  identity.className = 'player-id';
  const avatar = document.createElement('span');
  avatar.className = 'player-avatar';
  if (rivalId) {
    avatar.classList.add('is-rival');
    avatar.innerHTML = rivalAvatarSvg(rivalId);
  } else {
    const avatarImg = document.createElement('img');
    avatarImg.src = `assets/pieces/${pieceAssetName(pieceSet, `${color}K`)}`;
    avatarImg.alt = '';
    avatar.append(avatarImg);
  }
  const text = document.createElement('div');
  const strong = document.createElement('strong');
  strong.textContent = name;
  const small = document.createElement('small');
  small.textContent = subtitle ?? (isEngine ? 'Stockfish 19' : '');
  text.append(strong, small);
  identity.append(avatar, text);

  const capturedEl = document.createElement('div');
  capturedEl.className = 'captured';
  capturedEl.setAttribute('aria-label', t('game.captured'));
  const sorted = [...captured].sort((a, b) => PIECE_ORDER[a] - PIECE_ORDER[b]);
  for (const type of sorted) {
    const img = document.createElement('img');
    img.src = `assets/pieces/${pieceAssetName(pieceSet, `${oppositeColor(color)}${type.toUpperCase()}`)}`;
    img.alt = piece(type, 'nom');
    capturedEl.append(img);
  }

  const materialEl = document.createElement('span');
  materialEl.className = 'material-diff';
  if (material > 0) {
    materialEl.textContent = t('game.materialAdvantage', { value: material });
  }

  const clock = document.createElement('div');
  clock.className = 'clock-pill';
  clock.classList.toggle('is-countup', Boolean(countUp));
  if (!showClock) {
    clock.classList.add('is-hidden');
  } else {
    clock.textContent = formatClock(clockMs ?? 0, !countUp && (clockMs ?? 0) < 20000);
    clock.classList.toggle('is-active', active);
    clock.classList.toggle('is-low', Boolean(low));
    clock.setAttribute('aria-label', `${name}: ${clock.textContent}`);
  }

  container.append(identity, capturedEl, materialEl, clock);
}

export function renderMoveList(container, options) {
  if (!container) return;
  const {
    moves = [],
    qualities = [],
    activeMoveIndex = -1,
    clickable = false,
    onSelectMove = null,
  } = options;
  container.innerHTML = '';
  if (!moves.length) {
    const empty = document.createElement('p');
    empty.className = 'move-empty';
    empty.textContent = t('game.movesTabEmpty');
    container.append(empty);
    return;
  }
  let activeButton = null;
  for (let index = 0; index < moves.length; index += 2) {
    const row = document.createElement('div');
    row.className = 'move-row';
    const number = document.createElement('span');
    number.className = 'move-number';
    number.textContent = `${index / 2 + 1}.`;
    row.append(number);
    for (let offset = 0; offset < 2; offset += 1) {
      const moveIndex = index + offset;
      const move = moves[moveIndex];
      if (!move) {
        const placeholder = document.createElement('span');
        placeholder.className = 'move-btn';
        row.append(placeholder);
        continue;
      }
      const quality = qualities[moveIndex] ?? null;
      const button = document.createElement(clickable ? 'button' : 'span');
      if (clickable) button.type = 'button';
      button.className = 'move-btn';
      if (moveIndex === activeMoveIndex) {
        button.classList.add('is-current');
        activeButton = button;
      }
      button.dataset.moveIndex = String(moveIndex);
      button.title = quality ? t(`quality.${quality.key}`) : move.san;
      const san = document.createElement('span');
      san.className = 'san';
      san.textContent = figurineSan(move.san, move.color ?? (moveIndex % 2 === 0 ? 'w' : 'b'));
      button.append(san);
      if (quality) {
        const badge = document.createElement('span');
        badge.className = `quality quality-${quality.key}`;
        badge.textContent = quality.symbol;
        badge.title = t(`quality.${quality.key}`);
        button.append(badge);
      }
      if (clickable) {
        button.addEventListener('click', () => onSelectMove?.(moveIndex));
      }
      row.append(button);
    }
    container.append(row);
  }
  if (activeButton) {
    requestAnimationFrame(() => {
      // Desplaza solo la lista interna; nunca la página que contiene el tablero.
      const item = activeButton.getBoundingClientRect();
      const view = container.getBoundingClientRect();
      if (item.top < view.top) container.scrollTop -= view.top - item.top;
      else if (item.bottom > view.bottom) container.scrollTop += item.bottom - view.bottom;
    });
  } else if (clickable) {
    requestAnimationFrame(() => {
      container.scrollTop = container.scrollHeight;
    });
  }
}

export function renderCoachFeed(container, entries, playerColor, options = {}) {
  if (!container) return;
  container.innerHTML = '';
  if (!entries?.length) {
    const empty = document.createElement('div');
    empty.className = 'coach-empty';
    empty.innerHTML = `<span class="empty-icon"><svg class="ic"><use href="#i-graduation"></use></svg></span><p>${t('game.coachEmpty')}</p>`;
    container.append(empty);
    return;
  }
  for (const entry of entries) {
    const card = document.createElement('article');
    card.className = 'coach-entry';
    if (entry.color === playerColor) card.classList.add('is-player');
    else card.classList.add('is-engine');
    const head = document.createElement('div');
    head.className = 'coach-entry-head';
    const moveLabel = document.createElement('span');
    moveLabel.className = 'coach-move';
    moveLabel.textContent = `${Math.floor(entry.ply / 2) + 1}${entry.color === 'w' ? '.' : '…'} ${figurineSan(entry.san ?? '', entry.color)}`;
    const side = document.createElement('span');
    side.className = 'coach-side';
    side.textContent = entry.color === playerColor ? t('game.coachFromYou') : t('game.coachFromEngine');
    head.append(moveLabel, side);
    if (entry.quality) {
      const badge = document.createElement('span');
      badge.className = `quality quality-${entry.quality.key}`;
      badge.textContent = entry.quality.symbol;
      badge.title = t(`quality.${entry.quality.key}`);
      head.append(badge);
    }
    if (options.onSpeak && entry.text) {
      const speakButton = document.createElement('button');
      speakButton.type = 'button';
      speakButton.className = 'coach-speak';
      speakButton.title = t('game.speakComment');
      speakButton.setAttribute('aria-label', t('game.speakComment'));
      speakButton.innerHTML = '<svg class="ic"><use href="#i-volume"></use></svg>';
      speakButton.addEventListener('click', () => options.onSpeak(entry.text, entry));
      head.append(speakButton);
    }
    if (options.onExplainMove) {
      const explainButton = document.createElement('button');
      explainButton.type = 'button';
      explainButton.className = 'coach-speak coach-explain';
      explainButton.title = t('game.moveExplain');
      explainButton.setAttribute('aria-label', t('game.moveExplain'));
      explainButton.innerHTML = '<svg class="ic"><use href="#i-bulb"></use></svg>';
      explainButton.addEventListener('click', () => options.onExplainMove(entry));
      head.append(explainButton);
    }
    const text = document.createElement('p');
    text.textContent = figurineNotation(entry.text || '', entry.color, entry.bestSan ? [entry.bestSan] : []);
    card.append(head, text);
    if (entry.bestSan && entry.quality && ['inaccuracy', 'mistake', 'blunder'].includes(entry.quality.key)) {
      const alt = document.createElement('div');
      alt.className = 'coach-alt';
      alt.innerHTML = `<strong>${t('game.coachBestAlternative', { san: escape(figurineSan(entry.bestSan, entry.color)) })}</strong>`;
      card.append(alt);
    }
    if (entry.quality?.cpLoss != null && entry.quality.cpLoss > 20 && ['inaccuracy', 'mistake', 'blunder'].includes(entry.quality.key)) {
      const loss = document.createElement('div');
      loss.className = 'coach-alt';
      loss.textContent = entry.quality.cpLoss >= 5000
        ? t('analysis.lossDecisive')
        : t('analysis.keyMomentLoss', {
            value: `${(entry.quality.cpLoss / 100).toFixed(1)}`,
          });
      card.append(loss);
    }
    if (options.onShowMove && entry.quality && entry.bestSan) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-ghost btn-xs';
      button.textContent = t('analysis.coachDemo');
      button.addEventListener('click', () => options.onShowMove(entry));
      card.append(button);
    }
    container.append(card);
  }
  requestAnimationFrame(() => {
    container.scrollTop = container.scrollHeight;
  });
}

export function evalTextFromAnalysis(analysis) {
  if (!analysis) return '—';
  if (Number.isFinite(analysis.mateForWhite)) {
    return analysis.mateForWhite > 0 ? `M${analysis.mateForWhite}` : `-M${Math.abs(analysis.mateForWhite)}`;
  }
  const pawns = (analysis.scoreWhiteCp ?? 0) / 100;
  const formatted = new Intl.NumberFormat(document.documentElement.lang || 'es', {
    minimumFractionDigits: Math.abs(pawns) < 10 ? 1 : 0,
    maximumFractionDigits: Math.abs(pawns) < 10 ? 1 : 0,
  }).format(pawns);
  return `${pawns >= 0 ? '+' : ''}${formatted}`;
}

export function qualityFromKey(key) {
  if (!key) return null;
  const symbols = { brilliant: '!!', best: '★', book: 'B', good: '✓', forced: '→', inaccuracy: '?!', mistake: '?', blunder: '??' };
  if (!symbols[key]) return null;
  return { key, symbol: symbols[key] };
}

export function endgameCard(endgame) {
  if (!endgame) return null;
  const card = document.createElement('div');
  card.className = 'endgame-tips';
  const title = document.createElement('h3');
  title.innerHTML = `<svg class="ic"><use href="#i-target"></use></svg><span>${escape(t(endgame.titleKey))}</span>`;
  const subtitle = document.createElement('small');
  subtitle.textContent = t(endgame.subtitleKey);
  const list = document.createElement('ul');
  for (const tip of endgame.tips) {
    const li = document.createElement('li');
    li.textContent = t(tip.key, tip.params);
    list.append(li);
  }
  card.append(title, subtitle, list);
  return card;
}

export function escape(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function emptyQualityMap(length) {
  return Array.from({ length }, () => null);
}

export function recordResultInfo(record) {
  const result = record.result ?? '*';
  if (!result || result === '*' || result === '?') {
    return { kind: 'open', textKey: 'library.resultOpen' };
  }
  if (result === '1/2-1/2') {
    return { kind: 'draw', textKey: 'library.resultDraw' };
  }
  if (record.playerColor && (record.mode === 'engine' || record.mode === 'tutorial')) {
    const winner = result === '1-0' ? 'w' : 'b';
    const won = winner === record.playerColor;
    return { kind: won ? 'win' : 'loss', textKey: won ? 'library.resultWin' : 'library.resultLoss' };
  }
  return {
    kind: result === '1-0' ? 'win' : 'loss',
    textKey: result === '1-0' ? 'library.resultWhite' : 'library.resultBlack',
  };
}

