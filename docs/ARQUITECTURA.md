# Arquitectura

La aplicación es un SPA estático sin framework: HTML, CSS y módulos ES nativos. No hay proceso de build ni dependencias de ejecución salvo Node.js para servir archivos. Esta decisión mantiene el proyecto fácil de inspeccionar, depurar y extender.

## Capas

### Núcleo (`src/core`)

- `game.js` envuelve `chess.js` y añade relojes, historial, comentarios, resultado, PGN y serialización. La fuente de verdad de las reglas es `chess.js`; no se reimplementan movimientos legales.
- `engine.js` es un cliente UCI para un Web Worker de Stockfish. Gestiona init, opciones, búsquedas, cancelación, timeout y parsing de `info`/`bestmove`. No contiene lógica de ajedrez.
- `analyst.js` añade cola con prioridades, caché por FEN y profundidad, conversión de PV UCI a SAN y análisis sintético de posiciones terminales. La evaluación siempre se ejecuta con Skill 20.
- `quality.js` clasifica cada jugada comparando evaluaciones antes/después y detecta jugadas de libro, forzadas y sacrificios brillantes.
- `coach.js` genera las explicaciones en lenguaje natural a partir del movimiento, la posición, la táctica inmediata, el final y la alternativa de Stockfish. Toda la frase se compone con claves i18n.
- `openings.js` contiene 99 líneas legales con ECO, nombre e idea, índice por FEN para el libro del motor y detección por prefijo SAN.
- `tutors.js` define los cinco perfiles de tutor y su probabilidad de usar el libro de aperturas. El perfil se guarda en la partida y modifica las frases del coach, no la fuerza del análisis.
- `endgames.js` detecta tipos de final y devuelve claves de consejos, no texto.
- `report.js` construye la línea temporal desde PGN, calcula precisión y agrega el informe.
- `storage.js` y `settings.js` encapsulan localStorage con versiones; `i18n/` contiene once diccionarios (es, en, pt, fr, de, it, ru, ro, ca, gl y eu) y el aplicador de traducciones estáticas.
- `levels.js` y `util.js` contienen datos y utilidades puras.
- `hub.js` normaliza la URL del hub y `moveText.js` comparte los títulos legibles de jugadas y el formato de porcentajes.
- `analysisSnapshot.js` serializa y restaura el análisis guardado con la partida; `updateCheck.js` compara versiones semver y resuelve `version.json` en web o apps nativas.
- `feedback.js`, `errorReport.js`, `titles.js` y `repertoire.js` aíslan respectivamente el feedback anónimo, los informes de error, la detección de títulos personalizados y el repertorio con repetición espaciada.
- `catalog.js`, `catalogExtra.js` y `catalogLichess.js` reúnen las 67 fichas en ocho categorías, incluida «Lecciones interactivas» y el grupo «Partidas destacadas de Lichess» dentro de «Jugadas históricas»; `lessons.js` conserva los árboles de las cuatro lecciones, `lessonTraversal.js` enumera todas las rutas hoja, las ordena en profundidad o anchura y estima `branchProbabilities` (suma 100) para cada alternativa, y `lessonsView.js` se usa solo dentro de la categoría de Aprender con reproducción guiada de todas las variantes; el navegador manual ofrece Anterior/Siguiente con menú de alternativas y porcentajes cuando hay bifurcación, y el recorrido automático narra solo las alternativas relevantes (>15 %, máximo 3) con fórmulas naturales sin porcentajes y con color («Con las blancas, lo más jugado…», «Con las negras, también se suele jugar…», «Con las blancas, otra variante menos frecuente…»), su continuación breve alternando el color de cada movimiento, final de rama y retorno a la bifurcación; al volver a una bifurcación ya explicada no repite el listado de alternativas. Cada paso anuncia la jugada con su color («Juegan las blancas: Peón a e4.») y, si la jugada ya se anunció entre las alternativas, mantiene el color y omite repetir su nombre. `catalogVariations.js` construye un árbol común con las líneas de las fichas de aperturas, defensas y gambitos y del libro de aperturas y lo recorta al prefijo de la familia de la ficha (`variationFamilyPrefix`/`scopeTree`): la Española solo recorre `e4 e5 Nf3 Nc6 Bb5` y no mezcla la Italiana; `CatalogView` lo usa para que Siguiente abra alternativas con probabilidad estimada en esas fichas, continúe por la rama elegida y muestre fin de variante y retorno a la última bifurcación, con selector de recorrido `#catalog-traversal` (`TraversalControl`: línea principal, profundidad o anchura, cambiable en caliente); las fichas históricas mantienen su cadena lineal. `LessonsView` reutiliza `TraversalControl` en `#lessons-traversal` y reinicia la reproducción guiada si cambia el modo. `catalogSearch.js` indexa las fichas, el libro local y los cinco TSV de `assets/openings/` (3.865 líneas de `lichess-org/chess-openings`, CC0): normaliza y traduce consultas en español, busca por nombre o ECO, agrupa resultados locales y de la base ampliada, y al elegir uno de esos resultados registra su línea en el árbol común. El panel de Aprender permanece abierto hasta que se pulsa el botón de opciones o la X; en móvil el selector y la lista de jugadas no crean scroll interno, de modo que la página llega al tablero. `openingTranspositions.js` detecta con el índice precalculado `openingTranspositionsData.js` (posición FEN y huella del orden canónico) cuándo una jugada llega a una apertura conocida por otro orden: las ramas de `LessonsView`/`CatalogView` muestran «Transpone a …», el paso y la voz del tutor añaden la explicación de transposición y se evita repetir el mismo destino. `branchNarration.js` filtra la locución de alternativas a las que superan el 15 % (máximo 3), calcula una continuación breve de hasta tres jugadas por la rama principal y comprueba si esa continuación llega a una transposición; cada entrada conserva el color de la jugada y el narrador usa fórmulas naturales con color por relevancia (`tourMostPlayed`, `tourAlsoPlayed`, `tourLessFrequent`) más `tourBranchContinuesFirst`/`Next`/`Last` para alternar el color de la continuación, sin leer porcentajes ni listar variantes irrelevantes. `tutorSpeech.js` construye la locución de estudio con `Juegan las blancas: …` / `Juegan las negras: …`, limpia frases mecánicas o repetidas y ofrece `studySpeechWithoutMove` para no repetir la jugada recién anunciada; `coach.js` evita duplicar la misma amenaza o la nota de libro cuando ya se anunció la apertura. En `coach.js`, la nota ampliada de transposición solo aparece si se le pasa una transposición verificada por `findOpeningTransposition`. `narrationCues.js` extrae las casillas de las frases de amenaza/debilidad y detecta sacrificios de dama o torre sin compensación inmediata; `narrationMarks.js` aplica al tablero las flechas violetas (`rgba(192,132,252,.96)`), las marcas naranjas de casillas amenazadas (`#ff7a1a`) y el bombazo en la casilla del sacrificio. En la reproducción de `LessonsView` y `CatalogView`, `animateBoardStep` mueve la pieza cuando la voz alcanza la jugada anunciada, y `previewBoardLine` previsualiza cada alternativa moviendo cada jugada de la rama y su continuación cuando la locución llega a su frase, con su flecha, restaurando la posición real al acabar. `speechSync.js` coordina ambas vistas con los límites de palabra de Web Speech (`utterance.onboundary`) y con los límites aproximados que emite Piper a partir del tiempo de audio; si el motor no los emite, estima el instante según los caracteres hasta la jugada. Las marcas se retiran al terminar cada locución.

