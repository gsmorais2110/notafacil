// Decodificação de QR code no próprio aparelho, para puxar o Pix copia e
// cola do QR desenhado no boleto (a IA de visão não decodifica QR com
// confiabilidade, e o código do QR é exato).
//
// Primeiro tenta o BarcodeDetector nativo (Android Chrome, sem baixar
// nada). Sem ele (iOS Safari), baixa o jsQR de /vendor sob demanda, só
// quando alguém anexa foto/PDF — igual ao pdf.js.

let jsqrPromise = null;

function carregarJsqr() {
  if (!jsqrPromise) {
    jsqrPromise = new Promise((resolve, reject) => {
      if (window.jsQR) {
        resolve(window.jsQR);
        return;
      }
      const script = document.createElement('script');
      script.src = '/vendor/jsqr.min.js?v=2.4.0';
      script.onload = () =>
        window.jsQR ? resolve(window.jsQR) : reject(new Error('jsQR não carregou.'));
      script.onerror = () => reject(new Error('Não foi possível carregar o leitor de QR.'));
      document.head.appendChild(script);
    });
    jsqrPromise.catch(() => {
      jsqrPromise = null;
    });
  }
  return jsqrPromise;
}

// --- Validação do Pix (mesma regra do servidor, src/codigo-pagamento.mjs) ---

