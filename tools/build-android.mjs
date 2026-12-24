/**
 * @file tools/build-android.mjs
 * @summary Genera un APK debug de Capacitor en variante lite (sin Piper) o full (con voces).
 * @requires Node 18+, Java 21, Android SDK 36, @capacitor/cli y `android/` generado.
 * @usedBy .github/workflows/android.yml y builds manuales.
 * @see docs/REFERENCIA_CODIGO.md y docs/APK.md
 */
import { access, copyFile, cp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { injectRuntimeConfig } from './config-injection.mjs';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const variant = process.argv.includes('--full') ? 'full' : 'lite';
const www = resolve(root, 'www');
const android = resolve(root, 'android');
const isWindows = process.platform === 'win32';

const entries = ['index.html', 'src', 'assets', 'vendor', 'manifest.webmanifest', 'sw.js', 'offline-assets.json', 'version.json', 'LICENSE'];
const excluded = variant === 'lite'
  ? [resolve(root, 'assets/piper'), resolve(root, 'vendor/piper'), resolve(root, 'vendor/ws')]
  : [resolve(root, 'vendor/ws')];

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} falló con código ${result.status}`);
}

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

await rm(www, { recursive: true, force: true });
await mkdir(www, { recursive: true });
run('node', [resolve(root, 'tools/build-offline.mjs')]);

for (const entry of entries) {
  await cp(resolve(root, entry), resolve(www, entry), {
    recursive: true,
    filter(source) {
      return !excluded.some((path) => source === path || source.startsWith(`${path}\\`) || source.startsWith(`${path}/`));
    },
  });
}

process.env.AJEDREZ_PIPER_BUNDLED = variant === 'lite' ? 'false' : 'true';
if (variant === 'full') delete process.env.AJEDREZ_PIPER_VOICE_BASE;
await injectRuntimeConfig(www);

if (!await exists(android)) {
  run('npx', ['cap', 'add', 'android'], { cwd: root, shell: isWindows });
} else {
  run('npx', ['cap', 'sync', 'android'], { cwd: root, shell: isWindows });
}

const gradleFile = join(android, 'app', 'build.gradle');
let gradle = await readFile(gradleFile, 'utf8');
if (!gradle.includes('androidResources')) {
  gradle = gradle.replace('    buildTypes {\n', "    androidResources {\n        noCompress += ['onnx', 'wasm', 'data']\n    }\n    buildTypes {\n");
}
const version = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).version;
const [major, minor, patch] = version.split('.').map(Number);
const versionCode = major * 1000000 + minor * 1000 + patch;
gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
gradle = gradle.replace(/versionName\s+["'][^"']+["']/, `versionName "${version}"`);
if (!gradle.includes(`versionCode ${versionCode}`) || !gradle.includes(`versionName "${version}"`)) {
  throw new Error('No se pudo fijar versionCode/versionName en el proyecto Android');
}
await writeFile(gradleFile, gradle, 'utf8');

const gradleCommand = isWindows ? 'gradlew.bat' : './gradlew';
run(gradleCommand, ['clean', 'assembleDebug', '--no-daemon'], { cwd: android, shell: isWindows });
await mkdir(resolve(root, 'artifacts/android'), { recursive: true });
const source = join(android, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
const target = join(root, 'artifacts', 'android', `ajedrez-${variant}-debug.apk`);
await copyFile(source, target);
console.log(`APK ${variant}: ${target}`);