### Interfaz (`src/ui`)

- `board.js` es el único responsable de dibujar el tablero, piezas, coordenadas, selección, arrastre, promoción visual, resaltados y flechas. Recibe FEN y movimientos legales; no calcula reglas ni elige jugadas. Las casillas combinan color y textura de madera opcional (por color, con la misma veta continua de 800 % entre casillas); `applyBoardAppearance` y `applyBoardWood` propagan la apariencia.
- `gameView.js` orquesta una partida: tablero, relojes, motor de juego, pistas, coach, undo, guardado y modales.
- `analysisView.js` orquesta el análisis: navegación, análisis por posición, informe, líneas del motor, coach y demostraciones.
- `homeView.js`, `libraryView.js`, `settingsView.js` y `onlineView.js` son vistas independientes con su propio estado de presentación. `onlineView` reutiliza `ChessBoard` y recibe solo instantáneas autoritativas del servidor.
- `render.js` centraliza el render de barras de jugador, listas de jugadas y tarjetas de final.
- `speech.js` encapsula la Web Speech API, la selección de voz por idioma, el selector manual y la cancelación de la locución; reenvía `onStart` y `onBoundary` (límites de palabra) a las vistas que sincronizan animaciones. Encadena jugadas rápidas dejando 50 ms entre `cancel()` y `speak()`, conserva la utterance activa, ignora eventos tardíos de locuciones reemplazadas y reintenta una vez si el motor no arranca; `SpeechPlayer` da prioridad a la última petición y evita que un fallback antiguo de Piper cancele la locución vigente. `onlineClient.js` gestiona el WebSocket, los tokens, el ping y la reconexión; `voiceChat.js` gestiona una malla WebRTC de audio con señalización por la sala.
- `components.js` contiene modales accesibles, toasts, selector de promoción y barra de evaluación.
- `main.js` es el compositor: navegación, ajustes, idiomas, sesión, biblioteca, motores compartidos y diálogos comunes. También integra actualizaciones manuales/automáticas, cierre ordenado de partidas, feedback, informe de errores y sincronización del perfil.
- `gameBookPanel.js` concentra el antiguo Explorador dentro de la pestaña «Jugadas reales» de la partida: base de maestros, evaluación Stockfish, enlaces a partidas reales, repertorio y reproducción de respuestas; `boardEditorView.js` edita posiciones; `repertoireView.js` guarda y repasa líneas; `feedbackView.js` y `errorReportView.js` gestionan los diálogos de Ayuda y errores; `catalogView.js` integra catálogo, lecciones y el panel de jugadas con notación figurina; `traversalControl.js` compartido por `LessonsView` y `CatalogView` ofrece los modos de recorrido. En Ajustes y cabecera, `settings.js`/`main.js` aplican el zoom persistente de página (`PAGE_ZOOMS`, `--page-zoom`) sin depender del zoom nativo del navegador.

