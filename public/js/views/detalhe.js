import {
  abrirZoom,
  api,
  confirmar,
  esc,
  fmtData,
  fmtMoeda,
  icon,
  toast,
} from '../comum.js';
import { fmtTamanho } from '../pdf.js';

function dataHora(iso) {
  if (!iso) return '—';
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

function linhaDado(rotulo, valor, { mono = false } = {}) {
  if (!valor) return '';
  return `<dt>${esc(rotulo)}</dt><dd class="${mono ? 'mono' : ''}">${esc(valor)}</dd>`;
}

function montarItens(itens) {
  if (!itens.length) {
    return '<p class="texto-fraco" style="font-size:.86rem;padding:6px 0">Nenhum produto detalhado nesta nota.</p>';
  }

  const total = itens.reduce((soma, item) => soma + Number(item.valor_total || 0), 0);

  return `
    <div style="overflow-x:auto">
      <table class="tabela-itens">
        <thead>
          <tr>
            <th>Produto</th>
            <th class="num">Qtd.</th>
            <th class="num">Unitário</th>
            <th class="num">Total</th>
          </tr>
        </thead>
        <tbody>
          ${itens
            .map(
              (item) => `
              <tr>
                <td>${esc(item.descricao)}</td>
                <td class="num">${item.quantidade}${item.unidade ? ` ${esc(item.unidade)}` : ''}</td>
                <td class="num">${fmtMoeda(item.valor_unitario)}</td>
                <td class="num">${fmtMoeda(item.valor_total)}</td>
              </tr>`
            )
            .join('')}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="3">Total dos itens</td>
            <td class="num">${fmtMoeda(total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>`;
}

function montarTributos(tributos) {
  const nomes = [
    ['icms', 'ICMS'],
    ['ipi', 'IPI'],
    ['pis', 'PIS'],
    ['cofins', 'COFINS'],
    ['iss', 'ISS'],
  ];
  const linhas = nomes
    .filter(([chave]) => Number(tributos[chave] || 0) > 0)
    .map(
      ([chave, nome]) => `
        <div class="tributo-linha">
          <span>${nome}</span>
          <strong>${fmtMoeda(tributos[chave])}</strong>
        </div>`
    )
    .join('');

  const total = Number(tributos.total || 0);

  if (!linhas && !total) {
    return '<p class="texto-fraco" style="font-size:.86rem">Nenhum tributo foi destacado nesta nota.</p>';
  }

  return `
    <div class="tributos-lista">
      ${linhas}
      <div class="tributo-linha total">
        <span>Total de tributos</span>
        <strong>${fmtMoeda(total)}</strong>
      </div>
    </div>`;
}

export async function renderDetalhe(main, id) {
  if (!/^\d+$/.test(String(id))) {
    main.innerHTML = `
      <div class="pagina"><div class="vazio"><strong>Nota inválida</strong><p>Volte para a lista e escolha uma nota.</p><a class="btn btn-primario" href="#/notas">Ver notas</a></div></div>`;
    return;
  }

  const { nota } = await api(`/api/notas/${id}`);
  const foto = nota.foto_url;

  const temTributos = ['icms', 'ipi', 'pis', 'cofins', 'iss', 'total'].some(
    (chave) => Number(nota.tributos?.[chave] || 0) > 0
  );

  main.innerHTML = `
    <div class="pagina">
      <a class="cabecalho-voltar" href="#/notas">${icon('voltar', 17)} Voltar para as notas</a>

      <div class="detalhe-topo">
        <div>
          <h1>${esc(nota.emitente_nome || 'Nota sem emitente')}</h1>
          <div class="detalhe-meta">
            <span class="chip">${esc(nota.tipo_documento || 'Nota')}</span>
            <span class="chip">${icon('calendario', 13)} ${esc(fmtData(nota.data_emissao))}</span>
            <span class="status ${nota.conferida ? 'ok' : 'pendente'}">${nota.conferida ? 'Conferida' : 'Para conferir'}</span>
          </div>
        </div>
        <div>
          <div class="detalhe-valor">${fmtMoeda(nota.valor_total)}</div>
          <div class="linha" style="justify-content:flex-end;margin-top:8px">
            <button class="btn btn-secundario btn-pequeno" type="button" data-conferir>
              ${icon('check', 15)} ${nota.conferida ? 'Marcar como pendente' : 'Marcar como conferida'}
            </button>
            <a class="btn btn-secundario btn-pequeno" href="#/editar/${nota.id}">${icon('editar', 15)} Editar</a>
            <button class="btn btn-icone perigo" type="button" data-excluir aria-label="Excluir nota" title="Excluir nota">
              ${icon('lixeira', 17)}
            </button>
          </div>
        </div>
      </div>

      ${
        nota.alertas?.length
          ? `<div class="aviso aviso-ia mb-16">
              ${icon('alerta', 19)}
              <div>
                <strong>A IA teve dúvidas ao ler esta nota.</strong>
                <ul class="alerta-lista mt-8">
                  ${nota.alertas.map((alerta) => `<li>${esc(alerta)}</li>`).join('')}
                </ul>
              </div>
            </div>`
          : ''
      }

      <div class="detalhe-grade">
        <section class="card foto-card">
          ${
            foto
              ? `<img class="foto-grande" src="${esc(foto)}" alt="Foto da nota de ${esc(nota.emitente_nome || 'comércio')}" data-ampliar />`
              : `<div class="foto-vazia">${icon('imagem', 32)}<span>Sem foto</span></div>`
          }
          ${
            foto
              ? `<div class="linha mt-12" style="justify-content:space-between">
                  <button class="btn btn-fantasma btn-pequeno" type="button" data-ampliar-botao>${icon('busca', 15)} Ampliar ${nota.pdf_url ? 'prévia' : 'foto'}</button>
                  <a class="btn btn-fantasma btn-pequeno" href="${esc(foto)}" download>${icon('baixar', 15)} Baixar foto</a>
                </div>`
              : ''
          }
          ${
            nota.pdf_url
              ? `<p class="pdf-info mt-12">${icon('documento', 16)} <span><strong>${esc(nota.pdf_nome || 'nota.pdf')}</strong><br />${nota.pdf_paginas || 1} página(s) · ${esc(fmtTamanho(nota.pdf_tamanho))}</span></p>
                 <div class="linha mt-12" style="gap:8px;flex-wrap:wrap">
                   <a class="btn btn-secundario btn-pequeno" href="${esc(nota.pdf_url)}" target="_blank" rel="noopener">${icon('olho', 15)} Abrir PDF</a>
                   <a class="btn btn-fantasma btn-pequeno" href="${esc(nota.pdf_url)}?baixar=1">${icon('baixar', 15)} Baixar PDF</a>
                 </div>`
              : ''
          }
        </section>

        <div class="linha" style="display:grid;gap:16px;align-items:start">
          <section class="card">
            <div class="card-cabecalho">
              <div><h2>Documento</h2><p>Dados fiscais e de pagamento</p></div>
            </div>
            <dl class="dados">
              ${linhaDado('Emitente', nota.emitente_nome)}
              ${linhaDado('CNPJ / CPF', nota.emitente_cnpj, { mono: true })}
              ${linhaDado('Data', fmtData(nota.data_emissao, { longo: true }))}
              ${linhaDado('Número', nota.numero)}
              ${linhaDado('Série', nota.serie)}
              ${linhaDado('Chave de acesso', nota.chave_acesso, { mono: true })}
              ${linhaDado('Pagamento', nota.forma_pagamento)}
              ${linhaDado('Categoria', nota.categoria)}
              ${linhaDado('Registrada em', dataHora(nota.criado_em))}
            </dl>
          </section>

          <section class="card">
            <div class="card-cabecalho">
              <div><h2>Resumo</h2><p>Valor e tributos da nota</p></div>
            </div>
            <dl class="dados">
              <dt>Valor total</dt><dd><strong>${fmtMoeda(nota.valor_total)}</strong></dd>
              <dt>Tributos</dt><dd>${temTributos ? fmtMoeda(nota.tributos?.total) : 'Não destacados'}</dd>
              <dt>Produtos</dt><dd>${nota.itens?.length || 0} ${nota.itens?.length === 1 ? 'item' : 'itens'}</dd>
            </dl>
          </section>
        </div>
      </div>

      <section class="card mt-16">
        <div class="card-cabecalho">
          <div><h2>Produtos e serviços</h2><p>O que foi comprado nesta nota</p></div>
          <span class="chip">${nota.itens?.length || 0} ${nota.itens?.length === 1 ? 'item' : 'itens'}</span>
        </div>
        ${montarItens(nota.itens || [])}
      </section>

      <div class="grade-2 mt-16">
        <section class="card">
          <div class="card-cabecalho">
            <div><h2>Tributos</h2><p>Valores destacados no documento</p></div>
          </div>
          ${montarTributos(nota.tributos || {})}
        </section>
        <section class="card">
          <div class="card-cabecalho">
            <div><h2>Observações</h2><p>Anotações suas sobre esta nota</p></div>
          </div>
          <p style="font-size:.88rem;white-space:pre-wrap;color:${nota.observacoes ? 'var(--tinta-2)' : 'var(--fraco)'}">${esc(nota.observacoes || 'Sem observações.')}</p>
        </section>
      </div>
    </div>`;

  main.querySelectorAll('[data-ampliar], [data-ampliar-botao]').forEach((el) => {
    el.addEventListener('click', () => {
      if (foto) abrirZoom(foto, `Foto da nota de ${nota.emitente_nome || 'comércio'}`);
    });
  });

  main.querySelector('[data-conferir]')?.addEventListener('click', async (evento) => {
    const botao = evento.currentTarget;
    botao.disabled = true;
    try {
      await api(`/api/notas/${nota.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ conferida: !nota.conferida }),
      });
      toast(nota.conferida ? 'Nota marcada para conferir.' : 'Nota conferida.', 'ok');
      await renderDetalhe(main, id);
    } catch (erro) {
      toast(erro.message, 'erro');
      botao.disabled = false;
    }
  });

  main.querySelector('[data-excluir]')?.addEventListener('click', async () => {
    const confirmado = await confirmar({
      titulo: 'Excluir esta nota?',
      texto: `A foto, o PDF e os dados de "${nota.emitente_nome || 'sem emitente'}" serão apagados. Essa ação não pode ser desfeita.`,
      confirmar: 'Excluir nota',
    });
    if (!confirmado) return;

    try {
      await api(`/api/notas/${nota.id}`, { method: 'DELETE' });
      toast('Nota excluída.', 'ok');
      location.hash = '#/notas';
    } catch (erro) {
      toast(erro.message, 'erro');
    }
  });
}
