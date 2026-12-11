import { esc, icon } from '../comum.js';
import { guardarFotoPendente } from '../foto-pendente.js';

// Tela de escaneamento (#/escanear): abre a câmera traseira direto, captura
// a nota e entrega o arquivo para o editor de nova nota (que anexa e dispara
// a leitura automática da IA). Sem getUserMedia ou sem permissão, cai para o
// botão grande com input capture, que abre a câmera nativa do aparelho.

let stream = null;
let fotoCapturada = null; // { arquivo, url }
let lanternaLigada = false;

function pararCamera() {
  if (stream) {
    stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  lanternaLigada = false;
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
    renderEscanear(main);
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

export async function renderEscanear(main) {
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
      <div class="escanear-guia" aria-hidden="true"><span>Enquadre a nota inteira</span></div>
      <div class="escanear-barra escanear-barra-topo">
        <a class="escanear-botao-redondo" href="#/inicio" aria-label="Cancelar e voltar">${icon('x', 20)}</a>
        <strong>Escanear nota</strong>
        <button class="escanear-botao-redondo" type="button" data-lanterna aria-label="Lanterna" hidden>${icon('raio', 20)}</button>
        <span class="escanear-espaco" data-lanterna-espaco></span>
      </div>
      <p class="escanear-status" data-status role="status">Abrindo a câmera…</p>
      <div class="escanear-barra escanear-barra-baixo">
        <button class="escanear-capturar" type="button" data-capturar aria-label="Capturar foto" disabled></button>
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
  if (status) status.textContent = 'Aponte para a nota e toque no botão para capturar.';
  if (botaoCapturar) botaoCapturar.disabled = false;
  botaoCapturar?.addEventListener('click', () => capturar(main, video));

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
