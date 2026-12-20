import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('Aprender integra las lecciones interactivas dentro del catálogo', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({ speechEnabled: false }));
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));

  await expect(page.locator('#card-lessons')).toHaveCount(0);
  await expect(page.locator('#screen-lessons')).toHaveCount(0);
  await page.locator('#card-catalog').click();
  await expect(page.locator('#screen-catalog')).toHaveClass(/is-active/);
  await expect(page.locator('#catalog-categories [data-catalog-category]')).toHaveCount(8);

  const lessonsCategory = page.locator('[data-catalog-category="lecciones"]');
  await expect(lessonsCategory).toContainText('Lecciones interactivas');
  await lessonsCategory.click();
  await expect(page.locator('#catalog-lessons-layout')).toBeVisible();
  await expect(page.locator('#catalog-layout')).toBeHidden();
  await expect(page.locator('#lessons-list .lesson-item')).toHaveCount(4);
  await expect(page.locator('#lessons-lesson-title')).toContainText('Giuoco Piano');
  await expect(page.locator('#lessons-board .cb-square')).toHaveCount(64);
  await expect(page.locator('#lessons-counter')).toContainText('0');

  await page.locator('#lessons-branches .lesson-branch').first().click();
  await expect(page.locator('#lessons-counter')).toContainText('1');

  await page.locator('[data-catalog-category="clasicas"]').click();
  await expect(page.locator('#catalog-layout')).toBeVisible();
  await expect(page.locator('#catalog-lessons-layout')).toBeHidden();
  await expect(page.locator('#catalog-title')).not.toHaveText('');

  await page.evaluate(() => window.ajedrezApp.navigate('lessons'));
  await expect(page.locator('#screen-catalog')).toHaveClass(/is-active/);
  await expect(page.locator('#catalog-lessons-layout')).toBeVisible();
  await expect(page.locator('[data-catalog-category="lecciones"]')).toHaveClass(/is-active/);
});

test('Aprender canta siempre la jugada antes del comentario en lecciones y fichas', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => {
    window.__spoken = [];
    window.ajedrezApp.speak = async (text) => {
      window.__spoken.push(String(text ?? ''));
      return true;
    };
    if (window.ajedrezApp.speech) window.ajedrezApp.speech.cancel = () => {};
  });
  await page.locator('#card-catalog').click();
  await expect(page.locator('#screen-catalog')).toHaveClass(/is-active/);

  // Lecciones: clic en variante, siguiente, anterior, escuchar y ¿Por qué?
  await page.locator('[data-catalog-category="lecciones"]').click();
  await expect(page.locator('#catalog-lessons-layout')).toBeVisible();
  await page.locator('#lessons-list .lesson-item').first().click();
  await page.locator('#lessons-branches .lesson-branch').first().click();
  await expect(page.locator('#lessons-counter')).toContainText('1');
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e4.');
  await page.locator('#lessons-next').click();
  await expect(page.locator('#lessons-counter')).toContainText('2');
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e5.');
  await page.locator('#lessons-prev').click();
  await expect(page.locator('#lessons-counter')).toContainText('1');
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e4.');
  await page.locator('#lessons-listen').click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e4.');
  await page.locator('#lessons-why').click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e4.');

  // Reproducción automática de la lección: también anuncia la jugada.
  await page.locator('#lessons-list .lesson-item').first().click();
  await page.evaluate(() => { window.__spoken = []; });
  await page.locator('#lessons-play').click();
  await expect.poll(() => page.evaluate(() => window.__spoken.some((text) => text.includes('Peón a e4.'))), { timeout: 8000 }).toBe(true);
  await page.locator('#lessons-play').click();

  // Fichas del catálogo: paso a paso, escuchar y reproducción.
  await page.locator('[data-catalog-category="clasicas"]').click();
  await expect(page.locator('#catalog-layout')).toBeVisible();
  await expect(page.locator('#catalog-title')).toContainText('Apertura Española');
  await page.locator('#catalog-step-start').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.catalog.stepIndex)).toBe(0);
  await page.evaluate(() => { window.__spoken = []; });
  await page.locator('#catalog-step-next').click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e4.');
  await page.locator('#catalog-listen').click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e4.');
  await page.locator('#catalog-step-next').click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e5.');
  await page.evaluate(() => { window.__spoken = []; });
  await page.locator('#catalog-step-play').click();
  await expect.poll(() => page.evaluate(() => window.__spoken.some((text) => text.includes('Caballo a f3.'))), { timeout: 8000 }).toBe(true);
  await page.locator('#catalog-step-play').click();
});
