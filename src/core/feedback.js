/**
 * @file src/core/feedback.js
 * @summary Cliente de sugerencias/comentarios: token anónimo local, envío y consulta de respuestas.
 * @requires localStorage, crypto, fetch y DOM.
 * @usedBy App, feedbackView y pruebas.
 */

import { resolveHubBase } from './hub.js';

const TOKEN_KEY = 'ajedrez.feedback.token';

export const FEEDBACK_CATEGORIES = ['suggestion', 'bug', 'other'];


/** Devuelve el token anónimo local del dispositivo y lo crea si no existe. */
export function ensureFeedbackToken() {
  let token = '';
  try {
    token = localStorage.getItem(TOKEN_KEY) ?? '';
  } catch {}
  if (!/^[a-f0-9]{32,128}$/i.test(token)) {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    token = Array.from(bytes).map((byte) => byte.toString(16).padStart(2, '0')).join('');
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {}
  }
  return token;
}

async function feedbackRequest(path, options = {}) {
  const token = ensureFeedbackToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`${resolveHubBase()}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(options.headers ?? {}),
      },
      cache: 'no-store',
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || `HTTP ${response.status}`);
      error.code = data.error || 'http-error';
      error.status = response.status;
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Envía una sugerencia o comentario a la API de feedback.
 * @param {{nickname: string, category: string, message: string, page?: string, version?: string, language?: string, website?: string}} payload
 * @returns {Promise<object>} Confirmación del servidor.
 */
export function submitFeedback({ nickname, category, message, page = '', version = '', language = '', website = '' }) {
  return feedbackRequest('/api/feedback', {
    method: 'POST',
    body: JSON.stringify({ nickname, category, message, page, version, language, website }),
  });
}

/** Recupera los mensajes y respuestas asociados al token de este dispositivo. */
export async function fetchMyFeedback() {
  const data = await feedbackRequest('/api/feedback/mine', { method: 'GET' });
  return Array.isArray(data.items) ? data.items : [];
}
