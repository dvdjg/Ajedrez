/**
 * @file deploy/cloudflare/build.mjs
 * @summary Prepara el bundle de Cloudflare incluyendo la app y excluyendo Piper y ws.
 * @requires Node 18+ y la raíz del repositorio.
 * @usedBy npm run build/deploy de deploy/cloudflare.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { access, copyFile, cp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { injectRuntimeConfig } from '../../tools/config-injection.mjs';

const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const output = resolve(fileURLToPath(new URL('./public', import.meta.url)));
const entries = ['index.html', 'src', 'assets', 'vendor', 'admin', 'manifest.webmanifest', 'sw.js', 'offline-assets.json', 'version.json', 'LICENSE'];
// Workers Assets limita a 25 MiB por archivo: los modelos Piper y el servidor ws no se suben.
const excluded = new Set([
  resolve(root, 'assets/piper'),
  resolve(root, 'vendor/ws'),
]);

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

for (const entry of entries) {
  await cp(resolve(root, entry), resolve(output, entry), {
    recursive: true,
    filter(source) {
      return ![...excluded].some((path) => source === path || source.startsWith(`${path}\\`) || source.startsWith(`${path}/`));
    },
  });
}

if (!process.env.AJEDREZ_PIPER_BUNDLED) process.env.AJEDREZ_PIPER_BUNDLED = process.env.AJEDREZ_PIPER_VOICE_BASE ? 'true' : 'false';
await injectRuntimeConfig(output);
const apk = resolve(root, 'artifacts/android/ajedrez-lite-debug.apk');
try {
  await access(apk);
  await mkdir(resolve(output, 'downloads'), { recursive: true });
  await copyFile(apk, resolve(output, 'downloads/ajedrez.apk'));
  console.log('APK Android copiado a downloads/ajedrez.apk');
} catch {}
console.log(`Cloudflare build prepared at ${output}`);
console.log('Piper voices are excluded from the cloud bundle; el runtime se incluye para descargar packs remotos.');
console.log('La app incluye manifest, service worker y offline-assets.json para uso PWA.');
