# Android, PWA, voz opcional y app de PC

La aplicación puede usarse de tres formas:

- **Navegador con servidor local**: la experiencia completa de desarrollo, con Piper y online local.
- **PWA instalable**: se instala desde Chrome/Edge en Android o PC y funciona offline; el online es opcional y apunta al hub configurado.
- **APK Android**: empaqueta la app y todos sus archivos para uso sin red. Hay una variante ligera sin voces y una variante completa con Piper.

La app estática incluye `manifest.webmanifest`, iconos, `sw.js` y `offline-assets.json`. El service worker precarga el motor Stockfish, las piezas, las fuentes, el HTML, los estilos y el código; no cachea Piper por defecto porque sus modelos son grandes.

## PWA instalable y offline

Requisitos: HTTPS (Cloudflare, GitHub Pages, dominio propio) o `localhost` durante el desarrollo.

La instalación PWA queda asociada al navegador desde el que se instala. Windows crea el acceso directo con el ejecutable de ese navegador; no hay un campo del manifest para elegir otro. Para cambiar de navegador, desinstala la app desde el navegador actual (o elimina el acceso directo) y vuelve a instalarla desde Chrome/Edge estable, no desde Chrome for Testing. Como alternativa, un acceso directo propio puede abrir `https://<app>/` con `--app=` en el navegador deseado.

1. Abre la app en Chrome o Edge. En Android, Chrome y Samsung Internet instalan una app WebAPK con icono independiente; Edge, Firefox y Opera crean un acceso directo con el distintivo del navegador.
2. Espera a que termine la primera carga; el service worker instala la caché `ajedrez-offline-v76`.
3. Usa **Instalar aplicación** en el menú del navegador o el icono de instalación de la barra de direcciones. En Edge para Android, el diálogo puede abrir los permisos de Edge: activa «Acceso directo en la pantalla de inicio» o «Crear accesos directos» y repite la instalación; si sigue sin aparecer el icono, usa el menú ⋮ → Añadir a pantalla principal, Chrome o el APK.
4. Para probar sin red, activa modo avión o DevTools → Network → Offline y recarga. La app debe abrir desde caché y Stockfish debe cargar desde la copia local.

El registro se omite dentro de Capacitor porque los archivos ya están empaquetados. El service worker no intercepta `/ws` ni `/api/*`; las salas online solo funcionan si hay red y un hub accesible.

`offline-assets.json` se genera con:

```powershell
npm run build:offline
```

Debe regenerarse cuando se añadan archivos a `src/`, `assets/`, `vendor/stockfish` o `vendor/chessjs`. El paquete de Cloudflare y `npm run prepare:web` lo generan automáticamente.

## APK Android

### Variantes

- **Lite**: sin modelos Piper ni runtime de voz. Usa las voces del sistema. Es la variante que se publica en `/downloads/ajedrez.apk` del Worker y ocupa unos 9,17 MiB (9,62 MB).
- **Full**: incluye las dos voces Piper y el runtime. Ocupa unos 157,80 MiB (165,47 MB); sirve para tener voz neuronal completamente offline. No se publica en Workers Assets porque supera el límite de 25 MiB por archivo; se distribuye como artefacto de GitHub Actions o release.

