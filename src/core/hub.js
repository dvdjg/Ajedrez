/**
 * @file src/core/hub.js
 * @summary Resolución centralizada de la URL base del hub online configurado o del mismo origen.
 * @requires window y DOM opcionales; URL.
 * @usedBy profile, errorReport, feedback y pruebas.
 */

/**
 * Normaliza una URL de hub a su origen HTTP(S), aceptando URLs de WebSocket.
 * @param {string} configured URL configurada en `AJEDREZ_HUB_URL` o meta `ajedrez-hub-url`.
 * @param {string} fallback Origen alternativo cuando no hay configuración.
 * @returns {string} Origen sin barra final, o cadena vacía si no se puede resolver.
 */
export function normalizeHubBase(configured = '', fallback = '') {
  let base = String(configured || fallback || '').trim();
  if (!base) return '';
  try {
    const url = new URL(base, String(fallback || '').trim() || undefined);
    if (url.protocol === 'ws:') url.protocol = 'http:';
    if (url.protocol === 'wss:') url.protocol = 'https:';
    base = url.origin;
  } catch {
    return '';
  }
  return base.replace(/\/$/, '');
}

/**
 * Resuelve el origen del hub a partir de la configuración global, la meta del documento
 * y, como último recurso, el origen actual de la página.
 * @returns {string} Origen base sin barra final.
 */
export function resolveHubBase() {
  const hasWindow = typeof window !== 'undefined';
  const configured = (hasWindow && window.AJEDREZ_HUB_URL)
    || (typeof document !== 'undefined' ? document.querySelector('meta[name="ajedrez-hub-url"]')?.content : '')
    || '';
  const fallback = hasWindow && window.location?.origin ? window.location.origin : '';
  let base = String(configured || fallback || '').trim();
  try {
    const url = new URL(base, hasWindow ? window.location?.href : undefined);
    if (url.protocol === 'ws:') url.protocol = 'http:';
    if (url.protocol === 'wss:') url.protocol = 'https:';
    base = url.origin;
  } catch {}
  return String(base).replace(/\/$/, '');
}
