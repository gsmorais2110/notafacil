import { CATEGORIAS, animarTotais, api, debounce, esc, fmtMoeda, icon } from '../comum.js';
import { estado, limparFiltros, temFiltros } from '../estado.js';
import { ligarDeslizeNotas, linhaNota, vazioNotas } from '../componentes.js';

let tokenCarregamento = 0;

function paramsDaBusca(incluirLimite = true) {
  const params = new URLSearchParams();
  const f = estado.filtros;
  if (f.busca.trim()) params.set('busca', f.busca.trim());
  if (f.mes) params.set('mes', f.mes);
  if (f.categoria) params.set('categoria', f.categoria);
  if (f.status) params.set('status', f.status);
  if (incluirLimite) params.set('limite', '300');
  return params;
}

function atualizarLinkExportacao() {
  const link = document.querySelector('[data-exportar]');
  if (!link) return;
  const params = paramsDaBusca(false);
  const query = params.toString();
  link.href = `/api/exportar.csv${query ? `?${query}` : ''}`;
}

function esqueleto() {
  const linhas = Array.from({ length: 4 })
    .map(
      () => `
      <div aria-hidden="true" style="display:flex;gap:13px;align-items:center;padding:13px 8px;border-bottom:1px solid var(--linha)">
        <span class="esqueleto" style="width:50px;height:50px;border-radius:9px;flex:none"></span>
        <span style="flex:1;display:flex;flex-direction:column;gap:6px;min-width:0">
          <span class="esqueleto" style="height:11px;width:45%"></span>
          <span class="esqueleto" style="height:9px;width:28%"></span>
        </span>
        <span class="esqueleto" style="height:12px;width:72px;flex:none"></span>
      </div>`
    )
    .join('');
  return `<div role="status" aria-label="Carregando notas">${linhas}</div>`;
}

async function carregarResultados() {
  const token = ++tokenCarregamento;
  const container = document.querySelector('[data-resultados]');
  if (!container) return;

  container.innerHTML = esqueleto();
  atualizarLinkExportacao();

  try {
    const dados = await api(`/api/notas?${paramsDaBusca().toString()}`);
    if (token !== tokenCarregamento) return;

    const resumo = document.querySelector('[data-resumo]');
    if (resumo) {
      const partes = [
        `<strong data-contador="${dados.total}" data-contador-formato="inteiro" data-contador-chave="notas-qtd">${dados.total}</strong> ${dados.total === 1 ? 'nota' : 'notas'}`,
        `<strong data-contador="${dados.soma}" data-contador-chave="notas-soma">${fmtMoeda(dados.soma)}</strong> no total`,
      ];
      if (Number(dados.tributos) > 0) {
        partes.push(`${fmtMoeda(dados.tributos)} em tributos`);
      }
      resumo.innerHTML = partes.join(' <span aria-hidden="true">·</span> ');
      animarTotais(resumo);
    }

    if (!dados.notas.length) {
      const filtrou = temFiltros();
      const extra = filtrou
        ? `<button class="btn btn-secundario" type="button" data-limpar-vazio>Limpar filtros</button>`
        : '';
      container.innerHTML = vazioNotas({
        titulo: filtrou ? 'Nenhuma nota encontrada' : 'Nenhuma nota por aqui',
        texto: filtrou
          ? 'Tente outro termo ou remova os filtros para ver todas as notas.'
          : 'Fotografe a primeira nota para começar a organizar seus gastos.',
        acao: !filtrou,
        extra,
      });
      container.querySelector('[data-limpar-vazio]')?.addEventListener('click', () => {
        limparFiltros();
        sincronizarCampos();
        carregarResultados();
      });
      return;
    }

    container.innerHTML = `<div class="lista-notas">${dados.notas.map(linhaNota).join('')}</div>`;
    ligarDeslizeNotas(container, carregarResultados);
  } catch (erro) {
    if (token !== tokenCarregamento) return;
    container.innerHTML = `
      <div class="vazio">
        <span class="vazio-icone">${icon('alerta', 26)}</span>
        <strong>Não foi possível carregar as notas</strong>
        <p>${esc(erro.message)}</p>
        <button class="btn btn-secundario" type="button" data-recarregar>Tentar novamente</button>
      </div>`;
    container.querySelector('[data-recarregar]')?.addEventListener('click', carregarResultados);
  }
}

