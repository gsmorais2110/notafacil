import {
  abrirZoom,
  aiConfigurada,
  api,
  causaCodigoInvalido,
  dataValidaISO,
  esc,
  fmtData,
  hojeISO,
  icon,
  marcarInvalido,
  movimentoReduzido,
  toast,
  tremer,
} from '../comum.js';
import { estado } from '../estado.js';
import { consumirFotoPendente, guardarAvisoContas } from '../foto-pendente.js';
import { decodificarQrArquivo } from '../qr.js';
import { ehPdf, fmtTamanho, prepararPdf } from '../pdf.js';
import {
  atualizarTotaisItens,
  coletarFormulario,
  formularioHtml,
  ligarFormulario,
} from './editor-form.js';

let editor = null;
let timerStatus = null;

function notaVazia() {
  return {
    tipo_documento: 'NFC-e',
    emitente_nome: '',
    emitente_cnpj: '',
    numero: '',
    serie: '',
    chave_acesso: '',
    data_emissao: hojeISO(),
    valor_total: 0,
    forma_pagamento: '',
    categoria: '',
    observacoes: '',
    codigo_pagamento: '',
    itens: [],
    tributos: { icms: 0, ipi: 0, pis: 0, cofins: 0, iss: 0, total: 0 },
    alertas: [],
    // Nota nova nasce não conferida: o Salvar só libera após o check em
    // "Dados conferidos" (inclusive no preenchimento manual, sem IA).
    conferida: false,
  };
}

function pararStatus() {
  if (timerStatus) {
    clearInterval(timerStatus);
    timerStatus = null;
  }
}

let analiseInicio = 0;
let controleAnalise = null;

function iniciarStatus() {
  const textos = [
    'Lendo a nota…',
    'Identificando produtos…',
    'Conferindo valores e tributos…',
    'Organizando os dados…',
  ];
  analiseInicio = Date.now();
  pararStatus();
  timerStatus = setInterval(() => {
    const segundos = Math.floor((Date.now() - analiseInicio) / 1000);
    const indice = Math.min(textos.length - 1, Math.floor(segundos / 4));
    const alvo = document.querySelector('[data-status-analise]');
    if (alvo) {
      alvo.textContent =
        segundos >= 12
          ? `${textos[indice]} (${segundos}s — a IA está demorando, pode cancelar e tentar de novo)`
          : `${textos[indice]} (${segundos}s)`;
    }
    // Sem porcentagem inventada: a barra do botão e a da foto são
    // indeterminadas (faixa deslizando); o tempo decorrido acima é real.
  }, 500);
}

function statusAtual() {
  return document.querySelector('[data-status-analise]')?.textContent || 'Lendo a nota…';
}

// O Salvar só fica disponível com "Dados conferidos" marcado e fora de
// análise/salvamento. O checkbox é a fonte da verdade enquanto a tela vive;
// editor.nota.conferida guarda o estado entre re-renderizações.
function salvarIndisponivel() {
  return Boolean(editor?.analisando || editor?.salvando || !editor?.nota?.conferida);
}

function dicaSalvar() {
  if (editor?.analisando) return 'A IA está lendo a nota…';
  if (editor?.salvando) return 'Salvando…';
  if (!editor?.nota?.conferida) return 'Marque Dados conferidos para salvar.';
  return editor.id ? `Editando a nota #${editor.id}` : 'Dados conferidos. Pode salvar.';
}

function atualizarSalvar(main) {
  if (!editor) return;
  const caixa = main.querySelector('[data-conferida]');
  if (caixa) editor.nota.conferida = caixa.checked;
  const botao = main.querySelector('[data-salvar]');
  if (botao && !editor.salvando) {
    // Bloqueado por Dados conferidos continua clicável só pra responder:
    // treme na caixa e diz a causa, sem salvar (padrão do esgotado).
    // Analisando/salvando trava de verdade contra toque duplo.
    botao.disabled = Boolean(editor.analisando);
    botao.setAttribute('aria-disabled', String(salvarIndisponivel()));
  }
  const dica = main.querySelector('[data-dica-salvar]');
  if (dica) dica.textContent = dicaSalvar();
}

async function blobParaDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result || ''));
    leitor.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    leitor.readAsDataURL(blob);
  });
}

