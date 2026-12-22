import { aiConfigurada, api, botaoCheck, botaoOcupado, esc, fmtMoeda, icon, movimentoReduzido, toast, tremer } from '../comum.js';
import { estado } from '../estado.js';
import { guardarAvisoContas, guardarFotoPendente } from '../foto-pendente.js';
import { decodificarQrArquivo } from '../qr.js';
import { prepararImagem } from './editor.js';

// Tela de escaneamento (#/escanear): abre a câmera traseira direto, captura
// a nota e entrega o arquivo para o editor de nova nota (que anexa e dispara
// a leitura automática da IA). Sem getUserMedia ou sem permissão, cai para o
// botão grande com input capture, que abre a câmera nativa do aparelho.

let stream = null;
let fotoCapturada = null; // { arquivo, url }
let lanternaLigada = false;
let timerAutomatico = null;

function pararAutomatico() {
  if (timerAutomatico) {
    clearInterval(timerAutomatico);
    timerAutomatico = null;
  }
}

function pararCamera() {
  pararAutomatico();
  if (stream) {
    stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  lanternaLigada = false;
}

// Detecção leve de documento num quadro reduzido (tons de cinza 0-255),
// olhando só a região da guia. Puro e testável, sem enviar nada para a IA.
//
// Calibrado com quadros sintéticos reduzidos a 160×120 (cupom perto/longe,
// luz fraca, estourado, mesa clara, desfoque, metade na guia, mesa vazia,
// parede): a versão anterior exigia bordas>0,055 E claros>0,22 E
// escuros>0,015 ao mesmo tempo — nem o cupom ideal passava (bordas no
// máximo 0,035; luz fraca zera "claros"; estourado zera "escuros").
// Agora é pontuação: bordas com limiar adaptativo ao contraste, bordas
// espalhadas pela grade (texto ocupa a guia; uma linha de bancada, não) e
// contraste por percentis. Cupons mediram 0,66–1,0; mesa vazia 0,10;
// parede 0,01.
export function analisarQuadro(cinza, largura, altura, anterior = null) {
  const x0 = Math.floor(largura * 0.1);
  const x1 = Math.floor(largura * 0.9);
  const y0 = Math.floor(altura * 0.12);
  const y1 = Math.floor(altura * 0.78);
  const COLUNAS = 8;
  const LINHAS = 10;
  const celulasBordas = new Array(COLUNAS * LINHAS).fill(0);
  const histograma = new Array(256).fill(0);
  let soma = 0;
  let somaAnterior = 0;
  let total = 0;

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * largura + x;
      soma += cinza[i];
      histograma[cinza[i]]++;
      if (anterior) somaAnterior += anterior[i];
      total++;
    }
  }
  const media = total ? soma / total : 0;
  const mediaAnterior = total && anterior ? somaAnterior / total : 0;
  const percentil = (p) => {
    let acumulado = 0;
    for (let v = 0; v < 256; v++) {
      acumulado += histograma[v];
      if (acumulado >= total * p) return v;
    }
    return 255;
  };
  const contraste = total ? percentil(0.92) - percentil(0.08) : 0;
  // Em luz fraca as bordas do texto são fracas; o limiar acompanha o
  // contraste da cena em vez de ser um número fixo alto.
  const limiarBorda = Math.max(12, Math.min(30, contraste * 0.16));

  let bordas = 0;
  let diferenca = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * largura + x;
      const v = cinza[i];
      let e = 0;
      if (x + 1 < x1 && Math.abs(cinza[i + 1] - v) > limiarBorda) e++;
      if (y + 1 < y1 && Math.abs(cinza[i + largura] - v) > limiarBorda) e++;
      if (e) {
        bordas += e;
        const cx = Math.min(COLUNAS - 1, Math.floor(((x - x0) / (x1 - x0)) * COLUNAS));
        const cy = Math.min(LINHAS - 1, Math.floor(((y - y0) / (y1 - y0)) * LINHAS));
        celulasBordas[cy * COLUNAS + cx] += e;
      }
      if (anterior) {
        // Diferença corrigida pela mudança média de brilho: autofoco e
        // exposição mexem no brilho sem a nota sair do lugar (um salto de
        // +8 de brilho dava diferença 8, acima do limiar antigo de 5,5).
        diferenca += Math.abs(v - media - (anterior[i] - mediaAnterior));
      }
    }
  }

  const densidadeBordas = total ? bordas / total : 0;
  const fracaoCelulas = celulasBordas.filter((n) => n >= 4).length / (COLUNAS * LINHAS);
  const diferencaMedia = anterior && total ? diferenca / total : Infinity;

  const pontuacao =
    Math.min(1, densidadeBordas / 0.018) * 0.45 +
    Math.min(1, fracaoCelulas / 0.22) * 0.35 +
    Math.min(1, contraste / 60) * 0.2;
  // A grade é a trava contra uma borda única grande (bancada, sombra):
  // texto de verdade espalha bordas por boa parte da guia.
  const documento = pontuacao >= 0.52 && fracaoCelulas >= 0.14;
  const quaseDocumento = !documento && pontuacao >= 0.34 && fracaoCelulas >= 0.08;
  // Tremida de mão a 160×120 desloca 1–3 px: diferença medida 3–7,5.
  const estavel = diferencaMedia < 7.5;
  const quaseEstavel = diferencaMedia < 12;

  return {
    documento,
    quaseDocumento,
    estavel,
    quaseEstavel,
    pontuacao,
    densidadeBordas,
    fracaoCelulas,
    contraste,
    diferencaMedia,
  };
}

