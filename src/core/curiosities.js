/**
 * @file src/core/curiosities.js
 * @summary Datos curiosos generales de ajedrez para mostrar de forma aleatoria y discreta en Inicio.
 * @requires ninguna.
 * @usedBy HomeView.
 */

export const CURIOSITIES = [
  {
    es: 'La Partida de la Ópera se jugó en 1858 en un palco del teatro italiano de París. Paul Morphy remató con un mate de torre mientras las piezas negras quedaban descolocadas en la octava fila.',
    en: 'The Opera Game was played in 1858 in a box at the Paris Italian Theatre. Paul Morphy finished with a rook mate while Black’s pieces were left stranded on the back rank.',
  },
  {
    es: 'El número de posiciones legales distintas de ajedrez supera los 10⁴⁰, pero solo una pequeña parte aparece en partidas reales. Por eso las bases de aperturas indexan por FEN y no por la secuencia de jugadas.',
    en: 'The number of distinct legal chess positions exceeds 10⁴⁰, yet only a tiny fraction appears in real games. That is why opening databases index by FEN rather than move sequence.',
  },
  {
    es: 'El enroque no siempre existió: durante siglos el rey y la torre se movían por separado. La forma actual, con el rey a dos casillas y la torre saltando a su lado, se consolidó en Europa entre los siglos XV y XVI.',
    en: 'Castling did not always exist: for centuries king and rook moved separately. The modern form, with the king moving two squares and the rook jumping beside it, took shape in Europe between the 15th and 16th centuries.',
  },
  {
    es: 'La dama moderna es una pieza relativamente reciente. En el ajedrez medieval era mucho más débil; a finales del siglo XV se le permitió moverse como torre y alfil, y su poder cambió por completo el juego.',
    en: 'The modern queen is relatively recent. In medieval chess it was much weaker; in the late 15th century it gained rook and bishop moves, changing the game completely.',
  },
  {
    es: 'La palabra «jaque mate» viene del persa «shah mat», que significa «el rey ha sido vencido» o «el rey está desamparado». El jaque procede de «shah», rey.',
    en: 'The phrase “checkmate” comes from the Persian “shah mat”, meaning “the king is defeated” or “the king is helpless”. “Check” comes from “shah”, king.',
  },
  {
    es: 'Bobby Fischer propuso en 1996 el ajedrez aleatorio para reducir la ventaja de la teoría memorizada. El nombre Chess960 se popularizó después y hoy se juega en torneos oficiales con las mismas reglas, salvo el enroque.',
    en: 'Bobby Fischer proposed random chess in 1996 to reduce the advantage of memorised theory. The name Chess960 became popular later, and it is now played in official tournaments with the same rules except castling.',
  },
  {
    es: 'Las tablas de Syzygy resuelven posiciones de hasta siete piezas de forma exacta, pero ocupan terabytes. Por eso en el navegador se consultan mediante API en línea en lugar de descargarlas completas.',
    en: 'Syzygy tablebases solve positions with up to seven pieces exactly, but they take terabytes. That is why browsers query them through an online API instead of downloading them in full.',
  },
  {
    es: 'El reloj de ajedrez no se generalizó hasta el siglo XIX. Antes se jugaba sin límite de tiempo y algunas partidas podían durar días; hoy el ritmo forma parte de la estrategia.',
    en: 'Chess clocks only became common in the 19th century. Before that games had no time limit and could last for days; today time control is part of the strategy.',
  },
  {
    es: 'La posición más larga posible sin repetir jugadas ni aplicar la regla de 50 movimientos tiene más de 5.000 jugadas teóricas. En la práctica, la regla de las 50 jugadas y la repetición triple acortan mucho las partidas.',
    en: 'The longest possible game without repeated positions or the fifty-move rule has over 5,000 theoretical moves. In practice, the fifty-move rule and threefold repetition make games much shorter.',
  },
  {
    es: 'El ajedrez llegó a Europa a través de Persia y el mundo islámico. El Libro de los juegos de Alfonso X el Sabio, de 1283, es una de las fuentes medievales más valiosas para conocer cómo se jugaba entonces.',
    en: 'Chess reached Europe through Persia and the Islamic world. Alfonso X’s Libro de los juegos, from 1283, is one of the most valuable medieval sources for how the game was played then.',
  },
];
