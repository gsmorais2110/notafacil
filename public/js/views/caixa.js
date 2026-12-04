import { api, esc, fmtData, fmtMoeda, icon, toast } from '../comum.js';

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
          (c) => `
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
  return `
    <section class="card">
      <h2>Abrir caixa</h2>
      <p class="subtitulo">O resumo do dia usa a data de referência abaixo: notas emitidas e contas quitadas nesse dia.</p>
      <form class="caixa-form" data-form-abrir>
        <div class="campo">
          <label>Saldo inicial (R$)</label>
          <input name="saldo_inicial" type="number" inputmode="decimal" step="0.01" min="0" value="0" required />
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

  return `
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
      <h2>Lançamento manual</h2>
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
          <input name="valor" type="number" inputmode="decimal" step="0.01" min="0.01" required />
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
      <p>Confira o saldo de <strong>${fmtMoeda(r.saldo_final)}</strong>. Ao fechar, o resumo fica registrado no histórico e não pode ser alterado.</p>
      <div class="campo">
        <label>Observações do fechamento (opcional)</label>
        <input data-obs-fechar maxlength="500" placeholder="Ex.: diferença de caixa, conferido por…" />
      </div>
      <button class="btn btn-primario" type="button" data-fechar>${icon('check', 17)} Fechar caixa</button>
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
      if (botao) botao.disabled = true;
      try {
        await api('/api/caixa/abrir', {
          method: 'POST',
          body: JSON.stringify({
            saldo_inicial: Number(fd.get('saldo_inicial') || 0),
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
      if (botao) botao.disabled = true;
      try {
        await api('/api/caixa/lancamentos', {
          method: 'POST',
          body: JSON.stringify({
            caixa_id: dados.aberto?.id,
            tipo: fd.get('tipo') || 'entrada',
            descricao: fd.get('descricao') || '',
            valor: Number(fd.get('valor') || 0),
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

    main.querySelectorAll('[data-apagar-lanc]').forEach((botao) =>
      botao.addEventListener('click', async () => {
        if (!confirm('Excluir este lançamento?')) return;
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
      if (!confirm('Fechar o caixa agora? O resumo será gravado no histórico.')) return;
      e.currentTarget.disabled = true;
      try {
        await api('/api/caixa/fechar', {
          method: 'POST',
          body: JSON.stringify({
            caixa_id: dados.aberto?.id,
            observacoes: main.querySelector('[data-obs-fechar]')?.value || '',
            empresa_id: empresaId() || undefined,
          }),
        });
        toast('Caixa fechado.');
        await recarregar();
      } catch (erro) {
        toast(erro.message, 'erro');
        e.currentTarget.disabled = false;
      }
    });
  };

  desenhar();
}
