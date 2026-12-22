# Ajedrez
Ajedrez portable

Aplicación de ajedrez completa para navegador, en local, con motor Stockfish 19 compilado a WebAssembly, tutor multilingüe, análisis con informe de precisión y demostración de mejores líneas, biblioteca de aperturas y consejos de finales. Incluye explicación de Stockfish en Ajustes → Acerca de (motor de código abierto, compilación WebAssembly reducida y nivel ajustado al Elo). Incluye salas online con enlace, chat y voz WebRTC entre navegadores conectados al mismo servidor.

El modo local no necesita internet ni instalar dependencias: el motor, las piezas, las fuentes y las librerías están incluidas en el repositorio. Solo hace falta Node.js 18 o superior para servir los archivos por HTTP. El modo online usa ese mismo servidor y no requiere cuentas ni un proveedor externo de salas.

## Descargas

- **Última versión**: [Releases de Ajedrez](https://github.com/dvdjg/Ajedrez/releases/latest). Cada release incluye el código fuente y los APK de Android.
- **Android offline ligero**: `ajedrez-lite-debug.apk` (~8,6 MB). Incluye Stockfish, tutor, análisis y PWA; usa las voces del sistema y no necesita red. El online es opcional si el build tiene hub configurado.
- **Android offline completo**: `ajedrez-full-debug.apk` (~157 MB). Incluye las dos voces Piper y todo el runtime de voz para jugar y narrar sin internet.
- **Android desde el navegador**: descarga `/downloads/ajedrez.apk` desde el despliegue web del proyecto o usa los artefactos de GitHub Actions.
- **PWA para Android y PC**: abre https://dvdjg.github.io/Ajedrez/ en Chrome o Edge y elige **Instalar aplicación**. La app queda disponible sin red; el online solo se usa si hay un hub configurado.
- **PC con servidor local**: `git clone https://github.com/dvdjg/Ajedrez.git`, entra en la carpeta y ejecuta `node server.mjs` o `iniciar.cmd`.
- **Código y documentación**: el repositorio incluye la guía de [APK/PWA/voz](docs/APK.md), el tutorial de [Cloudflare](docs/CLOUDFLARE.md), la guía [iPhone/iPad PWA](docs/IOS.md), la [referencia del código](docs/REFERENCIA_CODIGO.md) y el [roadmap del Modo emisión](docs/ROADMAP_EMISION.md).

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

- **Análisis visible en la partida normal**: cuando la evaluación Stockfish está activa, debajo del tablero aparece la gráfica de evaluación de la partida con precisión por bando, en workers independientes. Al cargar o reanudar una partida completa se ejecuta primero un análisis rápido de todas las posiciones y después se refina en segundo plano con Stockfish 19 a mayor profundidad.
- **Partida contra Stockfish 19** con ocho niveles de fuerza, desde aprendiz hasta gran maestro. La evaluación y el entrenamiento usan siempre Stockfish a fuerza máxima (Skill 20), independientemente del nivel del rival.
- **Indicador de Stockfish** con estado del motor, profundidad alcanzada, barra de evaluación y puntuación en perspectiva blanca.
- **Lenguaje humano en todo el narrador**: las explicaciones habladas se reescriben en primera persona o segunda cercana («Voy a ser tu tutor…», «Vamos a seguir la teoría…», «Con esto desarrollas…»), y el tutor y los niveles tienen descripciones habladas propias en los diez idiomas.
- **Presentación del rival y comentarios ampliados**: al iniciar una partida con narración se presenta el tipo de partida, la modalidad contra el motor, el color, el rival elegido (Stockfish clásico con su nivel o un perfil humano con su estilo) y el ritmo. En nivel ampliado añade advertencias sobre alternativas tentadoras pero inferiores y las consecuencias de la respuesta rival; el rival por defecto vuelve a Stockfish clásico.
- **Rivales humanos simulados**: seis estilos de rival (Stockfish clásico, El Bruto ~600, El Garrulo ~900, El Aficionado ~1250, Jugador de club ~1600 y El Veterano ~1900) con avatares SVG, perfiles de MultiPV, temperatura, despistes, libro de aperturas y confusión de esquema; los niveles bajos tienen aspecto de bruto y garrulo.
- **Partida Diamante**: insignia de partida limpia que se muestra en la partida y en el resultado. Se conserva mientras la partida empiece en la posición estándar o en una posición Chess960 generada y no se usen pistas, «Jugadas reales», girar el tablero, configurar posición, deshacer ni cambiar el nivel durante la partida. Al perderla se indica el motivo; si se deshace hasta volver a la posición inicial válida se considera una partida nueva y la Partida Diamante se recupera. En la biblioteca y en Inicio las partidas guardadas muestran «Partida Diamante» o «Sin Partida Diamante · motivo», y las de Chess960 se clasifican como tales.
- **Reiniciar partida**: opción en el menú de la partida con diálogo de confirmación que pregunta si guardar la actual: «Guardar y reiniciar», «Reiniciar sin guardar» o «Cancelar». Al reiniciar sin guardar se pierde el progreso y también se elimina su autoguardado de la biblioteca.
- **Cambio de nivel en directo**: la partida incorpora un selector de nivel para cambiar la fuerza del rival sin reiniciar; el cambio se aplica a las siguientes jugadas del motor y retira la Partida Diamante.
- **Lista de jugadas con notación figurina**: las jugadas de partida, análisis, sala online y Aprender muestran símbolos de pieza en lugar de letras y distinguen el color: las blancas usan `♘f3`, `♙e4`, `♔O-O` y las negras `♞f3`, `♟e4`, `♚O-O`, con la SAN original en el título. Los glifos se muestran un 20 % más grandes que el texto de la lista para verse mejor en pantallas pequeñas. En Análisis y Aprender, seleccionar una jugada dibuja además la flecha azul de esa jugada sobre el tablero.
- **Modo único de partida con evaluación y comentarios opcionales**: ya no hay dos modos separados «contra el motor» y «con tutor». En la propia partida se elige si se muestra la **evaluación Stockfish** y la **profundidad de comentarios** (Desactivados, Normal, Ampliado o Amenazas y debilidades), persistente en Ajustes. Cuando hay comentarios, el tutor comenta cada jugada, evita repetir muletillas genéricas, clasifica la calidad (mejor, buena, libro, imprecisión, error o error grave), propone la mejor alternativa y permite deshacer, pedir pistas y ver variantes; el nivel ampliado añade libro, gambito no aceptado, transposiciones, riesgos y sacrificios. La evaluación y los comentarios se pueden activar o desactivar por separado en caliente. El tipo de tutor (Equilibrado, Táctico, Posicional, Aperturas, Finales) ya no se elige en el menú de Nueva partida; se usa el preferido y puede cambiarse durante la partida en la pestaña Entrenador.
- **Chess960 opcional (local y online)**: modo de ajedrez aleatorio de Fischer contra Stockfish o contra otro jugador en salas online con `variant: 960`, con generación de las 960 posiciones legales, descripción legible de la primera fila (sin FEN visible), elección de blancas, negras o color aleatorio, enroque Chess960 (rey a g1/c1, torre a f1/d1), FEN propio, reglas mediante chessops y Stockfish con `UCI_Chess960`. En local se inicia desde «Configurar posición» con la opción **Chess960 (posición aleatoria)** y el botón **Otra Chess960** para regenerarla (en Inicio y Partida, incluido el editor inline); la partida se juega en la interfaz normal con tablero, relojes, motor Stockfish con `UCI_Chess960`, evaluación, tutor, narración, pistas, deshacer, reinicio, guardado, estudio de emisión y Partida Diamante, y la interfaz, la biblioteca y el PGN la clasifican como Chess960. El narrador solo presenta la partida al pulsar «Jugar desde aquí»: en nivel Normal dice que es Chess960 y en Ampliado añade cómo funciona el enroque 960. La antigua pantalla y la tarjeta general de Chess960 se retiraron del menú principal; Jugadas reales muestra un aviso en Chess960 (Lichess no cubre estas posiciones) y el análisis con chess.js avisa de que no admite el enroque 960. Incluye explicación histórica y pedagógica del modo.
- **Jugadas reales en la partida (Explorador integrado)**: la pestaña «Jugadas reales» de cada partida reúne la funcionalidad del antiguo Explorador: base de maestros de Lichess por FEN, respuestas habituales con porcentajes, barras de resultados y nombres legibles; previsualización con flecha y reproducción de la jugada sugerida; evaluación Stockfish de la posición y de las ramas con veredictos; enlaces a las partidas reales de Lichess; guardar la línea en el repertorio y abrir Mi repertorio. Ya no hay tarjeta ni pantalla independiente de Explorador en Inicio.
- **Editor visual de posiciones y repertorio**: editor con paleta, arrastre, turno y enroques que permite explorar posiciones no alcanzables legalmente; para jugar o analizar con Stockfish exige su validación (máximo 8 peones por bando, cada pieza extra requiere un peón ausente y el rey que no mueve no puede estar en jaque). Guarda líneas en un repertorio local con repetición espaciada (otra vez, bien, fácil) y práctica pendiente. El botón «Configurar posición» abre el editor desde Inicio, Partida, Análisis y Sala online.
- **Posición inicial por partida**: «Jugar» en Nueva partida parte siempre del ajedrez estándar. Para jugar desde otra posición se elige explícitamente en «Configurar posición», que ofrece un listado de posiciones de apertura (Ajedrez estándar, Ruy López tras 3.Bb5, Gambito de Dama rehusado tras 2...e6, Gambito de Rey tras 2.f4 y Giuoco Piano tras 3...Bc5), la opción **Chess960 (posición aleatoria)** con **Otra Chess960** para regenerar la primera fila, edición visual para generar la FEN y carga directa de FEN; la posición solo se aplica a esa partida con «Jugar desde aquí» (o a esa sala online), nunca como ajuste global. Si se elige Chess960, la partida se abre en el modo Chess960 con reglas y enroque 960; Análisis y la sala online mantienen sus controles propios. «Reiniciar partida» conserva la posición inicial de la partida actual y «Empezar otra partida» vuelve a la estándar.
- **Estudio de emisión integrado para creadores**: en la partida y el análisis, el botón **Pizarra** (versión simplificada; **Emitir o grabar** en la versión ampliada) está junto a **Configurar posición** en la barra del tablero (ya no en la cabecera). Por defecto abre una barra simplificada bajo esos botones con explosión, rayo, flecha con cuatro colores, mano, borrador, deshacer y cierre; **Configurar posición** abre otra barra con doce piezas y goma que se arrastran directamente sobre el tablero activo y se aplican con «Jugar desde aquí» o «Analizar con Stockfish». En Ajustes → Visualización puede activarse «Versiones ampliadas de Emitir o grabar y Configurar posición» para recuperar la paleta flotante de emisión y el editor en ventana. La versión ampliada sigue automáticamente la posición real (local, online o repetición), permite dibujar arrastrando flechas, líneas, círculos, recuadros y trazos libres con lápiz, colocar textos y efectos pulsando en el tablero, y mantiene anotaciones por posición. Incluye modo mano para seguir jugando con la paleta abierta, variaciones legales sobre la jugada actual (sin modificar la partida oficial), navegación de repetición PGN adelante/atrás, importación de PGN desde archivo, texto pegado o URL de internet, evaluación Stockfish visible en la paleta y en el panel de análisis sin superponer ningún chip sobre el tablero ni en la fuente OBS, escenas guardadas, encuestas, chat de Twitch, rótulo, logo y exportación PNG/WebM. La fuente OBS `?broadcast=1&room=<código>` y el mando remoto `?remote=1&room=<código>` se sincronizan mediante Cloudflare Worker/D1 con respaldo local. Hoja de ruta y detalle en [docs/ROADMAP_EMISION.md](docs/ROADMAP_EMISION.md).
- **Temporizador de torneo configurable**: relojes de ambos jugadores con cuatro diseños (clásico, torneo, digital y minimalista); el reloj no empieza a contar hasta que se mueve la primera pieza (y vuelve a quedar congelado si se deshace hasta la posición inicial). En partidas sin límite muestran tiempo transcurrido de cada jugador sin afectar al juego y se pueden ocultar desde Ajustes → Mostrar relojes.
- **Perfil local y logros**: nombre de usuario, descripción, avatar editable por capas, privacidad de estadísticas/logros y marcador de logros limpios frente a práctica asistida; los desafíos se resuelven en el tablero; también registran progreso las fichas del catálogo y las lecciones completadas, con logros de explorador y maestro del catálogo; en las lecciones, pedir «¿Por qué?» o explorar fuera de la línea cambia el estado a práctica con ayuda. Torneos MVP: crear liga round-robin, inscribirse, iniciar emparejamientos, clasificación y reporte de resultados por el administrador (D1). Avisos de solicitudes y aceptaciones de amistad (API `/api/notifications` y lista en Mi perfil). Amigos con solicitudes/aceptación y estadísticas visibles en el perfil (API D1 `/api/friends/*`). Sincronización con Cloudflare D1 (perfil único, avatar, privacidad y marcador) mediante `/api/profile/sync`, código de recuperación y `/api/profile/recover`, y reintento en segundo plano al registrar actividad; estado en `deploy/cloudflare/schema.sql`.
- **Pistas visuales y movimiento sincronizados con la voz**: en la reproducción de Aprender, cada pieza se mueve cuando el narrador llega a la frase que nombra la jugada, usando los límites de palabra de la voz del sistema y una estimación temporal en Piper o si el motor no los emite; el narrador dice siempre el color de las piezas que mueven («Juegan las blancas: Peón a e4.»). Al explicar las alternativas relevantes (>15 %, máximo 3), cada rama se previsualiza moviendo sus piezas paso a paso con flechas violetas (`#c084fc`), nombrando el color de cada jugada de la continuación, y luego se restaura la posición; las casillas amenazadas se marcan en naranja (`#ff7a1a`) mientras se habla de ellas; y si una jugada sacrifica una dama o torre sin compensación material inmediata ni mate a la vista, se reproduce un bombazo de partículas en la casilla del sacrificio. Funciona en Aprender, partida local, sala online y al escuchar comentarios en Análisis.
- **Buscador de Aprender y base ampliada**: el panel lateral de Aprender incluye un buscador por nombre que consulta las 67 fichas del catálogo, el libro local de aperturas y una base ampliada de 3.865 líneas de `lichess-org/chess-openings` (CC0, incluida en `assets/openings/` y disponible offline). Encuentra aperturas, defensas y gambitos como Halloween, Alien o Gambito de Rey (también escritos en español), agrupa las coincidencias por procedencia, muestra la línea en notación figurina y abre la ficha elegida en el mismo tablero con su árbol de variantes; el resultado no cierra el panel. El panel de Aprender solo se oculta al pulsar explícitamente «Ocultar opciones» o la X, nunca al entrar en Aprender, cambiar de categoría, elegir una ficha o abrir una lección. En móvil el selector deja de tener scroll interno y la página desplaza con normalidad hasta el tablero; la lista de jugadas tampoco queda atrapada en un scroll anidado.
- **Aprender con catálogo guiado**: 67 fichas en ocho categorías (aperturas clásicas, aperturas modernas, defensas y sistemas, gambitos y celadas, finales y cierres, jugadas históricas, desafíos de ajedrez y lecciones interactivas), con subgrupos por tipo; cada ficha muestra tablero, nivel, explicación del tutor y acciones para analizar con Stockfish, jugar desde la posición o jugar con tutor. El narrador anuncia siempre la jugada con su color antes del comentario (por ejemplo, «Juegan las blancas: Peón a e4.») al avanzar, retroceder, escuchar, reproducir o mostrar la solución, y también en Jugadas reales, Análisis, Chess960, el botón de voz de cada comentario de partida y las secuencias narradas del estudio. Las partidas históricas incluyen cuatro partidas destacadas de Lichess con enlace a su página, y el detalle muestra un panel de jugadas navegable con notación figurina que distingue el color (♙/♟ para peones, ♘♗♖♕♔ para piezas blancas, ♞♝♜♛♚ para negras y ♔O-O/♚O-O-O para enroques), con los glifos un 20 % más grandes que el texto que los rodea. El selector de categoría y opciones es un componente lateral derecho que solo se oculta o reabre al pulsar explícitamente «Ocultar opciones» / «Elegir categoría u opción» o la X. Sin FEN ni URLs crípticas en la interfaz.
- **Avisos de opciones online**: las salas online, la base de «Jugadas reales» y el chat de Twitch comprueban la disponibilidad y muestran un mensaje informativo si no hay conexión o el servidor no responde, sin dejar botones mudos ni errores técnicos.
- **Jugadas reales de Lichess**: la pestaña **«Jugadas reales»** de cualquier partida consulta la base de maestros por FEN (solo endpoint de maestros), muestra en línea las respuestas más habituales de partidas reales con porcentajes, previsualización en el tablero, reproducción de la jugada sugerida, evaluación Stockfish, enlaces a las partidas reales y acceso al repertorio. Solo se envía la FEN a Lichess.
- **Posiciones iniciales de perfil**: biblioteca con posición estándar, Ruy López, Gambito de Dama rehusado, Gambito de Rey y Giuoco Piano, más FEN personalizada; se aplica a partidas locales y a salas online estándar.
- **Datos curiosos discretos**: tarjeta «Dato curioso» al final de Inicio con curiosidades generales aleatorias y botón «Otro dato»; no interrumpe la navegación.
- **Historia del ajedrez**: doce fichas ilustradas (Libro de los juegos, Morphy, Lasker, Capablanca, Alekhine, Steinitz, Botvinnik, Tal, Polgár, Fischer, Kaspárov y Carlsen) con textos en seis idiomas, curiosidades, créditos y enlaces a Wikimedia Commons y Wikipedia; las imágenes WebP se incluyen en la PWA para uso offline.
- **Lecciones interactivas dentro de Aprender**: italiano, Siciliana, Gambito de Dama y Gambito de Rey con línea principal, variantes y transposiciones; ya no tienen una pantalla independiente, se abren desde la categoría «Lecciones interactivas» del catálogo. El tablero permite probar cualquier jugada legal y Stockfish la evalúa y comenta; incluye reproducción pausable con narración, explicación del porqué, ideas pedagógicas y referencias a estudios de Lichess, Chess.com y FIDE; el narrador canta siempre la jugada (también en jugadas libres, «Escuchar» y «¿Por qué?») antes del comentario. El reproductor permite elegir recorrido **en profundidad** (completa cada rama hasta la hoja antes de volver a la bifurcación), **en anchura** (primero las líneas más cortas y las alternativas de cada nivel) o **solo línea principal**; recorre todas las variantes del árbol, explica en voz alta solo las alternativas relevantes (>15 %, máximo 3) con fórmulas naturales con color («Con las blancas, lo más jugado es…», «Con las negras, también se suele jugar…», «Con las blancas, otra variante menos frecuente es…») sin leer porcentajes y con continuación coloreada («Después, las negras seguirían con…»), cierra cada rama con naturalidad («Hasta aquí llega esta variante») y, al volver a una bifurcación ya explicada, no repite el listado: solo indica que vuelve a ella para probar otra alternativa y canta la nueva jugada con su color. La navegación manual tiene **Anterior** (sube al nodo padre) y **Siguiente**: avanza directo cuando hay una única continuación y, si hay varias, abre las alternativas con idea pedagógica, barra y porcentaje estimado de continuar (`≈40 %`, `≈30 %`…). También se mantiene la **ruta clicable** (Inicio → jugadas); al llegar a una hoja aparece «Fin de esta variante» con «Volver a la última bifurcación». En las fichas de **Aperturas clásicas**, **Aperturas modernas**, **Defensas y sistemas** y **Gambitos y celadas**, el catálogo reutiliza las líneas del propio catálogo y del libro de aperturas para construir un árbol de variantes: la ficha abre en la posición inicial, **Siguiente** muestra las continuaciones disponibles con su probabilidad estimada (suma 100 %) y, al elegir una alternativa, el recorrido continúa por esa rama; al agotarla aparece «Fin de esta variante» con «Volver a la última bifurcación». La reproducción automática solo menciona las alternativas relevantes (porcentaje superior al 15 %, máximo 3) sin leer porcentajes, con fórmulas naturales con color como «Con las blancas, lo más jugado es…», «Con las blancas, también se suele jugar…» o «Con las negras, otra variante menos frecuente es…», muestra para cada una una continuación breve de hasta tres jugadas indicando de quién es cada movimiento y avisa si esa continuación termina en una transposición conocida; la jugada elegida no se repite justo después del anuncio de alternativas y el final de la rama se anuncia con naturalidad. Los porcentajes siguen visibles en las tarjetas de alternativas, pero no se recitan. Las transposiciones solo se anuncian cuando la posición se alcanza realmente por otro orden de jugadas; una apertura normal como Bb5 dentro de la Española ya no se etiqueta como transposición. Cuando una jugada alcanza una apertura conocida por otro orden de jugadas, el narrador lo avisa («Transposición a …: esta jugada alcanza la misma posición por otro orden de jugadas») y la propia rama muestra por escrito «Transpone a …», además del aviso persistente en la zona de ramas y del texto del tutor.
- **Cinco tutores especializados**: Equilibrado, Táctico, Posicional, Aperturas y Finales. Cambian el enfoque de los comentarios y el uso del libro de aperturas; se eligen en la portada y se pueden cambiar durante la partida. El perfil queda guardado con la partida.
- **Informe de partida**: precisión estimada por bando, recuento de mejores jugadas, imprecisiones, errores y errores graves, momentos clave y mejores momentos.
- **Demostraciones**: reproduce sobre el tablero la línea recomendada por Stockfish desde la posición anterior a una jugada mejorable, con flechas y navegación paso a paso.
- **Guardado automático y biblioteca**: las partidas se guardan en `localStorage`; las partidas terminadas se archivan automáticamente. Se pueden reanudar, analizar, renombrar, copiar, exportar como PGN o eliminar.
- **Importación y exportación PGN**, análisis de partidas externas y descarga de PGN.
- **Relojes** opcionales: sin límite, 3+2, 5+0, 10+0, 15+10 y 30+0, con incremento y restauración correcta al deshacer. Al iniciar la partida, el ritmo se muestra como etiqueta en la cabecera y el narrador lo anuncia si la voz está activa.
- **Tableros y estilos**: seis temas, colores personalizados, **ocho juegos de piezas SVG** (Mérida, cburnett, Chessnut, RhosGFX, Firi, Spatial, Kiwen Suwi y MPchess), coordenadas, puntos de jugadas legales, animaciones, resaltado del último movimiento y modo claro/oscuro/automático. Neo es propiedad de Chess.com y no se copia; se ofrecen alternativas libres de estética moderna. Los conjuntos CC BY-NC-SA (Staunty, Tatiana, Maestro…) no se incluyen por incompatibilidad con GPLv3. Arrastrar sobre una casilla vacía del tablero desplaza la página si hay scroll disponible; solo las casillas con pieza retienen el gesto para mover.
- **Once idiomas**: español, inglés, portugués (Brasil), francés, alemán, italiano, ruso, rumano, catalán, gallego y euskera para la interfaz y las frases del tutor; las traducciones más recientes caen a inglés cuando falta una clave. El idioma se cambia desde la cabecera o desde Ajustes.
- **Tamaño de letra ajustable**: selector `A− / A / A+ / A++ / A+++` junto al idioma y en Ajustes (Pequeño, Normal, Grande, Muy grande, Gigante). Todos los tamaños se aumentaron un 20 % (base Normal: 19,2 px de raíz y 18 px de cuerpo); los textos pequeños crecen proporcionalmente más que los títulos, los botones permiten varias líneas y las listas/labels se adaptan sin solapes; el ajuste se guarda en el dispositivo.
- **Narrador online voz en off**: selector en la sala (apagado, normal, ampliado o amenazas) que comenta en cada cliente las jugadas de ambos humanos con análisis local de Stockfish, usando la narración neutral y resaltando aciertos, fallos, gambitos y situaciones interesantes.
- **Narración conversacional**: la voz del tutor asume la autoría de sus jugadas en primera persona, orienta amenazas y debilidades según quién mueve («amenaza tu caballo» si juega el tutor, «amenaza su dama» si juegas tú), omite menciones robóticas («el motor…», «Stockfish…») y se autocrítica cuando falla, distingue si habla de tu jugada o de su respuesta, usa frases variadas por idioma (`tutorSpeechPhrases.js`), destaca teoría, gambitos, jugadas brillantes o errores y añade comentarios extra en modo ampliado; la explicación escrita se mantiene. Al iniciar una partida con narrador presenta el tipo de partida (estándar o posición personalizada), la modalidad (con tutor, contra el motor o contra un rival humano simulado), el color, el rival con su tipo/nivel, el ritmo y que comentará las jugadas; en modo tutor, donde el narrador también juega, dice «Vamos a jugar una partida…» en lugar de «Vas a jugar…». Cuando mueve el rival no se nombra en voz alta la alternativa mejor de Stockfish (el listado ya muestra `Mejor alternativa`), y antes de leer una casilla solo se hace una pausa breve cuando la última letra de la palabra coincide con la letra de la casilla («de e4» → «de, e4», «a a4» → «a, a4»; «a e4» sin pausa). Los iconos de calidad (`!!`, `?`, `??`, etc.) aparecen temporalmente en la esquina de la casilla. El volumen del narrador se ajusta de 0 a 100 % en Ajustes → Voz del tutor (`speechVolume`), por separado del volumen de efectos del widget de sonido, y se aplica tanto a las voces del sistema como a Piper. La voz neuronal Piper divide los textos largos en fragmentos: prepara el primero antes de empezar a hablar y sintetiza el siguiente mientras suena el actual, dentro de su propio Web Worker para no bloquear el hilo principal ni el Worker de Stockfish; si una jugada nueva invalida la locución, se corta el audio y se cancelan los fragmentos pendientes.
- **Narración por voz opcional** de los comentarios del tutor: botón de escucha en cada comentario, narración automática configurable y dos motores intercambiables. Usa la voz del sistema cuando existe o **Piper neuronal local** (español e inglés, incluido en la app y ejecutado en WebAssembly) para funcionar igual en móvil, escritorio o una APK, sin depender de las voces instaladas.
- **Responsive**: interfaz adaptada a PC y teléfono, navegación inferior en móvil y tablero dimensionado para que quepa con los controles principales. Deshacer o pedir pista no provoca scroll automático de la página; las listas internas se desplazan solo dentro de su panel y el anclaje de scroll está desactivado en las pantallas de juego/análisis.
- **PWA instalable y offline**: manifest, iconos y service worker precargan motor, piezas, fuentes y UI. Se instala desde Chrome/Edge en Android o PC y funciona sin red; el online es opcional. Detecta versiones nuevas mediante `version.json`, pregunta antes de actualizar y permite desactivar la comprobación en Ajustes → Acerca de.
- **Feedback y avisos de error**: Ayuda incluye «Enviar sugerencia o comentario» y «Mis mensajes» con respuestas del administrador; los errores muestran un informe técnico con envío, copia, descarga y apertura de incidencia. El panel `/admin/feedback` se protege con `ADMIN_TOKEN` en Cloudflare.
- **Actualizaciones y volumen recordado**: la comprobación manual informa del resultado y la automática usa comparación semver; el widget de sonido guarda el volumen por dispositivo.
- **Voces descargables**: si la app no incluye Piper (por ejemplo, el Worker de Cloudflare), Ajustes ofrece descargar la voz seleccionada a Cache Storage y usarla después sin conexión.
- **APK Android**: variante lite de 8,6 MB sin voces y variante full de 157 MB con Piper. El APK lite se publica en `/downloads/ajedrez.apk` del Worker; el full se genera con `npm run build:android:full` o en GitHub Actions.
- **Salas online (beta)**: crea una sala, comparte el enlace y jugad desde dos navegadores. Incluye asientos de blancas y negras, espectadores, chat, presencia, reconexión, traspaso de anfitrión, expulsión y silenciado de chat o voz. La partida la valida el servidor con chess.js; el cliente no aplica jugadas por su cuenta.
- **Voz online**: malla WebRTC entre los miembros de la sala, con micrófono, silencio local, silencio de altavoces y moderación del anfitrión. Usa STUN público para descubrir la conexión; no incluye TURN. El micrófono requiere HTTPS o localhost.

## Instalación offline y APK

La app es una PWA: en Chrome/Edge abre el menú del navegador y elige **Instalar aplicación**. El primer arranque crea la caché offline; después se puede abrir en modo avión, jugar contra Stockfish y usar el tutor sin red. El online solo se usa si hay un hub configurado y accesible.

Para Android hay dos APK en [`docs/APK.md`](docs/APK.md): lite (sin voces, 8,6 MB) y full (con Piper, 157 MB). El build local usa `npm run build:android` o `npm run build:android:full`; GitHub Actions los compila como artefactos y los publica en un Release al crear un tag `v*`. El APK lite desplegado se sirve en `/downloads/ajedrez.apk` del Worker de Cloudflare.

Las voces Piper opcionales pueden ir dentro del APK full, residir en el servidor local o descargarse desde un CDN externo configurado con `AJEDREZ_PIPER_VOICE_BASE`; en Ajustes aparece **Descargar voz** cuando se selecciona Piper con una base remota. Cloudflare Workers/Pages no admiten archivos de 61 MB; GitHub Pages, R2, GitHub Releases o un servidor propio sí pueden alojarlos. Los detalles y límites están en [`docs/APK.md`](docs/APK.md).

Para PC, la opción más compacta es la PWA instalada; `iniciar.cmd` sigue siendo la opción local completa. Tauri/Electron se discuten en la misma guía.

## Juego online

El repositorio incluye un Worker con Durable Object y assets en el mismo origen para publicar el hub online en Cloudflare. La URL concreta de cada despliegue no se versiona: usa tu propia cuenta y tu subdominio. Para desplegarlo o cambiarlo, consulta [`deploy/cloudflare`](deploy/cloudflare/README.md) y el tutorial [`docs/CLOUDFLARE.md`](docs/CLOUDFLARE.md). El paquete de Cloudflare excluye las voces Piper porque superan el límite de 25 MiB por archivo; en la nube el Worker incluye el runtime de Piper y descarga las voces desde GitHub Pages o permite usar las del sistema; la app local y la APK full conservan Piper.

La sala se crea desde la tarjeta **Sala online** de la portada. El servidor genera un código de seis caracteres y un enlace con `?sala=`. Para jugar desde otro dispositivo de la misma red, comparte el enlace LAN que muestra **Copiar enlace** (por ejemplo, `http://192.168.1.134:4173/?sala=ABC123`). El anfitrión ocupa inicialmente las blancas; al entrar la segunda persona se ocupa el asiento libre y la partida empieza automáticamente. Los demás miembros entran como espectadores y pueden sentarse si queda un asiento antes de empezar.

Las salas viven en memoria: si reinicias el servidor se cierran. Hay un máximo de ocho miembros por sala. El servidor guarda el estado autoritativo, valida cada jugada con chess.js, aplica versiones para rechazar movimientos obsoletos y conserva tokens de sesión para reconectar durante dos minutos. Si el anfitrión se desconecta, el traspaso se produce a los doce segundos. El anfitrión puede expulsar, silenciar el chat o silenciar la voz de otros miembros.

La voz usa WebRTC entre navegadores. En localhost funciona sin configuración; desde otro dispositivo necesita HTTPS y, en redes restrictivas, un servidor TURN propio que no se incluye. El servidor solo retransmite la señalización; el audio no pasa por él. El chat y los eventos de la sala sí pasan por el servidor. Para activar HTTPS, define `HTTPS_KEY` y `HTTPS_CERT` con las rutas a los archivos PEM antes de arrancar `node server.mjs`.

El servidor escucha en la red local y no tiene autenticación de usuarios más allá del token de sala. No lo expongas directamente a Internet sin TLS, control de acceso y revisión de las reglas de tu red.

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

Las partidas, ajustes, sesión y repertorio se guardan en el navegador (`localStorage`). No hay cuentas ni telemetría automática. El juego local funciona sin red; las únicas peticiones externas son la base de maestros de Lichess al abrir la pestaña «Jugadas reales» y los envíos manuales de sugerencias o informes de error al Worker del proyecto, que guardan el mensaje y un token anónimo del dispositivo. El modo online envía al servidor elegido el estado de la sala, el chat y la señalización de voz; el audio viaja directamente entre navegadores cuando la red lo permite, con STUN público para descubrir la conexión. Para conservar datos entre navegadores o equipos, exporta el PGN o el JSON de la biblioteca.

Si el navegador bloquea el almacenamiento local, la partida sigue siendo jugable, pero no se conservará al cerrar.

## Estructura

```text
index.html                    Estructura de pantallas, iconos SVG y textos estáticos
server.mjs                    Servidor estático, API de red y WebSocket de salas; apertura del navegador
server/lobbyHub.js            Autoridad de salas: asientos, movimientos, chat, moderación y voz
iniciar.cmd                   Arranque para Windows
assets/pieces/                Piezas SVG (cburnett, merida, chessnut) y créditos
assets/fonts/                 Inter y Fraunces con sus licencias
assets/piper/                 Voces neuronales locales Piper (español e inglés)
vendor/piper/                 Runtime WASM de Piper, ONNX Runtime y fonemizador
vendor/stockfish/             Stockfish 19 lite single-thread WASM + ASM de reserva
vendor/chessjs/               chess.js (reglas, PGN, FEN)
src/core/                     Lógica pura, sin DOM: partida, motor, analista, calidad, aperturas,
                              finales, informe, almacenamiento, ajustes, i18n, actualizaciones,
                              errores, títulos, feedback, repertorio, textos de jugadas y hub
src/ui/                       Tablero, componentes, sonidos, vistas (Aprender, Perfil,
                              Torneos, editor y repertorio) y cliente online
admin/                        Panel web de feedback protegido con ADMIN_TOKEN en Cloudflare
vendor/ws/                    Servidor WebSocket vendorizado (MIT)
src/styles/                   Sistema de diseño, tablero y pantallas responsive
tools/validate-openings.mjs   Revisa que todas las líneas de apertura sean legales
tools/prepare-web.mjs         Genera www/ para empaquetar la app (Capacitor/APK)
capacitor.config.json         Configuración de referencia para envolver la app en Android
deploy/cloudflare/            Worker + Durable Object + assets y APK lite para el hub online
manifest.webmanifest          Metadatos de instalación PWA
sw.js                        Service worker offline
offline-assets.json          Lista generada de recursos precargados
version.json                  Versión publicada para detectar actualizaciones
tools/build-offline.mjs       Genera la lista offline
tools/build-android.mjs       Genera APK lite/full
.github/workflows/android.yml Compila y publica APK en Actions/Releases
docs/                         Arquitectura, guía de APK, capturas de verificación y créditos
```

La entrada de la aplicación es `src/main.js`. Cada pantalla tiene su propia vista (`homeView`, `gameView`, `analysisView`, `libraryView`, `settingsView`, `onlineView`) y comparte el tablero, los componentes y el analista. El transporte online está en `onlineClient.js` y la voz en `voiceChat.js`.

## Depuración y ampliación

- Abre `http://localhost:4173/?debug=1` para registrar en la consola todo el protocolo UCI entre la interfaz y Stockfish.
- `node tools/validate-openings.mjs` comprueba las líneas SAN de la biblioteca de aperturas.
- **Quality gates**: `npm run lint` (ESLint con `no-undef`), `npm run test:unit` (Node test: partidas, relojes, catálogo, reseñas, rivales), `npm run test:e2e` (Playwright con clic y arrastre reales) y `npm test` (lanza todo en asíncrono con `tools/test-runner.mjs`). GitHub Actions los exige antes de Pages y antes de construir/publicar APK.
- `npm run build:offline` regenera la lista de la PWA; `npm run build:android` y `npm run build:android:full` generan los APK.
- Los niveles se editan en `src/core/levels.js`; las ideas de apertura en `src/core/openings.js`; los consejos de finales en `src/core/endgames.js`; las plantillas del tutor en `src/core/coach.js` y los textos en `src/core/i18n/`.
- Los temas y juegos de piezas se declaran en `src/core/settings.js` y se aplican con `src/ui/render.js`.
- El tablero es un componente aislado (`src/ui/board.js`) que solo recibe FEN, jugadas legales y flechas; no conoce el motor ni la partida.

La documentación detallada de módulos y del modo online está en [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md). La referencia de clases, métodos, campos, consumidores y requisitos está en [`docs/REFERENCIA_CODIGO.md`](docs/REFERENCIA_CODIGO.md); el tutorial de despliegue en Cloudflare y otros servidores está en [`docs/CLOUDFLARE.md`](docs/CLOUDFLARE.md).

## Voz

La aplicación incluye dos proveedores de voz intercambiables:

- **Sistema (Web Speech API)**: gratuito, cero descarga y buena calidad en escritorio cuando el sistema tiene voces instaladas.
- **Piper neuronal local**: voces `es_ES-davefx-medium` (español, CC0) y `en_US-joe-medium` (inglés, CC0), empaquetadas en `assets/piper/voices/`. Piper y su fonemizador corren en un Web Worker con ONNX Runtime WebAssembly; no hay peticiones de red ni dependencia de voces del sistema. Es la opción portable para móvil, APK o entornos con pocas voces.

En Ajustes se elige el motor: Automático (usa la voz del sistema si hay una para el idioma y, si no, Piper), Voz del sistema o Piper local. También se puede seleccionar una voz concreta. **Cada voz se usa únicamente con su idioma nativo**: la lista se filtra por el idioma de la interfaz y el proveedor rechaza una voz que no coincida, por lo que nunca se lee español con una voz inglesa ni al contrario. La narración automática está activada por defecto (la migración de ajustes v1→v2 la activa una vez); se puede desactivar en Ajustes y los botones de escucha de cada comentario funcionan siempre.

La primera vez que se usa una voz Piper se carga el modelo local de unos 63 MB y se crea la sesión ONNX; en las siguientes locuciones se reutiliza. Solo se mantiene una sesión de voz en memoria para reducir el consumo en dispositivos móviles. El runtime añade unos 30 MB y las dos voces unos 121 MB; todo va empaquetado y se carga bajo demanda. Si el motor Piper falla, el modo automático vuelve a la voz del sistema.

Existe una guía de empaquetado Android en [`docs/APK.md`](docs/APK.md). Kokoro-82M u otros motores pueden añadirse como proveedores alternativos sin cambiar la interfaz: la fachada `SpeechPlayer` ya separa selección de motor, voz, síntesis, reproducción y cancelación.

## Créditos y licencias

- Motor: [Stockfish 19](https://stockfishchess.org/) y compilación WebAssembly [stockfish.js](https://github.com/nmrugg/stockfish.js), GPLv3. El código fuente del motor está en https://github.com/official-stockfish/Stockfish (etiqueta de la versión 19) y el del cargador en https://github.com/nmrugg/stockfish.js/tree/v19.0.2.
- Reglas, FEN y PGN: [chess.js](https://github.com/jhlywa/chess.js), licencia BSD.
- Piezas: cburnett y merida (GPLv2+), chessnut (Apache 2.0), RhosGFX (CC0), Firi y Kiwen Suwi (CC BY 4.0), Spatial (MIT) y MPchess (GPLv3+). Proceden de Lichess o de los repositorios de sus autores y conservan sus licencias; ver `assets/pieces/README.md`. No se incluyen los conjuntos CC BY-NC-SA (Staunty, Tatiana, Maestro, etc.) por incompatibilidad con la distribución GPLv3.
- Tipografías: Inter y Fraunces, SIL Open Font License; ver `assets/fonts/`.
- WebSocket: [ws](https://github.com/websockets/ws), MIT, vendorizado en `vendor/ws`. La voz usa las APIs nativas WebRTC del navegador.
- Iconos: trazos propios inspirados en [Lucide](https://lucide.dev/), ISC.
- Voz: Piper (MIT), ONNX Runtime Web (MIT), piper-wasm (MIT), eSpeak NG (GPLv3) y voces Dave/Joe (CC0); créditos completos en `vendor/piper/README.md` y `assets/piper/README.md`.
- El proyecto se distribuye bajo GPLv3; consulta `LICENSE`.

Las capturas de verificación están en `docs/*.png` y se generaron con el navegador durante el desarrollo.

## Verificación realizada

Se probaron en navegador real: inicio y cambio de idioma, partida contra la engine, selección con puntos legales, arrastre de piezas, respuesta del motor, pista con flecha, coach y calificaciones, deshacer, reloj con incremento, guardado, biblioteca, reanudación, importación y análisis de un PGN con mate, informe con precisión y momentos clave, demostración de variante, cambio de tutor, narración de comentarios, temas claro/oscuro, cambio de tablero y piezas, y disposición móvil a 390×844. También se auditó a 320, 360 y 390 px en español y alemán que ningún botón visible recorta su texto. Piper sintetizó correctamente en español y en inglés desde el Worker local; en este equipo solo había voces del sistema en español, por lo que el inglés usó automáticamente la voz Piper. Se comprobó el filtrado de voces por idioma en español, inglés y francés, el tablero a ancho completo en 320/390 px y los ocho conjuntos de piezas. El motor WASM cargó correctamente y el validador de aperturas no encontró líneas ilegales.

En la PWA se comprobó la instalación del service worker, la recarga con red desactivada y el arranque de una partida de tutor offline con Stockfish listo. Se generaron y verificaron con `aapt2`/`apksigner` los APK lite (8,6 MB) y full (157 MB); el APK lite se publicó en `/downloads/ajedrez.apk` y el full queda como artefacto local/release. No se probaron en un dispositivo Android físico desde este entorno.

En el modo online se probaron con dos sesiones de Chrome visibles la creación y unión por enlace, el inicio automático, movimientos validados por el servidor, historial, chat, silencio y reactivación del chat, silencio de voz, expulsión, traspaso de anfitrión tras desconexión, reconexión con token, nueva partida y resultado por tablas y abandono. La malla de voz se verificó con dos pistas de audio sintéticas en ambas sesiones: las conexiones WebRTC llegaron a `connected`, se recibió audio remoto y funcionaron los controles de micrófono y auriculares. No se ha probado con micrófonos físicos ni con TURN en una red restrictiva. La interfaz móvil se revisó a 390×844 sin desbordamiento horizontal.

## Próximos pasos

- Servir el modo online por HTTPS y añadir un TURN propio para voz en redes restrictivas.
- Incorporar un servicio worker para uso offline completo tras la primera visita.
- Valorar Kokoro-82M u otros motores como proveedor alternativo dentro de la misma interfaz de voz.
- Probar los APK en dispositivos físicos y firmar una release de Android.
- Ampliar los tests automatizados de UI, clasificación y casos límite del tablero online.
- Integrar las notificaciones de torneos con la biblioteca y las salas online.
- Opcionalmente, permitir dos jugadores en local y guardar variantes de análisis.
