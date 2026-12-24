/**
 * @file src/ui/boardEditorView.js
 * @summary Editor visual de posiciones: paleta de piezas, turno, enroques y FEN validado.
 * @requires Chess, settings, START_POSITIONS, i18n, componentes y util.
 * @usedBy HomeView, GameView, AnalysisView y OnlineView.
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { getBoardTheme, getSettings, pieceAssetName } from '../core/settings.js';
import { applyBoardWood } from './render.js';
import { piece, t } from '../core/i18n/index.js';
import { escapeHtml } from '../core/util.js';
import { enginePositionIssue, enginePositionErrorMessageKey } from '../core/positionSupport.js';
import { START_POSITIONS, STANDARD_START_FEN } from '../core/startPositions.js';
import { generate960Position } from '../core/chess960.js';
import { icon, showModal } from './components.js';

const FILES = 'abcdefgh';
const START_FEN = STANDARD_START_FEN;

function positionKey(fen) {
  return String(fen ?? '').trim().split(/\s+/).slice(0, 4).join(' ');
}

function parsePlacement(fen) {
  const map = new Map();
  const rows = String(fen).split(' ')[0].split('/');
  if (rows.length !== 8) throw new Error('invalid-fen');
  rows.forEach((rowText, rowIndex) => {
    let file = 0;
    for (const char of rowText) {
      if (/\d/.test(char)) {
        file += Number(char);
        continue;
      }
      const type = char.toUpperCase();
      if (!'KQRBNP'.includes(type) || file >= 8) throw new Error('invalid-fen');
      const color = char === type ? 'w' : 'b';
      map.set(`${FILES[file]}${8 - rowIndex}`, `${color}${type}`);
      file += 1;
    }
    if (file !== 8) throw new Error('invalid-fen');
  });
  return map;
}

function loadFenIntoState(fen, squares, castling) {
  let chess;
  try {
    chess = new Chess();
    chess.load(String(fen || START_FEN).trim());
  } catch {
    chess = new Chess();
  }
  const parts = chess.fen().split(' ');
  const nextSquares = parsePlacement(parts[0]);
  squares.clear();
  for (const [square, code] of nextSquares) squares.set(square, code);
  castling.clear();
  const rights = parts[2] && parts[2] !== '-' ? parts[2] : '';
  for (const right of rights) castling.add(right);
  return parts[1] === 'b' ? 'b' : 'w';
}

/**
 * Abre el editor visual de posiciones. Permite colocar o arrastrar piezas, cambiar turno y
 * enroques, borrar fuera del tablero y devolver la FEN solo cuando `chess.js` puede cargarla.
 * Incluye un listado de posiciones de apertura, carga y generación de FEN editable.
 * Se admiten posiciones no alcanzables legalmente para explorarlas; las acciones que usan
 * Stockfish (jugar, analizar o guardar como inicio si `engineApply` está activo) exigen además
 * que la FEN cumpla la validación de Stockfish 19. `chess.js` sigue rechazando las que no puede
 * representar, como reyes ausentes o peones en la fila 1/8.
 * @param {{fen?: string, applyLabel?: string|null, onApply?: Function|null, onPlay?: Function|null, onAnalyze?: Function|null, engineApply?: boolean, allowChess960?: boolean}} options
 */
