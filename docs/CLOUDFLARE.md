# Despliegue del hub online en Cloudflare

Este documento explica cómo está configurado el hub público de Ajedrez en Cloudflare, por qué se tomaron cada una de las decisiones y qué pasos harían falta para reproducirlo en otra cuenta o en otro servidor.

La implementación concreta vive en [`deploy/cloudflare`](../deploy/cloudflare/). El resultado es una aplicación y un hub de salas en un único Worker: la app se sirve desde Workers Assets, el WebSocket `/ws` se enruta a un Durable Object y las APIs `/api/health` y `/api/server-info` las responde el mismo Worker. La URL tiene el formato `https://ajedrez-online.<TU_SUBDOMINIO>.workers.dev/` y depende de la cuenta donde se despliegue.

## 1. Por qué no basta con Cloudflare Pages

Cloudflare Pages es un hosting de archivos estáticos y Functions. Puede servir `index.html`, `src/`, `assets/` y `vendor/`, pero un lobby necesita un proceso con estado compartido entre varias conexiones WebSocket: quién está conectado, quién ocupa cada asiento, la versión de la partida, los tokens de reconexión y los temporizadores de abandono. Un conjunto de Functions sin estado no puede mantener eso de forma fiable.

La solución correcta en Cloudflare es un Worker con Durable Objects. Un Durable Object es una instancia única por nombre que coordina todas las conexiones de una sala, conserva el estado en memoria mientras hay actividad y puede usar almacenamiento SQLite. Para servir la app y el hub en el mismo origen se usa Workers Assets, no Pages. Esto evita CORS y evita configurar una URL de hub distinta; el cliente sigue usando `location.host + '/ws'`.

Si se quisiera una URL `pages.dev`, se podría publicar la app en Pages y mantener el hub en un Worker aparte, pero habría que configurar el cliente con la URL del Worker, permitir CORS y probablemente añadir una Function de Pages como proxy. No aporta ventajas para este caso y añade piezas. Por eso el despliegue principal es un Worker con Assets.

## 2. Requisitos previos

Los IDs de cuenta, el subdominio real y la URL del Worker son datos de despliegue: no se versionan en esta guía. Guárdalos en un archivo local ignorado (por ejemplo, `deploy/cloudflare/DEPLOY_PRIVADO.local.md`) o en variables de CI.

- Una cuenta de Cloudflare con Workers y Durable Objects. El ID de cuenta se obtiene en el dashboard o con `npx wrangler whoami`; no se versiona.
- Workers y Durable Objects disponibles en el plan gratuito. Cloudflare ofrece Durable Objects con backend SQLite en Workers Free; no se necesita el plan de pago para este hub.
- Node.js 18 o superior.
- `npx wrangler` o Wrangler instalado. Se probó con Wrangler 4.172.1.
- Un subdominio `workers.dev` registrado en tu cuenta (por ejemplo, `tu-cuenta.workers.dev`).
- Acceso a la zona DNS solo si se quiere un dominio propio; para `workers.dev` no hace falta.

## 3. Autenticación

La vía usada fue OAuth de Wrangler:

```powershell
npx wrangler login
```

Wrangler abre el navegador, muestra la pantalla de consentimiento y guarda las credenciales OAuth en el perfil local de Wrangler. No se guarda ningún token en el repositorio. Comprueba la cuenta activa con `npx wrangler whoami`.

No hace falta crear una API key para trabajar desde este equipo. Si se automatiza el despliegue en CI se puede crear un token en **My Profile → API Tokens** y guardarlo como secreto del proveedor de CI, nunca en Git. Para desplegar Workers con Wrangler, la plantilla **Edit Cloudflare Workers** suele ser suficiente; si se usa Pages, añadir el permiso de Pages. Si el dashboard muestra un permiso específico de Durable Objects, inclúyelo. Las variables de entorno que espera Wrangler son `CLOUDFLARE_API_TOKEN` y, cuando sea necesario, `CLOUDFLARE_ACCOUNT_ID`.

La primera vez que se publica un Worker en una cuenta sin subdominio `workers.dev`, Wrangler pide registrar uno. Si se ejecuta en modo no interactivo, falla con un mensaje que indica que hay que registrarlo en el dashboard. Registra tu subdominio desde **Workers & Pages** antes de volver a desplegar.

## 4. Archivos del despliegue

