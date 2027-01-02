# Historial de cambios

Cambios publicados desde la versión 1.0.49 hasta la 1.49.12. Las versiones 1.0.50 y 1.0.51 no llegaron a publicar sus APK en GitHub Releases por fallos del workflow; este historial recupera sus cambios a partir de los commits.

## [1.49.12] - 2026-12-28

- Deshacer y rehacer animan cada jugada de la tanda en orden, con la pieza recorriendo su casilla de origen o destino en lugar de mover todas las piezas a la vez
- La animación de deshacer y rehacer respeta el ajuste de animaciones del tablero y actualiza el tablero final antes de reanudar el motor o el análisis

## [1.49.11] - 2026-12-28

- La explicación de la pista continúa la línea principal tras la respuesta del jugador cuando queda alguna pieza propia amenazada, hasta un máximo de siete jugadas, en lugar de terminar en la jugada del rival; indica cuándo la amenaza queda resuelta y, si persiste en el límite, aclara que Stockfish mantiene esa continuación como la mejor, cerrando con la valoración de la línea
- La respuesta incómoda sin intercambio y la réplica de las alternativas explican su efecto táctico concreto cuando existe y la valoración de Stockfish cuando aporta contexto

## [1.49.10] - 2026-12-28

- Filtrar atacantes y defensores por legalidad real: una pieza clavada no cuenta como atacante ni defensora; corregido el falso aviso de que el peón de g7 podía capturar al caballo de h6 estando clavado por la dama de g6
- Aplicar el mismo criterio legal a amenazas, debilidades, avisos de captura, clasificación de jugadas y selección de rivales
- Permitir volver a la partida pulsando directamente sobre el tablero mientras se muestra la explicación de una pista, además del botón Volver a la posición

## [1.49.9] - 2026-12-28

- Estabilizar el arrastre del editor simplificado de posición: eliminar la carrera de `suppressClick` que podía ignorar un segundo arrastre rápido y hacer más robusto el arrastre de la prueba E2E (scroll y movimiento previo antes de soltar)
- Reintentar una vez los tests E2E fallidos en CI para evitar que un fallo intermitente bloquee el workflow Android y la publicación de APK
- Corregir el análisis de amenazas y debilidades para que una pieza clavada no cuente como atacante ni defensora: el caballo blanco en h6 ya no se marca como expuesto ante la captura del peón de g7 clavado por la dama de g6

## [1.49.8] - 2026-12-28

- Hacer contextual la probabilidad de despiste de los rivales simulados: se reduce cuando hay una mejor jugada clara (gran diferencia con la siguiente línea, pocas opciones, jaque o táctica con captura/dama/rey) y aumenta cuando hay muchas opciones, alternativas próximas o no intervienen dama ni rey
- Limitar el tamaño del error y la temperatura de selección según esa claridad, y seguir usando las líneas MultiPV con el modelo humano también en los niveles bajos de Stockfish clásico (Aprendiz, Principiante y Aficionado) en lugar de Skill Level
- Añadir pruebas unitarias del perfil contextual y de la diferencia entre posiciones claras y ambiguas

## [1.49.7] - 2026-12-28

- Mantener los avisos y marcas de amenazas en Aprender (lecciones y catálogo), donde son parte de la explicación didáctica; la supresión de amenazas en jugadas de apertura se aplica solo en Partida, Análisis y Online

## [1.49.6] - 2026-12-28

- Quitar las fórmulas de respuesta del narrador cuando mueve el motor sin una jugada previa tuya («Voy a responder con…» y equivalentes en todos los idiomas); las fórmulas de respuesta se reservan para cuando responde a una jugada del jugador
- No anunciar si una jugada de apertura crea o no amenazas inmediatas aunque el nivel de comentarios sea Amenazas y debilidades; el comentario de amenazas vuelve fuera de la apertura
- Añadir pruebas de regresión para las frases del narrador y las amenazas en aperturas

## [1.49.5] - 2026-12-28

