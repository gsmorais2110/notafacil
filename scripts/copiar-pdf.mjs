// Copia o pdf.js (devDependency) para public/vendor no build: o navegador só
// baixa esses arquivos quando alguém anexa um PDF (import dinâmico em
// public/js/pdf.js). Runtime continua Node + pg, sem dependência nova.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const origem = path.join(raiz, 'node_modules', 'pdfjs-dist');
const destino = path.join(raiz, 'public', 'vendor');

fs.mkdirSync(destino, { recursive: true });
for (const nome of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
  fs.copyFileSync(path.join(origem, 'build', nome), path.join(destino, nome));
}
const licenca = path.join(origem, 'LICENSE');
if (fs.existsSync(licenca)) fs.copyFileSync(licenca, path.join(destino, 'LICENSE-pdfjs.txt'));
console.log('pdf.js copiado para public/vendor');
