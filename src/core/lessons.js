/**
 * @file src/core/lessons.js
 * @summary Lecciones guiadas en árbol: líneas principales, variantes, ideas y referencias.
 * @requires chess.js, aperturas y coach.
 * @usedBy LessonsView, lessonTraversal y pruebas de lecciones.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { detectOpening, openingDisplayName } from './openings.js';
import { getLanguage } from './i18n/index.js';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** Nodo de rama: jugada SAN, idea pedagógica y respuestas hijas. */
const b = (san, children = [], idea = null) => ({ san, children, idea });

/** Cadena lineal de jugadas; devuelve el array de hijos del primer movimiento. */
function ln(sans, idea = null) {
  let children = [];
  for (let index = sans.length - 1; index >= 0; index -= 1) {
    children = [b(sans[index], children, index === sans.length - 1 ? idea : null)];
  }
  return children;
}

/**
 * Lecciones: cada árbol empieza en la posición inicial y se recorre con las
 * jugadas legales del tablero. La primera rama de cada nodo es la línea principal;
 * el resto son alternativas teóricas o transposiciones.
 */
export const LESSONS = [
  {
    id: 'italian',
    kind: 'opening',
    sources: [
      { label: 'Lichess · Beginner Opening Repertoire', url: 'https://lichess.org/study/allfhhua/RzIjVXw1' },
      { label: 'Chess.com · Learn the Italian Game', url: 'https://www.chess.com/lessons/learn-the-italian-game' },
      { label: 'Chess.com · Opening principles', url: 'https://www.chess.com/article/view/learn-chess-opening-principles' },
    ],
    tree: [
      b('e4', [
        b('e5', [
          b('Nf3', [
            b('Nc6', [
              b('Bc4', [
                b('Bc5', [
                  b('c3', [
                    b('Nf6', [
                      b('d4', [
                        b('exd4', [
                          b('cxd4', [
                            b('Bb4+', [
                              b('Nc3', [
                                b('Nxe4', [
                                  b('O-O', [
                                    b('Bxc3', [b('d5', [], 'space')], 'activity'),
                                  ], 'kingSafety'),
                                ], 'tactics'),
                              ], 'develop'),
                            ], 'tactics'),
                          ], 'center'),
                        ], 'center'),
                      ], 'center'),
                      b('d3', ln(['d6', 'O-O', 'O-O', 'Re1', 'a6', 'Bb3', 'Ba7']), 'kingSafety'),
                    ], 'develop'),
                    b('Qe7', ln(['d4', 'd6', 'Bd3', 'Nf6', 'O-O', 'O-O']), 'center'),
                    b('d6', ln(['d4', 'exd4', 'cxd4', 'Bb6']), 'center'),
                  ], 'center'),
                  b('d3', ln(['Nf6', 'O-O', 'd6', 'c3', 'O-O']), 'kingSafety'),
                  b('b4', ln(['Bxb4', 'c3', 'Ba5', 'd4', 'exd4', 'O-O', 'd6', 'Bb3']), 'gambit'),
                ], 'develop'),
                b('Nf6', [
                  b('Ng5', ln(['d5', 'exd5', 'Na5', 'Bb5+', 'c6', 'dxc6', 'bxc6', 'Be2']), 'tactics'),
                  b('d3', ln(['Bc5', 'O-O', 'd6', 'c3', 'O-O']), 'kingSafety'),
                  b('Nc3', ln(['Nxe4', 'Nxe4', 'd5', 'Bd3', 'dxe4', 'Bxe4']), 'tactics'),
                ], 'tactics'),
                b('Be7', ln(['d4', 'exd4', 'Nxd4', 'Nf6', 'Nc3', 'O-O']), 'center'),
              ], 'develop'),
              b('Bb5', [
                b('a6', ln(['Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6', 'c3', 'O-O', 'h3', 'Na5', 'Bc2', 'c5']), 'develop'),
                b('Nf6', ln(['O-O', 'Nxe4', 'd4', 'Nd6', 'Bxc6', 'dxc6', 'dxe5']), 'kingSafety'),
                b('Bc5', ln(['c3', 'Nf6', 'd4', 'exd4', 'cxd4', 'Bb4+']), 'center'),
              ], 'develop'),
              b('d4', ln(['exd4', 'Nxd4', 'Nf6', 'Nc3', 'Bb4', 'Nxc6', 'bxc6', 'Bd3', 'd5']), 'center'),
              b('Nc3', ln(['Nf6', 'Bb5', 'Bb4', 'O-O', 'O-O']), 'develop'),
            ], 'develop'),
            b('Nf6', [
              b('Nxe5', ln(['d6', 'Nf3', 'Nxe4', 'd4', 'd5', 'Bd3', 'Be7']), 'center'),
              b('d4', ln(['exd4', 'e5', 'Ne4', 'Qxd4', 'Nc6']), 'center'),
              b('Nc3', ln(['Nc6', 'Bb5', 'Bb4', 'O-O', 'O-O']), 'develop'),
            ], 'center'),
            b('d6', ln(['d4', 'exd4', 'Nxd4', 'Nf6', 'Nc3', 'Be7', 'Be2', 'O-O']), 'center'),
            b('Nc6', ln(['Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7']), 'develop'),
          ], 'develop'),
        ], 'center'),
        b('c5', ln(['Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6']), 'transpose'),
        b('e6', ln(['d4', 'd5', 'Nc3', 'Bb4', 'e5', 'c5']), 'transpose'),
        b('d5', ln(['exd5', 'Qxd5', 'Nc3', 'Qa5', 'd4', 'Nf6', 'Nf3', 'c6']), 'tactics'),
      ], 'center'),
      b('d4', ln(['d5', 'c4', 'e6', 'Nc3', 'Nf6']), 'transpose'),
      b('Nf3', ln(['d5', 'd4', 'Nf6', 'c4', 'e6']), 'develop'),
      b('c4', ln(['e5', 'Nc3', 'Nf6', 'd3', 'Bb4']), 'transpose'),
    ],
  },
  {
    id: 'sicilian',
    kind: 'defense',
    sources: [
      { label: 'Chess.com · Learn the Sicilian Najdorf', url: 'https://www.chess.com/lessons/learn-the-sicilian-najdorf' },
      { label: 'Chess.com · Study plan: the opening', url: 'https://www.chess.com/article/view/study-plan-for-beginners-the-opening' },
      { label: 'Lichess · Opening explorer', url: 'https://lichess.org/opening' },
    ],
    tree: [
      b('e4', [
        b('c5', [
          b('Nf3', [
            b('d6', [
              b('d4', [
                b('cxd4', [
                  b('Nxd4', [
                    b('Nf6', [
                      b('Nc3', [
                        b('a6', [
                          b('Be3', ln(['e5', 'Nb3', 'Be6', 'f3', 'Be7', 'Qd2', 'O-O', 'O-O-O', 'Nbd7']), 'space'),
                          b('Bg5', ln(['e6', 'f4', 'Be7', 'Qf3', 'Qc7', 'O-O-O', 'Nbd7']), 'tactics'),
                          b('f3', ln(['e5', 'Nb3', 'Be6', 'Bd3', 'd5']), 'kingSafety'),
                          b('Be2', ln(['e5', 'Nb3', 'Be6', 'O-O', 'Nbd7']), 'kingSafety'),
                        ], 'space'),
                        b('g6', ln(['Be3', 'Bg7', 'f3', 'O-O', 'Qd2', 'Nc6', 'O-O-O', 'd5']), 'counterplay'),
                        b('Nbd7', ln(['Be2', 'e5', 'Nb3', 'Be7', 'O-O', 'O-O']), 'develop'),
                        b('e6', ln(['g4', 'h6', 'h4', 'Nc6', 'Rg1']), 'counterplay'),
                        b('Nc6', ln(['Bg5', 'e6', 'Qd2', 'Be7', 'O-O-O', 'O-O']), 'develop'),
                        b('Qb6', ln(['Nb3', 'Qc7', 'Be3', 'e6', 'f3', 'Be7']), 'activity'),
                      ], 'develop'),
                    ], 'develop'),
                    b('a6', ln(['Nc3', 'Nf6', 'Be3', 'e6', 'f3', 'b5']), 'space'),
                    b('g6', ln(['c4', 'Bg7', 'Nc3', 'Nf6', 'Be2', 'O-O']), 'counterplay'),
                  ], 'center'),
                  b('Qxd4', ln(['Nc6', 'Bb5', 'Bd7', 'Bxc6', 'Bxc6', 'Nc3', 'Nf6']), 'center'),
                ], 'center'),
                b('Nf6', ln(['Nc3', 'cxd4', 'Nxd4', 'a6']), 'develop'),
              ], 'center'),
              b('Bb5+', ln(['Bd7', 'Bxd7+', 'Qxd7', 'O-O', 'Nc6', 'c3', 'Nf6']), 'develop'),
              b('c3', ln(['Nf6', 'e5', 'Nd5', 'd4', 'cxd4', 'cxd4', 'Nc6', 'Nc3', 'e6', 'Bc4', 'Be7', 'O-O', 'O-O']), 'center'),
            ], 'center'),
            b('Nc6', ln(['d4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e5', 'Ndb5', 'd6']), 'develop'),
            b('e6', ln(['d4', 'cxd4', 'Nxd4', 'a6', 'Nc3', 'Qc7', 'Bd3', 'Nf6']), 'develop'),
            b('d5', ln(['exd5', 'Qxd5', 'Nc3', 'Qd8', 'd4', 'Nf6']), 'tactics'),
          ], 'develop'),
          b('c3', [
            b('Nf6', [
              b('e5', ln(['Nd5', 'd4', 'cxd4', 'cxd4', 'Nc6', 'Nc3', 'e6', 'Nf3', 'Be7', 'Bd3', 'O-O', 'O-O']), 'center'),
              b('d4', ln(['cxd4', 'Qxd4', 'Nc6', 'Qd3']), 'center'),
            ], 'center'),
            b('d5', ln(['exd5', 'Qxd5', 'd4', 'Nf6', 'Nf3', 'e6']), 'tactics'),
            b('Nc6', ln(['d4', 'cxd4', 'cxd4', 'd5', 'exd5', 'Qxd5', 'Nf3', 'Bg4', 'Be2']), 'center'),
          ], 'center'),
          b('Nc3', [
            b('Nc6', ln(['g3', 'g6', 'Bg2', 'Bg7', 'd3', 'd6', 'f4', 'e6']), 'kingSafety'),
            b('Nf6', ln(['g3', 'd5', 'exd5', 'Nxd5', 'Bg2', 'Nc6']), 'develop'),
          ], 'kingSafety'),
          b('d4', ln(['cxd4', 'Qxd4', 'Nc6', 'Qa4', 'Nf6', 'e5', 'Nd5', 'Bc4', 'Nb6']), 'tactics'),
          b('c4', ln(['Nf6', 'Nc3', 'e6', 'Nf3', 'd5']), 'transpose'),
        ], 'counterplay'),
        b('e5', ln(['Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7']), 'transpose'),
        b('e6', ln(['d4', 'd5', 'Nc3', 'Bb4', 'e5', 'c5']), 'transpose'),
        b('c6', ln(['d4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5']), 'transpose'),
        b('d5', ln(['exd5', 'Qxd5', 'Nc3', 'Qa5', 'd4', 'Nf6']), 'tactics'),
      ], 'center'),
      b('d4', ln(['d5', 'c4', 'e6', 'Nc3', 'Nf6']), 'transpose'),
      b('Nf3', ln(['d5', 'd4', 'Nf6', 'c4', 'e6']), 'develop'),
    ],
  },
  {
    id: 'queens-gambit',
    kind: 'gambit',
    sources: [
      { label: 'Chess.com · Learn the Queen’s Gambit Declined', url: 'https://www.chess.com/lessons/learn-the-queens-gambit-declined' },
      { label: 'Chess.com · Learn the Queen’s Gambit Accepted', url: 'https://www.chess.com/lessons/learn-the-queens-gambit-accepted' },
      { label: 'Lichess · Beginner Opening Repertoire', url: 'https://lichess.org/study/allfhhua/RzIjVXw1' },
    ],
    tree: [
      b('d4', [
        b('d5', [
          b('c4', [
            b('e6', [
              b('Nc3', [
                b('Nf6', [
                  b('Bg5', [
                    b('Be7', [
                      b('e3', [
                        b('O-O', [
                          b('Nf3', [
                            b('h6', [
                              b('Bh4', [
                                b('b6', ln(['cxd5', 'Nxd5', 'Bxe7', 'Qxe7', 'Nxd5', 'exd5', 'Rc1', 'Be6']), 'structure'),
                                b('Ne4', ln(['Bxe7', 'Qxe7', 'Nxe4', 'dxe4', 'Nd2', 'f5', 'f3']), 'center'),
                                b('Nbd7', ln(['Rc1', 'c6', 'Bd3', 'dxc4', 'Bxc4', 'Nd5']), 'structure'),
                                b('c6', ln(['Rc1', 'dxc4', 'Bxc4', 'Nd5']), 'structure'),
                                b('a6', ln(['Rc1', 'c6', 'Bd3', 'dxc4', 'Bxc4']), 'structure'),
                              ], 'develop'),
                            ], 'kingSafety'),
                            b('c6', ln(['Rc1', 'dxc4', 'Bxc4', 'Nd5']), 'structure'),
                            b('a6', ln(['Rc1', 'c6', 'Bd3', 'dxc4', 'Bxc4']), 'structure'),
                          ], 'develop'),
                        ], 'kingSafety'),
                        b('c6', ln(['Bd3', 'Nbd7', 'Nf3', 'dxc4', 'Bxc4']), 'structure'),
                        b('c5', ln(['Nf3', 'Nc6', 'dxc5', 'Qa5']), 'tactics'),
                      ], 'develop'),
                      b('cxd5', ln(['exd5', 'e3', 'O-O', 'Bd3', 'c5']), 'structure'),
                    ], 'kingSafety'),
                    b('Nbd7', ln(['e3', 'c6', 'Nf3', 'Qa5', 'Bxf6', 'Nxf6']), 'tactics'),
                    b('h6', ln(['Bh4', 'Be7', 'e3', 'O-O', 'Nf3', 'b6']), 'kingSafety'),
                  ], 'develop'),
                ], 'develop'),
                b('c6', ln(['Nf3', 'Nf6', 'Bg5', 'dxc4', 'a4', 'Bb4', 'e3', 'c5']), 'structure'),
                b('dxc4', ln(['e4', 'Nf6', 'Bxc4', 'Bb4', 'Bg5', 'h6']), 'gambit'),
              ], 'develop'),
              b('Nf3', [
                b('Nf6', ln(['e3', 'Be7', 'Bd3', 'O-O', 'O-O', 'c5']), 'kingSafety'),
                b('c5', ln(['cxd5', 'exd5', 'g3', 'Nc6', 'Bg2', 'Nf6']), 'structure'),
              ], 'develop'),
              b('Bg5', ln(['Be7', 'e3', 'Nf6', 'Nf3', 'O-O', 'Nc3']), 'develop'),
              b('cxd5', ln(['exd5', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O']), 'structure'),
            ], 'develop'),
            b('dxc4', [
              b('e3', ln(['e6', 'Bxc4', 'c5', 'Nf3', 'Nc6', 'O-O', 'a6', 'Qe2', 'b5']), 'center'),
              b('Nf3', ln(['Nf6', 'e3', 'e6', 'Bxc4', 'c5', 'O-O', 'a6']), 'develop'),
              b('e4', ln(['Nf6', 'e5', 'Nd5', 'Bxc4', 'Nc6']), 'space'),
            ], 'gambit'),
            b('c6', ln(['Nf3', 'Nf6', 'Nc3', 'dxc4', 'a4', 'Bf5', 'e3', 'e6', 'Bxc4', 'Bb4', 'O-O']), 'structure'),
            b('e5', ln(['dxe5', 'd4', 'Nf3', 'Nc6', 'g3', 'Bf5']), 'tactics'),
            b('Nf6', ln(['cxd5', 'Nxd5', 'e4', 'Nf6', 'Nc3', 'e5']), 'center'),
          ], 'center'),
          b('Bf4', ln(['Nf6', 'e3', 'c5', 'c3', 'Nc6', 'Nf3', 'Qb6']), 'develop'),
          b('Nf3', ln(['Nf6', 'Bf4', 'e6', 'e3', 'c5']), 'develop'),
          b('c3', ln(['Nf6', 'Nf3', 'e6', 'Bf4', 'c5']), 'structure'),
        ], 'develop'),
        b('Nf6', ln(['c4', 'e6', 'Nc3', 'Bb4', 'e3', 'O-O', 'Bd3', 'd5']), 'transpose'),
        b('e6', ln(['c4', 'Nf6', 'Nc3', 'Bb4', 'e3', 'O-O']), 'transpose'),
        b('f5', ln(['g3', 'Nf6', 'Bg2', 'g6', 'Nf3', 'Bg7']), 'kingSafety'),
      ], 'center'),
      b('c4', ln(['e5', 'Nc3', 'Nf6', 'd3', 'Bb4', 'Bd2', 'Bxc3']), 'transpose'),
      b('Nf3', ln(['Nf6', 'c4', 'e6', 'Nc3', 'd5', 'd4']), 'develop'),
      b('e4', ln(['e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']), 'transpose'),
    ],
  },
  {
    id: 'kings-gambit',
    kind: 'gambit',
    sources: [
      { label: 'Chess.com · Learn the King’s Gambit', url: 'https://www.chess.com/lessons/learn-the-kings-gambit' },
      { label: 'Lichess · Lessons on the Opening', url: 'https://lichess.org/video/edOdgdY1obc' },
      { label: 'FIDE · Laws of Chess', url: 'https://handbook.fide.com/chapter/E012023' },
    ],
    tree: [
      b('e4', [
        b('e5', [
          b('f4', [
            b('exf4', [
              b('Nf3', [
                b('g5', [
                  b('h4', [
                    b('g4', [
                      b('Ne5', [
                        b('Nf6', [
                          b('d4', [
                            b('d6', [
                              b('Nd3', [
                                b('Nxe4', [
                                  b('Bxf4', ln(['Qe7', 'Be2', 'Bg7', 'c3', 'Nc6', 'O-O']), 'kingSafety'),
                                ], 'tactics'),
                              ], 'develop'),
                            ], 'develop'),
                          ], 'center'),
                        ], 'develop'),
                      ], 'tactics'),
                    ], 'tactics'),
                    b('Bg7', ln(['d4', 'd6', 'Nc3', 'Nf6', 'Bxf4']), 'center'),
                    b('h6', ln(['Ne5', 'Nf6', 'd4', 'd6', 'Nd3', 'Nxe4']), 'tactics'),
                    b('Nf6', ln(['Nc3', 'Nc6', 'd4', 'd6']), 'develop'),
                  ], 'tactics'),
                  b('Ne5', ln(['Nf6', 'd4', 'd6', 'Nd3', 'Nxe4']), 'develop'),
                ], 'counterplay'),
                b('d6', ln(['d4', 'Nf6', 'Bc4', 'Be7', 'O-O', 'O-O']), 'center'),
                b('Nf6', ln(['e5', 'Nh5', 'd4', 'd6', 'Be2', 'g5']), 'space'),
                b('Be7', ln(['Bc4', 'Nf6', 'Nc3', 'Nc6']), 'develop'),
                b('d5', ln(['exd5', 'Nf6', 'Bb5+', 'c6', 'dxc6', 'bxc6']), 'tactics'),
              ], 'develop'),
              b('Bc4', ln(['Nf6', 'Nc3', 'c6', 'Qf3', 'd5', 'Nxd5']), 'tactics'),
              b('d4', ln(['Qh4+', 'Ke2', 'd5', 'exd5', 'Bd6', 'Nf3', 'Qe7+', 'Kf2']), 'tactics'),
            ], 'gambit'),
            b('Bc5', [
              b('Nf3', [
                b('d6', [
                  b('Nc3', [
                    b('Nf6', [
                      b('Bc4', [
                        b('Nc6', [
                          b('d3', ln(['Bg4', 'h3', 'Bxf3', 'Qxf3', 'Nd4']), 'develop'),
                        ], 'develop'),
                      ], 'develop'),
                    ], 'develop'),
                  ], 'develop'),
                ], 'develop'),
                b('Nf6', ln(['Nc3', 'Nc6', 'Bc4', 'd6', 'd3', 'Bg4']), 'develop'),
                b('d5', ln(['exd5', 'e4', 'd3', 'Nf6', 'dxe4', 'Nxe4']), 'tactics'),
              ], 'develop'),
              b('Nc3', ln(['Nf6', 'Nf3', 'd6', 'd3', 'Nc6', 'Be2']), 'develop'),
              b('c3', ln(['Nf6', 'd4', 'exd4', 'cxd4', 'Bb4+']), 'center'),
            ], 'gambit'),
            b('d5', ln(['exd5', 'e4', 'd3', 'Nf6', 'dxe4', 'Nxe4', 'Nf3', 'Bc5']), 'tactics'),
            b('Qh4+', ln(['g3', 'Qe7', 'Nf3', 'exf4', 'Bc4', 'fxg3', 'O-O', 'gxh2+', 'Kh1']), 'tactics'),
            b('Bc5', ln(['Nf3', 'd6', 'Nc3', 'Nf6', 'Bc4', 'Nc6']), 'develop'),
          ], 'gambit'),
          b('Nf3', [
            b('Nc6', ln(['Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6', 'O-O']), 'develop'),
            b('Nf6', ln(['Nxe5', 'd6', 'Nf3', 'Nxe4', 'd4', 'd5']), 'center'),
            b('d6', ln(['d4', 'exd4', 'Nxd4', 'Nf6', 'Nc3', 'Be7']), 'center'),
          ], 'develop'),
          b('Bc4', ln(['Nf6', 'd3', 'Nc6', 'Nf3', 'Bc5', 'c3', 'd6']), 'develop'),
          b('Nc3', ln(['Nf6', 'f4', 'd5', 'fxe5', 'Nxe4', 'Nf3', 'Be7']), 'develop'),
        ], 'center'),
        b('c5', ln(['Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6']), 'transpose'),
        b('e6', ln(['d4', 'd5', 'Nc3', 'Bb4', 'e5', 'c5']), 'transpose'),
        b('c6', ln(['d4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5']), 'transpose'),
      ], 'center'),
      b('d4', ln(['d5', 'c4', 'e6', 'Nc3', 'Nf6']), 'transpose'),
      b('f4', ln(['d5', 'Nf3', 'Nf6', 'e3', 'g6']), 'gambit'),
      b('Nf3', ln(['d5', 'd4', 'Nf6', 'c4', 'e6']), 'develop'),
    ],
  },
];

export function getLesson(id) {
  return LESSONS.find((lesson) => lesson.id === id) ?? LESSONS[0];
}

/** Línea principal: primera hija de cada nodo hasta que no haya más. */
export function getMainLine(lesson) {
  const line = [];
  let branches = lesson.tree;
  while (branches?.length) {
    const branch = branches[0];
    line.push(branch.san);
    branches = branch.children;
  }
  return line;
}

/** Nombre localizado de la línea principal, tomado del libro de aperturas. */
export function lessonTitle(lesson, language = getLanguage()) {
  const chess = new Chess(lesson.startFen ?? START_FEN);
  for (const san of getMainLine(lesson)) chess.move(san);
  const opening = detectOpening(chess.history());
  return opening ? openingDisplayName(opening, language) : getMainLine(lesson).slice(0, 3).join(' ');
}

/** Busca una rama hija por SAN (tolera sufijos de jaque/mate). */
export function findBranch(branches, san) {
  if (!branches?.length) return null;
  const clean = (value) => String(value).replace(/[+#]/, '').replace(/0/g, 'O');
  return branches.find((branch) => clean(branch.san) === clean(san)) ?? null;
}

export function moveLabel(san, color, ply) {
  const number = Math.floor(ply / 2) + 1;
  return `${number}${color === 'w' ? '.' : '...'} ${san}`;
}

/** Recorre el árbol y lanza un error si alguna jugada SAN no es legal en su posición. */
export function validateLessonTree(lesson) {
  const walk = (branches, fen, path) => {
    for (const branch of branches) {
      const chess = new Chess(fen);
      let moved;
      try {
        moved = chess.move(branch.san);
      } catch {
        moved = null;
      }
      if (!moved) throw new Error(`${lesson.id}: jugada ilegal ${branch.san} tras ${path.join(' ')}`);
      const nextPath = [...path, branch.san];
      if (branch.children?.length) walk(branch.children, chess.fen(), nextPath);
    }
  };
  walk(lesson.tree, lesson.startFen ?? START_FEN, []);
  return true;
}
