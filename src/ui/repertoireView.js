/**
 * @file src/ui/repertoireView.js
 * @summary Diálogo para guardar líneas y practicar el repertorio con repetición espaciada.
 * @requires repertoire, ChessBoard, settings, i18n, util y componentes.
 * @usedBy GameBookPanel y App.
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { t } from '../core/i18n/index.js';
import { getSettings } from '../core/settings.js';
import {
  addRepertoireLine,
  getDueRepertoire,
  loadRepertoire,
  removeRepertoireLine,
  reviewRepertoireLine,
} from '../core/repertoire.js';
import { escapeHtml, formatDate } from '../core/util.js';
import { ChessBoard } from './board.js';
import { confirmDialog, icon, promotionDialog, showModal, showToast } from './components.js';
import { applyBoardAppearance } from './render.js';

/**
 * Pide un nombre y guarda la línea actual en el repertorio local.
 * @param {{name?: string, startFen: string, moves: string[], onSaved?: Function|null}} options
 */
export function openSaveRepertoireDialog({ name = '', startFen, moves, onSaved = null } = {}) {
  const cleanMoves = Array.isArray(moves) ? moves.filter(Boolean) : [];
  const body = document.createElement('div');
  body.className = 'repertoire-save-dialog';
  body.innerHTML = `
    <p class="field-help">${escapeHtml(t('repertoire.saveHelp'))}</p>
    <label class="field-label" for="repertoire-name">${escapeHtml(t('repertoire.name'))}</label>
    <input class="text-input" id="repertoire-name" type="text" maxlength="80" value="${escapeHtml(name)}" placeholder="${escapeHtml(t('repertoire.namePlaceholder'))}">
    <p class="field-help repertoire-line-preview">${escapeHtml(cleanMoves.join(' '))}</p>
    <p class="feedback-status" id="repertoire-save-status" role="status" hidden></p>
  `;
  const input = body.querySelector('#repertoire-name');
  const status = body.querySelector('#repertoire-save-status');
  let modal = null;
  modal = showModal({
    title: t('repertoire.saveTitle'),
    body,
    className: 'modal-small modal-repertoire-save',
    initialFocus: '#repertoire-name',
    actions: [
      { label: t('common.cancel'), variant: 'btn-ghost', onClick: () => {} },
      {
        label: `${icon('save')}${t('common.save')}`,
        variant: 'btn-primary',
        primary: true,
        close: false,
        onClick: () => {
          const title = input.value.trim();
          if (!title) {
            status.hidden = false;
            status.className = 'feedback-status is-error';
            status.textContent = t('repertoire.nameRequired');
            input.focus();
            return;
          }
          try {
            const result = addRepertoireLine({ name: title, startFen, moves: cleanMoves });
            if (result.duplicate) showToast(t('repertoire.duplicate'), 'info');
            else showToast(t('repertoire.saved'), 'success');
            onSaved?.(result.entry);
            modal.close();
          } catch (error) {
            status.hidden = false;
            status.className = 'feedback-status is-error';
            status.textContent = String(error?.message ?? error);
          }
        },
      },
    ],
  });
}

/**
 * Abre el repertorio: lista de líneas, práctica pendiente y repaso con repetición espaciada.
 * @param {{onChange?: Function|null, initialLineId?: string|null}} options Callback tras guardar o repasar.
 */
