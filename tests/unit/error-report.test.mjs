import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildErrorReport,
  errorIssueUrl,
  formatErrorReport,
  rememberError,
} from '../../src/core/errorReport.js';

test('el informe técnico incluye contexto, error y pila sin datos privados', () => {
  const error = new TypeError('Fallo de prueba');
  rememberError(error, 'Prueba unitaria');
  const report = buildErrorReport(error, 'Inicio de la aplicación');
  assert.equal(report.schema, 1);
  assert.equal(report.name, 'TypeError');
  assert.equal(report.message, 'Fallo de prueba');
  assert.match(report.stack, /Fallo de prueba/);
  assert.equal(report.context, 'Inicio de la aplicación');
  assert.ok(Array.isArray(report.recentErrors));
  assert.ok(report.recentErrors.some((item) => item.context === 'Prueba unitaria'));
  assert.equal(JSON.stringify(report).includes('syncToken'), false);
  assert.equal(JSON.stringify(report).includes('localStorage'), false);
  const text = formatErrorReport(report);
  assert.match(text, /Contexto: Inicio de la aplicación/);
  assert.match(text, /TypeError: Fallo de prueba/);
  const issue = errorIssueUrl(report);
  assert.match(issue, /^https:\/\/github\.com\/dvdjg\/Ajedrez\/issues\/new\?title=/);
  assert.match(issue, /body=/);
});
