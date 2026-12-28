/**
 * @file src/core/moveWalkthrough.js
 * @summary Explicación guiada de una jugada: idea, calidad, mejor opción, castigo y alternativas adaptadas al contexto.
 * @requires quality, hintWalkthrough, hintPhraser y tutorSpeech.
 * @usedBy AnalysisView, LessonsView, CatalogView, GameView y pruebas.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { scoreForColor } from './quality.js';
import { describeMoveEffect, legalMoveFromSan } from './hintWalkthrough.js';
import { hintPhraser } from './hintPhraser.js';
import { spokenMoveName } from './tutorSpeech.js';

function normalizeSan(san) {
  return String(san ?? '').replace(/[+#]+$/, '');
}

function movePayload(move) {
  return {
    from: move.from,
    to: move.to,
    piece: move.piece,
    ...(move.promotion ? { promotion: move.promotion } : {}),
  };
}

function makeStep({ probe, actor, effect, speech, kind }) {
  return {
    san: probe.san,
    move: movePayload(probe.move),
    actor,
    fenBefore: probe.before,
    fenAfter: probe.after,
    effect: effect?.text ?? '',
    speech,
    caption: speech,
    kind,
  };
}

function effectFor(probe) {
  return describeMoveEffect({
    move: probe.move,
    san: probe.san,
    fenBefore: probe.before,
    fenAfter: probe.after,
  });
}

function fallbackQualityKey(isBest, cpLoss) {
  if (isBest) return 'best';
  if (!Number.isFinite(cpLoss)) return 'good';
  if (cpLoss <= 25) return 'good';
  if (cpLoss <= 90) return 'inaccuracy';
  if (cpLoss <= 210) return 'mistake';
  return 'blunder';
}

/**
 * Construye una secuencia narrada para explicar una jugada ya realizada:
 * qué hizo, si Stockfish la considera buena o mala, por qué, qué prefería,
 * la respuesta del rival que castiga el error y otras opciones consideradas.
 */