### Estilos (`src/styles`)

`base.css` define tokens, tipografía, componentes y modales; `board.css` el tablero y sus capas, combinando color y textura de madera por casilla mediante variables CSS; `screens.css` las pantallas, el layout de juego/análisis y las media queries; las doce texturas SVG originales (seis maderas en veta horizontal y vertical) viven en `assets/textures/wood/`. `stream.css` la paleta flotante del estudio de emisión, la capa sobre el tablero activo, la fuente OBS y el mando remoto. El tema claro/oscuro se resuelve con variables CSS y `data-appearance`; `data-text-size` ajusta `--ui-scale` (escala global, con todos los tamaños un 20 % por encima de la base anterior: Normal 1 → raíz 19,2 px y cuerpo 18 px) y `--text-boost` (refuerzo absoluto que beneficia más a los textos pequeños) y los botones/listas permiten salto de línea y crecimiento vertical. Las vistas de juego/análisis usan `overflow-anchor: none` y solo desplazan el `scrollTop` de sus listas internas, evitando saltos de página al repintar tras deshacer o pedir pista.

### Estudio de emisión (`src/core/streamStudio.js`, `src/core/streamSync.js`, `src/core/twitchChat.js`, `src/ui/stream*.js`, `src/styles/stream.css`)

- `StreamView` ya no es una pantalla aparte ni tiene botón en la cabecera: se abre desde el botón «Pizarra» (o «Emitir o grabar» en modo ampliado) situado junto a «Configurar posición» en la barra del tablero (partida, análisis y sala online). Por defecto muestra una barra compacta bajo esos botones con explosión, rayo, flecha con cuatro colores, mano, borrador, deshacer y cierre; `expandedGameTools` en Ajustes → Visualización recupera la paleta flotante ampliada. El botón «Configurar posición» usa por defecto `InlineBoardEditor` para arrastrar piezas y goma directamente sobre el tablero activo, con selector de posiciones de apertura, FEN generada y carga de FEN (con Jugar/Analizar/Cancelar); en Partida añade Chess960 y el botón Otra Chess960, mientras que en Análisis mantiene solo posiciones estándar. Activando `expandedGameTools` vuelve el editor en ventana con las mismas opciones. El estudio sigue trabajando sobre la partida local, la sala online o el análisis/repetición activos. `resolveSource` lee su FEN, orientación y tablero; `StreamBoardOverlay` dibuja solo anotaciones y efectos sobre ese tablero real sin sustituirlo ni superponer evaluación. Flechas, líneas, círculos, recuadros y lápiz se trazan arrastrando con coordenadas libres; los efectos se colocan pulsando en el tablero tras elegirlos. Los punteros solo se capturan con una herramienta de dibujo o un efecto armado; con `hand` la partida sigue siendo jugable. La capa `marksByFen` conserva las marcas al volver a una posición.
- La reproducción de una partida grabada usa el PGN del análisis (archivo local, texto pegado, biblioteca o URL con `fetch`), su navegación adelante/atrás y el panel de evaluación Stockfish. La herramienta de variación crea una línea legal desde la posición actual: la vista activa y OBS muestran la posición variada, se evalúa con Stockfish y la partida/repetición original permanece intacta.
- `StreamStage` es la fuente OBS/mando remoto y comparte con la capa activa el renderizado de anotaciones (`renderStreamAnnotations`) y los efectos; no superpone chips de evaluación. `BroadcastView` y `RemoteView` son consumidores del estado sincronizado; `GameView`, `AnalysisView` y `OnlineView` exponen `setStreamVariation` para la vista previa temporal y montan las barras simplificadas o los hosts ampliados.
- La partida local es un único modo: `HomeView` inicia siempre `mode: 'engine'` y `GameView` decide en caliente si muestra evaluación Stockfish (`settings.showEval`) y qué profundidad de comentarios usar (`commentaryLevel`: `off`, `normal`, `extended`, `threats`) mediante los controles `#game-show-eval` y `#game-commentary-level` del panel lateral. `needsAnalysis()` combina ambas opciones; desactivar evaluación no impide los comentarios y desactivar comentarios no oculta la evaluación. Las listas de jugadas de partida, análisis y sala online usan notación figurina (`♞f3`, `♟e4`, `♚O-O`) con `figurineSan`. La pestaña «Comentarios» (`tabCoach`) alberga el feed del tutor y un selector claramente etiquetado «Tipo de comentarios» (estilo del tutor, sin relación con el nivel de Stockfish); «Jugadas» muestra la lista de movimientos. Las pestañas se envuelven cuando no caben en el panel, sin scroll horizontal que oculte otras pestañas. Los avisos de amenazas (texto y marcas naranjas) solo se generan con `commentaryLevel: 'threats'`; en partida las marcas naranjas de la última jugada se mantienen visibles mientras el nivel siga activo (`persistentThreatSquares`/`syncPersistentThreatMarks`), también sin voz: `moveThreatAnalysis` compara las piezas atacadas antes y después de la jugada, incluye los descubiertos en `created` y deja las mantenidas en `all`/`maintained` para marcarlas sin que el narrador diga que se han creado. La pestaña «Jugadas reales» (`GameBookPanel`) consulta la base de maestros online de Lichess para mostrar las respuestas más frecuentes de partidas reales, enlaces a partidas reales y, a petición, evaluación Stockfish y veredictos; permite previsualizarlas, jugarlas y guardar la línea en el repertorio. El selector único `#game-rival-select` reúne a Stockfish con cada nivel (`standard:<nivel>`) y los perfiles humanos simulados; permite cambiar en directo la fuerza o el perfil del rival actualizando su nombre, avatar y las jugadas siguientes. La **Partida Diamante** es una insignia de juego limpio persistida en cada registro: nace activa con posición inicial estándar o con una posición Chess960 generada y se pierde de forma irreversible al usar pista, «Jugadas reales», configurar posición, deshacer, cambiar el nivel o el rival durante la partida o aumentar el nivel de comentarios; bajar el nivel de comentarios y girar el tablero no la retiran, y cambiar de rival o nivel antes de la primera jugada tampoco. Cada partida guarda `commentaryMax`, el nivel máximo de comentarios usado, que se muestra en el resumen de la partida guardada. el panel, el resultado, la biblioteca e Inicio muestran la insignia o el motivo de pérdida; si se deshace hasta la posición inicial válida se recupera como partida nueva. La posición inicial ya no es un ajuste global: «Jugar» en Inicio parte siempre de `STANDARD_START_FEN`; para otra posición se elige en «Configurar posición» (aperturas, edición visual o FEN) y se aplica solo a esa partida o sala; el editor permite decidir por separado el turno siguiente y las piezas del usuario (blancas o negras), tanto en la ventana como en la barra compacta. `GameView` guarda el `startFen` real en `gameConfig`: «Reiniciar partida» lo conserva y «Empezar otra partida» vuelve a la posición estándar; `OnlineView.selectedStartFen` se usa solo para la próxima sala y se restablece al entrar en ella. «Configurar posición» en Inicio y Partida ofrece además **Chess960 (posición aleatoria)** y el botón **Otra Chess960**; al jugar, `App.startGame({ chess960: true, startFen })` crea un `Game` con `VariantChess` (chessops) dentro de `GameView`, de modo que la partida usa la interfaz normal: tablero, relojes, motor Stockfish con `UCI_Chess960`, evaluación y tutor con `Analyst` en modo 960, narración, pistas, deshacer, reinicio, guardado y PGN con etiquetas `Variant`/`FEN`. En la partida normal, cuando `analysisEnabled` está activo, se muestra al final de `#screen-game` la tarjeta `#game-analysis-panel` con la gráfica de evaluación (`evalGraph.js`) y la precisión; al reanudar una partida o cargarla en Análisis, `GameAnalysisRunner` ejecuta en el Worker de `App.ensureGameAnalyst()` una pasada rápida completa y después otra de refinado a mayor profundidad sin bloquear la interfaz. La antigua `Chess960View` y la tarjeta general de Chess960 se retiraron; Jugadas reales muestra un aviso en Chess960 y Análisis avisa de que chess.js no admite el enroque 960 (Online conserva su casilla Chess960 independiente). La partida 960 conserva la Partida Diamante, se clasifica como Chess960 en cabecera, biblioteca, Inicio, resultado y PGN, y el narrador la presenta al pulsar «Jugar desde aquí»: en Normal anuncia Chess960 y en Ampliado explica el enroque 960.
- `StreamPublisher`/`StreamSubscriber` sincronizan por `POST/GET /api/stream/:room` en el Worker con D1 o en `server/streamRelay.js`, con respaldo `BroadcastChannel` + `localStorage` para ventanas del mismo navegador. `RemoteView` envía comandos y `StreamPublisher` los sondea.
- `streamStudio.js` nunca escribe en `Game`: flechas, formas, textos y la secuencia de variación viven en el estado del estudio; `displayFen(state)` reconstruye la posición variada. Los efectos son capas DOM/CSS temporales y las exportaciones (`streamExport.js`) dibujan en canvas para PNG y graban WebM.
- El chat de Twitch se lee de forma anónima en `twitchChat.js` y se muestra en la fuente de emisión.

