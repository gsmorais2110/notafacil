import {
  CATEGORIAS,
  FORMAS,
  TIPOS,
  esc,
  fmtMoeda,
  fmtValorInput,
  icon,
  numeroBR,
} from '../comum.js';

function opcoesSelect(lista, atual, vazio = '') {
  const itens = [];
  if (vazio) itens.push(`<option value="">${esc(vazio)}</option>`);
  const valores = [...lista];
  if (atual && !valores.includes(atual)) valores.push(atual);
  for (const valor of valores) {
    itens.push(
      `<option value="${esc(valor)}" ${valor === atual ? 'selected' : ''}>${esc(valor)}</option>`
    );
  }
  return itens.join('');
}

function itemHtml(item, indice) {
  return `
    <div class="item-linha" data-item-linha data-indice="${indice}">
      <label class="item-campo item-campo-desc">
        <span class="item-rotulo">Descrição</span>
        <input data-item="descricao" value="${esc(item.descricao)}" placeholder="Produto ou serviço" autocomplete="off" />
      </label>
      <label class="item-campo">
        <span class="item-rotulo">Qtd.</span>
        <input data-item="quantidade" value="${esc(String(item.quantidade ?? 1).replace('.', ','))}" inputmode="decimal" placeholder="Qtd." autocomplete="off" />
      </label>
      <label class="item-campo">
        <span class="item-rotulo">Un.</span>
        <input data-item="unidade" value="${esc(item.unidade || '')}" placeholder="Un." autocomplete="off" />
      </label>
      <label class="item-campo">
        <span class="item-rotulo">Valor unit.</span>
        <input data-item="valor_unitario" data-moeda value="${esc(fmtValorInput(item.valor_unitario))}" inputmode="decimal" placeholder="0,00" autocomplete="off" />
      </label>
      <label class="item-campo">
        <span class="item-rotulo">Total</span>
        <input data-item="valor_total" data-moeda value="${esc(fmtValorInput(item.valor_total))}" inputmode="decimal" placeholder="0,00" autocomplete="off" />
      </label>
      <button class="btn-icone" type="button" data-remover-item aria-label="Remover item" title="Remover item">${icon('lixeira', 16)}</button>
    </div>`;
}

export function itensHtml(itens) {
  if (!itens.length) {
    return '<p class="texto-fraco" style="font-size:.85rem;padding:4px 0 10px">Nenhum item adicionado. A IA costuma preencher esta lista automaticamente.</p>';
  }
  return itens.map(itemHtml).join('');
}

