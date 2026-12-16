# Ajedrez en iPhone y iPad (PWA)

## Instalación rápida
1. Abre https://dvdjg.github.io/Ajedrez/ en **Safari** (no funciona igual desde Chrome u otro navegador en iOS).
2. Pulsa **Compartir**.
3. Elige **Añadir a pantalla de inicio**.
4. Confirma con **Añadir**. La app aparecerá con su icono y se abrirá a pantalla completa, sin barra del navegador.

La app incluye `apple-touch-icon`, nombre `Ajedrez`, `apple-mobile-web-app-capable`, `apple-mobile-web-app-title`, imágenes de arranque para varios iPhone y ajustes de `safe-area` para notch y Dynamic Island.

## Qué funciona sin conexión
- Toda la app, Stockfish WASM, tutor, análisis, lecciones, catálogo, Chess960 y el modo offline quedan precargados por el service worker tras la primera apertura.
- Las voces Piper disponibles en la página se usan si están cargadas; en iOS también puedes elegir voces del sistema desde Ajustes → Voz.
- El online, amigos, torneos, sincronización de perfil y explorador de Lichess necesitan conexión.

## Particularidades de iOS/Safari
- **No hay aviso automático de instalación**: el aviso de Inicio muestra las instrucciones de Compartir → Añadir a pantalla de inicio.
- **Almacenamiento**: Safari puede liberar datos de sitios poco usados. Instala la PWA y usa el perfil sincronizado con Cloudflare + código de recuperación para no depender solo del almacenamiento local.
- **Voz y audio**: el audio se desbloquea tras la primera interacción; revisa el volumen y el modo silencio del dispositivo. Para voces neuronales, descarga la voz en Ajustes → Voz.
- **Safe areas**: la cabecera y la navegación inferior respetan `safe-area-inset-left/right/bottom`.
- **Pantallas de arranque**: hay imágenes para 390×844, 393×852, 430×932, 428×926, 375×812, 414×896, 375×667 y 320×568; si cambias el icono, regenera `assets/splash/`.
- **Actualizaciones**: la PWA usa `version.json` y el service worker. Si una versión no aparece, ciérrala desde el selector de apps y vuelve a abrirla.

## Lo que no incluye esta vía
- No genera un `.ipa` ni publica en App Store; no requiere Mac ni cuenta de desarrollador Apple.
- Para publicar como app nativa habría que crear el proyecto Capacitor iOS en un Mac con Xcode, configurar firma con Apple Developer Program, TestFlight y revisar la compatibilidad GPLv3 con App Store. Ver README para el estado de Android/Capacitor.
