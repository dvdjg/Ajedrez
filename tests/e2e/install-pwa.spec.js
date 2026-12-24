import { test, expect } from '@playwright/test';

test.use({
  serviceWorkers: 'block',
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.0.0',
});

test('Instalar PWA en Edge Android: explica el acceso directo y los permisos si no se instala', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await expect(page.locator('#install-card')).toBeVisible();
  await expect(page.locator('#install-pwa')).toBeHidden();
  await page.evaluate(() => {
    window.__promptCalls = 0;
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = () => {
      window.__promptCalls += 1;
      return Promise.resolve();
    };
    event.userChoice = Promise.resolve({ outcome: 'dismissed', platform: 'web' });
    window.dispatchEvent(event);
  });
  const button = page.locator('#install-pwa');
  const hint = page.locator('#install-pwa-hint');
  await expect(button).toBeVisible();
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('Edge para Android');
  await expect(hint).toContainText('Acceso directo en la pantalla de inicio');
  await button.click();
  await expect.poll(() => page.evaluate(() => window.__promptCalls)).toBe(1);
  await expect(page.locator('.toast')).toContainText('No se instaló la aplicación');
  await expect(button).toBeHidden();
  await expect(hint).toContainText('No se instaló el icono');
  await expect(hint).toContainText('Chrome o descargar el APK');
});
