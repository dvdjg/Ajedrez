import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function openEditor(page) {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#home-open-editor').scrollIntoViewIfNeeded();
  await page.locator('#home-open-editor').click();
  const modal = page.locator('.modal-board-editor');
  await expect(modal).toBeVisible();
  return modal;
}

const center = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

test('editor visual: casillas cuadradas, posiciones imposibles y aplicación', async ({ page }) => {
  const modal = await openEditor(page);
  await expect(modal.locator('.editor-square')).toHaveCount(64);
  await expect(modal.locator('.editor-palette-item')).toHaveCount(13);

  let box = await modal.locator('.editor-square').first().boundingBox();
  expect(Math.abs(box.width - box.height)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 480, height: 820 });
  await expect.poll(async () => {
    const current = await modal.locator('.editor-square').first().boundingBox();
    return Math.abs(current.width - current.height);
  }).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1280, height: 900 });

  await modal.locator('#editor-clear').click();
  await expect(modal.locator('[data-castle="K"]')).toBeEnabled();
  await modal.locator('.btn-primary').click();
  await expect(modal.locator('#editor-status')).toContainText('No se puede cargar para jugar o analizar');
  await expect(modal).toBeVisible();

  const place = async (piece, square) => {
    await modal.locator(`[data-editor-piece="${piece}"]`).click();
    await modal.locator(`[data-editor-square="${square}"]`).click();
  };
  await place('wK', 'e1');
  await place('bK', 'e2');
  await place('wQ', 'd1');
  await place('wQ', 'd2');
  await place('wQ', 'c1');
  const impossible = '8/8/8/8/8/8/3Qk3/2QQK3 w - - 0 1';
  await expect(modal.locator('#editor-fen-preview')).toHaveText(impossible);
  await modal.locator('.btn-primary').click();
  await expect(modal).toBeVisible();
  await expect(modal.locator('#editor-status')).toContainText('Stockfish no admite esta posición');
  await expect(modal.locator('#editor-fen-preview')).toHaveText(impossible);
  await modal.getByRole('button', { name: 'Cancelar' }).click();
  await expect(modal).toBeHidden();

  await expect(page.locator('#start-position-card')).toHaveCount(0);
  await expect(page.locator('#card-explorer')).toHaveCount(0);
  await expect(page.locator('#screen-explorer')).toHaveCount(0);
});

