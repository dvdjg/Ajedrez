import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('Aprender integra las lecciones interactivas dentro del catálogo', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({ version: 4, speechEnabled: false }));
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

  await page.locator('#lessons-next').click();
  await page.locator('#lessons-branches .lesson-branch').first().click();
  await expect(page.locator('#lessons-counter')).toContainText('1');
  await expect(page.locator('#catalog-picker')).toBeVisible();
  await expect(page.locator('#catalog-picker-toggle')).toHaveAttribute('aria-expanded', 'true');

  await page.locator('[data-catalog-category="clasicas"]').click();
  await expect(page.locator('#catalog-layout')).toBeVisible();
  await expect(page.locator('#catalog-lessons-layout')).toBeHidden();
  await expect(page.locator('#catalog-title')).not.toHaveText('');
  await expect(page.locator('#catalog-picker')).toBeVisible();
  await page.locator('#catalog-items .catalog-item').first().click();
  await expect(page.locator('#catalog-picker')).toBeVisible();
  await expect(page.locator('#catalog-picker-toggle')).toHaveAttribute('aria-expanded', 'true');
  await page.locator('#catalog-picker-toggle').click();
  await expect(page.locator('#catalog-picker')).toBeHidden();
  await expect(page.locator('#catalog-picker-toggle')).toHaveAttribute('aria-expanded', 'false');
  await page.locator('#catalog-picker-toggle').click();
  await expect(page.locator('#catalog-picker')).toBeVisible();

  await page.evaluate(() => window.ajedrezApp.navigate('lessons'));
  await expect(page.locator('#screen-catalog')).toHaveClass(/is-active/);
  await expect(page.locator('#catalog-lessons-layout')).toBeVisible();
  await expect(page.locator('[data-catalog-category="lecciones"]')).toHaveClass(/is-active/);
  await expect(page.locator('#catalog-picker')).toBeVisible();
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
  await page.locator('#lessons-next').click();
  await page.locator('#lessons-branches .lesson-branch').first().click();
  await expect(page.locator('#lessons-counter')).toContainText('1');
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e4.');
  await page.locator('#lessons-next').click();
  await page.locator('#lessons-branches .lesson-branch').first().click();
  await expect(page.locator('#lessons-counter')).toContainText('2');
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a e5.');
  await page.locator('#lessons-route [data-lesson-depth="1"]').click();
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
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.catalog.stepIndex)).toBe(0);
  await expect(page.locator('#catalog-step-start')).toBeDisabled();
  await expect(page.locator('#catalog-step-next')).toHaveText('Siguiente');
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

test('Catálogo de aperturas: la Española fuerza Bb5 y ofrece sus alternativas con probabilidad', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => {
    window.__spoken = [];
    window.ajedrezApp.speak = async (text) => { window.__spoken.push(String(text ?? '')); return true; };
    if (window.ajedrezApp.speech) window.ajedrezApp.speech.cancel = () => {};
  });
  await page.locator('#card-catalog').click();
  await page.locator('[data-catalog-category="clasicas"]').click();
  await expect(page.locator('#catalog-title')).toContainText('Apertura Española');
  await expect(page.locator('#catalog-step-next')).toHaveText('Siguiente');

  // La ficha no ofrece d4, c4 ni Bc4: avanza por la línea que define la Española.
  const forced = [['e4', 'Peón a e4.'], ['e5', 'Peón a e5.'], ['Nf3', 'Caballo a f3.'], ['Nc6', 'Caballo a c6.'], ['Bb5', 'Alfil a b5.']];
  for (const [san, phrase] of forced) {
    await page.evaluate(() => { window.__spoken = []; });
    await page.locator('#catalog-step-next').click();
    await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain(phrase);
    await expect(page.locator('#catalog-branches .lesson-branch')).toHaveCount(0);
    if (san === 'Nc6') {
      expect(await page.evaluate(() => window.ajedrezApp.views.catalog.tree.map((node) => node.san))).toEqual(['Bb5']);
    }
  }
  await expect(page.locator('#catalog-step-next')).toContainText('2 opciones');
  await page.locator('#catalog-step-next').click();
  const options = page.locator('#catalog-branches .lesson-branch');
  await expect(options).toHaveCount(2);
  await expect(page.locator('#catalog-branches')).not.toContainText('Bc4');
  const probabilities = await options.evaluateAll((buttons) => buttons.map((button) => Number(button.dataset.branchProbability)));
  expect(probabilities.reduce((sum, value) => sum + value, 0)).toBe(100);
  await expect(options.first()).toContainText('a6');
  await expect(options.first()).toContainText('≈67 %');
  await expect(options.nth(1)).toContainText('Nf6');

  // Ramas de la Española y vuelta a la bifurcación.
  await page.locator('#catalog-branches [data-catalog-branch="a6"]').click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Peón a a6.');
  expect(await page.evaluate(() => window.ajedrezApp.views.catalog.currentPosition.fen())).toContain('p1n5/1B2p3');
  await expect(page.locator('#catalog-step-next')).toContainText('2 opciones');
  await page.locator('#catalog-step-next').click();
  const replies = page.locator('#catalog-branches .lesson-branch');
  await expect(replies).toHaveCount(2);
  const replyProbabilities = await replies.evaluateAll((buttons) => buttons.map((button) => Number(button.dataset.branchProbability)));
  expect(replyProbabilities.reduce((sum, value) => sum + value, 0)).toBe(100);
  await page.locator('#catalog-branches [data-catalog-branch="Bxc6"]').click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Alfil captura en c6.');
  await page.locator('#catalog-step-end').click();
  await expect(page.locator('#catalog-branches .lessons-end-of-line')).toBeVisible();
  await expect(page.locator('#catalog-branches')).toContainText('Fin de esta variante');
  await page.locator('#catalog-branches [data-catalog-action="back-branch"]').click();
  await expect(page.locator('#catalog-branches .lesson-branch').first()).toBeVisible();
  await expect(page.locator('#catalog-step-next')).toContainText('Ocultar alternativas');
  await expect(page.locator('#catalog-step-prev')).toBeEnabled();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.catalog.branchMenuOpen)).toBe(true);
});