## Flujo de una partida

1. `HomeView` construye las opciones y `App.startGame` crea un `Game` desde la posición estándar; si se eligió otra en «Configurar posición», se pasa su `startFen` explícito solo para esa partida.
2. `GameView` crea el `ChessBoard`, renderiza la posición y pide al motor de juego que responda cuando corresponde.
3. El motor de juego (`skill` bajo) es independiente del analista (`skill` 20). La evaluación y las notas nunca se degradan por el nivel elegido.
4. Cada movimiento genera una descripción heurística inmediata. Si la evaluación está activa, se solicitan en paralelo las posiciones antes y después al analista, se clasifica la jugada y se actualiza la tarjeta del tutor.
5. Cada cambio guarda la sesión (con debounce) y la biblioteca. Al terminar, se archiva automáticamente.
6. Los relojes usan marcas de tiempo reales y guardan una instantánea por jugada para que «Deshacer» restaure el tiempo correcto. El reloj no empieza a contar hasta el primer movimiento de pieza; al deshacer hasta la posición inicial vuelve a congelarse.

## Flujo de análisis

1. `buildTimeline` convierte el PGN en posiciones, jugadas y comentarios.
2. Al navegar se solicitan las posiciones necesarias para la jugada seleccionada (antes y después), con caché y prioridad.
3. `tryClassify` calcula la calidad cuando ambas evaluaciones están disponibles y actualiza lista, coach y gráfica.
4. «Analizar todo» recorre la línea completa con la profundidad elegida, actualiza progreso y genera un informe parcial o completo.
5. El coach describe la jugada seleccionada y ofrece la mejor alternativa. La demostración reconstruye la línea PV desde el FEN anterior y la reproduce en el tablero.
6. Las posiciones de jaque mate o tablas se resuelven sin llamar al motor (`terminalAnalysis`).

