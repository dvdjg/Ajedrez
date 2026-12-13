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
- `storage.js` y `settings.js` encapsulan localStorage con versiones; `i18n/` contiene los cinco diccionarios y el aplicador de traducciones estáticas.
- `levels.js` y `util.js` contienen datos y utilidades puras.

### Interfaz (`src/ui`)

- `board.js` es el único responsable de dibujar el tablero, piezas, coordenadas, selección, arrastre, promoción visual, resaltados y flechas. Recibe FEN y movimientos legales; no calcula reglas ni elige jugadas.
- `gameView.js` orquesta una partida: tablero, relojes, motor de juego, pistas, coach, undo, guardado y modales.
- `analysisView.js` orquesta el análisis: navegación, análisis por posición, informe, líneas del motor, coach y demostraciones.
- `homeView.js`, `libraryView.js` y `settingsView.js` son vistas independientes con su propio estado de presentación.
- `render.js` centraliza el render de barras de jugador, listas de jugadas y tarjetas de final.
- `speech.js` encapsula la Web Speech API, la selección de voz por idioma, el selector manual y la cancelación de la locución.
- `components.js` contiene modales accesibles, toasts, selector de promoción y barra de evaluación.
- `main.js` es el compositor: navegación, ajustes, idiomas, sesión, biblioteca, motores compartidos y diálogos comunes.

### Estilos (`src/styles`)

`base.css` define tokens, tipografía, componentes y modales; `board.css` el tablero y sus capas; `screens.css` las pantallas, el layout de juego/análisis y las media queries. El tema claro/oscuro se resuelve con variables CSS y `data-appearance`.

## Flujo de una partida

1. `HomeView` construye las opciones y `App.startGame` crea un `Game`.
2. `GameView` crea el `ChessBoard`, renderiza la posición y pide al motor de juego que responda cuando corresponde.
3. El motor de juego (`skill` bajo) es independiente del analista (`skill` 20). La evaluación y las notas nunca se degradan por el nivel elegido.
4. Cada movimiento genera una descripción heurística inmediata. Si la evaluación está activa, se solicitan en paralelo las posiciones antes y después al analista, se clasifica la jugada y se actualiza la tarjeta del tutor.
5. Cada cambio guarda la sesión (con debounce) y la biblioteca. Al terminar, se archiva automáticamente.
6. Los relojes usan marcas de tiempo reales y guardan una instantánea por jugada para que «Deshacer» restaure el tiempo correcto.

## Flujo de análisis

1. `buildTimeline` convierte el PGN en posiciones, jugadas y comentarios.
2. Al navegar se solicitan las posiciones necesarias para la jugada seleccionada (antes y después), con caché y prioridad.
3. `tryClassify` calcula la calidad cuando ambas evaluaciones están disponibles y actualiza lista, coach y gráfica.
4. «Analizar todo» recorre la línea completa con la profundidad elegida, actualiza progreso y genera un informe parcial o completo.
5. El coach describe la jugada seleccionada y ofrece la mejor alternativa. La demostración reconstruye la línea PV desde el FEN anterior y la reproduce en el tablero.
6. Las posiciones de jaque mate o tablas se resuelven sin llamar al motor (`terminalAnalysis`).

## i18n

Los diccionarios son objetos anidados en `src/core/i18n/{es,en,fr,de,it}.js`. `t()` resuelve claves con punto y parámetros `{nombre}`; si falta una traducción cae a inglés y luego a español. `tp()` usa `Intl.PluralRules` para singular/plural. `applyStaticTranslations` traduce atributos `data-i18n`, `data-i18n-html`, `data-i18n-placeholder`, `data-i18n-title` y `data-i18n-aria`.

Al cambiar de idioma se regeneran las descripciones del tutor de la partida actual, además de la interfaz. Los nombres de apertura usan el nombre internacional en inglés; las ideas y todos los comentarios sí están localizados.

