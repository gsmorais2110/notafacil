// Normalizacao de dados de notas fiscais.
// Aceita valores como vieram da IA (texto, numeros, datas em formatos variados)
// e devolve um objeto consistente para gravar no banco.

export function limparTexto(valor, max = 500) {
  if (valor === null || valor === undefined) return '';
  return String(valor).replace(/\s+/g, ' ').trim().slice(0, max);
}

export function numero(valor, padrao = 0) {
  if (typeof valor === 'number') {
    return Number.isFinite(valor) ? Math.round(valor * 100) / 100 : padrao;
  }
  if (valor === null || valor === undefined) return padrao;

  let s = String(valor).trim();
  if (!s) return padrao;

  const negativo = s.startsWith('-') || /^\(.*\)$/.test(s);
  s = s.replace(/[^\d.,]/g, '');
  if (!s) return padrao;

  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }

  const n = Number(s);
  if (!Number.isFinite(n)) return padrao;
  const arredondado = Math.round(n * 100) / 100;
  return negativo && arredondado > 0 ? -arredondado : arredondado;
}

function dataValida(ano, mes, dia) {
  const d = new Date(ano, mes - 1, dia);
  return (
    d.getFullYear() === ano &&
    d.getMonth() === mes - 1 &&
    d.getDate() === dia
  );
}

function montarData(ano, mes, dia) {
  if (!dataValida(ano, mes, dia)) return '';
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

export function dataISO(valor) {
  if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
    return montarData(valor.getFullYear(), valor.getMonth() + 1, valor.getDate());
  }
  if (!valor) return '';

  const s = String(valor).trim();

  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return montarData(Number(m[1]), Number(m[2]), Number(m[3]));

  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    let ano = Number(m[3]);
    if (ano < 100) ano += 2000;
    return montarData(ano, Number(m[2]), Number(m[1]));
  }

  return '';
}

export function normalizarBusca(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizarNota(entrada = {}, opcoes = {}) {
  const e = entrada && typeof entrada === 'object' ? entrada : {};
  const alertas = Array.isArray(e.alertas)
    ? e.alertas.map((a) => limparTexto(a, 240)).filter(Boolean).slice(0, 10)
    : [];

  const emitente = e.emitente && typeof e.emitente === 'object' ? e.emitente : {};
  const itensBrutos = Array.isArray(e.itens) ? e.itens : [];
  const itens = [];

  for (const item of itensBrutos.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    const descricao = limparTexto(
      item.descricao || item.descricao_produto || item.produto || item.nome,
      200
    );
    if (!descricao) continue;

    const quantidade = Math.max(0, numero(item.quantidade ?? item.qtd, 1)) || 1;
    const valorUnitario = numero(
      item.valor_unitario ?? item.valorUnitario ?? item.unitario,
      0
    );
    let valorTotal = numero(item.valor_total ?? item.total, 0);
    if (!valorTotal && quantidade && valorUnitario) {
      valorTotal = Math.round(quantidade * valorUnitario * 100) / 100;
    }

    itens.push({
      descricao,
      quantidade,
      unidade: limparTexto(item.unidade, 20),
      valor_unitario: valorUnitario,
      valor_total: valorTotal,
    });
  }

  const trib = e.tributos && typeof e.tributos === 'object' ? e.tributos : {};
  const tributos = {
    icms: numero(trib.icms),
    ipi: numero(trib.ipi),
    pis: numero(trib.pis),
    cofins: numero(trib.cofins),
    iss: numero(trib.iss),
    total: numero(trib.total ?? trib.total_tributos ?? trib.aproximado),
  };

  const somaComponentes =
    Math.round(
      (tributos.icms + tributos.ipi + tributos.pis + tributos.cofins + tributos.iss) * 100
    ) / 100;
  if (!tributos.total && somaComponentes > 0) tributos.total = somaComponentes;

  let valorTotal = numero(e.valor_total ?? e.total);
  if (!valorTotal && itens.length) {
    valorTotal =
      Math.round(itens.reduce((soma, item) => soma + item.valor_total, 0) * 100) / 100;
  }

  let data = dataISO(e.data_emissao ?? e.data ?? e.dataEmissao);
  if (!data) {
    data = opcoes.dataPadrao || dataISO(new Date());
    if (opcoes.origem === 'ia') {
      alertas.push('Data de emissão não identificada; foi usada a data de hoje.');
    }
  }

  const conferidaBruta = e.conferida;
  const conferida =
    conferidaBruta === true ||
    conferidaBruta === 1 ||
    conferidaBruta === '1' ||
    conferidaBruta === 'true';

  return {
    tipo_documento: limparTexto(e.tipo_documento ?? e.tipo, 40),
    emitente_nome: limparTexto(e.emitente_nome ?? emitente.nome, 200),
    emitente_cnpj: limparTexto(
      e.emitente_cnpj ?? emitente.cnpj ?? emitente.cpf ?? emitente.documento,
      30
    ),
    numero: limparTexto(e.numero ?? e.numero_nota, 40),
    serie: limparTexto(e.serie, 20),
    chave_acesso: limparTexto(e.chave_acesso ?? e.chaveAcesso ?? e.chave, 60).replace(/\s/g, ''),
    data_emissao: data,
    valor_total: valorTotal,
    forma_pagamento: limparTexto(e.forma_pagamento ?? e.pagamento, 60),
    categoria: limparTexto(e.categoria, 60),
    observacoes: limparTexto(e.observacoes ?? e.observacao, 2000),
    itens,
    tributos,
    alertas,
    conferida,
  };
}

export function montarBusca(nota) {
  return normalizarBusca(
    [
      nota.tipo_documento,
      nota.emitente_nome,
      nota.emitente_cnpj,
      nota.numero,
      nota.serie,
      nota.chave_acesso,
      nota.forma_pagamento,
      nota.categoria,
      nota.observacoes,
      ...(nota.itens || []).map((item) => item.descricao),
    ].join(' ')
  );
}