## Flujos de Jugadas reales, repertorio y editor

1. `GameBookPanel` parte de la posición actual de la partida, consulta solo el endpoint de maestros de Lichess (`/masters`; `/lichess` devuelve 401 sin autenticación) con `topGames=3` y pide evaluación a `Analyst` cuando se pulsa «Evaluar posición». La pestaña muestra respuestas legibles con porcentajes y veredictos, enlaces a partidas reales, previsualización/reproducción de la respuesta sugerida y guardado de la línea en el repertorio; sustituye a la antigua pantalla independiente Explorador.
2. El editor visual (`openBoardEditorDialog`) mantiene un mapa de casillas, turno y derechos de enroque. Acepta posiciones no alcanzables legalmente para explorarlas; al aplicar, `new Chess(fen)` de `chess.js` valida la estructura que puede cargar (un rey por bando, peones fuera de la fila 1/8). Para jugar, analizar o guardar como inicio aplica `enginePositionIssue`: Stockfish 19 rechaza más de 32 piezas, más de 8 peones por bando, piezas extra sin peón ausente que las compense o el rey del bando que no mueve en jaque. `EngineClient.search` repite la comprobación antes de enviar la FEN al Worker para no cerrarlo, y `App.ensurePlayEngine`/`ensureAnalyst` recrean motores que hayan dejado de estar listos.
3. El repertorio guarda `{ name, startFen, moves }` y programa repasos con `getDueRepertoire`/`reviewRepertoireLine`: «otra vez» en 10 minutos, «bien» y «fácil» con intervalos crecientes.

## Datos, soporte y juego

