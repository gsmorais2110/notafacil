// Copia pdf.js e jsQR (devDependencies) para public/vendor no build: o
// navegador só baixa esses arquivos quando alguém anexa um PDF ou uma foto
// com QR para decodificar (import/script dinâmico). Runtime continua
// Node + pg, sem dependência nova.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const destino = path.join(raiz, 'public', 'vendor');
fs.mkdirSync(destino, { recursive: true });

const pdfjs = path.join(raiz, 'node_modules', 'pdfjs-dist');
for (const nome of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
  fs.copyFileSync(path.join(pdfjs, 'build', nome), path.join(destino, nome));
}
const licencaPdf = path.join(pdfjs, 'LICENSE');
if (fs.existsSync(licencaPdf)) {
  fs.copyFileSync(licencaPdf, path.join(destino, 'LICENSE-pdfjs.txt'));
}

// jsQR decodifica o QR Pix do boleto no aparelho quando o navegador não
// tem BarcodeDetector nativo (iOS Safari).
const jsqr = path.join(raiz, 'node_modules', 'jsqr');
fs.copyFileSync(path.join(jsqr, 'dist', 'jsQR.js'), path.join(destino, 'jsqr.min.js'));
for (const nome of ['LICENSE', 'LICENSE.md']) {
  const licenca = path.join(jsqr, nome);
  if (fs.existsSync(licenca)) {
    fs.copyFileSync(licenca, path.join(destino, 'LICENSE-jsqr.txt'));
    break;
  }
}
console.log('pdf.js e jsQR copiados para public/vendor');
