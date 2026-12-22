// Utilidades compartilhadas pela interface.

const ICONES = {
  camera:
    '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"/><circle cx="12" cy="13" r="3"/>',
  imagem:
    '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  lista:
    '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
  inicio:
    '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M9 22V12h6v10"/>',
  ajustes:
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 8.96 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.11 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.05a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1.11Z"/>',
  mais: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  busca: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  voltar: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  lixeira:
    '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  editar:
    '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alerta:
    '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  seta: '<path d="m9 18 6-6-6-6"/>',
  baixar:
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  brilho:
    '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>',
  olho:
    '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  olhofechado:
    '<path d="m3 3 18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17.8 17.8 0 0 1-2.2 3.2"/><path d="M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10.8 10.8 0 0 0 4.1-.8"/>',
  recibo:
    '<path d="M5 2.8v18.4l1.8-.9 1.8.9 1.8-.9 1.8.9 1.8-.9 1.8.9 1.8-.9 1.8.9V2.8l-1.8.9-1.8-.9-1.8.9-1.8-.9-1.8.9-1.8-.9-1.8.9Z"/><path d="M8.5 8h7"/><path d="M8.5 11.6h7"/><path d="M8.5 15.2h4.5"/>',
  calendario:
    '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  raio: '<path d="M13 2 3 14h8l-1 8 10-12h-8l1-8Z"/>',
  pasta:
    '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.2 3.9A2 2 0 0 0 7.5 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  setabaixo: '<path d="m6 9 6 6 6-6"/>',
  filtro: '<path d="M22 3H2l8 9.5V19l4 2v-8.5L22 3Z"/>',
  cadeado:
    '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  documento:
    '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M9 13h6"/><path d="M9 17h6"/>',
  copiar:
    '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
};

export const CATEGORIAS = [
  'Mercadorias',
  'Alimentação',
  'Bebidas',
  'Limpeza',
  'Embalagens',
  'Insumos',
  'Equipamentos',
  'Serviços',
  'Transporte',
  'Outros',
];

export const TIPOS = ['NFC-e', 'NF-e', 'Cupom fiscal', 'Recibo', 'Boleto', 'Fatura', 'Conta de consumo', 'Outro'];

export const FORMAS = [
  'Dinheiro',
  'PIX',
  'Cartão de crédito',
  'Cartão de débito',
  'Boleto',
  'Transferência',
  'Outro',
];

export const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const MESES_LONGOS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

export function icon(nome, tamanho = 20, classe = '') {
  const desenho = ICONES[nome] || '';
  return `<svg class="icone ${classe}" width="${tamanho}" height="${tamanho}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${desenho}</svg>`;
}

export function esc(valor) {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const numeroFmt = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function fmtMoeda(valor) {
  return moeda.format(Number(valor) || 0);
}

export function movimentoReduzido() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

// Contador rolando nos totais: elementos com data-contador="valor" sobem
// (ou descem) até o valor real em ~650 ms, partindo do último valor da
// mesma chave (filtro novo rola do total anterior para o novo). O HTML já
// nasce com o valor final; em prefers-reduced-motion nada se move.
const ultimosTotais = new Map();

export function animarTotais(raiz = document) {
  raiz.querySelectorAll('[data-contador]').forEach((el) => {
    const destino = Number(el.dataset.contador) || 0;
    const formato = el.dataset.contadorFormato || 'moeda';
    const chave = el.dataset.contadorChave || '';
    const formatar = (v) => (formato === 'inteiro' ? String(Math.round(v)) : fmtMoeda(v));
    const inicio = chave && ultimosTotais.has(chave) ? ultimosTotais.get(chave) : 0;
    if (chave) ultimosTotais.set(chave, destino);
    el.setAttribute('aria-label', formatar(destino));
    if (movimentoReduzido() || inicio === destino) {
      el.textContent = formatar(destino);
      return;
    }
    const duracao = 650;
    const comeco = performance.now();
    el.textContent = formatar(inicio);
    const passo = (agora) => {
      if (!el.isConnected) return;
      const p = Math.min(1, (agora - comeco) / duracao);
      const suave = 1 - Math.pow(1 - p, 3);
      el.textContent = formatar(inicio + (destino - inicio) * suave);
      if (p < 1) requestAnimationFrame(passo);
      else el.textContent = formatar(destino);
    };
    requestAnimationFrame(passo);
  });
}

export function fmtNumero(valor, casas = 2) {
  return Number(valor || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  });
}