- La pestaña «Jugadas reales» de la partida (`GameBookPanel`) consulta la base de maestros por FEN con `topGames=3`, descarta respuestas tardías con tokens de petición y evaluación, muestra enlaces a partidas reales de Lichess, permite evaluar con Stockfish y previsualizar, reproducir o guardar en el repertorio una respuesta sugerida cuando el turno local lo permite.
- El análisis se guarda automáticamente con la partida (`analysisSnapshot.js`) al terminar, al completar o detener el análisis y al salir, y se restaura al reabrir el registro si coinciden versión y número de posiciones. La pista (`GameView.showHint`) y las búsquedas del rival (`maybeEngineMove`) envían a Stockfish la posición inicial y todas las jugadas UCI de la partida (`Game.engineHistory()`), de modo que el motor conoce las repeticiones ya producidas, la regla de 50 movimientos y el contexto de tablas: con ventaja evita entregar tablas por repetición y en desventaja puede buscarlas; si la posición cambia mientras se calcula la pista, el resultado se descarta. La reproducción del análisis elige modo en `#analysis-narration-mode` (`off`/`key`/`full`) dentro de la barra de **Comentarios**: `analysisNarration.js` reutiliza `describeMove`, `buildStudyMoveSpeech`, `moveThreatAnalysis`, `pinAnalysis` y `describeAlternativeLine` para explicar al aprendiz errores, imprecisiones, brillantes y alternativas; `AnalysisView` muestra primero la flecha azul de la jugada y después la amarilla de Stockfish, narra esperando la voz real y anima las variantes alternativas hacia adelante y deshaciéndolas de vuelta a la posición real. En modo completo muestra todas las jugadas, marca las piezas amenazadas (también por descubierto) con `moveThreatAnalysis.all` y canta las clavadas absolutas al rey y parciales a la dama detectadas por geometría del tablero (`pinAnalysis`); al pausar, navegar o apagar la narración se cancela la voz y se restauran el tablero y los cues. En la pantalla Análisis, la landing inicial reúne partida actual, recientes, importar PGN, analizar posición e históricas; una partida cargada usa un único flujo automático (`GameAnalysisRunner`) con progreso, Detener y profundidad de sesión (Recalcular solo si cambia), sin segundo análisis manual. La pestaña Jugadas reales reutiliza `GameBookPanel`, el informe filtra Todo/Errores/Mis jugadas y la posición actual se puede jugar o guardar en el repertorio.
- `App.checkForUpdates` compara versiones semver contra `version.json`, usa la URL pública configurada en apps nativas y se ejecuta al arrancar, cada 30 minutos, al volver a la pestaña y al recuperar conexión; el botón manual de Ajustes fuerza la comprobación e informa del resultado.
- El feedback se envía a `/api/feedback` con un token anónimo local; el propietario puede leerlo o responderlo en `/admin/feedback` con el secreto `ADMIN_TOKEN`. Los informes de error usan `/api/error-report`; ambas tablas viven en D1 (`feedback`, `error_reports`) y el panel admin no se incluye en los archivos que el Worker sirve como assets estáticos.
- Al cerrar una partida activa se puede guardar o perder por abandono; las partidas terminadas guardan el análisis completo, el resultado y el motivo.
## i18n

Los diccionarios son objetos anidados en `src/core/i18n/{es,en,pt,fr,de,it,ru,ro,ca,gl,eu}.js`; `pt` es portugués de Brasil y las claves nuevas sin traducir caen a inglés como en el resto de idiomas. `t()` resuelve claves con punto y parámetros `{nombre}`; si falta una traducción cae a inglés y luego a español. `tp()` usa `Intl.PluralRules` para singular/plural. `applyStaticTranslations` traduce atributos `data-i18n`, `data-i18n-html`, `data-i18n-placeholder`, `data-i18n-title` y `data-i18n-aria`.

Al cambiar de idioma se regeneran las descripciones del tutor de la partida actual, además de la interfaz. Los nombres de apertura usan el nombre internacional en inglés; las ideas y todos los comentarios sí están localizados.

Los perfiles de tutor (`balanced`, `tactical`, `positional`, `openings`, `endgames`) eligen qué observaciones añade `coach.js` y si el motor usa el libro con más o menos frecuencia. El análisis siempre sigue siendo objetivo; el perfil solo cambia el enfoque didáctico.

## Persistencia

- `ajedrez.settings.v1`: preferencias, incluido `fontSize` (`small`, `normal`, `large`, `xlarge`).
- `ajedrez.games.v1`: hasta 250 registros con PGN, metadatos, relojes, comentarios y resultado.
- `ajedrez.session.v1`: sesión actual para reanudar.
- `ajedrez.repertoire.v1`: líneas guardadas y fechas de repaso (`again`, `good`, `easy`).
- `ajedrez.feedback.token`: token anónimo del dispositivo para consultar sus mensajes.
- `ajedrez.stream.live.v1`, `ajedrez.stream.scenes.v1`, `ajedrez.stream.prefs.v1`, `ajedrez.stream.room.v1` y `ajedrez.stream.event.v1`: estado, escenas, preferencias, sala y eventos del Modo emisión.
- `ajedrez.profile.v1` y `ajedrez.progress.v1`: perfil local, logros y sincronización opcional con D1.
- El registro de una partida en curso se actualiza en la biblioteca; al terminar se marca `autoSaved`.
- Exportar el JSON de la biblioteca y los PGN es la vía de portabilidad.

## Juego online

El modo online es una capa independiente del modo local. No modifica `Game` ni el motor: usa `ChessBoard` para dibujar la posición y aplica únicamente las instantáneas que envía el servidor.

