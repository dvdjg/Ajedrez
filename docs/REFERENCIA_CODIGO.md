# Referencia del código

Este documento describe las clases, métodos, funciones, constantes, variables de clase y globales del código propio del proyecto. Su objetivo es que una persona nueva pueda localizar un símbolo, entender qué hace, quién lo usa y qué necesita para funcionar sin tener que reconstruir esa información leyendo todos los módulos.

## Alcance y convenciones

Cada archivo propio lleva una cabecera `@file` con `@summary`, `@requires` y `@usedBy`; las clases y métodos con lógica no evidente llevan además JSDoc o comentarios junto al bloque afectado. Esta referencia amplía esa información con el inventario de símbolos, consumidores y requisitos.

- Se documenta el código propio de `src/`, `server/`, `deploy/cloudflare/` y `tools/`.
- No se documentan línea a línea las librerías de `vendor/` (Stockfish, chess.js, Piper, `ws`) ni los diccionarios de traducción de `src/core/i18n/*.js`: son datos o código de terceros; sí se documenta su contrato y la API que los consume.
- En las vistas, los campos cuyo nombre coincide con un `id` del HTML son referencias DOM guardadas en el constructor o en `cacheElements()`. Se reutilizan para no consultar el DOM en cada render; la descripción del método que las crea y del render que las usa aplica a todos esos campos.
- «Consumidor» indica el primer módulo que llama al símbolo. Si un método solo lo usa su propia clase, se indica «interno».
- Los requisitos compartidos son: navegador con módulos ES, DOM cargado antes de instanciar vistas, `localStorage` disponible (con degradación), Node.js 18+ para el servidor y archivos de `assets/` y `vendor/` servidos por HTTP.

## Mapa de capas

- `src/core`: lógica sin DOM: reglas, relojes, motor, análisis, calidad, aperturas, informes, almacenamiento, ajustes, i18n, actualizaciones, informes de error, feedback, diagnóstico local, repertorio, textos de jugadas y resolución del hub.
- `src/ui`: tablero, componentes visuales, síntesis de voz, sonido, transporte online y vistas (Inicio, Partida, Análisis, Biblioteca, Ajustes, Online, Historia, Aprender/Catálogo, Perfil y Torneos), además de los diálogos de feedback, errores, repertorio y editor de posiciones.
- `src/main.js`: compositor `App`; crea vistas y motores, navega, aplica ajustes y coordina voz, sonido y sesión.
- `server.mjs` y `server/lobbyHub.js`: servidor local Node y autoridad de salas.
- `deploy/cloudflare`: adaptación del hub a Workers y Durable Objects.
- `tools`: scripts de validación y empaquetado.

## `src/main.js`

### Globales y arranque

- `App`: única instancia de la aplicación; se asigna a `window.ajedrezApp` para depuración y para las pruebas de navegador.
- `app`: constante global con `new App()`.
- `modalIsOpen()`: comprueba si hay un modal visible para que los atajos globales no interfieran con formularios. La usan `App.bindGlobalKeys`.
- `app.boot()`: punto de entrada; aplica ajustes, idioma, eventos, vistas y pantalla inicial. Si la URL contiene `sala`, navega a `online`.
- `pagehide`: guarda la sesión y cierra el cliente online sin enviar `leave`, para permitir reconectar con token al recargar.

### `App`

Campos principales: `settings` (ajustes cargados), `lastLanguage`, `debug` (flag `?debug=1`), `sound`, `speech`, `views` (mapa de vistas), `currentScreen`, `navStack` (historial de navegación), `sessionRecord`, `activeGame`, `playEngine` y `analysisEngine` (clientes UCI), `analyst`, `analystPromise`, `playEnginePromise`, `analysisEnginePromise`, `sessionTimer` y `piperLoadingToast`.

| Símbolo | Descripción | Consumidor | Requisitos |
| --- | --- | --- | --- |
| `constructor()` | Inicializa ajustes, servicios, estado de sesión y pila de navegación. | Arranque global | `loadSettings`, `loadSession`, DOM y `localStorage`. |
| `async boot()` | Arranca la app, aplica tema/idioma, enlaza eventos, crea vistas y abre la pantalla inicial o la sala indicada en la URL. | `app.boot()` al final del módulo | Vistas y DOM disponibles; no debe llamarse dos veces. |
| `buildViews()` | Instancia `HomeView`, `GameView`, `AnalysisView`, `LibraryView`, `SettingsView`, `OnlineView`, `HistoryView`, `CatalogView`, `ProfileView` y `TournamentsView`; `Chess960View` se retiró. `CatalogView` compone internamente `LessonsView` para la categoría de lecciones; ya no existe una pantalla independiente de lecciones. | `boot` | Todos los contenedores de pantalla en el HTML. |
| `bindNavigation()` | Conecta cabecera, navegación inferior, ayuda y sonido. | `boot` | Elementos `[data-nav]`, `help-button`, `sound-toggle`. |
| `bindHeader()` | Conecta los selects de idioma, tamaño de letra y zoom de página. | `boot` | Selects `[data-language-select]`, `[data-font-size-select]` y `[data-page-zoom-select]`. |
| `populateLanguageSelects()` | Rellena los selects con `LANGUAGES` (once idiomas, incluido `pt` «Português (Brasil)»). | `boot`, cambios de idioma | `LANGUAGES`. |
| `populateFontSelects()` | Rellena los selects `[data-font-size-select]` con `FONT_SIZES`; en cabecera usa etiquetas compactas (`A−`, `A`, `A+`, `A++`, `A+++`) y en Ajustes las claves traducidas. | `boot`, `refreshLanguage` | `FONT_SIZES`. |
| `populatePageZoomSelects()` | Rellena los selects `[data-page-zoom-select]` con `PAGE_ZOOMS` (80 %–150 %); en cabecera usa etiquetas compactas y en Ajustes porcentajes completos. | `boot`, `refreshLanguage` | `PAGE_ZOOMS`. |
| `applyHeaderState()` | Sincroniza los selectores de idioma, tamaño de letra y zoom de página, el icono de sonido y el panel de volumen con los ajustes. | `boot`, `handleSettingsChange`, `refreshLanguage` | Controles de cabecera. |
| `updateSetting(patch)` | Delega un cambio de ajuste en `updateSettings`; el cambio llega por el evento global. | Vistas y cabecera | `settings.js`. |
| `handleSettingsChange(settings)` | Aplica sonido, voz, tema y apariencia a las vistas; regenera textos si cambia el idioma. Solo llama a `configureSpeech` si cambian `language`, `speechEnabled`, `speechEngine`, `speechVoice`, `speechPiperVoice`, `speechVolume`, `sound` o `soundVolume`, para que cambiar el nivel de comentarios no toque la voz. Desactivar `sound` cancela la voz y la impide aunque se pida con `force`. | Suscripción a `onSettingsChange` | Vistas creadas. |
| `refreshLanguage()` | Aplica traducciones estáticas y refresca todas las vistas. | `onLanguageChange` y `handleSettingsChange` | Vistas creadas. |
| `bindGlobalKeys()` | Atajos de teclado; ignora campos editables, modales y combinaciones con modificadores. | `boot` | `isEditableTarget`, `modalIsOpen`. |
| `async navigate(name, options)` | Cambia de pantalla, mantiene el historial, confirma la salida de una sala online y activa/desactiva vistas. `options.fromHistory` evita apilar de nuevo al volver atrás; los accesos de navegación a Análisis usan `openAnalysisLanding`. | Vistas, cabecera y navegación inferior | Vista existente; puede abrir un modal de confirmación. |
| `openAnalysisLanding()` | Muestra la landing de Análisis (partida actual, recientes, importar, analizar posición e históricas) y navega a la vista. | Navegación e Inicio | `AnalysisView.showLanding`. |
| `async navigateBack()` | Recorre el historial inverso; si no hay pantalla anterior no hace nada. | Flechas de atrás | `navStack`; puede confirmar salida de sala. |
| `updateBackButtons()` | Muestra u oculta las flechas `game-back`, `analysis-back`, `online-back`, `library-back` y `settings-back` según el historial. | `boot` y `navigate` | Botones en el HTML. |
| `showScreen(name)` | Activa la sección `.screen`, marca la navegación y hace scroll al inicio. | `navigate` | Una sección `screen-<name>`. |
| `registerOfflineWorker()` | Registra `sw.js` fuera de Capacitor y en contextos seguros para precargar la app offline. | `boot` | `manifest.webmanifest`, `sw.js` y `offline-assets.json`. |
| `checkForUpdates({ manual })` | Consulta `version.json` sin caché; en automático solo si `checkUpdates` está activo y en manual siempre, mostrando toast de comprobación, «sin novedades» o error. Usa `resolveUpdateUrl` (mismo origen en web, URL pública en nativo) y `isNewerVersion` (semver estricto). | `boot`, intervalo de 30 min, `visibilitychange`, evento `online` y `SettingsView` | `version.json`, meta `ajedrez-version` y `AJEDREZ_PUBLIC_URL`. |
| `promptUpdate(version,current)` | Modal con «Más tarde» y «Actualizar ahora»; guarda la versión descartada solo en memoria durante la sesión. | `checkForUpdates` | `showModal` y claves `app.update*`. |
| `applyUpdate()` | Pide `registration.update()` al service worker, espera 600 ms y recarga la página; si no hay SW recarga igualmente. | `promptUpdate` | Navegador; SW opcional. |
| `async ensureGameAnalyst()` | Crea un `Analyst` y un Worker de Stockfish independientes (`game-analysis`) para las pasadas rápidas y de refinado de partidas completas. | `GameView` y `AnalysisView` | `createEngine('game-analysis')` y `Analyst`. |
| `async startGame(options)` | Confirma si hay una partida en curso y delega en `GameView.startNew`; `options.chess960` inicia una partida Chess960 normal con `startFen`. | Inicio y acciones de nueva partida | `GameView`; puede abrir confirmación. |
| `async continueSession()` | Reabre la sesión guardada en partida o análisis. | Inicio | `loadSession` y `GameView.resume`/`AnalysisView`. |
| `openAnalysisGame(game, title)` | Busca el registro guardado de la partida (o por PGN), carga su análisis si existe, navega a Análisis con la vista cargada y conserva color/tutor para Mis jugadas. Ya no lanza un segundo análisis manual. | `GameView`/menús/catálogo | `AnalysisView.loadPgn` y registro de biblioteca. |
| `openAnalysisRecord(record)` | Carga un registro de biblioteca en análisis (con su instantánea si existe). | Biblioteca y App | `AnalysisView.loadRecord`. |
| `openAnalysisPgn(pgn, title)` | Carga un PGN externo en análisis. | Importador y tests | `AnalysisView.loadPgn`. |
| `openAnalysisCurrent()` | Abre la landing de Análisis para elegir partida. | Inicio | `openAnalysisLanding`. |
| `withStoredAnalysis(record)` | Reinyecta la instantánea guardada al registrar de nuevo una partida para no perderla. | `saveSessionFor`, `flushSession`, `autoSaveGame`, `saveGame` | Biblioteca. |
| `saveGameAnalysis(game, snapshot)` | Guarda/actualiza automáticamente la instantánea de análisis de una partida terminada y actualiza sesión/biblioteca. | `GameView.saveFinishedGameAnalysis` | `Game.toRecord` y `analysisSnapshot`. |
| `saveSessionFor(game)` | Guarda sesión y biblioteca con debounce de 180 ms conservando el análisis almacenado. | Jugadas y cambios de partida | `saveSession`, `saveGameRecord`. |
| `flushSession()` | Fuerza el guardado inmediato de la partida activa. | `pagehide`, salida de partida | `Game.toRecord`. |
| `autoSaveGame(game)` | Archiva automáticamente una partida terminada conservando su análisis si existe. | `GameView.handleGameOver` | `Game.toRecord`. |
| `saveGame(game, title)` | Guarda una partida manualmente y actualiza biblioteca/inicio. | `GameView.showSaveDialog` | `saveGameRecord`. |
| `deleteGame(id)` | Elimina un registro y reescribe los restantes. | Biblioteca | `listGames`, `clearGameRecords`. |
| `async ensurePlayEngine()` | Crea y reutiliza el motor de juego. | `GameView` | Worker Stockfish y `EngineClient`. |
| `async ensureAnalyst()` | Crea y reutiliza el analista de evaluación. | `GameView`, `AnalysisView` | Motor de análisis y `Analyst`. |
| `async createEngine(name)` | Intenta WASM y cae a ASM con timeout; informa del fallback. | `ensurePlayEngine`, `ensureAnalyst` | Archivos de `vendor/stockfish`. |
| `playSound(type)` | Reproduce un efecto con `SoundPlayer`. | Vistas | Ajuste de sonido y gesto de usuario para desbloquear audio. |
| `effectiveSpeechVolume(settings, overrides)` | Calcula `speechVolume * soundVolume` (0 si el altavoz general `sound` está desactivado). | `configureSpeech`, previsualizaciones de volumen | Ajustes de voz y sonido. |
| `applySpeechOutput(preview)` | Aplica en vivo el volumen efectivo con posibles valores de `speechVolume`/`soundVolume` sin esperar a persistir el slider. | Sliders de volumen de sonido y narrador | `SpeechPlayer` y `speechVolume`/`soundVolume`. |
| `configureSpeech(settings)` | Sincroniza idioma, modo, voz web, voz Piper, habilitación (`speechEnabled && sound`) y volumen efectivo. | `boot` y cambios | `SpeechPlayer`. |
| `speak(text, options)` | Narra un texto y muestra avisos si falta voz o falla; con `sound` desactivado devuelve `false` sin hablar (también con `force`). | Tutor y análisis | Altavoz activo, voz habilitada o `force`, y proveedor disponible. |
| `getSpeechVoices()` | Devuelve las voces del sistema. | Ajustes | `SpeechPlayer`. |
| `getPiperVoices()` | Devuelve el catálogo Piper. | Ajustes | `PIPER_VOICES`. |
| `getAnalystCached(fen)` | Consulta la caché del analista. | Vistas | Analista creado; si no, devuelve `null`. |
| `showLanguageOptions()` | Modal de selección de idioma. | Cabecera/ayuda | `LANGUAGES`. |
| `showHelp()` | Modal de ayuda y atajos. | Botón de ayuda | Traducciones `help.*`. |
| `showLicenses()` | Modal de créditos y licencias. | Ajustes/ayuda | Traducciones `settings.license*`. |
| `showImportPgnDialog(options)` | Modal para importar PGN o recuperar una partida copiada (`sharedOnly`); detecta la etiqueta `AjedrezEstado`, restaura la partida activa y, en PGN normal, permite guardar en biblioteca u abrir análisis. | Biblioteca, Análisis, Inicio y menú de partida | `<textarea>`, lector de archivos, `Chess`, `Game` y `hasGameShareTag`. |
| `async restoreSharedGame(game)` | Confirma si hay partida en curso, aplica el nivel de comentarios compartido, navega a Partida y reanuda el registro restaurado; la Partida Brillante queda perdida con motivo `restored`. | Importador | `GameView.resume`. |
| `clearSavedGames()` | Borra biblioteca y sesión. | Ajustes | `clearGameRecords`, `clearSession`. |
| `exportAllGames()` | Descarga todas las partidas en JSON. | Biblioteca/ajustes | `exportAllGames`. |
| `resetAllSettings()` | Restaura ajustes por defecto y refresca la vista. | Ajustes | `resetSettings`. |

## Núcleo

### `src/core/i18n/index.js`

Contrato de internacionalización: diccionarios anidados, resolución con fallback a inglés y español, plurales con `Intl.PluralRules` y aplicación de atributos `data-i18n*`.

| Símbolo | Descripción | Consumidor | Requisitos |
| --- | --- | --- | --- |
| `LANGUAGES` | Catálogo de códigos y etiquetas. | `App`, ajustes | Ninguno. |
| `getLanguage()` | Devuelve el idioma actual. | Vistas | Ninguno. |
| `isSupportedLanguage(code)` | Comprueba si existe diccionario. | `setLanguage` | Diccionarios cargados. |
| `setLanguage(code, options)` | Cambia idioma, actualiza `<html lang>`, aplica textos y notifica listeners. | `App.boot`, ajustes | DOM. |
| `onLanguageChange(listener)` | Suscribe un callback y devuelve la función para cancelar. | `App` | Ninguno. |
| `t(key, params)` | Traduce una clave e interpola `{param}`; fallback `en` y `es`. | Todo el proyecto | Diccionarios. |
| `tp(key, count, params)` | Traduce plurales `one/other`. | Etiquetas de partidas/jugadas | `Intl.PluralRules`. |
| `moveCountLabel(plies)` / `gamesCountLabel(count)` | Etiquetas plurales de jugadas y partidas. | Biblioteca/inicio | `tp`. |
| `piece(type, form)` | Traduce el nombre de una pieza en la forma pedida. | Tablero/tutor | Diccionarios. |
| `localizedLevelName` / `localizedLevelDescription` | Accesos a textos de nivel. | Ajustes/inicio | Diccionarios. |
| `applyStaticTranslations(root)` | Traduce `data-i18n`, HTML, placeholder, title y aria. | `App`, cambios de idioma | DOM con esos atributos. |
| `formatList(items, conjunction)` | Une elementos con coma y conjunción. | Coach/reportes | Ninguno. |
| `lookup(lang, key)` | Resuelve una ruta de clave. | `t`, `tp`, `piece` | Diccionario. |
| `interpolate(value, params)` | Sustituye placeholders. | `t` | Ninguno. |

Los archivos de `src/core/i18n/` (`es`, `en`, `fr`, `de`, `it`, `ru`, `ro`, `ca`, `gl` y `eu`) son catálogos de datos; no contienen lógica. Sus claves se agrupan por `app`, `nav`, `common`, `home`, `game`, `analysis`, `library`, `settings`, `online`, `toast`, `coach`, `reason`, `quality`, `level`, `time`, `tutors`, `pieces`, `help` y `licenses`.

### `src/core/levels.js`

- `LEVELS`: ocho niveles con `skill`, `movetime` y fuerza orientativa. Usado por inicio, ajustes y `Game`.
- `DEFAULT_LEVEL_ID`: nivel de reserva. Usado por `Game` y controles.
- `getLevel(id)`: devuelve el nivel o el intermedio.
- `TIME_CONTROLS`: ritmos disponibles con `initial` en segundos e incremento.
- `DEFAULT_TIME_CONTROL_ID`: ritmo sin límite.
- `getTimeControl(id)`: devuelve el ritmo o el primero.

### `src/core/tutors.js`

- `TUTORS`: cinco perfiles con `id`, icono y probabilidad de libro.
- `DEFAULT_TUTOR`: perfil equilibrado.
- `getTutor(id)`: normaliza un perfil.
- `tutorNameKey` / `tutorDescriptionKey`: devuelven claves i18n; los usan inicio y `GameView`.

### `src/core/util.js`

Funciones puras y constantes compartidas por todo el proyecto.

| Símbolo | Descripción | Consumidor |
| --- | --- | --- |
| `PIECE_NAMES`, `PIECE_VALUES`, `FILES`, `COLOR_NAMES`, `COLOR_NAMES_SINGULAR` | Tablas de piezas, valores, columnas y colores. | Tablero, `Game`, coach, reportes. |
| `clamp`, `lerp` | Utilidades numéricas. | Evaluación, UI. |
| `oppositeColor(color)` | Cambia `w`/`b`. | Tablero, online, juego. |
| `uciToMove(uci)` | Convierte `e2e4`/promoción a `{from,to,promotion}`. | Motor, analista. |
| `squareToCoords`, `coordsToSquare` | Conversión de casilla a coordenadas y vuelta. | Tablero, reportes. |
| `uid(prefix)` | Identificador local único. | `Game`, registros. |
| `escapeHtml(value)` | Escapa texto para HTML. | Vistas y componentes. |
| `formatDate`, `formatDuration`, `formatClock` | Formatos de fecha, duración y reloj. | Biblioteca, relojes. |
| `hashString`, `seededPick`, `randomChoice` | Variación determinista y elección aleatoria. | Coach, aperturas, UI. |
| `debounce(fn, wait)` | Retrasa ejecuciones; se usa para guardar sesión. | `App.saveSessionFor`. |
| `nextFrame`, `sleep` | Promesas de temporización. | UI y pruebas. |
| `downloadText`, `copyText` | Descarga y portapapeles con fallback. | Biblioteca, PGN, enlaces online. |
| `evaluationToPercent`, `scoreToWhiteCp`, `formatEvaluation`, `formatEvaluationWhite` | Convierten evaluaciones UCI a porcentaje, centipeones y texto. | Analista, render, coach. |
| `plural`, `moveNumberLabel`, `isEditableTarget` | Plurales, numeración y detección de campos editables. | UI y atajos. |

### `src/core/settings.js`

