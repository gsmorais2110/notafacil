import { api, esc, fmtMoeda, icon, toast } from '../comum.js';
import { prepararPdf } from '../pdf.js';

const TIPOS = [
  ['pagar', 'A pagar'],
  ['receber', 'A receber'],
];
const STATUS = [
  ['aberta', 'Aberta'],
  ['paga', 'Paga'],
  ['recebida', 'Recebida'],
  ['cancelada', 'Cancelada'],
];

function opcoes(lista, sel) {
  return lista.map(([v, r]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(r)}</option>`).join('');
}

function fmtData(s) {
  if (!s) return '—';
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : esc(s);
}

function statusLabel(s) {
  return (STATUS.find(([v]) => v === s) || [s, s])[1];
}

function hojeLocalISO() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function contaVencida(c) {
  if (c.status !== 'aberta' || !c.vencimento) return false;
  return c.vencimento < hojeLocalISO();
}

export async function renderContas(main) {
  const filtros = { tipo: '', status: '', busca: '', mes: '', de: '', ate: '' };
  let cnpjEmpresa = '';
  let empresaNome = '';

  try {
    const me = await api('/api/minha-empresa');
    cnpjEmpresa = me?.cnpj || '';
    empresaNome = me?.nome || '';
  } catch {
    /* segue */
  }

  const query = () => {
    const p = new URLSearchParams();
    for (const k of Object.keys(filtros)) if (filtros[k]) p.set(k, filtros[k]);
    if (cnpjEmpresa) p.set('cnpj', cnpjEmpresa);
    return p.toString();
  };

  const formulario = (c = null) => `
    <form class="conta-form" data-conta-form data-edit-id="${c ? c.id : ''}">
      <div class="campo"><label>Tipo</label><select name="tipo">${opcoes(TIPOS, c?.tipo || 'pagar')}</select></div>
      <div class="campo"><label>Contraparte (emitente / cliente)</label><input name="contraparte" value="${esc(c?.contraparte || '')}" required /></div>
      <div class="campo"><label>CNPJ da contraparte</label><input name="contraparte_cnpj" inputmode="numeric" value="${esc(c?.contraparte_cnpj || '')}" /></div>
      <div class="campo"><label>Descrição</label><input name="descricao" value="${esc(c?.descricao || '')}" /></div>
      <div class="campo"><label>Valor (R$)</label><input name="valor" type="number" inputmode="decimal" step="0.01" min="0" value="${c ? c.valor : ''}" required /></div>
      <div class="campo"><label>Vencimento</label><input name="vencimento" type="date" value="${esc(c?.vencimento || '')}" /></div>
      <div class="campo"><label>Emissão</label><input name="emissao" type="date" value="${esc(c?.emissao || '')}" /></div>
      <div class="campo"><label>CNPJ da empresa</label><input name="cnpj" inputmode="numeric" value="${esc(c?.cnpj || cnpjEmpresa)}" /></div>
      <div class="campo campo-acao">
        <button class="btn btn-primario" type="submit">${icon('check', 17)} ${c ? 'Salvar alterações' : 'Adicionar conta'}</button>
        ${c ? '<button class="btn btn-fantasma" type="button" data-cancelar-edicao>Cancelar</button>' : ''}
      </div>
    </form>`;

  const pintar = async () => {
    const qs = query();
    let dados;
    try {
      dados = await api(`/api/contas${qs ? `?${qs}` : ''}`);
    } catch {
      main.innerHTML = `<div class="pagina"><div class="vazio"><strong>Não foi possível carregar as contas.</strong></div></div>`;
      return;
    }

    const contas = dados.contas || [];
    const r = dados.resumo || {};

    main.innerHTML = `
      <div class="pagina contas-pagina">
        <div class="cabecalho-pagina">
          <div>
            <h1>Notas e contas</h1>
            <p class="subtitulo">
              Notas e contas (a pagar / a receber) do CNPJ
              <strong>${esc(formatarCnpj(cnpjEmpresa) || '—')}</strong>
              ${empresaNome ? ` · ${esc(empresaNome)}` : ''}
            </p>
          </div>
          <div class="acoes">
            <a class="btn btn-secundario" href="#/notas">${icon('lista', 17)} Notas do meu CNPJ</a>
            <button class="btn btn-primario" type="button" data-puxar>${icon('raio', 17)} Puxar das notas</button>
            <label class="btn btn-primario btn-anexar" data-puxar-ia><input class="input-arquivo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" data-ia-foto aria-label="Puxar com IA (foto)" /><span data-puxar-ia-rotulo>${icon('raio', 17)} Puxar com IA (foto)</span></label>
            <label class="btn btn-secundario btn-anexar" data-puxar-ia-pdf><input class="input-arquivo" type="file" accept="application/pdf,.pdf" data-ia-pdf aria-label="Puxar com IA (PDF)" /><span data-puxar-ia-pdf-rotulo>${icon('documento', 17)} Puxar com IA (PDF)</span></label>
          </div>
        </div>

        <section class="cards-stats">
          <div class="stat"><span class="stat-label">A pagar</span><strong>${fmtMoeda(r.aPagar)}</strong></div>
          <div class="stat"><span class="stat-label">A receber</span><strong>${fmtMoeda(r.aReceber)}</strong></div>
          <div class="stat"><span class="stat-label">Em aberto</span><strong>${r.abertas || 0}</strong></div>
          <div class="stat"><span class="stat-label">Vencidas</span><strong>${r.vencidas || 0}</strong></div>
        </section>

        <section class="card">
          <h2>${contas.length === 0 ? 'Nenhuma conta ainda' : 'Filtros'}</h2>
          <form class="filtros-rel" data-form-filtros>
            <div class="campo"><label>Busca</label><input type="search" data-f-busca value="${esc(filtros.busca)}" placeholder="Contraparte, CNPJ, descrição" /></div>
            <div class="campo"><label>Tipo</label><select data-f-tipo><option value="">Todos</option>${opcoes(TIPOS, filtros.tipo)}</select></div>
            <div class="campo"><label>Situação</label><select data-f-status><option value="">Todas</option>${opcoes(STATUS, filtros.status)}</select></div>
            <div class="campo"><label>Vencimento no mês</label><input type="month" data-f-mes value="${esc(filtros.mes)}" /></div>
            <div class="campo"><label>De</label><input type="date" data-f-de value="${esc(filtros.de)}" /></div>
            <div class="campo"><label>Até</label><input type="date" data-f-ate value="${esc(filtros.ate)}" /></div>
            <div class="campo campo-acao"><button class="btn btn-primario" type="submit">Filtrar</button><button class="btn btn-fantasma" type="button" data-limpar>Limpar</button></div>
          </form>
        </section>

        <section class="card">
          <h2>${main.dataset.editando === '1' ? 'Editar conta' : 'Nova conta'}</h2>
          ${formulario(main.__editando || null)}
        </section>

        <section class="contas-lista" aria-label="Contas">
          ${contas.length === 0 ? `<div class="vazio"><strong>Nada por aqui.</strong><p>Clique em “Puxar das notas” para criar contas a pagar a partir das notas do seu CNPJ, ou adicione uma conta manualmente.</p></div>` : ''}
          ${contas.map((c) => `
            <article class="conta-item ${c.status === 'cancelada' ? 'inativa' : ''} ${contaVencida(c) ? 'vencida' : ''}">
              <div class="conta-info">
                <div class="conta-topo">
                  <strong>${esc(c.contraparte || 'Sem contraparte')}</strong>
                  <span class="conta-badge tipo-${c.tipo}">${esc(TIPOS.find(([v]) => v === c.tipo)?.[1] || c.tipo)}</span>
                  <span class="conta-badge status-${c.status}">${esc(statusLabel(c.status))}</span>
                  ${contaVencida(c) ? '<span class="conta-badge vencida-badge">Vencida</span>' : ''}
                </div>
                ${c.descricao ? `<p class="conta-desc">${esc(c.descricao)}</p>` : ''}
                <div class="conta-meta">
                  <span>Venc. ${fmtData(c.vencimento)}</span>
                  ${c.emissao ? `<span>Emissão ${fmtData(c.emissao)}</span>` : ''}
                  ${c.contraparte_cnpj ? `<span>CNPJ ${esc(formatarCnpj(c.contraparte_cnpj))}</span>` : ''}
                  ${c.nota_id ? `<a href="#/nota/${c.nota_id}">${icon('nota', 14)} Nota #${c.nota_id}</a>` : ''}
                </div>
              </div>
              <div class="conta-valor-lado">
                <strong>${fmtMoeda(c.valor)}</strong>
                <div class="acoes-linha">
                  ${c.status === 'aberta'
                    ? `<button class="btn btn-secundario btn-pequeno" type="button" data-quitar="${c.id}">${icon('check', 15)} Quitar</button>`
                    : `<button class="btn btn-fantasma btn-pequeno" type="button" data-reabrir="${c.id}">Reabrir</button>`}
                  <button class="btn btn-fantasma btn-pequeno" type="button" data-editar="${c.id}">Editar</button>
                  <button class="btn btn-perigo btn-pequeno" type="button" data-apagar-conta="${c.id}">Excluir</button>
                </div>
              </div>
            </article>`).join('')}
        </section>
      </div>`;

    // ---------- eventos ----------
    main.querySelector('[data-ia-foto]')?.addEventListener('change', async (e) => {
      const arquivo = e.target.files && e.target.files[0];
      if (!arquivo) return;
      const botao = main.querySelector('[data-puxar-ia]');
      const rotulo = main.querySelector('[data-puxar-ia-rotulo]');
      if (botao) botao.setAttribute('aria-disabled', 'true');
      e.target.disabled = true;
      if (rotulo) { rotulo.dataset.rotulo = rotulo.innerHTML; rotulo.textContent = 'Analisando com IA…'; }
      try {
        const imagem = await paraDataUrl(arquivo);
        const r = await api('/api/contas/ia', { method: 'POST', body: JSON.stringify({ imagem }) });
        if (r.ja_existia) toast('Essa nota ja virou conta.');
        else {
          const rec = r.reconhecido || {};
          toast('IA reconheceu a conta' + (rec.vencimento ? ' - venc. ' + fmtData(rec.vencimento) : ''));
        }
        await pintar();
      } catch (erro) {
        toast(erro.message, 'erro');
        if (botao) botao.removeAttribute('aria-disabled');
        e.target.disabled = false;
        if (rotulo && rotulo.dataset.rotulo) rotulo.innerHTML = rotulo.dataset.rotulo;
      } finally {
        e.target.value = '';
      }
    });

    main.querySelector('[data-ia-pdf]')?.addEventListener('change', async (e) => {
      const arquivo = e.target.files && e.target.files[0];
      if (!arquivo) return;
      const botao = main.querySelector('[data-puxar-ia-pdf]');
      const rotulo = main.querySelector('[data-puxar-ia-pdf-rotulo]');
      if (botao) botao.setAttribute('aria-disabled', 'true');
      e.target.disabled = true;
      if (rotulo) { rotulo.dataset.rotulo = rotulo.innerHTML; rotulo.textContent = 'Lendo o PDF…'; }
      try {
        const pdf = await prepararPdf(arquivo);
        if (rotulo) rotulo.textContent = 'Analisando com IA…';
        const corpo = pdf.texto ? { texto_pdf: pdf.texto } : { imagens: pdf.imagensIA };
        const r = await api('/api/contas/ia', { method: 'POST', body: JSON.stringify(corpo) });
        if (r.ja_existia) toast('Essa nota ja virou conta.');
        else {
          const rec = r.reconhecido || {};
          toast('IA reconheceu a conta' + (rec.vencimento ? ' - venc. ' + fmtData(rec.vencimento) : ''));
        }
        await pintar();
      } catch (erro) {
        toast(erro.message, 'erro');
        if (botao) botao.removeAttribute('aria-disabled');
        e.target.disabled = false;
        if (rotulo && rotulo.dataset.rotulo) rotulo.innerHTML = rotulo.dataset.rotulo;
      } finally {
        e.target.value = '';
      }
    });

    main.querySelector('[data-puxar]')?.addEventListener('click', async (e) => {
      e.target.disabled = true;
      try {
        const r2 = await api('/api/contas/importar-notas', { method: 'POST' });
        toast(r2.criadas > 0 ? `${r2.criadas} conta(s) criada(s) a partir das notas.` : 'Nenhuma nota nova para puxar.');
        await pintar();
      } catch (erro) {
        toast(erro.message, 'erro');
        e.target.disabled = false;
      }
    });

    const formFiltros = main.querySelector('[data-form-filtros]');
    formFiltros?.addEventListener('submit', (e) => {
      e.preventDefault();
      filtros.busca = main.querySelector('[data-f-busca]').value.trim();
      filtros.tipo = main.querySelector('[data-f-tipo]').value;
      filtros.status = main.querySelector('[data-f-status]').value;
      filtros.mes = main.querySelector('[data-f-mes]').value;
      filtros.de = main.querySelector('[data-f-de]').value;
      filtros.ate = main.querySelector('[data-f-ate]').value;
      pintar();
    });
    main.querySelector('[data-limpar]')?.addEventListener('click', () => {
      for (const k of Object.keys(filtros)) filtros[k] = '';
      pintar();
    });

    // form nova conta / editar
    const formConta = main.querySelector('[data-conta-form]');
    formConta?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const dados = Object.fromEntries(new FormData(formConta).entries());
      const editId = formConta.dataset.editId;
      try {
        if (editId) {
          await api(`/api/contas/${editId}`, { method: 'PUT', body: JSON.stringify(dados) });
          toast('Conta atualizada.');
        } else {
          await api('/api/contas', { method: 'POST', body: JSON.stringify(dados) });
          toast('Conta adicionada.');
        }
        main.__editando = null;
        main.dataset.editando = '0';
        await pintar();
      } catch (erro) {
        toast(erro.message, 'erro');
      }
    });
    main.querySelector('[data-cancelar-edicao]')?.addEventListener('click', () => {
      main.__editando = null;
      main.dataset.editando = '0';
      pintar();
    });

    main.querySelectorAll('[data-editar]').forEach((b) =>
      b.addEventListener('click', () => {
        const c = contas.find((x) => String(x.id) === b.dataset.editar);
        main.__editando = c || null;
        main.dataset.editando = '1';
        pintar();
        main.querySelector('[data-conta-form]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      })
    );

    const mudarStatus = async (id, status) => {
      try {
        await api(`/api/contas/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
        await pintar();
      } catch (erro) {
        toast(erro.message, 'erro');
      }
    };
    main.querySelectorAll('[data-quitar]').forEach((b) =>
      b.addEventListener('click', () => {
        const c = contas.find((x) => String(x.id) === b.dataset.quitar);
        mudarStatus(b.dataset.quitar, c?.tipo === 'receber' ? 'recebida' : 'paga');
      })
    );
    main.querySelectorAll('[data-reabrir]').forEach((b) => b.addEventListener('click', () => mudarStatus(b.dataset.reabrir, 'aberta')));
    main.querySelectorAll('[data-apagar-conta]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Excluir esta conta? Esta ação não pode ser desfeita.')) return;
        try {
          await api(`/api/contas/${b.dataset.apagarConta}`, { method: 'DELETE' });
          toast('Conta excluída.');
          await pintar();
        } catch (erro) {
          toast(erro.message, 'erro');
        }
      })
    );
  };

  await pintar();
}

function formatarCnpj(s) {
  const d = String(s || '').replace(/\D/g, '');
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  return s || '';
}

function paraDataUrl(arquivo) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result));
    leitor.onerror = reject;
    leitor.readAsDataURL(arquivo);
  });
}
