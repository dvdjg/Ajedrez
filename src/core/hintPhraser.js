/**
 * @file src/core/hintPhraser.js
 * @summary Constructor de frases paramétricas para la explicación de pistas: morfología, conectores y realización.
 * @requires i18n (getLanguage y piece) y el lexicón de es/en.
 * @usedBy hintWalkthrough y pruebas de la explicación de pista.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { getLanguage, piece } from './i18n/index.js';

const LEXICON = {
  es: {
    femininePieces: new Set(['r', 'q']),
    decimal: ',',
    and: ' y ',
    comma: ', ',
    but: ', pero ',
    colon: ': ',
    period: '.',
    on: ' en ',
    by: ' por ',
    capture: 'captura',
    promote: 'corona',
    castle: 'enroca y resguarda al rey',
    escapeCheck: 'sale del jaque',
    check: 'da jaque',
    checkmate: 'da jaque mate',
    attack: 'ataca',
    leavesAttack: 'aparta {piece} de {square}, donde recibía un ataque',
    pinToKing: 'clava {piece} en {square} contra el rey',
    pinToQueen: 'clava {piece} en {square} contra la dama',
    passedPawn: 'crea un peón pasado en {square}',
    defendedClause: 'está {adj} por {defender} en {square}',
    asSeen: 'como ya vimos, {clause}',
    repeatIdea: 'Aquí se repite la misma idea que acabamos de ver: {effect}',
    defended: { m: 'defendido', f: 'defendida' },
    positional: 'es una mejora posicional de la línea principal',
    repeatHint: 'Retomamos la pista que te acabo de dar: {move}. {explanation}',
    moveIntro: 'Vamos a explicar la jugada {move}.',
    moveIntroLesson: 'Vamos a explicar la jugada {move} de esta lección.',
    moveIntroCatalog: 'Vamos a explicar la jugada {move} de este ejemplo.',
    moveIntroGame: 'Vamos a explicar la jugada {move} de la partida.',
    moveQualityBest: 'Stockfish la considera la mejor jugada.',
    moveQualityGood: 'Stockfish la considera una buena jugada.',
    moveQualityBook: 'Es una jugada de libro.',
    moveQualityBrilliant: 'Stockfish la marca como brillante.',
    moveQualityForced: 'Es la única jugada legal.',
    moveQualityInaccuracy: 'Stockfish la considera una imprecisión.',
    moveQualityMistake: 'Stockfish la considera un error.',
    moveQualityBlunder: 'Stockfish la considera un error grave.',
    moveLoss: 'Pierde alrededor de {points} puntos de evaluación.',
    moveHumanInteresting: 'No es la primera opción de Stockfish, pero es una jugada interesante para humanos.',
    movePreferred: 'Stockfish prefería {move}: {effect}.',
    moveOpponentReply: 'El rival responde {move}: {effect}.',
    movePunishment: 'Ahí está el problema: el rival responde {move}: {effect}.',
    moveClosing: 'Esa es la explicación de la jugada. Puedes volver a la posición cuando quieras.',
    opponent: 'Si el rival responde {move}: {effect}.',
    follow: 'Después, {move}: {effect}.',
    keyReply: 'Otra posibilidad es que el rival juegue {move}: {effect}.',
    keyReplyAssessClose: 'Stockfish la considera casi igual de buena.',
    keyReplyAssessSlight: 'Stockfish la considera algo inferior.',
    keyReplyAssessClearly: 'Stockfish la considera bastante inferior.',
    keyReplyAssessEqual: 'Stockfish la valora muy cerca de la principal.',
    keyResponse: 'Tú respondes {move}: {effect}.',
    keyStillDefended: 'Tú respondes {move}: {effect}. La pieza atacada en {square} sigue contando con la defensa de {defender} en {defSquare}.',
    threatAnswered: 'La amenaza sobre {piece} en {square} queda resuelta.',
    threatRemains: 'Aunque la amenaza sobre {piece} en {square} sigue ahí, Stockfish mantiene esta continuación como la mejor para ti.',
    lineOutcomeAdvantage: 'Con esta continuación, Stockfish confirma que sales claramente mejor.',
    lineOutcomeSlight: 'Con esta continuación, Stockfish confirma que sales con ventaja.',
    lineOutcomeEqual: 'Con esta continuación, Stockfish mantiene la igualdad.',
    lineOutcomeDifficult: 'Con esta continuación, Stockfish confirma que es la mejor forma de resistir.',
    exchangeTry: 'Si el rival insiste y toma {piece}: {move}.',
    exchangeRecapture: 'Tú recapturas: {move}.',
    noExchangeForPawn: 'No es que entregar la calidad compense el peón',
    noExchangeIsGoal: 'No es que entregar la calidad sea el objetivo de la jugada',
    alreadyAhead: 'tú ya estabas por delante',
    materialLead: 'aun después del cambio, conservas una ventaja material de {points}',
    thereforePrefers: 'Por eso Stockfish prefiere',
    stockfishPrefers: 'Stockfish prefiere',
    lineDoesNotTake: 'en su línea principal el rival no toma {piece}',
    althoughLineTakes: 'aunque en su línea principal el rival llega a tomar {piece}',
    ifTakesRecaptures: 'incluso si el rival toma {piece} y tú recapturas',
    tradeDoesNotTurn: 'el cambio no le da la vuelta a la partida',
    youKeepAdvantage: 'tú conservas la ventaja',
    youKeepAdvantageShort: 'mantienes la ventaja',
    althoughQueenLeaves: 'Aunque la dama salga de {square} para recapturar',
    materialOne: '1 punto',
    materialMany: '{count} puntos',
    qualifiers: {
      close: 'es casi igual de buena',
      slightly: 'es algo peor',
      clearly: 'es notablemente peor',
      much: 'es mucho peor',
    },
    alternative: 'Otra opción que Stockfish considera es {move}, aunque {qualifier}.',
    repeatAlternative: 'Volvemos a la alternativa que ya te mencioné: {move}, aunque {qualifier}.',
    repeatAlternativeOther: 'Volvemos a la otra alternativa que ya te mencioné: {move}, aunque {qualifier}.',
    alternativeReply: 'El rival respondería {move}.',
    alternativeReplyEffect: 'El rival respondería {move}: {effect}.',
    closing: 'Esa es la idea de la pista. Puedes volver a la posición cuando quieras.',
  },
  en: {
    femininePieces: new Set(),
    decimal: '.',
    and: ' and ',
    comma: ', ',
    but: ', but ',
    colon: ': ',
    period: '.',
    on: ' on ',
    by: ' by ',
    capture: 'captures',
    promote: 'promotes to',
    castle: 'castles and tucks the king away',
    escapeCheck: 'gets out of check',
    check: 'gives check',
    checkmate: 'gives checkmate',
    attack: 'attacks',
    leavesAttack: 'moves {piece} away from {square}, where it was under attack',
    pinToKing: 'pins {piece} on {square} to the king',
    pinToQueen: 'pins {piece} on {square} to the queen',
    passedPawn: 'creates a passed pawn on {square}',
    defendedClause: 'is {adj} by {defender} on {square}',
    asSeen: 'as we saw earlier, {clause}',
    repeatIdea: 'Here the same idea we just saw comes up again: {effect}',
    defended: { m: 'defended', f: 'defended' },
    positional: 'is a positional improvement in the main line',
    repeatHint: 'Back to the hint I just gave you: {move}. {explanation}',
    moveIntro: "Let's explain the move {move}.",
    moveIntroLesson: "Let's explain the move {move} in this lesson.",
    moveIntroCatalog: "Let's explain the move {move} in this example.",
    moveIntroGame: "Let's explain the move {move} from the game.",
    moveQualityBest: 'Stockfish considers it the best move.',
    moveQualityGood: 'Stockfish considers it a good move.',
    moveQualityBook: 'It is a book move.',
    moveQualityBrilliant: 'Stockfish marks it as brilliant.',
    moveQualityForced: 'It is the only legal move.',
    moveQualityInaccuracy: 'Stockfish considers it an inaccuracy.',
    moveQualityMistake: 'Stockfish considers it a mistake.',
    moveQualityBlunder: 'Stockfish considers it a blunder.',
    moveLoss: 'It loses about {points} points of evaluation.',
    moveHumanInteresting: 'It is not Stockfish’s first choice, but it is an interesting move for humans.',
    movePreferred: 'Stockfish preferred {move}: {effect}.',
    moveOpponentReply: 'The opponent replies {move}: {effect}.',
    movePunishment: 'There is the problem: the opponent replies {move}: {effect}.',
    moveClosing: 'That is the explanation of the move. You can return to the position whenever you want.',
    opponent: 'If the opponent replies {move}: {effect}.',
    follow: 'Then, {move}: {effect}.',
    keyReply: 'Another possibility is that the opponent plays {move}: {effect}.',
    keyReplyAssessClose: 'Stockfish rates it almost as good.',
    keyReplyAssessSlight: 'Stockfish rates it slightly inferior.',
    keyReplyAssessClearly: 'Stockfish rates it clearly inferior.',
    keyReplyAssessEqual: 'Stockfish rates it very close to the main line.',
    keyResponse: 'You reply {move}: {effect}.',
    keyStillDefended: 'You reply {move}: {effect}. The attacked piece on {square} is still defended by {defender} on {defSquare}.',
    threatAnswered: 'The threat against {piece} on {square} is answered.',
    threatRemains: 'Although the threat against {piece} on {square} remains, Stockfish still considers this continuation the best for you.',
    lineOutcomeAdvantage: 'With this continuation, Stockfish confirms that you come out clearly better.',
    lineOutcomeSlight: 'With this continuation, Stockfish confirms that you come out ahead.',
    lineOutcomeEqual: 'With this continuation, Stockfish keeps the position equal.',
    lineOutcomeDifficult: 'With this continuation, Stockfish confirms that this is the best way to hold on.',
    exchangeTry: 'If the opponent insists and takes {piece}: {move}.',
    exchangeRecapture: 'You recapture: {move}.',
    noExchangeForPawn: 'It is not that giving up the exchange makes up for the pawn',
    noExchangeIsGoal: 'It is not that giving up the exchange is the goal of the move',
    alreadyAhead: 'you were already ahead',
    materialLead: 'even after the trade, you still have a material lead of {points}',
    thereforePrefers: 'That is why Stockfish prefers',
    stockfishPrefers: 'Stockfish prefers',
    lineDoesNotTake: 'in its main line the opponent does not take {piece}',
    althoughLineTakes: 'even though in its main line the opponent does take {piece}',
    ifTakesRecaptures: 'even if the opponent takes {piece} and you recapture',
    tradeDoesNotTurn: 'the trade does not turn the game around',
    youKeepAdvantage: 'you keep the advantage',
    youKeepAdvantageShort: 'you keep the advantage',
    althoughQueenLeaves: 'Even though the queen leaves {square} to recapture',
    materialOne: '1 point',
    materialMany: '{count} points',
    qualifiers: {
      close: 'is almost as good',
      slightly: 'is slightly worse',
      clearly: 'is noticeably worse',
      much: 'is much worse',
    },
    alternative: 'Another option Stockfish considers is {move}, though it {qualifier}.',
    repeatAlternative: 'Back to the alternative I already mentioned: {move}, though it {qualifier}.',
    repeatAlternativeOther: 'Back to the other alternative I already mentioned: {move}, though it {qualifier}.',
    alternativeReply: 'The opponent would reply {move}.',
    alternativeReplyEffect: 'The opponent would reply {move}: {effect}.',
    closing: 'That is the idea behind the hint. You can return to the position whenever you want.',
  },
};

function fill(template, params = {}) {
  return String(template ?? '').replace(/\{(\w+)\}/g, (match, key) => (
    params[key] == null ? match : String(params[key])
  ));
}

/**
 * Construye las frases de la explicación de pista combinando hechos estructurados
 * (capturas, jaques, amenazas, defensas, balances) en lugar de mantener una frase
 * cerrada por cada posible combinación.
 */
