/**
 * @file src/core/hintWalkthrough.js
 * @summary Construye la explicación narrada de una pista: línea principal, respuesta incómoda y alternativas.
 * @requires chess.js, i18n, narrationCues, hintExplanation y tutorSpeech.
 * @usedBy GameView y pruebas de la explicación de pista.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { piece, t } from './i18n/index.js';
import { PIECE_VALUES } from './util.js';
import { legalAttackers, legalDefenders, moveThreatAnalysis, pinAnalysis } from './narrationCues.js';
import { detectPassedPawns } from './endgames.js';
import { buildHintExplanation } from './hintExplanation.js';
import { hintPhraser } from './hintPhraser.js';
import { spokenMoveName } from './tutorSpeech.js';

const MAX_MAIN_PLIES = 7;
const MAX_ALTERNATIVES = 2;
const MAX_KEY_REPLIES = 1;

function normalizeSan(san) {
  return String(san ?? '').replace(/[+#]+$/, '');
}

function flagsText(flags) {
  return Array.isArray(flags) ? flags.join('') : String(flags ?? '');
}

function pendingThreats(fen, color) {
  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    return [];
  }
  const enemy = color === 'w' ? 'b' : 'w';
  const threats = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== color || cell.type === 'k') continue;
      const attackers = legalAttackers(chess, cell.square, enemy);
      if (!attackers.length) continue;
      const defenders = legalDefenders(chess, cell.square, color);
      const cheapest = Math.min(...attackers.map((square) => PIECE_VALUES[chess.get(square)?.type] ?? 99));
      const value = PIECE_VALUES[cell.type] ?? 0;
      if (!defenders.length || cheapest < value) threats.push({ square: cell.square, piece: cell.type });
    }
  }
  return threats.sort((a, b) => (PIECE_VALUES[b.piece] ?? 0) - (PIECE_VALUES[a.piece] ?? 0) || a.square.localeCompare(b.square));
}

export function legalMoveFromSan(fen, san) {
  if (!fen || !san) return null;
  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }
  const before = chess.fen();
  let move;
  try {
    move = chess.move(san);
  } catch {
    return null;
  }
  if (!move) return null;
  const after = chess.fen();
  return {
    move,
    san: move.san,
    before,
    after,
    chessAfter: chess,
  };
}

function defendersAfter(fenAfter, square, pieceType) {
  let chess;
  try {
    chess = new Chess(fenAfter);
  } catch {
    return null;
  }
  const cell = chess.get(square);
  if (!cell || cell.type !== pieceType) return null;
  const squares = legalDefenders(chess, square, cell.color);
  const defenders = squares
    .filter((defenderSquare) => defenderSquare !== square)
    .map((defenderSquare) => ({ ...chess.get(defenderSquare), square: defenderSquare }))
    .filter((defender) => defender?.square)
    .sort((a, b) => (PIECE_VALUES[b.type] ?? 0) - (PIECE_VALUES[a.type] ?? 0));
  return defenders[0] ?? null;
}

export function describeMoveEffect({ move, san, fenBefore, fenAfter, seenDefenders = null }) {
  const chessBefore = new Chess(fenBefore);
  const chessAfter = new Chess(fenAfter);
  const flags = flagsText(move.flags);
  const facts = [];
  if (String(san).includes('#')) {
    return {
      text: hintPhraser().effect([{ type: 'checkmate' }]),
      facts: [],
      threats: [],
      primaryThreat: null,
      defender: null,
    };
  }
  if (move.captured) facts.push({ type: 'capture', piece: move.captured, square: move.to });
  if (move.promotion) facts.push({ type: 'promotion', piece: move.promotion, square: move.to });
  if (flags.includes('k') || flags.includes('q')) facts.push({ type: 'castle' });
  if (chessBefore.inCheck() && !chessAfter.inCheck()) facts.push({ type: 'escapeCheck' });
  else if (String(san).includes('+')) facts.push({ type: 'check' });
  if (!facts.length) {
    const enemyColor = move.color === 'w' ? 'b' : 'w';
    const wasAttacked = legalAttackers(chessBefore, move.from, enemyColor).length > 0;
    if (wasAttacked) facts.push({ type: 'leavesAttack', piece: move.piece, square: move.from });
  }
  const threatAnalysis = moveThreatAnalysis({
    move: { ...move, before: fenBefore, after: fenAfter },
    fenBefore,
    fenAfter,
  });
  const threats = (threatAnalysis.created ?? [])
    .filter((item) => item?.square && item.piece !== 'k')
    .sort((a, b) => (PIECE_VALUES[b.piece] ?? 0) - (PIECE_VALUES[a.piece] ?? 0));
  const primaryThreat = threats[0] ?? null;
  const defender = primaryThreat
    ? defendersAfter(fenAfter, primaryThreat.square, primaryThreat.piece)
    : null;
  const pin = pinAnalysis({
    move: { ...move, before: fenBefore, after: fenAfter },
    fenBefore,
    fenAfter,
  }).created[0];
  if (pin) {
    facts.push({
      type: 'pin',
      piece: pin.piece,
      square: pin.square,
      target: pin.target,
    });
  }
  if (move.piece === 'p' && detectPassedPawns(chessAfter)[move.color].includes(move.to)) {
    facts.push({ type: 'passedPawn', square: move.to });
  }
  if (threats.length) facts.push({ type: 'threats', targets: threats, defender });
  if (!facts.length) facts.push({ type: 'positional' });
  return {
    text: hintPhraser().effect(facts, { seenDefenders }),
    facts,
    threats,
    primaryThreat,
    defender,
  };
}

function makeStep({ san, move, actor, fenBefore, fenAfter, effect, speech, kind = 'main', quiet = false }) {
  return {
    san,
    move: {
      from: move.from,
      to: move.to,
      piece: move.piece,
      ...(move.promotion ? { promotion: move.promotion } : {}),
    },
    moveName: spokenMoveName(san),
    actor,
    fenBefore,
    fenAfter,
    effect: effect?.text ?? '',
    speech: speech ?? '',
    caption: speech ?? '',
    check: String(san).includes('+') || String(san).includes('#'),
    kind,
    quiet,
  };
}

/**
 * Busca respuestas del rival que justifican revisar la pista: jaques, capturas
 * valiosas o ataques a piezas mayores que no sean la respuesta principal de la PV.
 */
