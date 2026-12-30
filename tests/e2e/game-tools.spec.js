import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function waitApp(page) {
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
}

async function startEngineGame(page) {
  await page.goto('/');
  await waitApp(page);
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
}

async function dragBoardPoints(page, boardSelector, from, to, steps = 8) {
  await page.locator(boardSelector).evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
  const box = await page.locator(boardSelector).boundingBox();
  const sx = box.x + (from.x / 8) * box.width;
  const sy = box.y + (from.y / 8) * box.height;
  const ex = box.x + (to.x / 8) * box.width;
  const ey = box.y + (to.y / 8) * box.height;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(ex, ey, { steps });
  await page.mouse.up();
}

async function dragBoardSquares(page, fromSquare, toSquare) {
  const center = (square) => ({
    x: 'abcdefgh'.indexOf(square[0]) + 0.5,
    y: 8 - Number(square[1]) + 0.5,
  });
  await dragBoardPoints(page, '#game-board', center(fromSquare), center(toSquare));
}

async function clickBoardSquare(page, square) {
  await page.locator('#game-board').evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
  const box = await page.locator('#game-board').boundingBox();
  const col = 'abcdefgh'.indexOf(square[0]);
  const row = 8 - Number(square[1]);
  await page.mouse.click(
    box.x + ((col + 0.5) * box.width) / 8,
    box.y + ((row + 0.5) * box.height) / 8,
  );
}

async function dragBetween(page, fromLocator, toLocator) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const from = await fromLocator.boundingBox();
    const to = await toLocator.boundingBox();
    if (!from || !to) throw new Error('No se pudieron medir los elementos para arrastrar');
    const view = await page.evaluate(() => ({
      height: window.innerHeight,
      header: document.querySelector('.app-header')?.getBoundingClientRect().bottom ?? 0,
    }));
    const safeTop = Math.max(8, view.header + 8);
    const safeBottom = view.height - 8;
    const top = Math.min(from.y, to.y);
    const bottom = Math.max(from.y + from.height, to.y + to.height);
    const span = bottom - top;
    const available = safeBottom - safeTop;
    const desiredTop = safeTop + Math.max(0, (available - span) / 2);
    const delta = top - desiredTop;
    if (top >= safeTop && bottom <= safeBottom) break;
    if (span > available) {
      await toLocator.scrollIntoViewIfNeeded();
      break;
    }
    await page.evaluate((amount) => window.scrollBy({ top: amount, behavior: 'instant' }), delta);
  }
  const from = await fromLocator.boundingBox();
  const to = await toLocator.boundingBox();
  if (!from || !to) throw new Error('No se pudieron medir los elementos para arrastrar');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 8, from.y + from.height / 2, { steps: 2 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
  await page.mouse.up();
}

