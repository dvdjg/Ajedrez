/**
 * @file src/ui/diamondBadge.js
 * @summary Insignia reutilizable de Partida Brillante para listados y resultados.
 * @requires i18n, util y componentes.
 * @usedBy LibraryView, HomeView y GameView.
 */

import { t } from '../core/i18n/index.js';
import { escapeHtml } from '../core/util.js';
import { icon } from './components.js';

export function diamondReasonLabel(reason) {
  return t(`diamond.reason.${reason || 'other'}`);
}

/** Devuelve la insignia de una partida guardada: diamante, perdida o vacía si es un registro antiguo. */
export function diamondBadgeHtml(record, { small = false, showLost = true } = {}) {
  if (!record || record.diamond === undefined) return '';
  const active = record.diamond === true;
  if (!active && (!showLost || record.mode === 'analysis')) return '';
  const reason = diamondReasonLabel(record.diamondLossReason);
  const title = active ? t(record.chess960 ? 'diamond.conditionsChess960' : 'diamond.conditions') : t('diamond.lostTitle', { reason });
  const label = active ? t('diamond.badge') : t('diamond.lostWithReason', { reason });
  return `<span class="diamond-badge${active ? '' : ' is-lost'}${small ? ' diamond-badge-sm' : ''}" title="${escapeHtml(title)}">${icon('diamond')}<span>${escapeHtml(label)}</span></span>`;
}
