// Builda o pacote frontend-shared (tsc) e vendora o JS+d.ts compilado
// (lib/) como pacote npm local em <targetDir>/vendor/frontend-shared —
// mesmo padrão do vendor-shared.js do firebase/ (firebase/scripts/vendor-shared.js).
// O app de destino (app/ ou admin/) depende dele via
// "frontend-shared": "file:./vendor/frontend-shared" no package.json e
// importa com specifier de pacote (ex: import { ... } from
// 'frontend-shared/contexts/auth.context'), resolvido pelo symlink que o
// npm install cria em node_modules/frontend-shared — não mexe mais em
// src/. api/ (já é .mjs puro, não precisa compilar) continua copiado como
// está. Rodado via predev/prebuild/predeploy de cada app; roda apenas
// localmente, onde o repositório completo está disponível.

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const targetArg = process.argv[2];

if (!targetArg) {
  console.error('Uso: node vendor-shared.js <targetDir>');
  process.exit(1);
}

const SHARED_ROOT = path.dirname(fileURLToPath(import.meta.url));
const TARGET_ROOT = path.resolve(targetArg);
const LIB_DIR = path.join(SHARED_ROOT, 'lib');
const TARGET_SRC = path.join(TARGET_ROOT, 'src');
const VENDOR_DIR = path.join(TARGET_ROOT, 'vendor', 'frontend-shared');

console.log(`[shared/vendor] Buildando ${SHARED_ROOT}`);
if (!fs.existsSync(path.join(SHARED_ROOT, 'node_modules'))) {
  execSync('npm install', { cwd: SHARED_ROOT, stdio: 'inherit' });
}
execSync('npm run build', { cwd: SHARED_ROOT, stdio: 'inherit' });

// Lista de caminhos relativos (sem extensão) que o build gerou — usada só
// pra limpar, em TARGET_SRC, sobras da geração antiga (que copiava lib/
// direto pra dentro de src/, num mecanismo anterior ao vendor via pacote
// npm). Não tem mais nada sendo escrito em src/ a partir daqui.
function listRelativePathsNoExt(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listRelativePathsNoExt(full));
    } else if (entry.name.endsWith('.js')) {
      results.push(path.relative(LIB_DIR, full).replace(/\.js$/, ''));
    }
  }
  return results;
}

if (fs.existsSync(TARGET_SRC)) {
  console.log(`[shared/vendor] Limpando cópias antigas em ${TARGET_SRC}`);
  for (const relPath of listRelativePathsNoExt(LIB_DIR)) {
    for (const ext of ['.ts', '.tsx', '.js', '.d.ts']) {
      const stale = path.join(TARGET_SRC, `${relPath}${ext}`);
      if (fs.existsSync(stale)) {
        fs.rmSync(stale);
      }
    }
  }
}

console.log(`[shared/vendor] Copiando para ${VENDOR_DIR}`);
fs.rmSync(VENDOR_DIR, { recursive: true, force: true });
fs.mkdirSync(VENDOR_DIR, { recursive: true });
fs.cpSync(LIB_DIR, path.join(VENDOR_DIR, 'lib'), { recursive: true });
fs.copyFileSync(
  path.join(SHARED_ROOT, 'package.json'),
  path.join(VENDOR_DIR, 'package.json'),
);

const API_DIR = path.join(SHARED_ROOT, 'api');
if (fs.existsSync(API_DIR)) {
  fs.cpSync(API_DIR, path.join(TARGET_ROOT, 'api'), { recursive: true });
}

console.log(`[shared/vendor] Sincronizado para ${TARGET_ROOT}`);