test('Aprender avisa de transposiciones en la rama escrita y en la narración', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => {
    window.__spoken = [];
    window.ajedrezApp.speak = async (text) => { window.__spoken.push(String(text ?? '')); return true; };
    if (window.ajedrezApp.speech) window.ajedrezApp.speech.cancel = () => {};
  });
  await page.locator('#card-catalog').click();
  await page.locator('[data-catalog-category="lecciones"]').click();
  await page.evaluate(() => {
    const view = window.ajedrezApp.views.catalog.lessonsView;
    view.selectLesson('queens-gambit');
    ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O', 'Nf3']
      .forEach((san) => view.playBranch(san, { narrate: false }));
  });
  await page.locator('#lessons-next').click();
  const h6 = page.locator('#lessons-branches [data-branch-san="h6"]');
  await expect(h6).toContainText("Transpone a Queen's Gambit Declined: Neo-Orthodox Variation");
  await page.evaluate(() => { window.__spoken = []; });
  await h6.click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? ''))
    .toContain("Transposición a Queen's Gambit Declined: Neo-Orthodox Variation");
  await expect(page.locator('#lessons-step-text')).toContainText("Transposición a Queen's Gambit Declined: Neo-Orthodox Variation");
  await expect(page.locator('#lessons-branches .lessons-transposition-box')).toContainText('Transposición');
  await expect(page.locator('#lessons-branches .lessons-transposition-box')).toContainText("misma posición por otro orden de jugadas");

  // La ficha del catálogo usa la misma detección en sus alternativas de la misma familia.
  const catalogData = await page.evaluate(async () => {
    const { searchLocalCatalog } = await import('/src/core/catalogSearch.js');
    const view = window.ajedrezApp.views.catalog;
    await view.loadSearchDatabase();
    const bishop = searchLocalCatalog('berlin').results.find((item) => item.moves === 'e4 e5 Bc4 Nf6');
    view.searchItemCache.set(bishop.id, bishop);
    view.selectSearchItem(bishop.id);
    ['e4', 'e5', 'Bc4', 'Nf6'].forEach((san) => view.playBranch(san));
    const bishopForeignBranches = view.tree.map((node) => node.san);
    const bishopNextDisabled = document.querySelector('#catalog-step-next').disabled;
    view.selectItem('espanola');
    const spanish = {
      text: view.branchOptionsSpeech(view.tree),
      count: view.branchNarrationOptions(view.tree).length,
    };
    view.selectItem('francesa');
    ['e4', 'e6', 'Nc3', 'd5'].forEach((san) => view.playBranch(san));
    return { bishopForeignBranches, bishopNextDisabled, spanish };
  });
  expect(catalogData.bishopForeignBranches).not.toContain('Nc3');
  expect(catalogData.bishopNextDisabled).toBe(true);
  expect(catalogData.spanish.count).toBeLessThanOrEqual(3);
  expect(catalogData.spanish.text).toContain('Después, las negras seguirían con');
  await page.locator('#catalog-step-next').click();
  const paulsen = page.locator('#catalog-branches [data-catalog-branch="d4"]');
  await expect(paulsen).toContainText('Transpone a French Defense: Paulsen Variation');
  await page.evaluate(() => { window.__spoken = []; });
  await paulsen.click();
  await expect.poll(() => page.evaluate(() => window.__spoken.at(-1) ?? '')).toContain('Transposición a French Defense: Paulsen Variation');
  await expect(page.locator('#catalog-tutor-text')).toContainText('Transposición a French Defense: Paulsen Variation');
  await expect(page.locator('#catalog-branches .lessons-transposition-box')).toContainText('misma posición por otro orden de jugadas');
});

