/**
 * @file src/core/openings.js
 * @summary Catálogo de aperturas, índice por FEN, detección por SAN y nombres localizados.
 * @requires chess.js e i18n.
 * @usedBy Game, GameView, AnalysisView, coach.js y motor de juego.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { Chess } from '../../vendor/chessjs/chess.js';
import { t } from './i18n/index.js';

export const OPENINGS = [
  { eco: 'C20', name: 'Apertura de peón rey', moves: 'e4 e5', idea: 'El peón de rey ocupa el centro y abre líneas para la dama y el alfil.' },
  { eco: 'C23', name: 'Apertura del alfil', moves: 'e4 e5 Bc4', idea: 'El alfil apunta a f7, el punto más débil del campo negro, y prepara un desarrollo rápido.' },
  { eco: 'C24', name: 'Apertura del alfil, defensa Berlín', moves: 'e4 e5 Bc4 Nf6', idea: 'Las negras atacan e4 y obligan a las blancas a decidir cómo defender el centro.' },
  { eco: 'C25', name: 'Apertura Vienesa', moves: 'e4 e5 Nc3', idea: 'Controla d5 y prepara f4, buscando un ataque rápido en el flanco de rey.' },
  { eco: 'C29', name: 'Gambito Vienés', moves: 'e4 e5 Nc3 Nf6 f4', idea: 'Ofrece un peón para abrir la columna f y lanzar las piezas contra el rey.' },
  { eco: 'C30', name: 'Gambito de Rey', moves: 'e4 e5 f4', idea: 'Entrega un peón para desviar el peón de e5 y abrir la columna f. Juego romántico y agudo.' },
  { eco: 'C33', name: 'Gambito de Rey aceptado', moves: 'e4 e5 f4 exf4', idea: 'Las negras aceptan el peón; las blancas ganan tiempo y espacio en el flanco de rey.' },
  { eco: 'C31', name: 'Gambito Falkbeer', moves: 'e4 e5 f4 d5', idea: 'Las negras contraatacan en el centro en lugar de aceptar el peón.' },
  { eco: 'C21', name: 'Gambito Danés', moves: 'e4 e5 d4 exd4 c3', idea: 'Sacrifica uno o dos peones por diagonales abiertas y un desarrollo muy rápido.' },
  { eco: 'C22', name: 'Partida del centro', moves: 'e4 e5 d4 exd4 Qxd4', idea: 'La dama recupera el peón central, aunque puede convertirse en objetivo de desarrollo.' },
  { eco: 'C42', name: 'Defensa Petrov', moves: 'e4 e5 Nf3 Nf6', idea: 'Las negras contraatacan e4 simétricamente en lugar de defender e5.' },
  { eco: 'C42', name: 'Defensa Petrov, variante clásica', moves: 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4', idea: 'Ambos bandos recuperan el peón; las piezas activas y el centro importan más que el material.' },
  { eco: 'C41', name: 'Defensa Philidor', moves: 'e4 e5 Nf3 d6', idea: 'Una defensa sólida y flexible; cede algo de espacio pero prepara ...Nf6 y ...Nbd7.' },
  { eco: 'C41', name: 'Philidor, variante Hanham', moves: 'e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7', idea: 'Las negras construyen una fortaleza y buscan liberar el juego con ...exd4 o ...c6.' },
  { eco: 'C47', name: 'Apertura de los Cuatro Caballos', moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6', idea: 'Desarrollo simétrico y armonioso; la partida suele decidirse por detalles estratégicos.' },
  { eco: 'C44', name: 'Apertura Escocesa', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4', idea: 'Las blancas abren el centro de inmediato para obtener piezas activas.' },
  { eco: 'C45', name: 'Escocesa, variante Mieses', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7', idea: 'Las negras aceptan peones dobles a cambio de actividad y presión sobre e5.' },
  { eco: 'C50', name: 'Apertura Italiana', moves: 'e4 e5 Nf3 Nc6 Bc4', idea: 'Desarrollo natural y presión sobre f7. Una de las aperturas más instructivas para empezar.' },
  { eco: 'C50', name: 'Giuoco Piano', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5', idea: 'Ambos bandos desarrollan con calma y luchan por el centro; ideal para aprender planes.' },
  { eco: 'C50', name: 'Giuoco Pianissimo', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6 c3', idea: 'Juego lento y posicional: las blancas preparan d4 sin precipitarse.' },
  { eco: 'C55', name: 'Defensa de los Dos Caballos', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6', idea: 'Las negras aceptan un juego agudo y calculado, con presión sobre e4.' },
  { eco: 'C57', name: 'Ataque Fried Liver', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+', idea: 'Un sacrificio de caballo clásico para arrastrar al rey negro al centro.' },
  { eco: 'C57', name: 'Contragambito Traxler', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 Bc5', idea: 'Las negras ignoran la amenaza y contraatacan f2 con ideas tácticas muy afiladas.' },
  { eco: 'C60', name: 'Apertura Española', moves: 'e4 e5 Nf3 Nc6 Bb5', idea: 'Presiona el caballo de c6 y lucha por d4 y e4. Estratégica, flexible y muy rica.' },
  { eco: 'C65', name: 'Española Berlinesa', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6', idea: 'Las negras aceptan un final más cómodo a cambio de ceder la pareja de alfiles.' },
  { eco: 'C68', name: 'Española, variante del cambio', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6', idea: 'Las blancas cambian alfil por caballo; las negras obtienen la pareja de alfiles y peones dobles.' },
  { eco: 'C84', name: 'Española cerrada', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O', idea: 'El esquema clásico: las blancas preparan d4 y las negras buscan ...d5 o ...c5.' },
  { eco: 'C89', name: 'Ataque Marshall', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5', idea: 'Las negras entregan un peón por un ataque directo contra el rey blanco.' },
  { eco: 'B20', name: 'Defensa Siciliana', moves: 'e4 c5', idea: 'La respuesta más combativa: cambia un peón de flanco por el central y busca contrajuego en la columna c.' },
  { eco: 'B22', name: 'Siciliana Alapin', moves: 'e4 c5 c3', idea: 'Las blancas preparan d4 con apoyo de peón y buscan un centro sólido sin entrar en líneas teóricas.' },
  { eco: 'B23', name: 'Siciliana cerrada', moves: 'e4 c5 Nc3', idea: 'Evita las variantes abiertas y prepara un ataque lento con g3, Bg2 y f4.' },
  { eco: 'B23', name: 'Siciliana, ataque Grand Prix', moves: 'e4 c5 Nc3 Nc6 f4', idea: 'Las blancas lanzan los peones del flanco de rey antes de desarrollar las piezas.' },
  { eco: 'B21', name: 'Gambito Smith-Morra', moves: 'e4 c5 d4 cxd4 c3', idea: 'Un peón por desarrollo rápido y columnas abiertas; muy peligroso en partidas rápidas.' },
  { eco: 'B27', name: 'Siciliana Dragón', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', idea: 'El alfil de g7 domina la diagonal larga; las negras atacan en el flanco de dama.' },
  { eco: 'B90', name: 'Siciliana Najdorf', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', idea: 'Flexible y agresiva: controla b5 y prepara ...e5 o ...e6 según convenga.' },
  { eco: 'B90', name: 'Najdorf, ataque inglés', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3', idea: 'Las blancas enrocan largo y atacan con peones en el flanco de rey.' },
  { eco: 'B80', name: 'Siciliana Scheveningen', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6', idea: 'Formación flexible y resistente; las negras buscan ...a6 y ...b5 para atacar en el flanco de dama.' },
  { eco: 'B56', name: 'Siciliana clásica', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Bb5', idea: 'Desarrollo clásico con presión sobre c6 y control del centro.' },
  { eco: 'B33', name: 'Siciliana Sveshnikov', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5', idea: 'Las negras aceptan un agujero en d5 a cambio de actividad y espacio central.' },
  { eco: 'B30', name: 'Siciliana Rossolimo', moves: 'e4 c5 Nf3 Nc6 Bb5', idea: 'Evita la teoría principal y juega contra el caballo de c6 con presión posicional.' },
  { eco: 'B31', name: 'Siciliana, ataque Canal', moves: 'e4 c5 Nf3 d6 Bb5+', idea: 'Un jaque incómodo que obliga a las negras a bloquear y puede descoordinar su desarrollo.' },
  { eco: 'B40', name: 'Defensa Francesa', moves: 'e4 e6', idea: 'Sólida y estratégica; las negras desafían el centro con ...d5, aunque el alfil de c8 puede quedar pasivo.' },
  { eco: 'C02', name: 'Francesa, variante del avance', moves: 'e4 e6 d4 d5 e5', idea: 'Las blancas ganan espacio y atacan el flanco de rey; las negras presionan la cadena de peones con ...c5.' },
  { eco: 'C03', name: 'Francesa Tarrasch', moves: 'e4 e6 d4 d5 Nd2', idea: 'El caballo evita bloquear el peón c y prepara c3 para sostener el centro.' },
  { eco: 'C11', name: 'Francesa clásica', moves: 'e4 e6 d4 d5 Nc3 Nf6', idea: 'Desarrollo natural y lucha por e4; la estructura de peones define los planes.' },
  { eco: 'C15', name: 'Francesa Winawer', moves: 'e4 e6 d4 d5 Nc3 Bb4', idea: 'El alfil presiona c3 y e4; una de las variantes más agudas y estratégicas del ajedrez.' },
  { eco: 'C01', name: 'Francesa, variante del cambio', moves: 'e4 e6 d4 d5 exd5 exd5', idea: 'La estructura simétrica simplifica el juego y deja la partida en manos de la técnica.' },
  { eco: 'B10', name: 'Defensa Caro-Kann', moves: 'e4 c6', idea: 'Prepara ...d5 sin cerrar el alfil de c8. Sólida, resistente y muy difícil de romper.' },
  { eco: 'B12', name: 'Caro-Kann, variante del avance', moves: 'e4 c6 d4 d5 e5', idea: 'Las blancas ganan espacio; las negras atacan la cadena con ...c5 y desarrollan el alfil por f5.' },
  { eco: 'B13', name: 'Caro-Kann, ataque Panov', moves: 'e4 c6 d4 d5 exd5 cxd5 c4', idea: 'Las blancas cambian peones para abrir líneas y jugar con peones aislados activos.' },
  { eco: 'B18', name: 'Caro-Kann clásica', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5', idea: 'Las negras desarrollan el alfil pasivo por f5 antes de cerrarlo con ...e6.' },
  { eco: 'B01', name: 'Defensa Escandinava', moves: 'e4 d5', idea: 'Las negras cambian un peón central y desarrollan la dama rápidamente, aunque deben cuidar su tiempo.' },
  { eco: 'B01', name: 'Defensa Escandinava', moves: 'e4 d5 exd5 Qxd5', idea: 'Las negras cambian un peón central y desarrollan la dama rápidamente, aunque deben cuidar su tiempo.' },
  { eco: 'B01', name: 'Escandinava, variante moderna', moves: 'e4 d5 exd5 Nf6', idea: 'El caballo ataca d5 y evita exponer la dama en el centro.' },
  { eco: 'B02', name: 'Defensa Alekhine', moves: 'e4 Nf6', idea: 'Provoca avances de peones para atacarlos después desde los flancos.' },
  { eco: 'B02', name: 'Alekhine, ataque de los cuatro peones', moves: 'e4 Nf6 e5 Nd5 d4 d6 c4 Nb6 f4', idea: 'Las blancas construyen un centro enorme; las negras intentan minarlo con ...dxe5 y ...c5.' },
  { eco: 'B07', name: 'Defensa Pirc', moves: 'e4 d6', idea: 'Las negras ceden el centro para atacarlo después con piezas y peones de flanco.' },
  { eco: 'B07', name: 'Defensa Pirc', moves: 'e4 d6 d4 Nf6 Nc3 g6', idea: 'Las negras ceden el centro para atacarlo después con piezas y peones de flanco.' },
  { eco: 'B07', name: 'Pirc, ataque austriaco', moves: 'e4 d6 d4 Nf6 Nc3 g6 Be3 Bg7 Qd2', idea: 'Las blancas preparan el enroque largo y el avance h4-h5 contra el rey negro.' },
  { eco: 'B06', name: 'Defensa Moderna', moves: 'e4 g6', idea: 'Un desarrollo flexible desde el flanco; el alfil de g7 controla la diagonal larga.' },
  { eco: 'B00', name: 'Defensa Nimzowitsch', moves: 'e4 Nc6', idea: 'Una respuesta poco común que controla d4 y e5, invitando a las blancas a ocupar el centro.' },
  { eco: 'B00', name: 'Defensa Owen', moves: 'e4 b6', idea: 'El alfil de b7 presiona e4 y el centro desde el flanco de dama.' },
  { eco: 'D00', name: 'Apertura de peón dama', moves: 'd4 d5', idea: 'Las blancas ocupan el centro con el peón de dama y abren paso al alfil de c1.' },
  { eco: 'D06', name: 'Gambito de Dama', moves: 'd4 d5 c4', idea: 'Ofrece un peón lateral a cambio del centro; una de las aperturas más clásicas y sólidas.' },
  { eco: 'D20', name: 'Gambito de Dama aceptado', moves: 'd4 d5 c4 dxc4', idea: 'Las negras aceptan el peón y deben ceder el centro mientras las blancas lo recuperan con e4 o Bxc4.' },
  { eco: 'D30', name: 'Gambito de Dama rehusado', moves: 'd4 d5 c4 e6', idea: 'Las negras mantienen el centro cerrado y desarrollan con calma; la lucha gira en torno a c4 y e4.' },
  { eco: 'D35', name: 'Gambito de Dama, variante del cambio', moves: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5', idea: 'La estructura simétrica deja una partida posicional donde las piezas menores marcan la diferencia.' },
  { eco: 'D10', name: 'Defensa Eslava', moves: 'd4 d5 c4 c6', idea: 'Las negras sostienen d5 con c6 y desarrollan el alfil por f5 antes de cerrar la cadena.' },
  { eco: 'D43', name: 'Defensa Semieslava', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6', idea: 'Combina la solidez de la Eslava con la estructura del Gambito de Dama rehusado.' },
  { eco: 'D32', name: 'Defensa Tarrasch', moves: 'd4 d5 c4 e6 Nc3 c5', idea: 'Las negras atacan el centro desde el flanco y aceptan peones aislados a cambio de actividad.' },
  { eco: 'D07', name: 'Defensa Chigorin', moves: 'd4 d5 c4 Nc6', idea: 'El caballo controla e5 y d4 mientras las negras preparan ...e5 o ...dxc4.' },
  { eco: 'D08', name: 'Gambito Albin', moves: 'd4 d5 c4 e5', idea: 'Un contragolpe central inmediato que busca abrir líneas antes de que las blancas completen el desarrollo.' },
  { eco: 'A45', name: 'Defensa India', moves: 'd4 Nf6', idea: 'Un planteamiento flexible que controla el centro desde las casillas y prepara un desarrollo elástico.' },
  { eco: 'E20', name: 'Defensa Nimzoindia', moves: 'd4 Nf6 c4 e6 Nc3 Bb4', idea: 'Controla e4 y presiona c3. Uno de los sistemas más respetados para luchar contra 1.d4.' },
  { eco: 'E21', name: 'Nimzoindia Rubinstein', moves: 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5', idea: 'Las blancas aceptan peones dobles a cambio de la pareja de alfiles y un centro fuerte.' },
  { eco: 'E12', name: 'Defensa India de Dama', moves: 'd4 Nf6 c4 e6 Nf3 b6', idea: 'El alfil de b7 controla e4 y la diagonal larga; las negras buscan un juego flexible.' },
  { eco: 'E60', name: 'Defensa India de Rey', moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6', idea: 'Las negras ceden el centro para atacarlo con ...e5 o ...c5 y lanzar el ataque en el flanco de rey.' },
  { eco: 'E80', name: 'India de Rey, variante Sämisch', moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3', idea: 'Las blancas refuerzan e4 y preparan Be3 y Qd2 para enrocar largo y atacar.' },
  { eco: 'E97', name: 'India de Rey clásica', moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O', idea: 'El choque clásico: centro blanco contra ataque negro en el flanco de rey.' },
  { eco: 'D80', name: 'Defensa Grünfeld', moves: 'd4 Nf6 c4 g6 Nc3 d5', idea: 'Las negras atacan el centro desde lejos y dejan que las blancas construyan una gran estructura de peones.' },
  { eco: 'D85', name: 'Grünfeld, variante del cambio', moves: 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7', idea: 'Las blancas obtienen un centro enorme; las negras confían en la presión sobre las casillas oscuras.' },
  { eco: 'A80', name: 'Defensa Holandesa', moves: 'd4 f5', idea: 'Controla e4 y prepara un ataque en el flanco de rey, aunque debilita el rey.' },
  { eco: 'A87', name: 'Holandesa Leningrado', moves: 'd4 f5 g3 Nf6 Bg2 g6', idea: 'Las negras combinan el ataque con ...e5 y la presión del alfil de g7.' },
  { eco: 'A43', name: 'Defensa Benoni', moves: 'd4 Nf6 c4 c5 d5 e6', idea: 'Las negras aceptan un centro blanco amplio para contraatacar con ...exd5 y ...b5.' },
  { eco: 'A57', name: 'Gambito Benko', moves: 'd4 Nf6 c4 c5 d5 b5', idea: 'Un sacrificio de peón por columnas abiertas y presión en el flanco de dama.' },
  { eco: 'A51', name: 'Gambito Budapest', moves: 'd4 Nf6 c4 e5', idea: 'Las negras entregan un peón central para obtener desarrollo rápido y evitar la teoría de 1.d4.' },
  { eco: 'E00', name: 'Apertura Catalana', moves: 'd4 Nf6 c4 e6 g3 d5 Bg2', idea: 'El alfil de g2 presiona la diagonal larga y garantiza una iniciativa duradera.' },
  { eco: 'D02', name: 'Sistema Londres', moves: 'd4 d5 Nf3 Nf6 Bf4', idea: 'Un sistema sólido y fácil de jugar: desarrollo armónico, enroque corto y presión constante.' },
  { eco: 'D04', name: 'Sistema Colle', moves: 'd4 d5 Nf3 Nf6 e3', idea: 'Las blancas construyen una pirámide de peones y preparan Bd3 y el ataque en el flanco de rey.' },
  { eco: 'A45', name: 'Ataque Trompowsky', moves: 'd4 Nf6 Bg5', idea: 'El alfil sale de la cadena de peones y ataca el caballo de f6 para descoordinar el desarrollo.' },
  { eco: 'A10', name: 'Apertura Inglesa', moves: 'c4', idea: 'Controla d5 desde el flanco y conserva una gran flexibilidad para transponer a muchas aperturas.' },
  { eco: 'A30', name: 'Inglesa simétrica', moves: 'c4 c5', idea: 'Las negras imitan el plan; la lucha se traslada a la estructura de peones y las casillas claras.' },
  { eco: 'A22', name: 'Inglesa, sistema de los cuatro caballos', moves: 'c4 e5 Nc3 Nf6 Nf3 Nc6', idea: 'Un desarrollo natural con control del centro desde las bandas.' },
  { eco: 'A04', name: 'Apertura Réti', moves: 'Nf3 d5', idea: 'Controla el centro con piezas y peones laterales antes de ocuparlo.' },
  { eco: 'A04', name: 'Apertura Réti', moves: 'Nf3 d5 c4', idea: 'Una apertura hipermoderna: controla el centro con piezas y peones laterales antes de ocuparlo.' },
  { eco: 'A02', name: 'Apertura Bird', moves: 'f4', idea: 'Controla e5 y prepara el enroque, aunque debilita la diagonal del rey.' },
  { eco: 'A01', name: 'Apertura Larsen', moves: 'b3', idea: 'El alfil de b2 controla el centro a distancia; un planteamiento flexible y poco explorado.' },
  { eco: 'A01', name: 'Ataque Nimzo-Larsen', moves: 'b3 e5 Bb2', idea: 'Las blancas presionan e5 desde la diagonal larga y preparan un desarrollo rápido.' },
  { eco: 'A07', name: 'Ataque Indio de Rey', moves: 'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O Nbd2 c5 e4', idea: 'Las blancas montan un esquema sólido y esperan el momento de jugar e4.' },
];

const openingByKey = new Map();
let maxOpeningPlies = 0;

for (const opening of OPENINGS) {
  const sanMoves = opening.moves.trim().split(/\s+/);
  opening.sanMoves = sanMoves;
  const key = sanMoves.join(' ');
  openingByKey.set(key, opening);
  maxOpeningPlies = Math.max(maxOpeningPlies, sanMoves.length);
}

let bookIndex = null;

function buildBookIndex() {
  if (bookIndex) return bookIndex;
  bookIndex = new Map();
  const validation = new Chess();
  for (const opening of OPENINGS) {
    const chess = new Chess();
    for (const san of opening.sanMoves) {
      const before = chess.fen();
      let move;
      try {
        move = chess.move(san);
      } catch {
        move = null;
      }
      if (!move) break;
      if (!bookIndex.has(before)) bookIndex.set(before, []);
      const bucket = bookIndex.get(before);
      if (!bucket.some((item) => item.san === move.san)) {
        bucket.push({ san: move.san, name: opening.name, eco: opening.eco });
      }
    }
  }
  return bookIndex;
}

/** Detecta la apertura cuyo prefijo SAN coincide con la línea más larga del historial. */
export function detectOpening(sanHistory) {
  const history = Array.isArray(sanHistory) ? sanHistory : [];
  const max = Math.min(history.length, maxOpeningPlies);
  for (let length = max; length >= 1; length -= 1) {
    const key = history.slice(0, length).join(' ');
    const opening = openingByKey.get(key);
    if (opening) return { ...opening, matchedPlies: length };
  }
  return null;
}

