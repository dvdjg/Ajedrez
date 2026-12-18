/**
 * @file src/core/titles.js
 * @summary Distingue títulos puestos por el jugador de los títulos automáticos antiguos.
 * @requires Date y campos white/black/createdAt del registro.
 * @usedBy LibraryView, HomeView, GameView, AnalysisView y pruebas.
 * @see docs/REFERENCIA_CODIGO.md
 */

function timeLabel(timestamp) {
  const date = new Date(timestamp ?? 0);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function looksGenerated(record) {
  const title = String(record?.title ?? '').trim();
  const white = String(record?.white ?? '').trim();
  const black = String(record?.black ?? '').trim();
  const time = timeLabel(record?.createdAt);
  if (!title || !white || !black || !time) return false;
  const prefix = `${white} vs ${black} · `;
  if (!title.startsWith(prefix)) return false;
  const rest = title.slice(prefix.length);
  return rest === time || rest.endsWith(` · ${time}`);
}

/**
 * Indica si el título lo escribió el jugador y no es el título automático de versiones antiguas.
 * @param {object} record Registro de biblioteca.
 * @returns {boolean}
 */
export function hasCustomGameTitle(record) {
  const title = String(record?.title ?? '').trim();
  if (!title) return false;
  if (record?.customTitle === true) return true;
  if (record?.customTitle === false) return false;
  return !looksGenerated(record);
}
