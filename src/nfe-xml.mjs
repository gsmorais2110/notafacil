// Leitor minimo de XML de NF-e (modelo 55) sem dependencias externas.
// Extrai os campos que usamos para conta + contraparte + destinatario +
// duplicatas. Nao valida assinatura digital (isso e responsabilidade da
// SEFAZ/provedor); serve para mapear o documento ja confiavel.
//
// SAIDA: objeto no mesmo formato de normalizarNota() (src/normalizar.mjs),
// com `duplicatas`, `destinatario_*`, `vencimento`, `chave_acesso`, `protocolo`.

function limpar(s) {
  return String(s ?? '').trim();
}

function tag(xml, nome, pai) {
  const escopo = pai ? extrairBloco(xml, pai) : xml;
  // <nome attr="...">valor</nome> ou <nome/>
  const re = new RegExp(`<${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</${nome}>`, 'i');
  const m = escopo.match(re);
  return m ? limpar(m[1]) : '';
}

function attr(xml, nome, attrName) {
  const re = new RegExp(`<${nome}\\s[^>]*${attrName}="([^"]*)"`, 'i');
  const m = xml.match(re);
  return m ? limpar(m[1]) : '';
}

function extrairBloco(xml, nome) {
  const re = new RegExp(`<${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</${nome}>`, 'i');
  const m = xml.match(re);
  return m ? m[1] : '';
}

function numero(s, padrao = 0) {
  const n = Number(String(s ?? '').replace(',', '.').trim());
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : padrao;
}

function soDigitos(s) {
  return String(s ?? '').replace(/\D/g, '');
}

function dataISO(valor) {
  const s = limpar(valor);
  // dhEmi: 2026-12-01T10:20:00-03:00 ; dVenc: 2026-12-31
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

function tributo(escopo, grupo, tagNome) {
  const bloco = extrairBloco(escopo, grupo);
  // valores podem estar dentro de <grupo> ou direto no total (ICMSTot)
  return numero(tag(bloco, tagNome) || tag(escopo, tagNome));
}

// chave de acesso: Id="NFe<44 digitos>" no <infNFe>, ou <chNFe>, ou protNFe/infProt/chNFe
export function chaveAcesso(xml) {
  const id = attr(xml, 'infNFe', 'Id');
  if (/NFe\d{44}/.test(id)) return id.replace(/^NFe/, '');
  const chNFe = tag(xml, 'chNFe');
  if (/\d{44}/.test(chNFe)) return chNFe.replace(/\D/g, '');
  return '';
}

export function parsearNFeXml(xmlBruto) {
  const xml = String(xmlBruto || '');
  if (!/<\s*(nfeProc|NFe|infNFe)/i.test(xml)) {
    throw new Error('XML nao parece ser uma NF-e (modelo 55).');
  }

  const inf = extrairBloco(xml, 'infNFe') || xml;
  const emit = extrairBloco(inf, 'emit');
  const dest = extrairBloco(inf, 'dest');
  const ide = extrairBloco(inf, 'ide');
  const total = extrairBloco(inf, 'ICMSTot') || extrairBloco(inf, 'total');
  const cobr = extrairBloco(inf, 'cobr');
  const prot = extrairBloco(xml, 'infProt');

  // duplicatas <cobr><dup><nDup/><dVenc/><vDup/></dup></cobr>
  const duplicatas = [];
  const reDup = /<dup>([\s\S]*?)<\/dup>/gi;
  let m;
  while ((m = reDup.exec(cobr)) !== null) {
    const b = m[1];
    duplicatas.push({
      numero: tag(b, 'nDup'),
      vencimento: dataISO(tag(b, 'dVenc')),
      valor: numero(tag(b, 'vDup')),
    });
  }

  // itens <det><prod>...
  const itens = [];
  const reDet = /<det\b[^>]*>([\s\S]*?)<\/det>/gi;
  while ((m = reDet.exec(inf)) !== null) {
    const p = extrairBloco(m[1], 'prod');
    if (!p) continue;
    itens.push({
      descricao: tag(p, 'xProd'),
      quantidade: numero(tag(p, 'qCom'), 1),
      unidade: tag(p, 'uCom'),
      valor_unitario: numero(tag(p, 'vUnCom')),
      valor_total: numero(tag(p, 'vProd')),
    });
  }

  const valorTotal = numero(tag(total, 'vNF') || tag(total, 'vProd'));
  const tribTotal =
    numero(tag(total, 'vTotTrib')) ||
    numero(tag(total, 'vICMS')) + numero(tag(total, 'vIPI')) + numero(tag(total, 'vPIS')) + numero(tag(total, 'vCOFINS')) + numero(tag(total, 'vISS'));

  const destinatarioCnpj = soDigitos(tag(dest, 'CNPJ') || tag(dest, 'CPF'));
  const emitenteCnpj = soDigitos(tag(emit, 'CNPJ') || tag(emit, 'CPF'));

  // vencimento da conta: 1a duplicata, senao dVenc, senao ''
  const vencimento = (duplicatas[0] && duplicatas[0].vencimento) || dataISO(tag(cobr, 'dVenc')) || '';

  return {
    tipo_documento: 'NF-e',
    emitente_nome: tag(emit, 'xNome'),
    emitente_cnpj: emitenteCnpj,
    numero: tag(ide, 'nNF'),
    serie: tag(ide, 'serie'),
    chave_acesso: chaveAcesso(xml),
    data_emissao: dataISO(tag(ide, 'dhEmi') || tag(ide, 'dEmi')),
    valor_total: valorTotal,
    forma_pagamento: tag(inf, 'tPag', 'pag'),
    categoria: 'Outros',
    observacoes: '',
    vencimento,
    destinatario_cnpj: destinatarioCnpj,
    destinatario_nome: tag(dest, 'xNome'),
    duplicatas,
    itens,
    tributos: {
      icms: tributo(total, 'ICMS', 'vICMS'),
      ipi: tributo(total, 'IPI', 'vIPI'),
      pis: tributo(total, 'PIS', 'vPIS'),
      cofins: tributo(total, 'COFINS', 'vCOFINS'),
      iss: tributo(total, 'ISS', 'vISS'),
      total: tribTotal,
    },
    alertas: [],
    conferida: false,
    // SEFAZ
    protocolo: tag(prot, 'nProt'),
    data_autorizacao: dataISO(tag(prot, 'dhRecbto')),
    cstat: tag(prot, 'cStat'),
    // direcao
    nota_emitida_por_mim: null, // decidido pelo chamador (compara emitente vs CNPJ da empresa)
  };
}
