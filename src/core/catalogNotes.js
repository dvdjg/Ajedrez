/**
 * @file src/core/catalogNotes.js
 * @summary Reseñas históricas, curiosidades y planes de continuación para fichas del catálogo.
 * @requires ninguna.
 * @usedBy catalogView.js (índice por id de ficha).
 */

export const CATALOG_NOTES = {
  italiana: {
    review: 'El nombre «Giuoco Piano» significa «juego lento» y se usa desde el siglo XVI para distinguir esta línea tranquila del «Giuoco Furioso», el juego violento que se buscaba antes. En el Romanticismo era habitual sacrificar piezas en f7; hoy la Italiana ha vuelto a la élite con el Giuoco Pianissimo y el desarrollo moderno.',
    continuation: 'Si las negras atacan el centro con ...exd4 y ...Bb4+, las blancas suelen responder con Nc3 y O-O, cediendo el peón de d5 a cambio de desarrollo. Si las negras juegan ...d6 y ...O-O, las blancas preparan d4 con c3 y buscan espacio en el centro; si el rival retrasa el enroque, conviene abrir el centro cuanto antes.',
  },
  espanola: {
    review: 'La Ruy López debe su nombre al clérigo español Ruy López de Segura, que analizó 3.Bb5 en el siglo XVI. Mucho después se convirtió en la apertura favorita de Steinitz, Lasker y Fischer. La maniobra ...a6, ...b5 y ...Bb3 es tan característica que se conoce como «defensa Morphy».',
    continuation: 'Tras ...a6 y ...b5, las blancas suelen jugar Bb3 y c3 para preparar d4, mientras las negras buscan ...d6 y ...O-O. Si el rival cambia en c6 (variante del cambio), las negras aceptan peones dobles en c6 a cambio de la pareja de alfiles; si las negras juegan ...Nxe4, hay que reaccionar con d4 y Re1 para recuperar el peón con desarrollo.',
  },
  siciliana: {
    review: 'La Siciliana es la respuesta más popular contra 1.e4 desde hace décadas. Debe su nombre a que el italiano Pietro Carrera la describió en el siglo XVII como una defensa siciliana. Su idea esencial es cambiar el peón de c por el peón central blanco para obtener una columna semiabierta y contrajuego.',
    continuation: 'Si las blancas abren el centro con d4 y cambian en d4, las negras buscan ...a6, ...e5 y ...Be6 para presionar el caballo de b3. Si las blancas eligen Alapin (2.c3) o Siciliana cerrada (2.Nc3), las negras deben desarrollar con ...Nf6, ...e6 y ...d5 para golpear el centro antes de que las blancas lancen f4.',
  },
  najdorf: {
    review: 'Miguel Najdorf popularizó ...a6 en la Siciliana en los años 1940. El ajedrecista argentino de origen polaco también batió récords de simultáneas a ciegas. La Najdorf es célebre por posiciones de enroques opuestos en las que cada bando ataca sin esperar.',
    continuation: 'Si las blancas juegan Be3 y Nb3, las negras responden ...e5 y ...Be6 para controlar d5. Si las blancas juegan Bg5 o f3, conviene ...e6, ...Be7 y ...O-O antes de lanzar ...b5. Cuando las blancas enrocan largo, casi siempre hay que buscar ...b5 y ...b4 para abrir líneas contra el rey.',
  },
  dragon: {
    review: 'El Dragón debe su nombre al alfil de g7, que desde lejos parece un dragón vigilando la gran diagonal. Fue muy popular en los años 1950 y 1960 con jugadores como Efim Geller y el húngaro Lajos Portisch; la línea tajada de las blancas (Be3, f3, Qd2, O-O-O) y la carrera de peones en flancos opuestos es una de las imágenes más conocidas del ajedrez moderno.',
    continuation: 'Las blancas suelen enrocar largo y avanzar h4-h5; las negras deben contraatacar en el flanco de dama con ...Rb8, ...a6 y ...b5, o golpear el centro con ...d5 cuando las piezas estén colocadas. Si las blancas retrasan f3, ...Ng4 y ...Nxd4 dan contrajuego inmediato.',
  },
  qgd: {
    review: 'El Gambito de Dama no es un sacrificio real: el peón de c4 se recupera fácilmente y lo que se gana es tiempo y control del centro. El adjetivo «rehusado» se debe a que las negras no capturan en c4. Lasker, Capablanca y Kaspárov han defendido esta apertura, sólida y estratégica.',
    continuation: 'Si las negras juegan ...dxc4 (Gambito de Dama aceptado), las blancas recuperan el peón con e3, Bxc4 y O-O. Si mantienen el centro con ...e6, ...Be7 y ...O-O, las blancas suelen cambiar en d5 y jugar Rc1 para presionar la columna c; si las negras juegan ...c5, hay que cambiar en d5 y jugar dxc5 para fijar la estructura.',
  },
  'gambito-rey': {
    review: 'El Gambito de Rey fue el favorito de los románticos del siglo XIX, que sacrificaban un peón por un ataque al rey. En el siglo XX pareció refutado, pero Spasski y Fischer lo volvieron a usar en partidas memorables. Su nombre alude al peón de f4 que se entrega para abrir la columna f.',
    continuation: 'Si las negras aceptan con ...exf4, las blancas suelen seguir con Nf3 y h4 para atacar g5; si las negras juegan ...g5, hay que sacrificar o avanzar h4 y Ne5 con iniciativa. Si las negras rehúsan con ...Bc5, las blancas desarrollan con Nf3, Nc3 y Bc4 y aprovechan el centro abierto.',
  },
  francesa: {
    review: 'La Defensa Francesa fue analizada en el siglo XIX en París y adoptada después por jugadores como Nimzowitsch y Botvinnik. Su rasgo más famoso es el «alfil malo» de c8, que a menudo queda encerrado detrás de los peones de e6 y d5.',
    continuation: 'Si las blancas avanzan e5 y fijan la cadena, las negras buscan ...c5 y ...Nc6 para atacar d4, y ...Qb6 para presionar b2. Si las blancas cambian en d5, hay que decidir si ...exd5 abre el alfil o ...Qxd5 centraliza la dama. En muchas líneas conviene ...Nge7 y ...Nf5 para activar el caballo antes de enrocar.',
  },
  'caro-kann': {
    review: 'La Caro-Kann lleva el nombre de Horatio Caro y Marcus Kann, que la analizaron a finales del siglo XIX. Su idea es preparar ...d5 con ...c6 sin encerrar al alfil de c8, por eso suele desarrollar ...Bf5 antes de ...e6. Es una defensa sólida y apreciada por jugadores posicionales.',
    continuation: 'Si las blancas juegan e5, las negras desarrollan ...Bf5 y ...e6 y atacan la cadena con ...c5. Si las blancas cambian en d5, conviene ...cxd5 y ...Nc6 para presionar el centro; si el caballo blanco sale a e4 o f3, ...Bg6 y ...Nf6 evitan problemas y preparan el enroque corto.',
  },
  londres: {
    review: 'El Sistema Londres se desarrolló en el siglo XIX entre jugadores del torneo de Londres de 1851, aunque el nombre se popularizó mucho después. Es uno de los sistemas más recomendados para principiantes porque permite colocar las piezas con un plan claro sin memorizar líneas largas.',
    continuation: 'Las blancas suelen jugar Bd3, Nbd2 y O-O, y después c4 o Ne5 para activar el centro. Si las negras atacan con ...Qb6, hay que defender b2 y no precipitar c5; si juegan ...c5 y ...Nc6, las blancas pueden responder c3, Nf3 y Re1, manteniendo una estructura sólida antes de buscar e4 o c4.',
  },
  'india-rey': {
    review: 'La Defensa India de Rey es un símbolo de la escuela hipermoderna: las negras ceden el centro a los peones blancos para atacarlo después con ...e5 y ...c5. Fue la defensa de confianza de Gligorić, Bronstein, Kaspárov y muchos campeones del mundo.',
    continuation: 'Si las blancas cierran el centro con d5, las negras buscan ...Ne7, ...f5 y un ataque con ...g5 y ...f4 en el flanco de rey. Si las blancas mantienen el centro abierto con dxe5, conviene ...dxe5 y ...Nc6 para activar las piezas y liberar el alfil de g7. En ambos casos, no hay que tener miedo a ceder espacio si las piezas quedan activas.',
  },
  evans: {
    review: 'El Gambito Evans fue ideado por William Davies Evans a finales de los años 1820 y adoptado por Morphy, Chigorin y Anderssen. Las blancas entregan el peón de b4 para desviar el alfil negro y ganar tiempos con c3 y d4, abriendo líneas hacia el rey.',
    continuation: 'Si las negras aceptan con ...Bxb4, las blancas juegan c3, d4 y O-O con desarrollo rápido; si devuelven el peón con ...Ba5, conviene d4 y Bb3 para presionar. Si las negras rehúsan el gambito con ...Bb6, las blancas pueden jugar a4 y O-O, manteniendo la iniciativa sin arriesgar el centro.',
  },
  legal: {
    review: 'El Mate de Legal se atribuye al caballero francés François Antoine de Légal, que vivió en el siglo XVIII. La celada muestra una idea que sigue siendo actual: capturar la dama rival no sirve si el rey queda atrapado en el centro y las piezas menores atacan coordinadamente.',
    continuation: 'Si las negras no aceptan la dama y juegan ...Nxe5 o ...d5, las blancas siguen con Nxe5 o exd5 y aprovechan el tiempo perdido en ...g6. La lección es no buscar la captura inmediata: si el rival mueve el caballo de f6 y descuida el desarrollo, hay que comprobar primero si hay un jaque o una captura que deje al rey expuesto.',
  },
  'fried-liver': {
    review: 'El ataque Fried Liver aparece en tratados italianos del siglo XVII y debe su nombre al «hígado frito» que, según la tradición, esperaba al rival que caía en la trampa. Es un clásico ejemplo de cómo un caballo en f7 puede arrastrar al rey negro hacia el centro.',
    continuation: 'Si las negras aceptan el sacrificio con ...Kxf7, las blancas siguen con Qf3+ y ganan tiempos con Re1 y d4. Si en cambio eligen la defensa Traxler ( ...Bc5) o ...Na5, conviene no insistir en el sacrificio y mantener la iniciativa con d4 y O-O; la seguridad del rey blanco es la prioridad.',
  },
  opera: {
    review: 'La Partida de la Ópera se disputó en París en 1858, en un palco del teatro italiano, entre Paul Morphy y el duque de Brunswick y el conde Isouard. Morphy, considerada entonces la mayor promesa del ajedrez, remató con un mate de torre mientras las piezas negras quedaban descolocadas en la octava fila.',
    continuation: 'Después de la apertura, las blancas deben seguir desarrollando piezas y evitar capturas apresuradas. Si las negras defienden f7 con ...Qe7 o ...d6, hay que cambiar alfiles y presionar la columna abierta; si descuidan el enroque, sacrificar en la octava fila o en f7 puede abrir un ataque decisivo, pero solo si todas las piezas participan.',
  },
  benko: {
    review: 'El Gambito Benko fue popularizado por el húngaro-estadounidense Pal Benko en los años 1960. Las negras entregan el peón de b5 para abrir la columna b y presionar con torres y dama; no es un gambito para ganar material, sino para obtener una iniciativa duradera.',
    continuation: 'Si las blancas aceptan con bxa6 y Bxa6, las negras desarrollan ...Nc3, ...d6 y ...g6, y presionan con ...Qa5 o ...Rb8. Si las blancas rechazan el peón y juegan e4, conviene ...Bxf1 y ...g6 para cambiar alfiles y jugar contra el peón de d5; si las blancas cambian en c6, hay que abrir la columna b con ...bxc6 y doblar torres.',
  },
  stafford: {
    review: 'El Gambito Stafford debe su nombre al ajedrecista inglés Graham Stafford y se hizo famoso en las partidas rápidas por internet. Las negras entregan un peón en la apertura para desviar el caballo blanco y buscar un ataque rápido con la dama; es una celada que exige conocer las respuestas exactas.',
    continuation: 'Si las blancas aceptan con Nxc6 y dxc6, las negras buscan ...Qd4 y ...Qxe4 para atacar el peón central; si las blancas juegan d3 y Be2, hay que seguir con ...Bc5 y ...O-O sin retrasar el desarrollo. Si las blancas devuelven el peón, conviene cambiar piezas y entrar en un final ligeramente inferior pero defendible.',
  },
  traxler: {
    review: 'El Contragambito Traxler fue analizado por el sacerdote y maestro checo Karel Traxler a finales del siglo XIX. En lugar de defender f7, las negras juegan ...Bc5 y ...Bxf2+, sacrificando material para sacar al rey blanco de su refugio; es una de las respuestas más afiladas contra el ataque Fried Liver.',
    continuation: 'Si las blancas aceptan el sacrificio con Kxf2, las negras siguen con ...Nxe4+ y ...Qh4, buscando jaques continuos y la recuperación del material. Si las blancas rechazan con d4 o Be2, conviene ...exd4 o ...Nxe5 y conformarse con una posición sólida; la clave es no entrar en el ataque sin calcular todos los jaques.',
  },
};