test('editor visual: arrastrar dentro, borrar fuera y crear desde la paleta', async ({ page }) => {
  const modal = await openEditor(page);
  const board = modal.locator('#editor-board');
  const square = (name) => modal.locator(`[data-editor-square="${name}"]`);
  const drag = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 });
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await page.mouse.up();
  };

  await drag(center(await square('d1').boundingBox()), center(await square('e4').boundingBox()));
  await expect(modal.locator('#editor-fen-preview')).toHaveText('rnbqkbnr/pppppppp/8/8/4Q3/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1');
  await expect(square('d1').locator('img')).toHaveCount(0);
  await expect(square('e4').locator('img')).toHaveAttribute('src', /wQ\.svg$/);

  const boardBox = await board.boundingBox();
  await drag(
    center(await square('e4').boundingBox()),
    { x: boardBox.x - 35, y: boardBox.y + boardBox.height / 2 },
  );
  await expect(modal.locator('#editor-fen-preview')).toHaveText('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1');
  await expect(square('e4').locator('img')).toHaveCount(0);

  await drag(
    center(await modal.locator('[data-editor-piece="bQ"]').boundingBox()),
    center(await square('c5').boundingBox()),
  );
  await expect(square('c5').locator('img')).toHaveAttribute('src', /bQ\.svg$/);
  await expect(modal.locator('#editor-fen-preview')).toHaveText('rnbqkbnr/pppppppp/8/2q5/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1');
});
test('Configurar posición: aperturas, FEN y solo para esa partida', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('__legacy_seed')) return;
    localStorage.setItem('__legacy_seed', '1');
    localStorage.setItem('ajedrez.settings.v1', JSON.stringify({
      version: 3,
      language: 'es',
      startPositionId: 'custom',
      customStartFen: '7k/8/8/8/8/8/8/K7 w - - 0 1',
    }));
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  const legacy = await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.settings.v1') ?? '{}'));
  expect(legacy.startPositionId).toBeUndefined();
  expect(legacy.customStartFen).toBeUndefined();
  expect(legacy.version).toBe(4);
  await expect(page.locator('#start-position-card')).toHaveCount(0);

  // Jugar parte siempre de la posición estándar; la antigua FEN global no se aplica.
  const standardFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.fen)).toBe(standardFen);
  await expect(page.locator('#game-diamond-badge')).toContainText('Partida Brillante');

  // Desde Inicio: listado de aperturas, carga de FEN y Jugar desde aquí solo para esa partida.
  await page.locator('[data-nav="home"]').first().click();
  await page.locator('#home-open-editor').click();
  const modal = page.locator('.modal-board-editor');
  await expect(modal).toBeVisible();
  await expect(modal.locator('#editor-preset option')).toHaveCount(7);
  await expect(modal.locator('#editor-fen-input')).toHaveValue(standardFen);
  await expect(modal.locator('#editor-chess960-generate')).toBeHidden();
  await modal.locator('#editor-preset').selectOption('chess960');
  await expect(modal.locator('#editor-preset')).toHaveValue('chess960');
  await expect(modal.locator('#editor-chess960-generate')).toBeVisible();
  await expect(modal.locator('#editor-fen-preview')).toHaveText(/^[rnbqk]{8}\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/[RNBQK]{8} w KQkq - 0 1$/);
  const italianFen = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1';
  await modal.locator('#editor-preset').selectOption('italian');
  await expect(modal.locator('#editor-chess960-generate')).toBeHidden();
  await expect(modal.locator('#editor-fen-preview')).toHaveText(italianFen);
  await expect(modal.locator('#editor-fen-input')).toHaveValue(italianFen);
  await modal.locator('#editor-fen-input').fill('esto no es una FEN');
  await modal.locator('#editor-load-fen').click();
  await expect(modal.locator('#editor-status')).toContainText('No se puede cargar para jugar o analizar');
  await expect(modal.locator('#editor-fen-preview')).toHaveText(italianFen);
  const customFen = '7k/8/8/8/8/8/8/K7 w - - 0 1';
  await modal.locator('#editor-fen-input').fill(customFen);
  await modal.locator('#editor-load-fen').click();
  await expect(modal.locator('#editor-fen-preview')).toHaveText(customFen);
  await expect(modal.locator('#editor-preset')).toHaveValue('custom');
  await modal.getByRole('button', { name: /Jugar desde aquí/ }).click();
  await expect(modal).toBeHidden();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.fen)).toBe(customFen);
  await expect(page.locator('#game-diamond-badge')).toContainText('Sin Partida Brillante');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.settings.v1') ?? '{}'));
  expect(saved.startPositionId).toBeUndefined();
  expect(saved.customStartFen).toBeUndefined();

  // Volver a pulsar Jugar en Inicio no reutiliza la FEN personalizada anterior.
  await page.locator('[data-nav="home"]').first().click();
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.fen)).toBe(standardFen);

  // En Partida, Configurar posición simplificado incluye aperturas y carga de FEN.
  await page.locator('#btn-game-editor').click();
  await expect(page.locator('#inline-editor-bar')).toBeVisible();
  await expect(page.locator('#inline-editor-preset option')).toHaveCount(7);
  await expect(page.locator('#inline-editor-chess960-generate')).toBeHidden();
  await page.locator('#inline-editor-preset').selectOption('chess960');
  await expect(page.locator('#inline-editor-preset')).toHaveValue('chess960');
  await expect(page.locator('#inline-editor-chess960-generate')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.inlineEditor.currentFen()))
    .toMatch(/^[rnbqk]{8}\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/[RNBQK]{8} w KQkq - 0 1$/);
  await page.locator('#inline-editor-preset').selectOption('qgd');
  await expect(page.locator('#inline-editor-chess960-generate')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.inlineEditor.currentFen()))
    .toBe('rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq - 0 1');
  await page.locator('#inline-editor-preset').selectOption('italian');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.inlineEditor.currentFen())).toBe(italianFen);
  await page.locator('#inline-editor-fen-input').fill('posicion-invalida');
  await page.locator('#inline-editor-load-fen').click();
  await expect(page.locator('#inline-editor-status')).toContainText('No se puede cargar para jugar o analizar');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.inlineEditor.currentFen())).toBe(italianFen);
  await page.locator('#inline-editor-fen-input').fill(customFen);
  await page.locator('#inline-editor-load-fen').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.inlineEditor.currentFen())).toBe(customFen);
  await page.locator('#inline-editor-preset').selectOption('italian');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.inlineEditor.currentFen())).toBe(italianFen);
  await page.locator('#inline-editor-apply').click();
  await expect(page.locator('#inline-editor-bar')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.fen)).toBe(italianFen);

  // Reiniciar repite la posición elegida para esa partida; Nueva partida vuelve a la estándar.
  await page.locator('#game-menu-btn').click();
  await page.locator('.modal-menu button', { hasText: 'Reiniciar partida' }).click();
  await page.locator('.modal-restart-game').getByRole('button', { name: 'Reiniciar sin guardar' }).click();
  await expect(page.locator('.modal-restart-game')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.fen)).toBe(italianFen);
  await page.locator('#game-menu-btn').click();
  await page.locator('.modal-menu button', { hasText: 'Empezar otra partida' }).click();
  await page.locator('.modal-backdrop button.btn-primary').click();
  await page.waitForFunction((fen) => window.ajedrezApp.views.game?.game?.fen === fen, standardFen);
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.fen)).toBe(standardFen);

  // Análisis: el modal también ofrece aperturas, FEN y análisis de la posición.
  await page.locator('[data-nav="analysis"]').first().click();
  await page.locator('#analysis-empty-editor').click();
  const analysisModal = page.locator('.modal-board-editor');
  await expect(analysisModal).toBeVisible();
  await expect(analysisModal.locator('#editor-preset option')).toHaveCount(6);
  await expect(analysisModal.locator('#editor-preset option[value="chess960"]')).toHaveCount(0);
  await expect(analysisModal.locator('#editor-fen-input')).toBeVisible();
  await analysisModal.getByRole('button', { name: 'Cancelar' }).click();
  await expect(analysisModal).toBeHidden();

  // Sala online: la posición se elige para esa sala, con aviso visible.
  await page.locator('[data-nav="home"]').first().click();
  await page.locator('#card-online').click();
  await expect(page.locator('#online-start-note')).toContainText('Ajedrez estándar');
  await page.locator('#online-open-editor').click();
  const onlineModal = page.locator('.modal-board-editor');
  await expect(onlineModal).toBeVisible();
  await expect(onlineModal.locator('#editor-preset option')).toHaveCount(6);
  await onlineModal.locator('#editor-preset').selectOption('kings-gambit');
  await onlineModal.getByRole('button', { name: 'Usar esta posición' }).click();
  await expect(onlineModal).toBeHidden();
  await expect(page.locator('#online-start-note')).toContainText('Gambito de Rey');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.online.selectedStartFen))
    .toBe('rnbqkbnr/pppp1ppp/8/4p3/4PP2/8/PPPP2PP/RNBQKBNR b KQkq - 0 1');
  const c960Switch = page.locator('label[for="online-c960"] .switch');
  await c960Switch.click();
  await expect(page.locator('#online-start-note')).toContainText('Chess960');
  await c960Switch.click();
  await expect(page.locator('#online-start-note')).toContainText('Gambito de Rey');
});
test('Configurar posición: elegir siguiente jugador y piezas del usuario en Inicio y Partida', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));

  // Desde Inicio: FEN con negras a jugar y usuario con negras.
  const setupFen = '7k/8/8/8/8/8/8/K7 b - - 0 1';
  await page.locator('#home-open-editor').scrollIntoViewIfNeeded();
  await page.locator('#home-open-editor').click();
  const modal = page.locator('.modal-board-editor');
  await expect(modal).toBeVisible();
  await expect(modal.locator('#editor-turn')).toHaveValue('w');
  await expect(modal.locator('#editor-player-color')).toHaveValue('w');
  await modal.locator('#editor-fen-input').fill(setupFen);
  await modal.locator('#editor-load-fen').click();
  await expect(modal.locator('#editor-fen-preview')).toHaveText(setupFen);
  await expect(modal.locator('#editor-turn')).toHaveValue('b');
  await modal.locator('#editor-player-color').selectOption('b');
  await modal.getByRole('button', { name: /Jugar desde aquí/ }).click();
  await expect(modal).toBeHidden();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await expect.poll(() => page.evaluate(() => ({
    fen: window.ajedrezApp.views.game.game.fen,
    color: window.ajedrezApp.views.game.game.playerColor,
  }))).toEqual({ fen: setupFen, color: 'b' });

  // Desde Partida: elegir turno y piezas del usuario por separado en el editor inline.
  await page.locator('[data-nav="home"]').first().click();
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.waitForFunction(() => (
    window.ajedrezApp.currentScreen === 'game'
    && window.ajedrezApp.views.game?.game?.ply === 0
    && window.ajedrezApp.views.game.game.fen.startsWith('rnbqkbnr/')
  ));
  await page.evaluate(() => { window.ajedrezApp.views.game.maybeEngineMove = async () => {}; });
  await page.locator('#btn-game-editor').click();
  await expect(page.locator('#inline-editor-bar')).toBeVisible();
  await expect(page.locator('#inline-editor-turn')).toHaveValue('w');
  await expect(page.locator('#inline-editor-player-color')).toHaveValue('w');
  const inlineFen = '7k/8/8/8/8/8/8/K7 b - - 0 1';
  await page.locator('#inline-editor-fen-input').fill(inlineFen);
  await page.locator('#inline-editor-load-fen').click();
  await expect(page.locator('#inline-editor-turn')).toHaveValue('b');
  await page.locator('#inline-editor-turn').selectOption('w');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.inlineEditor.currentFen()))
    .toBe('7k/8/8/8/8/8/8/K7 w - - 0 1');
  await page.locator('#inline-editor-turn').selectOption('b');
  await page.locator('#inline-editor-player-color').selectOption('w');
  await page.locator('#inline-editor-apply').click();
  await expect(page.locator('#inline-editor-bar')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => ({
    fen: window.ajedrezApp.views.game.game.fen,
    color: window.ajedrezApp.views.game.game.playerColor,
    configColor: window.ajedrezApp.views.game.gameConfig.color,
  }))).toEqual({ fen: inlineFen, color: 'w', configColor: 'w' });
});