La versión publicada 1.49.12 usa `versionCode 1049012` y `versionName 1.49.12`; el APK lite actualizado ocupa unos 9,17 MiB (9,62 MB) e incluye el selector de rival agrupado (Motor, Humano con niveles y Humanos de estilo fijo) con el nivel después del rival y el rival Humano Lichess con ocho niveles (memoria de aperturas Lichess por franja/ritmo con token opcional, libro offline y modelo humano; perfiles clásicos recalibrados), catorce estilos de piezas (los nuevos Tatiana, Staunty, Monarchy en WebP, Governor, Gioco y Fresca importados de Lichess, con sus licencias y aviso CC BY-NC-SA 4.0), el análisis narrado para aprender (desplegable No narrar / Jugadas clave / Completo en la pestaña Comentarios, explicación de errores e imprecisiones con la mejor alternativa, animación de ida y vuelta de la variante no jugada, flechas azul y amarilla secuenciales, piezas amenazadas también por descubierto y aviso hablado de clavadas absolutas al rey y parciales a la dama en modo completo), la voz ampliada sin coletillas genéricas como «vamos a profundizar un poco» (solo detalles concretos de la posición), pistas y jugadas del rival con el historial completo de la partida para que Stockfish evite tablas por repetición cuando tiene ventaja o las busque cuando está perdido (además de descartar pistas obsoletas si cambia la posición), la narración estable y recuperable ante jugadas rápidas y tras varias partidas sin coletillas sueltas como «fíjate bien» (solo comenta la última anotación, reintenta hasta tres arranques del sistema con 6 s, alterna entre Web Speech y Piper si un motor falla, evita el sistema temporalmente tras dos fallos, recicla el Worker Piper ante errores o 45 s sin respuesta aunque se cancelen peticiones y recrea o reanuda el audio), los marcadores de piezas capturadas en el bando que las capturó (también en Análisis y al deshacer jugadas), el botón Guardar de la barra del tablero con nombre opcional y acciones para guardar y seguir jugando, guardar y analizar o guardar y salir, el análisis con landing de selección de partida (actual, recientes, importar PGN, analizar posición e históricas), flujo único automático con progreso, Detener y profundidad de sesión que solo pasa a Recalcular al cambiarla, auto-guardado del análisis con la partida en Biblioteca, pestaña Jugadas reales reutilizada en Análisis, filtros Todo/Errores/Mis jugadas y acciones para jugar desde la posición actual o guardar la línea en el repertorio, además de la copia y recuperación de la partida completa como texto (botón **Copiar partida** en la cabecera y **Pegar partida** en Inicio, menú de partida e importador, restaurando posición, relojes, comentarios y ajustes sin la Partida Brillante), la voz neuronal Piper que separa la primera frase para empezar antes y encola el resto en su Worker mientras la reproduce, seis texturas de madera SVG (roble, nogal, cerezo, arce, pino y ébano) elegibles por separado para casillas claras y oscuras y con veta horizontal o vertical, Chess960 integrado como opción dentro de «Configurar posición» (Inicio y Partida, también en el editor inline) con botón «Otra Chess960» y juego en la interfaz normal de partida (relojes, Stockfish con `UCI_Chess960`, evaluación, tutor, narración, pistas, deshacer, guardado y estudio) sin tarjeta general en el menú principal, con Partida Brillante, clasificación Chess960 en interfaz/biblioteca, narración de presentación (Normal) o explicación ampliada del enroque, lista de jugadas con notación figurina que distingue piezas blancas y negras con glifos un 20 % más grandes y nuevo tamaño de letra Gigante (`A+++`), análisis visible al final de la partida normal en workers con gráfica de evaluación, pasada rápida completa y refinado en segundo plano, y recuperación de Partida Brillante al deshacer hasta la posición inicial, flecha azul de la jugada seleccionada en las listas de Análisis y Aprender, navegador de lecciones y de fichas de aperturas, defensas y gambitos con Anterior/Siguiente, alternativas con idea o probabilidad estimada y recorrido automático natural con final de rama y retorno a la bifurcación; buscador por nombre en Aprender con base ampliada de 3.865 aperturas de Lichess incluida offline, panel lateral que solo se oculta por decisión explícita, avisos escritos y hablados de transposición en las ramas de Aprender, narrador que solo cita variantes >15 % (máximo 3) con fórmulas naturales sin leer porcentajes, continuación breve y transposición de la rama, transposiciones precisas sin falsos avisos como Bb5 en la Española, glifos de ajedrez en Mejor alternativa y comentarios, pestañas laterales siempre visibles, panel Comentarios con Tipo de comentarios explicado y sin Pedir pista duplicado, animación inversa de las piezas al deshacer y en los retrocesos de Aprender, desplegable único de Rival que reúne Stockfish con cada nivel y los perfiles humanos simulados, avisos de amenazas solo en nivel Amenazas y debilidades con descubiertos y marcas persistentes de amenazas mantenidas, botón visible para reiniciar partida con confirmación, Partida Brillante que no se pierde al girar el tablero, cambiar de rival antes de empezar ni bajar el nivel de comentarios pero sí al aumentarlo, resumen de partida con el nivel máximo de comentarios y pestaña Comentarios, Configurar posición con turno siguiente y color de piezas del usuario por separado, movimiento de piezas sincronizado con los límites de palabra de la voz, narrador que dice el color de las piezas que mueven y previsualización de alternativas, flechas violetas de alternativas en el tablero, marcas naranjas de casillas amenazadas y bombazo en sacrificios de pieza mayor sin compensación inmediata, y tamaños de letra un 20 % mayores; mantiene scroll móvil sin scroll interno atrapado; mantiene ruta clicable y fin de variante; Jugadas reales integrada en la partida con evaluación Stockfish, enlaces a partidas reales y repertorio; partidas históricas de Lichess con panel de jugadas en notación figurina que distingue piezas blancas (♙♘♗♖♕♔) y negras (♟♞♝♜♛♚) y selector lateral derecho colapsable en Aprender; la posición inicial por partida con aperturas y FEN; la narración que canta siempre la jugada antes del comentario en Aprender, Análisis, Chess960 y partidas, el estudio de emisión integrado (pizarra de trazo libre y variaciones sobre la partida o repetición, evaluación Stockfish en la paleta y el análisis; fuente OBS sin chips superpuestos), la importación de PGN desde URL, el selector de tamaño de letra y el idioma portugués (Brasil), además del zoom de página persistente (80 %–150 % en cabecera y Ajustes), el recorrido configurable de lecciones y catálogo guiado (línea principal, profundidad o anchura, cambiable durante la reproducción) y árboles de aperturas acotados a la familia de cada ficha (la Española solo recorre Bb5 y no mezcla la Italiana; tampoco se cruzan Petrov con Stafford, Philidor con el Mate de Legal, Evans con la Italiana, Eslava con Semieslava ni Siciliana cerrada con el ataque Grand Prix). La pista narra la jugada con su nombre natural, explica el motivo con evaluación y MultiPV de Stockfish y señales del tablero (táctica, defensa, enroque, peón pasado o libro), añade hasta dos alternativas casi igual de buenas (hasta tres sugerencias en total) y marca cada alternativa con una flecha temporal de medio segundo sincronizada con la voz; cambiar el nivel de comentarios no corta la locución ni impide la siguiente narración; en Edge Android, la tarjeta de instalación explica que crea un acceso directo y qué permisos activar si no aparece el icono. El altavoz general de la cabecera silencia efectos y narrador y comparte su volumen con la voz Piper en todos sus fragmentos. El APK lite conserva el juego completo, Stockfish, tutor, análisis, PWA embebida y conexión online opcional. El campo `ajedrez-hub-url` se inyecta en el build con `AJEDREZ_HUB_URL`; si queda vacío, la pantalla online intenta el mismo origen y fallará en el APK. La app sigue siendo jugable offline aunque no haya hub. Desde 1.40.0 incluye Rehacer tras deshacer, avisando en la barra del tablero y en la Partida Brillante, y Explicar pista: un panel narra y anima en el tablero la línea principal de Stockfish, una respuesta incómoda del rival y las alternativas consideradas, con el botón Volver a la posición para reanudar la partida. Desde 1.41.0, si el rival insiste en capturar una torre defendida por una pieza menor, la explicación muestra la captura y la recaptura, calcula el balance material y aclara por qué entregar la calidad no compensa el peón ni es el plan que espera Stockfish. Desde 1.42.0 la explicación valida con Stockfish la respuesta incómoda y las alternativas antes de mostrarlas, adapta el balance a la línea principal y evita atribuir causas estratégicas no comprobadas. Desde 1.43.0 las frases se generan con un constructor paramétrico que combina hechos y aplica concordancia de género y conectores, en lugar de depender de frases cerradas para cada caso. Desde 1.44.0 ese constructor incorpora clavadas y peones pasados, y la explicación aprovecha mejor la evaluación de Stockfish para matizar la respuesta incómoda y anticipar la réplica del rival en las alternativas. Desde 1.44.1 la alternativa y su réplica se animan como pasos separados, cada uno con su flecha. Desde 1.45.0 el narrador reconoce lo que repite: retoma la pista ya dada, señala las alternativas que ya mencionó y presenta con «como ya vimos» una defensa que reaparece. Desde 1.46.0 el cuadro Explicación de la pista queda en el panel lateral junto al tablero y muestra todo el guion hablado sin sustituir unas frases por otras. Desde 1.46.1 Rehacer anima las piezas al restaurar las jugadas deshechas. Desde 1.47.0 la voz neuronal se precarga de fondo al arrancar solo con Piper seleccionado, y el análisis, las lecciones y el catálogo preparan su primera locución antes de reproducir. Desde 1.48.0 Análisis ofrece Explicar jugada con idea, calidad, mejor opción, castigo del error y alternativas. Desde 1.49.0 el indicador de carga de la voz neuronal es persistente con progreso y porcentaje, la precarga de Piper arranca inmediatamente al abrir la app si está seleccionado, y Explicar jugada vuelve a estar en Lecciones y Catálogo y se añade a Partida local, adaptando la introducción y la idea al contexto de cada pantalla y pausando los relojes en Partida. Desde 1.49.1 la reproducción del análisis en modo Jugadas clave espera la clasificación pendiente de cada jugada, prepara la locución antes de mover y no avanza hasta que termina la voz. Desde 1.49.2 el desplegable Narración está siempre visible en Análisis (por defecto Completo), y también aparece en Lecciones, Catálogo y Partida, sincronizado con la activación global del narrador. Desde 1.49.3 el indicador de generación de audio solo se muestra en la primera síntesis de cada voz, Análisis prepara el audio de la siguiente jugada mientras habla la actual y la narración neutral o del rival ya no especula con jugadas no realizadas. Desde 1.49.4 la repetición de alternativas usa una fórmula propia; desde 1.49.5 solo se considera repetida si la voz la dijo antes, la primera repetición dice «Volvemos a la alternativa que ya te mencioné» y la segunda de la misma explicación «Volvemos a la otra alternativa que ya te mencioné». Desde 1.49.6 el motor no anuncia respuestas antes de que el jugador mueva y las jugadas de apertura no reciben comentarios sobre amenazas inmediatas en Partida, Análisis y Online (Aprender conserva sus marcas didácticas); desde 1.49.7 se mantiene esa separación. Desde 1.49.8 los niveles bajos contextualizan sus despistes: menos probables con una jugada clara o amenazas evidentes y más probables con muchas opciones o sin dama ni rey. Desde 1.49.9 el arrastre del editor simplificado es más estable y los E2E de CI se reintentan una vez ante fallos intermitentes. Desde 1.49.10 las piezas clavadas ya no cuentan como atacantes o defensoras en amenazas y debilidades, y pulsar el tablero durante la explicación de una pista vuelve a la partida. Desde 1.49.11 la explicación de la pista continúa la línea principal tras la respuesta del jugador mientras quede una pieza propia amenazada (hasta siete jugadas), explica cuándo se resuelve la amenaza y cierra con la valoración de Stockfish; si persiste en el límite, aclara que Stockfish mantiene la continuación como la mejor, y la réplica de las alternativas incluye su efecto táctico. Desde 1.49.12 deshacer y rehacer animan cada jugada de la tanda en orden, pieza a pieza, respetando el ajuste de animaciones del tablero. Desde 1.39.0 incluye un diagnóstico local descargable en Ajustes → Datos y partidas con las últimas acciones, errores, tareas lentas y muestras de memoria, además de un aviso al arrancar si la sesión anterior no se cerró de forma limpia.