export function openRepertoireDialog({ onChange = null, initialLineId = null } = {}) {
  const body = document.createElement('div');
  body.className = 'repertoire-dialog';
  body.innerHTML = '<div id="repertoire-root" class="repertoire-root"></div>';
  const root = body.querySelector('#repertoire-root');
  const modal = showModal({
    title: t('repertoire.title'),
    body,
    className: 'modal-repertoire',
    actions: [{ label: t('common.close'), variant: 'btn-ghost', onClick: () => {} }],
  });

  function dueLabel(entry) {
    if (entry.dueAt <= Date.now()) return { text: t('repertoire.dueNow'), due: true };
    return { text: t('repertoire.nextReview', { date: formatDate(entry.dueAt, true) }), due: false };
  }

  function renderList() {
    const lines = loadRepertoire();
    const due = getDueRepertoire(lines);
    root.innerHTML = '';
    const summary = document.createElement('div');
    summary.className = 'repertoire-summary';
    const summaryText = document.createElement('p');
    summaryText.className = 'field-help';
    summaryText.textContent = t('repertoire.summary', { total: lines.length, due: due.length });
    summary.append(summaryText);
    if (due.length) {
      const practiceDue = document.createElement('button');
      practiceDue.type = 'button';
      practiceDue.className = 'btn btn-primary btn-sm';
      practiceDue.textContent = t('repertoire.practiceDue', { count: due.length });
      practiceDue.addEventListener('click', () => startPractice(due[0]));
      summary.append(practiceDue);
    }
    root.append(summary);
    if (!lines.length) {
      const empty = document.createElement('div');
      empty.className = 'repertoire-empty';
      empty.innerHTML = `<span class="empty-icon">${icon('book')}</span><p class="field-help">${escapeHtml(t('repertoire.empty'))}</p>`;
      root.append(empty);
      return;
    }
    const list = document.createElement('div');
    list.className = 'repertoire-list';
    const sorted = [...lines].sort((a, b) => a.dueAt - b.dueAt);
    for (const entry of sorted) {
      const item = document.createElement('article');
      item.className = 'repertoire-item';
      item.dataset.repertoireId = entry.id;
      const main = document.createElement('div');
      main.className = 'repertoire-item-main';
      const title = document.createElement('strong');
      title.textContent = entry.name;
      const meta = document.createElement('small');
      meta.textContent = `${t('repertoire.movesCount', { count: entry.moves.length })} · ${entry.moves.join(' ')}`;
      const dueInfo = dueLabel(entry);
      const state = document.createElement('span');
      state.className = `repertoire-due${dueInfo.due ? ' is-due' : ''}`;
      state.textContent = dueInfo.text;
      main.append(title, meta, state);
      const actions = document.createElement('div');
      actions.className = 'repertoire-item-actions';
      const practice = document.createElement('button');
      practice.type = 'button';
      practice.className = 'btn btn-secondary btn-sm';
      practice.dataset.repertoireAction = 'practice';
      practice.dataset.repertoireId = entry.id;
      practice.innerHTML = `${icon('play')}<span>${escapeHtml(t('repertoire.practice'))}</span>`;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'icon-btn';
      remove.dataset.repertoireAction = 'delete';
      remove.dataset.repertoireId = entry.id;
      remove.title = t('repertoire.delete');
      remove.setAttribute('aria-label', t('repertoire.delete'));
      remove.innerHTML = icon('trash');
      actions.append(practice, remove);
      item.append(main, actions);
      list.append(item);
    }
    root.append(list);
    list.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-repertoire-action]');
      if (!button) return;
      const id = button.dataset.repertoireId;
      if (button.dataset.repertoireAction === 'practice') {
        const entry = loadRepertoire().find((item) => item.id === id);
        if (entry) startPractice(entry);
        return;
      }
      if (button.dataset.repertoireAction === 'delete') {
        const entry = loadRepertoire().find((item) => item.id === id);
        if (!entry) return;
        const confirmed = await confirmDialog({
          title: t('repertoire.deleteTitle'),
          message: t('repertoire.deleteText', { name: entry.name }),
          confirmLabel: t('common.delete'),
          danger: true,
        });
        if (!confirmed) return;
        removeRepertoireLine(id);
        onChange?.();
        renderList();
      }
    });
  }

  function startPractice(entry) {
    const settings = getSettings();
    let currentChess = new Chess(entry.startFen);
    let currentIndex = 0;
    let completed = false;
    let promotionOpen = false;
    let mistakes = 0;
    let hints = 0;
    let board = null;
    root.innerHTML = `
      <div class="repertoire-practice">
        <div class="repertoire-practice-head">
          <button class="btn btn-ghost btn-sm" type="button" id="repertoire-back-list">${icon('arrow-left')}<span>${escapeHtml(t('repertoire.backList'))}</span></button>
          <strong>${escapeHtml(entry.name)}</strong>
          <span class="lesson-counter" id="repertoire-progress"></span>
        </div>
        <div class="repertoire-practice-grid">
          <div class="repertoire-board-wrap"><div id="repertoire-board"></div></div>
          <div class="repertoire-practice-side">
            <p class="repertoire-prompt" id="repertoire-prompt"></p>
            <p class="feedback-status" id="repertoire-feedback" role="status" hidden></p>
            <button class="btn btn-ghost btn-sm" type="button" id="repertoire-hint">${icon('bulb')}<span>${escapeHtml(t('repertoire.hintButton'))}</span></button>
            <div class="repertoire-rating" id="repertoire-rating" hidden>
              <p class="field-help">${escapeHtml(t('repertoire.rateHelp'))}</p>
              <div class="lessons-actions">
                <button class="btn btn-secondary btn-sm" type="button" data-repertoire-grade="again">${escapeHtml(t('repertoire.gradeAgain'))}</button>
                <button class="btn btn-primary btn-sm" type="button" data-repertoire-grade="good">${escapeHtml(t('repertoire.gradeGood'))}</button>
                <button class="btn btn-ghost btn-sm" type="button" data-repertoire-grade="easy">${escapeHtml(t('repertoire.gradeEasy'))}</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    const promptEl = root.querySelector('#repertoire-prompt');
    const feedbackEl = root.querySelector('#repertoire-feedback');
    const progressEl = root.querySelector('#repertoire-progress');
    const hintButton = root.querySelector('#repertoire-hint');
    const ratingEl = root.querySelector('#repertoire-rating');
    const setFeedback = (message, tone = '') => {
      feedbackEl.hidden = !message;
      feedbackEl.textContent = message || '';
      feedbackEl.className = `feedback-status${tone ? ` is-${tone}` : ''}`;
    };
    const updatePrompt = () => {
      progressEl.textContent = `${currentIndex}/${entry.moves.length}`;
      if (completed) {
        promptEl.textContent = t('repertoire.completed');
        return;
      }
      promptEl.textContent = t('repertoire.movePrompt', {
        current: currentIndex + 1,
        total: entry.moves.length,
        color: t(currentChess.turn() === 'w' ? 'common.white' : 'common.black'),
      });
    };
    const finish = () => {
      completed = true;
      board?.setInteractive(false);
      board?.setLegalMoves([]);
      board?.setArrows([]);
      hintButton.hidden = true;
      ratingEl.hidden = false;
      setFeedback(
        mistakes || hints ? t('repertoire.completedHelp') : t('repertoire.completedClean'),
        'ok',
      );
      updatePrompt();
    };
    const handleSelect = (square) => {
      if (completed || promotionOpen) return;
      board.setLegalMoves(currentChess.moves({ square, verbose: true }));
    };
    const handleMove = async (payload) => {
      if (completed || promotionOpen) return;
      let promotion = payload.promotion;
      if (payload.needsPromotion) {
        promotionOpen = true;
        board.setInteractive(false);
        promotion = await promotionDialog(currentChess.turn(), settings.pieceSet);
        promotionOpen = false;
        board.setInteractive(true);
        if (!promotion) {
          board.setPosition(currentChess.fen(), { animate: false });
          return;
        }
      }
      const probe = new Chess(currentChess.fen());
      let move;
      try {
        move = probe.move({ from: payload.from, to: payload.to, promotion });
      } catch {
        move = null;
      }
      if (!move) return;
      const expected = entry.moves[currentIndex];
      const normalize = (san) => String(san ?? '').replace(/[+#]+$/, '');
      if (normalize(move.san) !== normalize(expected)) {
        mistakes += 1;
        setFeedback(t('repertoire.wrongMove'), 'error');
        board.setPosition(currentChess.fen(), { animate: false });
        board.clearSelection();
        board.setArrows([]);
        return;
      }
      currentChess = probe;
      currentIndex += 1;
      board.setPosition(currentChess.fen(), { animate: true });
      board.setLastMove({ from: move.from, to: move.to });
      board.setArrows([]);
      board.setLegalMoves([]);
      setFeedback(t('repertoire.correctMove'), 'ok');
      if (currentIndex >= entry.moves.length) finish();
      else updatePrompt();
    };
    board = new ChessBoard(root.querySelector('#repertoire-board'), {
      interactive: true,
      orientation: currentChess.turn() === 'b' ? 'b' : 'w',
      pieceSet: settings.pieceSet,
      showCoordinates: true,
      animate: true,
      onSelect: handleSelect,
      onMove: handleMove,
    });
    applyBoardAppearance(root.querySelector('#repertoire-board'), settings, board);
    board.setPosition(currentChess.fen(), { animate: false });
    updatePrompt();
    root.querySelector('#repertoire-back-list').addEventListener('click', () => renderList());
    hintButton.addEventListener('click', () => {
      if (completed) return;
      const expected = entry.moves[currentIndex];
      const probe = new Chess(currentChess.fen());
      let move;
      try {
        move = probe.move(expected);
      } catch {
        move = null;
      }
      if (!move) return;
      hints += 1;
      board.setArrows([{ from: move.from, to: move.to, color: 'rgba(224, 177, 92, .92)', width: 0.18 }]);
      setFeedback(t('repertoire.hint', { san: move.san }));
    });
    ratingEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-repertoire-grade]');
      if (!button) return;
      const updated = reviewRepertoireLine(entry.id, button.dataset.repertoireGrade);
      if (!updated) return;
      onChange?.();
      showToast(t('repertoire.reviewSaved'), 'success');
      renderList();
    });
  }

  renderList();
  if (initialLineId) {
    const initial = loadRepertoire().find((entry) => entry.id === initialLineId);
    if (initial) startPractice(initial);
  }
  return modal;
}
