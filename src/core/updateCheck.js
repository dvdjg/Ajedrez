/**
 * @file src/core/updateCheck.js
 * @summary Resolución del origen de version.json y comparación de versiones semánticas.
 * @requires ninguna.
 * @usedBy App y pruebas.
 * @see docs/REFERENCIA_CODIGO.md
 */

export const DEFAULT_PUBLIC_URL = 'https://dvdjg.github.io/Ajedrez/';

/** Extrae los componentes numéricos principales de una versión semántica. */
export function parseVersion(value) {
  const match = String(value ?? '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
  return match ? match.slice(1).map(Number) : null;
}

/** Devuelve `true` solo si la versión remota es estrictamente más nueva. */
export function isNewerVersion(remote, local) {
  const next = parseVersion(remote);
  const current = parseVersion(local);
  if (!next || !current) return false;
  for (let index = 0; index < 3; index += 1) {
    if (next[index] !== current[index]) return next[index] > current[index];
  }
  return false;
}

/**
 * Resuelve la URL de `version.json`: mismo origen en web y servidor público en apps nativas.
 * @param {{publicUrl?: string, native?: boolean, baseUrl?: string}} options
 * @returns {string} URL absoluta o relativa de `version.json`.
 */
export function resolveUpdateUrl({ publicUrl = '', native = false, baseUrl = '' } = {}) {
  const configured = String(publicUrl ?? '').trim();
  const base = String(native ? (configured || DEFAULT_PUBLIC_URL) : (baseUrl || configured || DEFAULT_PUBLIC_URL)).trim();
  const normalized = base.endsWith('/') ? base : `${base}/`;
  try {
    return new URL('version.json', normalized).href;
  } catch {
    return 'version.json';
  }
}