- Corregir el estado histórico de la explicación de pista: las alternativas solo cuentan como ya mencionadas si la voz realmente llegó a decirlas (inicio de la locución y paso por su nombre), no solo por aparecer en el texto de la pista
- Si una alternativa no se había mencionado, la explicación usa «Otra opción que Stockfish considera es…»; si se repite, la primera repetición dice «Volvemos a la alternativa que ya te mencioné…» y la segunda repetición de la misma explicación dice «Volvemos a la otra alternativa que ya te mencioné…»
- La explicación actualiza el estado al pronunciar sus propias alternativas para que una explicación posterior sepa lo que ya se dijo; el estado se reinicia al cambiar de jugada o pedir otra pista
- Añadir pruebas unitarias y funcionales para las alternativas no mencionadas, la primera y la segunda repetición y el inicio real de la voz

## [1.49.4] - 2026-12-28

- Cambiar la fórmula de repetición de alternativas en la explicación de pista: «Volvemos a la otra alternativa que ya te mencioné» en lugar de «Volvemos a la alternativa que ya te mencioné»

## [1.49.3] - 2026-12-28

- Mostrar el indicador de generación de audio solo durante la primera síntesis de cada voz; en las locuciones posteriores ya no reaparece, y se reinicia si falla el motor o cambia la voz
- Adelantar en Análisis la preparación del audio de la siguiente jugada mientras se reproduce la locución actual
- Impedir que la narración neutral de Online o la de una jugada del rival especule con alternativas tentadoras o menciones a jugadas aún no realizadas; `describeMove` en modo neutral tampoco añade consejos ni alternativas de jugador
- Añadir pruebas de regresión para la primera generación de audio, la preparación adelantada y la partida con negras sin jugadas futuras narradas

## [1.49.2] - 2026-12-28

- Sacar el desplegable **Narración** de la pestaña Comentarios de Análisis y dejarlo siempre visible en el panel lateral; por defecto queda en **Completo** para narrar todas las jugadas al estar activado, con **Jugadas clave** como opción expresa
- Añadir el control visible **Narración** en Lecciones, fichas del Catálogo y Partida, sincronizado con la activación global del narrador; Online mantiene su selector **Narrador** en la barra del tablero
- Añadir una prueba funcional que comprueba que el control de narración está visible sin abrir Comentarios y que su cambio se refleja en los ajustes

## [1.49.1] - 2026-12-28

- Corregir la reproducción del análisis en modo **Jugadas clave**: antes avanzaba por las jugadas sin clasificar y podía saltarse jugadas clave; ahora espera a la clasificación pendiente de cada jugada antes de decidir si se narra
- Preparar la locución antes de mover la pieza y esperar siempre a que termine la voz antes de avanzar a la siguiente jugada; las jugadas no narradas avanzan a un ritmo más pausado
- Añadir una prueba funcional de regresión que comprueba que la reproducción no avanza sin clasificación, prepara la voz antes de mover y permanece en la jugada hasta que termina la locución

## [1.49.0] - 2026-12-28

- Mostrar un indicador persistente de carga de la voz neuronal con spinner, barra de progreso y porcentaje mientras Piper descarga el modelo, lo inicializa o genera audio; sustituye al aviso fugaz que desaparecía a los pocos segundos y se oculta cuando la voz está lista, empieza a sonar o falla
- Iniciar la precarga de Piper en cuanto arranca la aplicación si está seleccionado el motor neuronal con narración y sonido activos, sin la espera artificial anterior; con la voz del sistema o el modo automático no se precarga nada
- Restaurar y ampliar **Explicar jugada** en Análisis, Lecciones, fichas del Catálogo (incluidas las partidas históricas) y Partida local: en cada pantalla adapta la introducción, la idea explicada y el cierre al contexto de la lección, la ficha, el comentario del tutor o la partida
- Añadir en Partida el botón Explicar jugada para la última jugada y un botón en cada comentario del tutor para explicar cualquier jugada, pausando los relojes durante la explicación y restaurando después la posición y el reloj; en Lecciones y Catálogo se explica el paso seleccionado
- Si no hay análisis de Stockfish disponible, la explicación se limita a los hechos comprobables y a la idea del contexto sin atribuir una valoración al motor

## [1.48.0] - 2026-12-28

- Añadir **Explicar jugada** en el análisis de partidas (barra de herramientas y tarjeta de comentarios): explica en voz alta y con animaciones qué hizo la jugada, su idea, la valoración de Stockfish y las opciones disponibles
- Destacar las jugadas malas: imprecisión, error o error grave con la pérdida estimada en puntos; mostrar la mejor opción de Stockfish con su continuación, la respuesta del rival que castiga el error y hasta dos alternativas con su diferencia de evaluación
- Reconocer las jugadas interesantes para humanos que no son la primera opción de Stockfish, por ejemplo al analizar partidas históricas