// Progresso de firmeza com histerese: acumula quando a nota está detectada
// e razoavelmente firme, decai devagar quando some — um quadro ruim de
// autofoco não zera tudo como antes. Captura ao completar 1 (em ms
// acumulados, ver META_FIRMEZA_MS no uso).
export function atualizarProgresso(progresso, resultado, dtMs) {
  let taxa = 0;
  if (resultado.documento && resultado.estavel) taxa = 1;
  else if (resultado.documento && resultado.quaseEstavel) taxa = 0.55;
  else if (resultado.documento) taxa = 0.2;
  else if (resultado.quaseDocumento && resultado.quaseEstavel) taxa = 0.3;
  else taxa = -0.35;
  return Math.max(0, progresso + taxa * dtMs);
}

// Sair da rota (voltar, menu, atalho) desliga a câmera na hora.
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    if (!location.hash.startsWith('#/escanear')) pararCamera();
  });
}

function mensagemErro(erro) {
  if (!erro) return 'Não foi possível abrir a câmera.';
  if (erro.name === 'NotAllowedError' || erro.name === 'SecurityError') {
    return 'Permissão da câmera negada. Libere a câmera nas permissões do navegador ou use o botão Tirar foto abaixo.';
  }
  if (erro.name === 'NotFoundError' || erro.name === 'OverconstrainedError') {
    return 'Nenhuma câmera encontrada neste aparelho. Use o botão Tirar foto abaixo ou escolha uma imagem da galeria.';
  }
  if (erro.name === 'NotReadableError') {
    return 'A câmera está em uso por outro aplicativo. Feche-o e tente de novo, ou use o botão Tirar foto abaixo.';
  }
  return 'Não foi possível abrir a câmera. Use o botão Tirar foto abaixo.';
}

function telaFallback(main, mensagem) {
  pararCamera();
  main.innerHTML = `
    <div class="pagina">
      <a class="cabecalho-voltar" href="#/inicio">${icon('voltar', 17)} Voltar</a>
      <div class="cabecalho-pagina">
        <div>
          <h1>Escanear</h1>
          <p class="subtitulo">Fotografe a nota ou o boleto inteiro. Eu identifico e separo: nota vai para Notas, conta vai para Contas.</p>
        </div>
      </div>
      <div class="upload-card">
        <span class="upload-icone">${icon('camera', 31)}</span>
        <h2>Tirar foto do documento</h2>
        <p>${esc(mensagem)}</p>
        <div class="upload-acoes">
          <label class="btn btn-primario btn-anexar" data-camera><input class="input-arquivo" type="file" accept="image/*" capture="environment" data-input-escanear aria-label="Tirar foto" />${icon('camera', 19)} Tirar foto</label>
          <label class="btn btn-secundario btn-anexar" data-galeria><input class="input-arquivo" type="file" accept="image/*" data-input-escanear aria-label="Escolher imagem" />${icon('imagem', 19)} Escolher imagem</label>
        </div>
        <p class="upload-dica">Depois de fotografar, a IA identifica se é nota ou conta e lê os dados automaticamente.</p>
      </div>
    </div>`;
  main.querySelectorAll('[data-input-escanear]').forEach((input) => {
    input.addEventListener('change', () => {
      const arquivo = input.files?.[0];
      input.value = '';
      if (arquivo) entregar(main, arquivo);
    });
  });
}

