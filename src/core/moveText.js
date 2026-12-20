/**
 * @file src/core/moveText.js
 * @summary Texto legible de jugadas y porcentajes compartido por catálogo, explorador y base en partida.
 * @requires i18n (t, piece).
 * @usedBy CatalogView, GameBookPanel y pruebas.
 */

import { piece, t } from './i18n/index.js';

/**
 * Convierte una jugada SAN en una etiqueta natural («Caballo a f6», «Peón captura en e4»).
 * @param {string} san Notación algebraica; admite sufijos de jaque o mate.
 * @param {(key: string, params?: object) => string} translate Traductor opcional para pruebas.
 * @returns {string} Etiqueta localizada de la jugada.
 */
export function friendlyMoveName(san, translate = t) {
  const clean = String(san ?? '').replace(/[+#]/g, '');
  if (clean.startsWith('O-O-O')) return translate('explorer.castleLong');
  if (clean.startsWith('O-O')) return translate('explorer.castleShort');
  const letter = /^[NBRQK]/.test(clean) ? clean[0] : 'p';
  const rest = letter === 'p' ? clean : clean.slice(1);
  const capture = rest.includes('x');
  const target = rest.replace('x', '').match(/[a-h][1-8]/)?.[0] ?? '';
  const rawName = piece(letter.toLowerCase(), 'nom');
  const stripped = String(rawName).replace(/^(el|la|los|las|le|les|the|der|die|das|il|lo)\s+/i, '');
  const name = stripped.charAt(0).toUpperCase() + stripped.slice(1);
  return capture
    ? translate('explorer.moveCapture', { piece: name, square: target })
    : translate('explorer.moveTo', { piece: name, square: target });
}

const FIGURINE_PIECES = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞' };

/**
 * Convierte una jugada SAN a notación figurina con símbolos de pieza para todas las piezas:
 * las letras K/Q/R/B/N se sustituyen por ♚/♛/♜/♝/♞, los peones llevan ♟ delante (♟e4, ♟exd5,
 * ♟e8=♛+) y el enroque se anota con ♚O-O o ♚O-O-O.
 * @param {string} san Notación algebraica; admite capturas, promoción, jaque y mate.
 * @returns {string} SAN con símbolos de pieza.
 */
export function figurineSan(san) {
  const text = String(san ?? '').trim();
  if (/^O-O(?:-O)?[+#]?$/.test(text)) return `♚${text}`;
  const mapped = text.replace(/[KQRBN]/g, (letter) => FIGURINE_PIECES[letter] ?? letter);
  return /^[a-h]/.test(text) ? `♟${mapped}` : mapped;
}

/**
 * Porcentaje redondeado de un valor sobre un total.
 * @param {number} value Parte del total.
 * @param {number} total Total de referencia.
 * @returns {string} Porcentaje como texto (por ejemplo, `46%`).
 */
export function formatPercent(value, total) {
  if (!total) return '0%';
  return `${Math.round(((value ?? 0) / total) * 100)}%`;
}

/**
 * Porcentaje de participación compacto: evita mostrar `0%` cuando hay partidas pero menos del 1%.
 * @param {number} value Parte del total.
 * @param {number} total Total de referencia.
 * @returns {string} Porcentaje redondeado o `<1%`.
 */
export function formatShare(value, total) {
  if (!total) return '0%';
  const rounded = Math.round(((value ?? 0) / total) * 100);
  return value > 0 && rounded === 0 ? '<1%' : `${rounded}%`;
}
