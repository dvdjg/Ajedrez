/**
 * @file src/core/gameAnalysisRunner.js
 * @summary Pasada rápida de toda la partida y refinado posterior en segundo plano mediante Stockfish en Worker.
 * @requires Analyst (inyectado por el consumidor).
 * @usedBy GameView y AnalysisView.
 * @see docs/REFERENCIA_CODIGO.md
 */

export const GAME_ANALYSIS_QUICK = { profile: 'gameQuick', depth: 10, movetime: 120, multipv: 1 };
export const GAME_ANALYSIS_REFINE = { profile: 'gameRefine', depth: 18, movetime: 1800, multipv: 1 };

/**
 * Orquesta dos pasadas secuenciales sobre una lista de FEN: primero una evaluación
 * rápida de todas las posiciones y después un refinado más profundo en segundo plano.
 * Cada análisis se ejecuta en el Worker del Analyst inyectado; nunca bloquea el hilo principal.
 */
export class GameAnalysisRunner {
  constructor(getAnalyst) {
    this.getAnalyst = getAnalyst;
    this.token = 0;
    this.phase = 'idle';
  }

  /** Detiene el bucle tras el trabajo en curso e invalida sus callbacks. */
  stop() {
    this.token += 1;
    this.phase = 'idle';
  }

  /**
   * Inicia las pasadas rápida y de refinado. Devuelve el token de ejecución.
   * @param {{positions: string[], chess960?: boolean, quick?: object, refine?: object, getAnalysis?: (index: number) => object|null|undefined, onUpdate?: (index: number, analysis: object, phase: string) => void, onPhase?: (state: object) => void, onError?: (error: Error) => void}} options
   */
  start({
    positions = [],
    chess960 = false,
    quick = GAME_ANALYSIS_QUICK,
    refine = GAME_ANALYSIS_REFINE,
    getAnalysis = null,
    onUpdate = null,
    onPhase = null,
    onError = null,
  } = {}) {
    const token = ++this.token;
    this.phase = 'quick';
    this.#run({ token, positions, chess960, quick, refine, getAnalysis, onUpdate, onPhase, onError });
    return token;
  }

  async #run({ token, positions, chess960, quick, refine, getAnalysis, onUpdate, onPhase, onError }) {
    const total = positions.length;
    try {
      const analyst = await this.getAnalyst();
      if (token !== this.token) return;
      const pass = async (phase, config) => {
        if (token !== this.token) return false;
        this.phase = phase;
        onPhase?.({ phase, done: 0, total });
        for (let index = 0; index < total; index += 1) {
          if (token !== this.token) return false;
          const existing = getAnalysis?.(index) ?? null;
          const requiredDepth = config.depth ?? 0;
          if (!existing || (existing.depth ?? 0) < requiredDepth) {
            const analysis = await analyst.analyze(positions[index], {
              profile: config.profile,
              depth: config.depth,
              movetime: config.movetime,
              multipv: config.multipv ?? 1,
              priority: 1,
              chess960: Boolean(chess960),
            });
            if (token !== this.token) return false;
            onUpdate?.(index, analysis, phase);
          }
          onPhase?.({ phase, done: index + 1, total });
        }
        return true;
      };
      if (!total) {
        this.phase = 'done';
        onPhase?.({ phase: 'done', done: 0, total: 0 });
        return;
      }
      if (!(await pass('quick', quick))) return;
      if (!(await pass('refine', refine))) return;
      this.phase = 'done';
      onPhase?.({ phase: 'done', done: total, total });
    } catch (error) {
      if (token !== this.token) return;
      this.phase = 'error';
      onPhase?.({ phase: 'error', done: 0, total });
      onError?.(error);
    }
  }
}