### Servidor (`server.mjs`, `server/lobbyHub.js`)

- `server.mjs` sirve los archivos estáticos, expone `/api/health` y `/api/server-info`, escucha en la red local y adjunta un WebSocket en `/ws` usando la copia vendorizada de `ws` (`vendor/ws`).
- `lobbyHub.js` mantiene las salas en memoria. Cada sala tiene código de seis caracteres, propietario, asientos de blancas y negras, hasta ocho miembros, un `chess.js` autoritativo, versión de partida, registro de eventos y temporizadores.
- Los miembros reciben un token de sesión. Al reconectar con el token se reutiliza la identidad, el asiento y el nombre; sin token se crea un miembro nuevo. La desconexión tiene dos minutos de gracia y el traspaso de propiedad doce segundos.
- El servidor valida turno, legalidad, versión, asientos, conexión de ambos jugadores, permisos de chat y permisos de voz. El cliente no aplica movimientos localmente: espera el mensaje `game` con el FEN y el historial.
- El chat y los eventos pasan por el servidor. La voz solo usa el servidor para señalización (`voice-signal`); el audio viaja por WebRTC entre navegadores. Si no hay conexión o el servidor no está disponible, crear/unirse muestra un aviso informativo y las consultas online («Jugadas reales», chat de Twitch) indican que no están disponibles en ese momento.
- La partida termina por mate, ahogado, material insuficiente, rendición, tablas acordadas o abandono. Una nueva partida la inicia el propietario; el servidor reinicia el `chess.js` y sube la versión.

### Protocolo

Mensajes del cliente: `create`, `join`, `resume`, `sync`, `move` (con `version`), `resign`, `offer-draw`, `accept-draw`, `decline-draw`, `new-game`, `take-seat`, `leave-seat`, `chat`, `moderate`, `kick`, `voice` y `voice-signal`.

Mensajes del servidor: `joined` (con token y snapshot), `state` (miembros, asientos, propietario y oferta de tablas), `game` (FEN, PGN, historial, último movimiento, versión y resultado), `log`, `moderation`, `kicked`, `lobby-closed`, `session-moved`, `error` y `voice-signal`.

La versión evita condiciones de carrera: si llega un movimiento con una versión antigua, el servidor lo rechaza y reenvía un snapshot. La UI deshabilita las jugadas cuando no está sincronizada, está desconectada o el oponente no está presente.

### PWA, APK y voz opcional

`manifest.webmanifest`, `sw.js` y `offline-assets.json` convierten la app en una PWA instalable. El service worker precarga el shell, Stockfish, piezas y fuentes; no intercepta `/ws` ni `/api/` y no incluye Piper por tamaño. `App.registerOfflineWorker` se omite en Capacitor.

`tools/build-android.mjs` genera `www`, sincroniza Capacitor y compila APK lite/full. El lite (sin Piper) se publica en `/downloads/ajedrez.apk` del Worker; el full incluye las voces y se distribuye como artefacto/release. `tools/config-injection.mjs` permite apuntar a un hub o a un CDN de voces sin editar el código. La guía completa está en [`APK.md`](APK.md).

## Voz

- `VoiceChat` crea un `RTCPeerConnection` por miembro activo y negocia ofertas con una regla determinista por identificador. Usa STUN público (`stun.l.google.com`) y no incluye TURN.
- El micrófono se captura con `getUserMedia`; solo se activa tras una acción explícita. `navigator.mediaDevices` y `isSecureContext` condicionan la disponibilidad: en HTTP de LAN el navegador bloquea el micrófono.
- El anfitrión puede silenciar la voz de un miembro; el servidor marca `voiceActive` como falso y los demás cierran su conexión. El silencio local del micrófono y el silencio de altavoces no cambian el estado del servidor.
- En redes restrictivas o con NAT simétrico hace falta un TURN propio. Sin él, la malla puede no conectar aunque el resto de la sala funcione.

### Límites y seguridad

- Las salas no se persisten: un reinicio del servidor las elimina.
- El token de sala es la única credencial; no hay cuentas de usuario. No expongas el servidor a Internet sin TLS, control de acceso y revisión de la red.
- El servidor aplica límites de miembros, tamaño de mensaje, saneado de texto, rate limit de chat y validación de mensajes. No se incluye autenticación federada.
- El audio no pasa por el servidor; el chat, los nombres y las jugadas sí. La voz usa STUN externo para descubrir la conexión.

### Despliegue Cloudflare