- `BOARD_THEMES` / `PIECE_SETS`: catálogos de temas y estilos de piezas (trece SVG y Monarchy en WebP). `PIECE_SET_EXTENSIONS`, `pieceFileExtension(id)` y `pieceAssetName(id, code)` resuelven la extensión y la ruta relativa dentro de `assets/pieces/` para tablero, editores, promoción, barras de jugador, resultado y exportación.
- `WOOD_TEXTURES`: texturas de madera (`roble`, `nogal`, `cerezo`, `arce`, `pino`, `ebano`) con archivo horizontal y `verticalFile` en `assets/textures/wood/`; `WOOD_GRAINS` admite `horizontal`/`vertical`; `getWoodTexture(id)` devuelve la textura o `null` para `none`. `DEFAULT_SETTINGS.woodLight` y `woodDark` son `none`, `woodGrain` es `horizontal`, y `loadSettings()` valida los tres; las texturas se pueden usar por separado o con la misma en ambos colores.
- `FONT_SIZES`: opciones `small`, `normal`, `large`, `xlarge` y `xxlarge` (Gigante, `A+++`) con clave de etiqueta y símbolo compacto para cabecera; `DEFAULT_SETTINGS.fontSize` es `normal` y `loadSettings` lo valida. `applySettings(settings)` aplica `data-text-size` en `<html>`.
- `PAGE_ZOOMS`: `80`, `90`, `100`, `110`, `125` y `150` con `scale` y etiqueta compacta/porcentual; `DEFAULT_SETTINGS.pageZoom` es `100` y `loadSettings` lo valida. `applySettings(settings)` escribe `data-page-zoom` y `--page-zoom` en `<html>`; `base.css` aplica `zoom: var(--page-zoom, 1)` (zoom interno de la interfaz equivalente al del navegador sin depender de Ctrl + rueda) y permite que cabecera, herramientas y cabeceras de tarjeta se envuelvan cuando el zoom no es 100 %.
- `loadSettings()`: lee y normaliza `localStorage`; si falla, usa defaults. La migración v4 elimina las antiguas claves globales `startPositionId`/`customStartFen` (la posición inicial se elige por partida); la profundidad de análisis ya no es un ajuste global y se elimina la clave heredada `analysisDepth` (es una opción de sesión en `AnalysisView`).
- `getSettings()`: devuelve la copia en memoria.
- `updateSettings(patch, options)`: fusiona, persiste y notifica; `options.silent` evita notificar.
- `resetSettings()`: restaura defaults.
- `onSettingsChange(listener)`: suscripción global.
- `applySettings(settings)`: aplica apariencia al `<html>`.
- `getBoardTheme(settings)`: resuelve tema, colores personalizados o defaults.
- `resolveAppearance(appearance)`: resuelve `auto` con `prefers-color-scheme`.
- `persist()`: escritura interna en `localStorage`.

### `src/core/storage.js`

Persistencia de biblioteca y sesión en `localStorage`.

| Símbolo | Descripción | Consumidor | Requisitos |
| --- | --- | --- | --- |
| `listGames()` | Lista registros; recupera de errores con array vacío. | Inicio, biblioteca, App | `localStorage`. |
| `getGameRecord(id)` | Busca un registro. | Biblioteca | `listGames`. |
| `saveGameRecord(record)` | Inserta o actualiza y limita a 250. | App/GameView | Registro serializable. |
| `deleteGameRecord(id)` | Elimina una partida. | Biblioteca | `localStorage`. |
| `clearGameRecords()` | Borra toda la biblioteca. | Ajustes/App | `localStorage`. |
| `saveSession(record)` / `loadSession()` / `clearSession()` | Guardan y recuperan la partida en curso. | App | `localStorage`. |
| `exportAllGames()` | Serializa biblioteca para descarga. | App | `listGames`. |
| `readArray` / `write` | Helpers internos de lectura/escritura con try/catch. | Módulo | `localStorage`. |

### `src/core/game.js`

`Game` es el modelo de una partida. No toca el DOM y usa `chess.js` como fuente de reglas.

Campos: `id`, `createdAt`, `updatedAt`, `mode` (`engine`/`tutorial`/`analysis`), `levelId`, `playerColor`, `tutorProfile`, `timeControl`, `chess`, `title`, `coachEntries`, `termination`, `started`, `clockRunning`, `lastTick`, `loading`, `clocks` (`w`/`b` en ms), `moveLog`.

| Símbolo | Descripción | Consumidor | Requisitos |
| --- | --- | --- | --- |
| `constructor(options)` | Crea o restaura una partida, normaliza reloj, tutor y cabeceras. | `GameView`, `App`, importador | `Chess`, niveles, tutores. |
| `applyHeaders(extraHeaders)` | Rellena cabeceras PGN traducidas y conserva las extra; en posiciones personalizadas no Chess960 añade `SetUp`/`FEN`. | Constructor, `loadPgn` | i18n y `chess.js`. |
| `static fromPgn(pgn, options)` | Construye una partida desde PGN. | Importación, análisis, tests | PGN válido. |
| `static fromShareText(text)` | Recupera una partida desde el texto portable `AjedrezEstado`: todos los datos guardados, sin diamante (`diamond: false`, motivo `restored`). | Importador y `App.restoreSharedGame` | Texto con metadatos válidos. |
| `loadPgn(pgn, options)` | Carga PGN, reloj, tutor, modo y comentarios; reconstruye `moveLog` y vacía `redoLog`; usa `options.startFen` si el PGN antiguo carece de FEN. | `fromPgn`, `GameView.resume` | `chess.js`. |
| `legalMovesFrom(square)` / `legalMoves()` | Devuelven movimientos legales para el tablero. | `GameView`/`ChessBoard` | Turno correcto. |
| `pieceAt(square)` | Consulta una pieza. | UI | `chess`. |
| `inCheck()` / `kingSquare(color)` | Estado de jaque y casilla del rey. | Tablero, análisis | `chess`. |
| `get turn()`, `get ply()`, `get fen()`, `get lastMove()` | Vistas de solo lectura del estado de chess.js. | `GameView`, `AnalysisView` | `chess`. |
| `get isHumanTurn()`, `get isEngineTurn()`, `get result()`, `get isOver()` | Derivados del turno, color y terminación. | `GameView` | `playerColor`, `mode` y `termination`. |
| `tick(now)` | Descuenta tiempo del reloj activo y devuelve `flag` si se agotó. | `move`, `pauseClock`, `GameView` | `performance.now`. |
| `startClock()`, `pauseClock(now)`, `resumeClock()` | Pausan o reanudan el reloj con marcas reales. `GameView.startNew` ya no llama a `startClock`: el reloj queda congelado hasta que `move` mueve la primera pieza, que fija `lastTick` y activa `clockRunning`; `undo` hasta `ply === 0` restaura `started=false` y `clockRunning=false`. | `GameView`, tests | `timeControl.initial` no nulo. |
| `move({from,to,promotion}, options)` | Valida y aplica una jugada, actualiza reloj, historial y resultado; limpia `redoLog` porque una jugada nueva invalida lo deshecho. | `GameView`, tests | Turno y legalidad. |
| `undo()` | Deshace última jugada, apila su jugada y relojes posteriores en `redoLog` y restaura la instantánea de reloj; si vuelve a `ply === 0` deja `started=false` y `clockRunning=false`. | `GameView` | Historial/reloj. |
| `redo()` | Rehace la última jugada de `redoLog` y restaura `moveLog`, relojes, tiempo transcurrido y terminación guardados; devuelve la jugada o `null`. | `GameView` | `redoLog` no vacío y partida no terminada. |
| `diamond`, `diamondLossReason`, `breakDiamond(reason)` | Insignia Partida Brillante (identificadores internos `diamond`/`diamondBadge` conservados por compatibilidad): empieza activa en posición estándar o Chess960; `breakDiamond` la pierde una vez con el motivo (`customStart`, `hint`, `book`, `position`, `undo`, `redo`, `level`, `rival`, `commentary`, `other`; `flip` se conserva para registros antiguos) y no se recupera. Girar el tablero no llama a `breakDiamond`. `commentaryMax` guarda el nivel máximo de comentarios (`noteCommentaryLevel`) y se persiste en `toRecord`/`loadPgn`; `commentaryLevelLabel` traduce ese nivel para el resumen. | `GameView`, `LibraryView`, `HomeView` | `isStandardStartFen(fen)`. |
| `end(winner, reason)` | Marca resultado y cabecera PGN. | `resign`, `GameView` | Partida activa. |
| `resign(color)` | Finaliza por rendición. | `GameView` | Turno/color. |
| `syncResultHeader()` | Escribe `1-0`, `0-1` o tablas en PGN. | `end`, `move` | `chess`. |
| `annotateLast(text, meta)` | Asocia comentario del tutor a la última jugada. | `GameView` | `moveLog` no vacío. |
| `setCoachEntry(ply,data)` / `getCoachEntry(ply)` | Guardan y leen comentarios por número de jugada. | Coach/UI | `ply` válido. |
| `toPgn(options)` | Serializa PGN con comentarios y cabeceras. | Guardado, análisis | `chess.js`. |
| `toRecord(options)` | Serializa el registro que consume la biblioteca. | `App`, `GameView` | Campos serializables. |
| `toShareText(options)` | Genera el PGN portable con metadatos incrustados (`AjedrezEstado` en base64 UTF-8) para copiar y recuperar; omite el diamante. | Botón Copiar partida, biblioteca | `buildGameShareText`. |
| `getCaptured()` | Agrupa las piezas capturadas por el bando que las capturó (`captured[move.color]`, ordenadas por valor) y se recalcula desde `moveLog`, por lo que deshacer elimina las capturas de las jugadas deshechas. | Barras de jugador | `moveLog`. |
| `getMaterial()` | Calcula ventaja material. | Barras de jugador | `chess`. |
| `getHeaders()` | Devuelve cabeceras PGN. | `GameView` | `chess`. |
| `engineHistory()` | Devuelve `{ fen, moves }` con la posición inicial y las jugadas UCI de la partida para que Stockfish contemple repeticiones, regla de 50 movimientos y tablas; en Chess960 devuelve solo la FEN actual sin `moves`. | `GameView.maybeEngineMove`, `showHint` | `moveLog`, `startFen`. |
| `hasGameShareTag`, `parseGameShareMeta`, `buildGameShareText`, `encodeBase64Utf8`, `decodeBase64Utf8`, `sanitizeShareClocks`, `sanitizeShareElapsed`, `sanitizeShareCoachEntries`, `sanitizeShareTermination` | Helpers de exportación/importación del texto compartido: validan y reconstruyen metadatos, relojes, comentarios, terminación y FEN inicial. | `Game`, `App`, `LibraryView` | `TextEncoder`/`TextDecoder`, `btoa`/`atob`. |
| `normalizeTimeControl`, `formatPgnDate`, `inferTermination`, `cloneEntries` | Helpers internos de normalización/serialización. | Módulo | Datos válidos. |
| `hasCustomGameTitle(record)` | Distingue un título escrito por el jugador del título automático de registros antiguos (`customTitle` booleano o heurística por prefijo). | `GameView`, `AnalysisView`, `LibraryView`, `HomeView` | Registro de biblioteca. |

### `src/core/engine.js`

`EngineClient` encapsula el Worker UCI de Stockfish.

Campos: `name`, `variant`, `engineUrl`, `worker`, `ready`, `waiters`, `activeSearch`, `options` (Map), `onLog`, `initPromise`, `debug`.

| Símbolo | Descripción | Consumidor | Requisitos |
| --- | --- | --- | --- |
| `constructor(options)` | Configura variante (`wasm`/`asm`), URL, debug y callbacks. | App | Archivos de motor. |
| `async init({timeout})` | Arranca Worker, envía `uci`, espera `uciok` y configura hilos/hash/skill. | App | Worker y motor disponibles. |
| `#start(timeout)` | Implementación privada del arranque y `uciok`. | `init` | Worker. |
| `post(command)` | Envía comando UCI y registra si `debug`. | Métodos de búsqueda | Worker inicializado. |
| `#handleLine(line)` | Procesa líneas UCI, distribuye a waiters y busca. | Worker `onmessage` | Protocolo UCI. |
| `#handleInfo(line)` / `#handleBestMove(line)` | Parsean evaluación/PV y cierran búsqueda. | `#handleLine` | Motor. |
| `waitFor(predicate, timeout, label)` | Promesa que espera una línea o expira. | Inicialización/búsqueda | Motor. |
| `#failAll(error)` | Rechaza waiters y búsqueda activa. | Errores del Worker | — |
| `async sync(timeout)` | Espera `readyok` con `isready`. | Init | Motor. |
| `async setOption(name,value)` / `async setSkill(skill)` | Configuran `setoption`. | Init/analista | Motor. |
| `async newGame()` | Envía `ucinewgame` y resincroniza. | Nueva partida | Motor. |
| `async cancelActive()` | Detiene una búsqueda y resuelve con resultado parcial. | Undo/nueva búsqueda | Búsqueda activa. |
| `async search({...})` | Valida la FEN con `enginePositionIssue` antes de enviarla al Worker (las posiciones no admitidas se rechazan con `code: 'unsupported-position'` sin cerrar Stockfish); después ejecuta búsqueda con FEN, `moves` UCI opcionales (para conservar el historial de repeticiones y regla de 50 movimientos), MultiPV, profundidad/tiempo y timeout y devuelve líneas. | `Analyst`, `GameView` | Motor listo. |
| `async stop()` | Cancela búsqueda activa. | Vistas | Motor. |
| `terminate()` | Detiene y libera el Worker. | Cierre | Worker. |
| `buildGo(depth, movetime)` | Construye la línea `go`. | `search` | Parámetros numéricos. |
| `parseInfo(line)` | Parser exportado de líneas `info`. | Tests y `EngineClient` | Formato UCI. |
| `ENGINE_FILES` | URLs de las variantes WASM/ASM. | Constructor | Archivos vendor. |

### `src/core/analyst.js`

`Analyst` prioriza y cachea búsquedas del motor de análisis.

Campos: `engine`, `cache` (Map), `queue`, `current`, `counter`; cada trabajo guarda `positionFen`, `positionMoves` y `historyKey` además de la FEN actual.

| Símbolo | Descripción | Consumidor | Requisitos |
| --- | --- | --- | --- |
| `constructor(engine)` | Guarda el motor y crea cola/caché. | App | `EngineClient`. |
| `async init()` | Inicializa motor y fija Skill 20. | App | Motor. |
| `clearCache()` / `invalidate(fen)` | Vacían caché total o por FEN (incluidas las entradas con historial). | Vistas | — |
| `getCached(fen,depth,multipv,chess960,historyKey)` | Busca resultado suficientemente profundo para la FEN y el contexto de repetición indicado. | `analyze` | Caché. |
| `analyze(fen, options)` | Deduplica por FEN, MultiPV, variante e `historyKey`; acepta `options.history = { fen, moves }`, envía a Stockfish la posición inicial con las jugadas UCI y separa la caché del análisis sin historial. | `GameView`, `AnalysisView` | Motor y FEN válido. |
| `#pump()` | Ejecuta la siguiente búsqueda con `positionFen` y `positionMoves` y publica actualizaciones. | `analyze` | Motor libre. |
| `#linesOf(job)` | Obtiene líneas parciales de la búsqueda activa. | `#pump` | Búsqueda activa. |
| `cancelQueued()` | Cancela trabajos pendientes. | Vistas/reinicio | Cola. |
| `cacheKey`, `buildAnalysis`, `uciPvToSan`, `analysisToEvalInfo`, `terminalAnalysis` | Normalizan FEN/PV/evaluaciones y resuelven posiciones terminales; `cacheKey` añade el sufijo `|h:` cuando hay historial. | Analista/UI/tests | `chess.js`. |
| `ANALYSIS_PROFILES` | Perfiles `quick/balanced/deep/max`. | Ajustes/análisis | — |

### `src/core/quality.js`

- `QUALITY`: catálogo de etiquetas (brilliant, best, book, good, forced, inaccuracy, mistake, blunder).
- `scoreForColor(scoreWhiteCp,color)`: convierte evaluación a perspectiva del bando.
- `classifyMove({before,after,move,fenBefore,fenAfter})`: clasifica una jugada comparando evaluaciones y detectando libro/forzada/sacrificio.
- `normalizeSan`, `isOnlyMove`, `isBrilliant`: helpers internos.
- `qualityBadgeHtml(quality)`: devuelve markup del badge para renders antiguos.

Consumidor principal: `GameView`, `AnalysisView`, `report.js` y `coach.js`.

### `src/core/coach.js`

Generador de explicaciones del tutor. No toca el DOM; devuelve texto localizado.

- `describeMove({...})`: entrada principal; combina frase base, táctica, estrategia, evaluación y alternativa. Las frases de amenazas, debilidades y piezas expuestas solo se generan con `commentaryLevel: 'threats'` (o `forceThreats` para el catálogo de Aprender); en ese nivel `moveThreatAnalysis` narra solo las amenazas `created` y deja las `maintained` para las marcas visuales. La frase de alternativa con la jugada mejor de Stockfish solo se añade cuando mueve el jugador humano (`isPlayer`); en jugadas del rival queda el aviso visual `Mejor alternativa` del listado y no se repite en la explicación hablada.
- `describeAlternativeLine(analysis, fenBefore, maxPlies)`: describe la mejor línea.
- `describePositionSummary(analysis, turn)`: resumen de posición.
- `baseSentence`, `tacticalSentence`, `strategicSentence`, `alternativeSentence`, `bestIdea`, `evalSuffix`, `evalLabel`, `captureTradeText`, `countPawnsOnFile`, `countOwnPawnsOnFile`, `piecesOfColor`, `safeChess`, `dedupe`, `tutorAdvice`, `openingsInBook`, `findKing`, `hasQueens`, `undevelopedMinors`, `hasCenterPawn`, `isHanging`: helpers internos deterministas; algunos dependen de `chess.js`, aperturas y evaluaciones.

Consumidor: `GameView.generateCoachEntry`, `AnalysisView` y pruebas.

### `src/core/hintExplanation.js`

- `buildHintExplanation({ analysis, fen })`: convierte la pista de Stockfish en una explicación hablada. Reconstruye la jugada `bestMove` sobre `fen`, calcula la evaluación para el bando que mueve y el hueco con la segunda línea MultiPV, y reúne hasta dos motivos verificables: mate o mate forzado, única jugada legal, captura (libre, ganadora o simple), coronación, jaque, resolución de una pieza propia colgada, salida del jaque, enroque, amenaza simple o doble (`moveThreatAnalysis`), clavada absoluta o parcial (`pinAnalysis`), peón pasado, centro, desarrollo o libro (`isBookMove`). Añade una frase de respaldo de Stockfish (ventaja, ligera, equilibrio, posición difícil, mate forzado o mate en contra) y si la siguiente opción MultiPV queda pequeña, clara o claramente detrás. Cuando las líneas MultiPV adicionales están a 35 cp o menos de la mejor (`HINT_ALTERNATIVE_GAP_CP`), añade hasta dos alternativas (`HINT_MAX_ALTERNATIVES`, tres jugadas sugeridas contando la principal) con su nombre hablado natural y el texto `game.hintAlternativeSingle` o `hintAlternativeMultiple`; en mates forzados incluye hasta dos alternativas que también sean mate para el bando que mueve. Devuelve `{ san, moveName, reason, support, alternatives, explanation, speech, moverCp, mateIn, gapCp }`; cada alternativa incluye `{ san, moveName, move: { from, to, promotion? }, lossCp, mateIn? }` con `move` reconstruido en `fen` para poder dibujarla. `speech` usa `spokenMoveName` y `game.hintSpeech` (`Prueba {move}. {explanation}`). Respeta el altavoz general y la voz disponibles mediante `App.speak`; la pista manual usa `force: true`.

Consumidor: `GameView.showHint` y pruebas.

### `src/core/hintWalkthrough.js`

- `src/core/hintWalkthrough.js`: `findKeyReplies({ analysis, fen, excludeSan, limit })`: aplica la jugada recomendada y busca respuestas del rival que merezcan explicarse: jaques, capturas valiosas o ataques a piezas mayores. Devuelve hasta `limit` candidatos con `san`, `move`, `moveName`, `effect`, `fenBefore`, `fenAfter`, amenazas creadas y defensor detectado; la casilla atacada y su defensa se calculan con `moveThreatAnalysis` y `chess.attackers`.
- `buildHintWalkthrough({ analysis, fen, hint, keyReplyAnalyses, repeatIntro })`: compone la explicación animada con `mainSteps` (hasta 4 jugadas de la PV; la primera usa la explicación de `buildHintExplanation` o, con `repeatIntro`, «Retomamos la pista que te acabo de dar»; las siguientes alternan narrador y rival; reconoce con `seenDefenders` una defensa que ya apareció y describe como mejora posicional las jugadas sin efecto concreto), `keyBranch` (la mejor respuesta incómoda solo se incluye si `keyReplyAnalyses` trae una evaluación de Stockfish que no empeore para el jugador en más de 200 cp ni la sitúe como demasiado buena para el rival por debajo de -80 cp; la frase indica si Stockfish la considera casi igual, algo inferior o bastante inferior para el rival; señala si la pieza atacada sigue defendida; si el ataque es de caballo o alfil contra una torre defendida, añade la captura y la recaptura, calcula el balance material con `materialForFen` y elige el veredicto según si la PV principal toma o no la torre, con premisa específica de peón capturado o genérica, y explica que entregar la calidad no compensa el peón, que la línea principal no depende de ese cambio y que la dama puede salir de su casilla para recapturar), `alternatives` (hasta dos líneas MultiPV con la diferencia en centipeones, valoración natural y `replyStep` opcional con la respuesta prevista del rival para animarla como paso propio con su flecha) y `closingSpeech`. Cada paso incluye `san`, `move`, `moveName`, `actor`, `fenBefore`, `fenAfter`, `effect`, `speech`, `caption` y `quiet`; `totalSteps` cuenta los pasos hablados.
- Los textos naturales se construyen con las claves `game.hintWalkthrough*` en español e inglés y `spokenMoveName` para los nombres de jugada; no envía datos ni modifica la partida.

Consumidor: `GameView.explainHint` y pruebas.

### `src/core/analysisNarration.js`

