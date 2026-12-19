import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function startEngine(page) {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await page.locator('#game-board').scrollIntoViewIfNeeded();
}

const square = (page, name) => page.locator(`#game-board .cb-square[data-square="${name}"]`);

async function clickWithoutScrolling(page, locator) {
  await locator.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForTimeout(200);
  const before = await page.evaluate(() => window.scrollY);
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  return before;
}

test('deshacer y pista no desplazan la página en móvil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await startEngine(page);
  await square(page, 'e2').click();
  await square(page, 'e4').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply), { timeout: 30000 }).toBeGreaterThanOrEqual(2);
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.engineBusy), { timeout: 30000 }).toBe(false);

  const yUndo = await clickWithoutScrolling(page, page.locator('#btn-game-undo'));
  await page.waitForTimeout(550);
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - yUndo)).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(0);

  const yHint = await clickWithoutScrolling(page, page.locator('#btn-game-hint'));
  await page.waitForTimeout(1800);
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - yHint)).toBeLessThanOrEqual(2);
});

test('tamaño de letra desde cabecera y ajustes, persiste y agranda más los textos pequeños', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.reload();
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  const headerSelect = page.locator('#header-font-size-select');
  await expect(headerSelect).toHaveValue('normal');
  const normal = await page.evaluate(() => ({
    html: parseFloat(getComputedStyle(document.documentElement).fontSize),
    small: parseFloat(getComputedStyle(document.querySelector('.field-help')).fontSize),
    heading: parseFloat(getComputedStyle(document.querySelector('.hero-copy h1')).fontSize),
  }));
  await headerSelect.selectOption('xlarge');
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.textSize)).toBe('xlarge');
  const xlarge = await page.evaluate(() => ({
    html: parseFloat(getComputedStyle(document.documentElement).fontSize),
    small: parseFloat(getComputedStyle(document.querySelector('.field-help')).fontSize),
    heading: parseFloat(getComputedStyle(document.querySelector('.hero-copy h1')).fontSize),
  }));
  expect(xlarge.small / normal.small).toBeGreaterThan(xlarge.html / normal.html);
  expect(xlarge.small / normal.small).toBeGreaterThan(xlarge.heading / normal.heading);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  await page.locator('.bottom-nav [data-nav="settings"]').click();
  await expect(page.locator('#settings-font-size')).toHaveValue('xlarge');
  await page.locator('#settings-font-size').selectOption('large');
  await expect(headerSelect).toHaveValue('large');
  await page.reload();
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await expect(page.locator('#header-font-size-select')).toHaveValue('large');
  await expect(page.locator('#settings-font-size')).toHaveValue('large');
  expect(await page.evaluate(() => document.documentElement.dataset.textSize)).toBe('large');
});

test('texto muy grande en alemán no desborda ni solapa botones en móvil', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({ version: 3, language: 'de', fontSize: 'xlarge' }));
    } catch {}
  });
  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await page.waitForFunction(() => Boolean(window.ajedrezApp));
    for (const target of [null, '.bottom-nav [data-nav="settings"]']) {
      if (target) {
        await page.locator(target).click();
        await page.waitForTimeout(150);
      }
      const layout = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth,
        headerRight: Math.round(document.querySelector('.header-tools').getBoundingClientRect().right),
      }));
      expect(layout.sw).toBeLessThanOrEqual(layout.cw + 1);
      expect(layout.headerRight).toBeLessThanOrEqual(layout.cw + 1);
    }
  }
});

test('idioma português (Brasil): se selecciona, traduce la interfaz y persiste', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.reload();
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  const languageSelect = page.locator('#header-tools select, .language-picker select').first();
  await languageSelect.selectOption('pt');
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt');
  await expect(page.locator('.bottom-nav [data-nav="home"]')).toContainText('Início');
  await expect(page.locator('#btn-start-engine')).toContainText('Jogar contra o motor');
  await expect(page.locator('#header-font-size-select')).toHaveAttribute('title', 'Tamanho da letra');
  await page.locator('.bottom-nav [data-nav="settings"]').click();
  await expect(page.locator('#settings-font-size')).toBeVisible();
  await page.locator('.bottom-nav [data-nav="home"]').click();
  await page.locator('#stream-button').click();
  await expect(page.locator('#screen-stream')).toHaveClass(/is-active/);
  await page.reload();
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt');
  await expect(page.locator('.bottom-nav [data-nav="home"]')).toContainText('Início');
});