function sincronizarCampos() {
  const f = estado.filtros;
  const busca = document.querySelector('[data-busca]');
  const mes = document.querySelector('[data-mes]');
  const categoria = document.querySelector('[data-categoria]');
  const status = document.querySelector('[data-status]');
  const limpar = document.querySelector('[data-limpar]');

  if (busca) busca.value = f.busca;
  if (mes) mes.value = f.mes;
  if (categoria) categoria.value = f.categoria;
  if (status) status.value = f.status;
  if (limpar) limpar.classList.toggle('oculto', !temFiltros());
}

export async function renderNotas(main) {
  const f = estado.filtros;

  const opcoesCategoria = CATEGORIAS.map(
    (c) => `<option value="${esc(c)}" ${f.categoria === c ? 'selected' : ''}>${esc(c)}</option>`
  ).join('');

  main.innerHTML = `
    <div class="pagina">
      <div class="cabecalho-pagina">
        <div>
          <h1>Suas notas</h1>
          <p class="subtitulo">Busque, confira e acompanhe tudo o que entrou no comércio.</p>
        </div>
        <div class="acoes">
          <a class="btn btn-secundario" data-exportar href="/api/exportar.csv" download>
            ${icon('baixar', 18)} Exportar CSV
          </a>
          <a class="btn btn-primario" href="#/nova">${icon('camera', 18)} Nova nota</a>
        </div>
      </div>

      <section class="card filtros">
        <div class="filtros-grade">
          <div class="campo campo-busca">
            <label class="somente-leitor" for="busca-notas">Buscar notas</label>
            ${icon('busca', 18)}
            <input id="busca-notas" type="search" data-busca placeholder="Buscar emitente, produto, CNPJ…" value="${esc(f.busca)}" autocomplete="off" />
          </div>
          <div class="campo">
            <label for="filtro-mes">Mês</label>
            <input id="filtro-mes" type="month" data-mes value="${esc(f.mes)}" />
          </div>
          <div class="campo">
            <label for="filtro-categoria">Categoria</label>
            <select id="filtro-categoria" data-categoria>
              <option value="">Todas</option>
              ${opcoesCategoria}
            </select>
          </div>
          <div class="campo">
            <label for="filtro-status">Situação</label>
            <select id="filtro-status" data-status>
              <option value="">Todas</option>
              <option value="pendente" ${f.status === 'pendente' ? 'selected' : ''}>Para conferir</option>
              <option value="conferida" ${f.status === 'conferida' ? 'selected' : ''}>Conferidas</option>
            </select>
          </div>
        </div>
        <div class="filtros-rodape">
          <span data-resumo>Carregando…</span>
          <button class="btn btn-fantasma btn-pequeno ${temFiltros() ? '' : 'oculto'}" type="button" data-limpar>
            ${icon('x', 15)} Limpar filtros
          </button>
        </div>
      </section>

      <section class="card" style="padding:8px 10px">
        <div data-resultados>${esqueleto()}</div>
      </section>
    </div>`;

  const busca = main.querySelector('[data-busca]');
  const mes = main.querySelector('[data-mes]');
  const categoria = main.querySelector('[data-categoria]');
  const status = main.querySelector('[data-status]');
  const limpar = main.querySelector('[data-limpar]');

  const aoBuscar = debounce(() => carregarResultados(), 280);

  busca?.addEventListener('input', () => {
    estado.filtros.busca = busca.value;
    limpar?.classList.toggle('oculto', !temFiltros());
    aoBuscar();
  });

  mes?.addEventListener('change', () => {
    estado.filtros.mes = mes.value;
    limpar?.classList.toggle('oculto', !temFiltros());
    carregarResultados();
  });

  categoria?.addEventListener('change', () => {
    estado.filtros.categoria = categoria.value;
    limpar?.classList.toggle('oculto', !temFiltros());
    carregarResultados();
  });

  status?.addEventListener('change', () => {
    estado.filtros.status = status.value;
    limpar?.classList.toggle('oculto', !temFiltros());
    carregarResultados();
  });

  limpar?.addEventListener('click', () => {
    limparFiltros();
    sincronizarCampos();
    carregarResultados();
  });

  await carregarResultados();
}
