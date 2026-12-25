# Roadmap · Modo emisión para creadores

Estado: **Fase 1 a Fase 6 implementadas en la versión 1.1.0**.

Objetivo: convertir Ajedrez en una herramienta de directo para creadores de contenido sin alterar la lógica de la partida oficial. Toda anotación, jugada fantasma o efecto vive en una capa de emisión independiente y se sincroniza con OBS, una segunda ventana o un mando remoto.

## Fase 1 · Base del Modo emisión

- [x] Pantalla `Modo emisión` accesible desde la cabecera, con vista previa del tablero y controles separados. (Sustituida en 1.2.0 por la paleta flotante integrada descrita en la Fase 7; la fuente OBS y el mando remoto se mantienen.)
- [x] Fuente de emisión `?broadcast=1` para OBS Browser Source: sin cabecera, fondo transparente o escénico, formatos tablero, 16:9 y 9:16.
- [x] Posición base independiente de la partida real, con botón para tomar la posición actual y girar el tablero.
- [x] Bloqueo conceptual: las acciones de la pizarra nunca mueven la partida oficial ni activan el motor.
- [x] Ajustes de rótulo, subtítulo, color de acento, logo opcional y coordenadas.

## Fase 2 · Pizarra de anotaciones y jugadas fantasma

- [x] Flechas semitransparentes de varios colores y grosores.
- [x] Círculos, recuadros, líneas discontinuas y textos cortos sobre casillas.
- [x] Borrador por casilla, deshacer, rehacer y limpiar anotaciones.
- [x] Secuencia de jugadas fantasma con reproducción paso a paso (anterior/siguiente/reiniciar) sin tocar la partida real.
- [x] Flechas encadenadas y capa visual diferenciada para posiciones fantasma.
- [x] Atajos de teclado para pizarra, pasos fantasma y efectos.

## Fase 3 · Efectos de directo

- [x] Explosión, confeti, rayo, brillo, humo y sellos de jugada brillante, error grave y jaque mate.
- [x] Duración, intensidad y sonido opcionales; objetivo por casilla seleccionada.
- [x] Botón de pánico para ocultar todas las marcas y efectos al instante.
- [x] Efectos compatibles con Stream Deck mediante atajos de teclado.

## Fase 4 · Escenas, sincronización y control remoto

- [x] Guardar, cargar y eliminar escenas locales con posición, flechas, formas, texto y secuencia fantasma.
- [x] Sincronización en vivo entre Modo emisión, fuente de emisión y OBS mediante Worker/D1 y respaldo local del navegador.
- [x] Código de sala y enlaces copiables para OBS y para el mando remoto.
- [x] Página `?remote=1` para controlar efectos, pasos fantasma, limpiar y ocultar desde otra pestaña o dispositivo.
- [x] Enlace compartible de escena estática mediante URL.

## Fase 5 · Exportación y contenido

- [x] Exportar la posición anotada como PNG.
- [x] Grabar la secuencia fantasma como vídeo WebM desde el navegador.
- [x] Compartir escena mediante enlace.

## Fase 6 · Comunidad y marca

- [x] Overlay de chat de Twitch (lectura anónima de canal público).
- [x] Encuestas rápidas con votos manuales y resultados en pantalla.
- [x] Rótulo, logo y color de marca.
- [x] Narración del rótulo o resumen con la voz configurada.
- [x] Validación y documentación completa de todas las fases.

## Fase 7 · Estudio integrado sobre la jugada actual y repetición

- [x] Paleta flotante abierta desde la cabecera sobre la partida local, la sala online o el análisis, sin cambiar de pantalla ni perder la partida.
- [x] La posición, orientación y evaluación Stockfish siguen automáticamente la partida o la navegación de la repetición; la fuente OBS recibe la misma posición y evaluación.
- [x] Pizarra sobre el tablero activo con modo mano para seguir jugando, anotaciones por posición y efectos/escenas/encuesta/chat existentes.
- [x] Variaciones legales sobre la jugada actual (herramienta Variación) visibles en la vista activa y en OBS, con evaluación Stockfish y sin alterar la partida original.
- [x] Importación de PGN desde URL de internet además de archivo local, texto pegado y biblioteca; navegación adelante/atrás y salida de la variación al navegar.
- [x] Evaluación Stockfish visible en la paleta y en el panel de análisis, también durante las variaciones; sin chips superpuestos sobre el tablero ni en OBS.
- [x] Herramientas de dibujo por arrastre libre (flechas, líneas, círculos, recuadros y lápiz), borrador por punto y efectos que se colocan pulsando en el tablero.

