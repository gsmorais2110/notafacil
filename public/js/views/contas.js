import { api, botaoCheck, botaoOcupado, causaCodigoInvalido, copiarComRetorno, dataValidaISO, esc, fmtMoeda, icon, marcarInvalido, toast, tremer } from '../comum.js';
import { consumirAvisoContas, guardarFotoPendente } from '../foto-pendente.js';
import { ehPdf, prepararPdf } from '../pdf.js';
import { decodificarQrArquivo } from '../qr.js';
import { prepararImagem } from './editor.js';

const TIPOS = [
  ['pagar', 'A pagar'],
  ['receber', 'A receber'],
];
const STATUS = [
  ['aberta', 'Aberta'],
  ['parcial', 'Parcial'],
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

const FORMAS_PAGAMENTO = [
  ['pix', 'Pix'],
  ['boleto', 'Boleto'],
  ['cartao', 'Cartão'],
  ['dinheiro', 'Dinheiro'],
  ['transferencia', 'Transferência'],
  ['outro', 'Outro'],
];

function formaLabel(f) {
  return (FORMAS_PAGAMENTO.find(([v]) => v === f) || [f, 'Outro'])[1];
}

function contaVencida(c) {
  if ((c.status !== 'aberta' && c.status !== 'parcial') || !c.vencimento) return false;
  if (Number(c.saldo ?? c.valor) <= 0) return false;
  return c.vencimento < hojeLocalISO();
}

function codigoLabel(c) {
  if (c.codigo_tipo === 'pix') return 'Pix copia e cola';
  if (c.codigo_tipo === 'boleto') return 'Linha digitável do boleto';
  return 'Código de pagamento';
}


function parseValor(texto) {
  const limpo = String(texto || '').replace(/[^\d.,]/g, '');
  if (!limpo) return NaN;
  const normalizado = limpo.includes(',')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : limpo;
  return Number(normalizado);
}

export async function renderContas(main) {
  const filtros = { tipo: '', status: '', busca: '', mes: '', de: '', ate: '' };
  let avisoEscanear = consumirAvisoContas();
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
      <div class="campo" style="grid-column:1/-1"><label>Código pra pagar (Pix copia e cola ou linha digitável, opcional)</label><input name="codigo_pagamento" autocomplete="off" spellcheck="false" placeholder="Cole o código do boleto ou do Pix" value="${esc(c?.codigo_pagamento || '')}" /></div>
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

        ${avisoEscanear ? `<div class="aviso aviso-identificado" role="status">
          <div><strong>${avisoEscanear.jaExistia ? 'Essa conta já existia.' : 'Identifiquei uma conta.'}</strong>
          ${avisoEscanear.jaExistia ? 'Não criei outra igual.' : 'Ela entrou aqui em Contas, com a foto do boleto anexada.'}
          ${avisoEscanear.avisoCodigo ? `<br />${esc(avisoEscanear.avisoCodigo)}` : ''}</div>
          <span class="aviso-identificado-acoes">
            ${avisoEscanear.arquivo ? '<button class="btn btn-secundario btn-pequeno" type="button" data-era-nota>Era nota</button>' : ''}
            <button class="btn btn-fantasma btn-pequeno" type="button" data-fechar-aviso>Entendi</button>
          </span>
        </div>` : ''}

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
                ${(c.pagamentos || []).length ? `<p class="conta-saldo">${c.tipo === 'receber' ? 'Recebido' : 'Pago'} <strong>${fmtMoeda(c.pago)}</strong> de ${fmtMoeda(c.valor)}${c.saldo > 0 ? ` · falta <strong>${fmtMoeda(c.saldo)}</strong>` : ''}</p>` : ''}
                ${c.codigo_pagamento && c.saldo > 0 ? `<div class="conta-codigo"><span>${esc(codigoLabel(c))}</span><button class="btn btn-secundario btn-pequeno" type="button" data-copiar-codigo="${c.id}">${icon('copiar', 15)} Copiar código</button></div>` : ''}
                ${!c.codigo_pagamento && c.saldo > 0 && (c.status === 'aberta' || c.status === 'parcial') ? `<div class="conta-codigo"><span>Sem código pra pagar</span><label class="btn btn-secundario btn-pequeno btn-anexar" data-buscar-codigo-rotulo="${c.id}"><input class="input-arquivo" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,.pdf" data-buscar-codigo="${c.id}" aria-label="Buscar código no boleto" />${icon('busca', 15)} Buscar código</label></div>` : ''}
                ${c.documento_url ? `<div class="conta-codigo"><span>Documento anexado</span><a class="btn btn-fantasma btn-pequeno" href="${esc(c.documento_url)}" target="_blank" rel="noopener">${icon('documento', 15)} Abrir boleto</a></div>` : ''}
                ${(c.pagamentos || []).length ? `<details class="pag-historico"><summary>Pagamentos (${c.pagamentos.length})</summary>
                  ${c.pagamentos.map((pg) => `<div class="pag-item">
                    <span><strong>${fmtMoeda(pg.valor)}</strong> · ${fmtData(pg.data_pagamento)} · ${esc(formaLabel(pg.forma))}${pg.observacao ? ` · ${esc(pg.observacao)}` : ''}</span>
                    <span class="pag-item-acoes">
                      ${pg.comprovante_url ? `<a class="btn btn-fantasma btn-pequeno" href="${esc(pg.comprovante_url)}" target="_blank" rel="noopener">${icon('documento', 14)} Comprovante</a>` : ''}
                      <button class="btn btn-fantasma btn-pequeno" type="button" data-desfazer-pagamento="${c.id}:${pg.id}">Desfazer</button>
                    </span>
                  </div>`).join('')}
                </details>` : ''}
              </div>
              <div class="conta-valor-lado">
                <strong>${fmtMoeda(c.saldo > 0 && (c.status === 'parcial') ? c.saldo : c.valor)}</strong>
                ${c.status === 'parcial' ? '<small class="conta-falta">falta pagar</small>' : ''}
                <div class="acoes-linha">
                  ${(c.status === 'aberta' || c.status === 'parcial') && c.saldo > 0
                    ? `<button class="btn btn-primario btn-pequeno" type="button" data-pagar="${c.id}">${icon('check', 15)} ${c.tipo === 'receber' ? 'Receber' : 'Pagar'}</button>`
                    : (c.status === 'paga' || c.status === 'recebida') && !(c.pagamentos || []).length
                      ? `<button class="btn btn-fantasma btn-pequeno" type="button" data-reabrir="${c.id}">Reabrir</button>`
                      : ''}
                  <button class="btn btn-fantasma btn-pequeno" type="button" data-editar="${c.id}">Editar</button>
                  <button class="btn btn-perigo btn-pequeno" type="button" data-apagar-conta="${c.id}">Excluir</button>
                </div>
              </div>
            </article>`).join('')}
        </section>
      </div>`;

    const avisarContaPuxada = (r) => {
      const rec = r.reconhecido || {};
      if (r.ja_existia) {
        toast('Essa conta já existia. Não criei outra igual.');
      } else if (rec.codigo_origem === 'qr') {
        toast('Conta criada e Pix puxado do QR code.');
      } else if (rec.codigo_pagamento) {
        toast('Conta criada com código pra pagar.');
      } else {
        toast('IA reconheceu a conta' + (rec.vencimento ? ' - venc. ' + fmtData(rec.vencimento) : ''));
      }
      if (r.aviso_codigo) toast(r.aviso_codigo, 'erro');
    };

    // ---------- eventos ----------
    main.querySelector('[data-fechar-aviso]')?.addEventListener('click', () => {
      avisoEscanear = null;
      pintar();
    });
    main.querySelector('[data-era-nota]')?.addEventListener('click', async (e) => {
      if (!avisoEscanear?.arquivo) return;
      const botao = e.currentTarget;
      botao.disabled = true;
      botao.textContent = 'Movendo…';
      try {
        // Move sem duplicar: apaga a conta criada e abre o editor de nota
        // com a mesma foto e os dados já lidos. Conta com pagamento
        // registrado não é apagada em silêncio.
        if (avisoEscanear.contaId) {
          const alvo = contas.find((c) => c.id === avisoEscanear.contaId);
          if ((alvo?.pagamentos || []).length) {
            toast('Esta conta já tem pagamento registrado. Exclua o pagamento antes de mover.', 'erro');
            botao.disabled = false;
            botao.textContent = 'Era nota';
            return;
          }
          await api(`/api/contas/${avisoEscanear.contaId}`, { method: 'DELETE' });
        }
        guardarFotoPendente(avisoEscanear.arquivo, {
          nota: avisoEscanear.nota || null,
          origem: 'escanear',
        });
        avisoEscanear = null;
        location.hash = '#/nova';
      } catch (erro) {
        toast(erro.message || 'Não foi possível mover para Notas.', 'erro');
        botao.disabled = false;
        botao.textContent = 'Era nota';
      }
    });

    main.querySelectorAll('[data-buscar-codigo]').forEach((input) =>
      input.addEventListener('change', async () => {
        const arquivo = input.files?.[0];
        const contaId = input.dataset.buscarCodigo;
        input.value = '';
        if (!arquivo) return;
        const rotulo = main.querySelector(`[data-buscar-codigo-rotulo="${contaId}"]`);
        if (rotulo) {
          rotulo.setAttribute('aria-disabled', 'true');
          rotulo.innerHTML = '<span class="spinner pequeno" aria-hidden="true"></span> Buscando…';
        }
        input.disabled = true;
        try {
          let corpo;
          if (ehPdf(arquivo)) {
            const pdf = await prepararPdf(arquivo);
            corpo = pdf.texto ? { texto_pdf: pdf.texto } : { imagens: pdf.imagensIA };
            corpo.codigo_qr = pdf.qrPix || '';
          } else {
            const [{ ia }, qr] = await Promise.all([
              prepararImagem(arquivo),
              decodificarQrArquivo(arquivo),
            ]);
            corpo = { imagem: ia, codigo_qr: qr.pix || '' };
          }
          let r;
          try {
            r = await api(`/api/contas/${contaId}/codigo`, {
              method: 'POST',
              body: JSON.stringify(corpo),
            });
          } catch (erro) {
            if (erro.status === 409 && confirm('Esta conta já tem um código salvo. Substituir pelo código deste boleto?')) {
              r = await api(`/api/contas/${contaId}/codigo`, {
                method: 'POST',
                body: JSON.stringify({ ...corpo, sobrescrever: true }),
              });
            } else {
              throw erro;
            }
          }
          toast(
            r.codigo_origem === 'qr'
              ? 'Pix puxado do QR code e salvo na conta.'
              : 'Código encontrado e salvo na conta.'
          );
          if (r.aviso_codigo) toast(r.aviso_codigo, 'erro');
          await pintar();
        } catch (erro) {
          toast(erro.message || 'Não achei código neste documento.', 'erro');
          await pintar();
        }
      })
    );
    main.querySelector('[data-ia-foto]')?.addEventListener('change', async (e) => {
      const arquivo = e.target.files && e.target.files[0];
      if (!arquivo) return;
      const botao = main.querySelector('[data-puxar-ia]');
      const rotulo = main.querySelector('[data-puxar-ia-rotulo]');
      if (botao) botao.setAttribute('aria-disabled', 'true');
      e.target.disabled = true;
      if (rotulo) { rotulo.dataset.rotulo = rotulo.innerHTML; rotulo.innerHTML = '<span class="spinner pequeno" aria-hidden="true"></span> Analisando com IA…'; }
      try {
        const [{ ia, grande }, qr] = await Promise.all([
          prepararImagem(arquivo),
          decodificarQrArquivo(arquivo),
        ]);
        const r = await api('/api/contas/ia', {
          method: 'POST',
          body: JSON.stringify({
            imagem: ia,
            codigo_qr: qr.pix || '',
            documento: grande,
            documento_nome: arquivo.name || 'boleto.jpg',
          }),
        });
        avisarContaPuxada(r);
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
      if (rotulo) { rotulo.dataset.rotulo = rotulo.innerHTML; rotulo.innerHTML = '<span class="spinner pequeno" aria-hidden="true"></span> Lendo o PDF…'; }
      try {
        const pdf = await prepararPdf(arquivo);
        if (rotulo) rotulo.innerHTML = '<span class="spinner pequeno" aria-hidden="true"></span> Analisando com IA…';
        const corpo = pdf.texto ? { texto_pdf: pdf.texto } : { imagens: pdf.imagensIA };
        corpo.codigo_qr = pdf.qrPix || '';
        corpo.documento = pdf.dataUrl;
        corpo.documento_nome = pdf.nome;
        const r = await api('/api/contas/ia', { method: 'POST', body: JSON.stringify(corpo) });
        avisarContaPuxada(r);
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
      const restaurar = botaoOcupado(e.currentTarget, 'Puxando…');
      if (!restaurar) return;
      try {
        const r2 = await api('/api/contas/importar-notas', { method: 'POST' });
        toast(r2.criadas > 0 ? `${r2.criadas} conta(s) criada(s) a partir das notas.` : 'Nenhuma nota nova para puxar.');
        await botaoCheck(e.currentTarget, 'Pronto');
        await pintar();
      } catch (erro) {
        toast(erro.message, 'erro');
        tremer(e.currentTarget);
        restaurar();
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
      const campo = (nome) => formConta.querySelector(`[name="${nome}"]`);
      if (!String(dados.contraparte || '').trim()) {
        marcarInvalido(campo('contraparte'), 'Informe a contraparte (emitente / cliente).');
        return;
      }
      const valorConta = parseValor(dados.valor);
      if (!Number.isFinite(valorConta) || valorConta <= 0) {
        marcarInvalido(campo('valor'), 'Informe um valor maior que zero.');
        return;
      }
      for (const [nome, rotulo] of [['vencimento', 'vencimento'], ['emissao', 'emissão']]) {
        if (dados[nome] && !dataValidaISO(dados[nome])) {
          marcarInvalido(campo(nome), `A data de ${rotulo} não é válida. Confira dia, mês e ano.`);
          return;
        }
      }
      const causaCodigo = causaCodigoInvalido(dados.codigo_pagamento);
      if (causaCodigo) {
        marcarInvalido(campo('codigo_pagamento'), causaCodigo);
        return;
      }
      const botao = formConta.querySelector('button[type="submit"]');
      const restaurar = botaoOcupado(botao, editId ? 'Salvando…' : 'Adicionando…');
      if (!restaurar) return;
      try {
        if (editId) {
          await api(`/api/contas/${editId}`, { method: 'PUT', body: JSON.stringify(dados) });
          toast('Conta atualizada.');
        } else {
          await api('/api/contas', { method: 'POST', body: JSON.stringify(dados) });
          toast('Conta adicionada.');
        }
        await botaoCheck(botao, editId ? 'Atualizada' : 'Adicionada');
        main.__editando = null;
        main.dataset.editando = '0';
        await pintar();
      } catch (erro) {
        toast(erro.message, 'erro');
        tremer(botao);
        restaurar();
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
    main.querySelectorAll('[data-pagar]').forEach((b) =>
      b.addEventListener('click', () => {
        const c = contas.find((x) => String(x.id) === b.dataset.pagar);
        if (c) abrirPagamento(c);
      })
    );
    main.querySelectorAll('[data-copiar-codigo]').forEach((b) =>
      b.addEventListener('click', () => {
        const c = contas.find((x) => String(x.id) === b.dataset.copiarCodigo);
        if (c?.codigo_pagamento) copiarComRetorno(b, c.codigo_pagamento, codigoLabel(c));
      })
    );
    main.querySelectorAll('[data-desfazer-pagamento]').forEach((b) =>
      b.addEventListener('click', async () => {
        const [contaId, pagamentoId] = b.dataset.desfazerPagamento.split(':');
        if (!confirm('Desfazer este pagamento? O saldo da conta volta a ficar em aberto.')) return;
        try {
          await api(`/api/contas/${contaId}/pagamentos/${pagamentoId}`, { method: 'DELETE' });
          toast('Pagamento desfeito.');
          await pintar();
        } catch (erro) {
          toast(erro.message, 'erro');
        }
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


  const abrirPagamento = (c) => {
    const root = document.getElementById('modal-root');
    if (!root) return;
    const receber = c.tipo === 'receber';
    const verbo = receber ? 'Receber' : 'Pagar';
    const formaPadrao = c.codigo_tipo === 'pix' ? 'pix' : c.codigo_tipo === 'boleto' ? 'boleto' : 'pix';
    document.body.style.overflow = 'hidden';
    root.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="titulo-pagamento">
        <form class="modal-caixa modal-pagamento" data-form-pagamento>
          <div class="modal-pag-topo">
            <h2 id="titulo-pagamento">${verbo} conta</h2>
            <button class="btn-icone" type="button" data-fechar-pagamento aria-label="Fechar">${icon('x', 20)}</button>
          </div>
          <p class="modal-pag-conta"><strong>${esc(c.contraparte || 'Sem contraparte')}</strong>${c.descricao ? ` · ${esc(c.descricao)}` : ''}<br>
          Valor ${fmtMoeda(c.valor)}${c.pago > 0 ? ` · já ${receber ? 'recebido' : 'pago'} ${fmtMoeda(c.pago)}` : ''} · falta <strong>${fmtMoeda(c.saldo)}</strong></p>
          ${c.codigo_pagamento ? `<div class="conta-codigo"><span>${esc(codigoLabel(c))}</span><button class="btn btn-secundario btn-pequeno" type="button" data-copiar-modal>${icon('copiar', 15)} Copiar código</button></div>
          <p class="campo-dica">Copie o código, pague no app do banco e depois confirme aqui para registrar.</p>` : ''}
          <div class="pag-form">
            <div class="campo"><label>Valor ${receber ? 'recebido' : 'pago'} (R$)</label>
              <input name="valor" type="text" inputmode="decimal" autocomplete="off" required value="${String(c.saldo.toFixed(2)).replace('.', ',')}" /></div>
            <div class="campo"><label>Data</label>
              <input name="data_pagamento" type="date" required value="${hojeLocalISO()}" /></div>
            <div class="campo"><label>Forma</label>
              <select name="forma">${opcoes(FORMAS_PAGAMENTO, formaPadrao)}</select></div>
            <div class="campo"><label>Observação (opcional)</label>
              <input name="observacao" maxlength="500" placeholder="Ex.: pago pelo Inter" /></div>
            <div class="campo" style="grid-column:1/-1"><label>Comprovante (opcional, foto ou PDF)</label>
              <label class="btn btn-secundario btn-anexar pag-comprovante">
                <input class="input-arquivo" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,.pdf" data-comprovante aria-label="Anexar comprovante" />
                <span data-comprovante-rotulo>${icon('documento', 16)} Anexar comprovante</span>
              </label></div>
          </div>
          <div class="modal-acoes">
            <button class="btn btn-secundario" type="button" data-fechar-pagamento>Cancelar</button>
            <button class="btn btn-primario" type="submit" data-confirmar-pagamento>${icon('check', 17)} Confirmar ${receber ? 'recebimento' : 'pagamento'}</button>
          </div>
        </form>
      </div>`;

    const fechar = () => {
      root.innerHTML = '';
      document.body.style.overflow = '';
      document.removeEventListener('keydown', aoTeclar);
    };
    const aoTeclar = (e) => { if (e.key === 'Escape') fechar(); };
    document.addEventListener('keydown', aoTeclar);
    root.querySelectorAll('[data-fechar-pagamento]').forEach((b) => b.addEventListener('click', fechar));
    root.querySelector('.modal')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) fechar();
    });
    root.querySelector('[data-copiar-modal]')?.addEventListener('click', (e) =>
      copiarComRetorno(e.currentTarget, c.codigo_pagamento, codigoLabel(c))
    );
    const inputComprovante = root.querySelector('[data-comprovante]');
    inputComprovante?.addEventListener('change', () => {
      const arquivo = inputComprovante.files && inputComprovante.files[0];
      const rotulo = root.querySelector('[data-comprovante-rotulo]');
      if (arquivo && rotulo) rotulo.textContent = arquivo.name;
    });

    root.querySelector('[data-form-pagamento]')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target;
      const campoValorForm = form.querySelector('[name="valor"]');
      const valor = parseValor(campoValorForm.value);
      if (!Number.isFinite(valor) || valor <= 0) {
        marcarInvalido(campoValorForm, 'Informe um valor maior que zero.');
        return;
      }
      if (valor > c.saldo + 0.005) {
        marcarInvalido(campoValorForm, 'O valor é maior que o saldo em aberto (' + fmtMoeda(c.saldo) + ').');
        return;
      }
      const campoData = form.querySelector('[name="data_pagamento"]');
      if (!dataValidaISO(campoData.value)) {
        marcarInvalido(campoData, 'Informe a data do pagamento. Confira dia, mês e ano.');
        return;
      }
      const botao = root.querySelector('[data-confirmar-pagamento]');
      const restaurar = botaoOcupado(botao, 'Registrando…');
      if (!restaurar) return;
      try {
        const corpo = {
          valor,
          data_pagamento: form.querySelector('[name="data_pagamento"]').value,
          forma: form.querySelector('[name="forma"]').value,
          observacao: form.querySelector('[name="observacao"]').value.trim(),
        };
        const arquivo = inputComprovante?.files && inputComprovante.files[0];
        if (arquivo) {
          if (arquivo.size > 15 * 1024 * 1024) throw new Error('O comprovante é muito grande (máximo de 15 MB).');
          corpo.comprovante = await paraDataUrl(arquivo);
          corpo.comprovante_nome = arquivo.name;
        }
        const r = await api(`/api/contas/${c.id}/pagamentos`, { method: 'POST', body: JSON.stringify(corpo) });
        await botaoCheck(botao, receber ? 'Recebido' : 'Pago');
        fechar();
        toast(r.conta?.saldo > 0
          ? `${receber ? 'Recebimento' : 'Pagamento'} parcial registrado. Falta ${fmtMoeda(r.conta.saldo)}.`
          : `Conta ${receber ? 'recebida' : 'paga'} por inteiro.`);
        await pintar();
      } catch (erro) {
        toast(erro.message, 'erro');
        tremer(botao);
        restaurar();
      }
    });

    const campoValor = root.querySelector('[name="valor"]');
    campoValor?.focus();
    campoValor?.select();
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