function crc16Pix(texto) {
  let crc = 0xffff;
  for (let i = 0; i < texto.length; i++) {
    crc ^= texto.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function camposEmv(texto) {
  const campos = new Map();
  let pos = 0;
  while (pos < texto.length) {
    if (pos + 4 > texto.length) return null;
    const id = texto.slice(pos, pos + 2);
    const tamanho = Number(texto.slice(pos + 2, pos + 4));
    if (!/^\d{2}$/.test(id) || !Number.isInteger(tamanho)) return null;
    const fim = pos + 4 + tamanho;
    if (fim > texto.length) return null;
    campos.set(id, texto.slice(pos + 4, fim));
    pos = fim;
  }
  return pos === texto.length ? campos : null;
}

export function validarPix(codigo) {
  const bruto = String(codigo ?? '').trim();
  if (!bruto.startsWith('000201')) return { valido: false, pix: false, codigo: '' };
  if (bruto.length < 40 || bruto.length > 600) return { valido: false, pix: true, codigo: '' };
  const campos = camposEmv(bruto);
  if (!campos) return { valido: false, pix: true, codigo: '' };
  const conta = camposEmv(campos.get('26') || '');
  if (String(conta?.get('00') || '').toLowerCase() !== 'br.gov.bcb.pix') {
    return { valido: false, pix: true, codigo: '' };
  }
  const crc = campos.get('63') || '';
  if (!/^[0-9A-Fa-f]{4}$/.test(crc) || !bruto.endsWith(crc)) {
    return { valido: false, pix: true, codigo: '' };
  }
  if (crc16Pix(bruto.slice(0, -4)) !== crc.toUpperCase()) {
    return { valido: false, pix: true, codigo: '' };
  }
  return { valido: true, pix: true, codigo: bruto };
}

// Classifica o texto de um QR: Pix válido, Pix inválido (avisar) ou outro
// QR qualquer (ignorar sem erro).
export function classificarQr(texto) {
  const pix = validarPix(texto);
  if (pix.valido) return { tipo: 'pix', codigo: pix.codigo };
  if (pix.pix) return { tipo: 'pix-invalido', codigo: String(texto || '').trim() };
  return { tipo: 'outro', codigo: '' };
}

// --- Decodificação ---

async function decodificarNativo(fonte) {
  if (!('BarcodeDetector' in window)) return null;
  try {
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    const achados = await detector.detect(fonte);
    const textos = (achados || []).map((a) => a.rawValue).filter(Boolean);
    return textos.length ? textos : null;
  } catch {
    return null;
  }
}

function canvasReduzido(origem, maiorLado) {
  const escala = Math.min(1, maiorLado / Math.max(origem.width, origem.height));
  if (escala >= 1) return origem;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(origem.width * escala));
  canvas.height = Math.max(1, Math.round(origem.height * escala));
  canvas.getContext('2d').drawImage(origem, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function recorte(origem, x, y, largura, altura, escala = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(largura * escala));
  canvas.height = Math.max(1, Math.round(altura * escala));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(origem, x, y, largura, altura, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function decodificarJsqr(canvas) {
  const jsQR = await carregarJsqr().catch(() => null);
  if (!jsQR) return null;
  const tentar = (alvo) => {
    try {
      const ctx = alvo.getContext('2d', { willReadFrequently: true });
      const dados = ctx.getImageData(0, 0, alvo.width, alvo.height);
      const achado = jsQR(dados.data, alvo.width, alvo.height, {
        inversionAttempts: 'attemptBoth',
      });
      return achado?.data || null;
    } catch {
      return null;
    }
  };

  // Página inteira primeiro; QR pequeno em foto de boleto A4 costuma
  // precisar de recorte ampliado. Quadrantes com sobreposição cobrem o
  // QR em qualquer canto sem custar uma varredura infinita.
  const inteiro = tentar(canvasReduzido(canvas, 1800));
  if (inteiro) return [inteiro];
  const metadeL = canvas.width / 2;
  const metadeA = canvas.height / 2;
  const sobre = 0.18;
  for (const [x, y] of [
    [0, 0],
    [metadeL * (1 - sobre), 0],
    [0, metadeA * (1 - sobre)],
    [metadeL * (1 - sobre), metadeA * (1 - sobre)],
  ]) {
    const parte = recorte(
      canvas,
      x,
      y,
      Math.min(canvas.width - x, metadeL * (1 + sobre)),
      Math.min(canvas.height - y, metadeA * (1 + sobre)),
      1.6
    );
    const achado = tentar(canvasReduzido(parte, 1600));
    if (achado) return [achado];
  }
  return null;
}

// Decodifica QRs de um canvas. Devolve { pix, pixInvalido, outros }:
// pix = código válido pronto pra salvar; pixInvalido = QR com cara de Pix
// que não passou no CRC (avisar, não salvar); outros = QRs ignorados.
export async function decodificarQrCanvas(canvas) {
  const vazio = { pix: '', pixInvalido: '', outros: 0 };
  if (!canvas?.width || !canvas?.height) return vazio;
  const textos = (await decodificarNativo(canvas)) || (await decodificarJsqr(canvas)) || [];
  const resultado = { ...vazio };
  for (const texto of textos) {
    const classe = classificarQr(texto);
    if (classe.tipo === 'pix' && !resultado.pix) resultado.pix = classe.codigo;
    else if (classe.tipo === 'pix-invalido' && !resultado.pixInvalido) {
      resultado.pixInvalido = classe.codigo;
    } else if (classe.tipo === 'outro') resultado.outros += 1;
  }
  return resultado;
}

async function bitmapDeArquivo(arquivo) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
    } catch {
      // tenta pelo elemento img abaixo
    }
  }
  const url = URL.createObjectURL(arquivo);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Formato de imagem não suportado.'));
      img.src = url;
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
}

// Foto anexada (câmera/galeria): desenha em até 2400px e decodifica.
export async function decodificarQrArquivo(arquivo) {
  const vazio = { pix: '', pixInvalido: '', outros: 0 };
  if (!arquivo) return vazio;
  try {
    const bitmap = await bitmapDeArquivo(arquivo);
    try {
      const largura = bitmap.width || bitmap.naturalWidth;
      const altura = bitmap.height || bitmap.naturalHeight;
      const escala = Math.min(1, 2400 / Math.max(largura, altura));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(largura * escala));
      canvas.height = Math.max(1, Math.round(altura * escala));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return await decodificarQrCanvas(canvas);
    } finally {
      if (typeof bitmap.close === 'function') bitmap.close();
    }
  } catch {
    return vazio;
  }
}

// Junta resultados de várias páginas/fotos: primeiro Pix válido vence.
export function juntarQr(resultados) {
  const junto = { pix: '', pixInvalido: '', outros: 0 };
  for (const r of resultados || []) {
    if (!r) continue;
    if (!junto.pix && r.pix) junto.pix = r.pix;
    if (!junto.pixInvalido && r.pixInvalido) junto.pixInvalido = r.pixInvalido;
    junto.outros += r.outros || 0;
  }
  return junto;
}
