# Ajedrez
Ajedrez portable

Aplicación de ajedrez completa para navegador, en local, con motor Stockfish 19 compilado a WebAssembly, tutor multilingüe, análisis con informe de precisión y demostración de mejores líneas, biblioteca de aperturas y consejos de finales.

No necesita internet ni instalar dependencias: el motor, las piezas, las fuentes y las librerías están incluidas en el repositorio. Solo hace falta Node.js 18 o superior para servir los archivos por HTTP.

## Arranque rápido

En Windows, haz doble clic en `iniciar.cmd`. El script arranca el servidor local, abre el navegador en `http://localhost:4173/` y deja la ventana abierta mientras juegas.

Alternativa manual:

```powershell
node server.mjs
```

```bash
node server.mjs
```

Si el puerto 4173 está ocupado, el servidor prueba el siguiente disponible. También acepta `PORT=8080 node server.mjs` y `node server.mjs --no-open` para no abrir el navegador.

No abras `index.html` con doble clic. El motor WebAssembly y los módulos ES necesitan servirse por HTTP; la propia página muestra un aviso si detecta `file://`.

## Qué incluye

- **Partida contra Stockfish 19** con ocho niveles de fuerza, desde aprendiz hasta gran maestro. La evaluación y el entrenamiento usan siempre Stockfish a fuerza máxima (Skill 20), independientemente del nivel del rival.
- **Indicador de Stockfish** con estado del motor, profundidad alcanzada, barra de evaluación y puntuación en perspectiva blanca.
- **Modo tutor** que comenta cada jugada de ambos bandos, clasifica la calidad (mejor, buena, libro, imprecisión, error o error grave), propone la mejor alternativa y permite deshacer, pedir pistas y ver variantes.
- **Cinco tutores especializados**: Equilibrado, Táctico, Posicional, Aperturas y Finales. Cambian el enfoque de los comentarios y el uso del libro de aperturas; se eligen en la portada y se pueden cambiar durante la partida. El perfil queda guardado con la partida.
- **Informe de partida**: precisión estimada por bando, recuento de mejores jugadas, imprecisiones, errores y errores graves, momentos clave y mejores momentos.
- **Demostraciones**: reproduce sobre el tablero la línea recomendada por Stockfish desde la posición anterior a una jugada mejorable, con flechas y navegación paso a paso.
- **Guardado automático y biblioteca**: las partidas se guardan en `localStorage`; las partidas terminadas se archivan automáticamente. Se pueden reanudar, analizar, renombrar, copiar, exportar como PGN o eliminar.
- **Importación y exportación PGN**, análisis de partidas externas y descarga de PGN.
- **Relojes** opcionales: sin límite, 3+2, 5+0, 10+0, 15+10 y 30+0, con incremento y restauración correcta al deshacer.
- **Tableros y estilos**: seis temas, colores personalizados, tres juegos de piezas, coordenadas, puntos de jugadas legales, animaciones, resaltado del último movimiento y modo claro/oscuro/automático.
- **Cinco idiomas**: español, inglés, francés, alemán e italiano, tanto para la interfaz como para las frases del tutor. El idioma se cambia desde la cabecera o desde Ajustes.
- **Narración por voz opcional** de los comentarios del tutor con la Web Speech API: botón de escucha en cada comentario, narración automática configurable y selector de voces instaladas. No descarga modelos; la voz concreta y la disponibilidad de voces españolas o inglesas dependen del sistema.
- **Responsive**: interfaz adaptada a PC y teléfono, navegación inferior en móvil y tablero dimensionado para que quepa con los controles principales.
- **Preparado para online**: la partida, el motor y la interfaz están separados; la tarjeta «Jugar online» y la sección de arquitectura describen el punto de extensión previsto sin añadir promesas de red.

## Niveles

| Nivel | Fuerza orientativa | Tiempo de búsqueda |
| --- | --- | --- |
| Aprendiz | ~800 | 150 ms |
| Principiante | ~1100 | 250 ms |
| Aficionado | ~1400 | 350 ms |
| Intermedio | ~1700 | 500 ms |
| Avanzado | ~2000 | 750 ms |
| Experto | ~2300 | 950 ms |
| Maestro | ~2600 | 1200 ms |
| Gran maestro | 2800+ | 1600 ms |

Los valores son orientativos. Stockfish 19 «lite» a plena fuerza ya es mucho más fuerte que cualquier jugador humano y supera ampliamente el nivel de GNU Chess.

## Análisis

El motor de análisis es independiente del motor que juega la partida, por lo que la valoración no hereda la debilidad del nivel elegido. En la pantalla de análisis puedes escoger profundidad rápida, equilibrada, profunda o máxima. «Analizar todo» recorre todas las posiciones, calcula la calidad de cada jugada y construye el informe; el progreso se puede detener en cualquier momento.

La precisión es una estimación basada en la variación esperada de la evaluación de Stockfish. Los momentos clave se ordenan por pérdida de evaluación; al seleccionarlos se abre la explicación y, cuando procede, la demostración de la mejor línea.

## Uso y privacidad

Las partidas, ajustes y sesión se guardan solo en el navegador (`localStorage`). No hay cuentas, telemetría ni peticiones externas. Para conservar datos entre navegadores o equipos, exporta el PGN o el JSON de la biblioteca.

Si el navegador bloquea el almacenamiento local, la partida sigue siendo jugable, pero no se conservará al cerrar.

## Estructura