### Requisitos

- Node.js 22.
- Java 21.
- Android SDK 36: `platform-tools`, `platforms;android-36`, `build-tools;36.0.0`.
- Capacitor 8 (`@capacitor/cli`, `@capacitor/core`, `@capacitor/android`), ya declarado en `devDependencies`.
- En Windows, `ANDROID_HOME` y `ANDROID_SDK_ROOT` apuntando al SDK.

### Build local

```powershell
npm ci
npm run build:android        # lite
npm run build:android:full   # full con Piper
```

El script `tools/build-android.mjs` genera `www`, inyecta la configuración, sincroniza Capacitor, fija `versionName` desde `package.json` y calcula `versionCode = major * 1000000 + minor * 1000 + patch` (1.49.12 → 1049012) antes de compilar con Gradle, también en CI. Los APK quedan en `artifacts/android/` (ignorado por Git):

```text
artifacts/android/ajedrez-lite-debug.apk
artifacts/android/ajedrez-full-debug.apk
```

El build de Android añade `noCompress` para `onnx`, `wasm` y `data`, de modo que Android no comprime en exceso los modelos ni el motor.

### Build con GitHub Actions

`.github/workflows/android.yml` compila las dos variantes al lanzarlo manualmente o al empujar un tag `v*`. Los APK se adjuntan como artefactos. En un tag, el job `release` crea un GitHub Release con ambos archivos.