async function carregarBitmap(arquivo) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
    } catch {
      // alguns navegadores não aceitam a opção; tenta pelo elemento img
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

function redimensionar(bitmap, maiorLado) {
  const larguraOriginal = bitmap.width || bitmap.naturalWidth;
  const alturaOriginal = bitmap.height || bitmap.naturalHeight;
  const escala = Math.min(1, maiorLado / Math.max(larguraOriginal, alturaOriginal));
  const largura = Math.max(1, Math.round(larguraOriginal * escala));
  const altura = Math.max(1, Math.round(alturaOriginal * escala));

  const canvas = document.createElement('canvas');
  canvas.width = largura;
  canvas.height = altura;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, largura, altura);
  ctx.drawImage(bitmap, 0, 0, largura, altura);
  return canvas;
}

export async function prepararImagem(arquivo) {
  if (!arquivo) throw new Error('Nenhuma imagem selecionada.');
  if (arquivo.size > 30 * 1024 * 1024) {
    throw new Error('A imagem é muito grande. Use uma foto de até 30 MB.');
  }

  const bitmap = await carregarBitmap(arquivo);
  try {
    const grande = redimensionar(bitmap, 1800);
    const media = redimensionar(bitmap, 1800);
    const pequena = redimensionar(bitmap, 360);
    return {
      grande: grande.toDataURL('image/jpeg', 0.86),
      ia: jpegParaIA(media),
      pequena: pequena.toDataURL('image/jpeg', 0.72),
    };
  } finally {
    if (typeof bitmap.close === 'function') bitmap.close();
  }
}

// Foto para a IA: 1800 px — cupom longo a 1280 px encolhe a largura e a
// fonte miúda some (medido: mesmo tempo/tokens na Groq, leitura melhor).
// Se o JPEG ficar pesado, baixa a qualidade em degraus até caber.
function jpegParaIA(canvas) {
  let qualidade = 0.85;
  let url = canvas.toDataURL('image/jpeg', qualidade);
  while (url.length > 1_200_000 && qualidade > 0.55) {
    qualidade -= 0.08;
    url = canvas.toDataURL('image/jpeg', qualidade);
  }
  return url;
}

async function reduzirParaIA(imagem, maiorLado = 1800) {
  try {
    const blob = await (await fetch(imagem)).blob();
    const bitmap = await carregarBitmap(blob);
    try {
      return jpegParaIA(redimensionar(bitmap, maiorLado));
    } finally {
      if (typeof bitmap.close === 'function') bitmap.close();
    }
  } catch {
    return imagem;
  }
}

async function imagemParaDataUrl(url) {
  const resposta = await fetch(url);
  if (!resposta.ok) throw new Error('Não foi possível carregar a foto da nota.');
  return blobParaDataUrl(await resposta.blob());
}

function paginaUpload() {
  return `
    <div class="pagina">
      <a class="cabecalho-voltar" href="#/inicio">${icon('voltar', 17)} Voltar</a>
      <div class="cabecalho-pagina">
        <div>
          <h1>Nova nota</h1>
          <p class="subtitulo">Primeiro, a foto ou o PDF. Depois você confere os dados.</p>
        </div>
      </div>

      <div class="upload-card" data-dropzone>
        <span class="upload-icone">${icon('camera', 31)}</span>
        <h2>Fotografe ou envie a nota</h2>
        <p>Enquadre o cupom inteiro, com o valor total e os tributos visíveis. A foto ou o PDF fica guardado junto com os dados.</p>
        <div class="upload-acoes">
          <label class="btn btn-primario btn-anexar" data-camera><input class="input-arquivo" type="file" accept="image/*" capture="environment" data-input-camera aria-label="Tirar foto" />${icon('camera', 19)} Tirar foto</label>
          <label class="btn btn-secundario btn-anexar" data-galeria><input class="input-arquivo" type="file" accept="image/*" data-input-galeria aria-label="Escolher imagem" />${icon('imagem', 19)} Escolher imagem</label>
          <label class="btn btn-secundario btn-anexar" data-pdf><input class="input-arquivo" type="file" accept="application/pdf,.pdf" data-input-pdf aria-label="Enviar PDF" />${icon('documento', 19)} Enviar PDF</label>
        </div>
        <p class="upload-dica"><a href="#/escanear">Escanear com a câmera</a> · JPG, PNG, WebP ou PDF (até 15 MB). A imagem é otimizada antes de salvar. Você também pode arrastar o arquivo para cá.</p>
      </div>
    </div>`;
}