export class HintPhraser {
  constructor(lang = getLanguage()) {
    this.lang = LEXICON[lang] ? lang : 'en';
    this.lex = LEXICON[this.lang];
  }

  fill(template, params = {}) {
    return fill(template, params);
  }

  joinList(items = []) {
    const list = items.filter(Boolean);
    if (list.length <= 1) return list.join('');
    if (list.length === 2) return `${list[0]}${this.lex.and}${list[1]}`;
    return `${list.slice(0, -1).join(this.lex.comma)}${this.lex.and}${list[list.length - 1]}`;
  }

  agree(adjectiveKey, pieceType) {
    const forms = this.lex[adjectiveKey];
    if (!forms) return '';
    return this.lex.femininePieces.has(pieceType) ? forms.f : forms.m;
  }

  numberLabel(points) {
    const value = Number.isInteger(points)
      ? String(points)
      : Number(points).toFixed(1).replace('.', this.lex.decimal);
    return this.fill(points === 1 ? this.lex.materialOne : this.lex.materialMany, { count: value });
  }

  effect(facts = [], options = {}) {
    if (!facts.length) return this.lex.positional;
    if (facts.some((fact) => fact.type === 'checkmate')) return this.lex.checkmate;
    const seenDefenders = options.seenDefenders;
    const clauses = [];
    let defense = '';
    for (const fact of facts) {
      if (fact.type === 'capture') {
        clauses.push(`${this.lex.capture} ${piece(fact.piece, 'acc')}${this.lex.on}${fact.square}`);
      } else if (fact.type === 'promotion') {
        clauses.push(`${this.lex.promote} ${piece(fact.piece, 'nom')}${this.lex.on}${fact.square}`);
      } else if (fact.type === 'castle') {
        clauses.push(this.lex.castle);
      } else if (fact.type === 'escapeCheck') {
        clauses.push(this.lex.escapeCheck);
      } else if (fact.type === 'check') {
        clauses.push(this.lex.check);
      } else if (fact.type === 'leavesAttack') {
        clauses.push(this.fill(this.lex.leavesAttack, {
          piece: piece(fact.piece, 'acc'),
          square: fact.square,
        }));
      } else if (fact.type === 'pin') {
        const template = fact.target === 'k' ? this.lex.pinToKing : this.lex.pinToQueen;
        clauses.push(this.fill(template, {
          piece: piece(fact.piece, 'acc'),
          square: fact.square,
        }));
      } else if (fact.type === 'passedPawn') {
        clauses.push(this.fill(this.lex.passedPawn, { square: fact.square }));
      } else if (fact.type === 'threats') {
        const targets = (fact.targets ?? []).filter((target) => target?.square && target?.piece);
        if (!targets.length) continue;
        const names = targets.map((target) => `${piece(target.piece, 'acc')}${this.lex.on}${target.square}`);
        clauses.push(`${this.lex.attack} ${this.joinList(names)}`);
        if (fact.defender && !defense) {
          const defended = this.fill(this.lex.defendedClause, {
            adj: this.agree('defended', targets[0].piece),
            defender: piece(fact.defender.type, 'nom'),
            square: fact.defender.square,
          });
          const key = `${fact.defender.type}:${fact.defender.square}`;
          defense = seenDefenders?.has(key)
            ? this.fill(this.lex.asSeen, { clause: defended })
            : defended;
          seenDefenders?.add(key);
        }
      } else if (fact.type === 'positional') {
        clauses.push(this.lex.positional);
      }
    }
    if (!clauses.length) return this.lex.positional;
    const action = this.joinList(clauses);
    return defense ? `${action}${this.lex.but}${defense}` : action;
  }

