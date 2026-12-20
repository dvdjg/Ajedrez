/**
 * @file src/core/repertoire.js
 * @summary Repertorio local de líneas guardadas y programación de repetición espaciada.
 * @requires localStorage y Date.
 * @usedBy repertoireView, GameBookPanel y pruebas.
 */

const STORAGE_KEY = 'ajedrez.repertoire.v1';
const DAY_MS = 24 * 60 * 60 * 1000;
const AGAIN_DELAY_MS = 10 * 60 * 1000;

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const startFen = String(raw.startFen ?? '').trim();
  const moves = Array.isArray(raw.moves) ? raw.moves.map(String).filter(Boolean) : [];
  if (!startFen || !moves.length) return null;
  const now = Date.now();
  const ease = Number.isFinite(Number(raw.ease)) ? Math.min(3, Math.max(1.3, Number(raw.ease))) : 2.5;
  const intervalDays = Math.max(0, Number(raw.intervalDays) || 0);
  return {
    id: String(raw.id || `rep-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`),
    name: String(raw.name || '').trim() || `Línea ${moves.slice(0, 4).join(' ')}`,
    startFen,
    moves,
    createdAt: Number(raw.createdAt) || now,
    updatedAt: Number(raw.updatedAt) || now,
    dueAt: Number.isFinite(Number(raw.dueAt)) ? Number(raw.dueAt) : now,
    intervalDays,
    ease,
    reps: Math.max(0, Number(raw.reps) || 0),
    lapses: Math.max(0, Number(raw.lapses) || 0),
    reviews: Math.max(0, Number(raw.reviews) || 0),
    successes: Math.max(0, Number(raw.successes) || 0),
    lastReviewedAt: raw.lastReviewedAt ?? null,
  };
}

/** Carga y normaliza las líneas guardadas en este dispositivo. */
export function loadRepertoire() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.map(normalizeEntry).filter(Boolean);
  } catch {
    return [];
  }
}

function writeRepertoire(lines) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  } catch {}
}

/**
 * Añade una línea al repertorio; si ya existe la misma FEN y secuencia devuelve la existente.
 * @returns {{entry: object, duplicate: boolean}}
 */
export function addRepertoireLine({ name, startFen, moves }) {
  const cleanMoves = Array.isArray(moves) ? moves.map((move) => String(move ?? '').trim()).filter(Boolean) : [];
  const cleanFen = String(startFen ?? '').trim();
  if (!cleanFen || !cleanMoves.length) throw new Error('invalid-repertoire-line');
  const lines = loadRepertoire();
  const signature = cleanMoves.join(' ');
  const existing = lines.find((entry) => entry.startFen === cleanFen && entry.moves.join(' ') === signature);
  if (existing) return { entry: existing, duplicate: true };
  const now = Date.now();
  const entry = normalizeEntry({
    id: `rep-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: String(name ?? '').trim() || `Línea ${cleanMoves.slice(0, 4).join(' ')}`,
    startFen: cleanFen,
    moves: cleanMoves,
    createdAt: now,
    updatedAt: now,
    dueAt: now,
    intervalDays: 0,
    ease: 2.5,
    reps: 0,
    lapses: 0,
    reviews: 0,
    successes: 0,
    lastReviewedAt: null,
  });
  lines.push(entry);
  writeRepertoire(lines);
  return { entry, duplicate: false };
}

/** Elimina una línea por identificador y devuelve si se encontró. */
export function removeRepertoireLine(id) {
  const lines = loadRepertoire();
  const next = lines.filter((entry) => entry.id !== id);
  if (next.length === lines.length) return false;
  writeRepertoire(next);
  return true;
}

/** Devuelve las líneas pendientes de repaso ordenadas por fecha de vencimiento. */
export function getDueRepertoire(lines = loadRepertoire(), now = Date.now()) {
  return lines
    .filter((entry) => !Number.isFinite(entry.dueAt) || entry.dueAt <= now)
    .sort((a, b) => a.dueAt - b.dueAt);
}

/**
 * Registra un repaso y reprograma la línea.
 * @param {string} id Identificador de la línea.
 * @param {'again'|'good'|'easy'} grade Resultado subjetivo del repaso.
 * @param {number} now Marca temporal para programar el siguiente vencimiento.
 * @returns {object|null}
 */
export function reviewRepertoireLine(id, grade = 'good', now = Date.now()) {
  const lines = loadRepertoire();
  const entry = lines.find((item) => item.id === id);
  if (!entry) return null;
  const previousEase = entry.ease;
  const previousInterval = entry.intervalDays;
  const previousReps = entry.reps;
  if (grade === 'again') {
    entry.lapses += 1;
    entry.reps = 0;
    entry.intervalDays = 0;
    entry.ease = Math.max(1.3, previousEase - 0.2);
    entry.dueAt = now + AGAIN_DELAY_MS;
  } else {
    const easy = grade === 'easy';
    const base = easy ? 4 : 1;
    const factor = easy ? previousEase + 0.3 : previousEase;
    const interval = previousReps === 0
      ? base
      : Math.max(easy ? 2 : 1, Math.round(Math.max(1, previousInterval) * factor));
    entry.reps = previousReps + 1;
    entry.intervalDays = interval;
    entry.ease = Math.min(3, previousEase + (easy ? 0.15 : 0.05));
    entry.dueAt = now + interval * DAY_MS;
    entry.successes += 1;
  }
  entry.reviews += 1;
  entry.lastReviewedAt = now;
  entry.updatedAt = now;
  writeRepertoire(lines);
  return entry;
}