function paginaEditor() {
  const ai = estado.config?.ai;
  const pronta = aiConfigurada(ai);
  const nota = editor.nota;
  const total = Number(nota.valor_total || 0);

  const overlay = editor.analisando
    ? `<div class="analise-capa">
        <div class="linha-varredura"></div>
        <span class="spinner pequeno" aria-hidden="true"></span>
        <p data-status-analise>${esc(statusAtual())}</p>
        <div class="analise-progresso" aria-hidden="true"><span class="progresso-faixa"></span></div>
        <button class="btn btn-fantasma btn-pequeno" type="button" data-cancelar-analise>Cancelar análise</button>
      </div>`
    : '';

  const avisoErro = editor.erroIA
    ? `<div class="aviso aviso-erro">${icon('alerta', 19)}<div><strong>A IA não conseguiu ler ${editor.pdf || editor.pdfExistente ? 'este PDF' : 'esta foto'}.</strong><br />${esc(editor.erroIA)} Preencha os campos manualmente ou tente outro arquivo.</div></div>`
    : '';

  const avisoAlertas = nota.alertas?.length
    ? `<div class="aviso aviso-ia">${icon('alerta', 19)}<div><strong>Confira estes pontos:</strong><ul class="alerta-lista mt-8">${nota.alertas.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div></div>`
    : '';

  const avisoConflito = editor.conflito
    ? `<div class="aviso aviso-erro mb-16">${icon('alerta', 19)}<div><strong>Esta nota já está cadastrada.</strong> A chave de acesso pertence a outra nota. <a href="#/nota/${editor.conflito.id}">Abrir nota existente</a></div></div>`
    : '';

  return `
    <div class="pagina">
      <a class="cabecalho-voltar" href="#/notas">${icon('voltar', 17)} Voltar para as notas</a>
      <div class="cabecalho-pagina">
        <div>
          <h1>${editor.id ? 'Editar nota' : 'Nova nota'}</h1>
          <p class="subtitulo">${editor.id ? 'Ajuste o que precisar e salve.' : 'Confira os dados preenchidos e complete o que faltar.'}</p>
        </div>
        <div class="acoes">
          <span class="chip">${icon('calendario', 13)} ${esc(fmtData(nota.data_emissao || hojeISO()))}</span>
          <span class="detalhe-valor" style="font-size:1.18rem">${total > 0 ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(total) : 'R$ 0,00'}</span>
        </div>
      </div>
      ${avisoConflito}
      ${editor.origemEscanear && !editor.id ? `<div class="aviso aviso-identificado" role="status">
        <div><strong>Identifiquei uma nota.</strong> Confira os dados e salve.${editor.codigoOrigem === 'qr' ? ' O Pix foi puxado do QR code.' : ''}</div>
        <button class="btn btn-secundario btn-pequeno" type="button" data-era-conta>Era conta</button>
      </div>` : ''}

      <div class="editor-layout">
        <section class="card foto-painel">
          <div class="foto-moldura">
            <img src="${esc(editor.fotoUrl)}" alt="${editor.pdf || editor.pdfExistente ? 'Primeira página do PDF da nota' : 'Foto da nota'}" data-ampliar />
            <button class="btn-ampliar" type="button" data-ampliar>${icon('busca', 15)} Ampliar</button>
            ${overlay}
          </div>
          <div class="foto-rodape">
            <span class="selo-ia ${editor.analisado ? 'ok' : ''}">
              ${icon('brilho', 14)}
              ${editor.analisado ? 'Preenchido pela IA' : editor.pdf || editor.pdfExistente ? 'PDF anexado' : 'Foto anexada'}
            </span>
            ${editor.novaFoto ? `<span class="chip">${editor.pdf ? 'Novo PDF' : 'Nova foto'}</span>` : ''}
          </div>
          <div class="foto-acoes">
            ${
              pronta
                ? editor.analisando
                  ? // Durante a leitura o botão vira a própria barra de
                    // progresso (indeterminada: a IA não informa % real).
                    // disabled + a trava em analisar() barram envio duplicado.
                    `<button class="btn btn-primario btn-progresso" type="button" data-analisar disabled aria-busy="true" aria-label="Analisando a nota com IA">
                      <span class="btn-progresso-trilha" aria-hidden="true"><span class="progresso-faixa"></span></span>
                      <span class="btn-progresso-rotulo"><span class="spinner pequeno" aria-hidden="true"></span> Analisando…</span>
                    </button>`
                  : `<button class="btn btn-primario" type="button" data-analisar>
                      ${icon('brilho', 18)}
                      ${editor.analisado ? 'Analisar novamente' : 'Analisar com IA'}
                    </button>`
                : `<a class="btn btn-secundario" href="#/config">${icon('ajustes', 18)} Configurar leitura por IA</a>`
            }
            ${
              editor.pdf || editor.pdfExistente
                ? `<p class="pdf-info">${icon('documento', 16)} <span><strong>${esc(editor.pdf?.nome || editor.pdfExistente.nome || 'nota.pdf')}</strong><br />${(editor.pdf?.paginas || editor.pdfExistente.paginas || 1)} página(s) · ${esc(fmtTamanho(editor.pdf?.tamanho || editor.pdfExistente.tamanho))}${editor.pdf ? (editor.pdf.texto ? ' · lido pelo texto do PDF' : ' · PDF escaneado, lido como imagem') : ''}</span></p>`
                : ''
            }
            <div class="linha" style="gap:8px;flex-wrap:wrap">
              <label class="btn btn-secundario btn-pequeno btn-anexar" data-galeria><input class="input-arquivo" type="file" accept="image/*" data-input-galeria aria-label="Trocar foto" />${icon('imagem', 16)} Trocar foto</label>
              <label class="btn btn-secundario btn-pequeno btn-anexar" data-pdf><input class="input-arquivo" type="file" accept="application/pdf,.pdf" data-input-pdf aria-label="Enviar PDF" />${icon('documento', 16)} ${editor.pdf || editor.pdfExistente ? 'Trocar PDF' : 'Enviar PDF'}</label>
              <button class="btn btn-fantasma btn-pequeno" type="button" data-ampliar>${icon('busca', 16)} Ampliar</button>
            </div>
            ${
              editor.pdfExistente && !editor.pdf
                ? `<div class="linha" style="gap:8px;flex-wrap:wrap">
                    <a class="btn btn-fantasma btn-pequeno" href="${esc(editor.pdfExistente.url)}" target="_blank" rel="noopener">${icon('olho', 16)} Abrir PDF</a>
                    <button class="btn btn-fantasma btn-pequeno" type="button" data-remover-pdf>${icon('lixeira', 16)} Remover PDF</button>
                  </div>`
                : editor.pdf
                  ? `<div class="linha" style="gap:8px;flex-wrap:wrap">
                      <button class="btn btn-fantasma btn-pequeno" type="button" data-remover-pdf>${icon('lixeira', 16)} Remover PDF</button>
                    </div>`
                  : ''
            }
            ${
              !pronta
                ? '<p class="campo-dica">Sem IA, preencha os campos ao lado. A foto e os dados continuam sendo salvos normalmente.</p>'
                : '<p class="campo-dica">Ao anexar, a foto ou o PDF é enviado ao provedor para leitura automática.</p>'
            }
          </div>
        </section>

        <div style="display:flex;flex-direction:column;gap:14px;min-width:0">
          ${avisoErro}
          ${avisoAlertas}
          ${formularioHtml(nota)}
        </div>
      </div>

      <div class="barra-salvar">
        <span class="campo-dica" id="dica-salvar" data-dica-salvar>${esc(dicaSalvar())}</span>
        <div class="acoes">
          <button class="btn btn-fantasma" type="button" data-cancelar>Cancelar</button>
          <button class="btn btn-primario btn-salvar" type="button" data-salvar aria-describedby="dica-salvar" aria-disabled="${salvarIndisponivel()}" ${editor.analisando ? 'disabled' : ''}>
            ${icon('check', 18)} Salvar nota
          </button>
        </div>
      </div>
    </div>`;
}