Define estas variables de repositorio si quieres inyectar configuración sin editar el código:

- `AJEDREZ_HUB_URL`: URL del hub (por ejemplo, `https://hub.example.com`).
- `AJEDREZ_PIPER_VOICE_BASE`: URL del CDN de voces (por ejemplo, `https://usuario.github.io/repo/assets/piper/voices/`).

La PWA y el APK no incluyen ninguna URL privada en la documentación; la configuración concreta se pasa en el build o en un archivo local ignorado.

### Firma

Los APK generados son debug y se pueden instalar activando “instalar apps de origen desconocido”. Para distribución seria hay que crear un keystore, configurar `signingConfigs` y firmar una release; no se guarda ninguna clave en el repositorio.

### Instalación y prueba

1. Descarga `ajedrez-lite-debug.apk` desde `/downloads/ajedrez.apk` del despliegue o desde los artefactos de Actions.
2. Permite la instalación desde el navegador o el gestor de archivos.
3. Abre la app sin red y comprueba que se puede iniciar una partida y que Stockfish responde.
4. Activa la red y entra en **Sala online** solo si el build tiene un hub configurado.

No se ha probado en un dispositivo físico desde este entorno; se verificó el APK con `aapt2` y `apksigner`, y la app web equivalente se probó offline en Chrome.