- `ANALYSIS_NARRATION_MODES` (`off`, `key`, `full`), `normalizeAnalysisNarrationMode(mode)`: normaliza el modo narrativo del análisis.
- `shouldNarrateAnalysisMove(mode, quality)`: en `off` no narra; en `full` narra todas las jugadas; en `key` solo errores, imprecisiones, errores graves, brillantes y mejores jugadas.
- `buildAnalysisNarration({ move, ply, quality, beforeAnalysis, opening, previousOpening, transposition, tutorId, mode })`: reutiliza `describeMove` (nivel `threats` y `forceThreats` en modo completo), antepone una introducción clara para errores/brillantes, envuelve el texto con `buildStudyMoveSpeech` y calcula `moveThreatAnalysis` y `pinAnalysis`. Devuelve `{ speech, coachText, threatSquares, threatAnalysis, pins, alternative }`; en completo `threatSquares` usa `all` (incluye piezas mantenidas y descubiertos), `pins` incluye las clavadas creadas y el texto canta las absolutas al rey y las parciales a la dama, y en errores con análisis previo `alternative` reutiliza `describeAlternativeLine`. El desplegable `#analysis-narration-mode` está en la barra de la pestaña **Comentarios**, junto a «Tipo de comentarios».

Consumidor: `AnalysisView` y pruebas.

### `src/core/openings.js`

- `OPENINGS`: 99 líneas legales con ECO, nombre e idea localizada.
- `buildBookIndex()`: índice por FEN para jugadas de libro.
- `detectOpening(sanHistory)`: detecta por prefijo; usado por `Game`, `GameView`, `AnalysisView`.
- `openingAtPly(sanHistory, ply)`: apertura en una jugada concreta.
- `bookMoveForPosition(fen, random)`: elige jugada de libro para el motor.
- `isBookMove(fenBefore, san)`: valida si una jugada está en el libro.
- `openingSummary(opening)`: resumen para UI.
- `openingDisplayName(opening, language)`, `openingFamily`, `openingIdea`: nombres/ideas localizados.
- `buildBookIndex` es interno del módulo; el resto se exporta.

### `src/core/endgames.js`

- `detectPassedPawns(chess)`, `gamePhase(chess)`, `analyzeEndgame(chess)`: detectan peones pasados, fase y consejos.
- `onlyKingAnd`, `queenMate`, `rookMate`, `pawnEndgame`, `bishopsOppositeColors`: helpers de patrones.
- `collect`, `count`, `materialWithoutKings`, `isPassedPawn`, `tip`: helpers internos.

Consumidor: `GameView` (tarjeta de final), coach y análisis.

### `src/core/report.js`

- `buildTimeline(pgn)`: convierte PGN en posiciones/jugadas.
- `deriveTitle(headers)`: título legible.
- `winPercentWhite(scoreWhiteCp, mateForWhite)`: probabilidad de victoria blanca.
- `accuracyFromAnalysis(before, after, moverColor)`: precisión estimada.
- `buildReport(timeline, analyses, qualities)`: informe agregado.
- `emptySideStats()`, `resultLabelParts(result)`, `formatAccuracy(value)`: helpers/formato.

Consumidor: `AnalysisView.renderReport`, exportaciones y pruebas.

### Módulos de soporte añadidos

- `src/core/hub.js`: `normalizeHubBase(configured, fallback)` normaliza la URL del hub a un origen `http(s)` aunque se configure con `ws(s)` o ruta relativa; `resolveHubBase()` lee la configuración de runtime y la meta del documento, usando el origen actual como respaldo en web.
- `src/core/moveText.js`: `friendlyMoveName(san, translate)` convierte SAN en texto legible por piezas y casillas (enroques, captura, coronación, jaque); `figurineNotation(text, color, knownSans)` convierte jugadas SAN (piezas, enroques, capturas de peón y las jugadas conocidas, como la mejor alternativa) en glifos dentro de comentarios sin tocar casillas sueltas; `figurineSan(san, color)` usa los símbolos blancos ♔/♕/♖/♗/♘/♙ para `w` y los negros ♚/♛/♜/♝/♞/♟ para `b` (por defecto `b`); las vistas los envuelven en `.figurine-glyphs` o `.san`, con `font-size: 1.2em` para que se vean un 20 % mayores que el texto de la lista, antepone el peón del color correspondiente (♙e4, ♟exd5, ♙e8=♕+) y marca el enroque con ♔O-O/♚O-O-O; `formatPercent(value, total)` y `formatShare(value, total)` comparten el formato porcentual de Jugadas reales y del catálogo.
- `src/core/updateCheck.js`: `DEFAULT_PUBLIC_URL`, `parseVersion`, `isNewerVersion(remote, local)` y `resolveUpdateUrl({ publicUrl, native, baseUrl })`. La comparación numérica evita que versiones como `1.0.9` superen a `1.0.10`.
- `src/core/analysisSnapshot.js`: `ANALYSIS_SNAPSHOT_VERSION`, `serializeAnalysis`, `restoreAnalysis`, `buildAnalysisSnapshot(analyses, qualities, depthKey)` y `restoreAnalysisSnapshot(snapshot, positionCount, moveCount)`. Guarda en el registro de partida evaluaciones, PV y clasificaciones restaurables, y descarta instantáneas incompatibles.
- `src/core/positionSupport.js`: `enginePositionIssue(fen)`, `isEngineCompatibleFen(fen)` y `enginePositionErrorMessageKey(issue)`. Reproduce la validación estricta de Stockfish 19: hasta 32 piezas, máximo 8 peones por bando, cada pieza extra consume un peón ausente y el rey del bando que no mueve no puede estar atacado; evita que una FEN no admitida cierre el Worker.
- `src/core/titles.js`: `hasCustomGameTitle(record)` centraliza la decisión de mostrar el título del jugador o el título automático de la interfaz.
- `src/core/diagnostics.js`: `initDiagnostics(context)`, `recordDiagnostic(type, detail)`, `getDiagnosticsSnapshot()`, `hasPreviousAbnormalDiagnostics()`, `clearDiagnosticLog()`, `buildDiagnosticsReport(snapshot)`, `stopDiagnosticsForTests()`, `MAX_EVENTS` y `MAX_MEMORY`. Persiste en `ajedrez.diagnostics.v1` como máximo 120 eventos y 80 muestras de memoria; cada evento se recorta a 240 caracteres y los datos anidados a dos niveles. Marca el cierre limpio en `pagehide`/`beforeunload`; si el arranque siguiente encuentra `clean: false`, guarda `previousUnclean` con la versión, el último evento y la última memoria para el aviso. Observa `longtask` de 250 ms o más, toma memoria cada 15 s visible y expone el informe JSON con `schema: 1`. App lo inicializa en `boot`, lo registra en navegación, motores, voz y errores, y ofrece descarga y borrado en Ajustes → Datos y partidas.
- `App` (en `src/main.js`): `resolveNeuralVoiceId`, `shouldPrepareNeuralSpeech`, `scheduleNeuralSpeechWarmup`, `ensureNeuralVoiceReady` y `prepareSpeech` preparan la voz Piper solo si `speechEngine === 'piper'`, `speechEnabled` y `sound` están activos y el proveedor está disponible; el arranque programa la carga en segundo plano y `handleSettingsChange` la reprograma al cambiar ajustes de voz. `prepareSpeech` normaliza el texto, carga la voz si hace falta, sintetiza la primera frase con `PiperProvider.prepareText` y guarda la promesa mientras está en curso; `speak` espera esa promesa si coincide con el texto para no cancelar la preparación. `PiperProvider` mantiene `audioCache` (32 entradas) y `preparePromises`, y `speak` reutiliza el WAV cacheado de cada fragmento.
- `AnalysisView`: `firstNarrationText`, `prepareFirstNarration` y `schedulePrepareFirstNarration` buscan la primera locución jugable desde la posición actual, piden `App.prepareSpeech` al activar, cargar PGN, clasificar jugadas, cambiar modo de narración o navegar sin reproducir; `runPlayback` espera la preparación antes de avanzar el tablero. `LessonsView.renderStep` y `CatalogView.renderDetail` también preparan su texto hablado actual sin bloquear el render.
- `src/core/hintPhraser.js`: `HintPhraser(lang)` / `hintPhraser(lang)` es el constructor de frases de la explicación de pista. Mantiene un lexicón mínimo es/en con verbos, conectores, adjetivos con formas masculina y femenina (`defendido/defendida`), cuantificadores de evaluación y marcos estructurales; `effect(facts)` compone a partir de hechos (`capture`, `promotion`, `castle`, `escapeCheck`, `check`, `leavesAttack`, amenazas con defensor, `pin` contra rey o dama, `passedPawn`, `checkmate`, `positional`) listas, concordancia y conectores; `stepMove`, `keyReply` (con `keyReplyAssessment`), `keyResponse`, `keyStillDefended`, `exchangeTry`, `exchangeRecapture`, `exchangeVerdict`, `alternative` (con respuesta prevista y variante `repeat` para alternativas ya mencionadas), `repeatHint`, `repeatEffect` y `closing` ensamblan la narración paso a paso; `effect` acepta `seenDefenders` para reconocer una defensa que reaparece con «como ya vimos». `exchangeVerdict` combina premisa (peón capturado o objetivo genérico), ventaja previa, balance formateado, resultado de la PV (`pvTakes`: sí, no o desconocido), recaptura y nota de la dama; no hay una frase cerrada por cada combinación. Consumidor: `hintWalkthrough.js` y `tests/unit/hint-phraser.test.mjs`.
- `src/core/errorReport.js`: `rememberError(error, context)`, `buildErrorReport(error, context, options)`, `formatErrorReport(report)`, `errorIssueUrl(report)` y `submitErrorReport(report)`. El informe incluye mensaje, pila, navegador, URL sin parámetros sensibles, versión e idioma, y omite credenciales, perfiles y partidas.
- `src/core/feedback.js`: `FEEDBACK_CATEGORIES` (`suggestion`, `bug`, `other`), `ensureFeedbackToken()`, `submitFeedback(payload)` y `fetchMyFeedback()`. El token anónimo se guarda en `ajedrez.feedback.token`; el formulario envía además página, versión, idioma y un campo trampa `website`.
- `src/core/repertoire.js`: `loadRepertoire()`, `addRepertoireLine({ name, startFen, moves })`, `removeRepertoireLine(id)`, `getDueRepertoire(lines, now)` y `reviewRepertoireLine(id, grade, now)`. Persiste en `ajedrez.repertoire.v1`; `grade` admite `again` (+10 min), `good` (1 día con factor creciente) y `easy` (4 días con factor creciente).
- `src/ui/feedbackView.js`: `openFeedbackDialog()` y `openMyFeedbackDialog()` cubren el envío desde Ayuda y la consulta de respuestas del dispositivo.
- `src/ui/errorReportView.js`: `showErrorReportDialog(error, options)` presenta el informe y las acciones de enviar, copiar, descargar y abrir incidencia.
- `src/ui/repertoireView.js`: `openSaveRepertoireDialog(options)` y `openRepertoireDialog(options)` listan líneas, muestran práctica pendiente y reproducen repasos con `reviewRepertoireLine`.
- `src/ui/boardEditorView.js`: `openBoardEditorDialog(options)` edita la posición con paleta y arrastre; devuelve la FEN cuando `chess.js` puede cargarla (admite posiciones no alcanzables legalmente pero no reyes ausentes ni peones en la fila 1/8) y aplica la validación de Stockfish en jugar, analizar y guardar como inicio (`engineApply`).
- `src/ui/gameBookPanel.js`: `GameBookPanel(view, options = {})` mantiene la pestaña «Jugadas reales» de la partida (y la pestaña homónima de Análisis) e integra el antiguo Explorador; acepta `options.root`, `options.prefix` y `options.isActive` para reutilizarse en `AnalysisView` sin duplicar la lógica. `load` consulta `fetchOpeningExplorer(fen, { topGames: 3 })`, `render` pinta apertura, porcentajes, respuestas legibles, veredictos y enlaces a partidas reales de Lichess; `renderGames` crea los enlaces externos, `evaluatePosition`/`analyzeFen`/`moveVerdict`/`renderEvaluationUi` evalúan con Stockfish y muestran líneas y veredictos, `preview(san)` señala la respuesta en el tablero, `canPlay(san)` valida el turno local, `play(san)` aplica la respuesta sugerida, `saveLine` guarda la línea en el repertorio y `cancel`/`clear` invalidan cargas y evaluaciones anteriores.

## Interfaz

### `src/ui/board.js`

`ChessBoard` es el único componente que dibuja el tablero y gestiona puntero, selección, arrastre, promoción visual, coordenadas, último movimiento, jaque y flechas.

Campos: `root`, `options`, `orientation`, `pieces` (Map), `pieceEls` (Map), `pieceSet`, `selected`, `legalMoves`, `lastMove`, `checkSquare`, `pointer`, `pan`, `suppressClick`, `selectableColor`, `squares` (Map), `squaresLayer`, `piecesLayer`, `arrowsLayer`.

| Símbolo | Descripción | Consumidor | Requisitos |
| --- | --- | --- | --- |
| `constructor(root, options)` | Crea capas, casillas y posición inicial; acepta `interactive`, `orientation`, `pieceSet`, `onSelect`, `onMove`. | `GameView`, `AnalysisView`, `OnlineView`, inicio | Contenedor DOM y assets SVG. |
| `build()` | Construye casillas y listeners de puntero. | Constructor | DOM. |
| `setInteractive`, `setSelectableColor`, `setPieceSet`, `setShowCoordinates`, `setShowLegal`, `setAnimations` | Ajustes de presentación/interacción. | Vistas y ajustes | Tablero creado. |
| `setOrientation`, `flip`, `applyOrientation` | Orientación y recolocación de casillas/piezas. | Vistas | Tablero. |
| `setPosition(fen, options)` | Aplica FEN, anima último movimiento, resalta jaque y reconstruye piezas; `reverse: true` anima el retroceso de todas las piezas movidas entre la posición anterior y la nueva. | Vistas | FEN válido. |
| `animateMove(move)`, `animateTransition(previous, next)`, `slidePiece(el, from, to)` | Animan pieza y enroque o el retroceso genérico (empareja piezas por tipo/color y distancia, incluidas promociones). | `setPosition`, `undo`, Aprender | Elementos de pieza. |
| `setLastMove`, `setCheck` | Resaltados de última jugada/jaque. | Vistas | Casillas. |
| `selectSquare`, `setLegalMoves`, `clearTargets`, `clearSelection`, `getMoveForTarget` | Selección y destinos legales; el llamador pasa los movimientos de `chess.js`. | `GameView`/`OnlineView` | Lista verbose de chess.js. |
| `onPointerDown`, `onPointerMove`, `onPointerUp`, `cancelPointer`, `resetDragElement`, `attemptMove` | Arrastre/tap, captura de puntero y emisión `onMove`. Con ratón, arrastrar una casilla vacía inicia `pan` y desplaza la página con `window.scrollBy`; en táctil, `.cb` usa `touch-action: pan-y` y solo `.cb-square.has-piece` en tableros interactivos usa `touch-action: none`, de modo que el gesto sobre una pieza mueve y sobre una casilla vacía hace scroll. `cancelPointer` conserva la selección si el gesto partió de una casilla vacía. | Eventos del tablero | Puntero y piezas. |
| `squareFromPoint`, `visualPosition`, `squareAt` | Conversión coordenada↔casilla con orientación. | Puntero | Geometría DOM. |
| `setArrows`, `renderArrows` | Flechas de variante. | Análisis/juego | SVG. |
| `pieceUrl`, `parseFen`, `destroy` | Resolución de SVG, parser FEN y limpieza. | Módulo/vistas | Assets y DOM. |

### `src/ui/components.js`

- `icon(name,className)`: devuelve SVG inline del sprite.
- `showModal({...})`: modal accesible con acciones, cierre, foco atrapado y `onClose`; usado por todas las vistas.
- `closeTopModal()`: cierra el modal superior; usado por Escape/atajos.
- `confirmDialog({...})`: modal de confirmación que resuelve booleano.
- `showToast(message,type,duration)`: notificaciones no bloqueantes.
- `promotionDialog(color,pieceSet)`: selector de pieza; usado por tablero.
- `trapFocus`, helpers internos de foco.
- `EvalBar`: barra de evaluación con `setOrientation`, `setValue`, `setAnalysis`, `applyLast`; usada por análisis.
- `setButtonLoading(button,loading,label)`: estado de carga; usado por importación/análisis.

### `src/ui/render.js`

Funciones de render compartidas; no mantienen estado.

- `applyBoardWood`: resuelve las URLs de las texturas claras/oscuras elegidas (horizontal o `-vertical.svg` según `woodGrain`) y define `--sq-light-wood`, `--sq-dark-wood`, `--editor-light-wood` y `--editor-dark-wood` (`none` si no hay textura).
- `applyBoardAppearance`: aplica tema, texturas de madera por color, piezas, coordenadas y animaciones a un `ChessBoard`; los tableros de editor, vista previa, Inicio, Partida, Análisis, Sala online, Aprender, catálogo y repertorio la consumen. `board.js:applyOrientation` asigna `--wood-x`/`--wood-y` a cada casilla para que la veta de 800 % sea continua entre casillas y siga al girar el tablero; `board.css` usa `background-color` del tema y `background-image` de la textura.
- `renderPlayerBar`: construye barra de jugador, capturas, material y reloj.
- `renderCoachFeed` pinta cabeceras de jugada, comentarios y «Mejor alternativa:» con `figurineSan`/`figurineNotation`; `renderMoveList`: lista de jugadas con calidad, navegación opcional y notación figurina por color mediante `figurineSan` (`♘f3`, `♙e4`, `♔O-O` para blancas; `♞f3`, `♟e4`, `♚O-O` para negras); la SAN original queda en el título. `AnalysisView.renderBoard` añade la flecha azul de `position.lastMove` cuando `showArrows` está activo y `CatalogView.renderDetail` dibuja la flecha del paso seleccionado (`step.from`→`step.to`).
- `evalGraph.js`: `drawEvaluationGraph(canvas, { analyses, qualities, activeIndex, emptyEl, height })` dibuja la gráfica de evaluación y los puntos de error; lo comparten `AnalysisView` y la tarjeta inferior de `GameView`.
- `renderCoachFeed`: tarjetas del tutor y botón de voz.
- `evalTextFromAnalysis`, `qualityFromKey`, `endgameCard`, `escape`, `emptyQualityMap`, `recordResultInfo`: helpers de presentación.
- Consumidores: `GameView`, `AnalysisView`, `OnlineView`, biblioteca.

### `src/ui/sounds.js`

`SoundPlayer` sintetiza efectos con Web Audio. Campos `enabled`, `context`, `master`; métodos `setEnabled`, `play`, `ensureContext`, `tone`, `click`, `noise`. Lo usa `App.playSound`; requiere gesto de usuario para desbloquear el contexto.

### `src/ui/speechSync.js`
- Lanza la locución (`createSpeechSync`) con `onStart`/`onBoundary` y `speakOptions` opcionales, y expone `waitForCue(indice, { fallbackDelay })` y `state` (`started`, `finished`, `result`): espera al límite de palabra que alcanza la frase de la jugada o, si el motor no emite límites, estima el instante según caracteres y velocidad; `findSpeechCueIndices(text, frases)` localiza las jugadas sobre el texto normalizado que lee el motor. Lo usan `LessonsView` y `CatalogView` para animar las piezas sincronizadas con la voz y `GameView.speakHintWithAlternativeArrows` para marcar las alternativas de una pista.

### `src/ui/speech.js`