```text
deploy/cloudflare/
├── wrangler.toml        Configuración del Worker, assets, Durable Object y migración
├── package.json         Scripts de build, desarrollo y despliegue
├── build.mjs            Copia la app a public/ y excluye los recursos que no caben
├── src/index.js         Worker, adaptador WebSocket y Durable Object
└── README.md            Resumen operativo
```

`build.mjs` copia `index.html`, `src`, `assets`, `vendor` (incluido el runtime `vendor/piper`), `manifest.webmanifest`, `sw.js`, `offline-assets.json`, `version.json` y `LICENSE` a `public/`. Excluye `assets/piper` (las voces de 63 MB) y `vendor/ws`. Si se define `AJEDREZ_PIPER_VOICE_BASE`, inyecta esa base y `AJEDREZ_PIPER_BUNDLED=true` para que Ajustes permita descargar la voz; si no, inyecta `false`. Si existe `artifacts/android/ajedrez-lite-debug.apk`, lo publica como `/downloads/ajedrez.apk`:

- `assets/piper` contiene dos modelos ONNX de 63 MB. Workers Assets limita cada archivo a 25 MiB, por lo que no se pueden subir tal cual. En la nube se descargan bajo demanda desde `AJEDREZ_PIPER_VOICE_BASE` (por ejemplo, GitHub Pages) y se cachean en el navegador; la app local y la APK full ya los incluyen.
- `vendor/piper` es el runtime que usa esos modelos. Se incluye en el Worker para poder descargar voces; la APK lite lo excluye porque no tiene descarga de packs.
- `vendor/ws` solo lo usa el servidor Node. El Worker usa la API WebSocket nativa de Cloudflare, no el paquete `ws`.

`public/` es un artefacto generado y está en `.gitignore`. No se debe editar a mano.

## 5. Configuración de `wrangler.toml`

```toml
name = "ajedrez-online"
main = "src/index.js"
compatibility_date = "2026-12-14"
compatibility_flags = ["nodejs_compat"]
workers_dev = true

[assets]
directory = "./public"
binding = "ASSETS"
not_found_handling = "single-page-application"
run_worker_first = true

[[durable_objects.bindings]]
name = "LOBBY_HUB"
class_name = "LobbyHubDurableObject"

[[migrations]]
tag = "v1"
new_sqlite_classes = ["LobbyHubDurableObject"]
```

Justificación de cada bloque:

- `name`: nombre del Worker y primer componente de la URL `https://ajedrez-online.<TU_SUBDOMINIO>.workers.dev`.
- `account_id` (opcional): si trabajas con varias cuentas, añádelo en una copia local ignorada o pásalo con `CLOUDFLARE_ACCOUNT_ID`; no lo guardes en la documentación ni en el repositorio.
- `main`: módulo que exporta el Worker y la clase del Durable Object.
- `compatibility_date`: fija el comportamiento del runtime. Al cambiar de fecha hay que revisar los cambios de compatibilidad de Workers.
- `nodejs_compat`: `server/lobbyHub.js` usa `node:crypto` para generar IDs y tokens. Se prefiere esto a duplicar el hub solo por dos funciones.
- `workers_dev = true`: publica una URL `workers.dev`.
- `[assets]`: publica el contenido de `public/` con el binding `ASSETS`; `run_worker_first` hace que el Worker decida primero, y `not_found_handling` devuelve `index.html` para rutas de la SPA.
- `[[durable_objects.bindings]]`: expone el namespace como `env.LOBBY_HUB`.
- `[[migrations]]`: crea la clase SQLite-backed en la primera migración. El tag `v1` no se debe reutilizar para cambios incompatibles; las migraciones nuevas necesitan otro tag.

El Durable Object se llama `LobbyHubDurableObject` y se exporta desde `src/index.js`. El Worker lo instancia con el nombre lógico `global`; todas las salas comparten un único objeto en esta versión. Es suficiente para un hub pequeño y simplifica el enrutado del protocolo existente, que primero crea una sala y solo después conoce el código. Si el tráfico crece, se puede migrar a un Durable Object por sala usando el código como `idFromName`, pero habría que cambiar el handshake o añadir una ruta con el código.

## 6. Cómo funciona el Worker

`src/index.js` tiene tres piezas:

1. **Worker de entrada**: recibe la petición. Si la ruta es `/ws`, obtiene el Durable Object y le pasa la petición. Si es `/api/health` o `/api/server-info`, responde JSON. Para cualquier otra ruta, delega en `env.ASSETS.fetch(request)`.
2. **Adaptador WebSocket**: el runtime de Cloudflare entrega un `WebSocketPair`, no un socket Node. `SocketAdapter` traduce `send`, `close`, `on('message')` y `on('close')` a la interfaz que ya espera `LobbyHub`. Así se reutiliza el hub probado en Node.
3. **Durable Object**: crea el `LobbyHub` una sola vez por instancia con `heartbeat: false`. El heartbeat del servidor Node no se usa porque Cloudflare gestiona los ping/pong de protocolo y el cliente ya envía `ping` JSON cada 18 segundos.

El Durable Object usa `server.accept()` y WebSockets estándar, no la API de hibernación. Esto mantiene el objeto activo mientras hay conexiones y permite usar los `setTimeout` del hub para la transferencia de propiedad y la limpieza de desconectados. La contrapartida es que las salas viven en memoria y se pierden si Cloudflare recicla el objeto cuando no quedan conexiones. Para un juego casual es aceptable; para persistencia habría que guardar el estado en `ctx.storage` y usar alarmas en lugar de timers.

El cliente usa el mismo origen, así que el WebSocket es `wss://<TU_WORKER>.<TU_SUBDOMINIO>.workers.dev/ws` y las APIs son relativas. No hay CORS, cookies ni cuentas.

## 7. Construir y desplegar

Desde la raíz del repositorio:

```powershell
cd deploy/cloudflare
npm run build
npx wrangler deploy
```

O directamente:

```powershell
cd deploy/cloudflare
npm run deploy
```

`npm run deploy` ejecuta `build-offline.mjs`, `build.mjs`, copia los assets (y el APK lite si existe) y publica el Worker. La salida muestra el binding `LOBBY_HUB`, el binding `ASSETS`, la URL y el Version ID. La primera publicación puede tardar unos minutos en emitir el certificado TLS del subdominio `workers.dev`; si el navegador devuelve `ERR_SSL_VERSION_OR_CIPHER_MISMATCH`, espera y vuelve a probar.

Comprobación:

```powershell
Invoke-RestMethod https://ajedrez-online.<TU_SUBDOMINIO>.workers.dev/api/health
Invoke-RestMethod https://ajedrez-online.<TU_SUBDOMINIO>.workers.dev/api/server-info
```

Debe devolver `ok: true`, `online: true` y `secure: true`. Para probar el juego, abre la URL en dos navegadores o en una ventana normal y otra de incógnito, crea una sala y pega el enlace en el segundo. Se probaron movimientos, historial, chat, reconexión y voz con dos sesiones. La misma URL sirve la PWA instalable y, si se ha construido, `/downloads/ajedrez.apk`.

Desarrollo local:

```powershell
cd deploy/cloudflare
npm run dev
```

Esto sirve la app en `http://localhost:8787/` y ejecuta una versión local del Durable Object. No uses `http://localhost:4173/` para probar el Worker: ese puerto es el servidor Node clásico.

## 8. Dominio propio y HTTPS

Para usar un dominio propio, el dominio debe estar en una zona de Cloudflare. En **Workers & Pages → ajedrez-online → Settings → Domains & Routes** se añade una ruta o un custom domain. Un custom domain crea el registro DNS y el certificado; una route requiere una zona y un patrón como `ajedrez.example.com/*`. El Worker seguirá sirviendo `/ws` y los assets en el mismo origen. No hace falta tocar el cliente.

Si se usa Cloudflare Tunnel para exponer el servidor Node local, el túnel proporciona HTTPS y evita abrir puertos, pero no convierte el modo en P2P: sigue habiendo un servidor central y el PC que lo ejecuta debe estar encendido. Es una alternativa útil para pruebas o para un grupo pequeño.

## 9. Límites, costes y comportamiento

En el plan Free:

- Workers tiene límite diario de peticiones y CPU; las peticiones a assets estáticos son gratuitas e ilimitadas.
- Durable Objects tiene un límite diario de peticiones y duración. La documentación oficial indica 100.000 peticiones/día y 13.000 GB-s/día en Free (puede cambiar; consulá la página de precios antes de abrir el hub al público).
- Workers Assets limita cada archivo a 25 MiB y el número total de archivos. El build excluye las voces Piper por eso, pero conserva su runtime.
- El hub usa un único Durable Object global. Si hay muchas salas simultáneas, la duración y la CPU pueden acercarse a los límites; para producción seria conviene un objeto por sala y persistencia.