## Fase 9 · Herramientas simplificadas por defecto

- [x] «Emitir o grabar» desaparece de la cabecera y se coloca junto a «Configurar posición» en la barra del tablero de partida, análisis y sala online.
- [x] Por defecto ambas herramientas muestran barras compactas bajo los botones del tablero: emisión con explosión, rayo, flecha con cuatro colores, mano, borrador, deshacer y cierre; configuración con paleta de doce piezas y goma arrastrables directamente sobre el tablero activo, más Jugar/Analizar y Cancelar.
- [x] El editor simplificado de posición permite sacar piezas fuera del tablero, conserva derechos de enroque válidos y valida el FEN con Stockfish antes de aplicar.
- [x] Ajustes → Visualización permite activar las versiones ampliadas para recuperar la paleta flotante de emisión y el editor de posición en ventana.

## Fase 10 · Modo único de partida y jugadas reales

- [x] Unificar «Jugar contra el motor» y «Jugar con tutor» en un único modo de partida; Inicio conserva un solo botón «Jugar» y desaparecen los botones/tarjeta de modo tutor.
- [x] Añadir en el propio panel de partida las opciones en caliente «Evaluación Stockfish» y «Comentarios» (Desactivados, Normal, Ampliado, Amenazas y debilidades), persistentes y aplicables sin reiniciar la partida.
- [x] Desacoplar evaluación y comentarios: se puede ocultar la evaluación manteniendo los comentarios, o desactivar los comentarios manteniendo la evaluación.
- [x] Renombrar y destacar la pestaña «Jugadas reales» de la partida, que consulta online la base de maestros de Lichess para mostrar las respuestas más habituales de partidas reales (sin Stockfish), con previsualización y reproducción.

## Fase 11 · Voz neuronal encadenada, reloj al primer movimiento y avisos online

- [x] Dividir la locución Piper en fragmentos breves y sintetizarlos en su Web Worker: primer fragmento listo antes de sonar y siguientes preparados mientras habla el actual.
- [x] Cancelar audio y fragmentos pendientes cuando una jugada nueva, navegación o cierre invalida la locución anterior; el Worker de Piper no bloquea el hilo principal ni el Worker de Stockfish.
- [x] El reloj de la partida no empieza a contar hasta el primer movimiento de pieza y se congela de nuevo al deshacer hasta el inicio.
- [x] Cualquier opción online (salas, Jugadas reales, chat de Twitch) muestra un mensaje informativo si no está disponible en ese momento.

## Fase 12 · Partida Brillante, nivel en directo y acabado visual

- [x] Botón compacto de anotaciones renombrado a «Pizarra»; recupera «Emitir o grabar» al activar las versiones ampliadas.
- [x] Concepto de Partida Brillante con insignia propia en partida, resultado, biblioteca e Inicio; se pierde al usar pistas, «Jugadas reales», girar, configurar posición, deshacer o cambiar nivel, o al iniciar desde una posición no estándar, indicando siempre el motivo.
- [x] Selector de nivel de juego durante la partida, con efecto inmediato en las siguientes jugadas del motor y pérdida de la Partida Brillante.
- [x] Alineación uniforme de las opciones en directo, la insignia y el contenido de «Jugadas reales» dentro del panel lateral.

## Fase 13 · Reiniciar partida con guardado opcional

- [x] Opción «Reiniciar partida» en el menú de la partida con diálogo que pregunta si guardar la actual, reiniciar sin guardar o cancelar.
- [x] «Guardar y reiniciar» conserva la partida en la biblioteca y empieza otra con la misma configuración; «Reiniciar sin guardar» pierde el progreso y elimina el autoguardado de la biblioteca.

## Fase 14 · Posición inicial por partida

- [x] Retirar la Posición inicial global de Ajustes y migrar las claves antiguas (`startPositionId`/`customStartFen`); «Jugar» en Nueva partida parte siempre del ajedrez estándar.
- [x] Añadir al editor «Configurar posición» (ventana e inline) un listado de posiciones de apertura, la FEN generada editable y la carga de FEN con validación.
- [x] Aplicar la posición elegida solo a la partida en curso («Jugar desde aquí», «Analizar con Stockfish») o a la próxima sala online; «Reiniciar partida» conserva la posición inicial de esa partida y «Empezar otra partida» vuelve a la estándar.