test('Aprender: buscador por nombre en catálogo local y base ampliada de Lichess', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#card-catalog').click();
  await expect(page.locator('#catalog-picker')).toBeVisible();
  const input = page.locator('#catalog-search');
  await expect(input).toBeVisible();

  // Base ampliada: Halloween y Alien no están en las fichas curadas.
  await input.fill('halloween');
  await expect(page.locator('#catalog-search-status')).toContainText('coincidencias');
  const halloween = page.locator('#catalog-search-results .catalog-search-result', { hasText: 'Four Knights Game: Halloween Gambit' }).first();
  await expect(halloween).toBeVisible();
  await expect(halloween).toContainText('Lichess');
  await expect(halloween).toContainText('♙e4');
  const searchGlyphRatio = await halloween.locator('.catalog-search-line .figurine-glyphs').evaluate((el) => {
    const line = el.closest('.catalog-search-line');
    return parseFloat(getComputedStyle(el).fontSize) / parseFloat(getComputedStyle(line).fontSize);
  });
  expect(searchGlyphRatio).toBeCloseTo(1.2, 2);
  await halloween.click();
  await expect(page.locator('#catalog-title')).toHaveText('Four Knights Game: Halloween Gambit');
  await expect(page.locator('#catalog-layout')).toBeVisible();
  await expect(page.locator('#catalog-picker')).toBeVisible();
  await expect(page.locator('#catalog-board .cb-square')).toHaveCount(64);
  await expect(page.locator('#catalog-step-next')).toHaveText('Siguiente');

  await input.fill('alien');
  await expect(page.locator('#catalog-search-status')).toContainText('coincidencias');
  const alien = page.locator('#catalog-search-results .catalog-search-result', { hasText: 'Alien Gambit' }).first();
  await expect(alien).toBeVisible();
  await alien.click();
  await expect(page.locator('#catalog-title')).toHaveText('Caro-Kann Defense: Alien Gambit');
  await expect(page.locator('#catalog-step-counter')).toContainText('Jugada 0 de 11');

  // Consulta en español: el libro local y la traducción de la base ampliada encuentran el Gambito de Rey.
  await input.fill('gambito de rey');
  await expect(page.locator('#catalog-search-status')).toContainText('coincidencias');
  await expect(page.locator('#catalog-search-results .catalog-search-group-title').first()).toContainText('Catálogo y libro de aperturas');
  const localKing = page.locator('#catalog-search-results .catalog-search-result').filter({ has: page.locator('strong', { hasText: /^Gambito de Rey$/ }) }).first();
  await expect(localKing).toBeVisible();
  await expect(localKing).toContainText('Libro');
  await expect(page.locator('#catalog-search-results')).toContainText("King's Gambit Accepted");
  await localKing.click();
  await expect(page.locator('#catalog-title')).toHaveText('Gambito de Rey');
  await expect(page.locator('#catalog-step-next')).toHaveText('Siguiente');
  await expect(page.locator('#catalog-picker')).toBeVisible();

  await page.locator('#catalog-search-clear').click();
  await expect(page.locator('#catalog-search-results')).toBeHidden();
  await expect(input).toHaveValue('');
  await expect(page.locator('#catalog-categories')).toBeVisible();
  await expect(page.locator('#catalog-picker')).toBeVisible();
});