`deploy/cloudflare` empaqueta la app y el hub en un Worker con Workers Assets y un Durable Object SQLite. El Worker atiende `/ws` y las APIs, y sirve los archivos estáticos en el mismo origen. El paquete de nube excluye las voces Piper por el límite de 25 MiB por archivo; el servidor local y la APK las conservan. La URL pública depende de la cuenta y del subdominio donde se despliegue; no se guarda en el repositorio. El Worker también expone `/api/stream/:room` y `/api/stream/:room/command` sobre la tabla D1 `stream_sessions` para sincronizar el Modo emisión y el mando remoto. El tutorial completo de configuración, límites y alternativas en otros servidores está en [`CLOUDFLARE.md`](CLOUDFLARE.md); la referencia de símbolos y consumidores está en [`REFERENCIA_CODIGO.md`](REFERENCIA_CODIGO.md).

## Voz

La voz está detrás de la fachada `SpeechPlayer` (`src/ui/speech.js`), que separa selección de motor, voz, síntesis, reproducción, progreso y cancelación. Hay dos proveedores:

- `WebSpeechProvider`: Web Speech API nativa. Se usa cuando hay una voz local para el idioma en modo automático. Mantiene la utterance activa, espacia cancelación y arranque, reintenta un arranque fallido y resuelve la espera tanto al terminar como al fallar o cancelar. La voz Piper se sintetiza por fragmentos breves en su propio Web Worker: el primero se prepara antes de empezar a sonar y el siguiente se sintetiza durante la reproducción del actual; una jugada nueva o un cambio de posición cancela el audio y los fragmentos pendientes, y el Worker de Piper permanece separado del de Stockfish.
- `PiperProvider` (`src/ui/piper.js`): Web Worker clásico (`vendor/piper/piper-worker.js`) que importa ONNX Runtime WebAssembly y `piper_phonemize`. Carga una voz ONNX local, ejecuta la inferencia y devuelve WAV; la reproducción se hace con Web Audio. El contexto de audio se desbloquea en el primer gesto para cumplir las políticas de autoplay móvil y se reintenta al arrancar cada fragmento; si el Worker falla se reinicia para la siguiente locución. Durante la reproducción emite límites de palabra aproximados según el avance del audio para sincronizar el tablero.

El modo `auto` usa la voz del sistema si coincide con el idioma; si no, usa Piper para español o inglés. Los modos explícitos permiten forzar cualquiera de los dos. Las listas de voces se filtran por idioma y ambos proveedores validan que la voz elegida coincida con el texto; si no hay voz nativa, no se usa una voz de otro idioma. Solo se conserva una sesión ONNX en memoria y se libera al cambiar de voz; el modelo se vuelve a cargar desde disco si hace falta.

Los proveedores deben implementar `hasVoiceForLanguage`, `speak`, `cancel` y el contrato de voces correspondiente. Añadir Kokoro u otro motor implica crear un proveedor nuevo y registrar su modo en la fachada, sin tocar las vistas de partida o análisis.

Assets:

- `assets/piper/voices/`: dos voces CC0 de 63 MB cada una con sus MODEL_CARD.
- `vendor/piper/`: ONNX Runtime Web 1.18 (MIT), piper_phonemize (MIT), datos de eSpeak NG (GPLv3) y el worker de integración.
- La narración Piper es local, sin CDN ni peticiones externas, y se puede empaquetar en una APK o WebView. La primera carga es bajo demanda; después se reutiliza la sesión. El modo online sí usa la red y STUN para la voz, como se describe arriba.

## Depuración

- `?debug=1` activa el log UCI de ambos workers en la consola.
- El servidor no cachea; recargar siempre toma la versión actual.
- `node tools/validate-openings.mjs` evita introducir líneas ilegales al ampliar la biblioteca.
- Los errores de carga del motor se capturan y se muestran en la interfaz; si el WASM falla se intenta la compilación ASM de reserva.
- El tablero y las vistas pueden probarse por separado porque el tablero no conoce el motor.

## Pruebas manuales realizadas

Navegador real (Chromium), escritorio 1280×900 y móvil 390×844:

- Carga, temas claro/oscuro, idiomas es/en/fr/de/it/ru.
- Partida con blancas y negras, arrastre y clic, puntos legales, capturas, respuesta del motor, pista, undo.
- Reloj 3+2 con incremento y restauración.
- Guardado manual, autoguardado al rendirse, biblioteca, reanudación y borrado.
- PGN de mate del loco: análisis completo, precisión, errores, momentos clave, mejores momentos y demostración de la mejor línea.
- Aperturas legales validadas (99 líneas, 0 errores).
- Cambio entre los cinco tutores y regeneración de comentarios.
- Web Speech API con voces españolas del sistema, botones por comentario y narración automática sin errores de consola.
- Piper local en español e inglés desde el Worker, con progreso de carga, reproducción de audio y selector de motor/voz.
- Filtrado estricto de voces por idioma y ocho conjuntos de piezas SVG verificados en ajustes y tablero.
- Motor Stockfish 19 WASM cargado desde el servidor local.
