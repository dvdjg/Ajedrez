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
- **Tableros y estilos**: seis temas, colores personalizados, **ocho juegos de piezas SVG** (Mérida, cburnett, Chessnut, RhosGFX, Firi, Spatial, Kiwen Suwi y MPchess), coordenadas, puntos de jugadas legales, animaciones, resaltado del último movimiento y modo claro/oscuro/automático. Neo es propiedad de Chess.com y no se copia; se ofrecen alternativas libres de estética moderna. Los conjuntos CC BY-NC-SA (Staunty, Tatiana, Maestro…) no se incluyen por incompatibilidad con GPLv3.
- **Cinco idiomas**: español, inglés, francés, alemán e italiano, tanto para la interfaz como para las frases del tutor. El idioma se cambia desde la cabecera o desde Ajustes.
- **Narración por voz opcional** de los comentarios del tutor: botón de escucha en cada comentario, narración automática configurable y dos motores intercambiables. Usa la voz del sistema cuando existe o **Piper neuronal local** (español e inglés, incluido en la app y ejecutado en WebAssembly) para funcionar igual en móvil, escritorio o una APK, sin depender de las voces instaladas.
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
assets/piper/                 Voces neuronales locales Piper (español e inglés)
vendor/piper/                 Runtime WASM de Piper, ONNX Runtime y fonemizador
vendor/stockfish/             Stockfish 19 lite single-thread WASM + ASM de reserva
vendor/chessjs/               chess.js (reglas, PGN, FEN)
src/core/                     Lógica pura, sin DOM: partida, motor, analista, calidad, aperturas,
                              finales, informe, almacenamiento, ajustes e i18n
src/ui/                       Tablero, componentes, sonidos y las cinco vistas
src/styles/                   Sistema de diseño, tablero y pantallas responsive
tools/validate-openings.mjs   Revisa que todas las líneas de apertura sean legales
tools/prepare-web.mjs         Genera www/ para empaquetar la app (Capacitor/APK)
capacitor.config.json         Configuración de referencia para envolver la app en Android
docs/                         Arquitectura, guía de APK, capturas de verificación y créditos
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

La aplicación incluye dos proveedores de voz intercambiables:

- **Sistema (Web Speech API)**: gratuito, cero descarga y buena calidad en escritorio cuando el sistema tiene voces instaladas.
- **Piper neuronal local**: voces `es_ES-davefx-medium` (español, CC0) y `en_US-joe-medium` (inglés, CC0), empaquetadas en `assets/piper/voices/`. Piper y su fonemizador corren en un Web Worker con ONNX Runtime WebAssembly; no hay peticiones de red ni dependencia de voces del sistema. Es la opción portable para móvil, APK o entornos con pocas voces.

En Ajustes se elige el motor: Automático (usa la voz del sistema si hay una para el idioma y, si no, Piper), Voz del sistema o Piper local. También se puede seleccionar una voz concreta. **Cada voz se usa únicamente con su idioma nativo**: la lista se filtra por el idioma de la interfaz y el proveedor rechaza una voz que no coincida, por lo que nunca se lee español con una voz inglesa ni al contrario. La narración automática está desactivada por defecto; los botones de escucha de cada comentario funcionan siempre.

La primera vez que se usa una voz Piper se carga el modelo local de unos 63 MB y se crea la sesión ONNX; en las siguientes locuciones se reutiliza. Solo se mantiene una sesión de voz en memoria para reducir el consumo en dispositivos móviles. El runtime añade unos 30 MB y las dos voces unos 121 MB; todo va empaquetado y se carga bajo demanda. Si el motor Piper falla, el modo automático vuelve a la voz del sistema.

Existe una guía de empaquetado Android en [`docs/APK.md`](docs/APK.md). Kokoro-82M u otros motores pueden añadirse como proveedores alternativos sin cambiar la interfaz: la fachada `SpeechPlayer` ya separa selección de motor, voz, síntesis, reproducción y cancelación.

## Créditos y licencias

- Motor: [Stockfish 19](https://stockfishchess.org/) y compilación WebAssembly [stockfish.js](https://github.com/nmrugg/stockfish.js), GPLv3. El código fuente del motor está en https://github.com/official-stockfish/Stockfish (etiqueta de la versión 19) y el del cargador en https://github.com/nmrugg/stockfish.js/tree/v19.0.2.
- Reglas, FEN y PGN: [chess.js](https://github.com/jhlywa/chess.js), licencia BSD.
- Piezas: cburnett y merida (GPLv2+), chessnut (Apache 2.0), RhosGFX (CC0), Firi y Kiwen Suwi (CC BY 4.0), Spatial (MIT) y MPchess (GPLv3+). Proceden de Lichess o de los repositorios de sus autores y conservan sus licencias; ver `assets/pieces/README.md`. No se incluyen los conjuntos CC BY-NC-SA (Staunty, Tatiana, Maestro, etc.) por incompatibilidad con la distribución GPLv3.
- Tipografías: Inter y Fraunces, SIL Open Font License; ver `assets/fonts/`.
- Iconos: trazos propios inspirados en [Lucide](https://lucide.dev/), ISC.
- Voz: Piper (MIT), ONNX Runtime Web (MIT), piper-wasm (MIT), eSpeak NG (GPLv3) y voces Dave/Joe (CC0); créditos completos en `vendor/piper/README.md` y `assets/piper/README.md`.
- El proyecto se distribuye bajo GPLv3; consulta `LICENSE`.

Las capturas de verificación están en `docs/*.png` y se generaron con el navegador durante el desarrollo.

## Verificación realizada

Se probaron en navegador real: inicio y cambio de idioma, partida contra la engine, selección con puntos legales, arrastre de piezas, respuesta del motor, pista con flecha, coach y calificaciones, deshacer, reloj con incremento, guardado, biblioteca, reanudación, importación y análisis de un PGN con mate, informe con precisión y momentos clave, demostración de variante, cambio de tutor, narración de comentarios, temas claro/oscuro, cambio de tablero y piezas, y disposición móvil a 390×844. También se auditó a 320, 360 y 390 px en español y alemán que ningún botón visible recorta su texto. Piper sintetizó correctamente en español y en inglés desde el Worker local; en este equipo solo había voces del sistema en español, por lo que el inglés usó automáticamente la voz Piper. Se comprobó el filtrado de voces por idioma en español, inglés y francés, el tablero a ancho completo en 320/390 px y los ocho conjuntos de piezas. El motor WASM cargó correctamente y el validador de aperturas no encontró líneas ilegales.

## Próximos pasos

- Añadir juego online mediante un transporte WebSocket que reutilice el mismo modelo de `Game` y los mismos eventos de tablero.
- Incorporar un servicio worker para uso offline completo tras la primera visita.
- Empaquetar para Android con la guía de `docs/APK.md` si se quiere distribuir como APK.
- Valorar Kokoro-82M u otros motores como proveedor alternativo dentro de la misma interfaz de voz.
- Añadir tests automatizados de UI y de clasificación.
- Opcionalmente, permitir dos jugadores en local y guardar variantes de análisis.