test('Emitir o grabar simplificado: barra compacta bajo los botones del tablero', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await startEngineGame(page);
  await expect(page.locator('#stream-button')).toHaveCount(0);
  await expect(page.locator('#btn-game-editor')).toBeVisible();
  await expect(page.locator('#btn-game-stream')).toBeVisible();
  await expect(page.locator('#btn-game-stream')).toContainText('Pizarra');
  await expect(page.locator('#game-inline-tools')).toBeHidden();

  await page.locator('#btn-game-stream').click();
  await expect(page.locator('#game-inline-tools')).toBeVisible();
  await expect(page.locator('#stream-compact-bar')).toBeVisible();
  await expect(page.locator('#stream-compact-bar')).toContainText('Pizarra');
  await expect(page.locator('#stream-palette')).toHaveCount(0);
  await expect(page.locator('#game-board .stream-board-overlay')).toHaveCount(1);
  await expect(page.locator('#btn-game-stream')).toHaveClass(/is-active/);
  await expect(page.locator('#stream-compact-bar [data-stream-effect="explosion"]')).toHaveCount(1);
  await expect(page.locator('#stream-compact-bar [data-stream-effect="lightning"]')).toHaveCount(1);
  await expect(page.locator('#stream-compact-bar [data-stream-tool="arrow"]')).toHaveCount(1);
  await expect(page.locator('#stream-compact-bar [data-stream-tool="eraser"]')).toHaveCount(1);
  await expect(page.locator('#stream-compact-bar [data-stream-color]')).toHaveCount(4);
  await expect(page.locator('#stream-undo')).toBeDisabled();

  const overlay = page.locator('#game-board .stream-board-overlay');
  await page.locator('#stream-compact-bar [data-stream-tool="arrow"]').click();
  await dragBoardSquares(page, 'e2', 'e4');
  await expect(overlay.locator('.stream-ann-svg line')).toHaveCount(1);
  await expect(page.locator('#stream-undo')).toBeEnabled();
  await page.locator('#stream-undo').click();
  await expect(overlay.locator('.stream-ann-svg line')).toHaveCount(0);
  await expect(page.locator('#stream-undo')).toBeDisabled();

  await dragBoardSquares(page, 'e2', 'e4');
  await page.locator('#stream-compact-bar [data-stream-effect="explosion"]').click();
  await expect(page.locator('#stream-compact-bar [data-stream-effect="explosion"]')).toHaveClass(/is-active/);
  await clickBoardSquare(page, 'e4');
  await expect(overlay.locator('.fx-explosion')).toHaveCount(1);
  await expect(page.locator('#stream-compact-bar [data-stream-effect="explosion"]')).not.toHaveClass(/is-active/);
  await page.locator('#stream-compact-bar [data-stream-effect="lightning"]').click();
  await clickBoardSquare(page, 'd4');
  await expect(overlay.locator('.fx-lightning')).toHaveCount(1);

  await page.locator('#stream-compact-bar [data-stream-tool="eraser"]').click();
  await clickBoardSquare(page, 'e3');
  await expect(overlay.locator('.stream-ann-svg line')).toHaveCount(0);

  await page.locator('#stream-compact-bar #stream-close').click();
  await expect(page.locator('#stream-compact-bar')).toHaveCount(0);
  await expect(page.locator('#game-board .stream-board-overlay')).toHaveCount(0);
  await expect(page.locator('#game-inline-tools')).toBeHidden();
  await expect(page.locator('#btn-game-stream')).not.toHaveClass(/is-active/);

  // La opción de Ajustes recupera la paleta flotante ampliada.
  await page.locator('[data-nav="settings"]').first().click();
  await expect(page.locator('#settings-expanded-tools')).not.toBeChecked();
  await page.locator('label.toggle-row:has(#settings-expanded-tools) .switch').click();
  await expect(page.locator('#settings-expanded-tools')).toBeChecked();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.settings.v1')).expandedGameTools)).toBe(true);
  await page.locator('#settings-back').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game');
  await expect(page.locator('#btn-game-stream')).toContainText('Emitir o grabar');
  await page.locator('#btn-game-stream').click();
  await expect(page.locator('#stream-palette')).toBeVisible();
  await page.locator('#stream-palette #stream-close').click();
  await expect(page.locator('#stream-palette')).toHaveCount(0);
});

test('Configurar posición simplificado: paleta de piezas arrastrable sobre el tablero actual', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await startEngineGame(page);
  await page.addStyleTag({ content: 'html { scroll-behavior: auto !important; }' });
  await page.locator('#btn-game-editor').click();
  await expect(page.locator('#inline-editor-bar')).toBeVisible();
  await expect(page.locator('.modal-board-editor')).toHaveCount(0);
  await expect(page.locator('#game-board.inline-editor-board')).toHaveCount(1);
  await expect(page.locator('.inline-editor-piece')).toHaveCount(13);

  // Sacar un peón del tablero arrastrándolo fuera.
  const boardBox = await page.locator('#game-board').boundingBox();
  const e2 = await page.locator('#game-board .cb-square[data-square="e2"]').boundingBox();
  await page.mouse.move(e2.x + e2.width / 2, e2.y + e2.height / 2);
  await page.mouse.down();
  await page.mouse.move(boardBox.x - 40, boardBox.y + boardBox.height / 2, { steps: 8 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.ajedrezApp.views.game.inlineEditor.squares.get('e2'))).toBeUndefined();

  // Arrastrar una dama blanca desde la paleta al tablero (dejar visible la casilla bajo la cabecera).
  await page.evaluate(() => window.scrollTo({ top: Math.max(0, window.scrollY - 180), behavior: 'instant' }));
  await dragBetween(
    page,
    page.locator('[data-inline-piece="wQ"]'),
    page.locator('#game-board .cb-square[data-square="e4"]'),
  );
  expect(await page.evaluate(() => window.ajedrezApp.views.game.inlineEditor.squares.get('e4'))).toBe('wQ');
  await expect(page.locator('[data-inline-piece="wQ"]')).toBeVisible();

  await page.locator('#inline-editor-apply').click();
  await expect(page.locator('#inline-editor-bar')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.activeGame.fen)).toBe('rnbqkbnr/pppppppp/8/8/4Q3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1');

  // Con la opción ampliada vuelve el editor en ventana.
  await page.evaluate(() => window.ajedrezApp.updateSetting({ expandedGameTools: true }));
  await page.locator('#btn-game-editor').click();
  await expect(page.locator('.modal-board-editor')).toBeVisible();
  await page.locator('.modal-board-editor').getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.locator('.modal-board-editor')).toHaveCount(0);
});