  repeatHint({ moveName, explanation }) {
    return this.fill(this.lex.repeatHint, { move: moveName, explanation });
  }

  repeatEffect(effect) {
    return this.fill(this.lex.repeatIdea, { effect });
  }

  sentence(text) {
    const value = String(text ?? '').trim();
    if (!value) return '';
    const capitalized = value.charAt(0).toUpperCase() + value.slice(1);
    return /[.!?…]$/.test(capitalized) ? capitalized : `${capitalized}${this.lex.period}`;
  }

  moveIntro({ moveName, context = 'analysis' } = {}) {
    const key = {
      lesson: 'moveIntroLesson',
      catalog: 'moveIntroCatalog',
      game: 'moveIntroGame',
    }[context] ?? 'moveIntro';
    return this.fill(this.lex[key] ?? this.lex.moveIntro, { move: moveName });
  }

  moveQuality({ key = 'good', lossCp = 0 } = {}) {
    const suffix = {
      best: 'Best',
      good: 'Good',
      book: 'Book',
      brilliant: 'Brilliant',
      forced: 'Forced',
      inaccuracy: 'Inaccuracy',
      mistake: 'Mistake',
      blunder: 'Blunder',
    }[key] ?? 'Good';
    const base = this.lex[`moveQuality${suffix}`] ?? this.lex.moveQualityGood;
    if (!['inaccuracy', 'mistake', 'blunder'].includes(key) || !(lossCp > 0)) return base;
    const points = (Number(lossCp) / 100).toFixed(1).replace('.', this.lex.decimal);
    return `${base} ${this.fill(this.lex.moveLoss, { points })}`;
  }

