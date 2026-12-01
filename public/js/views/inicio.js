import { api, aiConfigurada, esc, fmtMesCurto, fmtMesLongo, fmtMoeda, icon } from '../comum.js';
import { estado } from '../estado.js';
import { linhaNota, vazioNotas } from '../componentes.js';

function montarHero() {
  return `
    <section class="hero">
      <div class="hero-texto">
        <span class="eyebrow">${icon('raio', 14)} Controle de notas</span>
        <h1>Fotografe a nota.<br />A IA organiza o resto.</h1>
        <p>Valor, produtos, data e tributos salvos em segundos, com a foto original anexada para conferir quando quiser.</p>
        <div class="hero-acoes">
          <a class="btn btn-on-accent" href="#/nova">${icon('camera', 18)} Fotografar nota</a>
          <a class="btn btn-on-accent-ghost" href="#/notas">${icon('lista', 18)} Ver todas</a>
        </div>
      </div>
      <div class="hero-arte" aria-hidden="true">
        <div class="hero-recibo">
          <div class="hero-recibo-linha media"></div>
          <div class="hero-recibo-linha curta"></div>
          <div class="hero-recibo-linha"></div>
          <div class="hero-recibo-linha media"></div>
          <div class="hero-recibo-linha curta"></div>
          <div class="hero-recibo-linha"></div>
          <div class="hero-recibo-linha total"></div>
          <span class="hero-recibo-selo">${icon('check', 22)}</span>
        </div>
      </div>
    </section>`;
}

function montarAvisoIA() {
  if (aiConfigurada(estado.config?.ai)) return '';

  return `
    <div class="aviso aviso-ia mt-16">
      ${icon('brilho', 20)}
      <div>
        <strong>Leitura automática com IA desativada.</strong>
        Conecte um provedor de IA para preencher valor, produtos, data e tributos a partir da foto.
        <a href="#/config">Configurar agora</a>
      </div>
    </div>`;
}

function montarStats(stats) {
  return `
    <div class="stats-grid">
      <div class="stat destaque">
        <span class="stat-rotulo">${icon('calendario', 14)} Total do mês</span>
        <strong>${fmtMoeda(stats.doMes.total)}</strong>
        <small>${fmtMesLongo(stats.mesAtual)}</small>
      </div>
      <div class="stat">
        <span class="stat-rotulo">${icon('recibo', 14)} Notas no mês</span>
        <strong>${stats.doMes.qtd}</strong>
        <small>${stats.doMes.qtd === 1 ? 'nota registrada' : 'notas registradas'}</small>
      </div>
      <div class="stat">
        <span class="stat-rotulo">${icon('info', 14)} Tributos do mês</span>
        <strong>${fmtMoeda(stats.doMes.tributos)}</strong>
        <small>conforme destacado nas notas</small>
      </div>
      <div class="stat">
        <span class="stat-rotulo">${icon('check', 14)} Para conferir</span>
        <strong>${stats.pendentes}</strong>
        <small>${stats.pendentes === 1 ? 'nota aguardando revisão' : 'notas aguardando revisão'}</small>
      </div>
    </div>`;
}

function montarGrafico(stats) {
  const maior = Math.max(...stats.meses.map((m) => Number(m.total) || 0), 1);

  const barras = stats.meses
    .map((mes) => {
      const total = Number(mes.total) || 0;
      const altura = total > 0 ? Math.max(5, Math.round((total / maior) * 100)) : 2;
      const atual = mes.mes === stats.mesAtual ? 'atual' : '';
      return `
        <div class="barra-col ${atual}" title="${esc(fmtMesCurto(mes.mes))}: ${fmtMoeda(total)} em ${mes.qtd} nota(s)">
          <div class="barra-trilha">
            <div class="barra" style="height:${altura}%"></div>
          </div>
          <span class="barra-rotulo">${esc(fmtMesCurto(mes.mes).split('/')[0])}</span>
        </div>`;
    })
    .join('');

  return `
    <section class="card">
      <div class="card-cabecalho">
        <div>
          <h2>Últimos 6 meses</h2>
          <p>Total gasto por mês</p>
        </div>
        <span class="chip">${fmtMoeda(stats.meses.reduce((s, m) => s + Number(m.total || 0), 0))}</span>
      </div>
      <div class="barras">${barras}</div>
    </section>`;
}

function montarCategorias(stats) {
  const maior = Math.max(...stats.categorias.map((c) => Number(c.total) || 0), 1);

  const itens = stats.categorias.length
    ? stats.categorias
        .map((cat) => {
          const total = Number(cat.total) || 0;
          const largura = total > 0 ? Math.max(4, Math.round((total / maior) * 100)) : 0;
          return `
            <div class="categoria-item">
              <strong>${esc(cat.categoria)}</strong>
              <span class="valor">${fmtMoeda(total)}</span>
              <div class="categoria-barra"><span style="width:${largura}%"></span></div>
            </div>`;
        })
        .join('')
    : '<p class="texto-fraco" style="font-size:.84rem">As categorias aparecem depois que você registrar notas neste mês.</p>';

  return `
    <section class="card">
      <div class="card-cabecalho">
        <div>
          <h2>Por categoria</h2>
          <p>${esc(fmtMesLongo(stats.mesAtual))}</p>
        </div>
      </div>
      <div class="lista-categorias">${itens}</div>
    </section>`;
}

export async function renderInicio(main) {
  const [stats, lista] = await Promise.all([
    api('/api/estatisticas'),
    api('/api/notas?limite=5'),
  ]);

  const recentes = lista.notas.length
    ? `<div class="lista-notas">${lista.notas.map(linhaNota).join('')}</div>`
    : vazioNotas();

  main.innerHTML = `
    <div class="pagina">
      ${montarHero()}
      ${montarAvisoIA()}
      ${montarStats(stats)}
      <div class="grade-2">
        ${montarGrafico(stats)}
        ${montarCategorias(stats)}
      </div>
      <section class="card mt-16">
        <div class="card-cabecalho">
          <div>
            <h2>Notas recentes</h2>
            <p>As últimas que você registrou</p>
          </div>
          <a class="btn btn-fantasma btn-pequeno" href="#/notas">Ver todas ${icon('seta', 15)}</a>
        </div>
        ${recentes}
      </section>
    </div>`;
}
