// Gera os ícones PNG do PWA a partir do mesmo desenho do favicon.svg
// (cupom branco sobre verde #155e43), sem dependência nova: rasteriza por
// distância assinada com antialiasing e codifica PNG com zlib do Node.
// Os PNGs são artefatos de build (public/icons/, fora do git) — o deploy
// compila no Docker e copia public/ para o runtime.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DESTINO = path.join(RAIZ, 'public', 'icons');

const VERDE = [0x15, 0x5e, 0x43];
const PAPEL = [0xff, 0xfd, 0xf7];

// Contorno do cupom no viewBox 64 do favicon.svg.
const CUPOM = [
  [20, 12], [24, 14], [28, 12], [32, 14], [36, 12], [40, 14], [44, 12],
  [44, 52], [40, 50], [36, 52], [32, 50], [28, 52], [24, 50], [20, 52],
];
const LINHAS = [
  [26, 24, 38, 24],
  [26, 31, 38, 31],
  [26, 38, 34, 38],
];
const TRACO = 3.2; // stroke-width do favicon

function distanciaSegmento(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Distância ao retângulo arredondado centrado (negativa dentro).
function distanciaRetangulo(px, py, meiaLargura, meiaAltura, raio) {
  const qx = Math.abs(px) - (meiaLargura - raio);
  const qy = Math.abs(py) - (meiaAltura - raio);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - raio;
}

const cobertura = (distancia, pixel) => Math.max(0, Math.min(1, 0.5 - distancia / pixel));

// modo: 'any' (cantos arredondados, transparente fora),
//       'maskable' (fundo cheio, cupom dentro da zona segura),
//       'apple' (fundo cheio — o iOS arredonda por conta própria)
function desenhar(tamanho, modo) {
  const dados = Buffer.alloc(tamanho * tamanho * 4);
  const escalaCupom = modo === 'maskable' ? 0.72 : modo === 'apple' ? 0.94 : 1;
  const pixel = 64 / tamanho; // tamanho de 1px em unidades do viewBox

  for (let y = 0; y < tamanho; y++) {
    for (let x = 0; x < tamanho; x++) {
      // Ponto no viewBox 64, centrado em (32,32) para escalar o cupom.
      const vx = ((x + 0.5) / tamanho) * 64;
      const vy = ((y + 0.5) / tamanho) * 64;

      let alfaFundo;
      if (modo === 'any') {
        alfaFundo = cobertura(distanciaRetangulo(vx - 32, vy - 32, 32, 32, 14), pixel);
      } else {
        alfaFundo = 1;
      }

      const cx = 32 + (vx - 32) / escalaCupom;
      const cy = 32 + (vy - 32) / escalaCupom;
      let distanciaTraco = Infinity;
      for (let i = 0; i < CUPOM.length; i++) {
        distanciaTraco = Math.min(
          distanciaTraco,
          distanciaSegmento(cx, cy, CUPOM[i], CUPOM[(i + 1) % CUPOM.length])
        );
      }
      for (const [ax, ay, bx, by] of LINHAS) {
        distanciaTraco = Math.min(distanciaTraco, distanciaSegmento(cx, cy, [ax, ay], [bx, by]));
      }
      const alfaCupom = cobertura(distanciaTraco - TRACO / 2, pixel / escalaCupom) * alfaFundo;

      const i = (y * tamanho + x) * 4;
      for (let c = 0; c < 3; c++) {
        dados[i + c] = Math.round(VERDE[c] * (1 - alfaCupom) + PAPEL[c] * alfaCupom);
      }
      dados[i + 3] = Math.round(alfaFundo * 255);
    }
  }
  return dados;
}


// Variante "escanear": câmera branca sobre o mesmo verde, para o atalho
// Escanear nota (Android) e o segundo ícone da Tela de Início (iOS).
function desenharCamera(tamanho, modo) {
  const dados = Buffer.alloc(tamanho * tamanho * 4);
  const escala = modo === 'apple' ? 0.94 : 1;
  const pixel = 64 / tamanho;
  const topo = [[23, 25], [26.5, 18], [37.5, 18], [41, 25]];
  for (let y = 0; y < tamanho; y++) {
    for (let x = 0; x < tamanho; x++) {
      const vx = ((x + 0.5) / tamanho) * 64;
      const vy = ((y + 0.5) / tamanho) * 64;
      const alfaFundo =
        modo === 'any'
          ? cobertura(distanciaRetangulo(vx - 32, vy - 32, 32, 32, 14), pixel)
          : 1;
      const cx = 32 + (vx - 32) / escala;
      const cy = 32 + (vy - 32) / escala;
      let distancia = Math.abs(distanciaRetangulo(cx - 32, cy - 36, 17, 12, 4));
      for (let i = 0; i < topo.length - 1; i++) {
        distancia = Math.min(distancia, distanciaSegmento(cx, cy, topo[i], topo[i + 1]));
      }
      distancia = Math.min(distancia, Math.abs(Math.hypot(cx - 32, cy - 36) - 6.5));
      const alfaCamera = cobertura(distancia - TRACO / 2, pixel / escala) * alfaFundo;
      const i = (y * tamanho + x) * 4;
      for (let c = 0; c < 3; c++) {
        dados[i + c] = Math.round(VERDE[c] * (1 - alfaCamera) + PAPEL[c] * alfaCamera);
      }
      dados[i + 3] = Math.round(alfaFundo * 255);
    }
  }
  return dados;
}

const TABELA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = TABELA_CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function bloco(tipo, dados) {
  const cabecalho = Buffer.alloc(8);
  cabecalho.writeUInt32BE(dados.length, 0);
  cabecalho.write(tipo, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([cabecalho.subarray(4), dados])), 0);
  return Buffer.concat([cabecalho, dados, crc]);
}

function codificarPng(tamanho, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(tamanho, 0);
  ihdr.writeUInt32BE(tamanho, 4);
  ihdr[8] = 8; // bits por canal
  ihdr[9] = 6; // RGBA
  const bruto = Buffer.alloc(tamanho * (tamanho * 4 + 1));
  for (let y = 0; y < tamanho; y++) {
    rgba.copy(bruto, y * (tamanho * 4 + 1) + 1, y * tamanho * 4, (y + 1) * tamanho * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco('IHDR', ihdr),
    bloco('IDAT', deflateSync(bruto, { level: 9 })),
    bloco('IEND', Buffer.alloc(0)),
  ]);
}

const ICONES = [
  ['icone-192.png', 192, 'any', desenhar],
  ['icone-512.png', 512, 'any', desenhar],
  ['icone-maskable-512.png', 512, 'maskable', desenhar],
  ['apple-touch-icon.png', 180, 'apple', desenhar],
  ['icone-escanear-192.png', 192, 'any', desenharCamera],
  ['icone-escanear-512.png', 512, 'any', desenharCamera],
  ['apple-touch-escanear.png', 180, 'apple', desenharCamera],
];

mkdirSync(DESTINO, { recursive: true });
for (const [nome, tamanho, modo, desenharIcone] of ICONES) {
  const png = codificarPng(tamanho, desenharIcone(tamanho, modo));
  writeFileSync(path.join(DESTINO, nome), png);
  console.log(`ícone ${nome} (${tamanho}x${tamanho}, ${modo}) — ${png.length} bytes`);
}