test('Jugadas históricas de Lichess: panel de jugadas con notación figurina y enlace', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#card-catalog').click();
  await expect(page.locator('#screen-catalog')).toHaveClass(/is-active/);
  await page.locator('[data-catalog-category="historicas"]').click();
  await expect(page.locator('#catalog-layout')).toBeVisible();
  await expect(page.locator('.catalog-group', { hasText: 'Partidas destacadas de Lichess' }).locator('.catalog-item')).toHaveCount(4);
  const lichessItems = page.locator('.catalog-group', { hasText: 'Partidas destacadas de Lichess' }).locator('.catalog-item');
  await expect(lichessItems.filter({ hasText: 'Carlsen–Ding' })).toContainText('Tata Steel Masters 2023');

  await lichessItems.filter({ hasText: 'Carlsen–Ding' }).click();
  await expect(page.locator('#catalog-picker')).toBeVisible();
  await expect(page.locator('#catalog-title')).toContainText('Carlsen–Ding');
  await expect(page.locator('#catalog-source-link')).toBeVisible();
  await expect(page.locator('#catalog-source-link')).toHaveAttribute('href', 'https://lichess.org/game/cJsGI6A4');
  await expect(page.locator('#catalog-moves-panel')).toBeVisible();
  await expect(page.locator('#catalog-moves-meta')).toContainText('Tata Steel Masters');
  await expect(page.locator('#catalog-moves-list .catalog-move-row')).toHaveCount(37);
  const firstRow = page.locator('#catalog-moves-list .catalog-move-row').first();
  await expect(firstRow.locator('.catalog-move-btn').nth(0)).toHaveText('♙d4');
  await expect(firstRow.locator('.catalog-move-btn').nth(1)).toHaveText('♞f6');
  const nf3 = page.locator('#catalog-moves-list .catalog-move-btn[data-catalog-san="Nf3"]').first();
  await expect(nf3).toHaveText('♘f3');
  const moveGlyphRatio = await nf3.locator('.figurine-glyphs').evaluate((el) => {
    const button = el.closest('.catalog-move-btn');
    return parseFloat(getComputedStyle(el).fontSize) / parseFloat(getComputedStyle(button).fontSize);
  });
  expect(moveGlyphRatio).toBeCloseTo(1.2, 2);
  await nf3.click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.catalog.stepIndex)).toBe(3);
  await expect(nf3).toHaveClass(/is-active/);
  expect(await page.evaluate(() => window.ajedrezApp.views.catalog.board.currentArrows.some((arrow) => arrow.from === 'g1' && arrow.to === 'f3'))).toBe(true);
  await expect(page.locator('#catalog-step-move')).toContainText('Caballo a f3');
  await page.locator('#catalog-step-end').click();
  await expect(page.locator('#catalog-review-section')).toBeVisible();
  await expect(page.locator('#catalog-review-text')).toContainText('Carlsen');
});

test('Lecciones: recorrido guiado por todas las variantes en profundidad y anchura', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#card-catalog').click();
  await page.locator('[data-catalog-category="lecciones"]').click();
  await expect(page.locator('#catalog-lessons-layout')).toBeVisible();
  await expect(page.locator('#lessons-traversal')).toHaveValue('depth');
  await expect(page.locator('#lessons-tour-progress')).toContainText('26 variantes');
  await page.evaluate(() => {
    window.__spoken = [];
    const app = window.ajedrezApp;
    app.speak = async (text) => { window.__spoken.push(String(text ?? '')); return true; };
    const view = app.views.catalog.lessonsView;
    view.wait = () => Promise.resolve();
  });

  // En profundidad: completa cada rama antes de volver a la bifurcación.
  await page.locator('#lessons-play').click();
  await page.waitForFunction(() => {
    const view = window.ajedrezApp.views.catalog.lessonsView;
    return !view.playing && window.__spoken.some((text) => text.includes('Recorrido completo'));
  }, { timeout: 30000 });
  const depth = await page.evaluate(() => ({
    spoken: window.__spoken,
    transitions: window.__spoken.filter((text) => text.includes('Hasta aquí llega esta variante.')).length,
  }));
  expect(depth.spoken[0]).toContain('Vamos a repasar');
  expect(depth.spoken[0]).toContain('en profundidad');
  expect(depth.spoken.some((text) => text.includes('hay 3 alternativas'))).toBe(true);
  expect(depth.spoken.some((text) => text.includes('Con las blancas, lo más jugado es Peón a e4. Después, las negras seguirían con Peón a e5'))).toBe(true);
  expect(depth.spoken.some((text) => text.includes('Peón a e4.'))).toBe(true);
  expect(depth.spoken.every((text) => !text.includes('aproximadamente un'))).toBe(true);
  expect(depth.spoken.some((text) => text.includes("transpone a Queen's Pawn Game: Symmetrical Variation"))).toBe(true);
  expect(depth.transitions).toBe(25);
  expect(depth.spoken.some((text) => text.includes('Volvemos a la posición inicial') && text.includes('probar otra alternativa'))).toBe(true);
  expect(depth.spoken.at(-1)).toContain('Recorrido completo: 26 variantes exploradas.');

  // En anchura: primero las líneas más cortas y todas las alternativas de cada nivel.
  await page.evaluate(() => { window.__spoken = []; });
  await page.locator('#lessons-traversal').selectOption('breadth');
  await expect(page.locator('#lessons-traversal')).toHaveValue('breadth');
  await page.locator('#lessons-play').click();
  await page.waitForFunction(() => {
    const view = window.ajedrezApp.views.catalog.lessonsView;
    return !view.playing && window.__spoken.some((text) => text.includes('Recorrido completo'));
  }, { timeout: 30000 });
  const breadth = await page.evaluate(() => ({
    spoken: window.__spoken,
    transitions: window.__spoken.filter((text) => text.includes('Hasta aquí llega esta variante.')).length,
  }));
  expect(breadth.spoken[0]).toContain('Vamos a repasar');
  expect(breadth.spoken[0]).toContain('en anchura');
  expect(breadth.spoken.some((text) => text.includes('hay 3 alternativas'))).toBe(true);
  expect(breadth.spoken.some((text) => text.includes('Con las blancas, lo más jugado es Peón a e4. Después, las negras seguirían con Peón a e5'))).toBe(true);
  expect(breadth.spoken.every((text) => !text.includes('aproximadamente un'))).toBe(true);
  expect(breadth.spoken[0]).not.toBe(depth.spoken[0]);
  expect(breadth.transitions).toBe(25);
  expect(breadth.spoken.at(-1)).toContain('Recorrido completo: 26 variantes exploradas.');
});