export function fmtValorInput(valor) {
  const n = Number(valor || 0);
  if (!n) return '';
  return numeroFmt.format(n);
}

export function numeroBR(valor) {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : 0;
  let s = String(valor ?? '').trim();
  if (!s) return 0;
  s = s.replace(/[^\d.,-]/g, '');
  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

export function parseISO(iso) {
  if (!iso) return null;
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function hojeISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fmtData(iso, opcoes = {}) {
  const d = parseISO(iso);
  if (!d) return 'Sem data';
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: opcoes.longo ? 'long' : '2-digit',
    year: 'numeric',
    ...(opcoes.longo ? { day: 'numeric' } : {}),
  });
}

export function fmtDataCurta(iso) {
  const d = parseISO(iso);
  if (!d) return 'Sem data';
  return `${String(d.getDate()).padStart(2, '0')} ${MESES_CURTOS[d.getMonth()]}`;
}

export function fmtMesCurto(chave) {
  const [ano, mes] = String(chave || '').split('-');
  if (!ano || !mes) return '';
  return `${MESES_CURTOS[Number(mes) - 1]}/${ano.slice(2)}`;
}

export function fmtMesLongo(chave) {
  const [ano, mes] = String(chave || '').split('-');
  if (!ano || !mes) return '';
  return `${MESES_LONGOS[Number(mes) - 1]} de ${ano}`;
}

export function debounce(fn, espera = 280) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), espera);
  };
}

export class ApiError extends Error {
  constructor(mensagem, status, dados) {
    super(mensagem);
    this.status = status;
    this.dados = dados;
  }
}