## [1.47.0] - 2026-12-28

- Precargar en segundo plano la voz neuronal Piper al iniciar la aplicación, solo si en Ajustes está seleccionado el motor Piper, la narración está activada y hay sonido; con voz del sistema o automática no se prepara nada
- Preparar la primera frase de la primera locución al cargar un análisis y al mostrar lecciones o fichas de Aprendizaje, cachear el WAV sintetizado y hacer que la reproducción espere a esa preparación antes de avanzar el tablero o empezar a hablar
- Reutilizar el audio cacheado de Piper en `speak` para arrancar sin volver a sintetizar la primera frase

## [1.46.1] - 2026-12-28

- Animar las piezas al pulsar Rehacer con la misma transición que al deshacer, respetando el ajuste de animaciones del tablero

## [1.46.0] - 2026-12-27

- Mover el cuadro **Explicación de la pista** al panel lateral, junto al tablero, y ocultar mientras dura la explicación los controles y pestañas de ese panel para dejar sitio al texto
- Acumular en el cuadro todas las frases habladas de la explicación como un guion visible, resaltando la línea actual, en lugar de sustituir cada frase por la siguiente; al terminar se muestran todas las líneas y el aviso final sin recortes
- Variar las fórmulas de valoración de la pista para no repetir «claramente»: «bastante mejor», «muy por detrás» y «muy por encima»

## [1.45.0] - 2026-12-27

- Hacer que el narrador reconozca las repeticiones en la explicación de la pista: al pulsar Explicar pista retoma la pista ya dada («Retomamos la pista que te acabo de dar»), las alternativas que ya se mencionaron usan «Volvemos a la alternativa que ya te mencioné» y una defensa que reaparece se presenta con «como ya vimos» en lugar de repetirla como si fuera nueva

## [1.44.1] - 2026-12-27

- Corregir la explicación de pista cuando se añadió la respuesta prevista del rival: cada alternativa se divide ahora en dos pasos animados, la jugada alternativa y la respuesta del rival, cada uno con su propia flecha y subtítulo; antes la respuesta se mencionaba en la voz sin mover pieza ni mostrar flecha

## [1.44.0] - 2026-12-26

- Aprovechar más evaluaciones de Stockfish en la explicación de pista: la respuesta incómoda se etiqueta como casi igual, algo inferior o bastante inferior para el rival según la diferencia con la evaluación principal, y se descarta si el motor la ve demasiado buena para el rival o claramente inferior para el jugador; cada alternativa puede narrar la respuesta prevista del rival según su PV
- Añadir hechos de clavada (contra rey o dama) y peón pasado al constructor de frases, con sus pruebas unitarias

## [1.43.0] - 2026-12-26

- Sustituir las frases cerradas de la explicación de pista por un constructor paramétrico (`hintPhraser.js`): extrae hechos estructurados (captura, jaque, amenaza, defensor, abandono de casilla atacada, balance material, evaluación) y los combina con concordancia de género en español, conectores y realización por pasos
- El veredicto del sacrificio de calidad se ensambla ahora a partir de cláusulas independientes (premisa, ventaja previa, balance, resultado en la línea principal, recaptura y nota de la dama), en lugar de depender de una frase fija por variante; se conservan las claves de interfaz y se retiran las frases internas duplicadas
- Añadir pruebas unitarias del constructor de frases en español e inglés

## [1.42.0] - 2026-12-26

- Reforzar la corrección de la explicación de la pista: la respuesta incómoda solo se muestra si el análisis de Stockfish la respalda (se descarta si sin evaluación o si es claramente inferior para el rival), el balance distingue si la línea principal toma o no la torre, se detectan jugadas que abandonan una casilla atacada y las frases genéricas se atribuyen a la valoración de Stockfish sin inventar causas estratégicas
- Añadir pruebas unitarias para el descarte de respuestas incómodas graves y para el veredicto cuando la línea principal sí captura la torre

## [1.41.0] - 2026-12-26

