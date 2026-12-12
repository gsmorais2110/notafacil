import {
  abrirZoom,
  aiConfigurada,
  api,
  esc,
  fmtData,
  hojeISO,
  icon,
  toast,
} from '../comum.js';
import { estado } from '../estado.js';
import { consumirFotoPendente } from '../foto-pendente.js';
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
    const barra = document.querySelector('[data-progresso-analise]');
    if (barra) barra.style.width = `${Math.min(92, 12 + segundos * 7)}%`;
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
  if (botao && !editor.salvando) botao.disabled = salvarIndisponivel();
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
    const media = redimensionar(bitmap, 1280);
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

// Foto para a IA: 1280 px preserva o texto da nota e sobe rápido. Se mesmo
// assim o JPEG ficar pesado (foto com muito detalhe/ruído), baixa a
// qualidade em degraus até caber — a foto guardada (1800 px) não muda.
function jpegParaIA(canvas) {
  let qualidade = 0.8;
  let url = canvas.toDataURL('image/jpeg', qualidade);
  while (url.length > 900_000 && qualidade > 0.55) {
    qualidade -= 0.08;
    url = canvas.toDataURL('image/jpeg', qualidade);
  }
  return url;
}

// A IA não precisa da foto em tamanho máximo: 1280 px já preserva o texto e
// reduz muito o tempo de leitura (menos tokens de imagem).
async function reduzirParaIA(imagem, maiorLado = 1280) {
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
          <p class="subtitulo">Primeiro, a foto. Depois você confere os dados.</p>
        </div>
      </div>

      <div class="upload-card" data-dropzone>
        <span class="upload-icone">${icon('camera', 31)}</span>
        <h2>Fotografe ou envie a nota</h2>
        <p>Enquadre o cupom inteiro, com o valor total e os tributos visíveis. A foto fica guardada junto com os dados.</p>
        <div class="upload-acoes">
          <label class="btn btn-primario btn-anexar" data-camera><input class="input-arquivo" type="file" accept="image/*" capture="environment" data-input-camera aria-label="Tirar foto" />${icon('camera', 19)} Tirar foto</label>
          <label class="btn btn-secundario btn-anexar" data-galeria><input class="input-arquivo" type="file" accept="image/*" data-input-galeria aria-label="Escolher imagem" />${icon('imagem', 19)} Escolher imagem</label>
        </div>
        <p class="upload-dica"><a href="#/escanear">Escanear com a câmera</a> · JPG, PNG ou WebP. A imagem é otimizada antes de salvar. Você também pode arrastar o arquivo para cá.</p>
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
        <div class="analise-progresso" aria-hidden="true"><span data-progresso-analise></span></div>
        <button class="btn btn-fantasma btn-pequeno" type="button" data-cancelar-analise>Cancelar análise</button>
      </div>`
    : '';

  const avisoErro = editor.erroIA
    ? `<div class="aviso aviso-erro">${icon('alerta', 19)}<div><strong>A IA não conseguiu ler esta foto.</strong><br />${esc(editor.erroIA)} Preencha os campos manualmente ou tente outra foto.</div></div>`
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

      <div class="editor-layout">
        <section class="card foto-painel">
          <div class="foto-moldura">
            <img src="${esc(editor.fotoUrl)}" alt="Foto da nota" data-ampliar />
            <button class="btn-ampliar" type="button" data-ampliar>${icon('busca', 15)} Ampliar</button>
            ${overlay}
          </div>
          <div class="foto-rodape">
            <span class="selo-ia ${editor.analisado ? 'ok' : ''}">
              ${icon('brilho', 14)}
              ${editor.analisado ? 'Preenchido pela IA' : 'Foto anexada'}
            </span>
            ${editor.novaFoto ? '<span class="chip">Nova foto</span>' : ''}
          </div>
          <div class="foto-acoes">
            ${
              pronta
                ? `<button class="btn btn-primario" type="button" data-analisar ${editor.analisando ? 'disabled' : ''}>
                    ${editor.analisando ? '<span class="spinner pequeno" aria-hidden="true"></span>' : icon('brilho', 18)}
                    ${editor.analisando ? 'Analisando…' : editor.analisado ? 'Analisar novamente' : 'Analisar com IA'}
                  </button>`
                : `<a class="btn btn-secundario" href="#/config">${icon('ajustes', 18)} Configurar leitura por IA</a>`
            }
            <div class="linha" style="gap:8px">
              <label class="btn btn-secundario btn-pequeno btn-anexar" data-galeria><input class="input-arquivo" type="file" accept="image/*" data-input-galeria aria-label="Trocar foto" />${icon('imagem', 16)} Trocar foto</label>
              <button class="btn btn-fantasma btn-pequeno" type="button" data-ampliar>${icon('busca', 16)} Ampliar</button>
            </div>
            ${
              !pronta
                ? '<p class="campo-dica">Sem IA, preencha os campos ao lado. A foto e os dados continuam sendo salvos normalmente.</p>'
                : '<p class="campo-dica">Ao anexar, a foto é enviada ao provedor para leitura automática.</p>'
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
          <button class="btn btn-primario btn-salvar" type="button" data-salvar aria-describedby="dica-salvar" ${salvarIndisponivel() ? 'disabled' : ''}>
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
  main.querySelectorAll('[data-input-camera], [data-input-galeria]').forEach((input) => {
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

async function usarArquivo(main, arquivo) {
  if (editor?.analisando) {
    toast('Aguarde a leitura terminar para trocar a foto.', 'info');
    return;
  }
  try {
    if (!String(arquivo.type || '').startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(arquivo.name || '')) {
      throw new Error('Escolha um arquivo de imagem.');
    }
    const { grande, ia, pequena } = await prepararImagem(arquivo);
    editor.fotoData = grande;
    editor.fotoIA = ia;
    editor.thumbData = pequena;
    editor.fotoUrl = grande;
    editor.novaFoto = true;
    editor.analisado = false;
    editor.erroIA = '';
    editor.conflito = null;
    if (!editor.id) editor.nota = notaVazia();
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
    toast(erro.message || 'Não foi possível usar esta imagem.', 'erro');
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
    let imagem = editor.fotoIA;
    if (!imagem) {
      const original = editor.fotoData || (await imagemParaDataUrl(editor.fotoUrl));
      imagem = await reduzirParaIA(original);
    }

    controleAnalise = new AbortController();
    const resultado = await api('/api/ia/extrair', {
      method: 'POST',
      body: JSON.stringify({ imagem }),
      signal: controleAnalise.signal,
    });

    const nota = resultado.nota || {};
    editor.nota = {
      ...notaVazia(),
      ...nota,
      data_emissao: nota.data_emissao || hojeISO(),
      itens: Array.isArray(nota.itens) ? nota.itens : [],
      tributos: nota.tributos || notaVazia().tributos,
      alertas: Array.isArray(nota.alertas) ? nota.alertas : [],
      conferida: false,
    };
    editor.analisado = true;
    editor.metaIA = resultado.meta;
    editor.analisando = false;
    editor.erroIA = '';
    pagina(main);
    ligar(main);
    toast('Dados preenchidos pela IA. Confira antes de salvar.', 'ok');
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
    caixa?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    caixa?.focus({ preventScroll: true });
    atualizarSalvar(main);
    return;
  }

  if (!editor.id && !editor.fotoData) {
    toast('Anexe a foto da nota antes de salvar.', 'erro');
    return;
  }
  if (!dados.emitente_nome && !dados.valor_total && !dados.itens.length) {
    toast('Informe ao menos o emitente, o valor total ou um item.', 'erro');
    main.querySelector('#emitente_nome')?.focus();
    return;
  }
  if (!dados.data_emissao) dados.data_emissao = hojeISO();

  const corpo = { ...dados };
  if (editor.fotoData) {
    corpo.foto = editor.fotoData;
    corpo.thumb = editor.thumbData || editor.fotoData;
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
    toast(editor.id ? 'Nota atualizada.' : 'Nota salva com sucesso.', 'ok');
    editor = null;
    pararStatus();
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
    if (pendente) await usarArquivo(main, pendente);
  }
}
