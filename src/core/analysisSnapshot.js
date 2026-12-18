/**
 * @file src/core/analysisSnapshot.js
 * @summary Serializa y restaura el análisis completo de una partida para guardarlo con su registro.
 * @requires Ninguno (estructuras planas de Analyst).
 * @usedBy AnalysisView, App y pruebas.
 * @see docs/REFERENCIA_CODIGO.md
 */

export const ANALYSIS_SNAPSHOT_VERSION = 1;

function cloneLine(line) {
  if (!line) return null;
  return {
    multipv: line.multipv ?? null,
    depth: line.depth ?? 0,
    pv: Array.isArray(line.pv) ? [...line.pv] : [],
    pvSan: Array.isArray(line.pvSan) ? [...line.pvSan] : [],
    scoreWhiteCp: Number.isFinite(line.scoreWhiteCp) ? line.scoreWhiteCp : 0,
    mateForWhite: Number.isFinite(line.mateForWhite) ? line.mateForWhite : null,
  };
}

/** Convierte el análisis de una posición en una estructura JSON compacta y sin campos internos. */
export function serializeAnalysis(analysis) {
  if (!analysis) return null;
  const lines = Array.isArray(analysis.lines)
    ? analysis.lines.slice(0, 3).map(cloneLine).filter(Boolean)
    : [];
  return {
    fen: analysis.fen ?? null,
    turn: analysis.turn ?? null,
    lines,
    top: lines[0] ?? null,
    bestMove: analysis.bestMove
      ? {
          from: analysis.bestMove.from,
          to: analysis.bestMove.to,
          ...(analysis.bestMove.promotion ? { promotion: analysis.bestMove.promotion } : {}),
        }
      : null,
    bestSan: analysis.bestSan ?? null,
    bestUci: analysis.bestUci ?? null,
    depth: analysis.depth ?? 0,
    scoreWhiteCp: Number.isFinite(analysis.scoreWhiteCp) ? analysis.scoreWhiteCp : 0,
    mateForWhite: Number.isFinite(analysis.mateForWhite) ? analysis.mateForWhite : null,
    profile: analysis.profile ? { ...analysis.profile } : null,
    terminal: Boolean(analysis.terminal),
    createdAt: analysis.createdAt ?? Date.now(),
  };
}

/** Reconstruye un análisis utilizable por `AnalysisView` desde una instantánea guardada. */
export function restoreAnalysis(data) {
  if (!data || typeof data !== 'object') return null;
  const lines = Array.isArray(data.lines)
    ? data.lines.slice(0, 3).map(cloneLine).filter(Boolean)
    : [];
  return {
    fen: data.fen ?? null,
    turn: data.turn ?? null,
    lines,
    top: lines[0] ?? null,
    bestMove: data.bestMove ? { ...data.bestMove } : null,
    bestSan: data.bestSan ?? null,
    bestUci: data.bestUci ?? null,
    depth: Number.isFinite(data.depth) ? data.depth : 0,
    scoreWhiteCp: Number.isFinite(data.scoreWhiteCp) ? data.scoreWhiteCp : 0,
    mateForWhite: Number.isFinite(data.mateForWhite) ? data.mateForWhite : null,
    profile: data.profile ? { ...data.profile } : null,
    terminal: Boolean(data.terminal),
    createdAt: data.createdAt ?? Date.now(),
  };
}

function cloneQuality(quality) {
  if (!quality || typeof quality !== 'object') return null;
  return { ...quality };
}

/**
 * Crea la instantánea que se guarda junto al registro de la partida.
 * @param {Array<object|null>} analyses Análisis por posición.
 * @param {Array<object|null>} qualities Clasificación por jugada.
 * @param {string} depthKey Perfil de profundidad usado.
 * @returns {object} Instantánea versionada.
 */
export function buildAnalysisSnapshot(analyses, qualities, depthKey = 'balanced') {
  const positions = Array.isArray(analyses) ? analyses.map(serializeAnalysis) : [];
  return {
    version: ANALYSIS_SNAPSHOT_VERSION,
    depthKey,
    savedAt: Date.now(),
    positions,
    qualities: Array.isArray(qualities) ? qualities.map(cloneQuality) : [],
  };
}

/**
 * Restaura una instantánea solo si su versión y número de posiciones coinciden con la partida.
 * @returns {{analyses: Array, qualities: Array, depthKey: string}|null}
 */
export function restoreAnalysisSnapshot(snapshot, positionCount, moveCount) {
  if (!snapshot || snapshot.version !== ANALYSIS_SNAPSHOT_VERSION) return null;
  if (!Array.isArray(snapshot.positions) || snapshot.positions.length !== positionCount) return null;
  const analyses = snapshot.positions.map(restoreAnalysis);
  const rawQualities = Array.isArray(snapshot.qualities) ? snapshot.qualities : [];
  const qualities = Array.from({ length: moveCount }, (_, index) => cloneQuality(rawQualities[index]));
  return {
    analyses,
    qualities,
    depthKey: snapshot.depthKey ?? 'balanced',
  };
}
