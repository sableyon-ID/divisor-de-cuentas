// Genera el ejecutable DivisorDeCuentas.exe usando la función
// "Single Executable Application" de Node (node --build-sea).
// La app compilada (dist/) queda embebida dentro del .exe.
// Uso: npm run package:exe

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist', 'divisor-de-cuentas', 'browser');
const releaseDir = path.join(root, 'release');
const exeName = process.platform === 'win32' ? 'DivisorDeCuentas.exe' : 'DivisorDeCuentas';

if (!existsSync(path.join(distDir, 'index.html'))) {
  console.error('Falta la app compilada. Ejecuta primero: npm run build');
  process.exit(1);
}

/** Lista recursivamente los archivos de una carpeta (rutas relativas con "/"). */
function listFiles(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(full, base) : [path.relative(base, full).split(path.sep).join('/')];
  });
}

// Cada archivo de la app se registra como "asset" del ejecutable
const assets = Object.fromEntries(listFiles(distDir).map((rel) => [rel, path.join(distDir, rel)]));

mkdirSync(releaseDir, { recursive: true });
const output = path.join(releaseDir, exeName);
rmSync(output, { force: true });

const configPath = path.join(releaseDir, 'sea-config.json');
writeFileSync(
  configPath,
  JSON.stringify(
    {
      main: path.join(root, 'launcher', 'server.cjs'),
      output,
      disableExperimentalSEAWarning: true,
      assets,
    },
    null,
    2,
  ),
);

execFileSync(process.execPath, ['--build-sea', configPath], { stdio: 'inherit' });
rmSync(configPath, { force: true });

console.log(`\nEjecutable creado: ${path.relative(root, output)} (${Object.keys(assets).length} archivos embebidos)`);