- Ampliar la explicación de la pista para los sacrificios de calidad: si el rival insiste en tomar la torre tras el doblete, anima la captura y la recaptura, calcula el balance material y aclara que entregar la calidad no compensa el peón; Stockfish no espera ese cambio en su línea principal y, aun produciéndose, la ventaja material sigue siendo suficiente. También explica que la dama puede salir de su casilla para recapturar sin dar la vuelta a la partida

## [1.40.0] - 2026-12-26

- Añadir el botón Rehacer tras deshacer: reaparece cuando hay jugadas deshechas, restaura la jugada o tanda deshecha con relojes y análisis guardados, avanza por tandas y se limpia al hacer una jugada nueva; rehacer invalida la Partida Brillante con motivo `redo`
- Añadir **Explicar pista** después de pedir una pista: pausa el reloj, narra y anima la línea principal de Stockfish, una respuesta incómoda del rival (por ejemplo, un doblete aunque la pieza esté defendida) y las alternativas consideradas; el panel indica el paso, mantiene el tablero bloqueado y ofrece **Volver a la posición** para reanudar la partida
- Añadir `src/core/hintWalkthrough.js` y los textos naturales en español e inglés para la explicación de la pista, con pruebas unitarias y E2E

## [1.39.0] - 2026-12-26

- Añadir diagnóstico local de bloqueos: registra en el navegador las últimas acciones, eventos de partida y motor, errores de voz, tareas lentas y uso de memoria cada 15 s; detecta cierres anormales y avisa al arrancar. En Ajustes → Datos y partidas se puede descargar el informe JSON o borrar el registro; no se envía automáticamente
- Instrumentar el arranque, la navegación, `GameView` (partidas, jugadas, deshacer, pistas, análisis y final), `EngineClient` (errores, búsquedas lentas y timeouts), la inicialización de Stockfish y los errores de voz para facilitar el diagnóstico de futuros bloqueos

## [1.38.3] - 2026-12-25

- Suavizar las frases del narrador en español: quitar «fíjate bien» de la respuesta al jugador y sustituir la interjección especial por una transición que enlaza con la explicación

## [1.38.2] - 2026-12-25

- Renombrar la insignia «Partida Diamante» a «Partida Brillante» en todos los textos visibles (español e inglés), manteniendo las claves internas `diamond` por compatibilidad

## [1.38.1] - 2026-12-25

- Aclarar el menú de Nueva partida: rival agrupado en Motor, Humano con niveles y Humanos de estilo fijo, con descripciones; el nivel se elige después del rival y se etiqueta como Nivel de Humano Lichess cuando corresponde

## [1.38.0] - 2026-12-25

- Añadir el rival Humano Lichess con ocho niveles por franja de rating: memoria de aperturas real de Lichess con token personal y caché, libro local offline con las líneas Lichess/OPENINGS, modelo humano calibrado y perfiles clásicos recalibrados; selector de rival y nivel unificado

## [1.37.0] - 2026-12-25

- Añadir el botón Guardar en la barra del tablero: guarda la posición actual con nombre opcional y permite Guardar y seguir jugando, Guardar y analizar o Guardar y salir para retomarla o analizarla desde Biblioteca

## [1.36.2] - 2026-12-24

- Corregir los marcadores de piezas capturadas: cada bando muestra las piezas que ha capturado, ordenadas por valor, también en Análisis y al deshacer jugadas

## [1.36.1] - 2026-12-24

- Recuperar el narrador tras varias partidas: reintentos y autorrecuperación de Web Speech, respaldo mutuo entre voz del sistema y Piper, reciclado del Worker Piper ante errores o bloqueos aunque haya cancelaciones y recreación/limpieza del audio

## [1.36.0] - 2026-12-24

- Añadir catorce estilos de piezas con seis juegos importados de Lichess: Tatiana, Staunty, Monarchy (WebP), Governor, Gioco y Fresca, con soporte de extensiones SVG/WebP, atribución y aviso de licencias CC BY-NC-SA 4.0

## [1.35.2] - 2026-12-24

- Clarificar instalación PWA en Edge Android y conservar la voz al cambiar nivel de comentarios

## [1.35.1] - 2026-12-24

- Aclarar el aviso de recaptura del tutor

## [1.35.0] - 2026-12-24

- Flechas temporales de 0,5 s para las alternativas de la pista sincronizadas con la voz

## [1.34.0] - 2026-12-24

- La pista narra hasta dos alternativas MultiPV casi igual de buenas