## Fase 15 · Jugadas reales integradas y partidas históricas de Lichess

- [x] Integrar el antiguo Explorador en la pestaña «Jugadas reales» de la partida: evaluación Stockfish con veredictos, enlaces a partidas reales, repertorio y retirada de la tarjeta/pantalla general.
- [x] Añadir cuatro partidas destacadas de Lichess a «Jugadas históricas» de Aprender, con enlace a su página real y reseña.
- [x] Mostrar en Aprender un panel de jugadas navegable con notación figurina (♟♞♝♜♛♚ y ♚O-O) al estilo de Lichess.
- [x] Recolocar el selector de categoría y opciones como panel lateral derecho colapsable al elegir una opción, dejando el detalle a ancho completo.

## Fase 16 · Recorrido guiado por todas las variantes de una lección

- [x] Enumerar todas las rutas completas (hojas) del árbol de cada lección y ordenarlas en profundidad (DFS) o en anchura (primero las líneas más cortas).
- [x] Selector de recorrido en Lecciones: En profundidad, En anchura o Solo línea principal, con progreso «Variante X de N».
- [x] El narrador presenta cada variante y las respuestas disponibles en cada posición, y anuncia el final del recorrido con el total explorado.
- [x] Separar las jugadas históricas como contenido lineal, sin ramificaciones.
- [x] Sustituir los botones Anterior/Siguiente por una ruta clicable y tarjetas de ramas con su idea pedagógica, con aviso de fin de variante y retorno a la última bifurcación.

## Criterios de aceptación

- La partida real, el reloj, el motor y la biblioteca no se modifican al usar la pizarra o las jugadas fantasma.
- OBS puede abrir la fuente con `?broadcast=1&room=<código>` y recibir cambios en menos de un segundo.
- El mando remoto funciona con el Modo emisión abierto y muestra estado de conexión.
- Los tests unitarios cubren estado (incluida la evaluación normalizada), escenas, validación y protocolo; los E2E cubren pizarra integrada, seguimiento de la partida, variaciones, repetición con PGN desde URL, evaluación Stockfish visible, OBS, mando remoto, escenas, exportación PNG, barras simplificadas de emisión/configuración, paleta de piezas arrastrable y modo ampliado.
- La app sigue funcionando sin red: en ese caso la sincronización cae al respaldo local del navegador.

## Fase 16 · Chess960 integrado en Configurar posición

- [x] Incorporar la opción «Chess960 (posición aleatoria)» y el botón «Otra Chess960» en el editor de posición (ventana de Inicio y Partida, e inline de Partida), conservando reglas y enroque Chess960 al iniciar la partida.
- [x] Retirar la tarjeta general de Chess960 del menú principal y mantener Chess960 disponible únicamente desde Configurar posición y la casilla propia de la sala online.

## Fase 17 · Chess960 en la partida normal

- [x] Jugar Chess960 dentro de `GameView` con `VariantChess`/chessops, relojes, evaluación Stockfish con `UCI_Chess960`, tutor, narración, pistas, deshacer, guardado, PGN y estudio de emisión.
- [x] Retirar `Chess960View` y `#screen-chess960`; mantener el acceso desde «Configurar posición» y la casilla propia de la sala online.
- [x] Avisar en Jugadas reales y en el análisis cuando la función no cubre posiciones Chess960.


## Fase 18 · Chess960: narrador, diamante y clasificación

- [x] El narrador solo presenta la partida al pulsar «Jugar desde aquí»: en Normal anuncia Chess960 y en Ampliado explica el enroque 960.
- [x] Las partidas Chess960 generadas conservan la Partida Brillante como las estándar y se clasifican como Chess960 en partida, biblioteca, Inicio, resultado y PGN.


## Fase 19 · Notación figurina en jugadas, Partida Brillante y tamaño Gigante

- [x] Las listas de jugadas de partida, análisis y online usan símbolos de pieza (`♞`, `♟`, `♚`, etc.) en lugar de letras.
- [x] Renombrar la insignia «Jugada Diamante» a «Partida Brillante» en todos los textos.
- [x] Añadir el tamaño de letra «Gigante» (`A+++`) junto a los cuatro existentes, con adaptación móvil sin desbordes.