function entregar(main, arquivo) {
  pararCamera();
  identificar(main, arquivo);
}

function telaIdentificando(main, url, segundos = 0) {
  main.innerHTML = `
    <div class="escanear" role="dialog" aria-label="Identificando documento">
      <img class="escanear-previa" src="${esc(url)}" alt="Documento capturado" />
      <div class="escanear-identificando" role="status">
        <span class="spinner pequeno" aria-hidden="true"></span>
        <strong>Identificando o documento…</strong>
        <span data-identificando-segundos>${segundos ? segundos + 's' : 'Nota ou conta?'}</span>
      </div>
    </div>`;
}

function resumoDocumento(nota) {
  const partes = [];
  if (nota?.emitente_nome) partes.push(nota.emitente_nome);
  if (Number(nota?.valor_total) > 0) partes.push(fmtMoeda(nota.valor_total));
  if (nota?.vencimento) {
    const [ano, mes, dia] = String(nota.vencimento).split('-');
    if (dia) partes.push('vence ' + dia + '/' + mes + '/' + ano);
  }
  return partes.join(' · ');
}

// Depois de capturar: decodifica o QR Pix no aparelho e a IA classifica
// na mesma leitura. Nota abre o editor preenchido; conta é criada em
// Contas com a foto como documento; ambíguo pergunta com botões grandes.
async function identificar(main, arquivo) {
  const url = URL.createObjectURL(arquivo);
  if (!aiConfigurada(estado.config?.ai)) {
    // Sem IA não dá para classificar: fluxo manual de nota, como antes.
    guardarFotoPendente(arquivo);
    location.hash = '#/nova';
    return;
  }
  telaIdentificando(main, url);
  const inicio = Date.now();
  const timer = setInterval(() => {
    const alvo = main.querySelector('[data-identificando-segundos]');
    if (alvo) alvo.textContent = Math.floor((Date.now() - inicio) / 1000) + 's';
  }, 500);
  try {
    const [{ ia, grande }, qr] = await Promise.all([
      prepararImagem(arquivo),
      decodificarQrArquivo(arquivo),
    ]);
    const resultado = await api('/api/ia/extrair', {
      method: 'POST',
      body: JSON.stringify({ imagem: ia, codigo_qr: qr.pix || '' }),
    });
    clearInterval(timer);
    const nota = resultado.nota || {};
    const rotuloId = nota.classificacao === 'conta' ? '✓ É conta' : nota.classificacao === 'nota' ? '✓ É nota' : '';
    if (rotuloId && !movimentoReduzido()) {
      const caixa = main.querySelector('.escanear-identificando');
      if (caixa) caixa.innerHTML = `<strong>${rotuloId}</strong>`;
      await new Promise((r) => setTimeout(r, 550));
    }
    const extras = {
      nota,
      origem: 'escanear',
      codigoOrigem: resultado.codigo_origem || '',
    };
    if (nota.classificacao === 'conta') {
      await criarContaEscaneada(main, arquivo, grande, nota, qr, url);
    } else if (nota.classificacao === 'nota') {
      guardarFotoPendente(arquivo, extras);
      location.hash = '#/nova';
    } else {
      telaAmbigua(main, arquivo, grande, nota, qr, url);
    }
  } catch (erro) {
    clearInterval(timer);
    telaErroIdentificar(main, arquivo, url, erro);
  }
}

async function criarContaEscaneada(main, arquivo, fotoData, nota, qr, url) {
  const r = await api('/api/contas/ia', {
    method: 'POST',
    body: JSON.stringify({
      nota_extraida: nota,
      codigo_qr: qr.pix || '',
      documento: fotoData,
      documento_nome: arquivo.name || 'boleto.jpg',
    }),
  });
  const conta = (r.contas || [])[0];
  guardarAvisoContas({
    contaId: conta?.id || null,
    arquivo,
    nota,
    jaExistia: Boolean(r.ja_existia),
    avisoCodigo: r.aviso_codigo || '',
  });
  location.hash = '#/contas';
}