export function formularioHtml(nota) {
  const totalItens = (nota.itens || []).reduce(
    (soma, item) => soma + Number(item.valor_total || 0),
    0
  );

  return `
    <form id="form-nota" autocomplete="off" novalidate>
      <div class="editor-form">
        <section class="form-secao">
          <div class="secao-titulo">
            <div><h2>Documento</h2><p>Quem emitiu e quando</p></div>
          </div>
          <div class="form-grade">
            <div class="campo">
              <label for="tipo_documento">Tipo</label>
              <select id="tipo_documento" name="tipo_documento">${opcoesSelect(TIPOS, nota.tipo_documento, 'Selecione')}</select>
            </div>
            <div class="campo">
              <label for="data_emissao">Data de emissão</label>
              <input id="data_emissao" name="data_emissao" type="date" value="${esc(nota.data_emissao || '')}" />
            </div>
            <div class="campo campo-largo">
              <label for="emitente_nome">Emitente</label>
              <input id="emitente_nome" name="emitente_nome" value="${esc(nota.emitente_nome || '')}" placeholder="Nome do mercado, loja ou fornecedor" maxlength="200" />
            </div>
            <div class="campo">
              <label for="emitente_cnpj">CNPJ ou CPF</label>
              <input id="emitente_cnpj" name="emitente_cnpj" value="${esc(nota.emitente_cnpj || '')}" placeholder="00.000.000/0001-00" maxlength="30" />
            </div>
            <div class="campo">
              <label for="numero">Número da nota</label>
              <input id="numero" name="numero" value="${esc(nota.numero || '')}" placeholder="Opcional" maxlength="40" />
            </div>
            <div class="campo">
              <label for="serie">Série</label>
              <input id="serie" name="serie" value="${esc(nota.serie || '')}" placeholder="Opcional" maxlength="20" />
            </div>
            <div class="campo">
              <label for="chave_acesso">Chave de acesso</label>
              <input id="chave_acesso" name="chave_acesso" value="${esc(nota.chave_acesso || '')}" placeholder="44 caracteres (opcional)" maxlength="60" />
            </div>
          </div>
        </section>

        <section class="form-secao">
          <div class="secao-titulo">
            <div><h2>Valores</h2><p>Total pago e forma de pagamento</p></div>
          </div>
          <div class="form-grade">
            <div class="campo">
              <label for="valor_total">Valor total</label>
              <div class="campo-dinheiro">
                <span>R$</span>
                <input id="valor_total" name="valor_total" data-moeda value="${esc(fmtValorInput(nota.valor_total))}" inputmode="decimal" placeholder="0,00" />
              </div>
            </div>
            <div class="campo">
              <label for="forma_pagamento">Forma de pagamento</label>
              <select id="forma_pagamento" name="forma_pagamento">${opcoesSelect(FORMAS, nota.forma_pagamento, 'Não identificada')}</select>
            </div>
            <div class="campo campo-largo">
              <label for="codigo_pagamento">Código pra pagar (Pix copia e cola ou linha digitável, opcional)</label>
              <input id="codigo_pagamento" name="codigo_pagamento" value="${esc(nota.codigo_pagamento || '')}" placeholder="Puxado do QR ou da linha digitável, quando houver" autocomplete="off" spellcheck="false" maxlength="600" />
              <span class="campo-dica">Vai junto quando esta nota virar conta a pagar.</span>
            </div>
            <div class="campo campo-largo">
              <label for="categoria">Categoria</label>
              <input id="categoria" name="categoria" list="lista-categorias" value="${esc(nota.categoria || '')}" placeholder="Ex.: Mercadorias, Insumos, Limpeza" maxlength="60" />
              <datalist id="lista-categorias">
                ${CATEGORIAS.map((c) => `<option value="${esc(c)}"></option>`).join('')}
              </datalist>
              <span class="campo-dica">Ajuda a separar os gastos nos relatórios.</span>
            </div>
          </div>
        </section>

        <section class="form-secao">
          <div class="secao-titulo">
            <div><h2>Produtos e serviços</h2><p>O que veio nesta nota</p></div>
          </div>
          <div class="itens">
            <div class="item-cabecalho" aria-hidden="true">
              <span>Descrição</span><span>Qtd.</span><span>Un.</span><span>Valor unit.</span><span>Total</span><span></span>
            </div>
            <div data-itens>${itensHtml(nota.itens || [])}</div>
          </div>
          <div class="itens-rodape">
            <button class="btn btn-fantasma btn-pequeno" type="button" data-add-item>${icon('mais', 16)} Adicionar item</button>
            <span class="itens-total">
              Total dos itens: <strong data-total-itens>${fmtMoeda(totalItens)}</strong>
              <span data-divergencia class="divergente"></span>
            </span>
          </div>
        </section>

        <section class="form-secao">
          <div class="secao-titulo">
            <div><h2>Tributos</h2><p>Valores destacados no documento</p></div>
          </div>
          <div class="tributos-grade">
            <div class="campo">
              <label for="trib_icms">ICMS</label>
              <div class="campo-dinheiro"><span>R$</span><input id="trib_icms" name="icms" data-tributo data-moeda value="${esc(fmtValorInput(nota.tributos?.icms))}" inputmode="decimal" placeholder="0,00" /></div>
            </div>
            <div class="campo">
              <label for="trib_ipi">IPI</label>
              <div class="campo-dinheiro"><span>R$</span><input id="trib_ipi" name="ipi" data-tributo data-moeda value="${esc(fmtValorInput(nota.tributos?.ipi))}" inputmode="decimal" placeholder="0,00" /></div>
            </div>
            <div class="campo">
              <label for="trib_pis">PIS</label>
              <div class="campo-dinheiro"><span>R$</span><input id="trib_pis" name="pis" data-tributo data-moeda value="${esc(fmtValorInput(nota.tributos?.pis))}" inputmode="decimal" placeholder="0,00" /></div>
            </div>
            <div class="campo">
              <label for="trib_cofins">COFINS</label>
              <div class="campo-dinheiro"><span>R$</span><input id="trib_cofins" name="cofins" data-tributo data-moeda value="${esc(fmtValorInput(nota.tributos?.cofins))}" inputmode="decimal" placeholder="0,00" /></div>
            </div>
            <div class="campo">
              <label for="trib_iss">ISS</label>
              <div class="campo-dinheiro"><span>R$</span><input id="trib_iss" name="iss" data-tributo data-moeda value="${esc(fmtValorInput(nota.tributos?.iss))}" inputmode="decimal" placeholder="0,00" /></div>
            </div>
            <div class="campo">
              <label for="trib_total">Total de tributos</label>
              <div class="campo-dinheiro"><span>R$</span><input id="trib_total" name="tributos_total" data-moeda value="${esc(fmtValorInput(nota.tributos?.total))}" inputmode="decimal" placeholder="0,00" /></div>
            </div>
            <div class="tributo-total">
              <span class="tributo-soma" data-soma-tributos>Some os componentes ou use o total aproximado impresso na nota.</span>
            </div>
          </div>
        </section>

        <section class="form-secao">
          <div class="secao-titulo">
            <div><h2>Observações</h2><p>Algo que você queira lembrar depois</p></div>
          </div>
          <div class="campo">
            <label class="somente-leitor" for="observacoes">Observações</label>
            <textarea id="observacoes" name="observacoes" placeholder="Ex.: compra de estoque para a semana, nota com desconto, etc." maxlength="2000">${esc(nota.observacoes || '')}</textarea>
          </div>
        </section>

        <div class="aviso aviso-ok" style="align-items:center">
          <label class="check">
            <input type="checkbox" data-conferida ${nota.conferida ? 'checked' : ''} />
            <span><strong>Dados conferidos.</strong> Marque depois de revisar os valores com a foto. Notas não conferidas aparecem como pendentes no início.</span>
          </label>
        </div>
      </div>
    </form>`;
}

