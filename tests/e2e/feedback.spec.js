import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('ayuda ofrece enviar sugerencia con nick y ver la respuesta en Mis mensajes', async ({ page }) => {
  const posts = [];
  const authHeaders = [];
  await page.route('**/api/feedback**', async (route) => {
    const request = route.request();
    authHeaders.push(request.headers().authorization ?? '');
    if (request.method() === 'GET') {
      await route.fulfill({
        json: {
          items: [{
            id: 'fb-1',
            nickname: 'Lucía',
            category: 'suggestion',
            message: 'Estaría bien poder ordenar los torneos.',
            page: 'home',
            version: '1.14.1',
            language: 'es',
            status: 'answered',
            adminReply: 'Gracias, lo tendré en cuenta para la próxima versión.',
            createdAt: Date.UTC(2026, 11, 18, 10, 0, 0),
            updatedAt: Date.UTC(2026, 11, 18, 11, 0, 0),
            repliedAt: Date.UTC(2026, 11, 18, 11, 0, 0),
          }],
        },
      });
      return;
    }
    posts.push(JSON.parse(request.postData() ?? '{}'));
    await route.fulfill({ status: 201, json: { ok: true, id: 'fb-1', status: 'received' } });
  });
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('ajedrez.profile.v1', JSON.stringify({ username: 'lucia', displayName: 'Lucía' }));
    } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#help-button').click();
  await page.getByRole('button', { name: /Enviar sugerencia o comentario/ }).click();
  const formModal = page.locator('.modal-feedback');
  await expect(formModal).toBeVisible();
  await expect(formModal.locator('#feedback-nickname')).toHaveValue('Lucía');
  await formModal.locator('#feedback-category').selectOption('bug');
  await formModal.locator('#feedback-message').fill('Estaría bien poder ordenar los torneos.');
  await formModal.getByRole('button', { name: /^Enviar$/ }).click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].nickname).toBe('Lucía');
  expect(posts[0].category).toBe('bug');
  expect(posts[0].message).toBe('Estaría bien poder ordenar los torneos.');
  expect(posts[0].version).toBe('1.49.12');
  expect(posts[0].page).toBe('home');
  expect(posts[0].website).toBe('');
  expect(authHeaders[0]).toMatch(/^Bearer [a-f0-9]{48}$/);
  await expect(formModal).toBeHidden();
  await expect(page.locator('.toast')).toContainText('Mensaje enviado');

  await page.locator('#help-button').click();
  await page.getByRole('button', { name: /Enviar sugerencia o comentario/ }).click();
  await page.locator('.modal-feedback').getByRole('button', { name: /Mis mensajes/ }).click();
  const messagesModal = page.locator('.modal-feedback-messages');
  await expect(messagesModal).toBeVisible();
  await expect(messagesModal).toContainText('Estaría bien poder ordenar los torneos.');
  await expect(messagesModal).toContainText('Respondido');
  await expect(messagesModal).toContainText('Gracias, lo tendré en cuenta para la próxima versión.');
  expect(authHeaders.at(-1)).toBe(authHeaders[0]);
});

test('el formulario exige nick y mensaje antes de enviar', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/feedback**', async (route) => {
    calls += 1;
    await route.fulfill({ status: 201, json: { ok: true } });
  });
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch {}
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.ajedrezApp));
  await page.locator('#help-button').click();
  await page.getByRole('button', { name: /Enviar sugerencia o comentario/ }).click();
  const formModal = page.locator('.modal-feedback');
  await formModal.locator('#feedback-nickname').fill('A');
  await formModal.locator('#feedback-message').fill('Hola');
  await formModal.getByRole('button', { name: /^Enviar$/ }).click();
  await expect(formModal.locator('#feedback-status')).toContainText('nick de entre 2 y 40');
  await formModal.locator('#feedback-nickname').fill('Ana');
  await formModal.getByRole('button', { name: /^Enviar$/ }).click();
  await expect(formModal.locator('#feedback-status')).toContainText('mensaje de entre 5 y 1500');
  expect(calls).toBe(0);
});