export async function api(caminho, opcoes = {}) {
  const headers = { ...(opcoes.headers || {}) };
  if (opcoes.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

  let resposta;
  try {
    resposta = await fetch(caminho, { ...opcoes, headers });
  } catch (erro) {
    if (erro?.name === 'AbortError') throw erro;
    throw new ApiError('Não foi possível conectar ao sistema. Verifique se o servidor está rodando.', 0);
  }

  let dados = null;
  const tipo = resposta.headers.get('content-type') || '';
  if (tipo.includes('application/json')) {
    try {
      dados = await resposta.json();
    } catch {
      dados = null;
    }
  }

  if (resposta.status === 401 && dados?.codigo === 'nao_autenticado') {
    const voltar = encodeURIComponent(location.pathname + location.hash);
    location.replace(`/entrar?voltar=${voltar}`);
    throw new ApiError('Sua sessão expirou. Entre novamente.', 401, dados);
  }

  if (!resposta.ok) {
    throw new ApiError(dados?.erro || 'Não foi possível concluir a operação.', resposta.status, dados);
  }

  return dados;
}

export async function sair() {
  try {
    await fetch('/api/sair', { method: 'POST', headers: { Accept: 'application/json' } });
  } catch {
    // segue para a tela de entrada mesmo sem rede
  }
  location.replace('/entrar');
}

export function toast(mensagem, tipo = 'ok', duracao = 4200) {
  const container = document.getElementById('toasts');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${tipo}`;
  const nomeIcone = tipo === 'erro' ? 'alerta' : tipo === 'info' ? 'info' : 'check';
  el.innerHTML = `${icon(nomeIcone, 18)}<span>${esc(mensagem)}</span>`;
  container.appendChild(el);

  const remover = () => {
    el.classList.add('saindo');
    setTimeout(() => el.remove(), 220);
  };
  el.addEventListener('click', remover);
  setTimeout(remover, duracao);
}


// Botões úteis (esboço aprovado): spinner + trava de toque duplo, check
// no sucesso, tremer no erro com a causa no toast e Copiado com fallback
// selecionado. Clique simples sempre; prefers-reduced-motion desliga o
// movimento pela regra global do CSS e encurta as esperas de check aqui.

export function tremer(el) {
  if (!el) return;
  el.classList.remove('tremer');
  void el.offsetWidth;
  el.classList.add('tremer');
  setTimeout(() => el.classList.remove('tremer'), 450);
}

export function marcarInvalido(el, mensagem) {
  if (el) {
    el.classList.add('campo-invalido');
    el.setAttribute('aria-invalid', 'true');
    el.addEventListener('input', () => {
      el.classList.remove('campo-invalido');
      el.removeAttribute('aria-invalid');
    }, { once: true });
    tremer(el.closest('.campo') || el);
    el.focus({ preventScroll: false });
  }
  if (mensagem) toast(mensagem, 'erro');
}

// Trava o botão com spinner enquanto a operação roda (toque duplo não
// envia duas vezes). Devolve função que restaura o rótulo original.
export function botaoOcupado(botao, rotulo) {
  if (!botao) return () => {};
  if (botao.dataset.ocupado === '1') return null;
  const original = botao.innerHTML;
  botao.dataset.ocupado = '1';
  botao.disabled = true;
  botao.setAttribute('aria-busy', 'true');
  botao.innerHTML = `<span class="spinner pequeno" aria-hidden="true"></span> ${esc(rotulo)}`;
  return () => {
    delete botao.dataset.ocupado;
    botao.disabled = false;
    botao.removeAttribute('aria-busy');
    if (botao.isConnected) botao.innerHTML = original;
  };
}

// Check no botão antes de seguir (salvar, pagar, entrar). Espera curta
// só pra leitura do retorno; em movimento reduzido não espera.
export async function botaoCheck(botao, rotulo, esperaMs = 650) {
  if (!botao) return;
  botao.disabled = true;
  botao.removeAttribute('aria-busy');
  botao.classList.add('btn-sucesso');
  botao.innerHTML = `<span aria-hidden="true">✓</span> ${esc(rotulo)}`;
  if (!movimentoReduzido() && esperaMs > 0) {
    await new Promise((r) => setTimeout(r, esperaMs));
  }
}

// Copia com retorno ✓ Copiado no próprio botão. Se o navegador barrar a
// cópia automática, o código aparece num campo selecionado pra copiar
// na mão (fallback do esboço), com a causa no toast.
export async function copiarComRetorno(botao, texto, rotulo = 'Código') {
  let copiado = false;
  try {
    await navigator.clipboard.writeText(texto);
    copiado = true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = texto;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      copiado = document.execCommand('copy');
      area.remove();
    } catch { copiado = false; }
  }
  if (botao) {
    const original = botao.innerHTML;
    botao.classList.add('btn-sucesso');
    botao.innerHTML = '<span aria-hidden="true">✓</span> Copiado';
    setTimeout(() => {
      botao.classList.remove('btn-sucesso');
      if (botao.isConnected) botao.innerHTML = original;
    }, 2000);
  }
  if (copiado) {
    toast(rotulo + ' copiado. Cole no app do banco para pagar.');
  } else if (botao) {
    botao.parentElement?.querySelector('.codigo-fallback')?.remove();
    const campo = document.createElement('input');
    campo.className = 'codigo-fallback';
    campo.readOnly = true;
    campo.value = texto;
    campo.setAttribute('aria-label', rotulo + ' (copie manualmente)');
    botao.insertAdjacentElement('afterend', campo);
    campo.focus();
    campo.select();
    toast('Não consegui copiar automaticamente. O código ficou selecionado, copie na mão.', 'erro');
  }
  return copiado;
}

export function dataValidaISO(valor) {
  const m = String(valor || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
}

// Mesma régua do servidor (src/codigo-pagamento.mjs): Pix 000201 só com
// EMV íntegro e CRC16 certo; linha digitável só com 47/48 dígitos.
// Outro código manual continua aceito, como antes. Devolve '' se ok ou
// a causa pra mostrar tremendo no campo.
export function causaCodigoInvalido(codigo) {
  const bruto = String(codigo ?? '').trim();
  if (!bruto) return '';
  if (bruto.startsWith('000201')) {
    if (bruto.length < 40 || bruto.length > 600) return 'O Pix está truncado ou longo demais. Confira o código inteiro.';
    const campos = new Map();
    let pos = 0;
    while (pos < bruto.length) {
      if (pos + 4 > bruto.length) return 'O Pix está truncado ou corrompido. Confira o código inteiro.';
      const id = bruto.slice(pos, pos + 2);
      const tamanho = Number(bruto.slice(pos + 2, pos + 4));
      if (!/^\d{2}$/.test(id) || !Number.isInteger(tamanho) || pos + 4 + tamanho > bruto.length) {
        return 'O Pix está truncado ou corrompido. Confira o código inteiro.';
      }
      campos.set(id, bruto.slice(pos + 4, pos + 4 + tamanho));
      pos += 4 + tamanho;
    }
    const conta = campos.get('26') || '';
    if (!conta.toLowerCase().includes('br.gov.bcb.pix')) return 'Esse código não é um Pix copia e cola válido.';
    const crcInformado = campos.get('63') || '';
    if (!/^[0-9A-Fa-f]{4}$/.test(crcInformado) || !bruto.endsWith(crcInformado)) {
      return 'O Pix não termina com o CRC de conferência. Confira o código inteiro.';
    }
    let crc = 0xffff;
    const texto = bruto.slice(0, -4);
    for (let i = 0; i < texto.length; i++) {
      crc ^= texto.charCodeAt(i) << 8;
      for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    if (crc.toString(16).toUpperCase().padStart(4, '0') !== crcInformado.toUpperCase()) {
      return 'O CRC do Pix não confere: algum caractere foi copiado errado.';
    }
    return '';
  }
  if (/^[\d.\s-]+$/.test(bruto)) {
    const digitos = bruto.replace(/\D/g, '');
    if (digitos.length !== 47 && digitos.length !== 48) {
      return `A linha digitável tem ${digitos.length} dígitos; o certo é 47 ou 48. Confira o boleto.`;
    }
  }
  return '';
}

export function aiConfigurada(ai) {
  if (!ai || !ai.base_url || !ai.model) return false;
  if (ai.has_key) return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?(\/|$)/i.test(ai.base_url);
}

export function fecharModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
  document.body.style.overflow = '';
}

export function abrirZoom(url, alt = 'Foto da nota') {
  const root = document.getElementById('modal-root');
  if (!root) return;
  document.body.style.overflow = 'hidden';
  root.innerHTML = `
    <div class="modal-foto" role="dialog" aria-modal="true" aria-label="${esc(alt)}">
      <div class="modal-foto-topo">
        <button class="btn-icone" type="button" data-fechar-modal aria-label="Fechar">${icon('x', 20)}</button>
      </div>
      <img src="${esc(url)}" alt="${esc(alt)}" />
    </div>`;

  const fechar = () => fecharModal();
  root.querySelector('[data-fechar-modal]')?.addEventListener('click', fechar);
  root.querySelector('.modal-foto')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) fechar();
  });
  const aoTeclar = (e) => {
    if (e.key === 'Escape') {
      fechar();
      document.removeEventListener('keydown', aoTeclar);
    }
  };
  document.addEventListener('keydown', aoTeclar);
}

export function confirmar({ titulo, texto, confirmar = 'Confirmar', perigo = true }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    if (!root) {
      resolve(false);
      return;
    }
    document.body.style.overflow = 'hidden';
    root.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="titulo-confirmar">
        <div class="modal-caixa">
          <h2 id="titulo-confirmar">${esc(titulo)}</h2>
          <p>${esc(texto)}</p>
          <div class="modal-acoes">
            <button class="btn btn-secundario" type="button" data-cancelar>Cancelar</button>
            <button class="btn ${perigo ? 'btn-perigo' : 'btn-primario'}" type="button" data-confirmar>${esc(confirmar)}</button>
          </div>
        </div>
      </div>`;

    const finalizar = (valor) => {
      fecharModal();
      resolve(valor);
    };

    root.querySelector('[data-cancelar]')?.addEventListener('click', () => finalizar(false));
    root.querySelector('[data-confirmar]')?.addEventListener('click', () => finalizar(true));
    root.querySelector('.modal')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) finalizar(false);
    });

    const aoTeclar = (e) => {
      if (e.key === 'Escape') {
        finalizar(false);
        document.removeEventListener('keydown', aoTeclar);
      }
    };
    document.addEventListener('keydown', aoTeclar);
    root.querySelector('[data-cancelar]')?.focus();
  });
}