## [1.33.0] - 2026-12-23

- Narrador explica la pista con motivos tácticos y evaluación

## [1.32.2] - 2026-12-23

- El altavoz general silencia y regula al narrador, también en Piper

## [1.32.1] - 2026-12-23

- Restringir alternativas del catálogo a la familia de cada apertura

## [1.32.0] - 2026-12-23

- Zoom de página, recorrido configurable y árboles por familia

## [1.31.2] - 2026-12-23

- Quitar coletillas genéricas del narrador ampliado

## [1.31.1] - 2026-12-23

- Narración de análisis en Comentarios y aviso de clavadas

## [1.31.0] - 2026-12-23

- Análisis narrado con modos, variantes animadas y amenazas

## [1.30.2] - 2026-12-23

- Pistas y rivales consideran repeticiones y tablas

## [1.30.1] - 2026-12-23

- Narrador estable ante jugadas rápidas

## [1.30.0] - 2026-12-23

- Análisis sin duplicaciones y con autoguardado
- Detener el análisis antes de crear el analista no reactiva la fase

## [1.29.0] - 2026-12-22

- Veta de madera horizontal o vertical

## [1.28.0] - 2026-12-22

- Texturas de madera por color para los tableros

## [1.27.0] - 2026-12-22

- Primera frase Piper prioritaria y resto encolado en el Worker

## [1.26.0] - 2026-12-22

- Copiar y recuperar la partida completa como texto

## [1.25.0] - 2026-12-22

- Deshacer animado, amenazas persistentes y panel Comentarios claro

## [1.24.0] - 2026-12-22

- Amenazas por nivel con descubiertos, reinicio visible, diamante con comentarios y resumen

## [1.23.0] - 2026-12-22

- Rival en partida, diamante al girar y turno/piezas del usuario en Configurar posición

## [1.22.1] - 2026-12-22

- Glifos de ajedrez un 20 % mayores en listas y Aprender

## [1.22.0] - 2026-12-22

- Voz sincronizada con las piezas, color narrado, textos naturales y figurinas blancas/negras

## [1.21.0] - 2026-12-21

- Mover piezas y previsualizar alternativas mientras narra Aprender

## [1.20.0] - 2026-12-21

- Transposiciones precisas y narración natural sin porcentajes

## [1.19.0] - 2026-12-21

- Pistas visuales de narración (alternativas, amenazas y bombazo) en el tablero

## [1.18.1] - 2026-12-21

- Pulir la redacción de las variantes narradas con continuación

## [1.18.0] - 2026-12-21

- Narrador selectivo de variantes relevantes con continuación y transposición

## [1.17.0] - 2026-12-21

- Avisar de transposiciones en Aprender y aumentar un 20 % los tamaños de letra

## [1.16.0] - 2026-12-21

- Buscador de aperturas y gambitos en Aprender con base ampliada, panel explícito y scroll móvil

## [1.15.0] - 2026-12-21

- Navegación en árbol de aperturas, defensas y gambitos en el catálogo

## [1.14.1] - 2026-12-21

- Mostrar las alternativas de Siguiente desplegadas junto a los controles de la lección

## [1.14.0] - 2026-12-21

- Navegador de lecciones con Anterior/Siguiente, probabilidades por alternativa y narración natural del recorrido

## [1.13.1] - 2026-12-21

- Mostrar la flecha de la jugada seleccionada en Análisis y Aprender

## [1.13.0] - 2026-12-21

- Análisis de la partida en la interfaz normal con gráfica, pasada rápida y refinado en workers; recuperar Partida Diamante al volver al inicio

## [1.12.0] - 2026-12-21

- Notación figurina en la lista de jugadas, Partida Diamante y tamaño de letra Gigante

## [1.11.1] - 2026-12-21

- Presentación hablada, diamante y clasificación de Chess960

## [1.11.0] - 2026-12-21

- Jugar Chess960 en la partida normal con VariantChess, Stockfish 960 y retirada de la vista antigua

## [1.10.0] - 2026-12-20

- Integrar Chess960 en Configurar posición y retirar su tarjeta de Inicio

## [1.9.1] - 2026-12-20

- Navegación clara por el árbol de lecciones con ruta, ramas y fin de variante

## [1.9.0] - 2026-12-20

