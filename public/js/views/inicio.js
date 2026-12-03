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


// ---- Contas a pagar na tela inicial ----
function hojeISO() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function em3diasISO() {
  const d = new Date();
  d.setDate(d.getDate() + 3);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function fmtDataConta(s) { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }

function montarContasPagar(contas) {
  const hoje = hojeISO();
  const em3 = em3diasISO();
  const abertas = contas.filter(c => c.status === 'aberta' && c.tipo === 'pagar');
  const vencidas = abertas.filter(c => c.vencimento && c.vencimento < hoje);
  const vencendo = abertas.filter(c => c.vencimento && c.vencimento >= hoje && c.vencimento <= em3);
  const agendadas = abertas.filter(c => c.agendado_em);
  const total = abertas.reduce((s, c) => s + Number(c.valor || 0), 0);

  const alertas = [];
  if (vencidas.length) alertas.push('<span class="conta-alerta alerta-vencida">' + icon('alerta', 15) + ' ' + vencidas.length + ' vencida' + (vencidas.length > 1 ? 's' : '') + '</span>');
  if (vencendo.length) alertas.push('<span class="conta-alerta alerta-vencendo">' + icon('alerta', 15) + ' ' + vencendo.length + ' vencendo em até 3 dias</span>');
  if (agendadas.length) alertas.push('<span class="conta-alerta alerta-agendada">' + icon('calendario', 15) + ' ' + agendadas.length + ' agendada' + (agendadas.length > 1 ? 's' : '') + '</span>');

  // ordenar: vencidas, vencendo, demais
  const ordem = (c) => (c.vencimento && c.vencimento < hoje ? 0 : (c.vencimento && c.vencimento <= em3 ? 1 : 2));
  const lista = [...abertas].sort((a, b) => ordem(a) - ordem(b) || (a.vencimento || '9999').localeCompare(b.vencimento || '9999'));

  const itens = lista.length ? lista.map(c => {
    const vencida = c.vencimento && c.vencimento < hoje;
    const vencendo = !vencida && c.vencimento && c.vencimento <= em3;
    return `
      <article class="conta-item conta-pagar ${vencida ? 'vencida' : ''}" data-conta-id="${c.id}">
        <div class="conta-info">
          <div class="conta-topo">
            <strong>${esc(c.contraparte || 'Sem contraparte')}</strong>
            ${vencida ? '<span class="conta-badge vencida-badge">Vencida</span>' : ''}
            ${!vencida && vencendo ? '<span class="conta-badge alerta-vencendo">Vencendo</span>' : ''}
            ${c.agendado_em ? '<span class="conta-badge alerta-agendada">Agendada ${fmtDataConta(c.agendado_em)}</span>' : ''}
          </div>
          ${c.descricao ? '<p class="conta-desc">' + esc(c.descricao) + '</p>' : ''}
          <div class="conta-meta">
            <span>Venc. ${fmtDataConta(c.vencimento) || '—'}</span>
            ${c.nota_id ? '<a href="#/nota/' + c.nota_id + '">' + icon('nota', 14) + ' Nota #' + c.nota_id + '</a>' : ''}
          </div>
        </div>
        <div class="conta-valor-lado">
          <strong>${fmtMoeda(c.valor)}</strong>
          <div class="acoes-linha">
            <button class="btn btn-primario btn-pequeno" type="button" data-pago="${c.id}">${icon('check', 15)} Pago</button>
            <button class="btn btn-secundario btn-pequeno" type="button" data-agendar="${c.id}">${icon('calendario', 15)} Agendar</button>
          </div>
          <div class="agendar-form" data-agendar-form="${c.id}" hidden>
            <label class="campo-dica">Data de pagamento</label>
            <input type="date" data-agendar-data="${c.id}" value="${esc(c.agendado_em || c.vencimento || hojeISO())}" />
            <button class="btn btn-primario btn-pequeno" type="button" data-agendar-confirmar="${c.id}">Agendar</button>
            ${c.agendado_em ? '<button class="btn btn-fantasma btn-pequeno" type="button" data-agendar-cancelar="' + c.id + '">Limpar agendamento</button>' : ''}
          </div>
        </div>
      </article>`;
  }).join('') : '<p class="texto-fraco" style="font-size:.84rem">Nenhuma conta a pagar em aberto. </p>';

  return `
    <section class="card mt-16 contas-pagar-card" data-contas-pagar>
      <div class="card-cabecalho">
        <div>
          <h2>Contas a pagar</h2>
          <p>Em aberto: <strong>${fmtMoeda(total)}</strong> · ${abertas.length} conta${abertas.length === 1 ? '' : 's'}</p>
        </div>
        <a class="btn btn-fantasma btn-pequeno" href="#/contas">Ver todas ${icon('seta', 15)}</a>
      </div>
      ${alertas.length ? '<div class="conta-alertas">' + alertas.join('') + '</div>' : ''}
      <div class="contas-pagar-lista">${itens}</div>
    </section>`;
}

export async function renderInicio(main) {
  const [stats, lista, contasPagar] = await Promise.all([
    api('/api/estatisticas'),
    api('/api/notas?limite=5'),
    api('/api/contas?tipo=pagar&status=aberta').catch(() => ({ contas: [] })),
  ]);
  const contasAbertas = (contasPagar && contasPagar.contas) || [];

  const recentes = lista.notas.length
    ? `<div class="lista-notas">${lista.notas.map(linhaNota).join('')}</div>`
    : vazioNotas();

  main.innerHTML = `
    <div class="pagina">
      ${montarHero()}
      ${montarAvisoIA()}
      ${montarStats(stats)}
      ${montarContasPagar(contasAbertas)}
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

  // ---- contas a pagar: pago + agendar ----
  const repintar = () => renderInicio(main);
  const mudarConta = async (id, dados, msg) => {
    try { await api('/api/contas/' + id, { method: 'PATCH', body: JSON.stringify(dados) }); }
    catch (e) { /* toast opcional */ }
    if (msg) { /* */ }
    await repintar();
  };

  main.querySelectorAll('[data-pago]').forEach(b =>
    b.addEventListener('click', () => mudarConta(b.dataset.pago, { status: 'paga' }))
  );

  main.querySelectorAll('[data-agendar]').forEach(b =>
    b.addEventListener('click', () => {
      const form = main.querySelector('[data-agendar-form="' + b.dataset.agendar + '"]');
      if (form) form.hidden = !form.hidden;
    })
  );

  main.querySelectorAll('[data-agendar-confirmar]').forEach(b =>
    b.addEventListener('click', () => {
      const id = b.dataset.agendarConfirmar;
      const input = main.querySelector('[data-agendar-data="' + id + '"]');
      const data = input ? input.value : '';
      if (!data) return;
      mudarConta(id, { agendado_em: data });
    })
  );

  main.querySelectorAll('[data-agendar-cancelar]').forEach(b =>
    b.addEventListener('click', () => mudarConta(b.dataset.agendarCancelar, { agendado_em: '' }))
  );
}
