# Ajedrez online en Cloudflare

La guía completa, con la justificación de cada paso, límites, diagnóstico y alternativas en otros servidores, está en [`docs/CLOUDFLARE.md`](../../docs/CLOUDFLARE.md). Este archivo es el resumen operativo del directorio.

Este directorio despliega la aplicación y el hub de salas en un único Worker:

- El Worker sirve la aplicación estática desde `public/`.
- `/ws` se enruta a un Durable Object que mantiene las salas, los asientos, el estado autoritativo de `chess.js`, el chat y la señalización de voz.
- `/api/health` y `/api/server-info` los sirve el propio Worker.
- El cliente usa el mismo origen, así que no hay CORS ni una URL de hub separada.

## Requisitos

- Cuenta de Cloudflare con Workers y Durable Objects habilitados.
- Node.js 18 o superior.
- Wrangler autenticado:

```powershell
npx wrangler login
```

La cuenta, el subdominio y la URL concretos son datos privados de despliegue y no deben añadirse a este README; usa un archivo local ignorado o variables de CI.

La sesión OAuth queda guardada por Wrangler en el equipo. No hace falta crear una API key para trabajar desde ese equipo; para CI se puede usar `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` como secretos, nunca en el repositorio.

## Desarrollo local

```powershell
cd deploy/cloudflare
npm run dev
```

Abre `http://localhost:8787/`. El servidor local de `server.mjs` no es necesario para probar el Worker.

## Despliegue

```powershell
cd deploy/cloudflare
npm run deploy
```

Wrangler publica el Worker `ajedrez-online` en la cuenta autenticada y muestra la URL resultante, con el formato `https://ajedrez-online.<TU_SUBDOMINIO>.workers.dev/`. Esa URL sirve la app y el WebSocket `/ws` en el mismo origen. Comprobación rápida:

```powershell
Invoke-RestMethod https://ajedrez-online.<TU_SUBDOMINIO>.workers.dev/api/health
```

## Configuración

- `wrangler.toml`: nombre, assets, binding `LOBBY_HUB` y migración SQLite del Durable Object.
- `src/index.js`: Worker, adaptador WebSocket y Durable Object.
- `build.mjs`: copia la app a `public/` (incluye PWA y runtime de Piper), excluye `assets/piper` y `vendor/ws`, inyecta la configuración y publica `artifacts/android/ajedrez-lite-debug.apk` como `/downloads/ajedrez.apk` si existe. Para habilitar la descarga de voces define `AJEDREZ_PIPER_VOICE_BASE` al desplegar.

El bundle de Cloudflare excluye las voces Piper porque sus modelos ONNX superan el límite de 25 MiB por archivo de Workers Assets; conserva el runtime para descargarlas desde `AJEDREZ_PIPER_VOICE_BASE` y cachearlas sin conexión. La app local y la APK full ya las incluyen. La PWA instalable y el APK lite se sirven desde el mismo Worker.

## Notas

- Es un hub autoritativo, no P2P. Los clientes no aplican movimientos localmente: el Durable Object valida y difunde el estado.
- Aunque la cuenta sea de Cloudflare Pages, el hub necesita un Worker con Durable Object: Pages sirve archivos estáticos, pero no mantiene WebSockets con estado. Por eso el Worker sirve también los assets en el mismo origen.
- Las salas viven en memoria del Durable Object y se pierden si Cloudflare recicla el objeto sin conexiones. Es suficiente para partidas casuales; para persistencia haría falta guardar el estado en el almacenamiento SQLite del Durable Object.
- La voz usa WebRTC entre navegadores y señalización por `/ws`. No incluye TURN; en redes restrictivas puede no conectar.
- No hay cuentas: el enlace y el token de sala son la credencial. No publiques enlaces de salas privadas.
- La guía de APK, PWA, voces opcionales y app de PC está en [`docs/APK.md`](../../docs/APK.md).
- El plan gratuito de Workers/Durable Objects tiene cuotas diarias. Para uso intensivo, revisa la facturación antes de abrir el hub al público.