- `WebSpeechProvider`: Web Speech API; campos `supported`, `voices`, `onVoicesChanged`, `lastError`, `active`, `activeToken`, `token`, `currentUtterance`, `startTimer`, `noStartTimer`, `watchdogTimer`; métodos `getVoices`, `loadVoices`, `hasVoiceForLanguage`, `speak`, `pickVoice`, `clearTimers`, `armWatchdog`, `finishSpeaking(token, completed)`, `cancel`, `isSpeaking`. Retiene la `SpeechSynthesisUtterance` activa para evitar que el navegador la recolecte, identifica cada intento con `token`/`activeToken` para ignorar eventos tardíos de locuciones canceladas y espacia `cancel()` y `speak()` 50 ms para evitar que Chrome/Android descarte utterances encadenados. Si la locución no arranca en 3,5 s reintenta una vez con una utterance nueva; un watchdog de duración máxima y `cancel()` resuelven siempre la espera aunque el motor se quede colgado o falle antes de `onstart`. Cuenta como fallos los errores aunque ocurran tras `onstart` y solo los limpia tras un `onend` correcto (`noteSuccess`); `isHealthy()` deja de preferir la voz del sistema durante 30 s tras dos fallos. `consumeStalledCancel()` detecta utterances enviados que fueron cancelados antes de arrancar (por jugadas rápidas o cambio de partida) para pasar a Piper si el TTS del sistema se queda atascado. Los reintentos de arranque son tres con 6 s cada uno y `recoverSynth()` ejecuta `resume()`/`cancel()`/`resume()` para desatascar el sintetizador.
- El constructor de `ChessBoard` aplica `is-disabled` cuando `interactive: false`, de modo que los tableros de vista previa (Inicio y Ajustes) permiten el arrastre vertical de la pantalla (`touch-action: pan-y`).
- `SpeechPlayer`: fachada de voz; hooks `onSpeakStart`, `onSpeakEnd` y `onAmplitude` para sincronizar el avatar; método `getAvatarProfile(language)` para deducir el género de la voz; campos `web`, `piper`, `providers`, `supported`, `language`, `mode`, `enabled`, `volume`, `webVoiceURI`, `piperVoiceId`, `onVoicesChanged`, `onStatus`, `requestId`; métodos `registerProvider`, `getVoices`, `getPiperVoices`, `setLanguage`, `setMode`, `setEnabled`, `setVolume`, `setWebVoice`, `setPiperVoice`, `resolveEngine`, `willUsePiper`, `speak`, `waitForSpeechEnd`, `preloadPiper`, `cancel`, `isSpeaking`. Cada `speak` incrementa `requestId`, cancela el proveedor no elegido y solo permite que la petición vigente resuelva o haga fallback de Piper a Web Speech; `waitForSpeechEnd` resuelve `true` al completar y `false` al cancelar, fallar o superar el timeout. `setVolume(0..1)` se aplica a `SpeechSynthesisUtterance.volume` en Web Speech y a una ganancia de Web Audio en Piper (`PiperProvider.setVolume`/`play(wav, volume)`); `speak` admite además `options.volume`. `setEnabled(value)` es idempotente: solo cancela la locución cuando pasa de activo a inactivo, no en cada cambio de ajustes ajeno. El ajuste persistente es `speechVolume` (por defecto 1); `App.configureSpeech` lo sincroniza y multiplica por el volumen general `soundVolume` (0 si `sound` está desactivado), y Ajustes → Voz del tutor lo edita con `#settings-speech-volume`. El widget de sonido de cabecera escala efectos y voz con `#sound-volume` y su interruptor `#sound-enabled` cancela y silencia también al narrador. `candidateEngines` prueba el motor preferido y, si falla o devuelve `false` sin que la petición haya sido cancelada, cae al otro proveedor disponible para el idioma (Web Speech ↔ Piper), respetando siempre `requestId`; una cancelación o sustitución nunca dispara un respaldo. En modo `auto`, tras dos fallos del sistema se prefiere Piper temporalmente hasta que Web Speech vuelva a completar una locución. `recover()` reanuda el sintetizador pausado y desbloquea el `AudioContext` de Piper al iniciar o reanudar partida y al volver de segundo plano.
- `voiceMatchesLanguage(voice,language)`, `normalizeSpeechText(text)`: helpers. `GameView.afterMove`, `undo`, `startNew`, `resume`, `closeCurrent` y `deactivate`, `AnalysisView.goTo` y `OnlineView.applyGame` cancelan la locución anterior cuando una jugada o navegación invalida lo que estaba diciendo el narrador. `normalizeSpeechText` quita aclaraciones entre paréntesis, normaliza espacios y añade una pausa con coma antes de una casilla suelta solo si la última letra de la palabra coincide con la letra de la casilla (`de e4` -> `de, e4`, `a a4` -> `a, a4`; `a e4` queda igual) para que el TTS no las una al leer; no altera SAN como `dxe4`.
- Consumidores: `App.configureSpeech/speak`, ajustes, tutor y análisis.

### `src/ui/piper.js`

- `PIPER_VOICES`: catálogo de voces Piper (español/inglés). `splitSpeechChunks(text, maxChars=150)` divide la locución en frases/cláusulas breves (o por palabras si una cláusula es demasiado larga) para la síntesis encadenada; si hay varias frases, la primera va siempre en su propio fragmento para empezar a narrar antes y el resto se agrupa hasta el límite. `PiperProvider` aplica `this.volume` o `options.volume` mediante un nodo `GainNode` entre la fuente y el analizador; `setVolume` actualiza también el `gainNode` de una locución Piper ya en curso y mantiene `playbackVolume` para los fragmentos siguientes, y el volumen 0 silencia sin detener la locución ni el avatar.
- `PiperProvider`: worker Piper, carga de ONNX, progreso y reproducción WAV; campos `supported`, `bundled` (meta `ajedrez-piper-bundled`), `worker`, `pending`, `counter`, `latestId`, `generation`, `chunkDone`, `loaded`, `loading`, `onStatus`, `audioContext`, `source`, `voiceBase` (meta `ajedrez-piper-voice-base`); métodos `getVoices`, `hasVoiceForLanguage`, `isLoaded`, `voiceAssetUrls`, `hasRemoteBase`, `isVoiceCached`, `downloadVoice`, `ensureWorker`, `handleWorkerFailure`, `unlockAudio`, `speak`, `requestChunk`, `startChunk`, `preload`, `handleMessage`, `emitStatus`, `play`, `finishSpeaking(completed)`, `cancel`, `voiceForLanguage`. `handleWorkerFailure` (también conectado a `worker.onerror`/`onmessageerror`) descarta el Worker caído, rechaza pendientes, limpia la sesión cargada y permite que el siguiente `speak` cree un Worker nuevo o caiga a Web Speech; `startChunk` recrea un `AudioContext` cerrado, espera hasta 900 ms a `resume()` y el `onended` de una fuente antigua ya no cancela la animación ni la ganancia de la fuente nueva. `speak` cancela lo anterior, encola la primera frase y el resto en el Worker y empieza a reproducir en cuanto llega el primer WAV mientras el Worker sintetiza los fragmentos siguientes; cada fragmento se reproduce con Web Audio y se encadena hasta el final, respetando `generation` para descartar resultados obsoletos. `cancel` incrementa `generation`, envía `{type:'cancel', ids}` al Worker, detiene la fuente, resuelve pendientes y limpia la cola. El Worker (`vendor/piper/piper-worker.js`) mantiene `cancelledIds`, comprueba la cancelación antes/después de cargar voz, fonemizar y ejecutar ONNX, y responde `cancelled` para omitir trabajos pendientes; la síntesis sigue aislada en su propio Worker y no bloquea el hilo principal ni el Worker de Stockfish. `downloadVoice` guarda `.onnx` y `.onnx.json` en Cache Storage (`ajedrez-piper-voices-v1`). El Worker tiene un vigilante global (`workerWatchdogTimer`, 45 s sin mensajes) que no se reinicia al cancelar: si queda colgado aunque las peticiones se hayan sustituido, `handleWorkerFailure` incrementa `generation`, lo termina y rechaza los pendientes; la siguiente locución crea otro Worker limpio. Cualquier mensaje `error` del Worker también lo recicla. `ensureAudioRunning()` recrea o reanuda el `AudioContext` si está suspendido, cerrado o interrumpido, y las fuentes, ganancias y analizadores se desconectan al terminar o cancelar para no acumular nodos tras muchas partidas. El Worker de Piper reinicia `phonemizerPromise` si falla su creación.
- Requiere `vendor/piper` y `assets/piper`; en el build Cloudflare se excluyen.

### `src/ui/onlineClient.js`

`OnlineClient` gestiona el WebSocket, identidad, token, ping y reconexión. Campos `onMessage`, `onStatus`, `socket`, `identity`, `manualClose`, `connected`, `reconnectTimer`, `pingTimer`, `attempt`, `latency`, `url`.

| Símbolo | Descripción | Consumidor | Requisitos |
| --- | --- | --- | --- |
| `constructor({onMessage,onStatus})` | Guarda callbacks y calcula `ws/wss` con `location`. | `OnlineView` | Navegador con WebSocket. |
| `connect(identity)` | Guarda identidad y abre socket. | `OnlineView.startEntry` | `identity.mode`. |
| `open()` | Crea socket, envía create/join/resume, instala handlers y ping. | `connect`, reconexión | Servidor `/ws`. |
| `send(message)` | Envía JSON si el socket está abierto. | OnlineView/voiceChat | Socket abierto. |
| `scheduleReconnect()` / `clearReconnect()` | Backoff exponencial hasta 16 s. | Close/errores | — |
| `startPing()` / `stopPing()` | Ping JSON cada 18 s. | Open/close | — |
| `sync()` | Pide snapshot al servidor. | OnlineView | Sala activa. |
| `leave()` | Envía `leave`, cierra y desactiva reconexión. | OnlineView | — |
| `close()` | Cierre manual sin `leave`. | Pagehide/limpieza | — |
| `resolveHubUrl()` | Helper de módulo: resuelve `/ws` desde la meta `ajedrez-hub-url`, `window.AJEDREZ_HUB_URL` o el mismo origen. | Constructor | URL de Worker o misma origen. |

### `src/ui/voiceChat.js`

`VoiceChat` crea una malla WebRTC de audio. Campos `sendSignal`, `onState`, `onError`, `selfId`, `enabled`, `localStream`, `localMuted`, `peers` (Map), `audioElements` (Map), `remoteMuted`, `deafened`, `activePeerIds`, `closed`.

Métodos: `setSelfId`, `enable`, `disable`, `setLocalMuted`, `setDeafened`, `setPeerState`, `syncPeers`, `ensurePeer`, `createOffer`, `handleSignal`, `flushCandidates`, `closePeer`, `destroy`. Lo usa `OnlineView`; requiere `getUserMedia`, `RTCPeerConnection`, HTTPS en remoto y STUN accesible. No incluye TURN.

### `src/ui/tutorAvatar.js`

- `TutorAvatar`: avatar SVG del tutor; campos `container`, `gender`, `speaking`, `amplitude`, `open`, `raf`, `lastTime`; métodos `render`, `setGender`, `setSpeaking`, `setAmplitude`, `startLoop`, `stopSoon`, `applyMouth`, `destroy`. `setGender` usa `male`, `female` o `neutral` (andrógino). La boca se anima con la amplitud del audio Piper o con una oscilación mientras habla el sistema; es una aproximación de lip-sync, no fonema a fonema.
- `normalizeAvatarGender(gender)` e `inferVoiceGender(voiceName)`: normalización y heurística por nombre de voz; las voces desconocidas usan `neutral`.

### `src/ui/homeView.js`

`HomeView` construye la portada, la configuración de partida y las tarjetas. Campos DOM cacheados y estado de color/nivel/tutor. Getter `currentLevel` devuelve el nivel seleccionado. Métodos: `constructor`, `cacheElements`, `bind`, `refreshInstall` (aviso de instalación PWA/APK), `buildHeroBoard`, `applyHeroAppearance`, `bindHeroBoardResize`, `activate`, `refresh`, `refreshLanguage`, `syncColor`, `syncLevel`, `renderTutors`, `syncTutor`, `renderTimeControls`, `refreshContinue`, `renderLibrary`, `openBoardEditor`, `quickStart`, `escape`. El botón `#home-paste-game` abre el importador en modo `sharedOnly` para recuperar una partida copiada. `refreshInstall` detecta Android+Edge por User-Agent: mantiene visible la pista `install.edgeAndroidHint`/`edgeAndroidDismissed`, explica que crea un acceso directo y que hay que activar los permisos de accesos directos de Edge; el click espera `prompt()` y `userChoice`, muestra aviso de inicio, cancelación o error, y `appinstalled` confirma la instalación. La tarjeta `#card-c960` y su listener se retiraron de Inicio; `openBoardEditor` activa `allowChess960` y `onPlay` pasa `chess960: Boolean(meta.chess960)` a `App.startGame`. Consumidor: `App`; requiere `settings`, `levels`, `tutors`, biblioteca y tablero de demostración.

### `src/ui/gameView.js`

`GameView` orquesta la partida local. Campos: `app`, `root`, referencias DOM, `board`, `game`, `gameConfig`, `orientation`, `viewActive`, `engineBusy`, `searchToken`, `analysisToken`, `analysisEnabled`, `promotionOpen`, `sessionTimer`, `clocks` y estados de UI.

| Símbolo | Descripción | Consumidor | Requisitos |
| --- | --- | --- | --- |
| `constructor(app)` | Crea tablero, eval bar, eventos y cachea DOM. | `App.buildViews` | HTML de partida. |
| `cacheElements`, `bind` | Referencias DOM y listeners. | Constructor | IDs. |
| `async startNew(options)` | Crea `Game`, arranca reloj, motor y render. | `App.startGame` | `Game`, motor. |
| `async resume(record)` | Restaura registro y continúa; conserva `createdAt`, `startFen`, relojes y comentarios guardados (solo genera los ausentes). | `App.continueSession`, biblioteca, `restoreSharedGame` | Registro válido. |
| `async copyGameText` / `openPasteGameDialog` | Botón `#game-copy-btn` y acción de menú: copia `Game.toShareText({ commentaryLevel })` o abre el importador para pegar una partida. | Cabecera, menú de partida | Portapapeles/App. |
| `activate`, `deactivate`, `handleVisibility` | Ciclo de vida de pestaña/ventana y reloj. | `App.navigate`, `visibilitychange` | Partida. |
| `async initializeEngine` | Crea motor de juego y analista. | `startNew`/`resume` | WASM. |
| `setEngineStatus`, `setTab` | Estado del motor y pestaña activa. | UI interna | DOM. |
| `handleSelect`, `handleBoardMove`, `afterMove` | Flujo de jugada humana y efectos. | Tablero | Turno legal. |
| `generateCoachEntry`, `ensureCoachEntries` | Genera comentarios del tutor. | Después de jugada | Coach/analista. |
| `startAnalysisPipeline`, `ensureAnalyst`, `requestCurrentAnalysis`, `applyCurrentAnalysis`, `updateEvalDisplay`, `shouldAnnotate`, `annotateMove` | Cola de evaluación y clasificación. | Jugadas y motor | Analista. |
| `async maybeEngineMove` | Pide y aplica la jugada de Stockfish usando `game.engineHistory()` (`startFen` + jugadas UCI) para que el rival contemple repeticiones y tablas; en Chess960 busca solo la FEN actual. | Turno del motor | Motor listo. |
| `async showHint`, `explainHint`, `playHintWalkthrough`, `stopHintWalkthrough`, `closeHintWalkthrough`, `toggleAnalysis`, `updateCoachToggle` | Pista con historial completo de la partida (`game.engineHistory()`) para evitar tablas por repetición cuando hay ventaja o buscarlas cuando conviene; descarta el resultado si la posición, partida o pantalla cambian durante la búsqueda y no toca una pista obsoleta. Dibuja la flecha principal, muestra el toast `hintText` y narra `buildHintExplanation(...).speech` con `force: true` y `silent: true`; si hay alternativas, `speakHintWithAlternativeArrows` sincroniza `findSpeechCueIndices` con `createSpeechSync` y, al nombrar cada una, pinta su flecha violeta en la capa de narración durante 500 ms (`showHintAlternativeArrow`, `clearHintAlternativeArrow`; se limpia al pedir otra pista, mover, deshacer, rehacer o salir). Tras la pista, `#btn-game-hint-explain` queda visible; `explainHint` añade la clase `is-hint-walkthrough` a `#game-side-panel`, pausa el reloj, bloquea el tablero, pide a `Analyst` la respuesta a la variante incómoda cuando existe y reproduce con `playHintWalkthrough` la línea principal, esa variante y las alternativas en el tablero con voz; el cuadro `#game-hint-walkthrough`, situado en el panel lateral junto al tablero, acumula cada frase hablada en `#hint-walkthrough-caption` (resaltando la actual y conservando todas las anteriores) y ofrece `#btn-hint-walkthrough-return` para restaurar la posición y reanudar el reloj. | Botones/atajos | Motor/analista. |
| `async undo`, `async redo`, `captureRedoSnapshot`, `applyRedoSnapshot` | Deshacer restaura reloj, comentarios y análisis, anima el retroceso y apila en `redoStack` una instantánea de las tandas deshechas; `Game.redoLog` conserva las jugadas. `redo` restaura la tanda (o tandas sucesivas), vuelve a aplicar `coachEntries`, `annotated`, `gameAnalyses` y `gameQualities`, anima las piezas con `renderAll({ animate: false, reverse: true })`, avisa de la pérdida de Partida Brillante, reanuda el reloj y retoma motor/análisis. El botón `#btn-game-redo` aparece solo si hay jugadas que rehacer. | Botones/teclas | Historial. |
| `flipBoard`, `handleKey` | Orientación y atajos. | UI | Partida. |
| `startTimer`, `stopTimer`, `renderClocks` | Relojes por intervalo y render. | Ciclo de vida | Reloj activo. |
| `renderAll`, `applyAppearance`, `renderHeader`, `renderBoard`, `renderPlayerBars`, `renderMoveList`, `renderTutorSelect`, `renderCoachPanel`, `renderOpening`, `renderStatus`, `updateButtons` | Render de la pantalla. `renderMoveList` desplaza solo el scrollTop interno de `.move-list` para mostrar la jugada activa, sin `scrollIntoView` ni mover la página; CSS desactiva `overflow-anchor` en juego/análisis. `updateButtons` desenfoca el botón antes de deshabilitarlo. | Cambios de estado | DOM. |
| `renderTutorAvatar`, `setTutorSpeaking`, `setTutorAmplitude` | Actualizan el avatar SVG y su boca con el perfil de voz y la amplitud/estado de habla. | `renderCoachPanel`, `App.speech` | `TutorAvatar`, `SpeechPlayer.getAvatarProfile`. |
| `resultSentence`, `handleGameOver`, `showGameOverDialog` | Resultado y archivado automático. | Fin de partida | `App.autoSaveGame`. |
| `showGameMenu`, `showSaveDialog`, `refresh`, `refreshAppearance`, `refreshLanguage`, `regenerateCoachEntries` | Menús y actualización global. `showSaveDialog` (también abierto por `#btn-game-save` en la barra del tablero) guarda la posición actual con nombre opcional y ofrece Guardar y seguir jugando, Guardar y analizar o Guardar y salir; `saveGame` actualiza la copia de Biblioteca con el mismo id. En `maybeEngineMove`, `chooseHumanMemoryMove` consulta Lichess o el libro local antes de Stockfish en rivales humanos; `changeRivalSelection` acepta `standard:<nivel>` y `humano:<nivel>`. | App/ajustes/idioma | Vistas y datos. |

### `src/ui/analysisView.js`

`AnalysisView` reproduce, evalúa, clasifica y genera el informe de una partida. Campos: `app`, `root`, referencias DOM, `timeline`, `moves`, `analyses`, `qualities`, `index`, `orientation`, `board`, `evalBar`, `scan`, `scanToken`, `sceneSeq`, `playTimer`, `demo`, `demoTimer`, `tab`, `arrows`, `showingLanding`, `bookPanel`, `reportFilter`, `runToken`, `depthSelect`, `narrationSelect`, `runButton`, `narrationMode`, `playbackToken`, `activeThreatSquares`, `arrowPhase`, `arrowTimer`, `arrowSeq`, `animatedReverse`.

Método getter `viewActive` indica si la vista está activa. Métodos principales: `constructor`, `cacheElements`, `bind`, `activate`, `deactivate`, `showEmpty`, `showLanding`, `updateLandingUi`, `updateLandingButtons`, `openImport`, `currentAnalysisFen`, `isAnalysisRunning`, `loadPgn`, `loadRecord`, `renderAll`, `applyAppearance`, `refresh`, `refreshAppearance`, `refreshLanguage`, `renderHeader`, `renderPlayers`, `renderBoard`, `renderEval`, `renderOpening`, `renderNavigation`, `renderMoveList`, `renderTutorSelect`, `renderEnginePanel`, `renderCoach`, `renderReport`, `updateReportFilters`, `buildBestMoment`, `buildReportSide`, `qualitySymbol`, `buildKeyMoment`, `setTab`, `updateDepthLabels`, `updatePositionActions`, `playFromCurrentPosition`, `saveCurrentLineToRepertoire`, `updateArrowsButton`, `toggleArrows`, `flip`, `setNarrationMode`, `clearArrowSequence`, `startArrowSequence`, `clearAnalysisCues`, `showAnalysisCues`, `isPlaybackTokenActive`, `waitPlayback`, `buildMoveNarration`, `buildVariationStates`, `playAlternativePreview`, `finishAutomaticPreview`, `restoreAutomaticPreview`, `runPlayback`, `goTo`, `navigateStep`, `togglePlay`, `stopPlayback`, `updatePlayButton`, `handleKey`, `depthMeta`, `ensureAnalyst`, `analyzeIndex`, `afterAnalysis`, `tryClassify`, `requestScene`, `reanalyze`, `startAnalysisRun`, `stopAnalysisRun`, `updateAnalysisRunControls`, `updateAnalysisSaveStatus`, `persistAnalysisSnapshot`, `drawGraph`, `handleGraphClick`, `startDemo`, `showDemoBanner`, `removeDemoBanner`, `renderPreview`, `toggleDemoPlayback`, `stopDemoPlayback`, `exitDemo`, `setEngineStatus`, `renderEmptyRecent`, `openBoardEditor`, `showMenu`, `renderEmptyRecentForView`.

Comportamiento clave: la landing (`#analysis-empty`) muestra partida actual, importar, analizar posición, partidas históricas (abre Aprender) y recientes guardadas; `openAnalysisGame`/`loadPgn` inician un único `GameAnalysisRunner` automático con progreso, botón Detener y cambio a Recalcular solo si cambia la profundidad de sesión (`#analysis-depth`). `persistAnalysisSnapshot()` guarda automáticamente el análisis al completar, al detener o al salir, y `GameView` guarda el análisis con la partida terminada mediante `App.saveGameAnalysis`. La pestaña `book` reutiliza `GameBookPanel` con prefijo `analysis-book-`; el informe filtra `all`/`errors`/`mine` y las acciones de posición permiten jugar desde el FEN actual o guardar la línea en el repertorio. El desplegable `#analysis-narration-mode`, situado en la barra de la pestaña **Comentarios** junto a «Tipo de comentarios», elige `No narrar`, `Jugadas clave` (errores, imprecisiones, brillantes y mejores jugadas) o `Completo` (todas las jugadas, con amenazas y casillas `all` de `moveThreatAnalysis`, incluidos descubiertos, y avisos de clavadas absolutas/parciales de `pinAnalysis`). La reproducción es asíncrona: muestra la flecha azul de la jugada y tras ~520 ms la amarilla de la mejor jugada, narra con `buildAnalysisNarration` y, en errores con alternativa, entra en una vista previa temporal que anima la línea hacia adelante, la deshace paso a paso con `renderPreview({ reverse: true })` y devuelve el tablero a la posición real; `exitDemo` también anima el retroceso al salir de una demostración manual y `goTo` usa `reverse` al retroceder. Detener, navegar o cambiar de modo cancela la voz y las esperas mediante `playbackToken`; `#analysis-narration-mode` con `off` silencia la reproducción automática sin afectar al botón manual de escucha.