export function openBoardEditorDialog({
  fen = START_FEN,
  applyLabel = null,
  onApply = null,
  onPlay = null,
  onAnalyze = null,
  engineApply = false,
  allowChess960 = false,
  playerColor = null,
  allowPlayerColor = null,
} = {}) {
  const settings = getSettings();
  const pieceSet = settings.pieceSet;
  const theme = getBoardTheme(settings);
  const squares = new Map();
  const castling = new Set();
  let turn = loadFenIntoState(fen, squares, castling);
  const showPlayerColor = allowPlayerColor == null ? Boolean(onPlay) : Boolean(allowPlayerColor);
  let userColor = playerColor === 'b' || playerColor === 'w' ? playerColor : turn;
  let selectedPiece = null;
  let dragCandidate = null;
  let suppressClick = false;
  let isChess960 = false;

  const body = document.createElement('div');
  body.className = 'board-editor-dialog';
  const presetOptions = START_POSITIONS
    .map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(t(item.labelKey))}</option>`)
    .join('');
  const chess960Option = allowChess960
    ? `<option value="chess960">${escapeHtml(t('boardEditor.chess960Option'))}</option>`
    : '';
  const chess960ButtonHtml = allowChess960
    ? `<button class="btn btn-secondary btn-xs" type="button" id="editor-chess960-generate" hidden>${escapeHtml(t('boardEditor.chess960Again'))}</button>`
    : '';
  const playerColorFieldHtml = showPlayerColor
    ? `<label class="editor-field" for="editor-player-color">${escapeHtml(t('boardEditor.playerColor'))}
        <select id="editor-player-color">
          <option value="w">${escapeHtml(t('common.white'))}</option>
          <option value="b">${escapeHtml(t('common.black'))}</option>
        </select>
      </label>`
    : '';
  body.innerHTML = `
    <div class="board-editor-board-wrap">
      <div class="editor-board" id="editor-board" role="grid" aria-label="${escapeHtml(t('boardEditor.boardAria'))}"></div>
    </div>
    <div class="editor-controls">
      <p class="field-help">${escapeHtml(t('boardEditor.help'))}</p>
      <div class="editor-preset-row">
        <label class="editor-field" for="editor-preset">${escapeHtml(t('boardEditor.presetLabel'))}
          <select id="editor-preset">${presetOptions}${chess960Option}<option value="custom">${escapeHtml(t('boardEditor.customPosition'))}</option></select>
        </label>
        ${chess960ButtonHtml}
      </div>
      <div class="editor-field">
        <label for="editor-fen-input">${escapeHtml(t('boardEditor.loadFen'))}</label>
        <div class="editor-load-row">
          <input class="text-input" id="editor-fen-input" type="text" spellcheck="false" autocomplete="off" value="${escapeHtml(START_FEN)}">
          <button class="btn btn-secondary btn-xs" type="button" id="editor-load-fen">${escapeHtml(t('boardEditor.loadFenAction'))}</button>
        </div>
      </div>
      <div class="editor-palette" id="editor-palette" aria-label="${escapeHtml(t('boardEditor.palette'))}"></div>
      <div class="editor-row">
        <div class="editor-fields">
          <label class="editor-field" for="editor-turn">${escapeHtml(t('boardEditor.turn'))}
            <select id="editor-turn">
              <option value="w">${escapeHtml(t('common.white'))}</option>
              <option value="b">${escapeHtml(t('common.black'))}</option>
            </select>
          </label>
          ${playerColorFieldHtml}
        </div>
        <div class="editor-quick-actions">
          <button class="btn btn-ghost btn-xs" type="button" id="editor-standard">${escapeHtml(t('boardEditor.standard'))}</button>
          <button class="btn btn-ghost btn-xs" type="button" id="editor-clear">${escapeHtml(t('boardEditor.clear'))}</button>
        </div>
      </div>
      <fieldset class="editor-castling">
        <legend>${escapeHtml(t('boardEditor.castling'))}</legend>
        <label><input type="checkbox" data-castle="K"> ${escapeHtml(t('boardEditor.castleWhiteShort'))}</label>
        <label><input type="checkbox" data-castle="Q"> ${escapeHtml(t('boardEditor.castleWhiteLong'))}</label>
        <label><input type="checkbox" data-castle="k"> ${escapeHtml(t('boardEditor.castleBlackShort'))}</label>
        <label><input type="checkbox" data-castle="q"> ${escapeHtml(t('boardEditor.castleBlackLong'))}</label>
      </fieldset>
      <p class="editor-fen-preview"><span>${escapeHtml(t('boardEditor.fen'))}</span><code id="editor-fen-preview"></code></p>
      <p class="feedback-status editor-status" id="editor-status" role="status" hidden></p>
    </div>
  `;
  const boardEl = body.querySelector('#editor-board');
  const paletteEl = body.querySelector('#editor-palette');
  const turnSelect = body.querySelector('#editor-turn');
  const playerColorSelect = body.querySelector('#editor-player-color');
  const statusEl = body.querySelector('#editor-status');
  const fenPreview = body.querySelector('#editor-fen-preview');
  const presetSelect = body.querySelector('#editor-preset');
  const fenInput = body.querySelector('#editor-fen-input');
  const chess960Button = body.querySelector('#editor-chess960-generate');
  const castlingInputs = [...body.querySelectorAll('[data-castle]')];
  boardEl.style.setProperty('--editor-light', theme.light);
  boardEl.style.setProperty('--editor-dark', theme.dark);
  applyBoardWood(boardEl, settings);
  turnSelect.value = turn;
  if (playerColorSelect) playerColorSelect.value = userColor;

  const setStatus = (message, error = false) => {
    statusEl.hidden = !message;
    statusEl.textContent = message || '';
    statusEl.className = `feedback-status editor-status${error ? ' is-error' : ''}`;
  };

  const pieceImage = (code) => {
    const image = document.createElement('img');
    image.src = `assets/pieces/${pieceAssetName(pieceSet, code)}`;
    image.alt = '';
    image.draggable = false;
    return image;
  };

  const renderPalette = () => {
    paletteEl.replaceChildren();
    const codes = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];
    for (const code of codes) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `editor-palette-item${selectedPiece === code ? ' is-active' : ''}`;
      button.dataset.editorPiece = code;
      const color = code[0] === 'w' ? t('common.white') : t('common.black');
      button.title = `${color}: ${piece(code[1].toLowerCase(), 'nom')}`;
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-pressed', String(selectedPiece === code));
      button.append(pieceImage(code));
      paletteEl.append(button);
    }
    const eraser = document.createElement('button');
    eraser.type = 'button';
    eraser.className = `editor-palette-item editor-palette-erase${selectedPiece === 'erase' ? ' is-active' : ''}`;
    eraser.dataset.editorPiece = 'erase';
    eraser.title = t('boardEditor.erase');
    eraser.setAttribute('aria-label', t('boardEditor.erase'));
    eraser.setAttribute('aria-pressed', String(selectedPiece === 'erase'));
    eraser.innerHTML = icon('trash');
    paletteEl.append(eraser);
  };

  const syncCastlingInputs = () => {
    for (const input of castlingInputs) {
      input.disabled = false;
      input.checked = castling.has(input.dataset.castle);
    }
  };

  const buildFen = () => {
    const rows = [];
    for (let rank = 8; rank >= 1; rank -= 1) {
      let empty = 0;
      let row = '';
      for (const file of FILES) {
        const code = squares.get(`${file}${rank}`);
        if (!code) {
          empty += 1;
          continue;
        }
        if (empty) {
          row += String(empty);
          empty = 0;
        }
        row += code[0] === 'w' ? code[1] : code[1].toLowerCase();
      }
      if (empty) row += String(empty);
      rows.push(row);
    }
    const rights = ['K', 'Q', 'k', 'q'].filter((key) => castling.has(key)).join('') || '-';
    return `${rows.join('/')} ${turn} ${rights} - 0 1`;
  };

  const matchingPreset = () => {
    if (isChess960) return 'chess960';
    const key = positionKey(buildFen());
    return START_POSITIONS.find((item) => positionKey(item.fen) === key)?.id ?? 'custom';
  };

  const syncFenFields = () => {
    const fenValue = buildFen();
    fenPreview.textContent = fenValue;
    presetSelect.value = matchingPreset();
    if (chess960Button) chess960Button.hidden = !isChess960;
    if (document.activeElement !== fenInput) fenInput.value = fenValue;
  };

  const renderBoard = () => {
    syncCastlingInputs();
    boardEl.replaceChildren();
    for (let rank = 8; rank >= 1; rank -= 1) {
      for (let fileIndex = 0; fileIndex < 8; fileIndex += 1) {
        const square = `${FILES[fileIndex]}${rank}`;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `editor-square ${(fileIndex + rank) % 2 === 0 ? 'light' : 'dark'}`;
        button.dataset.editorSquare = square;
        button.style.setProperty('--wood-x', `${(fileIndex / 7) * 100}%`);
        button.style.setProperty('--wood-y', `${((8 - rank) / 7) * 100}%`);
        const code = squares.get(square);
        if (code) {
          const color = code[0] === 'w' ? t('common.white') : t('common.black');
          button.setAttribute('aria-label', `${square}: ${color} ${piece(code[1].toLowerCase(), 'nom')}`);
          button.append(pieceImage(code));
        } else {
          button.setAttribute('aria-label', square);
        }
        button.addEventListener('click', () => {
          if (suppressClick) return;
          if (!selectedPiece) {
            if (code) {
              selectedPiece = code;
              renderPalette();
              setStatus('');
            } else {
              setStatus(t('boardEditor.choosePiece'));
            }
            return;
          }
          if (selectedPiece === 'erase') squares.delete(square);
          else squares.set(square, selectedPiece);
          isChess960 = false;
          renderBoard();
          setStatus('');
        });
        boardEl.append(button);
      }
    }
    syncFenFields();
  };

  const validationError = (fen) => {
    try {
      const chess = new Chess();
      chess.load(fen);
      return '';
    } catch {
      return t('boardEditor.errorInvalid');
    }
  };

  const engineValidationError = (fenValue) => {
    const issue = enginePositionIssue(fenValue);
    return issue ? t(enginePositionErrorMessageKey(issue)) : '';
  };

  const validatedFen = (requireEngine = false) => {
    const fenValue = buildFen();
    fenPreview.textContent = fenValue;
    const error = validationError(fenValue) || (requireEngine ? engineValidationError(fenValue) : '');
    if (error) {
      setStatus(error, true);
      return null;
    }
    setStatus('');
    return fenValue;
  };

  paletteEl.addEventListener('click', (event) => {
    if (suppressClick) return;
    const button = event.target.closest('[data-editor-piece]');
    if (!button) return;
    selectedPiece = button.dataset.editorPiece;
    renderPalette();
    setStatus('');
  });

  turnSelect.addEventListener('change', () => {
    isChess960 = false;
    turn = turnSelect.value === 'b' ? 'b' : 'w';
    syncFenFields();
  });
  playerColorSelect?.addEventListener('change', () => {
    userColor = playerColorSelect.value === 'b' ? 'b' : 'w';
    setStatus('');
  });

  for (const input of castlingInputs) {
    input.addEventListener('change', () => {
      isChess960 = false;
      if (input.checked) castling.add(input.dataset.castle);
      else castling.delete(input.dataset.castle);
      syncFenFields();
    });
  }

  const generateChess960 = () => {
    if (!allowChess960) return;
    const generated = generate960Position();
    isChess960 = true;
    turn = loadFenIntoState(generated.fen, squares, castling);
    turnSelect.value = turn;
    selectedPiece = null;
    renderPalette();
    renderBoard();
    fenInput.value = buildFen();
    setStatus('');
  };

  const applyPreset = (preset) => {
    if (!preset) return;
    isChess960 = false;
    turn = loadFenIntoState(preset.fen, squares, castling);
    turnSelect.value = turn;
    selectedPiece = null;
    renderPalette();
    renderBoard();
    fenInput.value = buildFen();
    setStatus('');
  };

  const loadFenFromInput = () => {
    const candidate = fenInput.value.trim();
    try {
      const probe = new Chess();
      probe.load(candidate);
    } catch {
      setStatus(validationError(candidate), true);
      return;
    }
    isChess960 = false;
    turn = loadFenIntoState(candidate, squares, castling);
    turnSelect.value = turn;
    selectedPiece = null;
    renderPalette();
    renderBoard();
    fenInput.value = buildFen();
    setStatus('');
  };

  presetSelect.addEventListener('change', () => {
    if (presetSelect.value === 'chess960') {
      generateChess960();
      return;
    }
    applyPreset(START_POSITIONS.find((item) => item.id === presetSelect.value));
  });
  chess960Button?.addEventListener('click', generateChess960);
  body.querySelector('#editor-load-fen').addEventListener('click', loadFenFromInput);
  fenInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    loadFenFromInput();
  });

  body.querySelector('#editor-standard').addEventListener('click', () => {
    applyPreset(START_POSITIONS[0]);
  });

  body.querySelector('#editor-clear').addEventListener('click', () => {
    isChess960 = false;
    squares.clear();
    castling.clear();
    selectedPiece = null;
    renderPalette();
    renderBoard();
    setStatus('');
  });

  const createGhost = (code) => {
    const ghost = document.createElement('div');
    ghost.className = 'editor-drag-ghost';
    if (code === 'erase') ghost.innerHTML = icon('trash');
    else ghost.append(pieceImage(code));
    ghost.style.left = '0px';
    ghost.style.top = '0px';
    document.body.append(ghost);
    return ghost;
  };

  const dropSquareAt = (clientX, clientY) => {
    const element = document.elementFromPoint(clientX, clientY);
    const squareEl = element?.closest?.('[data-editor-square]');
    if (!squareEl || !boardEl.contains(squareEl)) return null;
    return squareEl.dataset.editorSquare;
  };

  const startDrag = (event, mode, code, fromSquare = null, sourceEl = null) => {
    if (suppressClick) return;
    if (event.button != null && event.button !== 0) return;
    dragCandidate = {
      pointerId: event.pointerId,
      mode,
      code,
      fromSquare,
      sourceEl,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
      ghost: null,
    };
    try {
      event.target.setPointerCapture?.(event.pointerId);
    } catch {}
  };

  const clearDropTargets = () => {
    boardEl.querySelectorAll('.editor-square.is-drop-target').forEach((element) => element.classList.remove('is-drop-target'));
  };

  const cleanupDrag = () => {
    if (dragCandidate?.ghost) dragCandidate.ghost.remove();
    dragCandidate?.sourceEl?.classList.remove('is-dragging');
    clearDropTargets();
    document.body.classList.remove('editor-dragging');
    dragCandidate = null;
  };

  const onPointerMove = (event) => {
    if (!dragCandidate || event.pointerId !== dragCandidate.pointerId) return;
    if (!dragCandidate.dragging) {
      if (Math.hypot(event.clientX - dragCandidate.startX, event.clientY - dragCandidate.startY) < 6) return;
      dragCandidate.dragging = true;
      dragCandidate.ghost = createGhost(dragCandidate.code);
      if (dragCandidate.mode === 'board') dragCandidate.sourceEl?.classList.add('is-dragging');
      document.body.classList.add('editor-dragging');
    }
    event.preventDefault();
    if (dragCandidate.ghost) {
      dragCandidate.ghost.style.left = `${event.clientX}px`;
      dragCandidate.ghost.style.top = `${event.clientY}px`;
    }
    clearDropTargets();
    const hovered = dropSquareAt(event.clientX, event.clientY);
    if (hovered) boardEl.querySelector(`[data-editor-square="${hovered}"]`)?.classList.add('is-drop-target');
  };

  const onPointerUp = (event) => {
    if (!dragCandidate || event.pointerId !== dragCandidate.pointerId) return;
    const drag = dragCandidate;
    if (!drag.dragging) {
      dragCandidate = null;
      return;
    }
    const square = dropSquareAt(event.clientX, event.clientY);
    if (drag.mode === 'board') {
      if (square && square !== drag.fromSquare) {
        squares.delete(drag.fromSquare);
        squares.set(square, drag.code);
      } else if (!square) {
        squares.delete(drag.fromSquare);
      }
      isChess960 = false;
      renderBoard();
      setStatus('');
    } else if (drag.mode === 'palette' && square) {
      squares.set(square, drag.code);
      selectedPiece = drag.code;
      isChess960 = false;
      renderPalette();
      renderBoard();
      setStatus('');
    }
    suppressClick = true;
    window.setTimeout(() => { suppressClick = false; }, 0);
    cleanupDrag();
  };

  const onPointerCancel = (event) => {
    if (!dragCandidate || event.pointerId !== dragCandidate.pointerId) return;
    if (dragCandidate.dragging) {
      suppressClick = true;
      window.setTimeout(() => { suppressClick = false; }, 0);
    }
    cleanupDrag();
  };

  boardEl.addEventListener('pointerdown', (event) => {
    if (suppressClick) return;
    const squareEl = event.target.closest('[data-editor-square]');
    if (!squareEl) return;
    const square = squareEl.dataset.editorSquare;
    const code = squares.get(square);
    if (!code) return;
    startDrag(event, 'board', code, square, squareEl);
  });

  paletteEl.addEventListener('pointerdown', (event) => {
    if (suppressClick) return;
    const item = event.target.closest('[data-editor-piece]');
    if (!item) return;
    const code = item.dataset.editorPiece;
    if (!code || code === 'erase') return;
    startDrag(event, 'palette', code, null, item);
  });

  document.addEventListener('pointermove', onPointerMove, { passive: false });
  document.addEventListener('pointerup', onPointerUp);
  document.addEventListener('pointercancel', onPointerCancel);

  renderPalette();
  renderBoard();

  let modal = null;
  const actions = [
    { label: t('common.cancel'), variant: 'btn-ghost', onClick: () => {} },
  ];
  if (onAnalyze) {
    actions.push({
      label: `${icon('chart')}${t('boardEditor.analyze')}`,
      variant: 'btn-secondary',
      close: false,
      onClick: () => {
        if (isChess960) {
          setStatus(t('boardEditor.chess960NoAnalyze'), true);
          return;
        }
        const value = validatedFen(true);
        if (!value) return;
        modal?.close();
        onAnalyze(value);
      },
    });
  }
  if (onPlay) {
    actions.push({
      label: `${icon('swords')}${t('boardEditor.play')}`,
      variant: onApply ? 'btn-secondary' : 'btn-primary',
      primary: !onApply,
      close: false,
      onClick: () => {
        const value = validatedFen(true);
        if (!value) return;
        modal?.close();
        onPlay(value, { chess960: isChess960, color: userColor });
      },
    });
  }
  if (onApply) {
    actions.push({
      label: `${icon('check')}${escapeHtml(applyLabel || t('boardEditor.apply'))}`,
      variant: 'btn-primary',
      primary: true,
      close: false,
      onClick: () => {
        const value = validatedFen(engineApply);
        if (!value) return;
        onApply(value, { chess960: isChess960, color: userColor });
        modal?.close();
      },
    });
  }

  modal = showModal({
    title: t('boardEditor.title'),
    body,
    className: 'modal-board-editor',
    actions,
    onClose: () => {
      cleanupDrag();
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointercancel', onPointerCancel);
    },
  });
  return modal;
}