function pagina(main) {
  const temFoto = Boolean(editor.fotoUrl);
  main.innerHTML = temFoto ? paginaEditor() : paginaUpload();

  // Os inputs de arquivo vivem dentro dos labels-botão (ver paginaUpload/
  // paginaEditor): nada de input hidden acionado por clique programático.
  main.querySelectorAll('[data-input-camera], [data-input-galeria], [data-input-pdf]').forEach((input) => {
    input.addEventListener('change', async () => {
      const arquivo = input.files?.[0];
      input.value = '';
      if (arquivo) await usarArquivo(main, arquivo);
    });
  });
}

function ligar(main) {
  const temFoto = Boolean(editor.fotoUrl);

  if (!temFoto) {
    const dropzone = main.querySelector('[data-dropzone]');
    if (dropzone) {
      ['dragenter', 'dragover'].forEach((evento) => {
        dropzone.addEventListener(evento, (e) => {
          e.preventDefault();
          dropzone.classList.add('arrastando');
        });
      });
      ['dragleave', 'drop'].forEach((evento) => {
        dropzone.addEventListener(evento, (e) => {
          e.preventDefault();
          dropzone.classList.remove('arrastando');
        });
      });
      dropzone.addEventListener('drop', async (e) => {
        const arquivo = e.dataTransfer?.files?.[0];
        if (arquivo) await usarArquivo(main, arquivo);
      });
    }
    return;
  }

  main.querySelectorAll('[data-ampliar]').forEach((el) => {
    el.addEventListener('click', () => abrirZoom(editor.fotoUrl));
  });

  main.querySelector('[data-analisar]')?.addEventListener('click', () => analisar(main));
  main.querySelector('[data-era-conta]')?.addEventListener('click', () => virarConta(main));
  main.querySelector('[data-remover-pdf]')?.addEventListener('click', () => {
    if (editor.analisando) return;
    if (editor.pdf) {
      editor.pdf = null;
      if (editor.pdfExistente) {
        editor.fotoUrl = editor.fotoUrlExistente || editor.fotoUrl;
        editor.fotoData = null;
        editor.fotoIA = null;
        editor.thumbData = null;
        editor.novaFoto = false;
      } else if (!editor.id) {
        editor.fotoUrl = '';
        editor.fotoData = null;
        editor.thumbData = null;
        editor.novaFoto = false;
      }
    } else if (editor.pdfExistente) {
      editor.removerPdf = true;
      editor.pdfExistente = null;
    }
    pagina(main);
    ligar(main);
    toast('PDF removido. Salve a nota para confirmar.', 'info');
  });
  main.querySelector('[data-cancelar-analise]')?.addEventListener('click', () => {
    controleAnalise?.abort();
  });
  main.querySelector('[data-conferida]')?.addEventListener('change', () => atualizarSalvar(main));
  main.querySelector('[data-salvar]')?.addEventListener('click', () => salvar(main));
  main.querySelector('[data-cancelar]')?.addEventListener('click', () => {
    location.hash = editor.id ? `#/nota/${editor.id}` : '#/inicio';
  });

  ligarFormulario(editor);

  if (editor.analisando) iniciarStatus();
  else pararStatus();
}

