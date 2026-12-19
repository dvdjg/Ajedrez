import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('HTML antiguo sin #screen-stream junto a JS nuevo no rompe el arranque', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const response = await route.fetch();
    let html = await response.text();
    html = html.replace(/\s*<section id="screen-stream"[^>]*><\/section>/, '');
    html = html.replace(/<button[^>]*id="stream-button"[^>]*>[\s\S]*?<\/button>/, '');
    html = html.replace(/<label class="font-picker"[\s\S]*?<\/label>/, '');
    await route.fulfill({ response, body: html });
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await expect(page.locator('#screen-home')).toHaveClass(/is-active/);
  expect(await page.evaluate(() => Boolean(document.getElementById('screen-stream')))).toBe(true);
  expect(errors).toEqual([]);
});