Los perfiles de tutor (`balanced`, `tactical`, `positional`, `openings`, `endgames`) eligen qué observaciones añade `coach.js` y si el motor usa el libro con más o menos frecuencia. El análisis siempre sigue siendo objetivo; el perfil solo cambia el enfoque didáctico.

## Persistencia

- `ajedrez.settings.v1`: preferencias.
- `ajedrez.games.v1`: hasta 250 registros con PGN, metadatos, relojes, comentarios y resultado.
- `ajedrez.session.v1`: sesión actual para reanudar.
- El registro de una partida en curso se actualiza en la biblioteca; al terminar se marca `autoSaved`.
- Exportar el JSON de la biblioteca y los PGN es la vía de portabilidad.

## Extensión a juego online

La interfaz no habla con la red. Un modo online puede añadirse sin reescribir el tablero ni las reglas:

1. Crear un `Transport` con la misma superficie que usa `GameView` para aplicar jugadas remotas: recibir `move`, `resign`, `drawOffer`, `clock`, `gameOver`.
2. Sustituir el motor de juego por un oponente remoto: el turno y la validación siguen en `Game`, que ya acepta movimientos y serializa PGN/FEN.
3. Añadir un servidor autoritativo (WebSocket o servicio existente) que valide legalidad, relojes y reconexión. La UI puede reutilizar la barra de jugador, el chat del tutor y la biblioteca.
4. Mantener el analista local como evaluación privada o desactivarlo si la partida es competitiva; ya es un módulo independiente.

La tarjeta «Jugar online» de la portada documenta el próximo paso sin incluir lógica de red incompleta.

## Voz

`SpeechPlayer` usa `window.speechSynthesis` y `SpeechSynthesisUtterance`. La voz automática intenta una voz local que coincida con el idioma de la interfaz y, si no existe, deja que el navegador use su voz por defecto. Ajustes lista todas las voces instaladas para elegir una manualmente. Los botones de escucha funcionan aunque la narración automática esté desactivada.

La calidad y la disponibilidad dependen del sistema. Para garantizar español e inglés se puede añadir un motor neuronal local:

- Piper (MIT, WASM): voces ONNX de 30–115 MB, licencias por voz; opción ligera y local.
- Kokoro-82M (Apache 2.0): mayor calidad y tamaño (modelo de ~326 MB), tres voces españolas y 28 inglesas; requiere Transformers.js/kokoro-js y eSpeak NG (GPL) para algunos idiomas.

No se incluyen en el repositorio para mantener la carga inicial ligera y evitar licencias de voz dispares. La integración de Piper sería el siguiente paso si se necesita una voz homogénea entre dispositivos.

## Depuración

- `?debug=1` activa el log UCI de ambos workers en la consola.
- El servidor no cachea; recargar siempre toma la versión actual.
- `node tools/validate-openings.mjs` evita introducir líneas ilegales al ampliar la biblioteca.
- Los errores de carga del motor se capturan y se muestran en la interfaz; si el WASM falla se intenta la compilación ASM de reserva.
- El tablero y las vistas pueden probarse por separado porque el tablero no conoce el motor.

## Pruebas manuales realizadas

Navegador real (Chromium), escritorio 1280×900 y móvil 390×844:

- Carga, temas claro/oscuro, idiomas es/en/fr/de/it.
- Partida con blancas y negras, arrastre y clic, puntos legales, capturas, respuesta del motor, pista, undo.
- Reloj 3+2 con incremento y restauración.
- Guardado manual, autoguardado al rendirse, biblioteca, reanudación y borrado.
- PGN de mate del loco: análisis completo, precisión, errores, momentos clave, mejores momentos y demostración de la mejor línea.
- Aperturas legales validadas (99 líneas, 0 errores).
- Cambio entre los cinco tutores y regeneración de comentarios.
- Web Speech API con voces españolas del sistema, botones por comentario y narración automática; sin errores de consola.
- Motor Stockfish 19 WASM cargado desde el servidor local.
