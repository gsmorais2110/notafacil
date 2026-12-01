import { api, CATEGORIAS, esc, fmtMesLongo, fmtMoeda, icon, TIPOS } from '../comum.js';
import { estado } from '../estado.js';

const STATUS = [
  ['', 'Todas'],
  ['pendente', 'Para conferir'],
  ['conferida', 'Conferidas'],
];

function opcoes(lista, selecionado) {
  return lista
    .map((v) => `<option value="${esc(v)}" ${v === selecionado ? 'selected' : ''}>${esc(v)}</option>`)
    .join('');
}

function graficoBarras(itens, formatar, destaque = -1) {
  if (!itens.length) return '<p class="campo-dica">Sem dados no período.</p>';
  const max = Math.max(1, ...itens.map((i) => i.total));
  return `
    <div class="grafico">
      ${itens
        .map(
          (i, idx) => `
        <div class="grafico-linha ${idx === destaque ? 'atual' : ''}">
          <span class="grafico-rotulo" title="${esc(i.rotulo)}">${esc(i.rotulo)}</span>
          <span class="grafico-track"><span class="grafico-barra" style="width:${((i.total / max) * 100).toFixed(1)}%"></span></span>
          <span class="grafico-valor">${formatar(i.total)}</span>
        </div>`
        )
        .join('')}
    </div>`;
}

export async function renderRelatorios(main) {
  const filtros = { ...estado.filtros };
  const query = () => {
    const p = new URLSearchParams();
    for (const k of ['busca', 'mes', 'categoria', 'status', 'tipo', 'de', 'ate']) {
      if (filtros[k]) p.set(k, filtros[k]);
    }
    return p.toString();
  };

  const pintar = async () => {
    const qs = query();
    let dados;
    try {
      dados = await api(`/api/relatorios?${qs}`);
    } catch {
      main.innerHTML = `<div class="pagina"><div class="vazio"><strong>Não foi possível carregar os relatórios.</strong></div></div>`;
      return;
    }

    const t = dados.total || {};
    const porMes = (dados.porMes || []).map((m) => ({ rotulo: fmtMesLongo(m.chave), total: m.total, qtd: m.qtd }));
    const porCategoria = (dados.porCategoria || []).map((m) => ({ rotulo: m.chave, total: m.total, qtd: m.qtd }));
    const porTipo = (dados.porTipo || []).map((m) => ({ rotulo: m.chave, total: m.total, qtd: m.qtd }));

    const csvHref = `/api/exportar.csv${qs ? `?${qs}` : ''}`;

    main.innerHTML = `
      <div class="pagina relatorios">
        <div class="cabecalho-pagina">
          <div>
            <h1>Relatórios</h1>
            <p class="subtitulo">Filtre as notas e veja o resumo. Exporte em CSV.</p>
          </div>
          <div class="acoes">
            <a class="btn btn-secundario" href="${csvHref}" download>${icon('baixar', 18)} Exportar CSV</a>
          </div>
        </div>

        <section class="card">
          <form class="filtros-rel" data-form-filtros>
            <div class="campo"><label>Busca</label><input type="search" data-f-busca value="${esc(filtros.busca || '')}" placeholder="Emitente, item, chave" /></div>
            <div class="campo"><label>Mês</label><input type="month" data-f-mes value="${esc(filtros.mes || '')}" /></div>
            <div class="campo"><label>De</label><input type="date" data-f-de value="${esc(filtros.de || '')}" /></div>
            <div class="campo"><label>Até</label><input type="date" data-f-ate value="${esc(filtros.ate || '')}" /></div>
            <div class="campo"><label>Categoria</label><select data-f-categoria><option value="">Todas</option>${opcoes(CATEGORIAS, filtros.categoria || '')}</select></div>
            <div class="campo"><label>Tipo de nota</label><select data-f-tipo><option value="">Todos</option>${opcoes(TIPOS, filtros.tipo || '')}</select></div>
            <div class="campo"><label>Situação</label><select data-f-status>${STATUS.map(([v, r]) => `<option value="${v}" ${(filtros.status || '') === v ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
            <div class="campo campo-acao"><button class="btn btn-primario" type="submit">Filtrar</button><button class="btn btn-fantasma" type="button" data-limpar>Limpar</button></div>
          </form>
        </section>

        <section class="cards-stats rel-stats">
          <div class="stat"><span class="stat-label">Notas</span><strong>${t.qtd || 0}</strong></div>
          <div class="stat"><span class="stat-label">Total</span><strong>${fmtMoeda(t.total)}</strong></div>
          <div class="stat"><span class="stat-label">Tributos</span><strong>${fmtMoeda(t.tributos)}</strong></div>
          <div class="stat"><span class="stat-label">Média por nota</span><strong>${fmtMoeda(t.media)}</strong></div>
          <div class="stat"><span class="stat-label">Para conferir</span><strong>${t.pendentes || 0}</strong></div>
        </section>

        <div class="rel-graficos">
          <section class="card"><h2>Por mês</h2>${graficoBarras(porMes, fmtMoeda)}</section>
          <section class="card"><h2>Por categoria</h2>${graficoBarras(porCategoria.slice(0, 8), fmtMoeda)}</section>
          <section class="card"><h2>Por tipo de nota</h2>${graficoBarras(porTipo, fmtMoeda)}</section>
        </div>
      </div>`;

    const form = main.querySelector('[data-form-filtros]');
    const ler = () => {
      filtros.busca = main.querySelector('[data-f-busca]').value.trim();
      filtros.mes = main.querySelector('[data-f-mes]').value;
      filtros.de = main.querySelector('[data-f-de]').value;
      filtros.ate = main.querySelector('[data-f-ate]').value;
      filtros.categoria = main.querySelector('[data-f-categoria]').value;
      filtros.tipo = main.querySelector('[data-f-tipo]').value;
      filtros.status = main.querySelector('[data-f-status]').value;
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); ler(); pintar(); });
    main.querySelector('[data-limpar]').addEventListener('click', () => {
      for (const k of ['busca', 'mes', 'categoria', 'status', 'tipo', 'de', 'ate']) filtros[k] = '';
      pintar();
    });
  };

  await pintar();
}