Helpers locales: `materialFromFen`, `kingSquareFromFen`, `clampEval`, `analysisDepth`. Consumidores: `App`, biblioteca e importador; requiere `Analyst`, `Game`, `GameAnalysisRunner`, `ChessBoard`, `EvalBar`, `GameBookPanel` y PGN.

### `src/ui/lessonsView.js`

- `LessonsView` se instancia dentro de `CatalogView` cuando existe el contenedor de lecciones y solo se activa en la categoría `lecciones`; el antiguo destino de navegación `lessons` redirige a `catalog/lecciones`. Lecciones en árbol con tablero **interactivo**. El estado es `history` (jugadas exploradas), `tree` (ramas hijas de la posición actual), `playing`, `timer`, `whyOpen`, `evaluating`, `promotionOpen`, `currentStepText`, `currentWhyText`, `currentSpokenText`, `traversalMode` (`depth`/`breadth`/`main`), `leafRoutes` y `tour`. Métodos `bind`, `activate`, `deactivate`, `refresh`, `refreshLanguage`, `refreshAppearance`, `applyAppearance`, `selectLesson`, `renderLessonList`, `recomputeTree`, `describeHistoryItem`, `spokenStep`, `traversalLabel`, `updateTourUi`, `rewindTo`, `resetToRootForTour`, `branchOptionsSpeech`, `branchOptionsIntro`, `branchChoiceData`, `branchChoice`, `positionPhrase`, `renderNavigation`, `handleNextNavigation`, `goPrevious`, `handleSelect`, `handleBoardMove`, `playBranch`, `commitMove`, `evaluateFreeMove`, `renderStep`, `renderBranches`, `renderSources`, `renderFreeResult`, `renderRoute`, `goToPathLength`, `backToBranchPoint`, `backToTheory`, `togglePlay`, `runGuidedPlayback`, `runPlayback`, `pause`, `speakCurrent`, `showWhy`, `listen`. `rewindTo`, `goPrevious`, `goToPathLength`, `backToBranchPoint` y `backToTheory` llaman a `renderStep({ reverse: true })` para animar el retroceso de piezas al volver a un nodo anterior o a la bifurcación. `spokenStep` construye `currentSpokenText` con `buildStudyMoveSpeech` y el color del paso (`Juegan las blancas: …`) para que cada paso cante la jugada antes del comentario natural; `speakCurrent`, `narrateAndWait` (reproducción), `evaluateFreeMove`, `showWhy` y `listen` usan ese texto o el mismo helper, y cada paso (siguiente, anterior, rama o reproducción) llama a `speakCurrent` si la narración está activa; `pause` y `deactivate` cancelan la voz. El selector `#lessons-traversal` (componente `TraversalControl`) elige recorrido en profundidad (DFS: completa una rama hasta su hoja antes de volver), en anchura (hojas ordenadas por longitud, alternativas de cada nivel antes de profundizar) o solo línea principal; si se cambia durante la reproducción se detiene y se reinicia el recorrido guiado con el nuevo modo. `runGuidedPlayback` usa `routesForMode`/`commonPrefixLength` para recorrer todas las hojas, rebobina con `rewindTo(prefix)` y narra con frases naturales el inicio del modo, las alternativas relevantes sin leer porcentajes ni repetirlas al volver a una bifurcación ya explicada, la rama elegida sin repetir la jugada recién anunciada, «Hasta aquí llega esta variante.», el retorno a la bifurcación y `tourComplete`; `#lessons-tour-progress` muestra «Variante X de N» o el total de variantes del árbol. `#lessons-prev` (Anterior) sube al nodo padre y `#lessons-next` (Siguiente) avanza directo si hay una única continuación o abre `#lessons-branches` con las alternativas, su idea pedagógica, barra y porcentaje estimado (`branchProbabilities`) si hay bifurcación. `renderRoute` mantiene los chips clicables (Inicio → jugadas) y, al llegar a una hoja, aparece «Fin de esta variante» con `backToBranchPoint` para reabrir las alternativas de la última bifurcación. Una jugada del tablero que coincide con el árbol sigue la teoría; si no, `evaluateFreeMove` analiza antes/después con `App.ensureAnalyst()`, clasifica con `classifyMove`, guarda `freeExplanation`, comenta con `describeMove` ampliado y ofrece `Volver a la teoría`.
- `src/core/lessons.js`: árboles de `LESSONS` (Italiano, Siciliana, Gambito de Dama y Gambito de Rey) con ramas principales, variantes y transposiciones; `getLesson`, `getMainLine`, `lessonTitle`, `findBranch`, `moveLabel`, `validateLessonTree` (comprueba que todas las SAN son legales). Las ideas pedagógicas se localizan con `lessons.ideas.*` y las referencias externas viven en `lesson.sources` (Lichess, Chess.com y FIDE).
- `src/core/openingTranspositions.js`: `hashTranspositionKey` (dos hashes FNV-1a de 32 bits), `normalizeMoveSequence` (quita `+`/`#`) y `normalizeTranspositionFen` (cuatro primeros campos FEN); `findOpeningTransposition(sans, fen, { previousOpening, previousTransposition })` consulta el índice precalculado por FEN y devuelve `{ name }` solo si la secuencia actual no coincide con ninguna línea canónica de esa posición y el destino no se anunció ya como última transposición; prioriza el nombre local/catálogo y luego Lichess. El índice compacto `openingTranspositionsData.js` (3893 posiciones) se regenera con `node tools/build-opening-transpositions.mjs` a partir de `OPENINGS`, las fichas de aperturas y `assets/openings/*.tsv`. `LessonsView` y `CatalogView` guardan la transposición del paso y de cada alternativa: `renderBranches` muestra «Transpone a …» en la tarjeta y un recuadro `lessons-transposition-box` con el aviso escrito; `renderStep`/`renderDetail` añaden `lessons.transpositionNotice` al texto y a la locución, y `branchOptionsSpeech` usa las claves naturales `tourMostPlayed`, `tourAlsoPlayed`, `tourLessFrequent`, `tourBranchContinues` y `tourBranchTransposes` en el recorrido automático.
- `src/core/branchNarration.js`: `selectRelevantBranches(branches)` usa `branchProbabilities` y conserva solo las alternativas con porcentaje estrictamente mayor que 15 (máximo 3, ordenadas por probabilidad y devueltas en el orden de la rama); `relevantBranchNarration` añade a cada una su continuación principal de hasta 3 jugadas (`children[0]`) y busca una transposición a lo largo de esa continuación mediante `findOpeningTransposition`; `relevantBranchNarration` conserva el color de cada alternativa y `formatBranchNarration` ordena por probabilidad, asigna `rank` y construye frases naturales sin porcentajes con `lessons.tourMostPlayed` («Con las blancas, lo más jugado es…»), `lessons.tourAlsoPlayed` («Con las negras, también se suele jugar…») y `lessons.tourLessFrequent` («Con las blancas, otra variante menos frecuente es…»), añadiendo `tourBranchContinuesFirst`/`Next`/`Last` con el color de cada movimiento de la continuación y `tourBranchTransposes` para la transposición. `LessonsView.branchNarrationOptions` y `CatalogView.branchNarrationOptions` alimentan la narración automática; `narrateAlternatives` ya no repite la introducción y cada alternativa se cita por separado mientras se previsualiza. Si no hay al menos dos variantes relevantes, no se anuncia el bloque; al volver a una bifurcación ya explicada, `LessonsView` no vuelve a listar las alternativas.
- `src/core/narrationCues.js` y `src/ui/narrationMarks.js`: `threatSquaresFromText(text)` extrae las casillas de las frases con palabras de amenaza o debilidad en varios idiomas; `detectMajorSacrifice(move, fenAfter)` detecta dama/torre que queda capturable con pérdida material neta negativa tras la mejor respuesta inmediata (y sin mate inmediato); `moveThreatAnalysis({move, fenBefore, fenAfter})` compara las piezas enemigas amenazadas cualificadas (valor ≥3 o colgadas) antes y después y devuelve `all`, `created` (incluidos descubiertos) y `maintained`; `pinAnalysis({move, fenBefore, fenAfter})` detecta desde la FEN y las reglas de `chess.js` las clavadas creadas por la jugada, absolutas (pieza entre el deslizante rival y su rey) o parciales (entre el deslizante y su dama), y devuelve `all`/`created`/`maintained` con pieza, casilla, atacante, objetivo y tipo; `narrationCuesForMove` combina amenazas, clavadas y sacrificio y `showBoardNarrationCues(board, { text, move, fenAfter, alternatives, threatSquares })` pinta las flechas violetas de alternativas, las casillas amenazadas naranjas (usando `threatSquares` explícito si se pasa) y el bombazo; en partida `GameView.syncPersistentThreatMarks` reaplica las amenazas de la última jugada mientras `commentaryLevel === 'threats'`; `clearBoardNarrationCues(board)` limpia flechas y marcas. Las vistas lo llaman antes de `app.speak` y lo limpian al resolverse la promesa de voz o al pausar.
- `src/ui/narrationMarks.js`: además de `showBoardNarrationCues`/`clearBoardNarrationCues`, exporta `animateBoardStep(board, { beforeFen, afterFen, move, wait, isActive, beforeMove })` (coloca la posición anterior, muestra la flecha, espera `beforeMove` o un retardo y anima el movimiento hasta la posición posterior) y `previewBoardLine(board, { startFen, sans, initialMove, wait, isActive, beforeMove })` (recorre la rama y su continuación esperando `beforeMove(indice)` antes de mover cada pieza y actualizar la flecha violeta). `LessonsView.narrateStepWithMove` y `CatalogView.narrateStepWithMove` lanzan la voz, esperan con `speechSync.js` a que se pronuncie la jugada (o el color si ya se anunció) para animar y muestran amenazas/bombazo al aterrizar; `narrateAlternatives` ejecuta `previewBoardLine` con una espera por frase de jugada mientras suena la locución y restaura el tablero al terminar. `studySpeechWithoutMove` omite la jugada recién enumerada entre las alternativas.
- `src/ui/board.js`: capas `.cb-threat-layer`, `.cb-narration-arrows` y `.cb-effects-layer`; métodos `setNarrationArrows`, `setThreatSquares`, `clearNarrationMarks` y `playBombazo(square)` (partículas y núcleo animados en `board.css`, colores `#c084fc`, `#ff7a1a` y paleta de explosión). `setPosition` limpia las marcas; `setOrientation` las recoloca.
- `src/core/coach.js`: `describeMove` acepta `transposition` (calculada por `findOpeningTransposition` en GameView, OnlineView y AnalysisView) y solo añade `coach.extendedTransposition` cuando existe una transposición real; ya no deduce una transposición por el mero cambio de nombre/ECO entre la apertura anterior y la nueva (evita el falso «transpone a Apertura Española» en Bb5).
- `src/core/catalogVariations.js`: `isVariationItem(item)` reconoce fichas con `moves` sin `fen` de las categorías `clasicas`, `modernas`, `defensas` y `gambitos`; `openingFamilyKey(name)` asigna una clave canónica de familia en español e inglés (por ejemplo `espanola`, `petrov`, `stafford`, `philidor`, `legal`, `evans`, `eslava`, `semieslava`, `siciliana-cerrada`, `siciliana-grand-prix`), `variationFamilyPrefix(item)` elige el prefijo de apertura contra `OPENINGS` (o el prefijo común más largo con al menos 3 jugadas) y `scopeTree(branches, prefix)` recorta el árbol a ese prefijo. `buildVariationTree(item)` construye un árbol cacheado por familia con solo las líneas de esa misma clave de `CATALOG_ITEMS`, `OPENINGS` y la base ampliada (hijos ordenados por frecuencia con `probability` como peso), y devuelve una cadena lineal para el resto de fichas con jugadas. Así la Española empieza obligatoriamente por `e4 e5 Nf3 Nc6 Bb5` y no muestra `Bc4` (Italiana); Petrov no muestra Stafford (`Nc6`), Philidor no muestra el Mate de Legal, Evans no muestra la Italiana (`d3`), Eslava no muestra Semieslava (`e6`) y Siciliana cerrada no muestra el ataque Grand Prix (`f4`). `CatalogView.rebuildPreview` prefiere la línea principal de la ficha mientras la ruta es su prefijo y, tras desviarse, sigue la continuación de mayor peso; `stepForNodes` genera y cachea la explicación de cada prefijo con `buildSteps`.
- `src/core/lessonTraversal.js`: `TRAVERSAL_MODES` (`depth`, `breadth`, `main`) y `normalizeTraversalMode(mode)` normalizan el modo; `collectLeafRoutes(tree)` devuelve todas las rutas raíz-hoja (cada una un array de referencias a nodos), `depthFirstRoutes(routes)` conserva el orden DFS, `breadthFirstRoutes(routes)` ordena por longitud de hoja y luego por orden DFS, `routesForMode(tree, 'main'|'depth'|'breadth')` selecciona el recorrido, `commonPrefixLength(a, b)` calcula el prefijo compartido para rebobinar, `leafRouteCount(tree)` cuenta las variantes completas y `branchProbabilities(branches)` reparte 100 % entre alternativas (peso explícito `probability` o estimación descendente con la línea principal primero y reparto por mayor resto). Las rutas cubren todos los nodos del árbol sin duplicar hojas.
- `src/ui/traversalControl.js`: componente `TraversalControl(select, { value, onChange })` que rellena un `<select>` con los tres modos traducidos (`lessons.traversalDepth/Breadth/Main`), sincroniza el valor y avisa del cambio; `setValue(mode)`, `populate()` y `refreshLanguage()` mantienen el control al día. Lo reutilizan `LessonsView` (`#lessons-traversal`) y `CatalogView` (`#catalog-traversal`), siempre visibles durante la reproducción.

### PWA iOS

- `index.html` incluye meta `apple-mobile-web-app-*`, `apple-touch-icon`, `apple-touch-startup-image` para tamaños de iPhone y `assets/splash/splash-*.png`. `src/styles/base.css` respeta `safe-area-inset-left/right` en cabecera y navegación inferior. `HomeView.refreshInstall` detecta iOS (`iPhone|iPad|iPod`) y no instalado para mostrar instrucciones de Compartir → Añadir a pantalla de inicio en lugar del botón de instalación/APK. Guía completa en `docs/IOS.md`.

### Quality gates y tests

- `eslint.config.js`: reglas de errores con `no-undef` y globals browser/node/serviceworker. `tests/unit/*.test.mjs` (node:test): `game`, `chess960-game` (enroque 960, PGN y restauración), `game-analysis` (pasada rápida/refinado y recuperación de Partida Brillante), `catalog` (árbol de variantes, familias ES/EN y probabilidades), `catalog-search` (buscador local, base de Lichess y árbol ampliado por familia), `hint-explanation` (motivos tácticos, defensivos, estratégicos, evaluación/MultiPV y alternativas buenas de la pista), `opening-transpositions` (detección FEN y aviso de transposiciones), `branch-narration` (filtro >15 %, máximo 3, continuación y transposición narradas), `narration-cues` (amenazas y sacrificios mayores), `catalog-notes`, `rivals`, `tutor-speech`, `analysis-snapshot`, `update-check`, `error-report`, `repertoire`, `structure`, `position-support`, `lesson-traversal` (cobertura y orden DFS/BFS de las variantes), `stream-studio` (estado de emisión, escenas, encuestas, enlaces y parser Twitch) e `i18n` (registro de portugués de Brasil). `tests/e2e/` (Playwright): `smoke`, `learn`, `explorer`, `narration` (incluye jugadas rápidas: solo comenta la última y no silencia al narrador, y comprueba que cambiar el nivel de comentarios no corta la voz ni bloquea la siguiente), `install-pwa` (Edge Android: acceso directo, permisos y aviso al no instalarse), `hint` (la Pista envía el historial UCI, evita Qf8+ cuando sería la tercera repetición y narra jugada y motivo), `board-editor`, `repertoire`, `feedback`, `error-report`, `game-time`, `stream`, `game-tools`, `diamond`, `copy-game` (copia y recuperación completa de partida como texto), `wood-textures`, `analysis-flow` (landing de Análisis, flujo único con Detener/Recalcular, auto-guardado, Jugadas reales, filtros y acciones de posición), `analysis-narration` (flechas secuenciales, modos de narración, explicación de errores, variación ida y vuelta animada y amenazas por descubierto en modo completo), `endgame-analysis`, `traversal-zoom` (recorrido de fichas y zoom de página), `mobile-ui`, `stale-cache` y `regressions`; cubren motor, catálogo/lecciones, explorador, editor, repertorio, feedback, errores, ritmo de juego, estudio de emisión integrado con pizarra/variaciones/repetición URL/OBS/remoto/evaluación Stockfish, barras simplificadas de Emitir o grabar y Configurar posición, paleta de piezas arrastrable, modo ampliado, tamaño de letra/scroll móvil y análisis guardado. `playwright.config.js` usa Chrome local visible y Chromium headless en CI.
- `tools/test-runner.mjs`: librería asíncrona `runQualityGates({lint, unit, e2e, parallelE2e})` y `runCommand`, ejecutable con `npm test`. `.github/workflows/quality.yml` es reusable y se invoca desde `pages.yml` y `android.yml` como dependencia obligatoria antes de publicar.

### Ventana de Windows (PWA)

- `manifest.webmanifest` usa `display_override: ["window-controls-overlay", "standalone"]`. En `src/styles/base.css` la media query `@media (display-mode: window-controls-overlay)` reserva `env(titlebar-area-height)` con relleno del `body`, una franja fija arrastrable y desplaza la cabecera; `.app-header` es zona de arrastre (`app-region: drag`) y sus botones/nav vuelven a `no-drag`. La tarjeta «Acerca de» de Ajustes incluye un desplegable `about-stockfish` que explica qué es Stockfish, por qué se usa y que la compilación WebAssembly incluida es reducida (single-thread) y no la más potente; el nivel se ajusta al Elo indicado. Esto evita que los botones nativos tapen la cabecera y permite mover la ventana desde la barra de la app.

### `src/core/rivals.js`, `src/ui/rivalAvatar.js`

- `RIVALS` / `getRival`: perfiles `standard`, `humano`, `bruto`, `garrulo`, `aficionado`, `club` y `veterano` con `depth`, `movetime`, `multipv`, `temperature`, `maxLossCp`, `blunderChance`, `blunderMaxLossCp`, `rating`, `memoryPlies`, `memoryChance` y `habits`. `chooseRivalMove` convierte las líneas MultiPV en candidatas, calcula pérdida respecto a la mejor, aplica softmax con temperatura, sesgos de hábitos, despiste ocasional y `timePressure` (0–1, aumenta errores/temperatura si el reloj del rival está bajo); los perfiles clásicos se recalibraron con `rating`, memoria y parámetros de nivel, y `bookDepth`/`bookChance`/`schemaConfusion` quedan como campos heredados sin descartar el libro al azar. En Inicio, el bloque `#home-level-block` se muestra para Stockfish y `humano` (los perfiles de fuerza fija muestran `home.rivalOverridesLevel`); `#home-level-elo` de `humano` enseña la franja Lichess. `GameView.maybeEngineMove` usa `Game.rivalId`, pide memoria humana (`chooseHumanMemoryMove`: Lichess por franja/ritmo con token y caché, libro local offline si falla), y en el resto solicita MultiPV a Stockfish con el perfil resuelto y elige con `chooseRivalMove`; `renderPlayerBar` muestra el avatar (`rivalAvatarSvg`, incluido `humano`). El selector `#game-rival-select` combina `standard:<nivel>`, `humano:<nivel>` y los perfiles fijos; `GameView.changeRivalSelection` actualiza `rivalId`/`levelId`, cabecera, barras de jugador y preferencias, sin coste de diamante antes de la primera jugada. `rivals.<id>` está en i18n (es/en y fallback en).
- `src/core/humanRival.js`: `HUMAN_RIVAL_ID`, `humanRatingBand`/`humanRatingLabel` (ocho franjas Lichess), `getHumanLevelProfile`/`humanProfileForGame`, `speedsForTimeControl`, `timePressureFactor`, `buildOfflineHumanBook`/`loadOfflineHumanBook` (árbol por posición construido desde `OPENINGS` y los TSV CC0 de Lichess, con conteo de continuaciones), `pickBookMoveFromBook`, `pickLichessMoveFromData` (pondera victorias+tablas+derrotas reales por jugada, filtra ilegales y muestra mínima), `chooseLichessOpeningMove` (petición `/lichess` con token, caché local 7 días/120 entradas, intervalo mínimo 3,2 s y bloqueo temporal ante 401/429), `chooseHumanMemoryMove` (memoria Lichess y caída al libro local/modelo) y `resetHumanRivalCachesForTests`. El libro offline usa la clave de posición (primeros cuatro campos FEN) y los niveles nuevos van de `aprendiz` (franja 0) a `gran-maestro` (2200+).

### `src/ui/chess960View.js`

