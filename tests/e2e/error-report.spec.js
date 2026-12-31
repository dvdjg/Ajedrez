import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('un error muestra detalle real y permite enviar, copiar, descargar o abrir incidencia', async ({ page }) => {
  const posted = [];
  let failUpload = false;
  await page.route('**/api/error-report', async (route) => {
    posted.push(JSON.parse(route.request().postData() ?? '{}'));
    if (failUpload) {
      await route.fulfill({ status: 503, json: { error: 'db-unavailable' } });
      return;
    }
    await route.fulfill({ status: 201, json: { ok: true, id: 'err-test' } });
  });
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('Fallo de prueba en Windows');
    }, 0);
  });
  const modal = page.locator('.modal-error-report');
  await expect(modal).toBeVisible();
  await expect(modal).toContainText('Error inesperado en la aplicación');
  await expect(modal).toContainText('Detalle: Fallo de prueba en Windows');
  await expect(modal).toContainText('Contexto: Ejecución de la aplicación');
  await expect(modal).toContainText('Versión 1.49.11');
  await expect(modal.locator('a')).toHaveAttribute('href', /github\.com\/dvdjg\/Ajedrez\/issues\/new/);
  await expect(modal.getByRole('button', { name: /Enviar informe/ })).toBeVisible();
  await expect(modal.getByRole('button', { name: /Copiar informe/ })).toBeVisible();
  await expect(modal.getByRole('button', { name: /Descargar informe/ })).toBeVisible();

  await modal.getByRole('button', { name: /Enviar informe/ }).click();
  await expect.poll(() => posted.length).toBe(1);
  expect(posted[0].message).toBe('Fallo de prueba en Windows');
  expect(posted[0].context).toBe('Ejecución de la aplicación');
  expect(posted[0].version).toBe('1.49.11');
  expect(posted[0].stack).toContain('Fallo de prueba en Windows');
  expect(JSON.stringify(posted[0])).not.toContain('syncToken');
  await expect(modal).toBeHidden();
  await expect(page.locator('.toast')).toContainText('Informe enviado');

  failUpload = true;
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('Fallo sin servidor');
    }, 0);
  });
  const secondModal = page.locator('.modal-error-report');
  await expect(secondModal).toBeVisible();
  await expect(secondModal).toContainText('Detalle: Fallo sin servidor');
  await secondModal.getByRole('button', { name: /Enviar informe/ }).click();
  await expect(secondModal.locator('.error-report-status')).toContainText('No se pudo enviar el informe: db-unavailable');
  await expect(secondModal).toBeVisible();
  await expect(secondModal.locator('a')).toBeVisible();
});