test('Lecciones: navegación por el árbol con Anterior, Siguiente, probabilidades y ruta clicable', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#card-catalog').click();
  await page.locator('[data-catalog-category="lecciones"]').click();
  await expect(page.locator('#catalog-lessons-layout')).toBeVisible();
  await expect(page.locator('#lessons-prev')).toBeDisabled();
  await expect(page.locator('#lessons-next')).toBeEnabled();
  await expect(page.locator('#lessons-next')).toContainText('4 opciones');
  await expect(page.locator('#lessons-route .explorer-path-node')).toHaveCount(1);
  await expect(page.locator('#lessons-route .explorer-path-node.is-active')).toContainText('Inicio');
  await expect(page.locator('#lessons-branches .lesson-branch')).toHaveCount(0);

  // Siguiente abre las alternativas con su probabilidad estimada.
  await page.locator('#lessons-next').click();
  await expect(page.locator('#lessons-branches h3')).toContainText('Elige la siguiente jugada');
  await expect(page.locator('#lessons-branches .lesson-branch')).toHaveCount(4);
  await expect(page.locator('#lessons-branches .lesson-branch-prob')).toHaveText(['≈40 %', '≈30 %', '≈20 %', '≈10 %']);
  await expect(page.locator('#lessons-branches [data-branch-san="e4"] .lesson-branch-prob')).toContainText('≈40 %');
  await expect(page.locator('#lessons-branches [data-branch-san="e4"]')).toContainText('Línea principal');
  await expect(page.locator('#lessons-branches [data-branch-san="d4"]')).toContainText('Variante');

  // Por una rama sin bifurcaciones, Siguiente avanza directamente.
  await page.locator('#lessons-branches [data-branch-san="d4"]').click();
  await expect(page.locator('#lessons-counter')).toContainText('1');
  await expect(page.locator('#lessons-next')).toContainText('Siguiente');
  for (const san of ['d5', 'c4', 'e6', 'Nc3', 'Nf6']) {
    await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.catalog.lessonsView.tree?.[0]?.san)).toBe(san);
    await page.locator('#lessons-next').click();
  }
  await expect(page.locator('#lessons-counter')).toContainText('6');
  await expect(page.locator('#lessons-route .explorer-path-node')).toHaveCount(7);
  await expect(page.locator('#lessons-next')).toBeDisabled();
  await expect(page.locator('#lessons-branches .lessons-end-of-line')).toBeVisible();
  await expect(page.locator('#lessons-branches .lessons-end-of-line')).toContainText('Fin de esta variante');

  // Volver a la bifurcación reabre las alternativas; Anterior retrocede un nivel.
  await page.locator('#lessons-branches [data-lesson-action="back-branch"]').click();
  await expect(page.locator('#lessons-counter')).toContainText('0');
  await expect(page.locator('#lessons-route .explorer-path-node')).toHaveCount(1);
  await expect(page.locator('#lessons-branches .lesson-branch')).toHaveCount(4);

  await page.locator('#lessons-branches [data-branch-san="e4"]').click();
  await expect(page.locator('#lessons-next')).toContainText('4 opciones');
  await page.locator('#lessons-next').click();
  await page.locator('#lessons-branches [data-branch-san="e5"]').click();
  await expect(page.locator('#lessons-route .explorer-path-node')).toHaveCount(3);
  await page.locator('#lessons-prev').click();
  await expect(page.locator('#lessons-counter')).toContainText('1');
  await expect(page.locator('#lessons-route .explorer-path-node')).toHaveCount(2);
  await expect(page.locator('#lessons-branches .lesson-branch')).toHaveCount(4);
  await page.locator('#lessons-prev').click();
  await expect(page.locator('#lessons-counter')).toContainText('0');
  await expect(page.locator('#lessons-branches .lesson-branch')).toHaveCount(4);

  await page.locator('#lessons-branches [data-branch-san="e4"]').click();
  await page.locator('#lessons-next').click();
  await page.locator('#lessons-branches [data-branch-san="e5"]').click();
  await page.locator('#lessons-route [data-lesson-depth="1"]').click();
  await expect(page.locator('#lessons-counter')).toContainText('1');
  await expect(page.locator('#lessons-route .explorer-path-node.is-active')).toContainText('e4');
});

