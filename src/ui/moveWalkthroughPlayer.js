/**
 * @file src/ui/moveWalkthroughPlayer.js
 * @summary Reproductor visual y narrado de la explicación de una jugada en análisis y tutoriales.
 * @requires App.speak, ChessBoard, i18n y componentes.
 * @usedBy AnalysisView, LessonsView, CatalogView y GameView.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { t } from '../core/i18n/index.js';

let activePlayer = null;

function checkSquareForFen(fen) {
  try {
    const chess = new Chess(fen);
    if (!chess.inCheck()) return null;
    const color = chess.turn();
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell?.type === 'k' && cell.color === color) return cell.square;
      }
    }
  } catch {
  }
  return null;
}

export function openMoveWalkthrough({ app, board, walkthrough, titleSan = '', onClose = null } = {}) {
  if (!app || !board || !walkthrough?.scenes?.length) return null;
  activePlayer?.close({ restore: true });

  const state = { closed: false, token: 0, started: false };
  const panel = document.createElement('div');
  panel.className = 'hint-walkthrough move-walkthrough-player';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-live', 'polite');
  panel.innerHTML = `
    <div class="hint-walkthrough-head">
      <strong class="move-walkthrough-title"></strong>
      <span class="hint-walkthrough-progress move-walkthrough-progress"></span>
    </div>
    <div class="hint-walkthrough-caption move-walkthrough-caption"></div>
    <div class="hint-walkthrough-actions">
      <button class="btn btn-primary btn-sm move-walkthrough-return" type="button">
        <svg class="ic"><use href="#i-undo"></use></svg>
        <span>${t('game.hintWalkthroughReturn')}</span>
      </button>
    </div>
  `;
  const title = panel.querySelector('.move-walkthrough-title');
  const progress = panel.querySelector('.move-walkthrough-progress');
  const caption = panel.querySelector('.move-walkthrough-caption');
  const returnButton = panel.querySelector('.move-walkthrough-return');
  title.textContent = t('game.moveWalkthroughTitle', { san: titleSan || walkthrough.playedSan || '' });
  document.body.append(panel);
  board.setInteractive?.(false);

  const close = ({ restore = true } = {}) => {
    if (state.closed) return;
    state.closed = true;
    state.token += 1;
    app.speech?.cancel?.();
    board.setNarrationArrows?.([]);
    panel.remove();
    if (activePlayer === controller) activePlayer = null;
    if (restore) onClose?.();
  };
  const controller = { close, panel };
  activePlayer = controller;
  returnButton.addEventListener('click', () => close({ restore: true }));

  const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
  const isCurrent = () => !state.closed;
  const appendLine = (text, progressText = null, done = false) => {
    if (!state.started) {
      caption.textContent = '';
      state.started = true;
    }
    for (const line of caption.querySelectorAll('.is-current')) line.classList.remove('is-current');
    const line = document.createElement('p');
    line.className = `hint-walkthrough-line is-current${done ? ' is-done' : ''}`;
    line.textContent = text;
    caption.append(line);
    if (progressText != null) progress.textContent = progressText;
  };

  const token = ++state.token;
  const total = Math.max(1, walkthrough.totalSteps);
  let current = 0;
  const animateStep = async (step) => {
    if (!isCurrent()) return false;
    current += 1;
    appendLine(step.speech, t('game.hintWalkthroughProgress', { current: Math.min(current, total), total }));
    const speechPromise = app.speak(step.speech, { force: true, silent: true });
    await wait(180);
    if (!isCurrent()) return false;
    board.setPosition(step.fenAfter, {
      move: step.move,
      lastMove: { from: step.move.from, to: step.move.to },
      check: checkSquareForFen(step.fenAfter),
      animate: true,
    });
    board.setNarrationArrows?.([{ from: step.move.from, to: step.move.to }]);
    const spoken = await speechPromise;
    if (!isCurrent()) return false;
    await wait(spoken ? 300 : 1700);
    return isCurrent();
  };
  const playScene = async (scene) => {
    if (!isCurrent()) return false;
    board.setPosition(scene.resetFen, {
      animate: false,
      lastMove: null,
      check: checkSquareForFen(scene.resetFen),
    });
    board.setNarrationArrows?.([]);
    await wait(180);
    for (const step of scene.steps) {
      if (!(await animateStep(step))) return false;
    }
    return isCurrent();
  };

  const run = async () => {
    if (token !== state.token) return;
    for (const scene of walkthrough.scenes) {
      if (!(await playScene(scene))) return;
    }
    if (!isCurrent()) return;
    appendLine(walkthrough.closingSpeech, t('game.hintWalkthroughProgress', { current: total, total }));
    const closing = app.speak(walkthrough.closingSpeech, { force: true, silent: true });
    const closingSpoken = await closing;
    if (!isCurrent()) return;
    if (!closingSpoken) await wait(300);
    if (!isCurrent()) return;
    appendLine(t('game.moveWalkthroughDone'), null, true);
  };
  run().catch((error) => {
    console.error(error);
    if (isCurrent()) close({ restore: true });
  });

  return controller;
}