- **Chess960 en la partida normal**: la antigua `Chess960View`, su pantalla `#screen-chess960` y la tarjeta `#card-c960` se retiraron. `GameView.startNew({ chess960: true, startFen })` crea un `Game` que usa `VariantChess` como motor de reglas y conserva tablero, relojes, Stockfish con `UCI_Chess960` (en `EngineClient.search` y al inicializar), evaluación, tutor, narración, pistas, deshacer, reinicio, guardado, PGN con etiquetas `Variant`/`FEN` y estudio de emisión. `Analyst` recibe `chess960` en cada trabajo para activar `UCI_Chess960` y convertir PV/mejor jugada con `VariantChess`; `GameView` omite detección de aperturas y Jugadas reales muestra un aviso (`game.bookChess960Unavailable`). `App.openAnalysisGame`/`openAnalysisRecord`/`openAnalysisPgn` avisan de que el análisis con chess.js no admite enroque 960. `HomeView` y `GameView` ofrecen Chess960 dentro de «Configurar posición» y llaman a `App.startGame` con `chess960`; «Empezar otra partida» reinicia en ajedrez estándar y «Reiniciar partida» conserva la posición 960. Las partidas 960 nacen con Partida Brillante (`diamond.conditionsChess960`), se clasifican como Chess960 en cabecera, biblioteca, Inicio y resultado, y `buildGameIntro({ chess960, commentaryLevel })` solo se pronuncia al arrancar: en Normal anuncia Chess960 y en Ampliado/Amenazas añade la explicación del enroque (`game.introChess960Extended`).
- `src/core/chess960.js`: `generate960Position` crea una de las 960 disposiciones válidas (alfiles en colores opuestos, rey entre torres), devuelve FEN y posición chessops; reexporta `Chess`, `parseFen` y `makeFen`.

### Perfil local y logros (`src/core/profile.js`, `src/ui/profileView.js`, `src/ui/avatar.js`)

- Perfil local persistente (`ajedrez.profile.v1`): usuario único local, nombre visible, descripción, avatar por capas, privacidad y fechas. `usernameError` valida 3-20 caracteres alfanuméricos/guion bajo. El editor de avatar usa `AVATAR_OPTIONS` y `renderProfileAvatar`. Progreso (`ajedrez.progress.v1`): `recordActivity`, `getProgressStats`, `ACHIEVEMENTS`, `getAchievements`; las actividades guardan `cleanBest` y `assistedBest`. `CatalogView.maybeRecordCompletion` registra fichas no-desafío al llegar al final de su recorrido (`catalog`/`lesson`); `LessonsView.commitMove` (integrado en la categoría de lecciones de `CatalogView`) registra una lección al alcanzar una hoja (`lesson`) con `clean: !lessonAssisted`; mostrar «¿Por qué?» o evaluar una jugada libre marca `lessonAssisted` y la interfaz muestra `Logro limpio` o `Práctica con ayuda` en `#lessons-clean-state`. `CatalogView` permite resolver desafíos en el tablero: la solución sin mostrar ayuda registra logro limpio; mostrar la solución registra práctica asistida. La nube usa D1 (binding `DB`, base `ajedrez-db`, esquema `schema.sql`) con API en el Worker: `POST /api/profile/sync` (registro/actualización por token secreto local), `GET /api/profile/me` y `GET /api/profile/:username`. El cliente genera un `syncToken` aleatorio en `ensureSyncToken`, lo guarda en el perfil local y lo envía como credencial; el Worker guarda solo su hash SHA-256. El código de recuperación se genera en cliente (`ensureRecoveryCode`), se guarda solo su hash en `recovery_hash` y permite canjearlo por un token nuevo en `POST /api/profile/recover`. `recordActivity` programa `queueCloudSync` para sincronizar en segundo plano; guardar el perfil sincroniza si ya está conectado. Amistades: API `/api/friends` (listar), `/api/friends/request`, `/api/friends/respond`, `/api/friends/remove` y `/api/friends/block` con la tabla `friendships`; `ProfileView` muestra solicitudes recibidas/enviadas, amigos y acciones aceptar/rechazar/eliminar. Torneos MVP: `deploy/cloudflare/src/tournaments.js` (`/api/tournaments`, `/:id`, `/:id/join`, `/:id/start`, `/:id/match`) y `TournamentsView`; liga round-robin, inscripción, emparejamientos, clasificación y reporte de resultados por el organizador. `tournament_matches` guarda los cruces.

### Narración conversacional y calidad en el tablero

- `src/core/tutorSpeech.js`: `hasMoveFlag` normaliza `move.flags` de chess.js (string) y de `VariantChess` (array) para detectar enroques sin lanzar `flags.some is not a function`; `buildSpokenMove` construye solo el texto hablado; distingue jugador, respuesta del tutor y jugada del tutor, usa `TUTOR_SPEECH_PHRASES` (11 idiomas, incluido `pt`) con selección aleatoria sin repetición inmediata, destaca libro/gambito/jugada brillante/error/jaque/enroque/captura/coronación y no añade coletillas genéricas de nivel ampliado: el detalle extra procede solo del texto real de `describeMove`/`coachText`. `buildStudyMoveSpeech({ san, coachText })` se usa en `CatalogView`, `LessonsView` y `AnalysisView` para anteponer siempre la jugada hablada (`spokenMoveName`, p. ej. «Peón a e4.») al comentario humanizado sin eliminar ninguna frase de este. En partida, `GameView.speakCoachEntry` (botón de voz de cada tarjeta del tutor) y `speakCoachFallback` usan `buildSpokenMove` para anunciar igualmente la jugada; `StreamView.narrateScene` convierte las jugadas fantasma con `spokenMoveName`. `cleanSpokenCoachText(text, { san, move })` elimina de la locución las frases que mencionan al motor/Stockfish y las que repiten la jugada ya nombrada en la apertura conversacional (casilla destino, SAN o enroque); el texto escrito no cambia. En jugadas propias del tutor no presume de las mejores y, si comete un error, usa las variantes `ownMistake` («me he equivocado…»). `temptingAlternative` se omite en la voz cuando mueve el rival (`!isPlayer && !neutral`), y `describeMove` no nombra la alternativa mejor en jugadas no humanas; el listado conserva la insignia de calidad y `Mejor alternativa: {san}`. `GameView.spokenComment` la usa en `generateCoachEntry`, `annotateMove` y `speakCoachFallback`; el texto escrito de la explicación no cambia.
- `ChessBoard.onPointerUp` mantiene la selección tras un clic simple sobre una pieza propia (solo `deselectOnTap` la cancela al pulsar de nuevo la misma casilla), de modo que el segundo clic sobre una casilla destino ejecuta la jugada. `ChessBoard.showQualityBadge(square, quality, duration)`: añade un badge temporal `.cb-quality-badge` en la esquina superior derecha de la casilla afectada; `setPosition` y `destroy` limpian badges y timers. `annotateMove` lo muestra al clasificar la última jugada.

### Narrador online voz en off

- Ajuste `onlineNarrator` (`off`/`normal`/`extended`/`threats`) y selector `#online-narrator` en la barra de la sala. `OnlineView.applyGame` detecta una jugada nueva (ignorando snapshots iniciales/reconexiones) y llama a `narrateOnlineMove`: reconstruye el FEN anterior desde `gameData.history`, analiza antes/después con `App.ensureAnalyst()`, clasifica con `classifyMove`, comenta con `describeMove` y construye la locución neutral con `buildSpokenMove({ neutral: true, ... })`, hablándola con `force: true`. El token `narrateToken` invalida análisis pendientes al salir o cambiar de sala. Cada cliente narra localmente; no se envía audio por la sala.

### Humanización de la voz

- `src/core/tutorSpeechHumanize.js`: `humanizeSentence` reescribe imperativos/impersonales con sujeto «Esta jugada…» y `orientTutorSentence` adapta posesivos de amenazas/debilidades/riesgos según `isPlayer`/`neutral` (`tu/su/mi`); `cleanSpokenCoachText` solo elimina la primera frase-base que repite la casilla/SAN (no frases de riesgo o debilidad). `humanizeSentence` reescribe imperativos/impersonales en español e inglés (teoría, desarrollo, centro, captura, amenazas, debilidades, gambito, ideas…); la teoría pasa a «Vamos a seguir la teoría de esta línea: …» para no repetir «apertura» cuando el nombre empieza por «Apertura» y `humanizeTutorText` lo aplica a los textos hablados de lecciones, catálogo, explorador y Chess960. `src/core/tutorSpeechProfiles.js` contiene descripciones habladas en primera persona de tutores y niveles para los once idiomas (es/en/pt revisados a mano; resto automático). `buildGameIntro` y `buildRivalIntro` las usan.

### Presentación del rival y alternativas tentadoras

- **Análisis en partida normal**: En el panel de comentarios de `GameView` el selector de tutor se muestra como «Tipo de comentarios» con ayuda explícita y sin chip «Stockfish 19»; se retiró el botón duplicado «Pedir una pista» (queda `#btn-game-hint` en la barra). Las pestañas `.tabs` usan `flex-wrap: wrap` sin scroll horizontal. `AnalysisView` aplica el mismo tratamiento al panel Comentarios y convierte las jugadas SAN de sus explicaciones y alternativas a glifos. `GameView` mantiene `gameAnalyses`/`gameQualities` por posición y jugada y muestra `#game-analysis-panel` al final de la pantalla cuando `analysisEnabled` es verdadero. `GameAnalysisRunner` lanza en el Worker de `App.ensureGameAnalyst()` una pasada rápida (`GAME_ANALYSIS_QUICK`, profundidad 10/120 ms) sobre todas las posiciones y después una de refinado (`GAME_ANALYSIS_REFINE`, profundidad 18/1800 ms); `stop()` invalida el token y también descarta el arranque pendiente de `getAnalyst()` para que no reactive la fase ni el botón Detener tras detener el análisis. `GameView.resume` la inicia automáticamente y actualiza gráfica, precisión y clasificaciones al recibir cada resultado. En `GameView.annotateMove` la locución automática solo se lanza si la anotación corresponde a la última jugada (`gameRef === this.game`, `ply === gameRef.ply - 1` y `fen === move.after`); una anotación antigua que termina tras jugadas rápidas actualiza la tarjeta pero no cancela ni sustituye la voz de la jugada actual, y `speakCoachFallback` aplica la misma guarda. En `AnalysisView` el mismo runner es el único flujo de análisis: `startAnalysisRun()` lo arranca automáticamente al cargar la partida, `stopAnalysisRun()` detiene y guarda un parcial, y `reanalyze()` solo está disponible tras cambiar la profundidad (`#analysis-depth`) respecto al análisis existente. Al terminar una partida (o completarse/detenerse el análisis) se guarda automáticamente la instantánea con `App.saveGameAnalysis`/`persistAnalysisSnapshot`, y el resultado indica que el análisis se guardó en la Biblioteca; al abrir de nuevo la partida se reutiliza la instantánea. `GameView.undo` anima el retroceso con `board.setPosition(..., { reverse: true })` y recupera la Partida Brillante cuando se vuelve a la posición inicial válida (`Game.restoreDiamondAtStart()`).
- **Modo único**: `HomeView.quickStart()` inicia siempre `mode: 'engine'`; ya no existen botones separados «Jugar contra el motor» y «Jugar con tutor», la tarjeta de modo tutor ni el selector de tipo de tutor en Nueva partida (se conserva `preferredTutor`/`DEFAULT_TUTOR` y el cambio en la pestaña Comentarios de la partida, renombrada desde Entrenador para distinguirla de Jugadas). `GameView` trata cualquier partida igual: `commentaryEnabled()` depende de `commentaryLevel !== 'off'` y `needsAnalysis()` de `showEval || commentaryEnabled()`. En la cabecera del panel lateral están `#game-show-eval` (enlazado a `settings.showEval`) y `#game-commentary-level` (`off`/`normal`/`extended`/`threats`, enlazado a `settings.commentaryLevel`). `applyLiveOptions({depthChanged})` recalcula `analysisEnabled`, sincroniza controles, regenera comentarios si cambia la profundidad, actualiza la evaluación y arranca el análisis cuando hace falta; cambiar entre niveles activos no vuelve a anotar ni habla de nuevo la jugada anterior (`commentsStarted` solo es verdadero al pasar de `off` a un nivel con comentarios), de modo que no corta la locución en curso y la siguiente jugada se sigue narrando; `updateEvalDisplay` solo oculta la evaluación si `showEval` es falso. `shouldAnnotate`, `shouldNarrateMove`, `generateCoachEntry`, `annotateMove` y `speakCoachFallback` respetan `commentaryEnabled()`. La pestaña «Jugadas reales» (`tabBook`, `GameBookPanel`) concentra el antiguo Explorador: consulta `fetchOpeningExplorer` con `topGames=3`, muestra respuestas y enlaces a partidas reales, evalúa con Stockfish, permite previsualizar o jugar la respuesta habitual y guardar la línea en el repertorio; ya no existe una pantalla ni tarjeta general de Explorador. El antiguo `settings-auto-tutor` desaparece de Ajustes; `settings-commentary-level` incluye `off`. En Comentarios, `#game-tutor-select` está dentro de `.coach-type-field` con el rótulo `game.coachTypeLabel` y la ayuda `game.coachTypeHelp`; se retiró el chip «Stockfish 19» y el botón `#btn-coach-hint` duplicado de Pista. El selector único `#game-rival-select` se puebla con `populateRivalSelect`: opciones `standard:<nivel>` para Stockfish con cada `LEVELS` y perfiles `RIVALS` humanos; `changeRivalSelection(value)` deriva a `changeLevel`/`changeRival` y actualiza `rivalId`, `levelId`, `gameConfig`, `preferredRival`/`preferredLevel`, cabecera y barras de jugador. Cambiar rival o nivel antes de la primera jugada (`ply === 0`) no retira la Partida Brillante; durante la partida sí (`level`/`rival`). `flipBoard` solo cambia la orientación y no retira la insignia. `applyLiveOptions` vigila el nivel de comentarios: aumentarlo durante la partida anota el máximo (`noteCommentaryLevel`) y retira la insignia (`commentary`); disminuirlo no la retira y mantiene `commentaryMax`. `breakDiamond(reason)` se llama al pedir pista (`hint`), abrir «Jugadas reales» (`book`), abrir Configurar posición (`position`), deshacer (`undo`), cambiar nivel o rival durante la partida (`level`/`rival`) o aumentar comentarios (`commentary`); las partidas con `startFen` no estándar que no sean Chess960 nacen con `diamond: false` y motivo `customStart`. El botón `#btn-game-restart` y el menú de partida añaden **Reiniciar partida** (`restartGame`): muestra un diálogo con «Cancelar», «Reiniciar sin guardar» y «Guardar y reiniciar»; `restartCurrentGame(gameRef, save)` guarda con `app.saveGame` o descarta con `app.discardGameRecord(game)` (borra el registro autoguardado y la sesión si coincide) antes de llamar a `startNew(this.gameConfig)` (conserva la posición inicial de esa partida). En cambio, `showGameMenu`/resultado usan `{ ...this.gameConfig, startFen: STANDARD_START_FEN }` para «Empezar otra partida» y `HomeView.quickStart` pasa `startFen: STANDARD_START_FEN`; `GameView.resume` rellena `gameConfig.startFen` con la cabecera FEN del PGN o la estándar. `renderDiamondBadge`/`diamondBadgeHtml` muestran la insignia activa o perdida en el panel, el banner de resultado y el diálogo final; `LibraryView` y `HomeView` usan `src/ui/diamondBadge.js` para marcar las partidas guardadas como «Partida Brillante» o «Sin Partida Brillante · motivo». El botón de emisión compacta se rotula **Pizarra** (`stream.compactTitle`) y recupera **Emitir o grabar** (`stream.openButton`) con `expandedGameTools`.
- `buildGameIntro({mode,playerColor,tutorId,rivalId,levelId,timeControl,customStart})` y `buildTimeControlSpeech(timeControl)` en `tutorSpeech.js` presentan al iniciar cualquier partida con narrador el tipo de partida (estándar o posición personalizada), la modalidad (`con tutor`, `contra el motor` o `contra un rival humano simulado`), el color del jugador, el tutor y el rival con su tipo/descripción y nivel, el ritmo y que comentará las jugadas; si el narrador juega (modo tutor) abre con «Vamos a jugar una partida…» en lugar de «Vas a jugar…». `GameView.startNew` la locuta si la voz está activa. `buildRivalIntro` conserva la presentación previa de tutor/rival/ritmo usada por sus consumidores y pruebas. `renderHeader` muestra el ritmo en la etiqueta `game-time-pill`. `settings.js` sube a versión 4: v3 restablece `preferredRival` a `standard` si faltaba o era `garrulo` en migraciones antiguas y v4 retira `startPositionId`/`customStartFen` para que la posición inicial deje de ser global.
- `temptingAlternative` en nivel ampliado usa `beforeAnalysis.lines` (MultiPV) para elegir una alternativa no jugada con pérdida de 45-650 cp y comenta que parece buena idea pero permite la continuación rival de su PV (`pvSan[1..2]`) y empeora la posición. Recibe `beforeAnalysis` desde `GameView.spokenComment` y el narrador online; en partidas locales se omite cuando la jugada es del rival.

### Relojes y cuenta ascendente

- `Game.elapsed` (`w`/`b`) acumula tiempo por jugador mediante `tick` aunque `timeControl.initial` sea `null`; el reloj empieza con la primera jugada (antes `tick` devuelve `stopped`) y `undo` hasta el inicio lo congela de nuevo; `resumeClock`/`undo`/`loadPgn`/`toRecord` conservan `elapsed`. No afecta a la finalización de la partida. `GameView.renderClocks` y `renderPlayerBar` muestran el tiempo restante (timed) o transcurrido (`countUp`/`.is-countup`), controlados por `settings.showClocks` y `settings.clockDesign` (`data-clock-design` en html: classic, tournament, digital, minimal). Ajustes en `SettingsView` (`settings-show-clocks`, `settings-clock-design`).

### `src/core/startPositions.js`

- `START_POSITIONS`: biblioteca de posiciones de apertura (etiqueta i18n y FEN de estándar, Ruy López, QGD, Gambito de Rey y Giuoco Piano); `STANDARD_START_FEN` es la estándar. `startPositionForFen(fen)` reconoce un preset comparando los cuatro primeros campos de la FEN; `isValidStartFen(fen)` valida con chess.js. Ya no existe una posición inicial global en Ajustes: `App.startGame`/`HomeView.quickStart`/`GameView.startNew` usan `STANDARD_START_FEN` por defecto; `GameView` guarda el `startFen` real en `gameConfig`, lo conserva al reiniciar (también al reanudar una sesión guardada mediante la cabecera FEN del PGN) y vuelve a la estándar en «Empezar otra partida». `OnlineView.selectedStartFen` guarda la posición solo para la próxima sala; el servidor online acepta `startFen` validado con chess.js al crearla.

### `src/core/variantChess.js`

- `VariantChess`: adaptador Chess960 de chessops con API compatible con chess.js para `Game`, `OnlineView` y `LobbyHub` (`load`, `replay`, `loadPgn`, `fen`, `turn`, `moveNumber`, `board`, `get`, `moves`, `move`, `undo`, `history`, `pgn`, `setHeader`/`getHeaders`, `setComment`/`getComments`, `inCheck`, `isCheckmate`, `isStalemate`, `isInsufficientMaterial`, `isThreefoldRepetition`, `isDrawByFiftyMoves`, `isDraw`). Soporta enroque 960 (rey a g1/c1 o capturando la torre propia), incluye `before`/`after` en jugadas verbosas, conserva derechos y repeticiones, y exporta/lee PGN con etiquetas `Variant`/`FEN`. Las salas online llevan `variant: '960'` y `startFen`; el servidor valida la posición y crea `VariantChess`, el cliente reconstruye el historial con `replay`; el formulario de creación ofrece el modo Chess960.

### `src/core/lichess.js` y Jugadas reales

- `src/core/lichess.js`: `fetchOpeningExplorer(fen, { signal, topGames, recentGames })` consulta `https://explorer.lichess.ovh/masters` (anónimo, élite); `fetchLichessExplorer(fen, { ratings, speeds, token, signal, timeoutMs, fetchImpl })` consulta `https://explorer.lichess.ovh/lichess` por franja de rating y ritmo con `Authorization: Bearer` personal, timeout de 3 s y errores tipificados (`no-token`, `unauthorized`, `rate-limited`, `timeout`); `getLichessToken`/`setLichessToken` guardan el token solo en `localStorage` (`ajedrez.lichess.token`) y nunca lo incluyen en URL, caché ni logs. `parseLichessGameId(input)` acepta IDs o URLs de Lichess y `fetchLichessPgn(input)` descarga PGN de `https://lichess.org/game/export/<id>.pgn`. El explorador `/lichess` exige token desde 2026 y limita a ~20 peticiones/minuto por usuario; sin token o sin red se usa el libro offline del rival.
- El antiguo `ExplorerView` y su pantalla/tarjeta general se retiraron. Su funcionalidad vive en `GameBookPanel` dentro de la pestaña «Jugadas reales» de la partida: árbol de respuestas de maestros por FEN, evaluación Stockfish, enlaces a partidas reales (`topGames`), repertorio y previsualización/reproducción de jugadas. Las posiciones se consultan por FEN, no por secuencia, para tolerar transposiciones. PGN de partidas se importa por ID/URL de Lichess y pasa por el analizador existente. Pendiente de fases posteriores: descarga masiva de `lichess-org/chess-openings` o puzzles CSV (se recomienda preprocesar y servir JSON estático), libros Polyglot (requieren lector Zobrist; Stockfish no los lee por UCI), y tablas Syzygy (WASM no las monta; integración vía API HTTP o alojamiento selectivo).

