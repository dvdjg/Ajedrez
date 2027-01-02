import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isNewerVersion, parseVersion, resolveUpdateUrl } from '../../src/core/updateCheck.js';

test('solo se ofrece actualizar cuando la versión remota es más nueva', () => {
  assert.equal(isNewerVersion('1.0.52', '1.0.51'), true);
  assert.equal(isNewerVersion('1.14.1', '1.9.9'), true);
  assert.equal(isNewerVersion('2.0.0', '1.99.99'), true);
  assert.equal(isNewerVersion('1.0.52', '1.0.52'), false);
  assert.equal(isNewerVersion('1.0.50', '1.0.51'), false);
  assert.equal(isNewerVersion('no-es-version', '1.0.52'), false);
  assert.deepEqual(parseVersion('v1.2.3'), [1, 2, 3]);
});

test('version.json se consulta en el mismo origen web y en el servidor público en apps nativas', () => {
  assert.equal(
    resolveUpdateUrl({ baseUrl: 'https://dvdjg.github.io/Ajedrez/' }),
    'https://dvdjg.github.io/Ajedrez/version.json',
  );
  assert.equal(
    resolveUpdateUrl({ native: true, publicUrl: 'https://ejemplo.test/app' }),
    'https://ejemplo.test/app/version.json',
  );
  assert.equal(
    resolveUpdateUrl({ native: true }),
    'https://dvdjg.github.io/Ajedrez/version.json',
  );
});

test('la versión publicada coincide en HTML, version.json y paquetes', () => {
  const version = JSON.parse(readFileSync('version.json', 'utf8')).version;
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')).version;
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')).version;
  const html = readFileSync('index.html', 'utf8');
  const meta = html.match(/<meta name="ajedrez-version" content="([^"]+)">/)?.[1];
  assert.equal(pkg, version);
  assert.equal(lock, version);
  assert.equal(meta, version);
  assert.equal(version, '1.49.12');
});
