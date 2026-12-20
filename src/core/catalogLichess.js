/**
 * @file src/core/catalogLichess.js
 * @summary Partidas destacadas de Lichess para la categoría «Jugadas históricas» de Aprender.
 * @requires ninguna; los PGN/SAN se validan con chess.js en las pruebas.
 * @usedBy catalog.js.
 */

export const LICHESS_HISTORY_ITEMS = [
  {
    id: 'lichess-carlsen-ding-2023',
    gameId: 'cJsGI6A4',
    category: 'historicas',
    group: 'Partidas destacadas de Lichess',
    title: 'Carlsen–Ding: Londres en Wijk aan Zee',
    subtitle: 'Tata Steel Masters 2023 · 1/2-1/2',
    level: 'Avanzado',
    event: '85th Tata Steel Masters',
    result: '1/2-1/2',
    sourceUrl: 'https://lichess.org/game/cJsGI6A4',
    moves: 'd4 Nf6 Nf3 d5 Bf4 c5 e3 e6 c3 Bd6 Bb5+ Nc6 Bxc6+ bxc6 Bxd6 Qxd6 Qa4 O-O O-O cxd4 cxd4 c5 Rc1 c4 b3 Bd7 Qa5 cxb3 axb3 Rfb8 Nbd2 Rb5 Qc7 Ne8 Qxd6 Nxd6 Ne5 Be8 Nd3 a5 f3 Rb7 Ra2 Rba7 Kf2 a4 Rca1 Nc8 h4 Kf8 g4 axb3 Rxa7 Rxa7 Rxa7 Nxa7 Nxb3 Nb5 Nbc5 Ke7 Nf4 h6 g5 hxg5 hxg5 Nc7 Nh5 Kf8 Nf4 Ke7 Nh5 Kf8 Nf4',
    description: 'El Sistema Londres de Carlsen se enfrenta a la sólida preparación de Ding Liren. Tras los cambios centrales queda un final de caballos y peones donde las negras neutralizan cualquier intento de progreso blanco.',
  },
  {
    id: 'lichess-carlsen-nakamura-2025-dragon',
    gameId: 'fdEBFvQj',
    category: 'historicas',
    group: 'Partidas destacadas de Lichess',
    title: 'Carlsen–Nakamura: Dragón hiperacelerada',
    subtitle: 'Clutch Chess Champions 2025 · 1-0',
    level: 'Avanzado',
    event: 'Clutch Chess: Champions',
    result: '1-0',
    sourceUrl: 'https://lichess.org/game/fdEBFvQj',
    moves: 'e4 c5 Nf3 g6 d4 cxd4 Nxd4 Bg7 Nc3 Nc6 Be3 Nf6 Nxc6 bxc6 e5 Ng8 Bd4 Qc7 f4 Nh6 e6 f6 exd7+ Bxd7 Qf3 Rd8 Bc5 Be6 Bd3 O-O O-O Rfe8 Qe3 Bf7 Bxa7 Ng4 Qc5 f5 Bb6 Qb7 Bxd8 Rxd8 Ne2 Rd5 Qa3 Bxb2 Rab1 Rb5 Qa4 Bd4+ Qxd4 Rxb1 Nc3 Rb4 Qc5 Qb8 h3 Nf6 Qxe7 Nh5 Qe5 Qxe5 fxe5 Nf4 a4 Nxd3 cxd3 Rb3 Rc1 Ra3 Kf2 c5 Ke3 Be8 Nd5 Kf7 Rxc5 g5 a5 Bd7 g3 h5 h4 f4+ gxf4 gxh4 Rc7 Ke6 Ke4',
    description: 'Nakamura elige la Dragón hiperacelerada, pero Carlsen gana espacio con e5 y e6 y presiona la columna d. El peón extra y el peón pasado blanco acaban decidiendo el final.',
  },
  {
    id: 'lichess-nakamura-carlsen-2025-cuatro-caballos',
    gameId: 'bjSF8DMw',
    category: 'historicas',
    group: 'Partidas destacadas de Lichess',
    title: 'Nakamura–Carlsen: Cuatro Caballos',
    subtitle: 'Clutch Chess Champions 2025 · 1/2-1/2',
    level: 'Intermedio',
    event: 'Clutch Chess: Champions',
    result: '1/2-1/2',
    sourceUrl: 'https://lichess.org/game/bjSF8DMw',
    moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6 Nd5 d6 d4 Nxe4 Bb5 Bd7 Qe2 Nf6 Bg5 Be7 Bxf6 Bxf6 dxe5 Nxe5 Nxe5 dxe5 Bxd7+ Qxd7 Nxf6+ gxf6 Rd1 Qc6 O-O Rd8 Rxd8+ Kxd8 Rd1+ Ke7 Qd3 b6 h4 a5 Qa3+ Ke6 Qb3+ Ke7 Qa3+ Ke6 Qb3+ Ke7 Qa3+',
    description: 'La Variante Naroditsky de los Cuatro Caballos conduce a un centro abierto y a continuas simplificaciones. Ambos bandos aceptan las tablas tras una repetición de jaques con la dama.',
  },
  {
    id: 'lichess-carlsen-nakamura-2025-rapport',
    gameId: 'aRWPtH7a',
    category: 'historicas',
    group: 'Partidas destacadas de Lichess',
    title: 'Carlsen–Nakamura: Sistema Rapport-Jobava',
    subtitle: 'Clutch Chess Champions 2025 · 0-1',
    level: 'Avanzado',
    event: 'Clutch Chess: Champions',
    result: '0-1',
    sourceUrl: 'https://lichess.org/game/aRWPtH7a',
    moves: 'd4 Nf6 Nc3 d5 Bf4 a6 e3 h6 a3 e6 Nf3 c5 dxc5 Bxc5 Bd3 Nc6 e4 O-O O-O b5 e5 Nd7 Qd2 f6 exf6 Qxf6 Bg3 Nde5 Nxe5 Nxe5 Rae1 Nxd3 cxd3 Bd7 Be5 Qf5 d4 Be7 Re3 Bg5 f4 Be7 g4 Qf7 Qg2 a5 Ne2 b4 axb4 axb4 Ng3 Bf6 g5 hxg5 Bxf6 Qxf6 Re5 Bb5 Rd1 gxf4 Nh5 Qh6 Qf3 Be8 Kh1 Bg6 Qg4',
    description: 'Nakamura sorprende con el Sistema Rapport-Jobava y aprovecha el avance de peones blancos para abrir líneas contra el rey. Carlsen se queda sin coordinación y las negras sellan la victoria con la presión de sus piezas.',
  },
];
