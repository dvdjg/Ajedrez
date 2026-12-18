/**
 * @file src/ui/errorReportView.js
 * @summary Diálogo de error con detalle real y opciones para enviar, copiar, descargar o publicar el informe.
 * @requires errorReport, i18n, util y componentes.
 * @usedBy App y main.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { t } from '../core/i18n/index.js';
import { copyText, downloadText, escapeHtml } from '../core/util.js';
import {
  buildErrorReport,
  errorIssueUrl,
  formatErrorReport,
  rememberError,
  submitErrorReport,
} from '../core/errorReport.js';
import { icon, showModal, showToast } from './components.js';

/**
 * Muestra el informe técnico de un error y ofrece enviarlo, copiarlo, descargarlo o abrir una incidencia.
 * @param {unknown} error Error capturado.
 * @param {{context?: string, title?: string|false, remember?: boolean}} options Contexto visible y control del buffer.
 * @returns {object} Modal creado.
 */
export function showErrorReportDialog(error, options = {}) {
  const context = options.context || t('errors.runtimeContext');
  if (options.remember !== false) rememberError(error, context);
  const report = buildErrorReport(error, context);
  const detailText = formatErrorReport(report);
  const title = options.title || t('errors.runtimeTitle');
  const body = document.createElement('div');
  body.className = 'error-report-dialog';
  body.innerHTML = `
    <p class="error-report-summary">${escapeHtml(t('errors.detail', { message: report.message }))}</p>
    <p class="error-report-context">${escapeHtml(t('errors.context', { context }))}${report.version ? ` · ${escapeHtml(t('errors.version', { version: report.version }))}` : ''}</p>
    <p class="field-help">${escapeHtml(t('errors.reportHint'))}</p>
    <details class="error-report-details">
      <summary>${escapeHtml(t('errors.details'))}</summary>
      <pre></pre>
    </details>
    <p class="error-report-status" role="status" hidden></p>
    <p class="error-report-issue"><a href="${escapeHtml(errorIssueUrl(report))}" target="_blank" rel="noopener noreferrer">${escapeHtml(t('errors.issue'))}</a></p>
  `;
  body.querySelector('pre').textContent = detailText;
  const status = body.querySelector('.error-report-status');
  const setStatus = (message, tone = '') => {
    status.hidden = !message;
    status.textContent = message;
    status.className = `error-report-status${tone ? ` is-${tone}` : ''}`;
  };
  let modal = null;
  let sending = false;
  modal = showModal({
    title,
    body,
    className: 'modal-error-report',
    onClose: () => options.onClose?.(),
    actions: [
      { label: t('errors.close'), variant: 'btn-ghost', onClick: () => {} },
      {
        label: `${icon('copy')}${t('errors.copy')}`,
        variant: 'btn-ghost',
        close: false,
        onClick: async () => {
          try {
            await copyText(detailText);
            setStatus(t('errors.copied'), 'ok');
          } catch (error) {
            setStatus(String(error?.message ?? error), 'error');
          }
        },
      },
      {
        label: `${icon('download')}${t('errors.download')}`,
        variant: 'btn-ghost',
        close: false,
        onClick: () => {
          downloadText(`ajedrez-error-${report.id}.txt`, detailText, 'text/plain');
          setStatus(t('errors.downloaded'), 'ok');
        },
      },
      {
        label: `${icon('send')}${t('errors.send')}`,
        variant: 'btn-primary',
        primary: true,
        close: false,
        onClick: async () => {
          if (sending) return;
          sending = true;
          setStatus(t('errors.sending'));
          try {
            await submitErrorReport(report);
            setStatus(t('errors.sent'), 'ok');
            showToast(t('errors.sent'), 'success');
            modal?.close();
          } catch (sendError) {
            const message = String(sendError?.message || sendError);
            setStatus(t('errors.sendError', { message }), 'error');
            showToast(t('errors.sendError', { message }), 'error', 5000);
          } finally {
            sending = false;
          }
        },
      },
    ],
  });
}
