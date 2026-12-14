/**
 * @file tools/prepare-web.mjs
 * @summary Copia la app a www/ para Capacitor o APK.
 * @requires Node 18+ y archivos del proyecto.
 * @usedBy Empaquetado Android/WebView.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { cp, mkdir, rm, stat } from 'node:fs/promises';
import { injectRuntimeConfig } from './config-injection.mjs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(root, 'www');
const entries = ['index.html', 'src', 'assets', 'vendor', 'manifest.webmanifest', 'sw.js', 'offline-assets.json', 'version.json', 'LICENSE'];

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const entry of entries) {
  const source = resolve(root, entry);
  await stat(source);
  await cp(source, resolve(output, entry), { recursive: true });
}
await injectRuntimeConfig(output);
console.log(`Contenido web preparado en ${output}`);
console.log('Incluye el motor Stockfish, Piper, las voces y las licencias.');