## Voces Piper opcionales

Hay tres formas de disponer de las voces:

1. **APK full**: las voces van dentro del APK; no requiere red.
2. **App local/servidor Node**: las voces viven en `assets/piper/voices/` y el worker las carga desde el mismo origen.
3. **Packs remotos**: se alojan las voces fuera de la app y se indica la base con `AJEDREZ_PIPER_VOICE_BASE` o con la meta `ajedrez-piper-voice-base`.

El worker de Piper acepta una base remota y construye las URLs `<base>/<voz>.onnx` y `<base>/<voz>.onnx.json`. El servidor debe enviar CORS para que el Worker pueda leer los archivos.

### Por qué no caben en Cloudflare Workers/Pages

Workers Assets y Pages limitan cada archivo estático a **25 MiB**. Cada voz Piper ocupa unos 61 MB, así que no se puede subir tal cual. El runtime de Piper también es grande y no tiene sentido subirlo sin las voces. Las alternativas son:

- **Cloudflare R2**: 10 GB gratuitos al mes, sin coste de egreso y con CORS; es la opción natural si ya usas Cloudflare. Hay que habilitar R2 en la cuenta y crear un bucket público o un dominio para él.
- **GitHub Pages**: permite archivos de hasta 100 MB y un sitio de hasta 1 GB; las dos voces y el runtime caben. Requiere activar Pages en el repositorio y publicar la carpeta. GitHub Pages envía `Access-Control-Allow-Origin: *`, por lo que sirve para cargar las voces desde otra app. Es una buena opción gratuita para un proyecto abierto, pero no es una CDN con SLA.
- **GitHub Releases**: los assets de una release admiten archivos grandes y se pueden enlazar desde `AJEDREZ_PIPER_VOICE_BASE`; la URL de descarga redirige a un objeto con CORS. Es útil para el APK full o para packs descargables, no tanto para servir modelos directamente si el redirect no es estable.
- **Hugging Face, S3/R2, Backblaze B2 o un servidor propio**: válidos, pero requieren cuenta, configuración de CORS y, en algunos casos, coste.
- **jsDelivr/CDN público**: revisa los límites de tamaño del proveedor; no es una opción garantizada para modelos de 61 MB.

