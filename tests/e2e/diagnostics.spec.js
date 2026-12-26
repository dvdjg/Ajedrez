import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('Ajustes descarga el diagnóstico local en JSON y permite borrarlo', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({
        version: 4,
        language: 'es',
        speechEnabled: false,
        commentaryLevel: 'off',
        sound: false,
      }));
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => window.ajedrezApp.navigate('settings'));

  const block = page.locator('.settings-diagnostics');
  const status = page.locator('#settings-diagnostics-status');
  await expect(block).toBeVisible();
  await expect(status).toContainText('eventos');
  const version = await page.locator('meta[name="ajedrez-version"]').getAttribute('content');

  const downloadPromise = page.waitForEvent('download');
  await page.locator('#settings-diagnostics-download').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^ajedrez-diagnostico-.*\.json$/);
  const report = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(report.schema).toBe(1);
  expect(report.context.version).toBe(version);
  expect(report.events.some((event) => event.type === 'screen' && event.name === 'settings')).toBe(true);
  await expect(page.locator('.toast').last()).toContainText('Diagnóstico descargado en JSON');

  await page.locator('#settings-diagnostics-clear').click();
  await expect(page.locator('.toast').last()).toContainText('Diagnóstico borrado');
  await expect(status).toContainText('0 eventos');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.diagnostics.v1')).events.length)).toBe(0);
});

test('un cierre anterior sin apagado avisa al arrancar y queda en el diagnóstico', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({
        version: 4,
        language: 'es',
        speechEnabled: false,
        commentaryLevel: 'off',
        sound: false,
      }));
      localStorage.setItem('ajedrez.diagnostics.v1', JSON.stringify({
        v: 1,
        bootAt: Date.now() - 600000,
        clean: false,
        context: { version: '1.38.3' },
        events: [{ t: Date.now() - 300000, type: 'game_over', reason: 'flag' }],
        memory: [{ t: Date.now() - 200000, usedMB: 910.5, reason: 'interval' }],
      }));
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await expect(page.locator('.toast').first()).toContainText('La sesión anterior se cerró de forma anormal');

  const snapshot = await page.evaluate(async () => {
    const module = await import('/src/core/diagnostics.js');
    return module.getDiagnosticsSnapshot();
  });
  expect(snapshot.previousUnclean.version).toBe('1.38.3');
  expect(snapshot.previousUnclean.memory.usedMB).toBe(910.5);
  expect(snapshot.events.some((event) => event.type === 'previous_session_abnormal')).toBe(true);

  await page.evaluate(() => window.ajedrezApp.navigate('settings'));
  await expect(page.locator('#settings-diagnostics-status')).toContainText('La sesión anterior se cerró de forma anormal');
});
