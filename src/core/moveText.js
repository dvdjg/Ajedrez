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

const FIGURINE_PIECES = {
  w: { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', p: '♙' },
  b: { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', p: '♟' },
};

/**
 * Convierte una jugada SAN a notación figurina con el color de la pieza que mueve:
 * las blancas usan ♔♕♖♗♘♙ (U+2654–U+2659) y las negras ♚♛♜♝♞♟ (U+265A–U+265F).
 * Las letras K/Q/R/B/N se sustituyen por la figura correspondiente, los peones llevan
 * su peón delante (♙e4, ♟exd5, ♙e8=♕+) y el enroque se anota con ♔O-O / ♚O-O-O.
 * @param {string} san Notación algebraica; admite capturas, promoción, jaque y mate.
 * @param {'w'|'b'|null} [color='b'] Color de la pieza que mueve; por defecto negras por compatibilidad.
 * @returns {string} SAN con símbolos de pieza del color indicado.
 */
export function figurineSan(san, color = 'b') {
  const palette = FIGURINE_PIECES[color === 'w' ? 'w' : 'b'];
  const text = String(san ?? '').trim();
  if (/^O-O(?:-O)?[+#]?$/.test(text)) return `${palette.K}${text}`;
  const mapped = text.replace(/[KQRBN]/g, (letter) => palette[letter] ?? letter);
  return /^[a-h]/.test(text) ? `${palette.p}${mapped}` : mapped;
}

const PIECE_SAN_RE = /(?<![A-Za-z0-9])((?:O-O-O|O-O)[+#]?|[KQRBN](?:[a-h]?[1-8])?x?[a-h][1-8](?:=[QRBN])?[+#]?)(?![A-Za-z0-9])/g;
const PAWN_CAPTURE_SAN_RE = /(?<![A-Za-z0-9])([a-h]x[a-h][1-8](?:=[QRBN])?[+#]?)(?![A-Za-z0-9])/g;

function escapeRegExp(value) {
  let escaped = '';
  const special = new Set(['\\', '^', '$', '.', '*', '+', '?', '(', ')', '[', ']', '{', '}', '|']);
  for (const char of String(value ?? '')) {
    escaped += special.has(char) ? '\\' + char : char;
  }
  return escaped;
}

/**
 * Convierte notación SAN dentro de un comentario en glifos de ajedrez del color indicado.
 * Sustituye piezas, enroques, capturas de peón y las jugadas conocidas indicadas en `knownSans`
 * (por ejemplo la mejor alternativa), sin alterar referencias a casillas sueltas.
 */
export function figurineNotation(text, color = 'w', knownSans = []) {
  const paletteColor = color === 'b' ? 'b' : 'w';
  let value = String(text ?? '');
  for (const san of Array.isArray(knownSans) ? knownSans : [knownSans]) {
    if (!san) continue;
    const token = String(san);
    const pattern = new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(token)}(?![A-Za-z0-9])`);
    value = value.replace(pattern, () => figurineSan(token, paletteColor));
  }
  value = value.replace(PIECE_SAN_RE, (match) => figurineSan(match, paletteColor));
  value = value.replace(PAWN_CAPTURE_SAN_RE, (match) => figurineSan(match, paletteColor));
  return value;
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