test('Aprender: alternativas en color, casillas amenazadas y bombazo se muestran con la narración', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => {
    window.__speechResolvers = [];
    window.ajedrezApp.speak = () => new Promise((resolve) => { window.__speechResolvers.push(resolve); });
    if (window.ajedrezApp.speech) window.ajedrezApp.speech.cancel = () => {};
  });
  await page.locator('#card-catalog').click();
  await page.locator('[data-catalog-category="lecciones"]').click();

  // Alternativas relevantes: flechas violetas mientras habla.
  await page.evaluate(() => {
    const view = window.ajedrezApp.views.catalog.lessonsView;
    view.selectLesson('italian');
    view.wait = () => Promise.resolve();
    view.currentSpokenText = 'En esta posición hay alternativas.';
    view.currentSpeechAlternatives = view.branchNarrationOptions(view.lesson.tree);
    view.playing = true;
    view.playToken += 1;
    view.narrateAndWait(view.playToken);
  });
  const arrows = page.locator('#lessons-board .cb-narration-arrows line');
  await expect(arrows).toHaveCount(3);
  await expect(page.locator('#lessons-board .cb-narration-arrows line[data-from="e2"][data-to="e4"]')).toHaveAttribute('stroke', 'rgba(192, 132, 252, .96)');
  await expect(page.locator('#lessons-board .cb-narration-arrows line[data-from="g1"][data-to="f3"]')).toHaveAttribute('stroke', 'rgba(192, 132, 252, .96)');
  await page.evaluate(() => { window.__speechResolvers.shift()?.(true); });
  await expect(arrows).toHaveCount(0);

  // Casillas amenazadas: se marcan en naranja mientras el narrador habla de ellas.
  await page.evaluate(() => {
    window.ajedrezApp.updateSetting({ commentaryLevel: 'threats' });
    const view = window.ajedrezApp.views.catalog.lessonsView;
    view.pause();
    view.selectLesson('queens-gambit');
    ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O', 'Nf3', 'h6']
      .forEach((san) => view.playBranch(san, { narrate: false }));
    view.currentSpeechAlternatives = [];
    view.speakCurrent();
  });
  const threat = page.locator('#lessons-board .cb-threat-mark[data-square="g5"]');
  await expect(threat).toHaveCount(1);
  expect(await threat.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe('rgb(255, 122, 26)');
  await page.evaluate(() => { window.__speechResolvers.shift()?.(true); });
  await expect(page.locator('#lessons-board .cb-threat-mark')).toHaveCount(0);

  // Bombazo en la casilla del sacrificio de pieza mayor sin compensación inmediata.
  const bomb = await page.evaluate(async () => {
    const { Chess } = await import('/vendor/chessjs/chess.js');
    const { showBoardNarrationCues } = await import('/src/ui/narrationMarks.js');
    const view = window.ajedrezApp.views.catalog.lessonsView;
    view.pause();
    const chess = new Chess('4k3/5p2/8/8/8/8/8/5RK1 w - - 0 1');
    const move = chess.move('Rxf7');
    view.board.setPosition(move.after, { animate: false });
    showBoardNarrationCues(view.board, { text: 'Sacrifica la torre.', move, fenAfter: move.after, alternatives: [] });
    const node = view.board.root.querySelector('.cb-bombazo[data-square="f7"]');
    return { square: node?.dataset.square ?? null, particles: node?.querySelectorAll('.cb-bombazo-particle').length ?? 0 };
  });
  expect(bomb.square).toBe('f7');
  expect(bomb.particles).toBeGreaterThan(10);
  await expect(page.locator('#lessons-board .cb-bombazo[data-square="f7"]')).toHaveCount(1);
});