async function usarArquivo(main, arquivo, extras = {}) {
  if (editor?.analisando) {
    toast('Aguarde a leitura terminar para trocar a foto.', 'info');
    return;
  }
  try {
    editor.arquivoOriginal = arquivo;
    if (ehPdf(arquivo)) {
      await usarPdf(main, arquivo, extras);
      return;
    }
    if (!String(arquivo.type || '').startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(arquivo.name || '')) {
      throw new Error('Escolha uma imagem ou um PDF.');
    }
    const [{ grande, ia, pequena }, qr] = await Promise.all([
      prepararImagem(arquivo),
      decodificarQrArquivo(arquivo),
    ]);
    editor.codigoQr = qr.pix || '';
    editor.codigoQrInvalido = qr.pixInvalido || '';
    editor.fotoData = grande;
    editor.fotoIA = ia;
    editor.thumbData = pequena;
    editor.fotoUrl = grande;
    editor.pdf = null;
    editor.novaFoto = true;
    editor.analisado = false;
    editor.erroIA = '';
    editor.conflito = null;
    if (!editor.id) editor.nota = notaVazia();
    if (extras.nota) {
      // Veio do Escanear já lido: preenche sem chamar a IA de novo.
      aplicarNotaLida(extras.nota, extras);
      pagina(main);
      ligar(main);
      toast('Identifiquei uma nota. Confira os dados e salve.', 'ok');
      return;
    }
    if (editor.codigoQr) editor.nota.codigo_pagamento = editor.codigoQr;
    pagina(main);
    ligar(main);
    if (window.innerWidth >= 881) {
      main.querySelector('.editor-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    // Leitura automática ao anexar: com IA configurada, analisa sem clique
    // extra (analisar() já barra disparo duplo). Sem IA, fluxo manual atual.
    if (aiConfigurada(estado.config?.ai)) {
      await analisar(main);
    } else {
      toast('Foto pronta. Preencha os campos e marque Dados conferidos para salvar.', 'ok');
    }
  } catch (erro) {
    toast(erro.message || 'Não foi possível usar este arquivo.', 'erro');
  }
}

async function usarPdf(main, arquivo, extras = {}) {
  const pdf = await prepararPdf(arquivo);
  editor.pdf = pdf;
  editor.codigoQr = pdf.qrPix || '';
  editor.codigoQrInvalido = pdf.qrPixInvalido || '';
  editor.removerPdf = false;
  editor.fotoData = pdf.previa;
  editor.fotoIA = null;
  editor.thumbData = pdf.thumb;
  editor.fotoUrl = pdf.previa;
  editor.novaFoto = true;
  editor.analisado = false;
  editor.erroIA = '';
  editor.conflito = null;
  if (!editor.id) editor.nota = notaVazia();
  if (extras.nota) {
    aplicarNotaLida(extras.nota, extras);
    pagina(main);
    ligar(main);
    toast('Identifiquei uma nota. Confira os dados e salve.', 'ok');
    return;
  }
  if (editor.codigoQr) editor.nota.codigo_pagamento = editor.codigoQr;
  pagina(main);
  ligar(main);
  if (window.innerWidth >= 881) {
    main.querySelector('.editor-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  if (aiConfigurada(estado.config?.ai)) {
    await analisar(main);
  } else {
    toast('PDF pronto. Preencha os campos e marque Dados conferidos para salvar.', 'ok');
  }
}

function aplicarNotaLida(nota, extras = {}) {
  editor.nota = {
    ...notaVazia(),
    ...nota,
    data_emissao: nota.data_emissao || hojeISO(),
    itens: Array.isArray(nota.itens) ? nota.itens : [],
    tributos: nota.tributos || notaVazia().tributos,
    alertas: Array.isArray(nota.alertas) ? nota.alertas : [],
    codigo_pagamento: editor.codigoQr || nota.codigo_pagamento || '',
    conferida: false,
  };
  editor.analisado = true;
  editor.origemEscanear = extras.origem === 'escanear';
  editor.codigoOrigem = editor.codigoQr ? 'qr' : extras.codigoOrigem || '';
  if (editor.codigoQrInvalido && !editor.codigoQr) {
    editor.nota.alertas = [
      ...editor.nota.alertas,
      'O QR Pix foi lido, mas não passou na conferência e não foi salvo.',
    ];
  }
}

// Correção em um toque: era conta, não nota. Cria a conta com os dados já
// lidos e a foto como documento, sem redigitar e sem salvar a nota.
async function virarConta(main) {
  if (!editor || editor.analisando || editor.salvando) return;
  const dados = coletarFormulario(editor) || {};
  const nota = {
    ...editor.nota,
    ...dados,
    vencimento: editor.nota.vencimento || '',
    destinatario_cnpj: editor.nota.destinatario_cnpj || '',
    destinatario_nome: editor.nota.destinatario_nome || '',
    duplicatas: editor.nota.duplicatas || [],
  };
  const botao = main.querySelector('[data-era-conta]');
  if (botao) {
    botao.disabled = true;
    botao.textContent = 'Movendo…';
  }
  try {
    const corpo = {
      nota_extraida: nota,
      codigo_qr: editor.codigoQr || '',
      documento: editor.pdf ? editor.pdf.dataUrl : editor.fotoData || '',
      documento_nome: editor.pdf ? editor.pdf.nome : 'documento.jpg',
    };
    const r = await api('/api/contas/ia', { method: 'POST', body: JSON.stringify(corpo) });
    const conta = (r.contas || [])[0];
    guardarAvisoContas({
      contaId: conta?.id || null,
      arquivo: editor.arquivoOriginal || null,
      nota,
      jaExistia: Boolean(r.ja_existia),
      corrigido: true,
    });
    editor = null;
    pararStatus();
    location.hash = '#/contas';
  } catch (erro) {
    toast(erro.message || 'Não foi possível mover para Contas.', 'erro');
    if (botao) {
      botao.disabled = false;
      botao.textContent = 'Era conta';
    }
  }
}

async function analisar(main) {
  if (!editor || editor.analisando) return;
  if (!aiConfigurada(estado.config?.ai)) {
    toast('Configure a leitura por IA nos ajustes.', 'info');
    location.hash = '#/config';
    return;
  }

  editor.analisando = true;
  editor.erroIA = '';
  editor.conflito = null;
  pagina(main);
  ligar(main);

  try {
    let corpoAnalise;
    if (editor.pdf?.texto) {
      corpoAnalise = { texto_pdf: editor.pdf.texto };
    } else if (editor.pdf?.imagensIA?.length) {
      corpoAnalise = { imagens: editor.pdf.imagensIA };
    } else {
      let imagem = editor.fotoIA;
      if (!imagem) {
        const original = editor.fotoData || (await imagemParaDataUrl(editor.fotoUrl));
        imagem = await reduzirParaIA(original);
      }
      corpoAnalise = { imagem };
    }

    controleAnalise = new AbortController();
    const resultado = await api('/api/ia/extrair', {
      method: 'POST',
      body: JSON.stringify({ ...corpoAnalise, codigo_qr: editor.codigoQr || '' }),
      signal: controleAnalise.signal,
    });

    const nota = resultado.nota || {};
    aplicarNotaLida(nota, { codigoOrigem: resultado.codigo_origem || '' });
    if (resultado.aviso_codigo) {
      editor.nota.alertas = [...editor.nota.alertas, resultado.aviso_codigo];
    }
    editor.analisado = true;
    editor.metaIA = resultado.meta;
    editor.analisando = false;
    editor.erroIA = '';
    pagina(main);
    ligar(main);
    toast('Dados preenchidos pela IA. Confira antes de salvar.', 'ok');
    const botaoAnalisar = main.querySelector('[data-analisar]');
    if (botaoAnalisar && !movimentoReduzido()) {
      const original = botaoAnalisar.innerHTML;
      botaoAnalisar.classList.add('btn-sucesso');
      botaoAnalisar.innerHTML = '<span aria-hidden="true">✓</span> Lido';
      setTimeout(() => {
        botaoAnalisar.classList.remove('btn-sucesso');
        if (botaoAnalisar.isConnected && !editor?.analisando) botaoAnalisar.innerHTML = original;
      }, 1400);
    }
    if (window.innerWidth < 881) {
      main.querySelector('.editor-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  } catch (erro) {
    editor.analisando = false;
    if (erro?.name === 'AbortError' || controleAnalise?.signal.aborted) {
      editor.erroIA = '';
      pagina(main);
      ligar(main);
      toast('Análise cancelada. Toque em Analisar com IA para tentar de novo.', 'info');
      return;
    }
    editor.erroIA = erro.message;
    pagina(main);
    ligar(main);
    toast(erro.message, 'erro');
  } finally {
    controleAnalise = null;
  }
}

async function salvar(main) {
  if (!editor || editor.analisando || editor.salvando) return;

  const dados = coletarFormulario(editor);
  if (!dados) return;

  if (!dados.conferida) {
    toast('Marque Dados conferidos para salvar.', 'info');
    const caixa = main.querySelector('[data-conferida]');
    caixa?.scrollIntoView({ behavior: movimentoReduzido() ? 'auto' : 'smooth', block: 'center' });
    tremer(caixa?.closest('.aviso') || caixa);
    caixa?.focus({ preventScroll: true });
    atualizarSalvar(main);
    return;
  }
  if (dados.data_emissao && !dataValidaISO(dados.data_emissao)) {
    marcarInvalido(main.querySelector('#data_emissao'), 'A data de emissão não é válida. Confira dia, mês e ano.');
    return;
  }
  if (dados.valor_total < 0) {
    marcarInvalido(main.querySelector('#valor_total'), 'O valor total não pode ser negativo.');
    return;
  }
  const causaCodigo = causaCodigoInvalido(dados.codigo_pagamento);
  if (causaCodigo) {
    marcarInvalido(main.querySelector('#codigo_pagamento'), causaCodigo);
    return;
  }

  if (!editor.id && !editor.fotoData) {
    toast('Anexe a foto ou o PDF da nota antes de salvar.', 'erro');
    return;
  }
  if (!dados.emitente_nome && !dados.valor_total && !dados.itens.length) {
    marcarInvalido(main.querySelector('#emitente_nome'), 'Informe ao menos o emitente, o valor total ou um item.');
    return;
  }
  if (!dados.data_emissao) dados.data_emissao = hojeISO();

  const corpo = {
    ...dados,
    vencimento: editor.nota.vencimento || '',
    destinatario_cnpj: editor.nota.destinatario_cnpj || '',
    destinatario_nome: editor.nota.destinatario_nome || '',
    duplicatas: editor.nota.duplicatas || [],
  };
  if (editor.fotoData) {
    corpo.foto = editor.fotoData;
    corpo.thumb = editor.thumbData || editor.fotoData;
  }
  if (editor.pdf) {
    corpo.pdf = editor.pdf.dataUrl;
    corpo.pdf_nome = editor.pdf.nome;
    corpo.pdf_paginas = editor.pdf.paginas;
    corpo.pdf_tamanho = editor.pdf.tamanho;
  } else if (editor.removerPdf) {
    corpo.remover_pdf = true;
  }

  editor.salvando = true;
  const botao = main.querySelector('[data-salvar]');
  if (botao) {
    botao.disabled = true;
    botao.innerHTML = '<span class="spinner pequeno" aria-hidden="true"></span> Salvando…';
  }
  atualizarSalvar(main);

  try {
    const resposta = await api(editor.id ? `/api/notas/${editor.id}` : '/api/notas', {
      method: editor.id ? 'PUT' : 'POST',
      body: JSON.stringify(corpo),
    });

    const nota = resposta.nota;
    const editando = Boolean(editor.id);
    toast(editando ? 'Nota atualizada.' : 'Nota salva com sucesso.', 'ok');
    editor = null;
    pararStatus();
    // Certinho que se desenha no botão antes de abrir a nota salva.
    // Em movimento reduzido (ou sem botão) navega direto, sem espera.
    if (botao && !movimentoReduzido()) {
      botao.innerHTML =
        '<span class="check-desenhado" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span> ' +
        (editando ? 'Atualizada' : 'Salva');
      const rotaAoSalvar = location.hash;
      await new Promise((resolve) => setTimeout(resolve, 650));
      // Se ele saiu da tela nesse meio-tempo, não puxa de volta.
      if (location.hash !== rotaAoSalvar) return;
    }
    location.hash = `#/nota/${nota.id}`;
  } catch (erro) {
    editor.salvando = false;
    if (erro.status === 409 && erro.dados?.id) {
      editor.nota = { ...editor.nota, ...dados };
      editor.conflito = { id: erro.dados.id };
      pagina(main);
      ligar(main);
      toast('Esta nota já está cadastrada.', 'erro');
      return;
    }
    toast(erro.message, 'erro');
    if (botao) {
      botao.innerHTML = `${icon('check', 18)} Salvar nota`;
      tremer(botao);
    }
    atualizarSalvar(main);
  }
}

export async function renderEditor(main, id) {
  pararStatus();

  if (id) {
    if (!/^\d+$/.test(String(id))) {
      main.innerHTML = `<div class="pagina"><div class="vazio"><strong>Nota inválida</strong><p>Volte para a lista e escolha uma nota.</p><a class="btn btn-primario" href="#/notas">Ver notas</a></div></div>`;
      return;
    }
    const { nota } = await api(`/api/notas/${id}`);
    editor = {
      id: nota.id,
      nota: {
        ...nota,
        itens: Array.isArray(nota.itens) ? nota.itens : [],
        tributos: nota.tributos || notaVazia().tributos,
        alertas: Array.isArray(nota.alertas) ? nota.alertas : [],
      },
      fotoUrl: nota.foto_url,
      fotoUrlExistente: nota.foto_url,
      pdf: null,
      pdfExistente: nota.pdf_url
        ? { url: nota.pdf_url, nome: nota.pdf_nome, paginas: nota.pdf_paginas, tamanho: nota.pdf_tamanho }
        : null,
      removerPdf: false,
      fotoData: null,
      fotoIA: null,
      thumbData: null,
      novaFoto: false,
      analisando: false,
      salvando: false,
      analisado: false,
      erroIA: '',
      conflito: null,
      metaIA: null,
    };
  } else {
    editor = {
      id: null,
      nota: notaVazia(),
      fotoUrl: '',
      fotoUrlExistente: '',
      pdf: null,
      pdfExistente: null,
      removerPdf: false,
      fotoData: null,
      fotoIA: null,
      thumbData: null,
      novaFoto: false,
      analisando: false,
      salvando: false,
      analisado: false,
      erroIA: '',
      conflito: null,
      metaIA: null,
    };
  }

  pagina(main);
  ligar(main);

  // Foto vinda da tela de escaneamento (#/escanear): anexa direto e a IA
  // analisa automaticamente, igual ao anexar pela câmera/galeria.
  if (!id) {
    const pendente = consumirFotoPendente();
    if (pendente?.arquivo) {
      editor.arquivoOriginal = pendente.arquivo;
      editor.origemEscanear = pendente.origem === 'escanear';
      await usarArquivo(main, pendente.arquivo, pendente);
    }
  }
}