test('análisis: Emitir o grabar y Configurar posición simplificados bajo la barra de botones', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await waitApp(page);
  await page.evaluate(() => window.ajedrezApp.openAnalysisPgn('1. e4 e5 2. Nf3 Nc6', 'Demo'));
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'analysis' && window.ajedrezApp.views.analysis.timeline?.moves?.length === 4);
  await expect(page.locator('#btn-analysis-editor')).toBeVisible();
  await expect(page.locator('#btn-analysis-stream')).toBeVisible();

  await page.locator('#btn-analysis-stream').click();
  await expect(page.locator('#analysis-inline-tools')).toBeVisible();
  await expect(page.locator('#analysis-inline-stream #stream-compact-bar')).toBeVisible();
  await expect(page.locator('#stream-palette')).toHaveCount(0);
  await expect(page.locator('#analysis-board .stream-board-overlay')).toHaveCount(1);
  await page.locator('#analysis-inline-stream #stream-close').click();
  await expect(page.locator('#analysis-inline-stream #stream-compact-bar')).toHaveCount(0);
  await expect(page.locator('#analysis-board .stream-board-overlay')).toHaveCount(0);

  await page.locator('#btn-analysis-editor').click();
  await expect(page.locator('#analysis-inline-editor #inline-editor-bar')).toBeVisible();
  await expect(page.locator('.modal-board-editor')).toHaveCount(0);
  await expect(page.locator('#analysis-inline-editor .inline-editor-piece')).toHaveCount(13);
  await page.locator('#analysis-inline-editor #inline-editor-cancel').click();
  await expect(page.locator('#analysis-inline-editor #inline-editor-bar')).toHaveCount(0);

  await page.evaluate(() => window.ajedrezApp.updateSetting({ expandedGameTools: true }));
  await page.locator('#btn-analysis-editor').click();
  await expect(page.locator('.modal-board-editor')).toBeVisible();
  await page.locator('.modal-board-editor').getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.locator('.modal-board-editor')).toHaveCount(0);
});


test('Reiniciar partida pregunta si guardar la actual; sin guardar se pierde el progreso', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await startEngineGame(page);
  await page.locator('#game-board .cb-square[data-square="e2"]').click();
  await page.locator('#game-board .cb-square[data-square="e4"]').click();
  await page.waitForFunction(() => window.ajedrezApp.activeGame?.ply >= 1);
  const firstId = await page.evaluate(() => window.ajedrezApp.activeGame.id);

  await expect(page.locator('#btn-game-restart')).toBeVisible();
  await page.locator('#btn-game-restart').click();
  const dialog = page.locator('.modal-restart-game');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('¿Quieres guardar la partida actual antes de reiniciar?');
  await expect(dialog).toContainText('se perderá todo lo hecho hasta ahora');
  await dialog.getByRole('button', { name: 'Reiniciar sin guardar' }).click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.activeGame?.ply)).toBe(0);
  expect(await page.evaluate(() => window.ajedrezApp.activeGame.id)).not.toBe(firstId);
  expect(await page.evaluate((id) => {
    const games = JSON.parse(localStorage.getItem('ajedrez.games.v1') ?? '[]');
    return games.some((game) => game.id === id || (game.moves ?? 0) >= 1);
  }, firstId)).toBe(false);

  // Con «Guardar y reiniciar» la partida anterior queda en la biblioteca y empieza una nueva.
  await page.locator('#game-board .cb-square[data-square="d2"]').click();
  await page.locator('#game-board .cb-square[data-square="d4"]').click();
  await page.waitForFunction(() => window.ajedrezApp.activeGame?.ply >= 1);
  const savedCandidateId = await page.evaluate(() => window.ajedrezApp.activeGame.id);
  await page.locator('#game-menu-btn').click();
  await page.locator('.modal-menu button', { hasText: 'Reiniciar partida' }).click();
  await page.locator('.modal-restart-game').getByRole('button', { name: 'Guardar y reiniciar' }).click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.activeGame?.ply)).toBe(0);
  expect(await page.evaluate(() => window.ajedrezApp.activeGame.id)).not.toBe(savedCandidateId);
  await expect.poll(() => page.evaluate((id) => {
    const games = JSON.parse(localStorage.getItem('ajedrez.games.v1') ?? '[]');
    const saved = games.find((game) => game.id === id);
    return Boolean(saved && saved.moves >= 1);
  }, savedCandidateId)).toBe(true);

  // Cancelar mantiene la partida en curso.
  await page.locator('#game-board .cb-square[data-square="c2"]').click();
  await page.locator('#game-board .cb-square[data-square="c4"]').click();
  await page.waitForFunction(() => window.ajedrezApp.activeGame?.ply >= 1);
  const activeId = await page.evaluate(() => window.ajedrezApp.activeGame.id);
  await page.locator('#game-menu-btn').click();
  await page.locator('.modal-menu button', { hasText: 'Reiniciar partida' }).click();
  await page.locator('.modal-restart-game').getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.locator('.modal-restart-game')).toHaveCount(0);
  expect(await page.evaluate(() => window.ajedrezApp.activeGame.id)).toBe(activeId);
});