test('Apertura Española: narración natural, con colores y sin repetir lo recién anunciado', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.settings.v1', JSON.stringify({ version: 4, speechEnabled: true, speechEngine: 'system' }));
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  const texts = await page.evaluate(async () => {
    window.__texts = [];
    window.ajedrezApp.speak = async (text, options = {}) => {
      window.__texts.push(String(text ?? ''));
      options.onStart?.();
      return true;
    };
    const view = window.ajedrezApp.views.catalog;
    view.wait = () => Promise.resolve();
    view.selectItem('espanola');
    view.playing = true;
    view.playToken += 1;
    await view.runPlayback(view.playToken);
    return window.__texts;
  });
  expect(texts[0]).toContain('Vamos a repasar Apertura Española o Ruy López.');
  expect(texts[0]).not.toContain('Pulsa Siguiente');
  expect(texts.some((text) => text.includes('Juegan las blancas: Peón a e4. El peón ocupa el centro y abre líneas para las piezas.'))).toBe(true);
  expect(texts.some((text) => text.includes('Juegan las negras: Peón a e5. Estamos en la teoría: Apertura de peón rey.'))).toBe(true);
  expect(texts.some((text) => text.includes('Juegan las blancas: Alfil a b5. Es una jugada de libro: Apertura Española.'))).toBe(true);
  expect(texts.some((text) => text === 'Con las negras, lo más jugado es Peón a a6. Después, las blancas seguirían con Alfil a a4, luego las negras con Caballo a f6 y las blancas con Enrocar corto.')).toBe(true);
  expect(texts.some((text) => text.startsWith('Con las negras, también se suele jugar Caballo a f6.'))).toBe(true);
  expect(texts.some((text) => text === 'Juegan las negras. Esta jugada amenaza el alfil en b5. El peón gana espacio.')).toBe(true);
  expect(texts.every((text) => !/Alfil a c4|Bc4/.test(text))).toBe(true);
  const coloredTexts = texts.filter((text) => text.includes('Juegan las negras') || text.startsWith('Con las'));
  expect(coloredTexts.every((text) => /blancas|negras/.test(text))).toBe(true);
  expect(texts.some((text) => /habitual en la teoría/.test(text))).toBe(false);
  expect(texts.some((text) => (text.match(/amenaza el alfil/gi) ?? []).length > 1)).toBe(false);
});

