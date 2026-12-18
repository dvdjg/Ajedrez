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
