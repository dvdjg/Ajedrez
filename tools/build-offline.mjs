/**
 * @file tools/build-offline.mjs
 * @summary Genera offline-assets.json escaneando los archivos necesarios para la PWA.
 * @requires Node 18+ y la raíz del repositorio.
 * @usedBy PWA, prepare:web, build de Cloudflare y build-android.
 * @see docs/REFERENCIA_CODIGO.md
 */
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));

const groups = [
  ['src', /\.(js|css)$/],
  ['assets/pieces', /\.(svg|webp)$/],
  ['assets/fonts', /\.woff2$/],
  ['assets/icons', /\.png$/],
  ['assets/history', /\.webp$/],
  ['assets/textures', /\.svg$/],
  ['assets/openings', /\.tsv$/],
  ['vendor/chessjs', /\.js$/],
  ['vendor/chessops', /\.js$/],
  ['vendor/stockfish', /\.(js|wasm)$/],
];

const files = new Set(['index.html', 'manifest.webmanifest', 'version.json']);

async function walk(base, filter) {
  const entries = await readdir(base, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(base, entry.name);
    if (entry.isDirectory()) {
      await walk(full, filter);
    } else if (filter.test(entry.name)) {
      files.add(relative(root, full).split('\\').join('/'));
    }
  }
}

for (const [directory, filter] of groups) {
  await walk(join(root, directory), filter);
}

const sorted = [...files].sort();
const hash = createHash('sha256');
for (const relativePath of sorted) {
  const info = await stat(join(root, relativePath));
  hash.update(`${relativePath}:${info.size}:${info.mtimeMs}\n`);
}

const manifest = {
  version: hash.digest('hex').slice(0, 12),
  assets: sorted,
};

await writeFile(join(root, 'offline-assets.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`offline-assets.json: ${manifest.assets.length} archivos, versión ${manifest.version}`);
