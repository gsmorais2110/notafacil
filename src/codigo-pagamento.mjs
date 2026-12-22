// Código pra pagar: Pix copia e cola (EMV) ou linha digitável de boleto.
//
// Pix só é aceito como válido com estrutura EMV íntegra e CRC16 correto:
// código truncado ou com dígito trocado pela IA não pode virar "válido"
// e ser colado no banco. Linha digitável mantém a validação leve atual
// (47/48 dígitos), sem bloquear salvar conta manual com outro código.

function crc16Pix(texto) {
  let crc = 0xffff;
  for (let i = 0; i < texto.length; i++) {
    crc ^= texto.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

// Lê campos EMV (id 2 dígitos + tamanho 2 dígitos + valor). Devolve null
// se qualquer campo estourar o texto (código truncado/corrompido).
function camposEmv(texto) {
  const campos = new Map();
  let pos = 0;
  while (pos < texto.length) {
    if (pos + 4 > texto.length) return null;
    const id = texto.slice(pos, pos + 2);
    const tamanho = Number(texto.slice(pos + 2, pos + 4));
    if (!/^\d{2}$/.test(id) || !Number.isInteger(tamanho)) return null;
    const inicio = pos + 4;
    const fim = inicio + tamanho;
    if (fim > texto.length) return null;
    campos.set(id, texto.slice(inicio, fim));
    pos = fim;
  }
  return pos === texto.length ? campos : null;
}

export function validarPix(codigo) {
  const bruto = String(codigo ?? '').trim();
  if (!bruto.startsWith('000201')) {
    return { valido: false, pix: false, codigo: '', motivo: 'Não é um Pix copia e cola.' };
  }
  if (bruto.length < 40 || bruto.length > 600) {
    return { valido: false, pix: true, codigo: '', motivo: 'O Pix está truncado ou longo demais.' };
  }
  const campos = camposEmv(bruto);
  if (!campos) {
    return { valido: false, pix: true, codigo: '', motivo: 'O Pix está truncado ou corrompido.' };
  }
  // Campo 26 (merchant account) precisa apontar para o arranjo Pix.
  const conta = camposEmv(campos.get('26') || '');
  const gui = String(conta?.get('00') || '').toLowerCase();
  if (gui !== 'br.gov.bcb.pix') {
    return { valido: false, pix: true, codigo: '', motivo: 'O código não é do arranjo Pix (br.gov.bcb.pix).' };
  }
  // CRC é o último campo (63, 4 hex) e cobre tudo até o "6304".
  const crcInformado = campos.get('63') || '';
  if (!/^[0-9A-Fa-f]{4}$/.test(crcInformado) || !bruto.endsWith(crcInformado)) {
    return { valido: false, pix: true, codigo: '', motivo: 'O Pix não termina com o CRC de conferência.' };
  }
  const esperado = crc16Pix(bruto.slice(0, -4));
  if (esperado !== crcInformado.toUpperCase()) {
    return { valido: false, pix: true, codigo: '', motivo: 'O CRC do Pix não confere: algum caractere foi lido errado.' };
  }
  return { valido: true, pix: true, codigo: bruto, motivo: '' };
}

export function detectarCodigoPagamento(codigo) {
  const bruto = String(codigo ?? '').trim();
  if (!bruto) return { codigo: '', tipo: '', valido: false, motivo: '' };
  if (bruto.startsWith('000201')) {
    const pix = validarPix(bruto);
    // Pix inválido não é salvo como código: melhor vazio com aviso do que
    // um código que o banco recusa (ou pior, paga errado).
    return pix.valido
      ? { codigo: pix.codigo, tipo: 'pix', valido: true, motivo: '' }
      : { codigo: '', tipo: '', valido: false, motivo: pix.motivo };
  }
  const digitos = bruto.replace(/\D/g, '');
  if (/^[\d.\s-]+$/.test(bruto) && (digitos.length === 47 || digitos.length === 48)) {
    return { codigo: digitos, tipo: 'boleto', valido: true, motivo: '' };
  }
  // Outro código digitado à mão continua salvo (validação leve, como antes),
  // só não ganha rótulo de Pix/boleto.
  return { codigo: bruto.slice(0, 600), tipo: '', valido: false, motivo: '' };
}

// Escolhe o melhor código entre o QR decodificado (exato) e o texto lido
// pela IA. QR Pix válido sempre vence; QR Pix inválido gera aviso e cai
// para o código da IA, se houver.
export function escolherCodigoPagamento({ qr = '', ia = '' } = {}) {
  const doQr = detectarCodigoPagamento(qr);
  if (doQr.codigo) return { ...doQr, origem: 'qr', aviso: '' };
  const daIa = detectarCodigoPagamento(ia);
  const aviso = doQr.motivo
    ? `O QR Pix foi lido, mas não passou na conferência (${doQr.motivo}) Ele não foi salvo.`
    : daIa.motivo
      ? `O Pix lido no texto não passou na conferência (${daIa.motivo}) Ele não foi salvo.`
      : '';
  if (daIa.codigo) return { ...daIa, origem: 'ia', aviso };
  return { codigo: '', tipo: '', valido: false, origem: '', aviso };
}