export function openingAtPly(sanHistory, ply) {
  if (!sanHistory || ply < 1) return null;
  return detectOpening(sanHistory.slice(0, ply));
}

export function bookMoveForPosition(fen, random = Math.random) {
  const index = buildBookIndex();
  const bucket = index.get(fen);
  if (!bucket?.length) return null;
  return bucket[Math.floor(random() * bucket.length)];
}

export function isBookMove(fenBefore, san) {
  const index = buildBookIndex();
  const bucket = index.get(fenBefore);
  return Boolean(bucket?.some((item) => item.san === san));
}

export function openingSummary(opening) {
  if (!opening) return null;
  return `${opening.name} (${opening.eco})`;
}


const ENGLISH_NAMES = {
  'Apertura de peón rey': "King's Pawn Opening",
  'Apertura del alfil': "Bishop's Opening",
  'Apertura del alfil, defensa Berlín': "Bishop's Opening: Berlin Defense",
  'Apertura Vienesa': 'Vienna Game',
  'Gambito Vienés': 'Vienna Gambit',
  'Gambito de Rey': "King's Gambit",
  'Gambito de Rey aceptado': "King's Gambit Accepted",
  'Gambito Falkbeer': 'Falkbeer Countergambit',
  'Gambito Danés': 'Danish Gambit',
  'Partida del centro': 'Center Game',
  'Defensa Petrov': 'Petrov Defense',
  'Defensa Petrov, variante clásica': 'Petrov Defense: Classical Variation',
  'Defensa Philidor': 'Philidor Defense',
  'Philidor, variante Hanham': 'Philidor Defense: Hanham Variation',
  'Apertura de los Cuatro Caballos': 'Four Knights Game',
  'Apertura Escocesa': 'Scotch Game',
  'Escocesa, variante Mieses': 'Scotch Game: Mieses Variation',
  'Apertura Italiana': 'Italian Game',
  'Giuoco Piano': 'Giuoco Piano',
  'Giuoco Pianissimo': 'Giuoco Pianissimo',
  'Defensa de los Dos Caballos': 'Two Knights Defense',
  'Ataque Fried Liver': 'Fried Liver Attack',
  'Contragambito Traxler': 'Traxler Counterattack',
  'Apertura Española': 'Spanish Opening (Ruy Lopez)',
  'Española Berlinesa': 'Ruy Lopez: Berlin Defense',
  'Española, variante del cambio': 'Ruy Lopez: Exchange Variation',
  'Española cerrada': 'Ruy Lopez: Closed',
  'Ataque Marshall': 'Ruy Lopez: Marshall Attack',
  'Defensa Siciliana': 'Sicilian Defense',
  'Siciliana Alapin': 'Sicilian Defense: Alapin Variation',
  'Siciliana cerrada': 'Closed Sicilian',
  'Siciliana, ataque Grand Prix': 'Grand Prix Attack',
  'Gambito Smith-Morra': 'Smith-Morra Gambit',
  'Siciliana Dragón': 'Sicilian Dragon',
  'Siciliana Najdorf': 'Sicilian Najdorf',
  'Najdorf, ataque inglés': 'Najdorf: English Attack',
  'Siciliana Scheveningen': 'Sicilian Scheveningen',
  'Siciliana clásica': 'Sicilian Defense: Classical',
  'Siciliana Sveshnikov': 'Sicilian Sveshnikov',
  'Siciliana Rossolimo': 'Sicilian Rossolimo',
  'Siciliana, ataque Canal': 'Sicilian: Canal Attack',
  'Defensa Francesa': 'French Defense',
  'Francesa, variante del avance': 'French Defense: Advance Variation',
  'Francesa Tarrasch': 'French Defense: Tarrasch',
  'Francesa clásica': 'French Defense: Classical',
  'Francesa Winawer': 'French Defense: Winawer',
  'Francesa, variante del cambio': 'French Defense: Exchange',
  'Defensa Caro-Kann': 'Caro-Kann Defense',
  'Caro-Kann, variante del avance': 'Caro-Kann: Advance Variation',
  'Caro-Kann, ataque Panov': 'Caro-Kann: Panov Attack',
  'Caro-Kann clásica': 'Caro-Kann: Classical',
  'Defensa Escandinava': 'Scandinavian Defense',
  'Escandinava, variante moderna': 'Scandinavian Defense: Modern Variation',
  'Defensa Alekhine': 'Alekhine Defense',
  'Alekhine, ataque de los cuatro peones': 'Alekhine Defense: Four Pawns Attack',
  'Defensa Pirc': 'Pirc Defense',
  'Defensa India': 'Indian Defense',
  'Pirc, ataque austriaco': 'Pirc Defense: Austrian Attack',
  'Defensa Moderna': 'Modern Defense',
  'Defensa Nimzowitsch': 'Nimzowitsch Defense',
  'Defensa Owen': 'Owen Defense',
  'Apertura de peón dama': "Queen's Pawn Opening",
  'Gambito de Dama': "Queen's Gambit",
  'Gambito de Dama aceptado': "Queen's Gambit Accepted",
  'Gambito de Dama rehusado': "Queen's Gambit Declined",
  'Gambito de Dama, variante del cambio': "Queen's Gambit Declined: Exchange",
  'Defensa Eslava': 'Slav Defense',
  'Defensa Semieslava': 'Semi-Slav Defense',
  'Defensa Tarrasch': 'Tarrasch Defense',
  'Defensa Chigorin': 'Chigorin Defense',
  'Gambito Albin': 'Albin Countergambit',
  'Defensa Nimzoindia': 'Nimzo-Indian Defense',
  'Nimzoindia Rubinstein': 'Nimzo-Indian: Rubinstein',
  'Defensa India de Dama': "Queen's Indian Defense",
  'Defensa India de Rey': "King's Indian Defense",
  'India de Rey, variante Sämisch': "King's Indian: Sämisch Variation",
  'India de Rey clásica': "King's Indian: Classical Variation",
  'Defensa Grünfeld': 'Grünfeld Defense',
  'Grünfeld, variante del cambio': 'Grünfeld Defense: Exchange',
  'Defensa Holandesa': 'Dutch Defense',
  'Holandesa Leningrado': 'Dutch Defense: Leningrad',
  'Defensa Benoni': 'Benoni Defense',
  'Gambito Benko': 'Benko Gambit',
  'Gambito Budapest': 'Budapest Gambit',
  'Apertura Catalana': 'Catalan Opening',
  'Sistema Londres': 'London System',
  'Sistema Colle': 'Colle System',
  'Ataque Trompowsky': 'Trompowsky Attack',
  'Apertura Inglesa': 'English Opening',
  'Inglesa simétrica': 'English Opening: Symmetrical',
  'Inglesa, sistema de los cuatro caballos': 'English Opening: Four Knights',
  'Apertura Réti': 'Réti Opening',
  'Apertura Bird': 'Bird Opening',
  'Apertura Larsen': 'Larsen Opening',
  'Ataque Nimzo-Larsen': 'Nimzo-Larsen Attack',
  'Ataque Indio de Rey': "King's Indian Attack",
};