test('Aprender: las piezas se mueven sincronizadas con la voz y el narrador dice el color', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => {
    window.__speechCalls = [];
    window.ajedrezApp.speak = (text, options = {}) => new Promise((resolve) => {
      window.__speechCalls.push({ text: String(text ?? ''), options, resolve });
      options.onStart?.();
    });
    if (window.ajedrezApp.speech) window.ajedrezApp.speech.cancel = () => {};
  });
  await page.locator('#card-catalog').click();
  await page.locator('[data-catalog-category="clasicas"]').click();

  // El tablero permanece en la posición anterior hasta que la voz llega a la jugada.
  await page.evaluate(() => {
    const view = window.ajedrezApp.views.catalog;
    view.selectItem('espanola');
    view.playing = true;
    view.playToken += 1;
    window.__token = view.playToken;
    const stepSpeech = 'Juegan las blancas: Peón a e4. Esta jugada amenaza el peón en e5.';
    window.__stepSpeech = stepSpeech;
    view.narrateStepWithMove(view.steps[0], stepSpeech, view.playToken);
  });
  await expect(page.locator('#catalog-board .cb-square[data-square="e2"]')).toHaveClass(/has-piece/);
  await expect.poll(() => page.evaluate(() => window.__speechCalls.at(-1)?.text ?? '')).toContain('Juegan las blancas: Peón a e4.');
  expect(await page.evaluate(() => window.__speechCalls.at(-1).text)).toContain('Juegan las blancas');
  await page.evaluate(() => window.__speechCalls.at(-1).options.onBoundary?.({ charIndex: 0 }));
  await expect(page.locator('#catalog-board .cb-square[data-square="e2"]')).toHaveClass(/has-piece/);
  await page.evaluate(() => {
    const call = window.__speechCalls.at(-1);
    call.options.onBoundary?.({ charIndex: call.text.indexOf('Peón a e4') });
  });
  await expect.poll(() => page.evaluate(() => ({
    e2: document.querySelector('#catalog-board .cb-square[data-square="e2"]').classList.contains('has-piece'),
    e4: document.querySelector('#catalog-board .cb-square[data-square="e4"]').classList.contains('has-piece'),
  })), { timeout: 3000 }).toEqual({ e2: false, e4: true });
  await expect(page.locator('#catalog-board .cb-narration-arrows line[data-from="e2"][data-to="e4"]')).toHaveCount(1);
  await expect(page.locator('#catalog-board .cb-threat-mark[data-square="e5"]')).toHaveCount(1);
  await page.evaluate(() => {
    window.ajedrezApp.views.catalog.playing = false;
    window.__speechCalls.shift()?.resolve(true);
  });
  await expect(page.locator('#catalog-board .cb-threat-mark')).toHaveCount(0);

  // En las alternativas cada jugada se mueve al alcanzar su frase en la locución.
  await page.evaluate(() => {
    const view = window.ajedrezApp.views.catalog;
    view.playing = true;
    view.playToken += 1;
    window.__altToken = view.playToken;
    const entry = view.branchNarrationOptions(view.tree)[0];
    view.narrateAlternatives([entry], view.playToken);
  });
  await expect.poll(() => page.evaluate(() => window.__speechCalls.at(-1)?.text ?? '')).toContain('Con las blancas, lo más jugado es Peón a e4.');
  await expect(page.locator('#catalog-board .cb-square[data-square="e2"]')).toHaveClass(/has-piece/);
  await page.evaluate(() => {
    const call = window.__speechCalls.at(-1);
    call.options.onBoundary?.({ charIndex: call.text.indexOf('Peón a e4') });
  });
  await expect.poll(() => page.evaluate(() => ({
    e2: document.querySelector('#catalog-board .cb-square[data-square="e2"]').classList.contains('has-piece'),
    e4: document.querySelector('#catalog-board .cb-square[data-square="e4"]').classList.contains('has-piece'),
  })), { timeout: 3000 }).toEqual({ e2: false, e4: true });
  await expect(page.locator('#catalog-board .cb-narration-arrows line[data-from="e2"][data-to="e4"]')).toHaveCount(1);
  // Todavía no se ha dicho la continuación: el peón negro sigue en e7.
  expect(await page.evaluate(() => document.querySelector('#catalog-board .cb-square[data-square="e7"]').classList.contains('has-piece'))).toBe(true);
  await page.evaluate(() => {
    const call = window.__speechCalls.at(-1);
    call.options.onBoundary?.({ charIndex: call.text.indexOf('Peón a e5') });
  });
  await expect.poll(() => page.evaluate(() => {
    const line = document.querySelector('#catalog-board .cb-narration-arrows line');
    return line ? `${line.dataset.from}-${line.dataset.to}` : '';
  }), { timeout: 3000 }).toBe('e7-e5');
  await page.evaluate(() => { window.__speechCalls.shift()?.resolve(true); });
  await expect.poll(() => page.evaluate(() => {
    const square = document.querySelector('#catalog-board .cb-square[data-square="e2"]');
    return Boolean(square?.classList.contains('has-piece')) && !document.querySelector('#catalog-board .cb-narration-arrows line[data-from]');
  }), { timeout: 5000 }).toBe(true);
});

test('Lecciones: volver al nodo de rama anima el retroceso de las piezas antes de mostrar alternativas', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.evaluate(() => {
    window.__spoken = [];
    window.ajedrezApp.speak = async (text) => { window.__spoken.push(String(text ?? '')); return true; };
    const view = window.ajedrezApp.views.catalog.lessonsView;
    view.selectLesson('italian');
    ['e4', 'e5', 'Nf3', 'Nc6'].forEach((san) => view.playBranch(san, { narrate: false }));
    window.__animations = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function patchedAnimate(keyframes, options) {
      window.__animations.push({
        first: keyframes?.[0]?.transform ?? '',
        piece: this.src?.split('/').pop() ?? '',
      });
      return original.call(this, keyframes, options);
    };
    view.rewindTo(1);
  });
  const animations = await page.evaluate(() => window.__animations);
  expect(animations.some((item) => item.piece === 'bP.svg' && item.first.includes('200%'))).toBe(true);
  expect(animations.some((item) => item.piece === 'wN.svg')).toBe(true);
  expect(await page.evaluate(() => window.ajedrezApp.views.catalog.lessonsView.history.length)).toBe(1);
  expect(await page.evaluate(() => Boolean(window.ajedrezApp.views.catalog.lessonsView.board.pieceEls.get('g1')))).toBe(true);
});
