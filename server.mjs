/**
 * @file server.mjs
 * @summary Servidor Node: archivos estáticos, API de red, HTTPS opcional y WebSocket de salas.
 * @requires Node 18+, vendor/ws y archivos del proyecto.
 * @usedBy iniciar.cmd y usuarios que ejecutan npm start.
 * @see docs/REFERENCIA_CODIGO.md
 */

import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { networkInterfaces } from 'node:os';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from './vendor/ws/wrapper.mjs';
import { LobbyHub } from './server/lobbyHub.js';
import { handleLocalStreamRequest } from './server/streamRelay.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const args = new Set(process.argv.slice(2));
const shouldOpen = !args.has('--no-open');
const startPort = Number(process.env.PORT ?? 4173);
const host = process.env.HOST ?? '0.0.0.0';
const httpsKey = process.env.HTTPS_KEY;
const httpsCert = process.env.HTTPS_CERT;
const secure = Boolean(httpsKey && httpsCert);
const protocol = secure ? 'https' : 'http';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.pgn': 'application/x-chess-pgn; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function serverInfo() {
  const urls = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        urls.push(`${protocol}://${entry.address}:${currentPort}/`);
      }
    }
  }
  return {
    online: true,
    protocol,
    port: currentPort,
    secure,
    origin: `${protocol}://localhost:${currentPort}`,
    lanUrls: urls,
  };
}

const requestHandler = async (request, response) => {
  try {
    const url = new URL(request.url ?? '/', 'http://localhost');
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/api/server-info') {
      const body = JSON.stringify(serverInfo());
      response.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      response.end(body);
      return;
    }
    if (pathname === '/api/health') {
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ ok: true, online: true }));
      return;
    }
    if (pathname.startsWith('/api/stream/')) {
      await handleLocalStreamRequest(request, response, url);
      return;
    }
    if (pathname === '/') pathname = '/index.html';
    const filePath = resolve(root, `.${pathname}`);
    if (!filePath.startsWith(resolve(root) + sep) && filePath !== resolve(root)) {
      response.writeHead(403);
      response.end('Acceso denegado');
      return;
    }
    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Archivo no encontrado');
      return;
    }
    const stats = statSync(filePath);
    const type = MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
    response.writeHead(200, {
      'Content-Type': type,
      'Content-Length': stats.size,
      'Cache-Control': 'no-cache',
    });
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    createReadStream(filePath).pipe(response);
  } catch (error) {
    console.error(error);
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Error interno del servidor');
  }
};

const server = secure
  ? createHttpsServer({ key: readFileSync(httpsKey), cert: readFileSync(httpsCert) }, requestHandler)
  : createServer(requestHandler);

const webSocketServer = new WebSocketServer({ server, path: '/ws', maxPayload: 65536 });
webSocketServer.on('error', (error) => console.error('WebSocket:', error));
const lobbyHub = new LobbyHub(webSocketServer);

let currentPort = startPort;

function listen(port, attemptsLeft = 8) {
  currentPort = port;
  server.once('error', (error) => {
    if (error.code === 'EADDRINUSE' && attemptsLeft > 0) {
      listen(port + 1, attemptsLeft - 1);
    } else {
      console.error(error);
      process.exit(1);
    }
  });
  server.listen(port, host, () => {
    const address = server.address();
    currentPort = address.port;
    const localUrl = `${protocol}://localhost:${address.port}/`;
    const info = serverInfo();
    console.log('');
    console.log('  Ajedrez está en marcha');
    console.log(`  ${localUrl}`);
    if (info.lanUrls.length) {
      console.log(`  En la red local: ${info.lanUrls.join('  ')}`);
    }
    console.log('');
    console.log('  Salas online y voz WebRTC activadas. Para usar el micrófono desde otro dispositivo necesitas HTTPS.');
    console.log('  No expongas el servidor a Internet sin autenticación y sin revisar las reglas de tu red.');
    console.log('  Pulsa Ctrl+C para detener el servidor.');
    console.log('');
    if (shouldOpen) openBrowser(localUrl);
  });
}

function openBrowser(url) {
  const platform = process.platform;
  try {
    if (platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else if (platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    console.log('Abre la dirección anterior en tu navegador.');
  }
}

listen(startPort);