  moveHumanInteresting() {
    return this.lex.moveHumanInteresting;
  }

  movePreferred({ moveName, effect }) {
    return this.fill(this.lex.movePreferred, { move: moveName, effect });
  }

  moveOpponentReply({ moveName, effect }) {
    return this.fill(this.lex.moveOpponentReply, { move: moveName, effect });
  }

  movePunishment({ moveName, effect }) {
    return this.fill(this.lex.movePunishment, { move: moveName, effect });
  }

  moveClosing() {
    return this.lex.moveClosing;
  }

  stepMove({ actor, moveName, effect }) {
    const template = actor === 'opponent' ? this.lex.opponent : this.lex.follow;
    return this.fill(template, { move: moveName, effect });
  }

  keyReply({ moveName, effect, assessment = '' }) {
    const base = this.fill(this.lex.keyReply, { move: moveName, effect });
    return assessment ? `${base} ${assessment}` : base;
  }

  keyReplyAssessment(delta) {
    if (delta > 100) return this.lex.keyReplyAssessClearly;
    if (delta > 40) return this.lex.keyReplyAssessSlight;
    if (delta >= 0) return this.lex.keyReplyAssessClose;
    return this.lex.keyReplyAssessEqual;
  }

  keyResponse({ moveName, effect }) {
    return this.fill(this.lex.keyResponse, { move: moveName, effect });
  }

