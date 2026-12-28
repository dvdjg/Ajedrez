/**
 * @file src/ui/moveExplanation.js
 * @summary Prepara la explicación guiada de una jugada con análisis de Stockfish y el contexto de la pantalla.
 * @requires quality, moveWalkthrough y App (analista).
 * @usedBy LessonsView, CatalogView y GameView.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { classifyMove } from '../core/quality.js';
import { buildMoveWalkthrough } from '../core/moveWalkthrough.js';

/**
 * Analiza la posición antes y después de la jugada (si no venían ya) y construye
 * la explicación adaptada al contexto: lección, catálogo, partida o análisis.
 * Devuelve null si el contexto ya no es válido o si no se puede construir.
 */
export async function prepareMoveExplanation({
  app,
  fenBefore,
  fenAfter,
  move,
  quality = null,
  ideaText = '',
  context = 'analysis',
  humanContext = true,
  beforeAnalysis = null,
  afterAnalysis = null,
  chess960 = false,
  isCurrent = () => true,
  prepareAnalyst = null,
} = {}) {
  if (!app || !fenBefore || !fenAfter || !move?.san) return null;
  let before = beforeAnalysis;
  let after = afterAnalysis;
  try {
    if (!before || !after) {
      const analyst = prepareAnalyst ? await prepareAnalyst() : await app.ensureAnalyst();
      if (!analyst || !isCurrent()) return null;
      await analyst.init?.();
      if (!isCurrent()) return null;
      if (!before) {
        before = await analyst.analyze(fenBefore, {
          profile: 'quick',
          priority: 14,
          chess960,
        });
        if (!isCurrent()) return null;
      }
      if (!after) {
        after = await analyst.analyze(fenAfter, {
          profile: 'game',
          priority: 13,
          depth: 12,
          movetime: 600,
          multipv: 1,
          chess960,
        });
        if (!isCurrent()) return null;
      }
    }
    const resolvedQuality = quality ?? classifyMove({
      before,
      after,
      move,
      fenBefore,
      fenAfter,
    });
    const walkthrough = buildMoveWalkthrough({
      fenBefore,
      move,
      beforeAnalysis: before,
      afterAnalysis: after,
      quality: resolvedQuality,
      ideaText,
      humanContext,
      context,
    });
    if (!walkthrough) return null;
    return { walkthrough, quality: resolvedQuality, before, after };
  } catch (error) {
    console.error(error);
    return null;
  }
}
