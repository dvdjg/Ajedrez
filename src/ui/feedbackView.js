/**
 * @file src/ui/feedbackView.js
 * @summary Formulario de sugerencias y lista de respuestas para el remitente.
 * @requires feedback, profile, i18n, util y componentes.
 * @usedBy App.
 */

import { getLanguage, t } from '../core/i18n/index.js';
import { fetchMyFeedback, submitFeedback } from '../core/feedback.js';
import { loadProfile } from '../core/profile.js';
import { escapeHtml, formatDate } from '../core/util.js';
import { icon, showModal, showToast } from './components.js';

function statusLabel(status) {
  return t(`feedback.status_${status}`);
}

function categoryLabel(category) {
  return t(`feedback.cat_${category}`);
}

/** Abre el formulario para enviar una sugerencia o comentario con el token anónimo del dispositivo. */
export function openFeedbackDialog() {
  const profile = loadProfile();
  const defaultNick = String(profile.displayName || profile.username || '').trim();
  const body = document.createElement('div');
  body.className = 'feedback-dialog';
  body.innerHTML = `
    <p class="field-help">${escapeHtml(t('feedback.intro'))}</p>
    <label class="field-label" for="feedback-category">${escapeHtml(t('feedback.category'))}</label>
    <select class="text-input" id="feedback-category">
      <option value="suggestion">${escapeHtml(t('feedback.cat_suggestion'))}</option>
      <option value="bug">${escapeHtml(t('feedback.cat_bug'))}</option>
      <option value="other">${escapeHtml(t('feedback.cat_other'))}</option>
    </select>
    <label class="field-label" for="feedback-nickname">${escapeHtml(t('feedback.nickname'))}</label>
    <input class="text-input" id="feedback-nickname" type="text" maxlength="40" autocomplete="nickname" value="${escapeHtml(defaultNick)}" placeholder="${escapeHtml(t('feedback.nicknamePlaceholder'))}">
    <label class="field-label" for="feedback-message">${escapeHtml(t('feedback.message'))}</label>
    <textarea class="text-input" id="feedback-message" rows="5" maxlength="1500" placeholder="${escapeHtml(t('feedback.messagePlaceholder'))}"></textarea>
    <div class="feedback-trap" aria-hidden="true">
      <label for="feedback-website">Web</label>
      <input id="feedback-website" type="text" tabindex="-1" autocomplete="off">
    </div>
    <p class="field-help">${escapeHtml(t('feedback.privacy'))}</p>
    <p class="field-help">${escapeHtml(t('feedback.noteLocal'))}</p>
    <p class="feedback-status" id="feedback-status" role="status" hidden></p>
  `;
  let modal = null;
  let sending = false;
  const status = body.querySelector('#feedback-status');
  const setStatus = (message, tone = '') => {
    status.hidden = !message;
    status.textContent = message;
    status.className = `feedback-status${tone ? ` is-${tone}` : ''}`;
  };
  const nicknameInput = body.querySelector('#feedback-nickname');
  const messageInput = body.querySelector('#feedback-message');
  modal = showModal({
    title: t('feedback.title'),
    body,
    className: 'modal-feedback',
    initialFocus: '#feedback-nickname',
    actions: [
      { label: t('feedback.close'), variant: 'btn-ghost', onClick: () => {} },
      {
        label: `${icon('copy')}${t('feedback.myMessages')}`,
        variant: 'btn-ghost',
        onClick: () => openMyFeedbackDialog(),
      },
      {
        label: `${icon('send')}${t('feedback.send')}`,
        variant: 'btn-primary',
        primary: true,
        close: false,
        onClick: async () => {
          if (sending) return;
          const nickname = nicknameInput.value.trim();
          const message = messageInput.value.trim();
          if (nickname.length < 2 || nickname.length > 40) {
            setStatus(t('feedback.validationNick'), 'error');
            nicknameInput.focus();
            return;
          }
          if (message.length < 5 || message.length > 1500) {
            setStatus(t('feedback.validationMessage'), 'error');
            messageInput.focus();
            return;
          }
          sending = true;
          setStatus(t('feedback.sending'));
          try {
            await submitFeedback({
              nickname,
              category: body.querySelector('#feedback-category').value,
              message,
              website: body.querySelector('#feedback-website').value,
              page: window.ajedrezApp?.currentScreen ?? '',
              version: document.querySelector('meta[name="ajedrez-version"]')?.content ?? '',
              language: getLanguage(),
            });
            showToast(t('feedback.sent'), 'success');
            modal?.close();
          } catch (error) {
            const key = error?.code === 'rate-limit'
              ? 'feedback.errorRate'
              : error?.code === 'invalid-message'
                ? 'feedback.validationMessage'
                : error?.code === 'invalid-nickname'
                  ? 'feedback.validationNick'
                  : 'feedback.sendError';
            setStatus(t(key, { message: String(error?.message ?? error) }), 'error');
          } finally {
            sending = false;
          }
        },
      },
    ],
  });
}