test('dama extra: Stockfish avisa sin congelar la partida y admite la posición si falta un peón', async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));

  await page.locator('#home-open-editor').scrollIntoViewIfNeeded();
  await page.locator('#home-open-editor').click();
  const modal = page.locator('.modal-board-editor');
  await expect(modal).toBeVisible();
  await modal.locator('[data-editor-piece="wQ"]').click();
  await modal.locator('[data-editor-square="e4"]').click();
  await expect(modal.locator('#editor-fen-preview')).toHaveText('rnbqkbnr/pppppppp/8/8/4Q3/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');

  await modal.getByRole('button', { name: /Jugar desde aquí/ }).click();
  await expect(modal).toBeVisible();
  await expect(modal.locator('#editor-status')).toContainText('cada pieza extra');
  expect(await page.evaluate(() => window.ajedrezApp.currentScreen)).toBe('home');

  await modal.locator('[data-editor-piece="erase"]').click();
  await modal.locator('[data-editor-square="a2"]').click();
  await expect(modal.locator('#editor-fen-preview')).toHaveText('rnbqkbnr/pppppppp/8/8/4Q3/8/1PPPPPPP/RNBQKBNR w KQkq - 0 1');
  await modal.getByRole('button', { name: /Jugar desde aquí/ }).click();
  await expect(modal).toBeHidden();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.fen)).toBe('rnbqkbnr/pppppppp/8/8/4Q3/8/1PPPPPPP/RNBQKBNR w KQkq - 0 1');

  await page.locator('#game-board .cb-square[data-square="b2"]').click();
  await page.locator('#game-board .cb-square[data-square="b3"]').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply)).toBe(1);
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.ply), { timeout: 30000 }).toBeGreaterThanOrEqual(2);
  const state = await page.evaluate(() => ({
    over: window.ajedrezApp.views.game.game.isOver,
    busy: window.ajedrezApp.views.game.engineBusy,
    toast: document.querySelector('.toast')?.textContent ?? '',
  }));
  expect(state.over).toBe(false);
  expect(state.busy).toBe(false);
});

