// Lanzador de Divisor de Cuentas.
// Levanta un servidor local que sirve la app compilada y abre el navegador.
// Funciona de dos formas:
//  - Dentro del ejecutable (.exe): los archivos de la app vienen embebidos.
//  - Con Node directamente (node launcher/server.cjs): lee desde dist/.

const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const { exec } = require('node:child_process');

// Puerto fijo: el localStorage depende del origen (host + puerto),
// así los datos guardados se mantienen entre ejecuciones.
const HOST = '127.0.0.1';
const PORT = 4321;
const APP_URL = `http://localhost:${PORT}/`;

let sea = null;
try {
  sea = require('node:sea');
} catch {
  // Versión de Node sin soporte de ejecutables: se usa la carpeta dist/
}
const isExecutable = Boolean(sea && sea.isSea());
const DIST_DIR = path.join(__dirname, '..', 'dist', 'divisor-de-cuentas', 'browser');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/** Lee un archivo de la app (desde el .exe o desde dist/). Devuelve null si no existe. */
function readAsset(relativePath) {
  if (isExecutable) {
    try {
      return Buffer.from(sea.getRawAsset(relativePath));
    } catch {
      return null;
    }
  }
  const filePath = path.join(DIST_DIR, relativePath);
  // Evita salir de la carpeta dist/ con rutas tipo "../"
  if (!filePath.startsWith(DIST_DIR)) return null;
  try {
    return fs.readFileSync(filePath);
  } catch {
    return null;
  }
}

function handleRequest(req, res) {
  let relativePath;
  try {
    relativePath = decodeURIComponent(new URL(req.url, APP_URL).pathname).replace(/^\/+/, '');
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (relativePath === '') relativePath = 'index.html';

  let content = readAsset(relativePath);
  // Rutas sin extensión se resuelven a index.html (útil si se agrega routing más adelante)
  if (!content && !path.extname(relativePath)) {
    relativePath = 'index.html';
    content = readAsset(relativePath);
  }

  if (!content) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No encontrado');
    return;
  }

  const type = MIME_TYPES[path.extname(relativePath).toLowerCase()] ?? 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(content);
}

function openBrowser() {
  const command =
    process.platform === 'win32'
      ? `start "" "${APP_URL}"`
      : process.platform === 'darwin'
        ? `open "${APP_URL}"`
        : `xdg-open "${APP_URL}"`;
  exec(command);
}

/** Mantiene la ventana abierta para que se pueda leer un error antes de cerrar. */
function waitAndExit(code) {
  console.log('\nPresiona Enter para cerrar...');
  process.stdin.resume();
  process.stdin.once('data', () => process.exit(code));
}

const server = http.createServer(handleRequest);

server.on('error', async (error) => {
  if (error.code === 'EADDRINUSE') {
    // Probablemente ya hay otra ventana del divisor abierta: solo se abre el navegador
    try {
      const response = await fetch(APP_URL);
      if ((await response.text()).includes('<app-root')) {
        console.log('Divisor de Cuentas ya está corriendo. Abriendo el navegador...');
        openBrowser();
        setTimeout(() => process.exit(0), 1500);
        return;
      }
    } catch {
      // El puerto lo usa otra aplicación
    }
    console.error(`El puerto ${PORT} está ocupado por otra aplicación.`);
  } else {
    console.error('No se pudo iniciar el servidor:', error.message);
  }
  waitAndExit(1);
});

if (!isExecutable && !fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  console.error('No se encontró la app compilada. Ejecuta primero: npm run build');
  waitAndExit(1);
} else {
  server.listen(PORT, HOST, () => {
    console.log('==============================================');
    console.log('  Divisor de Cuentas');
    console.log(`  Abierto en: ${APP_URL}`);
    console.log('  Cierra esta ventana para detener la app.');
    console.log('==============================================');
    openBrowser();
  });
}
