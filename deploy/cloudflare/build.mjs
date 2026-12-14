import { cp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const output = resolve(fileURLToPath(new URL('./public', import.meta.url)));
const entries = ['index.html', 'src', 'assets', 'vendor', 'LICENSE'];
const excluded = new Set([
  resolve(root, 'assets/piper'),
  resolve(root, 'vendor/piper'),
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

console.log(`Cloudflare build prepared at ${output}`);
console.log('Piper voices and the Node WebSocket package are excluded from the cloud bundle.');
