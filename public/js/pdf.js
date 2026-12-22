// Leitura de nota fiscal em PDF no próprio aparelho (pdf.js sob demanda:
// os arquivos de /vendor só são baixados quando alguém anexa um PDF).
//
// DANFE/NFC-e gerado por sistema tem texto embutido: extraímos o texto e a
// IA lê o texto (mais preciso e barato que foto). PDF escaneado (só imagem)
// é renderizado em páginas e vai pelo caminho de visão, igual à foto.
// A primeira página renderizada vira a prévia/foto da nota em qualquer caso.

import { decodificarQrCanvas, juntarQr } from './qr.js';

export const PDF_MAX_BYTES = 15 * 1024 * 1024;
const MAX_PAGINAS_TEXTO = 10;
const MAX_PAGINAS_IMAGEM = 5;
// Abaixo disso não é camada de texto de verdade (carimbo, rodapé solto):
// melhor renderizar e deixar a IA enxergar a página.
const MIN_CARACTERES_TEXTO = 300;

let pdfjsPromise = null;

function carregarPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('/vendor/pdf.min.mjs?v=2.4.0').then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs?v=2.4.0';
      return pdfjs;
    });
    // Falha de rede não pode travar as próximas tentativas.
    pdfjsPromise.catch(() => {
      pdfjsPromise = null;
    });
  }
  return pdfjsPromise;
}

function erroPdf(erro) {
  const nome = erro?.name || '';
  const mensagem = String(erro?.message || '');
  if (nome === 'PasswordException' || /password|senha/i.test(mensagem)) {
    return new Error(
      'Este PDF está protegido por senha. Remova a senha ou envie uma foto da nota.'
    );
  }
  if (nome === 'InvalidPDFException' || /invalid pdf|corrupt|estrutura/i.test(mensagem)) {
    return new Error('Este arquivo não é um PDF válido ou está corrompido.');
  }
  return new Error('Não foi possível abrir este PDF. Tente outro arquivo ou uma foto da nota.');
}

async function renderizarPagina(pagina, maiorLado) {
  const base = pagina.getViewport({ scale: 1 });
  const escala = Math.min(3, maiorLado / Math.max(base.width, base.height));
  const viewport = pagina.getViewport({ scale: escala });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await pagina.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}

function jpeg(canvas, qualidade = 0.85) {
  let q = qualidade;
  let url = canvas.toDataURL('image/jpeg', q);
  while (url.length > 1_200_000 && q > 0.55) {
    q -= 0.08;
    url = canvas.toDataURL('image/jpeg', q);
  }
  return url;
}

// Reconstrói as linhas na ordem visual (y, depois x): tabela de DANFE sai
// linha a linha em vez de coluna a coluna embaralhada.
function textoDaPagina(conteudo) {
  const itens = (conteudo.items || []).filter((item) => typeof item.str === 'string');
  const linhas = [];
  for (const item of itens) {
    const y = Math.round(item.transform?.[5] || 0);
    let linha = linhas.find((l) => Math.abs(l.y - y) <= 2);
    if (!linha) {
      linha = { y, partes: [] };
      linhas.push(linha);
    }
    linha.partes.push({ x: item.transform?.[4] || 0, texto: item.str });
  }
  linhas.sort((a, b) => b.y - a.y);
  return linhas
    .map((linha) =>
      linha.partes
        .sort((a, b) => a.x - b.x)
        .map((parte) => parte.texto)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean)
    .join('\n');
}

function blobParaDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result || ''));
    leitor.onerror = () => reject(new Error('Não foi possível ler o arquivo PDF.'));
    leitor.readAsDataURL(blob);
  });
}

export function ehPdf(arquivo) {
  return (
    arquivo?.type === 'application/pdf' || /\.pdf$/i.test(String(arquivo?.name || ''))
  );
}

