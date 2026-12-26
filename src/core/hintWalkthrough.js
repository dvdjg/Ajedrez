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
import { moveThreatAnalysis } from './narrationCues.js';
import { buildHintExplanation } from './hintExplanation.js';
import { spokenMoveName } from './tutorSpeech.js';

const MAX_MAIN_PLIES = 4;
const MAX_ALTERNATIVES = 2;
const MAX_KEY_REPLIES = 1;

function normalizeSan(san) {
  return String(san ?? '').replace(/[+#]+$/, '');
}

function flagsText(flags) {
  return Array.isArray(flags) ? flags.join('') : String(flags ?? '');
}

function legalMoveFromSan(fen, san) {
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
  const squares = chess.attackers(square, cell.color) ?? [];
  const defenders = squares
    .filter((defenderSquare) => defenderSquare !== square)
    .map((defenderSquare) => ({ ...chess.get(defenderSquare), square: defenderSquare }))
    .filter((defender) => defender?.square)
    .sort((a, b) => (PIECE_VALUES[b.type] ?? 0) - (PIECE_VALUES[a.type] ?? 0));
  return defenders[0] ?? null;
}

function describeMoveEffect({ move, san, fenBefore, fenAfter }) {
  const chessBefore = new Chess(fenBefore);
  const chessAfter = new Chess(fenAfter);
  const flags = flagsText(move.flags);
  const clauses = [];
  if (String(san).includes('#')) {
    return {
      text: t('game.hintWalkthroughEffectCheckmate'),
      threats: [],
      primaryThreat: null,
      defender: null,
    };
  }
  if (move.captured) {
    clauses.push(t('game.hintWalkthroughEffectCapture', {
      piece: piece(move.captured, 'acc'),
      square: move.to,
    }));
  }
  if (move.promotion) {
    clauses.push(t('game.hintWalkthroughEffectPromotion', {
      piece: piece(move.promotion, 'nom'),
      square: move.to,
    }));
  }
  if (flags.includes('k') || flags.includes('q')) {
    clauses.push(t('game.hintWalkthroughEffectCastle'));
  }
  if (chessBefore.inCheck() && !chessAfter.inCheck()) {
    clauses.push(t('game.hintWalkthroughEffectEscapeCheck'));
  } else if (String(san).includes('+')) {
    clauses.push(t('game.hintWalkthroughEffectCheck'));
  }
  if (!clauses.length) {
    const enemyColor = move.color === 'w' ? 'b' : 'w';
    const wasAttacked = (chessBefore.attackers(move.from, enemyColor) ?? []).length > 0;
    if (wasAttacked) {
      clauses.push(t('game.hintWalkthroughEffectLeavesAttack', {
        piece: piece(move.piece, 'acc'),
        square: move.from,
      }));
    }
  }
  const threatAnalysis = moveThreatAnalysis({
    move: { ...move, before: fenBefore, after: fenAfter },
    fenBefore,
    fenAfter,
  });
  const threats = (threatAnalysis.created ?? [])
    .filter((item) => item?.square && item.piece !== 'k')
    .sort((a, b) => (PIECE_VALUES[b.piece] ?? 0) - (PIECE_VALUES[a.piece] ?? 0));
  let defender = null;
  if (threats.length >= 2) {
    clauses.push(t('game.hintWalkthroughEffectDoubleThreat', {
      pieceA: piece(threats[0].piece, 'nom'),
      squareA: threats[0].square,
      pieceB: piece(threats[1].piece, 'nom'),
      squareB: threats[1].square,
    }));
  } else if (threats.length === 1) {
    clauses.push(t('game.hintWalkthroughEffectThreat', {
      piece: piece(threats[0].piece, 'nom'),
      square: threats[0].square,
    }));
  }
  if (!clauses.length) clauses.push(t('game.hintWalkthroughEffectPositional'));
  let text = clauses.join(t('game.hintWalkthroughJoin'));
  const primaryThreat = threats[0] ?? null;
  if (primaryThreat) {
    defender = defendersAfter(fenAfter, primaryThreat.square, primaryThreat.piece);
    if (defender) {
      text = t('game.hintWalkthroughWithDefense', {
        action: text,
        defender: piece(defender.type, 'nom'),
        square: defender.square,
      });
    }
  }
  return { text, threats, primaryThreat, defender };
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

function buildMainSteps({ analysis, fen, hint, moverColor }) {
  const top = analysis?.lines?.[0] ?? analysis?.top;
  let pvSan = Array.isArray(top?.pvSan) ? top.pvSan.filter(Boolean) : [];
  if (!pvSan.length || normalizeSan(pvSan[0]) !== normalizeSan(hint.san)) pvSan = [hint.san];
  const steps = [];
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
    });
    const speech = steps.length === 0
      ? t('game.hintSpeech', {
          move: hint.moveName,
          explanation: [hint.reason, hint.support].filter(Boolean).join(' '),
        })
      : actor === 'opponent'
        ? t('game.hintWalkthroughOpponent', { move: moveName, effect: effect.text })
        : t('game.hintWalkthroughFollow', { move: moveName, effect: effect.text });
    steps.push(makeStep({
      san: probe.san,
      move: probe.move,
      actor,
      fenBefore: probe.before,
      fenAfter: probe.after,
      effect,
      speech,
    }));
    if (probe.san.includes('#')) break;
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

function materialPointsLabel(points) {
  const value = Number.isInteger(points) ? String(points) : points.toFixed(1).replace('.', ',');
  return t(points === 1 ? 'game.hintWalkthroughMaterialOne' : 'game.hintWalkthroughMaterialMany', { count: value });
}

function buildExchangeSteps({ keyReply, responseFen, stillDefended, hint, moverColor, nextOpponentSan }) {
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
  const captureStep = makeStep({
    san: capture.san,
    move: capture,
    actor: 'opponent',
    fenBefore: captureBefore,
    fenAfter: captureFen,
    effect: captureEffect,
    speech: t('game.hintWalkthroughExchangeTry', {
      piece: piece(threat.piece, 'acc'),
      move: spokenMoveName(capture.san),
    }),
    kind: 'key-exchange-try',
  });
  const recaptureEffect = describeMoveEffect({
    move: recapture,
    san: recapture.san,
    fenBefore: recaptureBefore,
    fenAfter: recaptureFen,
  });
  const verdictKey = !nextOpponentSan
    ? 'game.hintWalkthroughExchangeVerdictUnknown'
    : normalizeSan(nextOpponentSan) === normalizeSan(capture.san)
      ? 'game.hintWalkthroughExchangeVerdictTakes'
      : 'game.hintWalkthroughExchangeVerdict';
  const verdict = t(verdictKey, {
    points: materialPointsLabel(balanceAfterExchange),
    move: hint?.moveName ?? '',
    piece: piece(threat.piece, 'acc'),
  });
  const queenNote = recapture.piece === 'q' && recapture.from === stillDefended.square
    ? t('game.hintWalkthroughExchangeQueen', { square: recapture.from })
    : '';
  const recaptureStep = makeStep({
    san: recapture.san,
    move: recapture,
    actor: 'mover',
    fenBefore: recaptureBefore,
    fenAfter: recaptureFen,
    effect: recaptureEffect,
    speech: [
      t('game.hintWalkthroughExchangeRecapture', { move: spokenMoveName(recapture.san) }),
      verdict,
      queenNote,
    ].filter(Boolean).join(' '),
    kind: 'key-exchange-recapture',
  });
  return [captureStep, recaptureStep];
}

function buildKeyBranch({ analysis, fen, hint, mainSteps, keyReplyAnalyses, moverColor }) {
  const replySan = mainSteps[1]?.san ?? analysis?.lines?.[0]?.pvSan?.[1] ?? null;
  const keyReply = findKeyReplies({ analysis, fen, excludeSan: replySan })[0];
  if (!keyReply) return null;
  const setup = mainSteps[0]
    ? { ...mainSteps[0], speech: '', caption: '', quiet: true, kind: 'key-setup' }
    : null;
  const keySpeech = t('game.hintWalkthroughKeyReply', {
    move: keyReply.moveName,
    effect: keyReply.effect,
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
  let replyAnalysis = null;
  if (keyReplyAnalyses instanceof Map) replyAnalysis = keyReplyAnalyses.get(keyReply.san) ?? null;
  else if (keyReplyAnalyses && typeof keyReplyAnalyses === 'object') replyAnalysis = keyReplyAnalyses[keyReply.san] ?? null;
  const replyScoreWhite = replyAnalysis?.scoreWhiteCp ?? replyAnalysis?.lines?.[0]?.scoreWhiteCp;
  if (!Number.isFinite(replyScoreWhite) || !Number.isFinite(hint?.moverCp)) return null;
  const replyScoreForMover = moverColor === 'w' ? replyScoreWhite : -replyScoreWhite;
  if (replyScoreForMover - hint.moverCp > 200) return null;
  const responseSan = replyAnalysis?.bestSan ?? replyAnalysis?.lines?.[0]?.pvSan?.[0] ?? null;
  const replyPv = replyAnalysis?.lines?.[0]?.pvSan ?? [];
  const nextOpponentSan = replyPv.length >= 2 ? replyPv[1] : null;
  if (responseSan) {
    const probe = legalMoveFromSan(keyReply.fenAfter, responseSan);
    if (probe) {
      const effect = describeMoveEffect({
        move: probe.move,
        san: probe.san,
        fenBefore: probe.before,
        fenAfter: probe.after,
      });
      const stillDefended = keyReply.primaryThreat
        ? defendersAfter(probe.after, keyReply.primaryThreat.square, keyReply.primaryThreat.piece)
        : null;
      const moveName = spokenMoveName(probe.san);
      const speech = stillDefended
        ? t('game.hintWalkthroughKeyStillDefended', {
            move: moveName,
            effect: effect.text,
            square: keyReply.primaryThreat.square,
            defender: piece(stillDefended.type, 'nom'),
            defSquare: stillDefended.square,
          })
        : t('game.hintWalkthroughKeyResponse', {
            move: moveName,
            effect: effect.text,
          });
      steps.push(makeStep({
        san: probe.san,
        move: probe.move,
        actor: 'mover',
        fenBefore: probe.before,
        fenAfter: probe.after,
        effect,
        speech,
        kind: 'key-response',
      }));
      steps.push(...buildExchangeSteps({
        keyReply,
        responseFen: probe.after,
        stillDefended,
        hint,
        moverColor,
        nextOpponentSan,
      }));
    }
  }
  return {
    intro: hint?.san ? t('game.hintWalkthroughKeyIntro', { move: hint.moveName }) : '',
    steps,
  };
}

function scoreForMover(scoreWhiteCp, color) {
  return color === 'w' ? scoreWhiteCp : -scoreWhiteCp;
}

function buildAlternativeSteps({ analysis, fen, hint, moverColor }) {
  const lines = Array.isArray(analysis?.lines) ? analysis.lines : [];
  const top = lines[0] ?? analysis?.top;
  if (!top || !Number.isFinite(top.scoreWhiteCp)) return [];
  const bestScore = scoreForMover(top.scoreWhiteCp, moverColor);
  const alternatives = [];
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
    const qualifier = lossCp <= 40
      ? t('game.hintWalkthroughQualifierClose')
      : lossCp <= 120
        ? t('game.hintWalkthroughQualifierSlightly')
        : lossCp <= 250
          ? t('game.hintWalkthroughQualifierClearly')
          : t('game.hintWalkthroughQualifierMuch');
    const moveName = spokenMoveName(probe.san);
    const speech = t('game.hintWalkthroughAlternative', { move: moveName, qualifier });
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
    });
  }
  return alternatives;
}

/**
 * Construye la secuencia completa de la explicación de la pista. `keyReplyAnalyses`
 * puede ser un Map o un objeto indexado por SAN de la respuesta incómoda.
 */
export function buildHintWalkthrough({ analysis, fen, hint = null, keyReplyAnalyses = null } = {}) {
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
  const mainSteps = buildMainSteps({ analysis, fen, hint: builtHint, moverColor });
  if (!mainSteps.length) return null;
  const keyBranch = buildKeyBranch({
    analysis,
    fen,
    hint: builtHint,
    mainSteps,
    keyReplyAnalyses,
    moverColor,
  });
  const alternatives = buildAlternativeSteps({ analysis, fen, hint: builtHint, moverColor });
  const totalSteps = mainSteps.length
    + (keyBranch ? keyBranch.steps.filter((step) => !step.quiet).length : 0)
    + alternatives.length;
  return {
    startFen: fen,
    hint: builtHint,
    mainSteps,
    keyBranch,
    alternatives,
    closingSpeech: t('game.hintWalkthroughClosing'),
    totalSteps,
  };
}

export { MAX_ALTERNATIVES, MAX_KEY_REPLIES, MAX_MAIN_PLIES };