function lerItem(linha) {
  const ler = (campo) => linha.querySelector(`[data-item="${campo}"]`)?.value ?? '';
  return {
    descricao: ler('descricao').trim(),
    quantidade: numeroBR(ler('quantidade')) || 1,
    unidade: ler('unidade').trim(),
    valor_unitario: numeroBR(ler('valor_unitario')),
    valor_total: numeroBR(ler('valor_total')),
  };
}

export function sincronizarItens(editor) {
  const linhas = [...document.querySelectorAll('[data-item-linha]')];
  if (!linhas.length) return;
  editor.nota.itens = linhas.map(lerItem);
}

export function atualizarTotaisItens(editor) {
  let soma = 0;
  document.querySelectorAll('[data-item-linha]').forEach((linha) => {
    soma += numeroBR(linha.querySelector('[data-item="valor_total"]')?.value);
  });

  const alvo = document.querySelector('[data-total-itens]');
  if (alvo) alvo.textContent = fmtMoeda(soma);

  const totalNota = numeroBR(document.querySelector('#valor_total')?.value);
  const divergencia = document.querySelector('[data-divergencia]');
  if (divergencia) {
    const diferenca = Math.abs(totalNota - soma);
    divergencia.textContent =
      totalNota > 0 && soma > 0 && diferenca > 0.02
        ? ` · difere do total em ${fmtMoeda(diferenca)}`
        : '';
  }

  let somaTributos = 0;
  document.querySelectorAll('[data-tributo]').forEach((input) => {
    somaTributos += numeroBR(input.value);
  });
  const alvoTributos = document.querySelector('[data-soma-tributos]');
  if (alvoTributos) {
    alvoTributos.textContent = somaTributos
      ? `Soma dos componentes: ${fmtMoeda(somaTributos)}. O total pode incluir outros tributos.`
      : 'Some os componentes ou use o total aproximado impresso na nota.';
  }
}