function telaAmbigua(main, arquivo, fotoData, nota, qr, url) {
  main.innerHTML = `
    <div class="escanear" role="dialog" aria-label="Nota ou conta">
      <img class="escanear-previa" src="${esc(url)}" alt="Documento capturado" />
      <div class="escanear-pergunta">
        <strong>Não tive certeza: é nota ou conta?</strong>
        ${resumoDocumento(nota) ? `<span>${esc(resumoDocumento(nota))}</span>` : ''}
        <div class="escanear-escolha">
          <button class="btn btn-primario btn-grande" type="button" data-e-nota>${icon('recibo', 20)} É nota</button>
          <button class="btn btn-secundario btn-grande" type="button" data-e-conta>${icon('documento', 20)} É conta</button>
        </div>
        <button class="btn btn-fantasma" type="button" data-tirar-outra-ambigua>Tirar outra foto</button>
      </div>
    </div>`;
  main.querySelector('[data-e-nota]')?.addEventListener('click', () => {
    guardarFotoPendente(arquivo, { nota, origem: 'escanear' });
    location.hash = '#/nova';
  });
  main.querySelector('[data-e-conta]')?.addEventListener('click', async (e) => {
    const restaurar = botaoOcupado(e.currentTarget, 'Criando conta…');
    if (!restaurar) return;
    try {
      await criarContaEscaneada(main, arquivo, fotoData, nota, qr, url);
    } catch (erro) {
      toast(erro.message || 'Não foi possível criar a conta.', 'erro');
      tremer(e.currentTarget);
      restaurar();
    }
  });
  main.querySelector('[data-tirar-outra-ambigua]')?.addEventListener('click', () => {
    renderEscanear(main, { esperaAutomaticoMs: 800 });
  });
}

function telaErroIdentificar(main, arquivo, url, erro) {
  main.innerHTML = `
    <div class="escanear" role="dialog" aria-label="Não foi possível identificar">
      <img class="escanear-previa" src="${esc(url)}" alt="Documento capturado" />
      <div class="escanear-pergunta">
        <strong>Não consegui identificar este documento.</strong>
        <span>${esc(erro?.message || 'Tente outra foto, com mais luz e o documento inteiro.')}</span>
        <div class="escanear-escolha">
          <button class="btn btn-primario btn-grande" type="button" data-tentar-outra>${icon('camera', 20)} Tirar outra</button>
          <button class="btn btn-secundario btn-grande" type="button" data-abrir-nota>Abrir como nota</button>
        </div>
      </div>
    </div>`;
  main.querySelector('[data-tentar-outra]')?.addEventListener('click', () => {
    renderEscanear(main, { esperaAutomaticoMs: 800 });
  });
  main.querySelector('[data-abrir-nota]')?.addEventListener('click', () => {
    guardarFotoPendente(arquivo);
    location.hash = '#/nova';
  });
}

function telaPrevia(main) {
  pararCamera();
  main.innerHTML = `
    <div class="escanear" role="dialog" aria-label="Foto capturada">
      <img class="escanear-previa" src="${esc(fotoCapturada.url)}" alt="Foto do documento capturado" />
      <div class="escanear-barra escanear-barra-baixo">
        <button class="btn btn-secundario" type="button" data-tirar-outra>${icon('camera', 18)} Tirar outra</button>
        <button class="btn btn-primario" type="button" data-usar-foto>${icon('check', 18)} Usar foto</button>
      </div>
    </div>`;
  main.querySelector('[data-usar-foto]')?.addEventListener('click', (e) => {
    if (!botaoOcupado(e.currentTarget, 'Identificando…')) return;
    const arquivo = fotoCapturada.arquivo;
    fotoCapturada = null;
    entregar(main, arquivo);
  });
  main.querySelector('[data-tirar-outra]')?.addEventListener('click', () => {
    fotoCapturada = null;
    // Rearma o automático com folga para não recapturar o mesmo enquadramento.
    renderEscanear(main, { esperaAutomaticoMs: 1600 });
  });
}