La recomendación práctica es GitHub Pages para un repositorio público y R2 para un despliegue de producción en Cloudflare. En ambos casos hay que configurar `AJEDREZ_PIPER_VOICE_BASE` en el build de la PWA/APK o editar la meta en una copia local.

### Caché offline de voces

El service worker actual precarga la app sin Piper. Para una voz remota, Ajustes → Voz del tutor muestra **Descargar voz** cuando se selecciona el motor Piper con una base remota configurada: descarga el `.onnx` y el `.onnx.json` a Cache Storage (`ajedrez-piper-voices-v1`), y el service worker sirve después esas respuestas al worker de Piper aunque no haya red. Se probó en el Worker de Cloudflare con la voz española: preload offline correcto tras la descarga. En el APK lite no hay runtime Piper; el APK full ya incluye las voces.

## App compacta para PC

La opción más compacta es la **PWA**: no añade un runtime propio, usa Chrome/Edge y ocupa la caché de la app (unos pocos MB sin voces). Se instala desde el menú del navegador y se actualiza como una web. Es la recomendación para PC si no se necesita un instalador `.exe`.

Alternativas:

- **Tauri**: genera un ejecutable pequeño (del orden de varios MB) usando el WebView2 de Windows y un backend Rust. Habría que portar el servidor Node o servirlo embebido; es más trabajo que la PWA.
- **Electron**: sencillo de empaquetar, pero añade decenas de MB y un Chromium completo; no es la opción compacta.
- **WebView2 + lanzador propio**: un envoltorio Windows que sirve `www/` localmente; pequeño, pero específico de Windows y con mantenimiento propio.
- **Servidor local + navegador**: ya existe `iniciar.cmd`; no es una app instalable, pero es la opción más fiel para desarrollo y conserva todas las voces.

## Detección de actualizaciones

`version.json` contiene la versión publicada (actualmente `1.35.1`) y el HTML lleva la misma versión en `<meta name="ajedrez-version">`. Al arrancar, cada 30 minutos y al volver a la pestaña, la app consulta `version.json` con `cache: no-store`; si difiere, muestra un diálogo con **Más tarde** y **Actualizar ahora**. Al aceptar, pide al service worker una actualización y recarga. La comprobación se puede desactivar en Ajustes → Acerca de → **Buscar actualizaciones** (ajuste `checkUpdates`). Para publicar una versión nueva hay que actualizar `version.json`, la meta del HTML y la versión del paquete; el workflow de Android usa el tag `v*` para publicar los APK.

Esta detección es para la PWA/web. Un APK instalado no se actualiza solo: hay que descargar el APK de la nueva Release e instalarlo.

## Confirmación de que el offline es real

Se comprobó en Chrome con la app servida por `server.mjs` y por el Worker de Cloudflare:

- El service worker quedó controlando la página y creó `ajedrez-offline-v20`.
- Con la red desactivada, la portada se abrió desde caché.
- Se inició una partida de tutor sin red y `window.ajedrezApp.playEngine.ready` era `true`; Stockfish WASM se sirvió desde la caché.
- El APK lite se generó, se verificó con `aapt2`/`apksigner` y se comprobó que no incluye `assets/piper` ni `vendor/piper`.
- El APK full incluye ambas voces y el runtime; su tamaño es de 157 MB.

La prueba en un dispositivo Android físico y la descarga de packs de voz remotos quedan pendientes de validación manual.