test('Chess960: Configurar posición lo integra sin tarjeta en Inicio', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  const chess960Pattern = /^[rnbqk]{8}\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/[RNBQK]{8} w KQkq - 0 1$/;
  await expect(page.locator('#card-c960')).toHaveCount(0);

  await page.locator('#home-open-editor').click();
  const modal = page.locator('.modal-board-editor');
  await expect(modal).toBeVisible();
  await modal.locator('#editor-preset').selectOption('chess960');
  await expect(modal.locator('#editor-preset')).toHaveValue('chess960');
  await expect(modal.locator('#editor-chess960-generate')).toBeVisible();
  const generatedFen = (await modal.locator('#editor-fen-preview').textContent())?.trim();
  expect(generatedFen).toMatch(chess960Pattern);
  await modal.getByRole('button', { name: /Jugar desde aquí/ }).click();
  await expect(modal).toBeHidden();
  await page.waitForFunction((fen) => window.ajedrezApp.currentScreen === 'game' && window.ajedrezApp.views.game?.game?.chess960 && window.ajedrezApp.views.game.game.fen === fen, generatedFen);
  await expect(page.locator('#screen-game')).toBeVisible();
  await expect(page.locator('#game-board .cb-square')).toHaveCount(64);
  await expect(page.locator('#game-mode-pill')).toHaveText('Chess960');
  await expect(page.locator('#game-diamond-badge')).toContainText('Partida Brillante');
  await expect(page.locator('#game-diamond-badge')).toHaveAttribute('title', /Chess960/);
  expect(await page.evaluate(() => window.ajedrezApp.views.game.gameConfig.chess960)).toBe(true);

  // Una jugada de peón en la interfaz normal y la respuesta de Stockfish con UCI_Chess960.
  const pawnMove = await page.evaluate(() => {
    const game = window.ajedrezApp.views.game.game;
    for (const file of 'abcdefgh') {
      const from = `${file}2`;
      const moves = game.legalMovesFrom(from).filter((move) => move.to.endsWith('3') || move.to.endsWith('4'));
      if (moves.length) return { from, to: moves[0].to };
    }
    return null;
  });
  expect(pawnMove).not.toBeNull();
  await page.locator(`#game-board .cb-square[data-square="${pawnMove.from}"]`).click();
  await page.locator(`#game-board .cb-square[data-square="${pawnMove.to}"]`).click();
  await page.waitForFunction(() => window.ajedrezApp.views.game.game?.ply >= 2, null, { timeout: 30000 });
  await expect(page.locator('#game-move-list .san').first()).toHaveText(`♙${pawnMove.to}`);
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.coachEntries.length), { timeout: 15000 }).toBeGreaterThanOrEqual(2);
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.evalText.textContent), { timeout: 30000 }).not.toBe('—');

  await page.locator('[data-nav="home"]').first().click();
  await page.locator('#btn-start-engine').scrollIntoViewIfNeeded();
  await page.locator('#btn-start-engine').click();
  await page.locator('.modal-backdrop button.btn-primary').click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'game' && Boolean(window.ajedrezApp.views.game?.game));
  await page.locator('#btn-game-editor').click();
  await expect(page.locator('#inline-editor-bar')).toBeVisible();
  await page.locator('#inline-editor-preset').selectOption('chess960');
  const inlineFen = await page.evaluate(() => window.ajedrezApp.views.game.inlineEditor.currentFen());
  expect(inlineFen).toMatch(chess960Pattern);
  await page.locator('#inline-editor-chess960-generate').click();
  await expect(page.locator('#inline-editor-preset')).toHaveValue('chess960');
  const regeneratedFen = await page.evaluate(() => window.ajedrezApp.views.game.inlineEditor.currentFen());
  expect(regeneratedFen).toMatch(chess960Pattern);
  await page.locator('#inline-editor-apply').click();
  await page.waitForFunction((fen) => window.ajedrezApp.currentScreen === 'game' && window.ajedrezApp.views.game?.game?.chess960 && window.ajedrezApp.views.game.game.fen === fen, regeneratedFen);
  expect(await page.evaluate(() => window.ajedrezApp.views.game.gameConfig.chess960)).toBe(true);
});