## Fase 20 · Análisis visible en la partida y recuperación de Partida Brillante

- [x] Mostrar al final de la partida normal la gráfica de evaluación y la precisión cuando la evaluación Stockfish está activa.
- [x] Al cargar o reanudar una partida completa, ejecutar en workers una pasada rápida de todas las posiciones y refinarla después en segundo plano con Stockfish 19.
- [x] Recuperar la Partida Brillante al deshacer hasta una posición inicial válida, como si empezara una partida nueva.


## Fase 21 · Flecha de la jugada seleccionada

- [x] Al seleccionar una jugada en las listas de Análisis o Aprender, dibujar sobre el tablero la flecha azul de la jugada que lleva a esa posición.


## Fase 22 · Navegador del árbol de lecciones con probabilidades

- [x] Añadir botones Anterior/Siguiente; Siguiente abre las alternativas con idea pedagógica y probabilidad estimada cuando hay bifurcación.
- [x] Mantener Anterior como retorno al padre y la ruta clicable; Siguiente avanza directo cuando la continuación es única y muestra las alternativas desplegadas justo bajo los controles.
- [x] Hacer natural la narración del recorrido automático: explica alternativas y probabilidades, elige la rama, cierra la variante y describe el retorno a la última bifurcación.

## Fase 23 · Árbol de variantes en las fichas de aperturas, defensas y gambitos

- [x] Construir un árbol común con las líneas del catálogo y del libro de aperturas, agrupando prefijos SAN y ordenando alternativas por frecuencia.
- [x] Hacer que Siguiente abra alternativas con probabilidad estimada (suma 100 %) en Aperturas clásicas, Aperturas modernas, Defensas y sistemas y Gambitos y celadas, en lugar de recorrer solo una secuencia lineal.
- [x] Permitir elegir una rama, continuar por ella, mostrar «Fin de esta variante» al agotarla y volver a la última bifurcación; las fichas históricas mantienen su cadena lineal.
- [x] Anunciar las alternativas con probabilidad y el final de la rama durante la reproducción automática del catálogo.

## Fase 24 · Buscador de Aprender, panel explícito y scroll móvil

- [x] Añadir buscador por nombre en Aprender que consulte las fichas, el libro local y una base ampliada de 3.865 líneas de Lichess (CC0) incluida en `assets/openings/`.
- [x] Reconocer consultas en español como «gambito de rey» y nombres como Halloween o Alien, agrupar resultados por procedencia y abrir la ficha elegida en el árbol de variantes.
- [x] Mantener abierto el panel de Aprender hasta que el usuario pulse explícitamente Ocultar opciones o la X; no cerrarlo al entrar, cambiar de categoría, elegir ficha o abrir lecciones.
- [x] En móvil eliminar el scroll interno del selector y de la lista de jugadas para que la página pueda desplazarse hasta el tablero.

## Fase 25 · Avisos de transposición y tamaños de letra un 20 % mayores

- [x] Detectar por posición FEN cuándo una jugada de Aprender alcanza una apertura conocida por otro orden de jugadas, sin avisar en la línea canónica ni repetir el mismo destino.
- [x] Mostrar «Transpone a {nombre}» en la tarjeta de la rama y un recuadro escrito de transposición; añadir el aviso al texto del tutor y a la voz del narrador (también en el recorrido automático).
- [x] Aumentar un 20 % todos los tamaños de letra (base Normal: raíz 19,2 px y cuerpo 18 px), manteniendo los cinco niveles A−/A/A+/A++/A+++ y la adaptación móvil.

## Fase 26 · Narración selectiva de variantes con continuación y transposición

- [x] Limitar las alternativas que comenta el narrador de Aprender a las que superan el 15 % de probabilidad y a un máximo de 3.
- [x] Para cada alternativa relevante, mostrar una continuación breve de hasta tres jugadas e indicar si esa rama termina en una transposición conocida.
- [x] Mantener el silencio sobre alternativas con porcentaje bajo y conservar la locución natural del recorrido y las tarjetas manuales.

## Fase 27 · Pistas visuales sincronizadas con el narrador

- [x] Mostrar en el tablero las alternativas relevantes con flechas violetas mientras el narrador las explica.
- [x] Marcar en naranja las casillas amenazadas mientras el narrador habla de ellas.
- [x] Detectar sacrificios de dama o torre sin compensación inmediata y reproducir el bombazo en la casilla donde ocurre.