async function capturar(main, video) {
  const largura = video.videoWidth;
  const altura = video.videoHeight;
  if (!largura || !altura) return;
  const canvas = document.createElement('canvas');
  canvas.width = largura;
  canvas.height = altura;
  canvas.getContext('2d').drawImage(video, 0, 0, largura, altura);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!blob) {
    telaFallback(main, 'Não foi possível capturar a foto. Use o botão Tirar foto abaixo.');
    return;
  }
  const arquivo = new File([blob], `documento-${Date.now()}.jpg`, { type: 'image/jpeg' });
  fotoCapturada = { arquivo, url: URL.createObjectURL(blob) };
  telaPrevia(main);
}

export async function renderEscanear(main, opcoes = {}) {
  fotoCapturada = null;
  pararCamera();

  if (!navigator.mediaDevices?.getUserMedia) {
    telaFallback(
      main,
      'Este navegador não abre a câmera dentro da página. O botão abaixo abre a câmera do aparelho.'
    );
    return;
  }

  main.innerHTML = `
    <div class="escanear" role="dialog" aria-label="Escanear documento com a câmera">
      <video class="escanear-video" data-video autoplay playsinline muted></video>
      <div class="escanear-guia" data-guia aria-hidden="true"><span>Enquadre o documento inteiro</span></div>
      <div class="escanear-barra escanear-barra-topo">
        <a class="escanear-botao-redondo" href="#/inicio" aria-label="Cancelar e voltar">${icon('x', 20)}</a>
        <strong>Escanear</strong>
        <button class="escanear-botao-redondo" type="button" data-lanterna aria-label="Lanterna" hidden>${icon('raio', 20)}</button>
        <span class="escanear-espaco" data-lanterna-espaco></span>
      </div>
      <p class="escanear-status" data-status role="status">Abrindo a câmera…</p>
      <div class="escanear-progresso" data-progresso aria-hidden="true"><span></span></div>
      <div class="escanear-barra escanear-barra-baixo">
        <button class="escanear-automatico ligada" type="button" data-automatico aria-pressed="true">Automático</button>
        <button class="escanear-capturar" type="button" data-capturar aria-label="Capturar foto" disabled></button>
        <span class="escanear-espaco-largo" aria-hidden="true"></span>
      </div>
    </div>`;

  const video = main.querySelector('[data-video]');
  const status = main.querySelector('[data-status]');
  const botaoCapturar = main.querySelector('[data-capturar]');
  const botaoLanterna = main.querySelector('[data-lanterna]');

  let novoStream;
  try {
    novoStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 2560 },
        height: { ideal: 1440 },
      },
    });
  } catch (erro) {
    // Usuário pode ter saído da tela enquanto a permissão era pedida.
    if (!location.hash.startsWith('#/escanear')) return;
    telaFallback(main, mensagemErro(erro));
    return;
  }

  if (!location.hash.startsWith('#/escanear')) {
    novoStream.getTracks().forEach((track) => track.stop());
    return;
  }

  stream = novoStream;
  video.srcObject = stream;
  try {
    await video.play();
  } catch {
    // autoplay com muted+playsinline costuma passar; se não, o toque captura igual
  }
  if (botaoCapturar) botaoCapturar.disabled = false;
  botaoCapturar?.addEventListener('click', () => capturar(main, video));

  // Captura automática ao mirar: analisa quadros reduzidos (nada vai para a
  // IA durante a mira) e captura sozinho quando a nota fica enquadrada e
  // firme o bastante — progresso acumulado com histerese (atualizarProgresso),
  // para tremida e autofoco não zerarem a contagem. Botão manual sempre vale.
  const guia = main.querySelector('[data-guia]');
  const botaoAutomatico = main.querySelector('[data-automatico]');
  const barraProgresso = main.querySelector('[data-progresso] span');
  const META_FIRMEZA_MS = 750;
  let automatico = true;
  let capturando = false;
  let quadroAnterior = null;
  let progresso = 0;
  let ultimoQuadroEm = 0;
  let mirandoDesde = Date.now();
  const naoAntesDe = Date.now() + Math.max(700, opcoes.esperaAutomaticoMs || 0);
  const tela = document.createElement('canvas');
  tela.width = 160;
  tela.height = 120;
  const ctx = tela.getContext('2d', { willReadFrequently: true });

  const definirStatus = (texto) => {
    if (status && status.textContent !== texto) status.textContent = texto;
  };
  const desenharProgresso = () => {
    if (barraProgresso) {
      barraProgresso.style.width = `${Math.min(100, (progresso / META_FIRMEZA_MS) * 100)}%`;
    }
  };
  definirStatus('Mire na nota ou no boleto — a foto sai sozinha quando estiver firme.');

  const analisar = () => {
    if (!automatico || capturando || !stream) return;
    if (!video.videoWidth || video.readyState < 2) return;
    // Recorta o centro do quadro (a guia) para o canvas leve.
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    ctx.drawImage(video, vw * 0.05, vh * 0.05, vw * 0.9, vh * 0.85, 0, 0, tela.width, tela.height);
    let dados;
    try {
      dados = ctx.getImageData(0, 0, tela.width, tela.height).data;
    } catch {
      return;
    }
    const cinza = new Uint8ClampedArray(tela.width * tela.height);
    for (let i = 0, j = 0; i < dados.length; i += 4, j++) {
      cinza[j] = (dados[i] * 0.299 + dados[i + 1] * 0.587 + dados[i + 2] * 0.114) | 0;
    }
    const r = analisarQuadro(cinza, tela.width, tela.height, quadroAnterior);
    quadroAnterior = cinza;

    const agora = Date.now();
    const dt = ultimoQuadroEm ? Math.min(400, agora - ultimoQuadroEm) : 150;
    ultimoQuadroEm = agora;
    if (agora >= naoAntesDe) progresso = atualizarProgresso(progresso, r, dt);
    desenharProgresso();

    guia?.classList.toggle('detectada', r.documento);
    guia?.classList.toggle('quase', !r.documento && r.quaseDocumento);
    if (r.documento) mirandoDesde = agora;

    if (progresso >= META_FIRMEZA_MS && agora >= naoAntesDe) {
      capturando = true;
      pararAutomatico();
      definirStatus('Capturando…');
      guia?.classList.add('capturando');
      try {
        navigator.vibrate?.(60);
      } catch {
        // vibração é só um reforço
      }
      capturar(main, video);
      return;
    }
    if (r.documento) {
      definirStatus(
        progresso > META_FIRMEZA_MS * 0.45
          ? 'Quase lá — mantenha firme…'
          : 'Documento detectado — mantenha firme…'
      );
    } else if (r.quaseDocumento) {
      definirStatus('Quase lá — aproxime o documento e preencha a guia.');
    } else if (agora - mirandoDesde > 6000) {
      definirStatus('Não estou vendo o documento. Aproxime, preencha a guia e procure mais luz.');
    } else {
      definirStatus('Mire na nota ou no boleto — a foto sai sozinha quando estiver firme.');
    }
  };

  timerAutomatico = setInterval(analisar, 150);
  botaoAutomatico?.addEventListener('click', () => {
    automatico = !automatico;
    progresso = 0;
    quadroAnterior = null;
    ultimoQuadroEm = 0;
    mirandoDesde = Date.now();
    desenharProgresso();
    botaoAutomatico.classList.toggle('ligada', automatico);
    botaoAutomatico.setAttribute('aria-pressed', String(automatico));
    guia?.classList.remove('detectada', 'quase', 'capturando');
    definirStatus(
      automatico
        ? 'Mire na nota ou no boleto — a foto sai sozinha quando estiver firme.'
        : 'Aponte para o documento e toque no botão para capturar.'
    );
  });

  // Lanterna só aparece onde o aparelho/navegador suporta (Android Chrome).
  const track = stream.getVideoTracks()[0];
  const capacidades = track?.getCapabilities?.() || {};
  if (capacidades.torch && botaoLanterna) {
    botaoLanterna.hidden = false;
    main.querySelector('[data-lanterna-espaco]')?.remove();
    botaoLanterna.addEventListener('click', async () => {
      try {
        lanternaLigada = !lanternaLigada;
        await track.applyConstraints({ advanced: [{ torch: lanternaLigada }] });
        botaoLanterna.classList.toggle('ligada', lanternaLigada);
        botaoLanterna.setAttribute('aria-pressed', String(lanternaLigada));
      } catch {
        lanternaLigada = false;
        botaoLanterna.hidden = true;
      }
    });
  }
}