export function buildMoveWalkthrough({
  fenBefore,
  move,
  beforeAnalysis = null,
  afterAnalysis = null,
  quality = null,
  ideaText = '',
  humanContext = false,
  context = 'analysis',
} = {}) {
  if (!fenBefore || !move?.san) return null;
  const played = legalMoveFromSan(fenBefore, move.san);
  if (!played) return null;
  const phraser = hintPhraser();
  const moverColor = played.move.color;
  const playedEffect = effectFor(played);
  const bestSan = beforeAnalysis?.bestSan ?? beforeAnalysis?.lines?.[0]?.pvSan?.[0] ?? null;
  const isBest = quality?.isBest ?? Boolean(bestSan && normalizeSan(bestSan) === normalizeSan(played.san));
  let cpLoss = Number.isFinite(quality?.cpLoss) ? quality.cpLoss : null;
  if (cpLoss == null && beforeAnalysis && afterAnalysis) {
    const beforeForMover = scoreForColor(beforeAnalysis.scoreWhiteCp, moverColor);
    const afterForMover = scoreForColor(afterAnalysis.scoreWhiteCp, moverColor);
    cpLoss = Math.max(0, Math.round(beforeForMover - afterForMover));
  }
  const hasEngineVerdict = Boolean(quality?.key) || Boolean(beforeAnalysis && afterAnalysis);
  const qualityKey = quality?.key ?? (hasEngineVerdict ? fallbackQualityKey(isBest, cpLoss) : null);
  const isBad = ['inaccuracy', 'mistake', 'blunder'].includes(qualityKey);
  const humanInteresting = Boolean(qualityKey) && !isBest && (
    (humanContext && ['good', 'book', 'brilliant', 'inaccuracy'].includes(qualityKey))
    || ['good', 'book', 'brilliant'].includes(qualityKey)
  );
  const playedMoveName = spokenMoveName(played.san);

  const introParts = [
    phraser.moveIntro({ moveName: playedMoveName, context }),
    phraser.sentence(playedEffect.text),
    qualityKey ? phraser.moveQuality({ key: qualityKey, lossCp: cpLoss ?? 0 }) : '',
  ];
  if (humanInteresting) introParts.push(phraser.moveHumanInteresting());
  if (ideaText) introParts.push(phraser.sentence(ideaText));
  const introSpeech = introParts.filter(Boolean).join(' ');

  const scenes = [{
    id: 'played',
    resetFen: fenBefore,
    steps: [makeStep({
      probe: played,
      actor: 'mover',
      effect: playedEffect,
      speech: introSpeech,
      kind: 'played',
    })],
  }];

  if (bestSan && !isBest) {
    const bestProbe = legalMoveFromSan(fenBefore, bestSan);
    if (bestProbe) {
      const bestEffect = effectFor(bestProbe);
      const steps = [makeStep({
        probe: bestProbe,
        actor: 'mover',
        effect: bestEffect,
        speech: phraser.movePreferred({
          moveName: spokenMoveName(bestProbe.san),
          effect: bestEffect.text,
        }),
        kind: 'best',
      })];
      const line = beforeAnalysis?.lines?.[0];
      const replySan = Array.isArray(line?.pvSan) ? line.pvSan[1] : null;
      if (replySan) {
        const replyProbe = legalMoveFromSan(bestProbe.after, replySan);
        if (replyProbe) {
          const replyEffect = effectFor(replyProbe);
          steps.push(makeStep({
            probe: replyProbe,
            actor: 'opponent',
            effect: replyEffect,
            speech: phraser.moveOpponentReply({
              moveName: spokenMoveName(replyProbe.san),
              effect: replyEffect.text,
            }),
            kind: 'best-reply',
          }));
        }
      }
      scenes.push({ id: 'best', resetFen: fenBefore, steps });
    }
  }

  if (['mistake', 'blunder'].includes(qualityKey) && afterAnalysis) {
    const replySan = afterAnalysis.bestSan ?? afterAnalysis.lines?.[0]?.pvSan?.[0] ?? null;
    if (replySan) {
      const replyProbe = legalMoveFromSan(played.after, replySan);
      if (replyProbe) {
        const replyEffect = effectFor(replyProbe);
        scenes.push({
          id: 'punishment',
          resetFen: played.after,
          steps: [makeStep({
            probe: replyProbe,
            actor: 'opponent',
            effect: replyEffect,
            speech: phraser.movePunishment({
              moveName: spokenMoveName(replyProbe.san),
              effect: replyEffect.text,
            }),
            kind: 'punishment',
          })],
        });
      }
    }
  }

  const topLine = beforeAnalysis?.lines?.[0] ?? null;
  const topScore = topLine && Number.isFinite(topLine.scoreWhiteCp)
    ? scoreForColor(topLine.scoreWhiteCp, moverColor)
    : null;
  const skipped = new Set([normalizeSan(played.san)]);
  if (bestSan) skipped.add(normalizeSan(bestSan));
  let alternativeCount = 0;
  for (const line of (beforeAnalysis?.lines ?? []).slice(1)) {
    if (alternativeCount >= 2) break;
    const altSan = line?.pvSan?.[0];
    if (!altSan || skipped.has(normalizeSan(altSan))) continue;
    const altProbe = legalMoveFromSan(fenBefore, altSan);
    if (!altProbe) continue;
    const altScore = Number.isFinite(line.scoreWhiteCp)
      ? scoreForColor(line.scoreWhiteCp, moverColor)
      : topScore;
    const lossCp = topScore != null && altScore != null
      ? Math.max(0, Math.round(topScore - altScore))
      : 0;
    const altEffect = effectFor(altProbe);
    scenes.push({
      id: `alternative-${alternativeCount}`,
      resetFen: fenBefore,
      steps: [makeStep({
        probe: altProbe,
        actor: 'mover',
        effect: altEffect,
        speech: phraser.alternative({
          moveName: spokenMoveName(altProbe.san),
          lossCp,
        }),
        kind: 'alternative',
      })],
    });
    skipped.add(normalizeSan(altProbe.san));
    alternativeCount += 1;
  }

  const totalSteps = scenes.reduce((count, scene) => count + scene.steps.length, 0);
  return {
    startFen: fenBefore,
    playedFen: played.after,
    scenes,
    closingSpeech: phraser.moveClosing(),
    totalSteps,
    isBest,
    isBad,
    humanInteresting,
    qualityKey,
    cpLoss,
    context,
    playedSan: played.san,
    playedMoveName,
  };
}