  keyStillDefended({ moveName, effect, square, defender, defSquare }) {
    return this.fill(this.lex.keyStillDefended, { move: moveName, effect, square, defender, defSquare });
  }

  threatAnswered({ pieceType, square }) {
    return this.fill(this.lex.threatAnswered, { piece: piece(pieceType, 'nom'), square });
  }

  threatRemains({ pieceType, square }) {
    return this.fill(this.lex.threatRemains, { piece: piece(pieceType, 'nom'), square });
  }

  lineOutcome({ moverCp = 0, mateIn = null } = {}) {
    if (Number.isFinite(mateIn)) {
      return mateIn > 0 ? this.lex.lineOutcomeAdvantage : this.lex.lineOutcomeDifficult;
    }
    if (moverCp >= 150) return this.lex.lineOutcomeAdvantage;
    if (moverCp >= 40) return this.lex.lineOutcomeSlight;
    if (moverCp > -40) return this.lex.lineOutcomeEqual;
    return this.lex.lineOutcomeDifficult;
  }

  exchangeTry({ pieceType, moveName }) {
    return this.fill(this.lex.exchangeTry, {
      piece: piece(pieceType, 'acc'),
      move: moveName,
    });
  }

  exchangeRecapture({ moveName }) {
    return this.fill(this.lex.exchangeRecapture, { move: moveName });
  }

  exchangeVerdict({ points, moveName, pieceType, pvTakes = 'unknown', queenFrom = null, compensatesPawn = false }) {
    const pieceNp = piece(pieceType, 'acc');
    const lead = this.fill(this.lex.materialLead, { points: this.numberLabel(points) });
    const premise = compensatesPawn ? this.lex.noExchangeForPawn : this.lex.noExchangeIsGoal;
    const opening = `${premise}${this.lex.colon}${this.lex.alreadyAhead}${this.lex.and}${lead}${this.lex.period}`;
    let sentence;
    if (pvTakes === 'yes') {
      sentence = this.fill(
        `${this.lex.stockfishPrefers} {move} ${this.lex.althoughLineTakes}${this.lex.colon}${this.lex.tradeDoesNotTurn}.`,
        { move: moveName, piece: pieceNp },
      );
    } else if (pvTakes === 'no') {
      const outcome = this.fill(this.lex.lineDoesNotTake, { piece: pieceNp });
      sentence = this.fill(
        `${this.lex.thereforePrefers} {move}${this.lex.colon}{outcome}${this.lex.and}${this.lex.youKeepAdvantage}.`,
        { move: moveName, outcome },
      );
    } else {
      const outcome = this.fill(this.lex.ifTakesRecaptures, { piece: pieceNp });
      sentence = this.fill(
        `${this.lex.thereforePrefers} {move}${this.lex.colon}{outcome}${this.lex.comma}${this.lex.youKeepAdvantageShort}.`,
        { move: moveName, outcome },
      );
    }
    let text = `${opening} ${sentence}`;
    if (queenFrom) {
      text += ` ${this.fill(this.lex.althoughQueenLeaves, { square: queenFrom })}${this.lex.comma}${this.lex.tradeDoesNotTurn}${this.lex.period}`;
    }
    return text;
  }

  alternativeReply({ moveName, effect = null }) {
    if (effect) return this.fill(this.lex.alternativeReplyEffect, { move: moveName, effect });
    return this.fill(this.lex.alternativeReply, { move: moveName });
  }

  alternative({ moveName, lossCp, replyName = null, repeat = false, other = false }) {
    const qualifier = lossCp <= 40
      ? this.lex.qualifiers.close
      : lossCp <= 120
        ? this.lex.qualifiers.slightly
        : lossCp <= 250
          ? this.lex.qualifiers.clearly
          : this.lex.qualifiers.much;
    const template = repeat
      ? (other ? this.lex.repeatAlternativeOther : this.lex.repeatAlternative)
      : this.lex.alternative;
    const base = this.fill(template, { move: moveName, qualifier });
    return replyName ? `${base} ${this.fill(this.lex.alternativeReply, { move: replyName })}` : base;
  }

  closing() {
    return this.lex.closing;
  }
}

export function hintPhraser(lang = getLanguage()) {
  return new HintPhraser(lang);
}
