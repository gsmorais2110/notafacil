import { esc, icon } from '../comum.js';
import { guardarFotoPendente } from '../foto-pendente.js';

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
// olhando só a região da guia. Documento = textura de texto (bordas),
// contraste e papel claro ocupando boa parte da guia; mesa vazia/parede
// têm pouca borda e pouco contraste. Estabilidade = diferença média baixa
// para o quadro anterior. Puro e testável, sem enviar nada para a IA.
export function analisarQuadro(cinza, largura, altura, anterior = null) {
  const x0 = Math.floor(largura * 0.1);
  const x1 = Math.floor(largura * 0.9);
  const y0 = Math.floor(altura * 0.12);
  const y1 = Math.floor(altura * 0.78);
  let soma = 0;
  let soma2 = 0;
  let claros = 0;
  let escuros = 0;
  let bordas = 0;
  let comparados = 0;
  let diferenca = 0;
  let total = 0;

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * largura + x;
      const v = cinza[i];
      soma += v;
      soma2 += v * v;
      total++;
      if (v > 170) claros++;
      if (v < 90) escuros++;
      if (x + 1 < x1 && Math.abs(cinza[i + 1] - v) > 38) bordas++;
      if (y + 1 < y1 && Math.abs(cinza[i + largura] - v) > 38) bordas++;
      if (anterior) {
        diferenca += Math.abs(v - anterior[i]);
        comparados++;
      }
    }
  }

  const media = total ? soma / total : 0;
  const desvio = total ? Math.sqrt(Math.max(0, soma2 / total - media * media)) : 0;
  const densidadeBordas = total ? bordas / total : 0;
  const fracaoClaros = total ? claros / total : 0;
  const fracaoEscuros = total ? escuros / total : 0;
  const diferencaMedia = comparados ? diferenca / comparados : Infinity;

  const documento =
    densidadeBordas > 0.055 &&
    desvio > 34 &&
    fracaoClaros > 0.22 &&
    fracaoEscuros > 0.015;
  const estavel = diferencaMedia < 5.5;

  return { documento, estavel, densidadeBordas, desvio, fracaoClaros, fracaoEscuros, diferencaMedia };
}

// Sair da rota (voltar, menu, atalho) desliga a câmera na hora.
window.addEventListener('hashchange', () => {
  if (!location.hash.startsWith('#/escanear')) pararCamera();
});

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
          <h1>Escanear nota</h1>
          <p class="subtitulo">Fotografe o cupom inteiro, com o valor total visível.</p>
        </div>
      </div>
      <div class="upload-card">
        <span class="upload-icone">${icon('camera', 31)}</span>
        <h2>Tirar foto da nota</h2>
        <p>${esc(mensagem)}</p>
        <div class="upload-acoes">
          <label class="btn btn-primario btn-anexar" data-camera><input class="input-arquivo" type="file" accept="image/*" capture="environment" data-input-escanear aria-label="Tirar foto" />${icon('camera', 19)} Tirar foto</label>
          <label class="btn btn-secundario btn-anexar" data-galeria><input class="input-arquivo" type="file" accept="image/*" data-input-escanear aria-label="Escolher imagem" />${icon('imagem', 19)} Escolher imagem</label>
        </div>
        <p class="upload-dica">Depois de fotografar, a IA lê a nota automaticamente e você só confere.</p>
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
  guardarFotoPendente(arquivo);
  location.hash = '#/nova';
}

function telaPrevia(main) {
  pararCamera();
  main.innerHTML = `
    <div class="escanear" role="dialog" aria-label="Foto capturada">
      <img class="escanear-previa" src="${esc(fotoCapturada.url)}" alt="Foto da nota capturada" />
      <div class="escanear-barra escanear-barra-baixo">
        <button class="btn btn-secundario" type="button" data-tirar-outra>${icon('camera', 18)} Tirar outra</button>
        <button class="btn btn-primario" type="button" data-usar-foto>${icon('check', 18)} Usar foto</button>
      </div>
    </div>`;
  main.querySelector('[data-usar-foto]')?.addEventListener('click', () => {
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
  const arquivo = new File([blob], `nota-${Date.now()}.jpg`, { type: 'image/jpeg' });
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
    <div class="escanear" role="dialog" aria-label="Escanear nota com a câmera">
      <video class="escanear-video" data-video autoplay playsinline muted></video>
      <div class="escanear-guia" data-guia aria-hidden="true"><span>Enquadre a nota inteira</span></div>
      <div class="escanear-barra escanear-barra-topo">
        <a class="escanear-botao-redondo" href="#/inicio" aria-label="Cancelar e voltar">${icon('x', 20)}</a>
        <strong>Escanear nota</strong>
        <button class="escanear-botao-redondo" type="button" data-lanterna aria-label="Lanterna" hidden>${icon('raio', 20)}</button>
        <span class="escanear-espaco" data-lanterna-espaco></span>
      </div>
      <p class="escanear-status" data-status role="status">Abrindo a câmera…</p>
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
  // IA durante a mira) e captura sozinho quando a nota está enquadrada e
  // firme por ~0,8 s. Botão manual continua valendo a qualquer momento.
  const guia = main.querySelector('[data-guia]');
  const botaoAutomatico = main.querySelector('[data-automatico]');
  let automatico = true;
  let capturando = false;
  let quadroAnterior = null;
  let firmeDesde = 0;
  const naoAntesDe = Date.now() + Math.max(900, opcoes.esperaAutomaticoMs || 0);
  const tela = document.createElement('canvas');
  tela.width = 160;
  tela.height = 120;
  const ctx = tela.getContext('2d', { willReadFrequently: true });

  const definirStatus = (texto) => {
    if (status && status.textContent !== texto) status.textContent = texto;
  };
  definirStatus('Mire na nota — a foto sai sozinha quando estiver firme.');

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

    guia?.classList.toggle('detectada', r.documento);
    if (!r.documento) {
      firmeDesde = 0;
      definirStatus('Mire na nota — a foto sai sozinha quando estiver firme.');
      return;
    }
    if (!r.estavel) {
      firmeDesde = 0;
      definirStatus('Nota detectada — mantenha firme…');
      return;
    }
    if (!firmeDesde) firmeDesde = Date.now();
    definirStatus('Mantenha firme…');
    if (Date.now() - firmeDesde >= 800 && Date.now() >= naoAntesDe) {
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
    }
  };

  timerAutomatico = setInterval(analisar, 200);
  botaoAutomatico?.addEventListener('click', () => {
    automatico = !automatico;
    firmeDesde = 0;
    quadroAnterior = null;
    botaoAutomatico.classList.toggle('ligada', automatico);
    botaoAutomatico.setAttribute('aria-pressed', String(automatico));
    guia?.classList.remove('detectada', 'capturando');
    definirStatus(
      automatico
        ? 'Mire na nota — a foto sai sozinha quando estiver firme.'
        : 'Aponte para a nota e toque no botão para capturar.'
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
