import { abrirZoom, api, confirmar, esc, fmtData, fmtMoeda, fmtValorInput, icon, numeroBR, toast } from '../comum.js';
import { prepararImagem } from './editor.js';

const estado = {
  empresaSel: '',
  admin: false,
  empresas: [],
};

function fmtDataHora(iso) {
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

function fmtDia(iso) {
  return iso ? fmtData(iso) : '—';
}

function valorInput(valor) {
  const n = Number(valor) || 0;
  return n ? n.toFixed(2) : '';
}

const RAPIDOS = [
  { rotulo: 'Sangria', tipo: 'saida', descricao: 'Sangria' },
  { rotulo: 'Troco', tipo: 'entrada', descricao: 'Troco' },
  { rotulo: 'Reforço', tipo: 'entrada', descricao: 'Reforço de caixa' },
  { rotulo: 'Vale', tipo: 'saida', descricao: 'Vale' },
  { rotulo: 'Depósito', tipo: 'saida', descricao: 'Depósito' },
  { rotulo: 'Taxa', tipo: 'saida', descricao: 'Taxa' },
];

function arredondar(valor) {
  return Math.round((Number(valor) || 0) * 100) / 100;
}

function fmtDiferenca(diferenca) {
  const d = arredondar(diferenca);
  if (d === 0) return fmtMoeda(0);
  return `${d > 0 ? '+' : '−'} ${fmtMoeda(Math.abs(d))}`;
}

function rotuloDiferenca(diferenca) {
  const d = arredondar(diferenca);
  if (d > 0) return 'sobra';
  if (d < 0) return 'falta';
  return 'zerado';
}

// Só notas sem conta vinculada: as vinculadas já entram pelas contas
// pagas/recebidas e contá-las aqui duplicaria o valor.
function porFormaPagamento(notas) {
  const mapa = new Map();
  for (const n of notas || []) {
    if (n.tem_conta) continue;
    const forma = String(n.forma_pagamento || '').trim() || 'Não informada';
    const item = mapa.get(forma) || { forma, total: 0, qtd: 0 };
    item.total += Number(n.valor_total) || 0;
    item.qtd += 1;
    mapa.set(forma, item);
  }
  return [...mapa.values()].sort((a, b) => b.total - a.total);
}

function graficoFormasPagamento(notas) {
  const itens = porFormaPagamento(notas);
  if (!itens.length) {
    return '<p class="campo-dica">Nenhuma nota sem conta vinculada neste dia.</p>';
  }
  const total = itens.reduce((s, i) => s + i.total, 0);
  const max = Math.max(1, ...itens.map((i) => i.total));
  return `
    <ul class="grafico">
      ${itens
        .map((i, idx) => {
          const pct = total > 0 ? (i.total / total) * 100 : 0;
          return `
        <li class="grafico-linha ${idx === 0 ? 'destaque' : ''}" title="${esc(i.forma)}: ${fmtMoeda(i.total)} (${pct.toFixed(1).replace('.', ',')}%, ${i.qtd} nota(s))">
          <span class="grafico-rotulo">${esc(i.forma)}</span>
          <span class="grafico-valor">${fmtMoeda(i.total)}<small>${pct.toFixed(1).replace('.', ',')}% · ${i.qtd} nota(s)</small></span>
          <span class="grafico-track" aria-hidden="true"><span class="grafico-barra" style="--largura:${((i.total / max) * 100).toFixed(1)}%;--atraso:${idx * 60}ms"></span></span>
        </li>`;
        })
        .join('')}
    </ul>
    <p class="campo-dica">Conta só notas sem conta vinculada — as vinculadas já entram pelas contas pagas/recebidas.</p>`;
}

function textoResumo({ titulo, dataReferencia, resumo, notas, contado = null, observacoes = '', foto = false }) {
  const r = resumo || {};
  const linhas = [
    titulo,
    `Dia: ${fmtDia(dataReferencia)}`,
    `Saldo inicial: ${fmtMoeda(r.saldo_inicial)}`,
    `Notas do dia: − ${fmtMoeda(r.total_notas)}`,
    `Contas pagas: − ${fmtMoeda(r.total_contas_pagas)}`,
    `Contas recebidas: + ${fmtMoeda(r.total_contas_recebidas)}`,
    `Entradas manuais: + ${fmtMoeda(r.total_entradas_manuais)}`,
    `Saídas manuais: − ${fmtMoeda(r.total_saidas_manuais)}`,
    `Saldo previsto: ${fmtMoeda(r.saldo_final)}`,
  ];
  const formas = porFormaPagamento(notas);
  if (formas.length) {
    linhas.push('Notas por forma de pagamento:');
    for (const i of formas) linhas.push(`• ${i.forma}: ${fmtMoeda(i.total)} (${i.qtd} nota(s))`);
  }
  if (contado !== null && contado !== undefined && contado !== '') {
    const diferenca = arredondar(Number(contado) - (Number(r.saldo_final) || 0));
    linhas.push(`Valor contado: ${fmtMoeda(contado)}`);
    linhas.push(`Diferença: ${fmtDiferenca(diferenca)} (${rotuloDiferenca(diferenca)})`);
  }
  if (foto) linhas.push('Foto do fechamento anexada no NotaFácil.');
  if (observacoes) linhas.push(`Obs.: ${observacoes}`);
  return linhas.join('\n');
}

async function copiarTexto(texto) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
    throw new Error('clipboard indisponível');
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = texto;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function tagTipo(tipo) {
  return tipo === 'receber' ? 'A receber' : 'A pagar';
}

function statusConta(conta) {
  return conta.status === 'recebida' ? 'Recebida' : 'Paga';
}

function linhaResumo(rotulo, valor, detalhe = '', sinal = '') {
  return `
    <div class="caixa-resumo-linha">
      <span>${esc(rotulo)}${detalhe ? `<small>${esc(detalhe)}</small>` : ''}</span>
      <strong class="${sinal}">${fmtMoeda(valor)}</strong>
    </div>`;
}

function listaNotas(notas) {
  if (!notas.length) return '<p class="campo-dica">Nenhuma nota lançada neste dia.</p>';
  return `
    <div class="caixa-mov-lista">
      ${notas
        .map(
          (n) => `
        <div class="caixa-mov-item ${n.tem_conta ? 'vinculada' : ''}">
          <div>
            <strong>${esc(n.emitente_nome || 'Nota')}</strong>
            <small>${n.numero ? `nº ${esc(n.numero)} · ` : ''}${esc(n.categoria || 'Sem categoria')}${n.forma_pagamento ? ` · ${esc(n.forma_pagamento)}` : ''}</small>
          </div>
          <span>${fmtMoeda(n.valor_total)}</span>
          ${n.tem_conta ? '<em>já está em conta — não soma</em>' : ''}
        </div>`
        )
        .join('')}
    </div>`;
}

function listaContas(contas, vazio) {
  if (!contas.length) return `<p class="campo-dica">${vazio}</p>`;
  return `
    <div class="caixa-mov-lista">
      ${contas
        .map(
          (c) => `
        <div class="caixa-mov-item">
          <div>
            <strong>${esc(c.contraparte || 'Sem contraparte')}</strong>
            <small>${esc(tagTipo(c.tipo))} · ${esc(statusConta(c))}${c.descricao ? ` · ${esc(c.descricao)}` : ''}</small>
          </div>
          <span>${fmtMoeda(c.valor)}</span>
        </div>`
        )
        .join('')}
    </div>`;
}

function listaHistorico(historico) {
  if (!historico.length) return '<p class="campo-dica">Nenhum fechamento registrado ainda.</p>';
  return `
    <div class="caixa-historico">
      ${historico
        .map(
          (c, idx) => `
        <details class="caixa-hist-item">
          <summary>
            <span class="caixa-hist-dia">${fmtDia(c.data_referencia)}</span>
            <span class="caixa-hist-info">Fechado em ${fmtDataHora(c.fechado_em)}</span>
            <strong>${fmtMoeda(c.saldo_final)}</strong>
          </summary>
          <div class="caixa-hist-corpo">
            ${linhaResumo('Saldo inicial', c.saldo_inicial)}
            ${linhaResumo('Notas do dia', c.total_notas, '', 'saida')}
            ${linhaResumo('Contas pagas', c.total_contas_pagas, '', 'saida')}
            ${linhaResumo('Contas recebidas', c.total_contas_recebidas, '', 'entrada')}
            ${linhaResumo('Entradas manuais', c.total_entradas_manuais, '', 'entrada')}
            ${linhaResumo('Saídas manuais', c.total_saidas_manuais, '', 'saida')}
            ${linhaResumo('Saldo final', c.saldo_final, '', 'total')}
            ${c.observacoes ? `<p class="campo-dica">${esc(c.observacoes)}</p>` : ''}
            ${
              c.foto_fechamento_url
                ? `<button class="caixa-hist-foto" type="button" data-foto-hist="${idx}" aria-label="Ampliar foto do fechamento">
                     <img src="${esc(c.foto_fechamento_url)}" alt="Foto do fechamento de ${fmtDia(c.data_referencia)}" loading="lazy" />
                     <span>${icon('busca', 15)} Foto do fechamento</span>
                   </button>`
                : ''
            }
            <div class="caixa-hist-acoes">
              <button class="btn btn-secundario btn-pequeno" type="button" data-copiar-hist="${idx}">${icon('copiar', 15)} Copiar resumo</button>
              <button class="btn btn-fantasma btn-pequeno btn-excluir-caixa" type="button" data-excluir-hist="${idx}">${icon('lixeira', 15)} Excluir caixa</button>
            </div>
          </div>
        </details>`
        )
        .join('')}
    </div>`;
}

function seletorEmpresa(dados) {
  if (!estado.admin) return '';
  const opcoes = (dados.empresas || estado.empresas || [])
    .map(
      (e) =>
        `<option value="${e.id}" ${String(e.id) === String(estado.empresaSel) ? 'selected' : ''}>${esc(e.nome || `Empresa ${e.id}`)}</option>`
    )
    .join('');
  return `
    <section class="card caixa-empresa">
      <div class="campo">
        <label>Empresa do caixa</label>
        <select data-empresa>
          <option value="">Escolha uma empresa…</option>
          ${opcoes}
        </select>
      </div>
    </section>`;
}

function formularioAbrir(dados) {
  const ultimo = (dados.historico || [])[0];
  const sugerido = ultimo ? Number(ultimo.saldo_final) || 0 : 0;
  return `
    <section class="card">
      <h2>Abrir caixa</h2>
      <p class="subtitulo">O resumo do dia usa a data de referência abaixo: notas emitidas e contas quitadas nesse dia.</p>
      <form class="caixa-form" data-form-abrir>
        <div class="campo">
          <label>Saldo inicial (R$)</label>
          <input name="saldo_inicial" type="text" inputmode="decimal" autocomplete="off" value="${esc(fmtValorInput(sugerido) || '0')}" required />
          ${ultimo ? `<p class="campo-dica">Sugerido pelo fechamento de ${fmtDia(ultimo.data_referencia)} (${fmtMoeda(sugerido)}). Pode alterar.</p>` : ''}
        </div>
        <div class="campo">
          <label>Data de referência</label>
          <input name="data_referencia" type="date" value="${esc(dados.hoje || '')}" required />
        </div>
        <div class="campo campo-largo">
          <label>Observações (opcional)</label>
          <input name="observacoes" maxlength="500" placeholder="Ex.: fundo de troco, conferência inicial…" />
        </div>
        <div class="campo-acao">
          <button class="btn btn-primario" type="submit">${icon('check', 17)} Abrir caixa</button>
        </div>
      </form>
    </section>`;
}

function caixaAberto(dados) {
  const c = dados.aberto;
  const r = c.resumo || {};
  const entradas = (r.total_contas_recebidas || 0) + (r.total_entradas_manuais || 0);
  const saidas = (r.total_notas || 0) + (r.total_contas_pagas || 0) + (r.total_saidas_manuais || 0);
  const lancamentos = c.lancamentos || [];
  const diaAnterior = dados.hoje && c.data_referencia && String(c.data_referencia).slice(0, 10) < String(dados.hoje).slice(0, 10);

  return `
    ${diaAnterior ? `<div class="aviso aviso-ia caixa-alerta" role="alert">${icon('alerta', 19)}<div><strong>Caixa de dia anterior ainda aberto.</strong> A referência é ${fmtDia(c.data_referencia)} e hoje é ${fmtDia(dados.hoje)}. Confira e feche este caixa antes de abrir o de hoje.</div></div>` : ''}
    <section class="cards-stats caixa-stats">
      <div class="stat"><span class="stat-label">Saldo inicial</span><strong>${fmtMoeda(r.saldo_inicial)}</strong></div>
      <div class="stat"><span class="stat-label">Entradas</span><strong class="entrada">${fmtMoeda(entradas)}</strong></div>
      <div class="stat"><span class="stat-label">Saídas</span><strong class="saida">${fmtMoeda(saidas)}</strong></div>
      <div class="stat destaque"><span class="stat-label">Saldo atual</span><strong>${fmtMoeda(r.saldo_final)}</strong></div>
    </section>

    <section class="card">
      <div class="caixa-topo">
        <div>
          <h2>Caixa aberto</h2>
          <p class="subtitulo">Dia de referência <strong>${fmtDia(c.data_referencia)}</strong> · aberto em ${fmtDataHora(c.aberto_em)}</p>
        </div>
        <span class="conta-badge status-aberta">Aberto</span>
      </div>

      <div class="caixa-resumo">
        ${linhaResumo('Saldo inicial', r.saldo_inicial)}
        ${linhaResumo('Notas do dia', r.total_notas, `${c.notas_sem_conta || 0} nota(s) sem conta vinculada`, 'saida')}
        ${linhaResumo('Contas pagas', r.total_contas_pagas, `${(c.contas_pagas || []).length} conta(s)`, 'saida')}
        ${linhaResumo('Contas recebidas', r.total_contas_recebidas, `${(c.contas_recebidas || []).length} conta(s)`, 'entrada')}
        ${linhaResumo('Entradas manuais', r.total_entradas_manuais, '', 'entrada')}
        ${linhaResumo('Saídas manuais', r.total_saidas_manuais, '', 'saida')}
        ${linhaResumo('Saldo final previsto', r.saldo_final, '', 'total')}
      </div>
      ${(c.notas || []).some((n) => n.tem_conta)
        ? '<p class="campo-dica">Notas que já viraram conta não entram no saldo para não contar duas vezes. O valor aparece no movimento abaixo.</p>'
        : ''}
    </section>

    <section class="card">
      <h2>Notas por forma de pagamento</h2>
      ${graficoFormasPagamento(c.notas || [])}
    </section>

    <section class="card">
      <h2>Lançamento manual</h2>
      <div class="caixa-rapidos" role="group" aria-label="Lançamentos rápidos">
        ${RAPIDOS.map((item, idx) => `<button class="chip-rapido" type="button" data-rapido="${idx}">${esc(item.rotulo)}<small>${item.tipo === 'entrada' ? 'entrada' : 'saída'}</small></button>`).join('')}
      </div>
      <form class="caixa-form" data-form-lanc>
        <div class="campo">
          <label>Tipo</label>
          <select name="tipo">
            <option value="entrada">Entrada</option>
            <option value="saida">Saída</option>
          </select>
        </div>
        <div class="campo">
          <label>Descrição</label>
          <input name="descricao" maxlength="200" placeholder="Ex.: troco, sangria, vale…" />
        </div>
        <div class="campo">
          <label>Valor (R$)</label>
          <input name="valor" type="text" inputmode="decimal" autocomplete="off" placeholder="Ex.: 50,00" required />
        </div>
        <div class="campo-acao">
          <button class="btn btn-secundario" type="submit">${icon('mais', 17)} Adicionar</button>
        </div>
      </form>

      ${
        lancamentos.length
          ? `<div class="lanc-lista">
              ${lancamentos
                .map(
                  (l) => `
                <div class="lanc-item ${l.tipo}">
                  <div>
                    <strong>${esc(l.descricao || (l.tipo === 'entrada' ? 'Entrada' : 'Saída'))}</strong>
                    <small>${fmtDataHora(l.criado_em)}</small>
                  </div>
                  <span>${l.tipo === 'entrada' ? '+' : '−'} ${fmtMoeda(l.valor)}</span>
                  <button class="btn-icone btn-perigo-fantasma" type="button" data-apagar-lanc="${l.id}" aria-label="Excluir lançamento">${icon('lixeira', 16)}</button>
                </div>`
                )
                .join('')}
            </div>`
          : '<p class="campo-dica">Nenhum lançamento manual. Use o formulário acima para entradas e saídas que não vêm de notas ou contas.</p>'
      }
    </section>

    <section class="card">
      <h2>Movimento do dia · ${fmtDia(c.data_referencia)}</h2>
      <h3 class="caixa-subtitulo">Notas</h3>
      ${listaNotas(c.notas || [])}
      <h3 class="caixa-subtitulo">Contas pagas</h3>
      ${listaContas(c.contas_pagas || [], 'Nenhuma conta paga neste dia.')}
      <h3 class="caixa-subtitulo">Contas recebidas</h3>
      ${listaContas(c.contas_recebidas || [], 'Nenhuma conta recebida neste dia.')}
    </section>

    <section class="card caixa-fechamento">
      <h2>Fechar caixa</h2>
      <p>Saldo previsto de <strong>${fmtMoeda(r.saldo_final)}</strong>. Conte o dinheiro e informe abaixo para ver a diferença. Ao fechar, o resumo fica registrado no histórico e não pode ser alterado.</p>
      <div class="caixa-form caixa-form-fechar">
        <div class="campo">
          <label>Valor contado (R$)</label>
          <input data-valor-contado type="text" inputmode="decimal" autocomplete="off" placeholder="Ex.: 1.250,00" />
        </div>
        <div class="campo">
          <label>Observações do fechamento (opcional)</label>
          <input data-obs-fechar maxlength="500" placeholder="Ex.: conferido por…" />
        </div>
      </div>
      <div class="caixa-foto-fechamento">
        <span class="caixa-foto-titulo">Foto do fechamento (opcional)</span>
        <div class="caixa-foto-acoes" data-foto-acoes>
          <label class="btn btn-secundario btn-anexar"><input class="input-arquivo" type="file" accept="image/*" capture="environment" data-foto-camera aria-label="Fotografar o fechamento" />${icon('camera', 17)} Fotografar</label>
          <label class="btn btn-fantasma btn-anexar"><input class="input-arquivo" type="file" accept="image/*" data-foto-galeria aria-label="Escolher foto do fechamento" />${icon('imagem', 17)} Galeria</label>
        </div>
        <div class="caixa-foto-previa" data-foto-previa hidden>
          <img data-foto-img alt="Foto do fechamento anexada" />
          <div class="caixa-foto-previa-acoes">
            <label class="btn btn-secundario btn-pequeno btn-anexar"><input class="input-arquivo" type="file" accept="image/*" capture="environment" data-foto-trocar aria-label="Trocar foto do fechamento" />Trocar foto</label>
            <button class="btn btn-fantasma btn-pequeno" type="button" data-foto-remover>Remover</button>
          </div>
        </div>
        <p class="campo-dica" data-foto-status aria-live="polite">Anexe a foto do fechamento e a IA preenche o valor contado. Você pode corrigir antes de fechar.</p>
      </div>
      <div class="caixa-diferenca" data-diferenca aria-live="polite">Informe o valor contado para conferir a diferença.</div>
      <div class="caixa-fechamento-acoes">
        <button class="btn btn-primario" type="button" data-fechar>${icon('check', 17)} Fechar caixa</button>
        <button class="btn btn-secundario" type="button" data-copiar-resumo>${icon('copiar', 16)} Copiar resumo</button>
        <button class="btn btn-fantasma btn-excluir-caixa" type="button" data-excluir-aberto>${icon('lixeira', 16)} Excluir caixa</button>
      </div>
    </section>`;
}

export async function renderCaixa(main) {
  const carregar = async () => {
    const qs = estado.empresaSel ? `?empresa_id=${encodeURIComponent(estado.empresaSel)}` : '';
    return api(`/api/caixa${qs}`);
  };

  let dados;
  try {
    dados = await carregar();
  } catch (erro) {
    main.innerHTML = `<div class="pagina"><div class="vazio"><strong>${esc(erro.message || 'Não foi possível carregar o caixa.')}</strong></div></div>`;
    return;
  }

  estado.admin = Boolean(dados.admin);
  if (Array.isArray(dados.empresas) && dados.empresas.length) estado.empresas = dados.empresas;
  if (!estado.admin) estado.empresaSel = String(dados.empresa_id || '');

  const empresaId = () => (estado.admin ? estado.empresaSel : '');
  const queryEmpresa = () =>
    estado.admin && estado.empresaSel ? `?empresa_id=${encodeURIComponent(estado.empresaSel)}` : '';

  const desenhar = () => {
    const precisaEscolher = estado.admin && !estado.empresaSel;

    main.innerHTML = `
      <div class="pagina caixa-pagina">
        <div class="cabecalho-pagina">
          <div>
            <h1>Caixa</h1>
            <p class="subtitulo">
              Abra o caixa, registre entradas e saídas e feche o dia.
              ${dados.empresa_nome ? ` · ${esc(dados.empresa_nome)}` : ''}
            </p>
          </div>
        </div>

        ${seletorEmpresa(dados)}

        ${
          precisaEscolher
            ? `<section class="card"><div class="vazio"><strong>Escolha uma empresa acima.</strong><p>O caixa é sempre de uma empresa. Selecione qual deseja abrir ou conferir.</p></div></section>
               <section class="card"><h2>Histórico</h2><p class="campo-dica">Selecione uma empresa para ver o histórico.</p></section>`
            : `${dados.aberto ? caixaAberto(dados) : formularioAbrir(dados)}
               <section class="card">
                 <h2>Histórico de fechamentos</h2>
                 ${listaHistorico(dados.historico || [])}
               </section>`
        }
      </div>`;

    ligarEventos();
  };

  const recarregar = async () => {
    dados = await carregar();
    estado.admin = Boolean(dados.admin);
    if (Array.isArray(dados.empresas) && dados.empresas.length) estado.empresas = dados.empresas;
    desenhar();
  };

  const ligarEventos = () => {
    main.querySelector('[data-empresa]')?.addEventListener('change', async (e) => {
      estado.empresaSel = e.target.value;
      try {
        await recarregar();
      } catch (erro) {
        toast(erro.message, 'erro');
      }
    });

    main.querySelector('[data-form-abrir]')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const fd = new FormData(form);
      const botao = form.querySelector('button[type="submit"]');
      const saldoInicial = numeroBR(fd.get('saldo_inicial'));
      if (saldoInicial < 0) {
        toast('O saldo inicial não pode ser negativo.', 'erro');
        return;
      }
      if (botao) botao.disabled = true;
      try {
        await api('/api/caixa/abrir', {
          method: 'POST',
          body: JSON.stringify({
            saldo_inicial: saldoInicial,
            data_referencia: fd.get('data_referencia') || '',
            observacoes: fd.get('observacoes') || '',
            empresa_id: empresaId() || undefined,
          }),
        });
        toast('Caixa aberto.');
        await recarregar();
      } catch (erro) {
        toast(erro.message, 'erro');
        if (botao) botao.disabled = false;
      }
    });

    main.querySelector('[data-form-lanc]')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const fd = new FormData(form);
      const botao = form.querySelector('button[type="submit"]');
      const valor = numeroBR(fd.get('valor'));
      if (!(valor > 0)) {
        toast('Informe um valor maior que zero. Ex.: 50,00', 'erro');
        form.querySelector('[name="valor"]')?.focus();
        return;
      }
      if (botao) botao.disabled = true;
      try {
        await api('/api/caixa/lancamentos', {
          method: 'POST',
          body: JSON.stringify({
            caixa_id: dados.aberto?.id,
            tipo: fd.get('tipo') || 'entrada',
            descricao: fd.get('descricao') || '',
            valor,
            empresa_id: empresaId() || undefined,
          }),
        });
        toast('Lançamento adicionado.');
        await recarregar();
      } catch (erro) {
        toast(erro.message, 'erro');
        if (botao) botao.disabled = false;
      }
    });

    main.querySelectorAll('[data-rapido]').forEach((botao) =>
      botao.addEventListener('click', () => {
        const item = RAPIDOS[Number(botao.dataset.rapido)];
        const form = main.querySelector('[data-form-lanc]');
        if (!item || !form) return;
        const selectTipo = form.querySelector('[name="tipo"]');
        for (const opcao of selectTipo.options || []) opcao.selected = opcao.value === item.tipo;
        form.querySelector('[name="descricao"]').value = item.descricao;
        const campoValor = form.querySelector('[name="valor"]');
        campoValor.focus?.();
        campoValor.select?.();
      })
    );

    const previsto = () => Number(dados.aberto?.resumo?.saldo_final) || 0;
    const campoContado = main.querySelector('[data-valor-contado]');
    const caixaDiferenca = main.querySelector('[data-diferenca]');
    const atualizarDiferenca = () => {
      if (!campoContado || !caixaDiferenca) return;
      const bruto = campoContado.value.trim();
      caixaDiferenca.className = 'caixa-diferenca';
      if (!bruto) {
        caixaDiferenca.textContent = 'Informe o valor contado para conferir a diferença.';
        return;
      }
      const diferenca = arredondar(numeroBR(bruto) - previsto());
      const rotulo = rotuloDiferenca(diferenca);
      caixaDiferenca.classList.add(rotulo);
      caixaDiferenca.innerHTML =
        rotulo === 'zerado'
          ? `<strong>Diferença zerada.</strong> O contado bate com o saldo previsto de ${fmtMoeda(previsto())}.`
          : `<strong>${rotulo === 'sobra' ? 'Sobra' : 'Falta'} de ${fmtMoeda(Math.abs(diferenca))}.</strong> Contado ${fmtMoeda(numeroBR(bruto))} contra ${fmtMoeda(previsto())} previstos (diferença ${fmtDiferenca(diferenca)}).`;
    };
    campoContado?.addEventListener('input', atualizarDiferenca);

    // Foto do fechamento: anexa, IA lê o valor contado e preenche o campo.
    let fotoFechamento = null;
    const previaFoto = main.querySelector('[data-foto-previa]');
    const imgFoto = main.querySelector('[data-foto-img]');
    const statusFoto = main.querySelector('[data-foto-status]');
    const definirStatusFoto = (texto) => {
      if (statusFoto) statusFoto.textContent = texto;
    };
    const anexarFotoFechamento = async (arquivo) => {
      if (!arquivo) return;
      try {
        const { grande, ia } = await prepararImagem(arquivo);
        fotoFechamento = grande;
        if (imgFoto) imgFoto.src = grande;
        if (previaFoto) previaFoto.hidden = false;
        definirStatusFoto('Foto anexada. Lendo o valor contado com IA…');
        try {
          const resultado = await api('/api/ia/fechamento', {
            method: 'POST',
            body: JSON.stringify({ imagem: ia }),
          });
          const valor = resultado?.fechamento?.valor_contado;
          if (valor !== null && valor !== undefined && Number(valor) > 0) {
            if (campoContado) campoContado.value = fmtValorInput(valor);
            atualizarDiferenca();
            definirStatusFoto(
              `IA leu ${fmtMoeda(valor)} na foto e preencheu o valor contado. Confira e corrija se precisar.`
            );
            toast('Valor contado preenchido pela IA.', 'ok');
          } else {
            definirStatusFoto(
              'A IA não encontrou o valor contado nesta foto. Informe o valor manualmente; a foto fica anexada ao fechamento.'
            );
          }
        } catch (erro) {
          definirStatusFoto(
            `Não consegui ler a foto com IA (${erro.message}). Informe o valor manualmente; a foto fica anexada ao fechamento.`
          );
        }
      } catch (erro) {
        toast(erro.message || 'Não foi possível usar esta imagem.', 'erro');
      }
    };
    for (const seletor of ['[data-foto-camera]', '[data-foto-galeria]', '[data-foto-trocar]']) {
      main.querySelector(seletor)?.addEventListener('change', async (e) => {
        const arquivo = e.target.files?.[0];
        e.target.value = '';
        await anexarFotoFechamento(arquivo);
      });
    }
    main.querySelector('[data-foto-remover]')?.addEventListener('click', () => {
      fotoFechamento = null;
      if (previaFoto) previaFoto.hidden = true;
      if (imgFoto) imgFoto.removeAttribute('src');
      definirStatusFoto('Foto removida. Anexe outra ou feche sem foto.');
    });
    main.querySelectorAll('[data-foto-hist]').forEach((botao) =>
      botao.addEventListener('click', () => {
        const c = (dados.historico || [])[Number(botao.dataset.fotoHist)];
        if (c?.foto_fechamento_url) {
          abrirZoom(c.foto_fechamento_url, `Foto do fechamento de ${fmtDia(c.data_referencia)}`);
        }
      })
    );

    const copiarResumo = async (texto) => {
      const ok = await copiarTexto(texto);
      toast(ok ? 'Resumo copiado. É só colar onde quiser.' : 'Não consegui copiar automaticamente neste navegador.', ok ? 'ok' : 'erro');
    };

    main.querySelector('[data-copiar-resumo]')?.addEventListener('click', () => {
      const c = dados.aberto;
      if (!c) return;
      const bruto = campoContado?.value.trim();
      copiarResumo(
        textoResumo({
          titulo: `Caixa${dados.empresa_nome ? ` · ${dados.empresa_nome}` : ''}`,
          dataReferencia: c.data_referencia,
          resumo: c.resumo,
          notas: c.notas,
          contado: bruto ? numeroBR(bruto) : null,
          foto: Boolean(fotoFechamento),
          observacoes: main.querySelector('[data-obs-fechar]')?.value.trim() || '',
        })
      );
    });

    main.querySelectorAll('[data-copiar-hist]').forEach((botao) =>
      botao.addEventListener('click', () => {
        const c = (dados.historico || [])[Number(botao.dataset.copiarHist)];
        if (!c) return;
        copiarResumo(
          textoResumo({
            titulo: `Fechamento de caixa${dados.empresa_nome ? ` · ${dados.empresa_nome}` : ''}`,
            dataReferencia: c.data_referencia,
            resumo: c,
            notas: [],
            foto: Boolean(c.foto_fechamento_url),
            observacoes: c.observacoes || '',
          })
        );
      })
    );

    const excluirCaixaUI = async (caixa, saldo, aberto) => {
      if (!caixa) return;
      const ok = await confirmar({
        titulo: 'Excluir este caixa?',
        texto: `Caixa de ${fmtDia(caixa.data_referencia)} (${aberto ? 'aberto' : 'fechado'}), saldo de ${fmtMoeda(saldo)}. Os lançamentos manuais dele também serão excluídos. Notas e contas não são apagadas. Não dá para desfazer.`,
        confirmar: 'Excluir caixa',
        perigo: true,
      });
      if (!ok) return;
      try {
        const qs = queryEmpresa();
        await api(`/api/caixa/${caixa.id}${qs}`, { method: 'DELETE' });
        toast('Caixa excluído.');
        await recarregar();
      } catch (erro) {
        toast(erro.message, 'erro');
      }
    };

    main.querySelector('[data-excluir-aberto]')?.addEventListener('click', () =>
      excluirCaixaUI(dados.aberto, previsto(), true)
    );
    main.querySelectorAll('[data-excluir-hist]').forEach((botao) =>
      botao.addEventListener('click', () => {
        const c = (dados.historico || [])[Number(botao.dataset.excluirHist)];
        excluirCaixaUI(c, c?.saldo_final, false);
      })
    );

    main.querySelectorAll('[data-apagar-lanc]').forEach((botao) =>
      botao.addEventListener('click', async () => {
        const ok = await confirmar({
          titulo: 'Excluir lançamento?',
          texto: 'Este lançamento manual sai do caixa e o saldo é recalculado.',
          confirmar: 'Excluir',
          perigo: true,
        });
        if (!ok) return;
        try {
          const qs = new URLSearchParams({ caixa_id: String(dados.aberto?.id || '') });
          if (estado.admin && estado.empresaSel) qs.set('empresa_id', estado.empresaSel);
          await api(`/api/caixa/lancamentos/${botao.dataset.apagarLanc}?${qs.toString()}`, { method: 'DELETE' });
          toast('Lançamento excluído.');
          await recarregar();
        } catch (erro) {
          toast(erro.message, 'erro');
        }
      })
    );

    main.querySelector('[data-fechar]')?.addEventListener('click', async (e) => {
      const botao = e.currentTarget;
      const bruto = campoContado?.value.trim() || '';
      const contado = bruto ? numeroBR(bruto) : null;
      const diferenca = contado === null ? null : arredondar(contado - previsto());
      const texto =
        (contado === null
          ? `Saldo previsto de ${fmtMoeda(previsto())}, sem valor contado informado.`
          : `Saldo previsto: ${fmtMoeda(previsto())}. Valor contado: ${fmtMoeda(contado)}. Diferença: ${fmtDiferenca(diferenca)} (${rotuloDiferenca(diferenca)}).`) +
        (fotoFechamento ? ' A foto do fechamento fica anexada no histórico.' : '') +
        ' O resumo será gravado no histórico e não poderá ser alterado.';
      const ok = await confirmar({
        titulo: 'Fechar o caixa agora?',
        texto,
        confirmar: 'Fechar caixa',
        perigo: false,
      });
      if (!ok) return;
      botao.disabled = true;
      const obsUsuario = main.querySelector('[data-obs-fechar]')?.value.trim() || '';
      const conferencia =
        contado === null
          ? ''
          : `Conferência: contado ${fmtMoeda(contado)} · previsto ${fmtMoeda(previsto())} · diferença ${fmtDiferenca(diferenca)} (${rotuloDiferenca(diferenca)}).`;
      const observacoes = [conferencia, obsUsuario].filter(Boolean).join(' ').slice(0, 500);
      try {
        await api('/api/caixa/fechar', {
          method: 'POST',
          body: JSON.stringify({
            caixa_id: dados.aberto?.id,
            observacoes,
            foto_fechamento: fotoFechamento || undefined,
            empresa_id: empresaId() || undefined,
          }),
        });
        toast('Caixa fechado.');
        await recarregar();
      } catch (erro) {
        toast(erro.message, 'erro');
        botao.disabled = false;
      }
    });
  };

  desenhar();
}