export function ligarFormulario(editor) {
  const root = document.querySelector('#form-nota');
  if (!root) return;
  const container = root.querySelector('[data-itens]');

  root.addEventListener('input', (evento) => {
    const input = evento.target.closest('input[data-item]');
    if (input) {
      const linha = input.closest('[data-item-linha]');
      const indice = Number(linha?.dataset.indice);
      const item = editor.nota.itens[indice];
      if (item) {
        const campo = input.dataset.item;
        if (campo === 'descricao' || campo === 'unidade') item[campo] = input.value;
        else if (campo === 'quantidade') item.quantidade = numeroBR(input.value);
        else if (campo === 'valor_unitario') item.valor_unitario = numeroBR(input.value);
        else if (campo === 'valor_total') item.valor_total = numeroBR(input.value);

        if (campo === 'quantidade' || campo === 'valor_unitario') {
          const total = Math.round(item.quantidade * item.valor_unitario * 100) / 100;
          item.valor_total = total;
          const campoTot = linha.querySelector('[data-item="valor_total"]');
          if (campoTot) campoTot.value = fmtValorInput(total);
        }
      }
    }
    atualizarTotaisItens(editor);
  });

  root.addEventListener('focusout', (evento) => {
    const input = evento.target.closest('[data-moeda]');
    if (input && input.value.trim()) {
      input.value = fmtValorInput(numeroBR(input.value));
      atualizarTotaisItens(editor);
    }
  });

  container?.addEventListener('click', (evento) => {
    const botao = evento.target.closest('[data-remover-item]');
    if (!botao) return;
    const linha = botao.closest('[data-item-linha]');
    const indice = Number(linha?.dataset.indice);
    editor.nota.itens.splice(indice, 1);
    container.innerHTML = itensHtml(editor.nota.itens);
    atualizarTotaisItens(editor);
  });

  root.querySelector('[data-add-item]')?.addEventListener('click', () => {
    editor.nota.itens.push({
      descricao: '',
      quantidade: 1,
      unidade: '',
      valor_unitario: 0,
      valor_total: 0,
    });
    container.innerHTML = itensHtml(editor.nota.itens);
    atualizarTotaisItens(editor);
    const ultima = container.querySelector('[data-item-linha]:last-child input[data-item="descricao"]');
    ultima?.focus();
  });

  atualizarTotaisItens(editor);
}

export function coletarFormulario(editor) {
  const form = document.querySelector('#form-nota');
  if (!form) return null;
  const fd = new FormData(form);
  sincronizarItens(editor);

  const texto = (chave) => String(fd.get(chave) || '').trim();

  return {
    tipo_documento: texto('tipo_documento'),
    emitente_nome: texto('emitente_nome'),
    emitente_cnpj: texto('emitente_cnpj'),
    numero: texto('numero'),
    serie: texto('serie'),
    chave_acesso: texto('chave_acesso'),
    data_emissao: texto('data_emissao'),
    valor_total: numeroBR(fd.get('valor_total')),
    forma_pagamento: texto('forma_pagamento'),
    codigo_pagamento: texto('codigo_pagamento').trim(),
    categoria: texto('categoria'),
    observacoes: texto('observacoes'),
    itens: editor.nota.itens.filter((item) => item.descricao),
    tributos: {
      icms: numeroBR(fd.get('icms')),
      ipi: numeroBR(fd.get('ipi')),
      pis: numeroBR(fd.get('pis')),
      cofins: numeroBR(fd.get('cofins')),
      iss: numeroBR(fd.get('iss')),
      total: numeroBR(fd.get('tributos_total')),
    },
    conferida: Boolean(form.querySelector('[data-conferida]')?.checked),
  };
}
