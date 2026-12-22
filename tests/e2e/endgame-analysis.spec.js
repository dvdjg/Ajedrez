import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function loadGamePgn(page, pgn, options = {}) {
  await page.evaluate(async ({ pgn, options }) => {
    const { Game } = await import('/src/core/game.js');
    const game = Game.fromPgn(pgn, { playerColor: options.playerColor ?? 'w', mode: 'engine' });
    if (options.clearTermination) game.termination = null;
    const app = window.ajedrezApp;
    app.activeGame = game;
    app.views.game.game = game;
    app.views.game.resultHandled = false;
    app.navigate('game');
    app.views.game.handleGameOver();
  }, { pgn, options });
}

const checkmatePgn = `[Event "Test"]
[Site "Test"]
[Date "2026.01.01"]
[Round "-"]
[White "Blancas"]
[Black "Negras"]
[Result "0-1"]

1. f3 e5 2. g4 Qh4# 0-1`;

const stalematePgn = `[Event "Test"]
[Site "Test"]
[Date "2026.01.01"]
[Round "-"]
[White "Blancas"]
[Black "Negras"]
[Result "1/2-1/2"]

1. e3 a5 2. Qh5 Ra6 3. Qxa5 h5 4. Qxc7 Rah6 5. h4 f6 6. Qxd7+ Kf7 7. Qxb7 Qd3 8. Qxb8 Qh7 9. Qxc8 Kg6 10. Qe6 1/2-1/2`;

test('victoria: modal y banner destacados, narrador felicita al jugador', async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await loadGamePgn(page, checkmatePgn, { playerColor: 'b' });

  const modalBody = page.locator('.modal-backdrop .game-result-body');
  await expect(modalBody).toBeVisible();
  await expect(modalBody).toHaveClass(/is-win/);
  await expect(modalBody).toContainText('Has ganado');
  await expect(modalBody).toContainText(/jaque mate/i);
  await expect(modalBody).toContainText(/El rey atacado no tiene escapatoria/);
  await expect(modalBody.locator('.game-result-icon')).toBeVisible();
  await expect(modalBody.locator('.result-piece')).toHaveCount(1);

  const banner = page.locator('#game-result-banner');
  await expect(banner).toBeVisible();
  await expect(banner).toHaveClass(/is-win/);
  await expect(banner).toContainText(/jaque mate/i);
  await expect(page.locator('.coach-entry.is-game-result')).toContainText(/Enhorabuena/);
});

test('tablas por rey ahogado: mensaje explícito y narrador sin felicitarse', async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await loadGamePgn(page, stalematePgn, { playerColor: 'w', clearTermination: true });

  const modalBody = page.locator('.modal-backdrop .game-result-body');
  await expect(modalBody).toBeVisible();
  await expect(modalBody).toHaveClass(/is-draw/);
  await expect(modalBody).toContainText('Tablas');
  await expect(modalBody).toContainText(/ahogado/i);
  await expect(modalBody).toContainText(/no está en jaque/);

  const banner = page.locator('#game-result-banner');
  await expect(banner).toBeVisible();
  await expect(banner).toHaveClass(/is-draw/);
  await expect(banner).toHaveClass(/reason-stalemate/);
  const narratorComment = page.locator('.coach-entry.is-game-result');
  await expect(narratorComment).toContainText(/Rey ahogado/);
  await expect(narratorComment).not.toContainText(/Enhorabuena/);
});

test('derrota: el narrador comenta el final y no se felicita a sí mismo', async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await loadGamePgn(page, checkmatePgn, { playerColor: 'w' });

  await expect(page.locator('.modal-backdrop .game-result-body')).toHaveClass(/is-loss/);
  await expect(page.locator('#game-result-banner')).toHaveClass(/is-loss/);
  const narratorComment = page.locator('.coach-entry.is-game-result');
  await expect(narratorComment).toContainText(/esta vez gano yo/);
  await expect(narratorComment).not.toContainText(/Enhorabuena/);
});

test('guardar el análisis completo junto a la partida y recuperarlo al abrirla', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      if (sessionStorage.getItem('__e2e_ready')) return;
      localStorage.clear();
      sessionStorage.setItem('__e2e_ready', '1');
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  const pgn = `[Event "Mini"]
[Site "Test"]
[Date "2026.01.01"]
[Round "-"]
[White "Blancas"]
[Black "Negras"]
[Result "1-0"]

1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0`;
  await page.evaluate((pgn) => {
    const app = window.ajedrezApp;
    app.views.analysis.depthKey = 'quick';
    app.views.analysis.loadPgn(pgn, { title: 'Mini mate' });
    app.navigate('analysis');
  }, pgn);
  await expect(page.locator('#analysis-content')).toBeVisible();
  await expect(page.locator('#analysis-progress')).toBeVisible();
  await expect(page.locator('#analysis-save-status')).toContainText(/Biblioteca/);
  await expect.poll(() => page.evaluate(() => window.ajedrezApp.views.analysis.autoAnalysisPhase), { timeout: 45000 }).toBe('done');
  await expect(page.locator('#analysis-save-status')).toContainText('Guardado en Biblioteca');

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ajedrez.games.v1') ?? '[]'));
  expect(saved).toHaveLength(1);
  expect(saved[0].title).toBe('Mini mate');
  expect(saved[0].analysis.version).toBe(1);
  expect(saved[0].analysis.positions.length).toBeGreaterThan(7);
  expect(saved[0].analysis.positions.filter(Boolean).length).toBeGreaterThan(1);
  expect(saved[0].analysis.qualities.some(Boolean)).toBe(true);

  await page.reload();
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('[data-nav="library"]').first().click();
  await page.locator('.game-card .btn-primary[data-action="analyze"], .game-card [data-action="analyze"]').first().click();
  await expect(page.locator('#analysis-content')).toBeVisible();
  const restored = await page.evaluate(() => {
    const view = window.ajedrezApp.views.analysis;
    return {
      hasSaved: Boolean(view.record?.analysis),
      analyzed: view.analyses.filter(Boolean).length,
      report: document.querySelector('#report-content .report-headline')?.textContent ?? '',
    };
  });
  expect(restored.hasSaved).toBe(true);
  expect(restored.analyzed).toBeGreaterThan(1);
  expect(restored.report.length).toBeGreaterThan(0);
});
