import { esc, icon, sair, toast } from './comum.js';
import { carregarConfig, estado } from './estado.js';
import { renderInicio } from './views/inicio.js';
import { renderNotas } from './views/notas.js';
import { renderEditor } from './views/editor.js';
import { renderDetalhe } from './views/detalhe.js';
import { renderConfig } from './views/config.js';
import { renderRelatorios } from './views/relatorios.js';
import { renderContas } from './views/contas.js';
import { renderCaixa } from './views/caixa.js';
import { renderEscanear } from './views/escanear.js';

const TITULOS = {
  inicio: 'Início',
  notas: 'Notas',
  nova: 'Nova nota',
  editar: 'Editar nota',
  nota: 'Nota',
  config: 'Ajustes',
  relatorios: 'Relatórios',
  contas: 'Notas e contas',
  caixa: 'Caixa',
  escanear: 'Escanear nota',
};

function lerRota() {
  const bruto = location.hash.replace(/^#\/?/, '');
  const [view = 'inicio', id = ''] = bruto.split('/');
  const conhecidas = ['inicio', 'notas', 'nova', 'editar', 'nota', 'config', 'relatorios', 'contas', 'caixa', 'escanear'];
  return {
    view: conhecidas.includes(view) ? view : 'inicio',
    id,
  };
}

function atualizarNav(view) {
  const grupoNotas = view === 'notas' || view === 'nota' || view === 'editar';
  document.querySelectorAll('[data-nav]').forEach((el) => {
    const alvo = el.dataset.nav;
    const ativo =
      alvo === view ||
      (alvo === 'notas' && grupoNotas) ||
      (alvo === 'inicio' && view === 'inicio');
    el.classList.toggle('active', ativo);
    if (ativo) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
}

function paginaErro(erro) {
  return `
    <div class="pagina">
      <div class="vazio">
        <span class="vazio-icone">${icon('alerta', 26)}</span>
        <strong>Não foi possível carregar</strong>
        <p>${esc(erro?.message || 'Tente novamente em instantes.')}</p>
        <button class="btn btn-primario" type="button" data-tentar-novamente>${icon('raio', 18)} Tentar novamente</button>
      </div>
    </div>`;
}

let renderAtual = 0;

export async function render() {
  const { view, id } = lerRota();
  const main = document.getElementById('view');
  if (!main) return;

  atualizarNav(view);
  document.title = `${TITULOS[view] || 'Notas'} — NotaFácil`;

  const token = ++renderAtual;
  document.body.dataset.rota = view;
  main.innerHTML = `
    <div class="carregando-esqueleto" role="status" aria-label="Carregando">
      <span class="esqueleto" style="height:28px;width:min(320px,70%)"></span>
      <span class="esqueleto" style="height:120px"></span>
      <span class="esqueleto" style="height:64px"></span>
      <span class="esqueleto" style="height:64px"></span>
    </div>`;

  try {
    // Reaproveita a config ja carregada: /api/config custa uma ida ao servidor
    // a cada troca de tela sem necessidade. A tela de Ajustes busca de novo.
    await carregarConfig();

    if (token !== renderAtual) return;

    if (view === 'notas') await renderNotas(main);
    else if (view === 'nova') await renderEditor(main, null);
    else if (view === 'editar') await renderEditor(main, id);
    else if (view === 'nota') await renderDetalhe(main, id);
    else if (view === 'relatorios') await renderRelatorios(main);
    else if (view === 'contas') await renderContas(main);
    else if (view === 'caixa') await renderCaixa(main);
    else if (view === 'escanear') await renderEscanear(main);
    else if (view === 'config') await renderConfig(main);
    else await renderInicio(main);

    main.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'auto' });
  } catch (erro) {
    if (token !== renderAtual) return;
    main.innerHTML = paginaErro(erro);
    main.querySelector('[data-tentar-novamente]')?.addEventListener('click', render);
  }
}

window.addEventListener('hashchange', render);

// Gaveta lateral no celular ------------------------------------------------
const corpoMenu = document.body;
const botaoMenu = document.querySelector('[data-menu]');
const menuLateral = document.getElementById('menu-lateral');
const telaCelular = window.matchMedia('(max-width: 880px)');

function menuEstaAberto() {
  return corpoMenu.classList.contains('menu-aberto');
}

function definirMenu(aberto) {
  corpoMenu.classList.toggle('menu-aberto', aberto);
  if (botaoMenu) botaoMenu.setAttribute('aria-expanded', aberto ? 'true' : 'false');
  if (menuLateral && telaCelular.matches) {
    if (aberto) menuLateral.removeAttribute('inert');
    else menuLateral.setAttribute('inert', '');
  }
}

function ajustarMenuAoLayout() {
  if (telaCelular.matches) {
    if (!menuEstaAberto()) menuLateral?.setAttribute('inert', '');
  } else {
    corpoMenu.classList.remove('menu-aberto');
    botaoMenu?.setAttribute('aria-expanded', 'false');
    menuLateral?.removeAttribute('inert');
  }
}

botaoMenu?.addEventListener('click', () => definirMenu(!menuEstaAberto()));
document.querySelectorAll('[data-fechar-menu]').forEach((el) => {
  el.addEventListener('click', () => definirMenu(false));
});
menuLateral?.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => definirMenu(false));
});
window.addEventListener('hashchange', () => definirMenu(false));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menuEstaAberto()) definirMenu(false);
});
telaCelular.addEventListener('change', ajustarMenuAoLayout);
ajustarMenuAoLayout();

document.addEventListener('click', (evento) => {
  const botao = evento.target instanceof Element ? evento.target.closest('[data-sair]') : null;
  if (botao) sair();
});

document.addEventListener('keydown', (e) => {
  const alvo = e.target;
  const digitando =
    alvo instanceof HTMLElement &&
    (alvo.tagName === 'INPUT' ||
      alvo.tagName === 'TEXTAREA' ||
      alvo.tagName === 'SELECT' ||
      alvo.isContentEditable);

  if (digitando) return;

  if (e.key === '/') {
    e.preventDefault();
    const campo = document.querySelector('[data-busca]');
    if (campo) campo.focus();
    else location.hash = '#/notas';
  }

  if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    location.hash = '#/nova';
  }
});

window.addEventListener('offline', () => {
  toast('Sem conexão com o servidor local. Verifique se ele continua rodando.', 'erro');
});
window.addEventListener('online', () => {
  toast('Conexão restabelecida.', 'ok');
});

if (!location.hash) location.hash = '#/inicio';
// descobre papel do usuário (admin vs empresa)
fetch('/api/sessao', { headers: { Accept: 'application/json' } })
  .then((r) => r.json())
  .then((d) => { estado.role = d.role; estado.admin = Boolean(d.admin); })
  .catch(() => {})
  .finally(() => render());
render();