const FAMILY_RULES = [
  ['sicilia|smith-morra|najdorf|dragón|scheveningen|sveshnikov|rossolimo', 'sicilian'],
  ['francesa', 'french'],
  ['caro-kann', 'caroKann'],
  ['escandinava', 'scandinavian'],
  ['alekhine', 'alekhine'],
  ['pirc', 'pirc'],
  ['moderna', 'modern'],
  ['italiana|giuoco|dos caballos|fried liver|traxler|alfil', 'italian'],
  ['española|berlinesa|marshall', 'spanish'],
  ['escocesa', 'scotch'],
  ['petrov', 'petrov'],
  ['philidor', 'philidor'],
  ['gambito de rey|falkbeer', 'kingsGambit'],
  ['vienesa|vienés', 'vienna'],
  ['nimzoindia|nimzo-larsen', 'nimzo'],
  ['india de dama', 'queensIndian'],
  ['india de rey|indio de rey', 'kingsIndian'],
  ['grünfeld', 'grunfeld'],
  ['holandesa', 'dutch'],
  ['benoni|benko', 'benoni'],
  ['budapest', 'budapest'],
  ['gambito de dama|peón dama', 'queensGambit'],
  ['eslava', 'slav'],
  ['catalana', 'catalan'],
  ['londres|colle', 'london'],
  ['inglesa', 'english'],
  ['réti', 'reti'],
  ['bird|larsen', 'flank'],
];

export function openingDisplayName(opening, language) {
  if (!opening) return '';
  if (language === 'es') return opening.name;
  return ENGLISH_NAMES[opening.name] ?? opening.name;
}

export function openingFamily(opening) {
  const name = (opening?.name ?? '').toLowerCase();
  for (const [pattern, family] of FAMILY_RULES) {
    if (new RegExp(pattern).test(name)) return family;
  }
  return 'openGame';
}

export function openingIdea(opening, language) {
  if (!opening) return '';
  if (language === 'es' && opening.idea) return opening.idea;
  return t(`openings.${openingFamily(opening)}`);
}