test('Chess960: enroque con rey y torre en columnas 960 dentro de la partida normal', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  const startFen = '4k3/8/8/8/8/8/8/1R4KR w KQ - 0 1';
  await page.evaluate((fen) => window.ajedrezApp.startGame({
    mode: 'engine',
    color: 'w',
    chess960: true,
    startFen: fen,
    timeControlId: 'none',
  }), startFen);
  await page.waitForFunction((fen) => window.ajedrezApp.currentScreen === 'game' && window.ajedrezApp.views.game?.game?.chess960 && window.ajedrezApp.views.game.game.fen === fen, startFen);
  await page.evaluate(() => { window.ajedrezApp.views.game.maybeEngineMove = async () => {}; });
  await page.locator('#game-board .cb-square[data-square="g1"]').click();
  await expect(page.locator('#game-board .cb-square[data-square="h1"]')).toHaveAttribute('data-target', '1');
  await page.locator('#game-board .cb-square[data-square="h1"]').click();
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.moveLog[0]?.san)).toBe('O-O');
  await expect(page.locator('#game-move-list .san').first()).toHaveText('♔O-O');
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.fen)).toBe('4k3/8/8/8/8/8/8/1R3RK1 b - - 1 1');
  await page.evaluate(() => window.ajedrezApp.views.game.undo());
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.fen)).toBe(startFen);

  // Guardar y reanudar conserva Chess960 y el FEN inicial con etiquetas PGN.
  await page.locator('#game-board .cb-square[data-square="g1"]').click();
  await page.locator('#game-board .cb-square[data-square="h1"]').click();
  const afterFen = '4k3/8/8/8/8/8/8/1R3RK1 b - - 1 1';
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.game.game.fen)).toBe(afterFen);
  await page.evaluate(() => window.ajedrezApp.saveGame(window.ajedrezApp.activeGame, 'Chess960 guardada'));
  await page.locator('[data-nav="library"]').first().click();
  await page.waitForFunction(() => window.ajedrezApp.currentScreen === 'library');
  await expect(page.locator('.game-card').first()).toContainText('Chess960');
  await expect(page.locator('.game-card .diamond-badge').first()).toContainText('Partida Brillante');
  await page.locator('.game-card [data-action="continue"]').first().click();
  await page.waitForFunction((fen) => window.ajedrezApp.currentScreen === 'game' && window.ajedrezApp.views.game?.game?.chess960 && window.ajedrezApp.views.game.game.fen === fen, afterFen);
  expect(await page.evaluate(() => window.ajedrezApp.views.game.game.startFen)).toBe(startFen);
  expect(await page.evaluate(() => window.ajedrezApp.views.game.game.diamond)).toBe(true);
  expect(await page.evaluate(() => window.ajedrezApp.views.game.game.diamondLossReason)).toBe('');
});
