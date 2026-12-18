/**
 * @file src/core/errorReport.js
 * @summary Construye, formatea y envía informes técnicos de errores sin datos personales ni partidas.
 * @requires fetch, AbortController, navigator y DOM opcionales.
 * @usedBy ui/errorReportView y main.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { resolveHubBase } from './hub.js';

const RECENT_LIMIT = 8;
const recentErrors = [];

function asText(value, maxLength = 4000) {
  return String(value ?? '').trim().slice(0, maxLength);
}

function errorInfo(error) {
  if (error instanceof Error) {
    return {
      name: asText(error.name || 'Error', 80),
      message: asText(error.message || error.name || 'Error', 2000) || 'Error',
      stack: asText(error.stack || '', 8000),
    };
  }
  if (error && typeof error === 'object') {
    return {
      name: asText(error.name || 'Error', 80),
      message: asText(error.message || JSON.stringify(error), 2000) || 'Error',
      stack: asText(error.stack || '', 8000),
    };
  }
  return { name: 'Error', message: asText(error, 2000) || 'Error', stack: '' };
}

/** Registra un error reciente en el buffer en memoria que acompaña al siguiente informe. */
export function rememberError(error, context = '') {
  const info = errorInfo(error);
  recentErrors.push({
    at: new Date().toISOString(),
    context: asText(context, 200),
    name: info.name,
    message: info.message,
    stack: info.stack,
  });
  if (recentErrors.length > RECENT_LIMIT) recentErrors.shift();
  return info;
}


/**
 * Construye el informe técnico sin incluir credenciales, perfiles ni partidas.
 * @param {unknown} error Error capturado.
 * @param {string} context Fase o pantalla donde ocurrió.
 * @param {{extra?: object}} options Metadatos adicionales permitidos.
 * @returns {object} Informe serializable.
 */
export function buildErrorReport(error, context = '', options = {}) {
  const info = errorInfo(error);
  const hasDom = typeof document !== 'undefined';
  const hasNavigator = typeof navigator !== 'undefined';
  const hasWindow = typeof window !== 'undefined';
  const hasLocation = typeof location !== 'undefined';
  const lang = (hasDom && document.documentElement?.lang) || (hasNavigator && navigator.language) || '';
  const version = (hasDom && document.querySelector('meta[name="ajedrez-version"]')?.content) || '';
  const standalone = Boolean(
    hasWindow && (
      window.matchMedia?.('(display-mode: standalone)')?.matches
      || navigator?.standalone
    ),
  );
  const report = {
    schema: 1,
    id: `err-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    version,
    context: asText(context, 200),
    name: info.name,
    message: info.message,
    stack: info.stack,
    url: hasLocation ? `${location.origin}${location.pathname}` : '',
    language: asText(lang, 20),
    userAgent: hasNavigator ? asText(navigator.userAgent, 400) : '',
    platform: hasNavigator ? asText(navigator.userAgentData?.platform || navigator.platform || '', 160) : '',
    standalone,
    native: Boolean(hasWindow && window.Capacitor?.isNativePlatform?.()),
    online: hasNavigator ? navigator.onLine !== false : true,
    serviceWorker: hasNavigator ? Boolean(navigator.serviceWorker?.controller) : false,
    screen: hasWindow ? asText(window.ajedrezApp?.currentScreen || '', 80) : '',
    recentErrors: recentErrors.map((entry) => ({ ...entry })),
  };
  for (const [key, value] of Object.entries(options.extra ?? {})) {
    if (['id', 'createdAt', 'recentErrors', 'stack', 'userAgent'].includes(key)) continue;
    if (typeof value === 'string') report[key] = asText(value, 500);
  }
  return report;
}

/** Da formato legible al informe para copiarlo, descargarlo o adjuntarlo a una incidencia. */
export function formatErrorReport(report) {
  const lines = [
    `Ajedrez ${report.version || '—'} · ${report.createdAt}`,
    `Informe: ${report.id}`,
    `Contexto: ${report.context || '—'}`,
    `Error: ${report.name || 'Error'}: ${report.message || '—'}`,
    `Pantalla: ${report.screen || '—'} · Idioma: ${report.language || '—'}`,
    `Entorno: ${report.platform || '—'} · ${report.standalone ? 'PWA instalada' : 'Navegador'} · ${report.native ? 'App nativa' : 'Web'}`,
    `Red: ${report.online ? 'conectado' : 'sin conexión'} · Service Worker: ${report.serviceWorker ? 'sí' : 'no'}`,
    `URL: ${report.url || '—'}`,
  ];
  if (report.stack) lines.push('', 'Stack:', report.stack);
  if (report.recentErrors?.length) {
    lines.push('', 'Errores recientes:');
    for (const item of report.recentErrors.slice(-5)) {
      lines.push(`- [${item.at}] ${item.context ? `${item.context}: ` : ''}${item.name}: ${item.message}`);
    }
  }
  return lines.join('\n');
}

/** Genera una URL prellenada para abrir una incidencia en GitHub. */
export function errorIssueUrl(report) {
  const title = `Error: ${String(report.message || 'Error').slice(0, 90)} (${report.version || 'sin versión'})`;
  const body = `${formatErrorReport(report).slice(0, 5000)}\n\n---\nDescribe aquí qué estabas haciendo antes del error:`;
  return `https://github.com/dvdjg/Ajedrez/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

/**
 * Envía el informe al Worker del proyecto con un timeout de 8 s.
 * @returns {Promise<object>} Respuesta JSON del servidor.
 */
export async function submitErrorReport(report) {
  const base = resolveHubBase();
  if (!base) throw new Error('sin-servidor');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${base}/api/error-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || `HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}