/** Muestra los mensajes enviados desde este dispositivo y las respuestas del administrador. */
export function openMyFeedbackDialog() {
  const body = document.createElement('div');
  body.className = 'feedback-dialog feedback-messages-dialog';
  body.innerHTML = `
    <p class="field-help">${escapeHtml(t('feedback.noteLocal'))}</p>
    <div id="feedback-messages-list" class="feedback-messages-list">
      <p class="field-help">${escapeHtml(t('feedback.loading'))}</p>
    </div>
    <p class="feedback-status" id="feedback-messages-status" role="status" hidden></p>
  `;
  const listEl = body.querySelector('#feedback-messages-list');
  const statusEl = body.querySelector('#feedback-messages-status');
  const modal = showModal({
    title: t('feedback.myTitle'),
    body,
    className: 'modal-feedback-messages',
    actions: [
      { label: t('feedback.close'), variant: 'btn-ghost', onClick: () => {} },
      {
        label: `${icon('refresh')}${t('feedback.refresh')}`,
        variant: 'btn-secondary',
        close: false,
        onClick: () => load(),
      },
    ],
  });
  async function load() {
    statusEl.hidden = true;
    listEl.innerHTML = `<p class="field-help">${escapeHtml(t('feedback.loading'))}</p>`;
    try {
      const items = await fetchMyFeedback();
      listEl.replaceChildren();
      if (!items.length) {
        const empty = document.createElement('p');
        empty.className = 'field-help';
        empty.textContent = t('feedback.empty');
        listEl.append(empty);
        return;
      }
      for (const item of items) {
        const card = document.createElement('article');
        card.className = 'feedback-message-card';
        const head = document.createElement('div');
        head.className = 'feedback-message-head';
        const category = document.createElement('strong');
        category.textContent = categoryLabel(item.category);
        const status = document.createElement('span');
        status.className = `feedback-state is-${item.status}`;
        status.textContent = statusLabel(item.status);
        head.append(category, status);
        const meta = document.createElement('p');
        meta.className = 'field-help';
        meta.textContent = `${formatDate(item.createdAt, true)} · ${t('feedback.asNick', { nickname: item.nickname })}`;
        const message = document.createElement('p');
        message.className = 'feedback-message-text';
        message.textContent = item.message;
        card.append(head, meta, message);
        const reply = document.createElement('div');
        reply.className = `feedback-reply${item.adminReply ? '' : ' is-pending'}`;
        const replyTitle = document.createElement('strong');
        replyTitle.textContent = t('feedback.reply');
        const replyText = document.createElement('p');
        replyText.textContent = item.adminReply || t('feedback.noReply');
        reply.append(replyTitle, replyText);
        card.append(reply);
        listEl.append(card);
      }
    } catch (error) {
      listEl.replaceChildren();
      statusEl.hidden = false;
      statusEl.textContent = t('feedback.loadError', { message: String(error?.message ?? error) });
    }
  }
  load();
  return modal;
}
