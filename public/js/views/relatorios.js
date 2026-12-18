import { animarTotais, api, CATEGORIAS, esc, fmtData, fmtMesLongo, fmtMoeda, hojeISO, icon, TIPOS, toast } from '../comum.js';
import { estado } from '../estado.js';

const STATUS = [
  ['', 'Todas'],
  ['pendente', 'Para conferir'],
  ['conferida', 'Conferidas'],
];

const CONTA_STATUS = {
  aberta: 'Em aberto',
  paga: 'Paga',
  recebida: 'Recebida',
  cancelada: 'Cancelada',
};

// Mantido fora da tela para o relatório não sumir ao mexer nos filtros.
const rel = {
  de: '',
  ate: '',
  empresaId: '',
  fotos: true,
  dados: null,
  empresas: [],
};

function primeiroDiaMes() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

function fmtCnpj(valor) {
  const d = String(valor || '').replace(/\D/g, '');
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return d;
}

function fmtDataHora(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtPeriodo(de, ate) {
  if (de && ate) return `${fmtData(de)} a ${fmtData(ate)}`;
  if (de) return `A partir de ${fmtData(de)}`;
  if (ate) return `Até ${fmtData(ate)}`;
  return 'Todas as datas';
}

function opcoes(lista, selecionado) {
  return lista
    .map((v) => `<option value="${esc(v)}" ${v === selecionado ? 'selected' : ''}>${esc(v)}</option>`)
    .join('');
}

function fmtPercentual(parte, soma) {
  if (!soma) return '0%';
  const pct = (parte / soma) * 100;
  return `${pct.toLocaleString('pt-BR', { maximumFractionDigits: pct < 10 ? 1 : 0 })}%`;
}

function fmtEixo(valor) {
  if (!valor) return 'R$ 0';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(valor);
}

// Top N + "Outras" agregando o restante, para nada sumir do gráfico.
function agruparOutras(itens, limite = 7) {
  const ordenados = [...itens].sort((a, b) => b.total - a.total);
  if (ordenados.length <= limite + 1) return ordenados;
  const resto = ordenados.slice(limite);
  return [
    ...ordenados.slice(0, limite),
    {
      rotulo: 'Outras',
      total: resto.reduce((s, i) => s + i.total, 0),
      qtd: resto.reduce((s, i) => s + (i.qtd || 0), 0),
      outras: true,
    },
  ];
}

function graficoBarras(itens, formatar) {
  if (!itens.length) return '<p class="campo-dica">Sem dados no período.</p>';
  const max = Math.max(1, ...itens.map((i) => i.total));
  const soma = itens.reduce((s, i) => s + i.total, 0);
  const maior = itens.reduce((melhor, i, idx) => (i.total > itens[melhor].total ? idx : melhor), 0);
  return `
    <ul class="grafico">
      ${itens
        .map((i, idx) => {
          const pct = fmtPercentual(i.total, soma);
          const qtd = i.qtd ? `${i.qtd} ${i.qtd === 1 ? 'nota' : 'notas'}` : '';
          const detalhe = [pct, qtd].filter(Boolean).join(' · ');
          const classes = [
            'grafico-linha',
            idx === maior ? 'destaque' : '',
            i.atual ? 'atual' : '',
            i.outras ? 'outras' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return `
        <li class="${classes}" title="${esc(i.rotulo)}: ${esc(formatar(i.total))} (${esc(detalhe)})">
          <span class="grafico-rotulo">${esc(i.rotulo)}${i.atual ? ' <span class="grafico-tag">mês atual</span>' : ''}</span>
          <span class="grafico-valor">${formatar(i.total)}<small>${esc(detalhe)}</small></span>
          <span class="grafico-track" aria-hidden="true"><span class="grafico-barra" style="--largura:${((i.total / max) * 100).toFixed(1)}%;--atraso:${idx * 40}ms"></span></span>
        </li>`;
        })
        .join('')}
    </ul>
    <div class="grafico-eixo" aria-hidden="true">
      <span>${fmtEixo(0)}</span><span>${fmtEixo(max / 2)}</span><span>${fmtEixo(max)}</span>
    </div>`;
}

function itensResumo(nota) {
  const descricoes = (nota.itens || []).map((i) => i.descricao).filter(Boolean);
  if (!descricoes.length) return '—';
  const texto = descricoes.slice(0, 4).join(', ');
  return descricoes.length > 4 ? `${texto}…` : texto;
}

function tabelaResumo(titulo, itens, total) {
  return `
    <table class="rel-mini">
      <thead><tr><th>${esc(titulo)}</th><th class="num">Qtd.</th><th class="num">Valor</th></tr></thead>
      <tbody>
        ${
          itens.length
            ? itens
                .map(
                  (i) =>
                    `<tr><td>${esc(i.chave)}</td><td class="num">${i.qtd}</td><td class="num">${fmtMoeda(i.total)}</td></tr>`
                )
                .join('')
            : '<tr><td colspan="3" class="vazio-linha">Sem dados.</td></tr>'
        }
      </tbody>
      <tfoot><tr><td>Total</td><td class="num">${itens.reduce((s, i) => s + i.qtd, 0)}</td><td class="num">${fmtMoeda(total)}</td></tr></tfoot>
    </table>`;
}

function relatorioHtml(dados, fotos) {
  const empresa = dados.empresa || {};
  const t = dados.total || {};
  const notas = dados.notas || [];
  const periodo = fmtPeriodo(dados.filtros?.de || rel.de, dados.filtros?.ate || rel.ate);
  const comFoto = fotos && notas.some((n) => n.foto_url || n.thumb_url);

  return `
    <article class="relatorio-impressao" id="relatorio-contabil">
      <div class="rel-acoes no-print">
        <button class="btn btn-primario" type="button" data-imprimir>${icon('baixar', 18)} Imprimir / Salvar PDF</button>
        <span class="campo-dica">Na janela de impressão escolha "Salvar como PDF". As fotos já vão anexadas.</span>
      </div>

      <header class="rel-cabecalho">
        <div>
          <h1>Relatório de notas fiscais</h1>
          <p class="rel-empresa">${esc(empresa.nome || 'Todas as empresas')}${empresa.cnpj ? ` · CNPJ ${esc(fmtCnpj(empresa.cnpj))}` : ''}</p>
        </div>
        <div class="rel-cabecalho-lado">
          <span>Período</span><strong>${esc(periodo)}</strong>
          <span>Emitido em</span><strong>${fmtDataHora(dados.gerado_em)}</strong>
        </div>
      </header>

      <section class="rel-totais">
        <div><span>Notas</span><strong>${t.qtd || 0}</strong></div>
        <div><span>Valor total</span><strong>${fmtMoeda(t.total)}</strong></div>
        <div><span>Tributos</span><strong>${fmtMoeda(t.tributos)}</strong></div>
        <div><span>Média por nota</span><strong>${fmtMoeda(t.media)}</strong></div>
        <div><span>Conferidas</span><strong>${t.conferidas || 0}</strong></div>
        <div><span>Para conferir</span><strong>${t.pendentes || 0}</strong></div>
      </section>

      <section class="rel-resumos">
        ${tabelaResumo('Por categoria', dados.porCategoria || [], t.total)}
        ${tabelaResumo('Por forma de pagamento', dados.porFormaPagamento || [], t.total)}
        ${tabelaResumo('Por tipo de documento', dados.porTipo || [], t.total)}
      </section>

      <section class="rel-notas">
        <h2>Notas do período (${notas.length})</h2>
        ${
          dados.truncado
            ? '<p class="rel-aviso">Mostrando as primeiras 1.000 notas. Reduza o período para o relatório completo.</p>'
            : ''
        }
        <div class="rel-tabela-scroll">
          <table class="rel-tabela">
            <thead>
              <tr>
                <th>Data</th>
                <th>Emitente / CNPJ</th>
                <th>Documento</th>
                <th>Categoria</th>
                <th>Pagamento</th>
                <th>Conta</th>
                <th class="num">Valor</th>
                <th class="num">Tributos</th>
                <th>Itens</th>
                ${comFoto ? '<th class="foto-col">Foto</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${
                notas.length
                  ? notas
                      .map((n) => {
                        const foto = n.thumb_url || n.foto_url;
                        return `
                <tr>
                  <td class="agora">${fmtData(n.data_emissao)}${n.conferida ? '' : '<small class="a-conferir">a conferir</small>'}</td>
                  <td>
                    <strong>${esc(n.emitente_nome || '—')}</strong>
                    <small>${esc(fmtCnpj(n.emitente_cnpj) || '—')}</small>
                  </td>
                  <td>
                    <span>${esc(n.tipo_documento || '—')} ${n.numero ? `nº ${esc(n.numero)}` : ''}</span>
                    ${n.serie ? `<small>Série ${esc(n.serie)}</small>` : ''}
                    ${n.chave_acesso ? `<small class="chave">${esc(n.chave_acesso)}</small>` : ''}
                  </td>
                  <td>${esc(n.categoria || '—')}</td>
                  <td>${esc(n.forma_pagamento || '—')}</td>
                  <td>${esc(CONTA_STATUS[n.conta_status] || '—')}</td>
                  <td class="num">${fmtMoeda(n.valor_total)}</td>
                  <td class="num">${fmtMoeda(n.tributos_total)}</td>
                  <td class="itens-col">${esc(itensResumo(n))}</td>
                  ${
                    comFoto
                      ? `<td class="foto-col">${
                          foto
                            ? `<a href="${esc(n.foto_url || foto)}" target="_blank" rel="noopener"><img src="${esc(foto)}" alt="Foto da nota ${esc(n.numero || n.id)}" /></a>`
                            : '<span class="sem-foto">—</span>'
                        }</td>`
                      : ''
                  }
                </tr>`;
                      })
                      .join('')
                  : `<tr><td colspan="${comFoto ? 10 : 9}" class="vazio-linha">Nenhuma nota no período.</td></tr>`
              }
            </tbody>
            <tfoot>
              <tr>
                <td colspan="6">Total (${t.qtd || 0} notas)</td>
                <td class="num">${fmtMoeda(t.total)}</td>
                <td class="num">${fmtMoeda(t.tributos)}</td>
                <td colspan="${comFoto ? 2 : 1}"></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      ${
        comFoto
          ? `<section class="rel-anexos">
              <h2>Anexos — fotos das notas</h2>
              <div class="rel-fotos">
                ${notas
                  .filter((n) => n.foto_url || n.thumb_url)
                  .map(
                    (n) => `
                  <figure class="rel-foto">
                    <figcaption>
                      <strong>${fmtData(n.data_emissao)} · ${esc(n.emitente_nome || 'Nota')}</strong>
                      <span>${n.numero ? `Nº ${esc(n.numero)} · ` : ''}${fmtMoeda(n.valor_total)}</span>
                    </figcaption>
                    <img src="${esc(n.foto_url || n.thumb_url)}" alt="Foto da nota ${esc(n.numero || n.id)}" />
                  </figure>`
                  )
                  .join('')}
              </div>
            </section>`
          : ''
      }

      <footer class="rel-assinatura">
        <div>Conferido por: ______________________________</div>
        <div>Data: ____ / ____ / ________</div>
      </footer>
    </article>`;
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

  if (!rel.de) rel.de = filtros.de || primeiroDiaMes();
  if (!rel.ate) rel.ate = filtros.ate || hojeISO();

  if (estado.admin && !rel.empresas.length) {
    try {
      const resposta = await api('/api/empresas');
      rel.empresas = resposta.empresas || [];
    } catch {
      rel.empresas = [];
    }
  }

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
    const mesAtual = hojeISO().slice(0, 7);
    const porMes = (dados.porMes || []).map((m) => ({
      rotulo: fmtMesLongo(m.chave),
      total: m.total,
      qtd: m.qtd,
      atual: m.chave === mesAtual,
    }));
    const porCategoria = agruparOutras(
      (dados.porCategoria || []).map((m) => ({ rotulo: m.chave, total: m.total, qtd: m.qtd }))
    );
    const porTipo = (dados.porTipo || []).map((m) => ({ rotulo: m.chave, total: m.total, qtd: m.qtd }));
    const csvHref = `/api/exportar.csv${qs ? `?${qs}` : ''}`;

    const seletorEmpresa = estado.admin
      ? `<div class="campo">
          <label>Empresa</label>
          <select data-rel-empresa>
            <option value="">Todas as empresas</option>
            ${rel.empresas
              .map(
                (e) =>
                  `<option value="${e.id}" ${String(e.id) === String(rel.empresaId) ? 'selected' : ''}>${esc(e.nome || `Empresa ${e.id}`)}</option>`
              )
              .join('')}
          </select>
        </div>`
      : '';

    main.innerHTML = `
      <div class="pagina relatorios">
        <div class="cabecalho-pagina">
          <div>
            <h1>Relatórios</h1>
            <p class="subtitulo">Resumo das notas, relatório para contabilidade e exportação.</p>
          </div>
          <div class="acoes">
            <a class="btn btn-secundario" href="${csvHref}" download>${icon('baixar', 18)} Exportar CSV</a>
          </div>
        </div>

        <section class="card relatorio-config">
          <div class="relatorio-config-topo">
            <div>
              <h2>Relatório para contabilidade</h2>
              <p class="subtitulo">Notas detalhadas, totais por categoria e forma de pagamento, com as fotos anexadas no fim. Imprima ou salve em PDF e envie ao escritório.</p>
            </div>
          </div>
          <form class="filtros-rel" data-form-rel>
            ${seletorEmpresa}
            <div class="campo"><label>De</label><input type="date" data-rel-de value="${esc(rel.de)}" /></div>
            <div class="campo"><label>Até</label><input type="date" data-rel-ate value="${esc(rel.ate)}" /></div>
            <div class="campo campo-fotos">
              <label class="check-linha"><input type="checkbox" data-rel-fotos ${rel.fotos ? 'checked' : ''} /> Anexar fotos das notas</label>
            </div>
            <div class="campo campo-acao">
              <button class="btn btn-primario" type="submit" data-gerar-relatorio>${icon('lista', 17)} Gerar relatório</button>
            </div>
          </form>
        </section>

        <div data-rel-resultado>
          ${rel.dados ? relatorioHtml(rel.dados, rel.fotos) : ''}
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
          <div class="stat"><span class="stat-label">Notas</span><strong data-contador="${t.qtd || 0}" data-contador-formato="inteiro" data-contador-chave="rel-qtd">${t.qtd || 0}</strong></div>
          <div class="stat"><span class="stat-label">Total</span><strong data-contador="${t.total || 0}" data-contador-chave="rel-total">${fmtMoeda(t.total)}</strong></div>
          <div class="stat"><span class="stat-label">Tributos</span><strong data-contador="${t.tributos || 0}" data-contador-chave="rel-tributos">${fmtMoeda(t.tributos)}</strong></div>
          <div class="stat"><span class="stat-label">Média por nota</span><strong data-contador="${t.media || 0}" data-contador-chave="rel-media">${fmtMoeda(t.media)}</strong></div>
          <div class="stat"><span class="stat-label">Para conferir</span><strong data-contador="${t.pendentes || 0}" data-contador-formato="inteiro" data-contador-chave="rel-pendentes">${t.pendentes || 0}</strong></div>
        </section>

        <div class="rel-graficos">
          <section class="card"><h2>Por mês</h2>${graficoBarras(porMes, fmtMoeda)}</section>
          <section class="card"><h2>Por categoria</h2>${graficoBarras(porCategoria, fmtMoeda)}</section>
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

    ligarRelatorio();
    animarTotais(main);
  };

  async function gerarRelatorio(botao) {
    const de = main.querySelector('[data-rel-de]')?.value || '';
    const ate = main.querySelector('[data-rel-ate]')?.value || '';
    rel.de = de;
    rel.ate = ate;
    rel.fotos = Boolean(main.querySelector('[data-rel-fotos]')?.checked);
    if (estado.admin) rel.empresaId = main.querySelector('[data-rel-empresa]')?.value || '';

    if (de && ate && de > ate) {
      toast('A data inicial não pode ser depois da data final.', 'erro');
      return;
    }

    const p = new URLSearchParams();
    if (de) p.set('de', de);
    if (ate) p.set('ate', ate);
    if (estado.admin && rel.empresaId) p.set('empresa_id', rel.empresaId);

    if (botao) botao.disabled = true;
    try {
      rel.dados = await api(`/api/relatorios/contabil?${p.toString()}`);
      const alvo = main.querySelector('[data-rel-resultado]');
      alvo.innerHTML = relatorioHtml(rel.dados, rel.fotos);
      ligarRelatorio();
      alvo.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (erro) {
      toast(erro.message || 'Não foi possível gerar o relatório.', 'erro');
    } finally {
      if (botao) botao.disabled = false;
    }
  }

  function ligarRelatorio() {
    const formRel = main.querySelector('[data-form-rel]');
    if (formRel && !formRel.dataset.ligado) {
      formRel.dataset.ligado = '1';
      formRel.addEventListener('submit', (e) => {
        e.preventDefault();
        gerarRelatorio(formRel.querySelector('[data-gerar-relatorio]'));
      });
    }
    main.querySelectorAll('[data-imprimir]').forEach((botao) => {
      if (botao.dataset.ligado) return;
      botao.dataset.ligado = '1';
      botao.addEventListener('click', () => window.print());
    });
  }

  await pintar();
}