export async function prepararPdf(arquivo) {
  if (!arquivo) throw new Error('Nenhum PDF selecionado.');
  if (arquivo.size > PDF_MAX_BYTES) {
    throw new Error('O PDF é muito grande. Use um arquivo de até 15 MB.');
  }
  if (!arquivo.size) throw new Error('O PDF está vazio.');

  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  const assinatura = String.fromCharCode(...bytes.slice(0, 1024));
  if (!assinatura.includes('%PDF-')) {
    throw new Error('Este arquivo não é um PDF válido ou está corrompido.');
  }

  const pdfjs = await carregarPdfjs().catch(() => {
    throw new Error('Não foi possível carregar o leitor de PDF. Confira a conexão e tente de novo.');
  });

  let documento;
  try {
    documento = await pdfjs
      .getDocument({ data: bytes, isEvalSupported: false, useSystemFonts: true })
      .promise;
  } catch (erro) {
    throw erroPdf(erro);
  }

  try {
    const paginas = documento.numPages;
    if (!paginas) throw new Error('Este PDF não tem páginas.');

    // Texto embutido primeiro (até 10 páginas).
    const textos = [];
    const limiteTexto = Math.min(paginas, MAX_PAGINAS_TEXTO);
    for (let numero = 1; numero <= limiteTexto; numero += 1) {
      const pagina = await documento.getPage(numero);
      try {
        textos.push(textoDaPagina(await pagina.getTextContent()));
      } catch {
        textos.push('');
      } finally {
        pagina.cleanup();
      }
    }
    const texto = textos
      .map((t, indice) => (t ? `--- Página ${indice + 1} ---\n${t}` : ''))
      .filter(Boolean)
      .join('\n\n')
      .trim();
    const temTexto = texto.replace(/\s/g, '').length >= MIN_CARACTERES_TEXTO;

    // Páginas renderizadas servem à prévia, à IA (PDF escaneado) e à
    // decodificação do QR Pix: boleto em PDF costuma ter texto embutido
    // E o Pix só como QR desenhado, então o QR é procurado mesmo quando
    // a leitura vai pelo texto.
    const limiteImagem = Math.min(paginas, MAX_PAGINAS_IMAGEM);
    let previa = '';
    let thumb = '';
    const imagensIA = [];
    const resultadosQr = [];
    for (let numero = 1; numero <= limiteImagem; numero += 1) {
      const pagina = await documento.getPage(numero);
      try {
        const canvas = await renderizarPagina(pagina, 1800);
        if (numero === 1) {
          previa = jpeg(canvas, 0.86);
          thumb = jpeg(await renderizarPagina(pagina, 360), 0.72);
        }
        if (!temTexto) imagensIA.push(numero === 1 ? previa : jpeg(canvas));
        resultadosQr.push(await decodificarQrCanvas(canvas));
        if (resultadosQr.some((r) => r.pix)) break;
      } finally {
        pagina.cleanup();
      }
    }
    const qr = juntarQr(resultadosQr);

    return {
      nome: String(arquivo.name || 'nota.pdf').slice(0, 200),
      paginas,
      tamanho: arquivo.size,
      dataUrl: await blobParaDataUrl(arquivo),
      texto: temTexto ? texto.slice(0, 60000) : '',
      imagensIA,
      previa,
      thumb,
      paginasLidas: temTexto ? limiteTexto : Math.min(paginas, MAX_PAGINAS_IMAGEM),
      qrPix: qr.pix,
      qrPixInvalido: qr.pixInvalido,
    };
  } catch (erro) {
    if (erro instanceof Error && /PDF|páginas/.test(erro.message)) throw erro;
    throw erroPdf(erro);
  } finally {
    documento.destroy().catch(() => {});
  }
}

export function fmtTamanho(bytes) {
  const valor = Number(bytes) || 0;
  if (valor < 1024) return `${valor} B`;
  if (valor < 1024 * 1024) return `${Math.round(valor / 1024)} KB`;
  return `${(valor / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}