- Recorrido guiado de todas las variantes de cada lección en profundidad o anchura
- No robar el foco al importar PGN por URL mientras se escribe

## [1.8.1] - 2026-12-20

- Símbolos de peón y panel lateral derecho colapsable en Aprender

## [1.8.0] - 2026-12-20

- Integrar Explorador en Jugadas reales y ampliar históricas de Lichess con notación figurina

## [1.7.2] - 2026-12-20

- Narrar la jugada en Explorador, Análisis, Chess960 y comentarios de partida

## [1.7.1] - 2026-12-20

- Aprender anuncia siempre la jugada antes del comentario

## [1.7.0] - 2026-12-20

- Posición inicial por partida en Configurar posición con aperturas y FEN

## [1.6.2] - 2026-12-20

- Reiniciar partida con diálogo para guardar o descartar el progreso

## [1.6.1] - 2026-12-20

- Retirar el tipo de tutor del menú de Nueva partida

## [1.6.0] - 2026-12-20

- Jugada Diamante, cambio de nivel en partida, botón Pizarra y alineación del panel

## [1.5.0] - 2026-12-20

- Voz Piper por fragmentos con cancelación, reloj desde el primer movimiento y avisos de opciones online

## [1.4.0] - 2026-12-20

- Modo único de partida con evaluación y profundidad de comentarios en directo; pestaña Jugadas reales de Lichess

## [1.3.0] - 2026-12-20

- Barras simplificadas de Emitir o grabar y Configurar posición sobre el tablero, con modo ampliado en Ajustes

## [1.2.3] - 2026-12-20

- Volumen Piper en vivo y refresco de caché del service worker

## [1.2.2] - 2026-12-20

- Control de volumen del narrador en Ajustes de voz

## [1.2.1] - 2026-12-20

- Trazo libre por arrastre, efectos por colocación, pausa TTS selectiva y sin chip de evaluación sobre el tablero

## [1.2.0] - 2026-12-20

- Estudio de emisión integrado sobre partida/análisis, repetición PGN con URL, variaciones y evaluación Stockfish

## [1.1.4] - 2026-12-20

- Narración inicial completa, pausa antes de casillas y sin alternativas del rival

## [1.1.3] - 2026-12-20

- Tolerar HTML antiguo cacheado al cargar Modo emisión

## [1.1.2] - 2026-12-19

- Tamaño de letra, scroll móvil sin saltos y portugués (Brasil)

## [1.1.1] - 2026-12-18

- Arrastrar una casilla vacía del tablero desplaza la página
- Restaurar package-lock y actualizar solo la versión raíz

## [1.1.0] - 2026-12-18

- Modo emisión con pizarra, fantasmas, efectos, OBS y mando remoto

## [1.0.63] - 2026-12-18

- Validar posiciones compatibles con Stockfish antes de jugar o analizar

## [1.0.62] - 2026-12-18

- Mostrar y narrar el ritmo de juego al iniciar la partida

## [1.0.61] - 2026-12-18

- Configurar posición en Inicio, Partida, Análisis y Sala online

## [1.0.60] - 2026-12-18

- Extraer utilidades, documentar módulos y actualizar docs

## [1.0.59] - 2026-12-18

- Casillas cuadradas y arrastre libre en el editor de posiciones

## [1.0.58] - 2026-12-18

- Explorador de jugadas y editor visual de posiciones

## [1.0.57] - 2026-12-18

- Repertorio con práctica y repetición espaciada

## [1.0.56] - 2026-12-18

- Explorador en árbol con evaluación Stockfish y pestaña Base en partidas

## [1.0.55] - 2026-12-18

- Feedback con respuestas y panel admin con ADMIN_TOKEN

## [1.0.54] - 2026-12-18

- Distinguir títulos propios de los automáticos y publicar 1.0.54

## [1.0.53] - 2026-12-18

- Informe de errores detallado con envío y caché offline v2

## [1.0.52] - 2026-12-18

- Restaurar avisos de actualización y publicar versión 1.0.52

## [1.0.51] - 2026-12-18

- Normalizar flags de jugada en la narración para no bloquear el jaque mate
- Finales gráficos, análisis guardado, volumen y cierre de partida
- Unificar catálogo y lecciones interactivas en Aprender

## [1.0.50] - 2026-12-18

- Orientar amenazas y debilidades del narrador según quién mueve
