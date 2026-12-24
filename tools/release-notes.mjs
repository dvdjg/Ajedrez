/**
 * @file tools/release-notes.mjs
 * @summary Extrae del CHANGELOG las notas de la versión indicada por el tag.
 * @requires Node 18+ y CHANGELOG.md en la raíz.
 * @usedBy Workflow Android APK al crear una release.
 * @see CHANGELOG.md
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const tag = process.argv[2] || '';
const version = tag.replace(/^v/, '');

if (!version) {
  console.error('Uso: node tools/release-notes.mjs <tag>');
  process.exit(1);
}

const changelog = await readFile(resolve(root, 'CHANGELOG.md'), 'utf8');
const lines = changelog.split(/\r?\n/);
const escapedVersion = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const headingPattern = new RegExp(`^## \\[${escapedVersion}\\]`);
const start = lines.findIndex((line) => headingPattern.test(line));

if (start < 0) {
  console.error(`No se encontró la versión ${version} en CHANGELOG.md`);
  process.exit(1);
}

const nextHeading = lines.findIndex((line, index) => index > start && line.startsWith('## ['));
const end = nextHeading < 0 ? lines.length : nextHeading;
const section = lines.slice(start + 1, end).join('\n').trim();

if (!section) {
  console.error(`La sección de ${version} en CHANGELOG.md está vacía`);
  process.exit(1);
}

console.log(section);