test('Deshacer anima el movimiento inverso de las piezas', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await startEngineGame(page);
  await page.evaluate(() => { window.ajedrezApp.views.game.maybeEngineMove = async () => {}; });
  await page.locator('#game-board .cb-square[data-square="e2"]').click();
  await page.locator('#game-board .cb-square[data-square="e4"]').click();
  await page.waitForFunction(() => window.ajedrezApp.views.game.game?.ply === 1);
  await page.evaluate(() => {
    window.__animations = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function patchedAnimate(keyframes, options) {
      window.__animations.push({
        first: keyframes?.[0]?.transform ?? '',
        piece: this.src?.split('/').pop() ?? '',
        className: this.className,
      });
      return original.call(this, keyframes, options);
    };
  });
  await page.locator('#btn-game-undo').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game?.ply)).toBe(0);
  const animations = await page.evaluate(() => window.__animations);
  expect(animations.some((item) => item.piece === 'wP.svg' && item.first.includes('-200%'))).toBe(true);
  expect(await page.evaluate(() => Boolean(window.ajedrezApp.views.game.board.pieceEls.get('e2')))).toBe(true);
});

test('Comentarios: pestañas visibles, tipo de comentarios explicado y glifos en comentarios y Mejor alternativa', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await startEngineGame(page);
  await page.evaluate(() => {
    const view = window.ajedrezApp.views.game;
    view.game.coachEntries = [{
      ply: 0,
      san: 'e4',
      color: 'w',
      text: 'Más sólida era Nf3 y Bxc6+.',
      quality: { key: 'mistake', symbol: '?', bestSan: 'd4' },
      bestSan: 'd4',
    }];
    view.renderCoachPanel();
    document.getElementById('game-move-count').textContent = '99';
  });
  await page.locator('[data-game-tab="coach"]').click();
  await expect(page.locator('#btn-coach-hint')).toHaveCount(0);
  await expect(page.locator('#btn-game-hint')).toBeVisible();
  const entry = page.locator('#coach-feed .coach-entry.is-player').first();
  await expect(entry.locator('.coach-move')).toContainText('♙e4');
  await expect(entry.locator('p')).toContainText('♘f3');
  await expect(entry.locator('p')).toContainText('♗xc6+');
  await expect(entry.locator('.coach-alt strong')).toContainText('Mejor alternativa: ♙d4');
  await expect(page.locator('#game-side-panel .coach-type-field')).toContainText('Tipo de comentarios');
  await expect(page.locator('#game-side-panel .coach-type-help')).toContainText('No cambia la fuerza ni el nivel de Stockfish');
  await expect(page.locator('#game-tutor-select')).toBeVisible();
  const tabs = await page.evaluate(() => {
    const bar = document.querySelector('#game-side-panel .tabs');
    const bounds = bar.getBoundingClientRect();
    return {
      scrollWidth: bar.scrollWidth,
      clientWidth: bar.clientWidth,
      bounds: { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom },
      buttons: [...bar.querySelectorAll('[data-game-tab]')].map((button) => {
        const rect = button.getBoundingClientRect();
        return { text: button.textContent.trim(), hidden: button.hidden, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      }),
    };
  });
  expect(tabs.scrollWidth).toBeLessThanOrEqual(tabs.clientWidth + 1);
  expect(tabs.buttons).toHaveLength(3);
  for (const button of tabs.buttons) {
    expect(button.hidden).toBe(false);
    expect(button.left).toBeGreaterThanOrEqual(tabs.bounds.left - 1);
    expect(button.right).toBeLessThanOrEqual(tabs.bounds.right + 1);
    expect(button.top).toBeGreaterThanOrEqual(tabs.bounds.top - 1);
    expect(button.bottom).toBeLessThanOrEqual(tabs.bounds.bottom + 1);
  }
});