### `src/core/catalogSearch.js` y `assets/openings/`

- `catalogSearch.js`: `normalizeSearchText` pliega tildes, mayúsculas y apóstrofes; `searchQueryVariants` añade equivalentes en inglés de nombres frecuentes en español (`gambito de rey` → `kings gambit`) y `openingMovesFromPgn`/`parseOpeningTsv` convierten los PGN abreviados de Lichess a SAN. `searchLocalCatalog` busca en las fichas de `CATALOG_ITEMS` y en `OPENINGS` (creando fichas dinámicas con `variation: true` para aperturas del libro que no tienen ficha propia); `searchOpeningDatabase` puntúa nombres/ECO de la base ampliada; `searchCatalog` combina ambos resultados y evita duplicar líneas ya presentes en local. `loadOpeningDatabase` carga una sola vez los cinco TSV locales (`a.tsv`…`e.tsv`) desde `assets/openings/` y `resetOpeningDatabaseForTests` limpia la caché en pruebas. La base ampliada son 3.865 líneas de `lichess-org/chess-openings`, de dominio público CC0, empaquetadas para funcionar sin red; `tools/build-offline.mjs` incluye `assets/openings/*.tsv` en `offline-assets.json`. `catalogVariations.js` expone `registerVariationLines`/`resetVariationLinesForTests` para incorporar esas líneas al árbol de su familia: acepta registros `{ moves, name }` (como las entradas TSV) y agrupa por `openingFamilyKey(name)`; las cadenas sin nombre se mantienen compatibles como líneas globales. `CatalogView.loadSearchDatabase` registra las entradas completas con su nombre.
- `CatalogView` añade el buscador `#catalog-search-form`/`#catalog-search`: al escribir muestra resultados locales y, en cuanto carga `loadOpeningDatabase`, los de la base ampliada; `renderSearchResults` pinta grupos con procedencia y línea figurina, `selectSearchItem` abre la ficha dinámica en el mismo detalle y mantiene visible el panel. El panel lateral ya no se cierra automáticamente al activar Aprender, cambiar de categoría, elegir ficha o entrar en lecciones: solo lo ocultan `#catalog-picker-toggle` y `#catalog-picker-close`. En `@media (max-width: 900px)` `.catalog-picker` deja `max-height: none; overflow: visible;` y `.catalog-moves-list` también evita el scroll interno para que la página llegue al tablero.

### `src/ui/catalogView.js` y `src/core/catalog.js`

- `CATALOG_CATEGORIES`, `CORE_CATALOG_ITEMS` y `EXTRA_CATALOG_ITEMS` (`catalogExtra.js`): catálogo curado navegable por menús y subgrupos con ocho categorías (aperturas clásicas, aperturas modernas, defensas y sistemas, gambitos y celadas, finales y cierres, jugadas históricas, desafíos de ajedrez y lecciones interactivas) y 67 fichas; las cuatro fichas duplicadas de lecciones y sus reseñas se retiraron al fusionar Lecciones dentro de Aprender; `catalogLichess.js` añade cuatro partidas destacadas de Lichess (`cJsGI6A4`, `fdEBFvQj`, `bjSF8DMw`, `aRWPtH7a`) en el grupo «Partidas destacadas de Lichess» de «Jugadas históricas», con `sourceUrl` y `gameId` enlazados a su página real y a `catalogNotes.js`. `CatalogView.renderItems` agrupa por `item.group`. Cada ficha tiene título, subtítulo, nivel, descripción, jugadas SAN o FEN y, en desafíos, solución; las de Lichess añaden enlace externo visible (`#catalog-source-link`). Los datos no exponen FEN ni URLs crípticas; las acciones son legibles: analizar con Stockfish, jugar desde la posición, jugar con tutor, escuchar explicación y mostrar solución.
- `CatalogView`: muestra las categorías y opciones en un panel lateral derecho colapsable (`.catalog-shell`/`#catalog-picker`): se abre al entrar y solo se oculta con `#catalog-picker-toggle` o `#catalog-picker-close` (elegir categoría, ficha, resultado o entrar en Lecciones no lo cierra); pinta categorías, subgrupos de fichas, tablero de vista previa con **recorrido explicado jugada a jugada** (`buildSteps`, `chessAtStep`, `goToStep`, `togglePlay`, narración por paso). Cada paso guarda su `move` y genera `currentSpokenText` con `spokenStep`/`buildStudyMoveSpeech` incluyendo el color, de modo que `goToStep`, `togglePlay`/`narrateAndWait`, `speakCurrent` (botón Escuchar) y `showSolution` anuncian siempre la jugada antes del comentario; `goToStep` hacia atrás y `backToBranchPoint` llaman a `renderDetail({ reverse: true })` para animar el retroceso; en fichas sin jugadas se humaniza la descripción, explicación del tutor con nombre legible de la jugada, reseñas y curiosidades de `CATALOG_NOTES` (`catalogNotes.js`) y plan de continuación; `renderMovePanel` muestra un panel de jugadas al estilo de Lichess con notación figurina por color (`figurineSan`: ♘f3/♞f3, ♗xc6+/♝xc6+, e8=♕+/e8=♛+) y filas numeradas clicables que llaman a `goToStep`, y `renderSource` enlaza las fichas de Lichess con su página real; `analyze()` abre PGN o `Game` con `startFen` en `AnalysisView`; `playFromHere(mode)` inicia `GameView` con la posición y color del turno; `showSolution()` revela y narra la solución del desafío. En las fichas de aperturas, defensas y gambitos, `CatalogView` abre en la posición inicial y usa `buildVariationTree` (filtrado a la familia de la ficha) para la navegación en árbol: `renderStepBar` muestra «Siguiente · N opciones» y `renderBranches` despliega `#catalog-branches` con cada alternativa y su probabilidad estimada (`branchProbabilities`, pesos de frecuencia normalizados a 100); `handleNextNavigation` avanza directo si la continuación es única y `playBranch` sigue la rama elegida generando su comentario con `describeMove`; al llegar a una hoja muestra «Fin de esta variante» y `backToBranchPoint` vuelve a la última bifurcación. Durante `runPlayback`, el desplegable `#catalog-traversal` (`TraversalControl`) elige `main` (solo recorre la línea principal sin alternativas), `depth` (al llegar a una bifurcación narra las alternativas relevantes con su continuación completa) o `breadth` (muestra solo la respuesta inmediata de cada alternativa, sin continuación); se puede cambiar en caliente. El narrador presenta la ficha con `catalog.playbackIntro` y su descripción, enumera las alternativas con `lessons.tourAlternativesIntro` y `narrateAlternatives`, omite repetir la jugada elegida en el paso siguiente y anuncia el final de rama; las fichas históricas conservan la cadena lineal y el panel de jugadas figurinas. El editor de posiciones está disponible desde Inicio, Partida, Análisis y Sala online, con paleta, arrastre, borrado fuera del tablero, turno y enroques libres; `chess.js` valida únicamente la estructura que puede cargar. La reproducción automática de `CatalogView` y `LessonsView` espera la promesa real de fin de voz (`SpeechPlayer.waitForSpeechEnd` para Web Speech y el `speak` de Piper) antes de avanzar; pausar cancela la voz y las esperas. Las reseñas de `CATALOG_NOTES` se muestran cuando la posición actual coincide con la ficha final, también en las históricas; las curiosidades generales viven en `CURIOSITIES` y aparecen aleatoriamente en la tarjeta discreta `#home-curiosity` de Inicio. Las tarjetas de jugadas usan `friendlyMoveName(san)` para mostrar títulos como «Caballo a f6» o «Peón captura en d4», con la SAN como texto secundario, y añaden ayuda contextual y botones de acción descriptivos.

### `src/ui/historyView.js`

- `HistoryView`: vista de historia del ajedrez; renderiza `HISTORY_ENTRIES` (`src/core/history.js`) como tarjetas con imagen WebP local, crédito enlazado a Wikimedia Commons, licencia, época, rol, título, cuerpo, curiosidad y enlace externo. Métodos `bind`, `activate`, `refresh`, `refreshLanguage`, `render`, `renderCard`. Los textos están en `history.*` de los diccionarios disponibles; los créditos y orígenes de las imágenes se documentan también en `assets/history/CREDITS.md`.

### `src/ui/libraryView.js`

`LibraryView` lista, busca y opera sobre partidas guardadas. Campos `app`, `root`, `list`, `count`, `search`, `query`. Métodos `constructor`, `bind`, `activate`, `refresh`, `refreshLanguage`, `filteredGames`, `render`, `buildCard`, `confirmDelete`; helper `escape`. La acción copiar usa `buildGameShareText(record)` en partidas jugables (y PGN simple en registros de análisis). Consumidor: `App`, inicio e importador; requiere `storage` y `i18n`.

### `src/ui/settingsView.js`

`SettingsView` edita ajustes y muestra previsualización. Campos DOM cacheados y `app`. Métodos `constructor`, `bind`, `buildPreview`, `activate`, `refresh`, `refreshLanguage`, `renderThemes`, `refreshThemes`, `renderPieces`, `refreshPieces`, `populateWoodSelects`, `refreshWoodTextures`, `refreshLichessToken`, `refreshLichessTokenStatus`, `refreshSpeechVoices`, `refreshAppearanceButtons`, `refreshToggles`, `setCustomColor`. El campo `#settings-lichess-token` (tipo password, fuera de `settings`) guarda/borra el token personal de Lichess con `setLichessToken` al cambiar y muestra el estado en `#settings-lichess-token-status`; vacío usa el libro local. `#settings-wood-light` y `#settings-wood-dark` eligen la textura de cada color (con `none` = Ninguna) y `#settings-wood-grain` la dirección Horizontal/Vertical; actualizan la vista previa y todos los tableros, y las opciones se traducen al cambiar el idioma. `refreshSpeechVoices` filtra las voces del sistema y Piper por idioma con `voiceMatchesLanguage` y oculta las opciones sin voz. La voz Piper sintetiza por fragmentos con `splitSpeechChunks` y cancela fragmentos pendientes al cortar la locución; `OnlineView` añade `ensureOnlineAvailable`, `fetchServerInfo` detecta `navigator.onLine === false` y los botones de crear/unirse muestran aviso en lugar de quedar deshabilitados sin explicación. Los antiguos controles de modo (`btn-start-tutor`, `hero-tutor`, `card-tutorial`) se retiraron de Inicio y `#settings-auto-tutor` de Ajustes; el nivel de comentarios incluye `off`. El volumen del narrador se edita con `#settings-speech-volume`/`#settings-speech-volume-value` (0–100 %, `speechVolume`), se previsualiza en vivo con `app.applySpeechOutput({ speechVolume })` y persiste al cambiar; se multiplica por `soundVolume` del widget de sonido general. El slider `#sound-volume` del widget usa `app.applySpeechOutput({ soundVolume })` para actualizar también la voz en vivo y el interruptor `#sound-enabled` silencia y cancela narración y efectos. En Visualización, `#settings-expanded-tools` alterna `expandedGameTools` (por defecto `false`): desactivado usa las barras simplificadas de Emitir o grabar y Configurar posición bajo los botones del tablero; activado recupera la paleta flotante de emisión y el editor de posición en ventana. El antiguo bloque global «Posición inicial» y sus controles (`#start-position-card`, `#settings-start-position`, `#settings-custom-fen`, `#settings-open-editor`) se retiraron de Ajustes; ahora la posición se elige por partida en «Configurar posición». Consumidor: `App`; requiere `settings`, `ChessBoard` y voces.

### `src/ui/onlineView.js`

`OnlineView` integra el lobby online, el tablero autoritativo, chat, miembros, moderación y voz. Campos: `app`, raíz y referencias DOM, `client`, `voice`, `code`, `token`, `selfId`, `ownerId`, `members`, `seats`, `snapshot`, `game`, `gameData`, `gameVersion`, `drawOffer`, `log`, `inRoom`, `connected`, `synced`, `connectionState`, `entryBusy`, `pendingMove`, `promotionOpen`, `chatMuted`, `voiceMuted`, `voiceEnabled`, `voiceJoining`, `micMuted`, `deafened`, `orientation`, `lastSeat`, `lastRenderedFen`, `lastVerbose`, `captured`, `materialDiff`, `gameInitialized`, `activeTab`, `serverInfo`, `serverReady`, `shareLink`, `resumeAttempted`.

Helpers de módulo: `normalizeCode`, `normalizeName`, `seatLabel`, `kingSquare`, `languageLocale`, `reasonLabel`, `timeLabel`; constantes `EVENT_KEYS` y `ERROR_KEYS`.

Métodos: `constructor`, `bind`, `activate`, `isInRoom`, `deactivate`, `showEntry`, `readName`, `fetchServerInfo`, `createFromForm`, `joinFromForm`, `startEntry`, `closeClient`, `setEntryBusy`, `showEntryError`, `handleStatus`, `handleMessage`, `handleJoined`, `handleState`, `handleGame`, `handleLog`, `handleModeration`, `handleError`, `handleKicked`, `handleLobbyClosed`, `handleSessionMoved`, `failRoom`, `forgetToken`, `applySnapshot`, `updateSelfFlags`, `syncOrientation`, `applyGame`, `renderRoom`, `renderEntry`, `renderHeader`, `renderConnection`, `renderPosition`, `renderPlayers`, `renderStatus`, `renderToolbar`, `renderMoves`, `renderResult`, `renderLog`, `renderMembers`, `badge`, `memberActionButton`, `renderVoice`, `renderChatState`, `render`, `refreshLanguage`, `refreshAppearance`, `handlePageHide`, `updateUrl`, `updateShareLink`, `buildShareLink`, `copyShareLink`, `selectTab`, `handleSelect`, `handleBoardMove`, `sendChat`, `sendCommand`, `resign`, `flipBoard`, `joinVoice`, `leaveVoice`, `stopVoice`, `toggleMic`, `toggleDeafen`, `syncVoicePeers`, `handleVoiceError`, `handleMemberAction`, `leaveAndExit`, `leaveRoom`, `resetRoom`, `selfMember`, `memberById`, `selfSeat`, `bothSeatsConnected`, `offlineSeatName`, `canMove`, `resultSummary`, `eventText`.

Consumidores: `App`; requiere `OnlineClient`, `VoiceChat`, tablero, servidor `/ws` y protocolo de `server/lobbyHub.js`. Los detalles de estados y eventos están en `docs/ARQUITECTURA.md` y `docs/CLOUDFLARE.md`.

### Diálogos de feedback, errores, repertorio y editor

- `openFeedbackDialog` reutiliza el nombre del perfil local, valida longitud y envía con `submitFeedback`; muestra el estado de éxito y ofrece consultar «Mis mensajes». `openMyFeedbackDialog` renderiza cada mensaje con su estado (`pending`, `read`, `replied`) y la respuesta del administrador, usando el token anónimo del dispositivo.
- `showErrorReportDialog` construye el informe con `buildErrorReport`, evita duplicar el registro en el buffer cuando se le pasa `remember: false`, muestra el detalle desplegable y ofrece envío, copia, descarga `.txt` y apertura de incidencia en GitHub.
- `openSaveRepertoireDialog` valida nombre y jugadas; `openRepertoireDialog` calcula pendientes con `getDueRepertoire`, permite practicar con el tablero, pedir la solución y repasar con los tres grados de `reviewRepertoireLine`. Los cambios notifican a `onChange`.
- `openBoardEditorDialog` mantiene `squares`, `castling`, `turn` y `userColor` como estado local; cuando hay `onPlay` muestra `#editor-player-color` para elegir las piezas del usuario y `onPlay`/`onApply` reciben `(fen, { chess960, color })`; los clics y el arrastre desde la paleta o entre casillas actualizan el mapa y `renderBoard` dibuja la posición. Incluye `#editor-preset` con `START_POSITIONS` más «Posición personalizada» y, cuando `allowChess960` está activo (Inicio y Partida), la opción «Chess960 (posición aleatoria)» y el botón `#editor-chess960-generate` («Otra Chess960») que regenera la primera fila con `generate960Position` y conserva `KQkq`; `#editor-fen-input` permite generar/cargar FEN con `#editor-load-fen` (y Enter), y `syncFenFields` mantiene preview, selector, botón y FEN sincronizados al editar turno, enroques o piezas; el turno y el color del usuario son independientes. Los callbacks `onPlay`/`onApply` reciben `(fen, { chess960 })`; en modo Chess960 `onAnalyze` se bloquea con aviso y editar piezas manualmente vuelve a posición personalizada estándar. Al aplicar, `readFen` serializa y `new Chess(fen)` decide si la posición es cargable; para jugar o analizar (`onPlay`/`onAnalyze`) exige además `enginePositionIssue(fen) === ''`; `onApply` valida con `engineApply` cuando el consumidor lo necesita y explica el límite de Stockfish en `#editor-status`. `EngineClient.search` vuelve a validar la FEN como defensa y `GameView.maybeEngineMove` muestra el aviso específico. `HomeView.openBoardEditor`, `GameView.openBoardEditor`, `AnalysisView.openBoardEditor` y `OnlineView.openBoardEditor` abren este diálogo; `HomeView` y `GameView` usan «Jugar desde aquí» como acción principal sin guardar configuración global y activan `allowChess960`, pasando `chess960` a `App.startGame`; `AnalysisView` analiza y `OnlineView` guarda la posición solo para la próxima sala (ambos sin opción Chess960).
- `GameBookPanel` usa `fetchOpeningExplorer(fen, { topGames: 3 })`, tokens de petición y evaluación para evitar respuestas tardías y `this.view.app.ensureAnalyst()` para la evaluación Stockfish; `GameView` lo instancia para su pestaña «Jugadas reales» y `AnalysisView` lo reutiliza en la pestaña «Jugadas reales» del análisis con `{ root, prefix: 'analysis-book-', isActive }`. `GameView` llama a `load` al abrir la pestaña o tras cada jugada; `AnalysisView` lo activa al seleccionar la pestaña `book` y al cambiar de posición. Si `navigator.onLine === false` muestra `game.bookOffline` de inmediato; si la petición falla también informa sin bloquear la partida. `OnlineView.ensureOnlineAvailable` muestra `online.noInternet` o `online.serverUnavailable` al pulsar crear/unirse si no hay red o servidor (los botones permanecen activos para poder avisar); `StreamView` avisa `stream.chatOffline` al intentar activar Twitch sin conexión.

### Estudio de emisión (`src/core/streamStudio.js`, `streamSync.js`, `twitchChat.js`, `src/ui/stream*.js`)

