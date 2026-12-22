// Normalizacao de dados de notas fiscais.
// Aceita valores como vieram da IA (texto, numeros, datas em formatos variados)
// e devolve um objeto consistente para gravar no banco.

import { detectarCodigoPagamento } from './codigo-pagamento.mjs';

export function limparTexto(valor, max = 500) {
  if (valor === null || valor === undefined) return '';
  return String(valor).replace(/\s+/g, ' ').trim().slice(0, max);
}

// Categorias válidas. A IA classifica automaticamente; qualquer valor fora da lista vira "Outros".
export const CATEGORIAS = [
  'Mercadorias',
  'Alimentação',
  'Bebidas',
  'Limpeza',
  'Embalagens',
  'Insumos',
  'Equipamentos',
  'Serviços',
  'Transporte',
  'Outros',
];

// Tipos de documento válidos.
export const TIPOS_DOCUMENTO = ['NFC-e', 'NF-e', 'Cupom fiscal', 'Recibo', 'Boleto', 'Fatura', 'Conta de consumo', 'Outro'];

function semAcento(s) {
  return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function normalizarCategoria(valor) {
  const bruto = limparTexto(valor, 60);
  if (!bruto) return 'Outros';
  const alvo = semAcento(bruto);
  // casamento exato (ignorando acento/caixa)
  const exata = CATEGORIAS.find((c) => semAcento(c) === alvo);
  if (exata) return exata;
  // sinônimos comuns
  const mapa = {
    alimento: 'Alimentação', alimentos: 'Alimentação', comida: 'Alimentação', mercearia: 'Alimentação', padaria: 'Alimentação', frutas: 'Alimentação', carnes: 'Alimentação', hortifruti: 'Alimentação',
    bebida: 'Bebidas', bebidas: 'Bebidas',
    limpeza: 'Limpeza', higiene: 'Limpeza',
    embalagem: 'Embalagens', embalagens: 'Embalagens',
    insumo: 'Insumos', insumos: 'Insumos', materia: 'Insumos', materias: 'Insumos',
    equipamento: 'Equipamentos', equipamentos: 'Equipamentos', ferramentas: 'Equipamentos', eletronicos: 'Equipamentos',
    servico: 'Serviços', servicos: 'Serviços', servico_geral: 'Serviços',
    transporte: 'Transporte', frete: 'Transporte', combustivel: 'Transporte', combustiveis: 'Transporte',
    mercadoria: 'Mercadorias', mercadorias: 'Mercadorias', produtos: 'Mercadorias', produto: 'Mercadorias',
  };
  // chave normalizada (sem acento, espaços->_)
  const chave = alvo.replace(/[\s\-]+/g, '_');
  if (mapa[chave]) return mapa[chave];
  // contém palavra-chave
  for (const c of CATEGORIAS) {
    if (alvo.includes(semAcento(c))) return c;
  }
  return 'Outros';
}

export function normalizarTipoDocumento(valor) {
  const bruto = limparTexto(valor, 40);
  if (!bruto) return 'Outro';
  const alvo = semAcento(bruto);
  const exata = TIPOS_DOCUMENTO.find((t) => semAcento(t) === alvo);
  if (exata) return exata;
  if (alvo.includes('nfc') || alvo.includes('nfce') || alvo === 'cupom' || alvo.includes('cupom nfce')) return 'NFC-e';
  if (alvo.includes('nfe') || alvo.includes('nf-e') || alvo.includes('danfe') || alvo.includes('nota fiscal eletronica')) return 'NF-e';
  if (alvo.includes('cupom')) return 'Cupom fiscal';
  if (alvo.includes('recibo') || alvo.includes('receipt')) return 'Recibo';
  if (alvo.includes('boleto')) return 'Boleto';
  if (alvo.includes('fatura') || alvo.includes('cartao de credito')) return 'Fatura';
  if (alvo.includes('conta de') || alvo.includes('consumo') || alvo.includes('energia') || alvo.includes('agua') || alvo.includes('telefone') || alvo.includes('internet')) return 'Conta de consumo';
  return 'Outro';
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

// Le a data como ela foi impressa no documento brasileiro (DD/MM/AAAA),
// aceitando texto ao redor (hora, rotulos) e ignorando o que a IA "converteu".
// Isso evita o modelo trocar dia e mes (ex.: 01/12/2026 virar 2026-01-12).
export function dataDoTextoOriginal(valor) {
  if (!valor) return '';
  const s = String(valor).trim();

  let m = s.match(/(?:^|\D)(\d{4})-(\d{2})-(\d{2})(?:\D|$)/);
  if (m) return montarData(Number(m[1]), Number(m[2]), Number(m[3]));

  m = s.match(/(?:^|\D)(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})(?:\D|$)/);
  if (m) {
    let ano = Number(m[3]);
    if (ano < 100) ano += 2000;
    return montarData(ano, Number(m[2]), Number(m[1]));
  }

  return '';
}

// A chave de acesso da NF-e/NFC-e (44 digitos) carrega AAMM nas posicoes 3-6.
// Quando a chave e valida, ela serve de ancora para corrigir mes/ano da data.
function chaveValida(chave) {
  const k = String(chave || '').replace(/\D/g, '');
  if (k.length !== 44) return false;
  let peso = 2;
  let soma = 0;
  for (let i = 42; i >= 0; i -= 1) {
    soma += Number(k[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  const dv = resto < 2 ? 0 : 11 - resto;
  return Number(k[43]) === dv;
}

export function dataDaChave(chave, diaSugerido) {
  const k = String(chave || '').replace(/\D/g, '');
  if (!chaveValida(k)) return '';
  const ano = 2000 + Number(k.slice(2, 4));
  const mes = Number(k.slice(4, 6));
  const dia = Number(String(diaSugerido || '').slice(8, 10)) || 1;
  return montarData(ano, mes, dia) || montarData(ano, mes, 1);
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

// Nota ou conta? A IA classifica na mesma leitura, mas sinais fortes do
// documento vencem o chute: linha digitável/beneficiário/vencimento é
// conta; itens/chave de acesso/tipo fiscal é nota. DANFE com duplicata
// continua nota (a conta sai pelo Puxar das notas). Sem sinal claro,
// 'ambiguo' — a tela pergunta em vez de chutar.
export function classificarDocumento(nota, classificacaoIA = '') {
  let notaPontos = 0;
  let contaPontos = 0;
  const tipo = nota?.tipo_documento || '';
  const itens = Array.isArray(nota?.itens) ? nota.itens.length : 0;
  const chave = String(nota?.chave_acesso || '').replace(/\D/g, '');
  const codigo = detectarCodigoPagamento(nota?.codigo_pagamento || '');

  if (['NFC-e', 'NF-e', 'Cupom fiscal'].includes(tipo)) notaPontos += 3;
  if (['Boleto', 'Fatura', 'Conta de consumo'].includes(tipo)) contaPontos += 4;
  if (chave.length === 44) notaPontos += 4;
  if (itens >= 2) notaPontos += 3;
  else if (itens === 1) notaPontos += 2;
  if (Number(nota?.tributos?.total) > 0) notaPontos += 1;

  if (codigo.tipo === 'boleto') contaPontos += 5;
  if (codigo.tipo === 'pix') contaPontos += 2;
  if (nota?.vencimento) contaPontos += 2;
  if (Array.isArray(nota?.duplicatas) && nota.duplicatas.length) contaPontos += 2;
  if (!itens && (nota?.vencimento || codigo.codigo)) contaPontos += 1;

  const ia = semAcento(classificacaoIA || nota?.classificacao || '');
  if (ia === 'nota') notaPontos += 3;
  else if (ia === 'conta') contaPontos += 3;

  const diferenca = notaPontos - contaPontos;
  const classificacao = diferenca >= 3 ? 'nota' : diferenca <= -3 ? 'conta' : 'ambiguo';
  return { classificacao, notaPontos, contaPontos };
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

  // Prefere a data exatamente como impressa no documento (DD/MM/AAAA).
  // A conversao feita pela IA pode trocar dia e mes em datas ambiguas.
  const chaveAcesso = limparTexto(
    e.chave_acesso ?? e.chaveAcesso ?? e.chave,
    60
  ).replace(/\s/g, '');
  let data =
    dataDoTextoOriginal(e.data_emissao_original ?? e.data_original ?? e.data_texto) ||
    dataISO(e.data_emissao ?? e.data ?? e.dataEmissao);
  const dataPelaChave = dataDaChave(chaveAcesso, data);
  if (dataPelaChave) data = dataPelaChave;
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

  // --- Dados de conta (para reconhecer contas a pagar/a receber) ---
  // Destinatario (quem recebe a nota). Se o CNPJ for o da propria empresa,
  // a nota foi emitida PARA voce -> conta a receber; senao, conta a pagar.
  const destinatario = e.destinatario && typeof e.destinatario === 'object' ? e.destinatario : {};
  const destinatarioCnpj = limparTexto(
    e.destinatario_cnpj ?? destinatario.cnpj ?? destinatario.cpf ?? destinatario.documento,
    30
  );
  const destinatarioNome = limparTexto(e.destinatario_nome ?? destinatario.nome, 200);

  // Vencimento da conta/duplicata. Se nao houver, usa null e quem cria a conta
  // cai na data de emissao. Tambem olhamos a primeira duplicata.
  let vencimento =
    dataDoTextoOriginal(e.vencimento_original ?? e.vencimento_texto) ||
    dataISO(e.vencimento ?? e.data_vencimento ?? e.vencimento_data);
  const duplicatasBrutas = Array.isArray(e.duplicatas) ? e.duplicatas : [];
  const duplicatas = duplicatasBrutas
    .map((d) => (d && typeof d === 'object' ? d : null))
    .filter(Boolean)
    .map((d) => ({
      numero: limparTexto(d.numero ?? d.numero_duplicata, 40),
      vencimento:
        dataDoTextoOriginal(d.vencimento_original ?? d.vencimento_texto) ||
        dataISO(d.vencimento ?? d.data_vencimento),
      valor: numero(d.valor ?? d.valor_total, 0),
    }))
    .slice(0, 50);
  if (!vencimento && duplicatas.length) vencimento = duplicatas[0].vencimento || '';

  // Código pra pagar (linha digitável ou Pix copia e cola), sem inventar.
  // Pix só fica se passar na estrutura EMV + CRC; inválido sai com alerta.
  const codigoBruto = limparTexto(
    e.codigo_pagamento ?? e.linha_digitavel ?? e.pix_copia_e_cola,
    600
  );
  const codigoDetectado = detectarCodigoPagamento(codigoBruto);
  let codigoPagamento = codigoDetectado.codigo;
  if (codigoBruto && !codigoPagamento && codigoDetectado.motivo) {
    alertas.push('Confira o Pix: o código lido não passou na conferência e não foi salvo.');
  }
  if (codigoPagamento && !codigoDetectado.tipo) codigoPagamento = '';

  const resultado = {
    tipo_documento: normalizarTipoDocumento(e.tipo_documento ?? e.tipo),
    emitente_nome: limparTexto(e.emitente_nome ?? emitente.nome, 200),
    emitente_cnpj: limparTexto(
      e.emitente_cnpj ?? emitente.cnpj ?? emitente.cpf ?? emitente.documento,
      30
    ),
    numero: limparTexto(e.numero ?? e.numero_nota, 40),
    serie: limparTexto(e.serie, 20),
    chave_acesso: chaveAcesso,
    data_emissao: data,
    valor_total: valorTotal,
    forma_pagamento: limparTexto(e.forma_pagamento ?? e.pagamento, 60),
    categoria: normalizarCategoria(e.categoria),
    observacoes: limparTexto(e.observacoes ?? e.observacao, 2000),
    vencimento,
    codigo_pagamento: codigoPagamento,
    codigo_tipo: codigoPagamento ? codigoDetectado.tipo : '',
    destinatario_cnpj: destinatarioCnpj,
    destinatario_nome: destinatarioNome,
    duplicatas,
    itens,
    tributos,
    alertas,
    conferida,
  };
  resultado.classificacao = classificarDocumento(resultado, e.classificacao).classificacao;
  return resultado;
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