## Fase 28 · Transposiciones precisas y narración sin porcentajes

- [x] Eliminar el falso aviso de transposición al entrar en la Apertura Española con Bb5 u otras aperturas normales; la nota ampliada solo se emite con una transposición verificada por posición.
- [x] Sustituir en la voz las cifras de porcentaje por fórmulas naturales: «Lo más jugado en esta posición es…», «También se suele jugar…» y «Otra variante habitual pero menos frecuente es…», manteniendo los porcentajes solo en la interfaz.

## Fase 29 · Movimiento de piezas sincronizado con la narración

- [x] Animar cada jugada en el tablero mientras el narrador la menciona, en lugar de mostrar solo la posición ya alcanzada.
- [x] Previsualizar cada alternativa relevante moviendo sus piezas y continuación paso a paso con su flecha violeta, restaurando la posición base al terminar.
- [x] Mantener las marcas naranjas de amenazas y el bombazo de sacrificios mayores sincronizados con la locución.

## Fase 30 · Voz sincronizada, color de las piezas y explicaciones naturales

- [x] Sincronizar el movimiento de las piezas con los límites de palabra de la voz del sistema y con la estimación temporal de Piper o de motores sin límites.
- [x] Anunciar el color de las piezas en cada jugada y en cada alternativa («Juegan las blancas: …», «Con las negras, …») y alternar el color en las continuaciones.
- [x] Revisar los textos de la Apertura Española y de las lecciones para eliminar repeticiones: no reanunciar la jugada recién enumerada, no repetir alternativas al volver a una bifurcación y quitar frases mecánicas y amenazas duplicadas.

## Fase 31 · Glifos de ajedrez un 20 % mayores

- [x] Aumentar un 20 % el tamaño de los glifos Unicode de ajedrez en las listas de jugadas, Aprender y el buscador para mejorar su lectura en pantallas pequeñas.

## Fase 32 · Rival en plena partida, diamante sin castigo al girar y posición configurable

- [x] Añadir al panel de partida un selector de rival para cambiar en pleno juego entre Stockfish y los perfiles humanos simulados, actualizando nombre, avatar y jugadas siguientes.
- [x] Conservar la Partida Brillante al girar el tablero; el cambio de rival sí la retira con el motivo correspondiente.
- [x] Permitir en «Configurar posición» (ventana y barra compacta) elegir el turno siguiente y el color de las piezas del usuario por separado.

## Fase 33 · Amenazas por nivel, reinicio visible, diamante matizado y resumen de comentarios

- [x] Limitar el aviso hablado y visual de piezas amenazadas al nivel «Amenazas y debilidades», incluir descubiertos y marcar las amenazas mantenidas sin anunciarlas como nuevas.
- [x] Añadir un botón visible para reiniciar la partida con confirmación de pérdida de progreso.
- [x] No perder la Partida Brillante al cambiar de rival o nivel antes de empezar, ni al bajar el nivel de comentarios; aumentarlo sí la retira. Guardar y mostrar en el resumen el nivel máximo de comentarios usado.
- [x] Unificar Nivel y Rival en un único desplegable y renombrar la pestaña Entrenador como Comentarios para aclarar su diferencia con Jugadas.

## Fase 34 · Animación inversa al deshacer y avisos de amenazas persistentes

- [x] Animar el retroceso de las piezas al pulsar Deshacer y en los retrocesos de Aprender (Anterior, ruta, volver a la bifurcación, volver a la teoría y rebobinados del tutor antes de mostrar alternativas).
- [x] Mantener marcadas las piezas amenazadas en la posición actual mientras esté activo el nivel «Amenazas y debilidades», también sin voz y al cambiar de nivel, actualizando las marcas al mover o deshacer.

## Fase 35 · Glifos en comentarios y claridad del panel Comentarios

- [x] Mostrar glifos de ajedrez en «Mejor alternativa:», en las cabeceras de jugadas de los comentarios y en las jugadas SAN citadas dentro de los propios comentarios.
- [x] Evitar que las pestañas laterales queden ocultas por scroll horizontal cuando la partida está avanzada.
- [x] Quitar el botón duplicado «Pedir una pista» del panel Comentarios y explicar el selector «Tipo de comentarios» sin confundirlo con el nivel ni la fuerza de Stockfish.
