/**
 * @file tools/test-runner.mjs
 * @summary Librería y CLI para lanzar los quality gates (lint, unitarios y E2E) de forma asíncrona.
 * @requires eslint, node:test y Playwright instalados como devDependencies.
 * @usedBy npm test y herramientas de CI/desarrollo.
 */

import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** Ejecuta un comando sin bloquear el event loop y devuelve salida, código y duración. */
export function runCommand(command, args = [], { cwd = process.cwd(), env = process.env } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(command, args, { cwd, env, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; process.stdout.write(chunk); });
    child.stderr.on('data', (chunk) => { output += chunk; process.stderr.write(chunk); });
    child.on('close', (code) => resolve({ ok: code === 0, code, output, durationMs: Date.now() - started }));
    child.on('error', (error) => resolve({ ok: false, code: 1, output: String(error), durationMs: Date.now() - started }));
  });
}

const UNIT_FILES = [
  'tests/unit/game.test.mjs',
  'tests/unit/chess960-game.test.mjs',
  'tests/unit/game-analysis.test.mjs',
  'tests/unit/catalog.test.mjs',
  'tests/unit/catalog-notes.test.mjs',
  'tests/unit/catalog-search.test.mjs',
  'tests/unit/opening-transpositions.test.mjs',
  'tests/unit/branch-narration.test.mjs',
  'tests/unit/narration-cues.test.mjs',
  'tests/unit/rivals.test.mjs',
  'tests/unit/human-rival.test.mjs',
  'tests/unit/tutor-speech.test.mjs',
  'tests/unit/speech-sync.test.mjs',
  'tests/unit/hint-explanation.test.mjs',
  'tests/unit/analysis-snapshot.test.mjs',
  'tests/unit/update-check.test.mjs',
  'tests/unit/error-report.test.mjs',
  'tests/unit/repertoire.test.mjs',
  'tests/unit/structure.test.mjs',
  'tests/unit/position-support.test.mjs',
  'tests/unit/lesson-traversal.test.mjs',
  'tests/unit/stream-studio.test.mjs',
  'tests/unit/piece-sets.test.mjs',
  'tests/unit/speech-recovery.test.mjs',
  'tests/unit/i18n.test.mjs',
];

/**
 * Ejecuta los quality gates seleccionados. Lint y tests unitarios corren en paralelo;
 * E2E se lanza después (o en paralelo si `parallelE2e` es true).
 */
export async function runQualityGates({ lint = true, unit = true, e2e = true, parallelE2e = false, cwd = process.cwd() } = {}) {
  const results = {};
  const runLint = async () => { results.lint = await runCommand('npx', ['eslint', '.'], { cwd }); };
  const runUnit = async () => { results.unit = await runCommand('node', ['--test', ...UNIT_FILES], { cwd }); };
  const runE2e = async () => { results.e2e = await runCommand('npx', ['playwright', 'test'], { cwd }); };
  const first = [];
  if (lint) first.push(runLint());
  if (unit) first.push(runUnit());
  if (e2e && parallelE2e) first.push(runE2e());
  await Promise.all(first);
  if (e2e && !parallelE2e) await runE2e();
  const ok = Object.values(results).every((result) => result.ok);
  return { ok, results };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = new Set(process.argv.slice(2));
  const outcome = await runQualityGates({
    lint: !args.has('--no-lint'),
    unit: !args.has('--no-unit'),
    e2e: !args.has('--no-e2e'),
    parallelE2e: args.has('--parallel'),
  });
  for (const [name, result] of Object.entries(outcome.results)) {
    console.log(`[quality:${name}] ${result.ok ? 'OK' : 'FALLO'} (${result.durationMs} ms)`);
  }
  process.exit(outcome.ok ? 0 : 1);
}