```text
index.html                    Estructura de pantallas, iconos SVG y textos estáticos
server.mjs                    Servidor estático sin dependencias, MIME y apertura del navegador
iniciar.cmd                   Arranque para Windows
assets/pieces/                Piezas SVG (cburnett, merida, chessnut) y créditos
assets/fonts/                 Inter y Fraunces con sus licencias
vendor/stockfish/             Stockfish 19 lite single-thread WASM + ASM de reserva
vendor/chessjs/               chess.js (reglas, PGN, FEN)
src/core/                     Lógica pura, sin DOM: partida, motor, analista, calidad, aperturas,
                              finales, informe, almacenamiento, ajustes e i18n
src/ui/                       Tablero, componentes, sonidos y las cinco vistas
src/styles/                   Sistema de diseño, tablero y pantallas responsive
tools/validate-openings.mjs   Revisa que todas las líneas de apertura sean legales
docs/                         Arquitectura, capturas de verificación y créditos de piezas
```

La entrada de la aplicación es `src/main.js`. Cada pantalla tiene su propia vista (`homeView`, `gameView`, `analysisView`, `libraryView`, `settingsView`) y comparte el tablero, los componentes y el analista.

## Depuración y ampliación

- Abre `http://localhost:4173/?debug=1` para registrar en la consola todo el protocolo UCI entre la interfaz y Stockfish.
- `node tools/validate-openings.mjs` comprueba las líneas SAN de la biblioteca de aperturas.
- Los niveles se editan en `src/core/levels.js`; las ideas de apertura en `src/core/openings.js`; los consejos de finales en `src/core/endgames.js`; las plantillas del tutor en `src/core/coach.js` y los textos en `src/core/i18n/`.
- Los temas y juegos de piezas se declaran en `src/core/settings.js` y se aplican con `src/ui/render.js`.
- El tablero es un componente aislado (`src/ui/board.js`) que solo recibe FEN, jugadas legales y flechas; no conoce el motor ni la partida.

La documentación detallada de módulos y del futuro modo online está en [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md).

## Voz

La síntesis incluida usa la Web Speech API: es gratuita, no requiere descarga y aprovecha las voces instaladas en el navegador o sistema operativo. En el equipo de prueba aparecieron voces españolas de Microsoft; si no hay una voz para el idioma de la interfaz, Ajustes lo advierte y se puede elegir manualmente otra voz o instalar el idioma en el sistema.

Para una calidad neuronal garantizada en español e inglés sin depender del sistema hay dos opciones gratuitas que se pueden integrar opcionalmente:

- **Piper**: código MIT y ejecución WASM en el navegador; cada voz es un archivo ONNX de unos 30–115 MB con licencia propia. Hay voces españolas como `es_ES-davefx-medium` (CC0) y numerosas inglesas. Es la opción más ligera para uso local.
- **Kokoro-82M**: pesos y código Apache 2.0, calidad alta, unos 326 MB de modelo más las voces; `kokoro-js`/Transformers.js permite ejecutarlo en el navegador y tiene tres voces españolas y 28 inglesas. La fonemización usa eSpeak NG (GPL), compatible con este proyecto GPLv3.

No se empaquetan esos modelos por defecto para no añadir cientos de MB ni imponer una descarga; la integración de Piper queda preparada como siguiente paso si se quiere una voz uniforme en todos los dispositivos.

## Créditos y licencias

- Motor: [Stockfish 19](https://stockfishchess.org/) y compilación WebAssembly [stockfish.js](https://github.com/nmrugg/stockfish.js), GPLv3. El código fuente del motor está en https://github.com/official-stockfish/Stockfish (etiqueta de la versión 19) y el del cargador en https://github.com/nmrugg/stockfish.js/tree/v19.0.2.
- Reglas, FEN y PGN: [chess.js](https://github.com/jhlywa/chess.js), licencia BSD.
- Piezas: cburnett y merida, GPLv2+; chessnut, Apache 2.0. Proceden de los recursos de [Lichess](https://github.com/lichess-org/lila) y conservan sus licencias; ver `assets/pieces/README.md`.
- Tipografías: Inter y Fraunces, SIL Open Font License; ver `assets/fonts/`.
- Iconos: trazos propios inspirados en [Lucide](https://lucide.dev/), ISC.
- El proyecto se distribuye bajo GPLv3; consulta `LICENSE`.

Las capturas de verificación están en `docs/*.png` y se generaron con el navegador durante el desarrollo.

## Verificación realizada

Se probaron en navegador real: inicio y cambio de idioma, partida contra la engine, selección con puntos legales, arrastre de piezas, respuesta del motor, pista con flecha, coach y calificaciones, deshacer, reloj con incremento, guardado, biblioteca, reanudación, importación y análisis de un PGN con mate, informe con precisión y momentos clave, demostración de variante, cambio de tutor, narración de comentarios, temas claro/oscuro, cambio de tablero y piezas, y disposición móvil a 390×844. También se auditó a 320, 360 y 390 px en español y alemán que ningún botón visible recorta su texto. El motor WASM cargó correctamente y el validador de aperturas no encontró líneas ilegales.

## Próximos pasos

- Añadir juego online mediante un transporte WebSocket que reutilice el mismo modelo de `Game` y los mismos eventos de tablero.
- Incorporar un servicio worker para uso offline completo tras la primera visita.
- Valorar la integración opcional de una voz neuronal local (Piper o Kokoro) para garantizar español e inglés con independencia de las voces del sistema; ver la sección de voz en `docs/ARQUITECTURA.md`.
- Añadir tests automatizados de UI y de clasificación.
- Opcionalmente, permitir dos jugadores en local y guardar variantes de análisis.
