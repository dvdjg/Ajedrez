/**
 * @file tools/config-injection.mjs
 * @summary Inyecta metadatos de hub y voces en copias de index.html.
 * @requires Node 18+ y variables de entorno opcionales.
 * @usedBy prepare-web.mjs, build.mjs y build-android.mjs.
 * @see docs/REFERENCIA_CODIGO.md
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

function escapeAttribute(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

/**
 * Inyecta metadatos de despliegue en una copia de index.html. Se usa al empaquetar
 * APK/Pages o al construir el Worker cuando se quiere apuntar a un hub externo o
 * a un CDN de voces. Los valores vacíos mantienen el comportamiento local.
 */
export async function injectRuntimeConfig(root) {
  const hubUrl = process.env.AJEDREZ_HUB_URL?.trim() ?? '';
  const piperBase = process.env.AJEDREZ_PIPER_VOICE_BASE?.trim() ?? '';
  const piperBundled = process.env.AJEDREZ_PIPER_BUNDLED?.trim() ?? '';
  const publicUrl = process.env.AJEDREZ_PUBLIC_URL?.trim() ?? '';
  if (!hubUrl && !piperBase && !piperBundled && !publicUrl) return;
  const file = join(root, 'index.html');
  let html = await readFile(file, 'utf8');
  if (hubUrl) {
    html = html.replace(/<meta name="ajedrez-hub-url" content="[^"]*">/, `<meta name="ajedrez-hub-url" content="${escapeAttribute(hubUrl)}">`);
  }
  if (publicUrl) {
    html = html.replace(/<meta name="ajedrez-public-url" content="[^"]*">/, `<meta name="ajedrez-public-url" content="${escapeAttribute(publicUrl)}">`);
  }
  if (piperBundled) {
    html = html.replace(/<meta name="ajedrez-piper-bundled" content="[^"]*">/, `<meta name="ajedrez-piper-bundled" content="${escapeAttribute(piperBundled)}">`);
  }
  if (piperBase) {
    html = html.replace(/<meta name="ajedrez-piper-voice-base" content="[^"]*">/, `<meta name="ajedrez-piper-voice-base" content="${escapeAttribute(piperBase)}">`);
  }
  await writeFile(file, html, 'utf8');
}