La URL es pública. Cualquiera que la conozca puede crear una sala; los enlaces de sala llevan un código y un token de sesión, pero no hay autenticación de usuarios. El servidor aplica límites de tamaño, saneado de texto y rate limit de chat. No publiques enlaces de salas privadas en sitios abiertos.

## 10. Qué haría falta en otros servidores

### Servidor Node propio (VPS, PC, Raspberry Pi)

El repo ya incluye `server.mjs`, que sirve la app, `/api/server-info`, `/api/health` y `/ws` con el paquete `ws`. Para un servidor Linux:

```bash
HOST=0.0.0.0 PORT=4173 node server.mjs --no-open
```

Necesita:

- Node.js 18+.
- Abrir el puerto en el firewall o ponerlo detrás de un proxy.
- HTTPS para el micrófono. `server.mjs` acepta `HTTPS_KEY` y `HTTPS_CERT` con rutas a PEM; la alternativa habitual es Nginx o Caddy delante con Let's Encrypt.
- Si hay proxy, reenviar `Upgrade` y `Connection` para `/ws`.
- Un servicio systemd o un contenedor con reinicio automático si se quiere disponibilidad.
- Un TURN (por ejemplo coturn) si la voz debe funcionar en redes restrictivas. Sin TURN, la malla WebRTC puede fallar en NAT simétrico.
- Persistencia si no se acepta perder salas al reiniciar: el hub Node también guarda las salas en memoria.

Ejemplo mínimo de systemd (los valores son orientativos):

```ini
[Unit]
Description=Ajedrez online
After=network-online.target

[Service]
WorkingDirectory=/opt/ajedrez
ExecStart=/usr/bin/node server.mjs --no-open
Environment=HOST=0.0.0.0
Environment=PORT=4173
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Ejemplo de proxy Nginx:

```nginx
location /ws {
    proxy_pass http://127.0.0.1:4173;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 3600s;
}
```

### Plataformas gestionadas con proceso persistente

Render, Railway, Fly.io y similares pueden ejecutar `node server.mjs`, pero hay que comprobar que permiten WebSockets, que no duermen la instancia y que el plan gratuito no tiene límites incompatibles. Un despliegue serverless por peticiones no sirve para el hub Node porque las salas viven en memoria. Si la plataforma escala a varias instancias, cada una tendría salas distintas; haría falta un almacén compartido o afinidad de sesión.

### Cloudflare Tunnel

Un túnel de Cloudflare puede publicar el servidor Node con HTTPS sin abrir puertos. Es la opción más rápida para convertir el servidor local en accesible desde Internet. Sigue siendo un servidor central, no P2P, y necesita mantener el PC y el túnel encendidos. El túnel no sustituye al TURN para la voz.

### P2P real

La IP y el puerto de un navegador no sirven como lobby porque el navegador no escucha conexiones entrantes. WebRTC DataChannel puede conectar dos navegadores, pero necesita señalización y, en muchas redes, TURN. El código actual usa un hub autoritativo precisamente para evitar NAT, desincronización y trampas. Si se quisiera P2P, habría que añadir un servidor de señalización, un fallback de relay y un TURN; el resultado dejaría de ser gratuito y sin mantenimiento en el sentido estricto.

## 11. Diagnóstico rápido

- **`ERR_SSL_VERSION_OR_CIPHER_MISMATCH`**: el certificado del subdominio `workers.dev` aún no está listo. Espera y prueba de nuevo; no es un fallo del Worker.
- **404 en `/`**: `assets.directory` mal apuntado o `public/` no generado. Ejecuta `npm run build`.
- **WebSocket 426**: se está llamando a `/ws` sin `Upgrade: websocket`. Revisa el cliente o el proxy.
- **`Durable Object not found`**: falta el binding o la migración. Revisa `wrangler.toml` y vuelve a desplegar.
- **Cambios que no aparecen**: cada `wrangler deploy` sube una versión nueva; si se sirve desde Pages o un dominio con caché, comprueba la versión y la ruta.
- **Voz no conecta**: comprueba que la página es HTTPS, que el micrófono tiene permiso y que la red no bloquea UDP. Sin TURN no hay garantía.
- **Login del dashboard bloqueado por verificación**: no intentes saltarte Turnstile. Usa OAuth de Wrangler en el navegador normal o un API token creado desde una sesión ya autenticada.