- `src/core/streamStudio.js`: estado puro del estudio con `createLiveState`, `normalizeLiveState` (incluye `eval` normalizada con FEN, cp/mate y profundidad y `board` con `woodLight`/`woodDark`/`woodGrain` validados), `displayFen`, `appendGhostMove`, `setGhostIndex`, `clearGhost`, `addArrow`, `addShape`, `eraseAnnotationsAt`, `clearAnnotations`, `annotationSnapshot`/`restoreAnnotationSnapshot`, escenas (`loadScenes`, `saveScene`, `deleteScene`, `sceneToState`), preferencias, sala, efectos y enlaces (`encodeSceneParam`, `decodeSceneParam`, `buildStreamUrl`). Las jugadas fantasma son variaciones legales con `chess.js` y nunca modifican `Game`, la repetición ni la sala online. `STREAM_TOOLS` incluye `hand` además de `arrow`, `line`, `circle`, `box`, `pen`, `text`, `eraser` y `ghost`. Flechas, líneas, círculos, recuadros, textos y trazos (`stroke`) guardan coordenadas libres normalizadas 0..8 (`x1,y1,x2,y2` o `points`) además de `from/to/square` derivados para compatibilidad; `eraseAnnotationsAtPoint` borra por geometría.
- `src/core/streamSync.js`: `StreamPublisher` publica en `localStorage`/`BroadcastChannel` y `POST /api/stream/:room`, y sondea comandos; `StreamSubscriber` lee `GET /api/stream/:room` y eventos locales; `sendStreamCommand` y `publishStreamEvent` completan el mando remoto.
- `src/core/twitchChat.js`: `parseTwitchLine` interpreta IRC de Twitch y `TwitchChatReader` abre un WebSocket anónimo con reconexión.
- `src/ui/streamStage.js`: `StreamStage` es la fuente OBS/mando remoto: tablero no interactivo, capas de anotaciones, textos, efectos, marca, lower third, encuesta y chat; no superpone chips de evaluación sobre el tablero. Aplica al tablero los colores y las texturas de madera sincronizados. Exporta `renderStreamAnnotations`, reutilizado por la capa sobre el tablero activo, con renderizado de flechas/formas por coordenadas libres, elipses, trazos (`polyline`) y textos.
- `src/ui/streamOverlay.js`: `StreamBoardOverlay` superpone solo anotaciones y efectos (sin evaluación ni otros chips) sobre el `ChessBoard.root` de la vista activa, con una capa de punteros (`stream-board-hit`). Captura `pointerdown/move/up` cuando hay una herramienta de dibujo activa o un efecto armado; con `hand` la partida sigue siendo interactiva. No sustituye el tablero ni altera sus piezas.
- `src/ui/streamEffects.js`: `playStreamEffect` anima explosión, confeti, rayo, brillo, humo y sellos; `squarePercent` y `clearStreamEffects` completan la capa.
- `src/ui/streamExport.js`: `drawSceneToCanvas`, `exportScenePng` y `exportSceneWebM` dibujan la escena en canvas y descargan PNG o graban WebM con `MediaRecorder`.
- `src/ui/streamView.js`: controlador de la paleta flotante ampliada `#stream-palette` y de la barra compacta (`openCompact`, `buildCompact`, `renderCompactUi`, `compactMode`) que se monta bajo la barra de botones del tablero cuando `expandedGameTools` está desactivado. La barra simplificada ofrece explosión, rayo, flecha con cuatro colores, mano, borrador, deshacer y cerrar; conserva superposición sobre el tablero, publicación OBS y mando remoto. `openPalette`/`openCompact` abren sobre la vista activa, resuelven la fuente con `resolveSource` (`game`, `online` o `analysis`) y la sincroniza cada 180 ms con `syncSource`: nueva jugada, navegación de repetición, giro de tablero o cambio de pantalla. Mantiene anotaciones por FEN (`marksByFen`), historial de pizarra, herramientas (`hand`, flechas, líneas, círculos, recuadros, lápiz, texto, borrador y variación), efectos, escenas, encuesta, chat, sala OBS y exportación. Flechas/líneas/círculos/recuadros/lápiz se dibujan arrastrando con el puntero sobre coordenadas libres (vista previa local, commit al soltar); texto y borrador actúan por punto; efectos se arman con un clic y se colocan con un clic en el tablero. `scheduleEvaluation`/`syncEvaluationFromView` actualizan la evaluación Stockfish visible solo en la paleta y en el panel nativo del análisis (base o variación), nunca como chip sobre el tablero ni en OBS. `applySourceVariation` llama a `setStreamVariation` de la vista activa; `navigateReplay` mueve la repetición; `handleRemoteCommand` atiende el mando remoto; atajos: 1-8 efectos, A/L/C/B/P/T/E/G herramientas, V mano, U/Y deshacer/rehacer, X limpiar, H ocultar, F girar, `[`/`]` pasos, R salir de la variación y Esc cerrar. `setTriggerButtons` sincroniza el estado activo de `btn-game-stream`, `btn-analysis-stream` y `btn-online-stream`.
- `src/ui/analysisView.js`: además del análisis PGN, admite `setStreamVariation({fen, analysis, label})` para mostrar en el tablero, barra de evaluación, panel de motor y contador una variación emitida sin tocar `timeline`; `goTo` y `startDemo` salen de la variación antes de navegar. La barra del tablero añade `btn-analysis-editor` y `btn-analysis-stream` con hosts `#analysis-inline-tools`; por defecto abren el editor inline y la barra compacta de emisión, y con `expandedGameTools` abren el editor en ventana y la paleta flotante. `handleStreamButton`, `handleEditorButton`, `openInlineEditor`, `applyInlineEditor` y `closeInlineEditor` gestionan ambas variantes; el editor se cierra antes de navegar o iniciar demostraciones. `App.showImportPgnDialog` añade carga de PGN desde URL con `fetch`, validación y errores; los archivos locales y el texto pegado siguen disponibles sin red. Su autofoco diferido del textarea no roba el foco si el usuario ya está escribiendo en el campo de URL.
- `src/ui/gameView.js`: coloca `btn-game-stream` junto a `btn-game-editor` en la barra del tablero (la cabecera ya no tiene botón de emisión) y añade `#game-inline-tools` con hosts de emisión compacta y editor. `handleStreamButton`, `handleEditorButton`, `openInlineEditor`, `applyInlineEditor` y `closeInlineEditor` alternan barras simplificadas o versiones ampliadas según `expandedGameTools`; el editor inline sustituye la vista del tablero mediante `InlineBoardEditor` sin modificar la partida oficial hasta aplicar, permite elegir apertura, Chess960 (con «Otra Chess960») o cargar/generar FEN, valida con `Chess`/`enginePositionIssue` y llama a `app.startGame` con el FEN resultante (que incluye el turno editado), el color de piezas del usuario (`meta.color`) y `chess960: Boolean(meta.chess960)`. Mientras edita, `renderBoard` no pisa el tablero y Escape cancela. `setStreamVariation` muestra temporalmente la variación en el tablero activo y desactiva la interacción mientras está visible; al salir se restaura la posición oficial y la partida (reloj/motor/online) no se modifica.
- `src/ui/diamondBadge.js`: `diamondReasonLabel(reason)` y `diamondBadgeHtml(record, {small, showLost})` generan la insignia reutilizable para biblioteca, Inicio y resultados; los registros antiguos sin `diamond` no muestran insignia y los importados de análisis no muestran «perdida».
- `src/ui/inlineBoardEditor.js`: `InlineBoardEditor` monta la paleta simplificada de 12 piezas (`wK…bP`) más goma sobre el contenedor indicado y edita un mapa de casillas sobre el `ChessBoard` activo. Añade `#inline-editor-preset` con `START_POSITIONS`, `#inline-editor-chess960-generate` si `allowChess960` está activo, `#inline-editor-turn` y `#inline-editor-player-color` si `allowPlayerColor` está activo, `#inline-editor-fen-input` (FEN generada editable) y `#inline-editor-load-fen` para cargar una FEN validada, con `matchingPreset`/`syncFenUi`/`loadFen`/`loadChess960`; soporta arrastrar piezas de la paleta al tablero, mover piezas entre casillas, sacar una pieza fuera del tablero para eliminarla y la goma; conserva los derechos de enroque válidos del FEN inicial (o `KQkq` mientras `isChess960` está activo), vacía el tablero, cancela o entrega `(fen, { chess960, color })` al callback de aplicar. Se usa en `GameView` («Jugar desde aquí», con Chess960 habilitado) y `AnalysisView` («Analizar con Stockfish», solo posiciones estándar).
- `src/ui/onlineView.js`: añade `btn-online-stream`, `handleStreamButton` y `#online-inline-tools` para abrir la emisión compacta o la paleta ampliada según `expandedGameTools`; `leaveRoom` cierra el estudio si estaba activo, y `setStreamVariation` muestra la variación temporal sin tocar la partida online.
- `src/ui/streamBroadcastView.js`: `startStreamBroadcast(app, params)` sirve `?broadcast=1&room=<código>` o `&scene=<base64>` a pantalla completa, sin interfaz, con posición, anotaciones, evaluación, efectos y chat.
- `src/ui/streamRemoteView.js`: `startStreamRemote(app, params)` sirve `?remote=1&room=<código>` con vista previa y envío de comandos (incluida la herramienta mano).

## Globales de módulo

Estas constantes y variables viven en el ámbito del módulo, no en una clase. Se listan las que afectan al comportamiento o a los contratos; las constantes puramente literales de una función se omiten.

| Módulo | Global | Descripción |
| --- | --- | --- |
| `src/main.js` | `app` | Instancia única de `App`; se publica como `window.ajedrezApp`. |
| `src/core/i18n/index.js` | `dictionaries`, `listeners`, `current` | Diccionarios cargados, suscripciones y código de idioma activo. |
| `src/core/settings.js` | `SETTINGS_KEY`, `cache`, `listeners` | Clave de `localStorage`, copia en memoria y suscripciones. |
| `src/core/storage.js` | `GAMES_KEY`, `SESSION_KEY`, `MAX_GAMES` | Claves de biblioteca/sesión y límite de 250 registros. |
| `src/core/engine.js` | `DEFAULT_FILES` | URLs de las variantes WASM/ASM de Stockfish. |
| `src/core/analyst.js` | `PROFILES` | Perfiles internos de profundidad/tiempo/MultiPV. |
| `src/core/game.js` | `RESULT_TEXT` | Códigos PGN `1-0`, `0-1`, `1/2-1/2`. |
| `src/core/openings.js` | `openingByKey`, `maxOpeningPlies`, `bookIndex`, `ENGLISH_NAMES`, `FAMILY_RULES` | Índices y reglas de detección/localización de aperturas. |
| `src/ui/analysisView.js` | `PIECE_ORDER` | Orden de capturas en la barra de material. |
| `src/ui/board.js` | `PIECE_BASE`, `DEFAULT_FEN` | Base de SVG y FEN inicial. |
| `src/ui/components.js` | `modalStack` | Pila de modales abiertos para cerrar el superior. |
| `src/core/analysisSnapshot.js` | `ANALYSIS_SNAPSHOT_VERSION` | Versión del formato de análisis guardado. |
| `src/core/updateCheck.js` | `DEFAULT_PUBLIC_URL` | URL pública de respaldo para comprobar actualizaciones nativas. |
| `src/core/feedback.js` | `FEEDBACK_CATEGORIES` | Categorías válidas de sugerencia/comentario. |
| `src/ui/gameView.js` | `REASON_KEYS` | Mapa de motivos de fin a claves i18n. |
| `src/ui/homeView.js` | `HERO_PGN_MOVES` | PGN de demostración del tablero de portada. |
| `src/ui/onlineView.js` | `DEFAULT_FEN`, `NAME_KEY`, `TOKEN_PREFIX`, `PIECE_VALUE`, `EVENT_KEYS`, `ERROR_KEYS` | FEN inicial, claves de nombre/token, valores materiales y mapas de eventos/errores. |
| `src/ui/piper.js` | `PIPER_VOICES` | Catálogo de voces Piper. |
| `src/ui/render.js` | `PIECE_ORDER` | Orden de capturas. |
| `src/ui/settingsView.js` | `PREVIEW_MOVES` | PGN de previsualización de ajustes. |
| `src/ui/voiceChat.js` | `ICE_SERVERS` | Lista STUN usada por la malla. |
| `server/lobbyHub.js` | `CODE_ALPHABET`, `MAX_MEMBERS`, `MAX_LOG`, `MAX_NAME`, `MAX_CHAT`, `DISCONNECT_GRACE_MS`, `OWNER_GRACE_MS`, `PING_INTERVAL_MS`, `MAX_MESSAGES_PER_WINDOW`, `RATE_WINDOW_MS`, `CHAT_COOLDOWN_MS` | Límites, tiempos de gracia, rate limit y alfabeto de códigos. |
| `server.mjs` | `root`, `args`, `shouldOpen`, `startPort`, `host`, `httpsKey`, `httpsCert`, `secure`, `protocol`, `MIME`, `requestHandler`, `server`, `currentPort`, `webSocketServer`, `lobbyHub` | Configuración, servidor HTTP/HTTPS, MIME y hub. |
| `sw.js` | `CACHE_NAME`, `ASSET_LIST` | Caché offline y lista de recursos. |
| `tools/build-offline.mjs` | `groups`, `files` | Directorios/extractores de la lista offline. |
| `tools/config-injection.mjs` | `injectRuntimeConfig` | Inyección de metadatos de hub/voces. |
| `tools/build-android.mjs` | `variant`, `entries`, `excluded` | Variante y entradas del APK. |
| `deploy/cloudflare/src/index.js` | `HUB_NAME` | Nombre lógico `global` del Durable Object. |
| `deploy/cloudflare/build.mjs` | `root`, `output`, `entries`, `excluded` | Rutas, entradas copiadas, exclusiones de tamaño y copia opcional del APK lite. |
| `tools/prepare-web.mjs` | `root`, `output`, `entries` | Rutas y entradas del paquete `www/`. |
| `tools/validate-openings.mjs` | `errors`, `keys` | Contadores/índice de la validación. |

## Servidor Node

### `server.mjs`

Archivo de arranque del servidor local. Globales: `root`, `args`, `shouldOpen`, `startPort`, `host`, `httpsKey`, `httpsCert`, `secure`, `protocol`, `MIME`, `requestHandler`, `server`, `currentPort`, `webSocketServer`, `lobbyHub`.

- `serverInfo()`: enumera interfaces IPv4 y devuelve origen, protocolo, puerto y URLs LAN; la usa `/api/server-info` y la consola.
- `requestHandler`: sirve `/api/health`, `/api/server-info`, archivos estáticos con MIME, protección de path traversal y fallback de SPA; el WebSocket se adjunta al servidor HTTP mediante `WebSocketServer`.
- `openBrowser(url)`: abre el navegador del sistema con `spawn` (`cmd start`, `open` o `xdg-open`) si no se pasó `--no-open`.
- Arranque superior: crea HTTP o HTTPS según `HTTPS_KEY`/`HTTPS_CERT`, busca el primer puerto libre desde `startPort`, crea `WebSocketServer` + `LobbyHub` y escucha en `host`.
- `WebSocketServer`: se importa de `vendor/ws/wrapper.mjs`; el hub se engancha en `server/lobbyHub.js`.
- Consumidor: `iniciar.cmd` y `npm start`; requiere Node 18+, archivos locales, puerto libre y HTTPS opcional.

### `server/streamRelay.js`

- `handleLocalStreamRequest(request, response, url)`: API en memoria para el Modo emisión local. `POST/GET /api/stream/:room` guardan y leen `{state, updatedAt}`; `POST /api/stream/:room/command` y `GET /api/stream/:room/command` encolan y entregan comandos remotos. Usa las mismas rutas y CORS que el Worker.

### `server/lobbyHub.js`

`LobbyHub` es la autoridad de salas; no sirve archivos ni toca el DOM. Campos: `lobbies` (Map código→lobby), `sessions` (Map socket→sesión), `webSocketServer`, `heartbeat`.

La opción `{ heartbeat: false }` permite reutilizarlo en Cloudflare, donde el runtime gestiona los ping/pong y no existe el mismo tipo de socket. En Node se mantiene el heartbeat.

Métodos y responsabilidades:

- `handleConnection(socket)`: registra listeners, `hello` y estado de vida. Usado por el servidor Node y el adaptador Worker.
- `pingAll()`: heartbeat Node; cierra sockets que no respondieron. No se usa en Cloudflare.
- `handleMessage(socket, raw)`: parser y router de `create/join/resume/sync/move/...`; aplica rate limit. Es el punto de entrada de todo el protocolo.
- `allowMessage(session)`: ventana de 60 mensajes/10 s.
- `createLobby`, `joinLobby`, `resumeLobby`: ciclo de entrada; generan código, token y snapshot.
- `attachMember`, `attachSession`, `createMember`: reasignan socket, cancelan timers de desconexión y crean identidad.
- `emptySeatForJoin`, `handleClose`, `removeMember`, `transferOwner`: presencia, asientos, gracia de 2 min, transferencia de owner a 12 s y abandono.
- `deleteLobby`: cierra timers y avisa a los miembros.
- `maybeStart`, `startGame`, `newGame`: inicio automático y reinicio autoritativo.
- `takeSeat`, `leaveSeat`: asientos antes de empezar.
- `move`, `resign`, `offerDraw`, `acceptDraw`, `declineDraw`: reglas y resultado; `move` valida versión, turno, asientos y conexión.
- `chat`, `moderate`, `kick`: chat con sanitizado/cooldown, permisos de owner.
- `setVoiceActive`, `relayVoiceSignal`: presencia de voz y relay de SDP/ICE.
- `errorTo`, `sendJoined`, `snapshot`, `memberSummary`, `gameSnapshot`: mensajes hacia cliente; `snapshot` es la fuente de reconstrucción de la UI.
- `broadcastState`, `broadcastGame`, `addEvent`, `pushLog`, `broadcast`: difusión y log acotado.
- `send`, `closeSocket`, `generateCode`: transporte y códigos.
- Helpers: `sanitizeName`, `sanitizeText`, `evaluateChess`.

Consumidores: `server.mjs` (Node) y `deploy/cloudflare/src/index.js` (Worker). Requiere un objeto con `.on('connection')` y sockets compatibles (`.on`, `.send`, `.close`, `.ping`, `readyState`); en Node los aporta `ws`, en Cloudflare el adaptador.

## Cloudflare

### `deploy/cloudflare/src/index.js`

- `SocketAdapter`: traduce WebSocket de Cloudflare a la interfaz del hub. Campos `socket`, `clients`, `listeners`, `readyState`, `isAlive`; métodos `on`, `emit`, `send`, `close`, `terminate`, `ping`.
- `SocketServer`: shim de `webSocketServer`; campos `clients`, `connectionHandler`; métodos `on`, `connect`.
- `LobbyHubDurableObject`: Durable Object; campos `state`, `env`, `server`, `hub`; `fetch` acepta WebSocket y crea el adaptador.
- Worker por defecto: `fetch`; enruta `/ws` al DO `global`, sirve `/api/health`, `/api/server-info` y delega en `env.ASSETS`.
- `json(value)`: respuesta JSON con `no-store`.

Requiere `nodejs_compat`, binding `LOBBY_HUB`, binding `ASSETS` y migración SQLite.

### `deploy/cloudflare/src/stream.js`

- `streamApi(request, env, url)`: rutas D1 del Modo emisión. `POST/GET /api/stream/:room` guardan y devuelven el estado; `POST/GET /api/stream/:room/command` intercambian comandos remotos. Crea la tabla `stream_sessions` si falta y el Worker enruta `/api/stream/*` antes de los assets.

### `deploy/cloudflare/build.mjs`

Copia la app a `public/`; excluye `assets/piper`, `vendor/piper` y `vendor/ws`. Usa `cp` con filtro. Consumidor: `npm run build`; requiere raíz del repo y Node 18+.

### `deploy/cloudflare/wrangler.toml`

Configuración declarativa: nombre, cuenta, main, compatibility date/flags, assets, DO y migración. Consumidor: Wrangler.

## PWA y assets offline

- `manifest.webmanifest`: nombre, iconos, `start_url`, `scope`, `display=standalone`, colores y categorías. Lo consume el navegador al instalar la PWA; requiere HTTPS o localhost.
- `sw.js`: service worker de precarga. Globals `CACHE_NAME`, `PIPER_CACHE` y `ASSET_LIST`; listeners `install` (lee `offline-assets.json` y precarga), `activate` (borra cachés antiguas) y `fetch` (network-first para HTML/JS/CSS/JSON, cache-first para el resto, excluyendo `/ws` y `/api/`; cachea `.onnx`/`.onnx.json` remotos en `ajedrez-piper-voices-v1`). Lo registra `App.registerOfflineWorker` fuera de Capacitor.
- `version.json`: versión publicada; `App.checkForUpdates` la compara con la meta `ajedrez-version`.
- `offline-assets.json`: lista generada por `tools/build-offline.mjs` con `version` y `assets`; la usa el service worker y no debe editarse a mano.
- `assets/icons/`: iconos 192/512, maskable y apple-touch; los usa el manifest y el HTML.
- La app local y el APK no dependen del service worker; Capacitor carga los assets empaquetados.

## Herramientas

- `tools/prepare-web.mjs`: genera `www/` para Capacitor/APK con `index.html`, `src`, `assets`, `vendor`, manifest, service worker y lista offline. No excluye Piper.
- `tools/build-offline.mjs`: recorre `src`, piezas (SVG y WebP), texturas de madera, fuentes, iconos, chess.js y Stockfish con `walk` y escribe `offline-assets.json`; lo usa la PWA y `prepare:web`.
- `tools/config-injection.mjs`: `injectRuntimeConfig` inyecta `AJEDREZ_HUB_URL`, `AJEDREZ_PIPER_VOICE_BASE` y `AJEDREZ_PIPER_BUNDLED` en copias de `index.html`; `escapeAttribute` protege los valores.
- `tools/build-android.mjs`: `run` ejecuta procesos, `exists` comprueba rutas, genera `www` lite/full, sincroniza Capacitor, parchea `noCompress`, fija `versionCode` (`major*1000000 + minor*1000 + patch`) y `versionName` desde `package.json` (también cuando CI genera `android/` desde cero) y compila el APK en `artifacts/android/`.
- `tools/validate-openings.mjs`: recorre `OPENINGS` y valida SAN con chess.js; se ejecuta con `npm run check:openings`.
- `deploy/cloudflare/build.mjs` se documenta arriba.
- `docs/APK.md`: PWA, APK lite/full, voz opcional, GitHub Pages/R2 y app compacta de PC.
- `.github/workflows/android.yml`: compila APK lite/full y publica artefactos/release en tags.

## Contratos globales y estado

- `window.ajedrezApp`: instancia `App`; permite depuración y pruebas. No es API pública de terceros.
- `localStorage`: `ajedrez.settings.v1`, `ajedrez.games.v1`, `ajedrez.session.v1`, `ajedrez.online.name`, `ajedrez.online.token.<CODE>`, `ajedrez.feedback.token`, `ajedrez.repertoire.v1`, además de perfil (`ajedrez.profile.v1`) y progreso (`ajedrez.progress.v1`).
- Eventos online: `joined`, `state`, `game`, `log`, `moderation`, `kicked`, `lobby-closed`, `session-moved`, `error`, `voice-signal`, `hello`, `pong`.
- Requisitos de online: servidor `/ws`, HTTPS para micrófono, WebSocket abierto y token de sala.
- Requisitos de voz: `navigator.mediaDevices.getUserMedia`, `RTCPeerConnection`, contexto seguro, STUN accesible; TURN opcional pero recomendable.
- Requisitos de motor: Worker Stockfish y archivos WASM/ASM servidos por HTTP.
- Requisitos de UI: IDs del HTML; si se renombra un ID hay que actualizar la vista que lo cachea.

## Cómo mantener esta referencia

Al añadir una clase, método, función exportada o campo de estado relevante, añadir una fila en la sección del módulo y actualizar `docs/ARQUITECTURA.md` si cambia el flujo. Los métodos privados sin efecto externo pueden agruparse en la fila del método público que los usa, pero deben figurar al menos en el inventario de la sección. Las traducciones nuevas se añaden a los diccionarios de `src/core/i18n/` (al menos es/en; `pt` cubre la interfaz general y las claves nuevas caen a inglés si faltan; el resto cae a inglés si falta la clave) y se validan con la comprobación de claves usada durante el desarrollo.