export function findKeyReplies({ analysis, fen, excludeSan = null, limit = MAX_KEY_REPLIES } = {}) {
  if (!analysis?.bestMove || !fen) return [];
  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    return [];
  }
  const best = analysis.bestMove;
  let appliedBest;
  try {
    appliedBest = chess.move({
      from: best.from,
      to: best.to,
      promotion: best.promotion,
    });
  } catch {
    return [];
  }
  if (!appliedBest) return [];
  const baseFen = chess.fen();
  const replies = chess.moves({ verbose: true });
  const candidates = [];
  for (const reply of replies) {
    if (excludeSan && normalizeSan(reply.san) === normalizeSan(excludeSan)) continue;
    const probe = legalMoveFromSan(baseFen, reply.san);
    if (!probe) continue;
    const effect = describeMoveEffect({
      move: probe.move,
      san: probe.san,
      fenBefore: baseFen,
      fenAfter: probe.after,
    });
    const check = probe.san.includes('+') || probe.san.includes('#');
    const threatValue = Math.max(0, ...effect.threats.map((item) => PIECE_VALUES[item.piece] ?? 0));
    let score = 0;
    if (check) score += 70;
    if (threatValue >= 5) score += 50 + threatValue;
    else if (threatValue >= 3) score += 25 + threatValue;
    if (probe.move.captured) score += PIECE_VALUES[probe.move.captured] ?? 0;
    if (score < 50) continue;
    candidates.push({
      score,
      san: probe.san,
      move: {
        from: probe.move.from,
        to: probe.move.to,
        piece: probe.move.piece,
        ...(probe.move.promotion ? { promotion: probe.move.promotion } : {}),
      },
      moveName: spokenMoveName(probe.san),
      actor: 'opponent',
      fenBefore: baseFen,
      fenAfter: probe.after,
      effect: effect.text,
      threats: effect.threats,
      primaryThreat: effect.primaryThreat,
      defender: effect.defender,
      check,
    });
  }
  candidates.sort((a, b) => b.score - a.score);
  const seen = new Set();
  const unique = [];
  for (const candidate of candidates) {
    const key = `${candidate.move.from}${candidate.move.to}${candidate.move.promotion ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(candidate);
    if (unique.length >= limit) break;
  }
  return unique;
}

function buildMainSteps({ analysis, fen, hint, moverColor, seenDefenders, repeatIntro = false }) {
  const top = analysis?.lines?.[0] ?? analysis?.top;
  let pvSan = Array.isArray(top?.pvSan) ? top.pvSan.filter(Boolean) : [];
  if (!pvSan.length || normalizeSan(pvSan[0]) !== normalizeSan(hint.san)) pvSan = [hint.san];
  const steps = [];
  let lastOpponentStep = null;
  for (const san of pvSan.slice(0, MAX_MAIN_PLIES)) {
    const currentFen = steps.at(-1)?.fenAfter ?? fen;
    const probe = legalMoveFromSan(currentFen, san);
    if (!probe) break;
    const moveName = spokenMoveName(probe.san);
    const actor = probe.move.color === moverColor ? 'mover' : 'opponent';
    const effect = describeMoveEffect({
      move: probe.move,
      san: probe.san,
      fenBefore: probe.before,
      fenAfter: probe.after,
      seenDefenders,
    });
    const explanation = [hint.reason, hint.support].filter(Boolean).join(' ');
    let speech = steps.length === 0
      ? (repeatIntro
          ? hintPhraser().repeatHint({ moveName: hint.moveName, explanation })
          : t('game.hintSpeech', { move: hint.moveName, explanation }))
      : hintPhraser().stepMove({ actor, moveName, effect: effect.text });
    if (actor === 'mover' && lastOpponentStep) {
      const beforeDanger = pendingThreats(lastOpponentStep.fenAfter, moverColor);
      const afterDanger = pendingThreats(probe.after, moverColor);
      const resolved = beforeDanger.find((item) => !afterDanger.some((other) => other.square === item.square));
      const movedAway = effect.facts.some((fact) => fact.type === 'leavesAttack');
      if (resolved && !movedAway) {
        speech = `${speech} ${hintPhraser().threatAnswered({ pieceType: resolved.piece, square: resolved.square })}`.trim();
      }
    }
    const step = makeStep({
      san: probe.san,
      move: probe.move,
      actor,
      fenBefore: probe.before,
      fenAfter: probe.after,
      effect,
      speech,
    });
    steps.push(step);
    if (probe.san.includes('#')) break;
    if (actor === 'opponent') {
      lastOpponentStep = step;
    } else if (steps.length >= 3 && !pendingThreats(probe.after, moverColor).length) {
      break;
    }
  }
  while (steps.length > 1 && steps.at(-1).actor === 'opponent' && !steps.at(-1).san.includes('#')) {
    steps.pop();
  }
  const finalStep = steps.at(-1);
  if (finalStep && !finalStep.san.includes('#')) {
    const remaining = pendingThreats(finalStep.fenAfter, moverColor);
    const phraser = hintPhraser();
    const parts = [];
    if (remaining.length) {
      parts.push(phraser.threatRemains({ pieceType: remaining[0].piece, square: remaining[0].square }));
    }
    parts.push(phraser.lineOutcome({ moverCp: hint.moverCp, mateIn: hint.mateIn }));
    finalStep.speech = `${finalStep.speech} ${parts.join(' ')}`.trim();
    finalStep.caption = finalStep.speech;
  }
  return steps;
}

function materialForFen(fen, color) {
  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    return 0;
  }
  let balance = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.type === 'k') continue;
      const value = PIECE_VALUES[cell.type] ?? 0;
      balance += cell.color === color ? value : -value;
    }
  }
  return balance;
}

function buildExchangeSteps({ keyReply, responseFen, stillDefended, hint, moverColor, nextOpponentSan, bestCaptured }) {
  const threat = keyReply.primaryThreat;
  if (!threat || threat.piece !== 'r' || !['n', 'b'].includes(keyReply.move.piece)) return [];
  const attackerValue = PIECE_VALUES[keyReply.move.piece] ?? 0;
  const threatValue = PIECE_VALUES[threat.piece] ?? 0;
  if (!stillDefended || attackerValue >= threatValue) return [];
  let chess;
  try {
    chess = new Chess(responseFen);
  } catch {
    return [];
  }
  const attacker = chess.get(keyReply.move.to);
  if (!attacker || attacker.type !== keyReply.move.piece) return [];
  const captureBefore = chess.fen();
  let capture;
  try {
    capture = chess.move({ from: keyReply.move.to, to: threat.square });
  } catch {
    return [];
  }
  if (!capture) return [];
  const captureFen = chess.fen();
  const recaptures = chess.moves({ verbose: true })
    .filter((move) => move.to === threat.square && move.captured);
  const recaptureOption = recaptures.find((move) => move.from === stillDefended.square) ?? recaptures[0];
  if (!recaptureOption) return [];
  const recaptureBefore = chess.fen();
  let recapture;
  try {
    recapture = chess.move({
      from: recaptureOption.from,
      to: recaptureOption.to,
      promotion: recaptureOption.promotion,
    });
  } catch {
    return [];
  }
  if (!recapture) return [];
  const recaptureFen = chess.fen();
  const balanceAfterExchange = materialForFen(responseFen, moverColor) + attackerValue - threatValue;
  if (balanceAfterExchange <= 0) return [];
  const captureEffect = describeMoveEffect({
    move: capture,
    san: capture.san,
    fenBefore: captureBefore,
    fenAfter: captureFen,
  });
  const phraser = hintPhraser();
  const captureStep = makeStep({
    san: capture.san,
    move: capture,
    actor: 'opponent',
    fenBefore: captureBefore,
    fenAfter: captureFen,
    effect: captureEffect,
    speech: phraser.exchangeTry({
      pieceType: threat.piece,
      moveName: spokenMoveName(capture.san),
    }),
    kind: 'key-exchange-try',
  });
  const recaptureEffect = describeMoveEffect({
    move: recapture,
    san: recapture.san,
    fenBefore: recaptureBefore,
    fenAfter: recaptureFen,
  });
  const pvTakes = !nextOpponentSan
    ? 'unknown'
    : normalizeSan(nextOpponentSan) === normalizeSan(capture.san)
      ? 'yes'
      : 'no';
  const verdict = phraser.exchangeVerdict({
    points: balanceAfterExchange,
    moveName: hint?.moveName ?? '',
    pieceType: threat.piece,
    pvTakes,
    queenFrom: recapture.piece === 'q' && recapture.from === stillDefended.square
      ? recapture.from
      : null,
    compensatesPawn: bestCaptured === 'p',
  });
  const recaptureStep = makeStep({
    san: recapture.san,
    move: recapture,
    actor: 'mover',
    fenBefore: recaptureBefore,
    fenAfter: recaptureFen,
    effect: recaptureEffect,
    speech: [
      phraser.exchangeRecapture({ moveName: spokenMoveName(recapture.san) }),
      verdict,
    ].join(' '),
    kind: 'key-exchange-recapture',
  });
  return [captureStep, recaptureStep];
}

function buildKeyBranch({ analysis, fen, hint, mainSteps, keyReplyAnalyses, moverColor, seenDefenders }) {
  const replySan = mainSteps[1]?.san ?? analysis?.lines?.[0]?.pvSan?.[1] ?? null;
  const keyReply = findKeyReplies({ analysis, fen, excludeSan: replySan })[0];
  if (!keyReply) return null;
  const setup = mainSteps[0]
    ? { ...mainSteps[0], speech: '', caption: '', quiet: true, kind: 'key-setup' }
    : null;
  let replyAnalysis = null;
  if (keyReplyAnalyses instanceof Map) replyAnalysis = keyReplyAnalyses.get(keyReply.san) ?? null;
  else if (keyReplyAnalyses && typeof keyReplyAnalyses === 'object') replyAnalysis = keyReplyAnalyses[keyReply.san] ?? null;
  const replyScoreWhite = replyAnalysis?.scoreWhiteCp ?? replyAnalysis?.lines?.[0]?.scoreWhiteCp;
  if (!Number.isFinite(replyScoreWhite) || !Number.isFinite(hint?.moverCp)) return null;
  const replyScoreForMover = moverColor === 'w' ? replyScoreWhite : -replyScoreWhite;
  const replyDelta = replyScoreForMover - hint.moverCp;
  if (replyDelta > 200 || replyDelta < -80) return null;
  const keyProbe = legalMoveFromSan(keyReply.fenBefore, keyReply.san);
  if (keyProbe) {
    const keyEffect = describeMoveEffect({
      move: keyProbe.move,
      san: keyProbe.san,
      fenBefore: keyProbe.before,
      fenAfter: keyProbe.after,
      seenDefenders,
    });
    keyReply.effect = keyEffect.text;
  }
  const phraser = hintPhraser();
  const keySpeech = phraser.keyReply({
    moveName: keyReply.moveName,
    effect: keyReply.effect,
    assessment: phraser.keyReplyAssessment(replyDelta),
  });
  const keyStep = makeStep({
    san: keyReply.san,
    move: keyReply.move,
    actor: 'opponent',
    fenBefore: keyReply.fenBefore,
    fenAfter: keyReply.fenAfter,
    effect: { text: keyReply.effect },
    speech: keySpeech,
    kind: 'key-reply',
  });
  const steps = [...(setup ? [setup] : []), keyStep];
  const responseSan = replyAnalysis?.bestSan ?? replyAnalysis?.lines?.[0]?.pvSan?.[0] ?? null;
  const replyPv = replyAnalysis?.lines?.[0]?.pvSan ?? [];
  const nextOpponentSan = replyPv.length >= 2 ? replyPv[1] : null;
  let responseStep = null;
  if (responseSan) {
    const probe = legalMoveFromSan(keyReply.fenAfter, responseSan);
    if (probe) {
      const effect = describeMoveEffect({
        move: probe.move,
        san: probe.san,
        fenBefore: probe.before,
        fenAfter: probe.after,
        seenDefenders,
      });
      const stillDefended = keyReply.primaryThreat
        ? defendersAfter(probe.after, keyReply.primaryThreat.square, keyReply.primaryThreat.piece)
        : null;
      const moveName = spokenMoveName(probe.san);
      const speech = stillDefended
        ? hintPhraser().keyStillDefended({
            moveName,
            effect: effect.text,
            square: keyReply.primaryThreat.square,
            defender: piece(stillDefended.type, 'nom'),
            defSquare: stillDefended.square,
          })
        : hintPhraser().keyResponse({
            moveName,
            effect: effect.text,
          });
      responseStep = makeStep({
        san: probe.san,
        move: probe.move,
        actor: 'mover',
        fenBefore: probe.before,
        fenAfter: probe.after,
        effect,
        speech,
        kind: 'key-response',
      });
      steps.push(responseStep);
      const bestProbe = legalMoveFromSan(mainSteps[0]?.fenBefore, mainSteps[0]?.san);
      const exchangeSteps = buildExchangeSteps({
        keyReply,
        responseFen: probe.after,
        stillDefended,
        hint,
        moverColor,
        nextOpponentSan,
        bestCaptured: bestProbe?.move?.captured ?? null,
      });
      steps.push(...exchangeSteps);
      if (!exchangeSteps.length && responseStep && Number.isFinite(replyScoreForMover)) {
        const outcome = hintPhraser().lineOutcome({ moverCp: replyScoreForMover });
        responseStep.speech = `${responseStep.speech} ${outcome}`.trim();
        responseStep.caption = responseStep.speech;
      }
    }
  }
  return { steps };
}

function scoreForMover(scoreWhiteCp, color) {
  return color === 'w' ? scoreWhiteCp : -scoreWhiteCp;
}

function buildAlternativeSteps({ analysis, fen, hint, moverColor, seenDefenders, mentionedAlternatives }) {
  const lines = Array.isArray(analysis?.lines) ? analysis.lines : [];
  const top = lines[0] ?? analysis?.top;
  if (!top || !Number.isFinite(top.scoreWhiteCp)) return [];
  const bestScore = scoreForMover(top.scoreWhiteCp, moverColor);
  const alternatives = [];
  let repeatedCount = 0;
  for (const line of lines.slice(1)) {
    if (alternatives.length >= MAX_ALTERNATIVES) break;
    const san = line?.pvSan?.[0];
    if (!san || normalizeSan(san) === normalizeSan(hint.san)) continue;
    const probe = legalMoveFromSan(fen, san);
    if (!probe) continue;
    const altScore = Number.isFinite(line.scoreWhiteCp)
      ? scoreForMover(line.scoreWhiteCp, moverColor)
      : bestScore;
    const lossCp = Math.max(0, Math.round(bestScore - altScore));
    const moveName = spokenMoveName(probe.san);
    const phraser = hintPhraser();
    const repeated = Boolean(mentionedAlternatives?.has(normalizeSan(probe.san)));
    const other = repeated && repeatedCount > 0;
    if (repeated) repeatedCount += 1;
    const speech = phraser.alternative({ moveName, lossCp, repeat: repeated, other });
    let replyStep = null;
    const replySan = line?.pvSan?.[1];
    if (replySan) {
      const replyProbe = legalMoveFromSan(probe.after, replySan);
      if (replyProbe) {
        const replyEffect = describeMoveEffect({
          move: replyProbe.move,
          san: replyProbe.san,
          fenBefore: replyProbe.before,
          fenAfter: replyProbe.after,
          seenDefenders,
        });
        replyStep = makeStep({
          san: replyProbe.san,
          move: replyProbe.move,
          actor: 'opponent',
          fenBefore: replyProbe.before,
          fenAfter: replyProbe.after,
          effect: replyEffect,
          speech: phraser.alternativeReply({
            moveName: spokenMoveName(replyProbe.san),
            effect: replyEffect.facts.some((fact) => fact.type !== 'positional') ? replyEffect.text : null,
          }),
          kind: 'alternative-reply',
        });
      }
    }
    alternatives.push({
      ...makeStep({
        san: probe.san,
        move: probe.move,
        actor: 'mover',
        fenBefore: probe.before,
        fenAfter: probe.after,
        effect: { text: '' },
        speech,
        kind: 'alternative',
      }),
      lossCp,
      moveName,
      replyStep,
    });
  }
  return alternatives;
}

/**
 * Construye la secuencia completa de la explicación de la pista. `keyReplyAnalyses`
 * puede ser un Map o un objeto indexado por SAN de la respuesta incómoda.
 */
export function buildHintWalkthrough({ analysis, fen, hint = null, keyReplyAnalyses = null, repeatIntro = false, mentionedAlternatives = null } = {}) {
  if (!analysis?.bestMove || !fen) return null;
  const builtHint = hint ?? buildHintExplanation({ analysis, fen });
  if (!builtHint) return null;
  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }
  const moverColor = chess.turn();
  const seenDefenders = new Set();
  const mainSteps = buildMainSteps({
    analysis,
    fen,
    hint: builtHint,
    moverColor,
    seenDefenders,
    repeatIntro,
  });
  if (!mainSteps.length) return null;
  const keyBranch = buildKeyBranch({
    analysis,
    fen,
    hint: builtHint,
    mainSteps,
    keyReplyAnalyses,
    moverColor,
    seenDefenders,
  });
  const previouslyMentioned = new Set(
    [...(mentionedAlternatives ?? [])].map((san) => normalizeSan(san)).filter(Boolean),
  );
  const alternatives = buildAlternativeSteps({
    analysis,
    fen,
    hint: builtHint,
    moverColor,
    seenDefenders,
    mentionedAlternatives: previouslyMentioned,
  });
  const totalSteps = mainSteps.length
    + (keyBranch ? keyBranch.steps.filter((step) => !step.quiet).length : 0)
    + alternatives.reduce((count, alternative) => count + 1 + (alternative.replyStep ? 1 : 0), 0);
  return {
    startFen: fen,
    hint: builtHint,
    mainSteps,
    keyBranch,
    alternatives,
    closingSpeech: hintPhraser().closing(),
    totalSteps,
  };
}

export { MAX_ALTERNATIVES, MAX_KEY_REPLIES, MAX_MAIN_PLIES };
