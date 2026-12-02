// Adapter para provedores de NFe (caminho recomendado no lugar de falar
// direto com a SEFAZ). O provedor cuida de certificado, convenio, SOAP,
// assinatura, NSU e manifestacao; nos consumimos uma API REST.
//
// NAO implementado/validado: nao temos chave do provedor. Fica claro o que
// precisa ser conectado. `NFE_PROVIDER_*`.
//
// Saida normalizada: mesmo formato de parsearNFeXml().

import { SefazNaoConfigurado } from './nfe-sefaz.mjs';

export function configProvedor(cfg = {}) {
  return {
    baseUrl: String(cfg.providerBaseUrl || process.env.NFE_PROVIDER_BASE_URL || '').replace(/\/+$/, ''),
    apiKey: String(cfg.providerApiKey || process.env.NFE_PROVIDER_API_KEY || ''),
    prefixoCnpj: process.env.NFE_PROVIDER_PREFIX || '',
    provedor: cfg.provedor || process.env.NFE_PROVEDOR || '',
  };
}

export async function consultarProvedor(cfg, { nsu = '0' } = {}) {
  const p = configProvedor(cfg);
  if (!p.baseUrl || !p.apiKey) {
    throw new SefazNaoConfigurado('Provedor de NFe sem NFE_PROVIDER_BASE_URL / NFE_PROVIDER_API_KEY.');
  }
  if (!cfg.cnpj || cfg.cnpj.length !== 14) throw new SefazNaoConfigurado('CNPJ da empresa invalido.');

  // Exemplo generico; ajuste ao provedor escolhido.
  const url = `${p.baseUrl}${p.prefixoCnpj}/empresas/${cfg.cnpj}/nfe/recebidas?nsu=${encodeURIComponent(nsu)}`;
  const resposta = await fetch(url, { headers: { Authorization: `Bearer ${p.apiKey}`, Accept: 'application/json' } });
  const texto = await resposta.text();
  if (!resposta.ok) throw new Error(`Provedor NFe HTTP ${resposta.status}: ${texto.slice(0, 300)}`);

  let dados;
  try { dados = JSON.parse(texto); } catch { throw new Error('Provedor NFe devolveu formato invalido.'); }

  // TODO: mapear schema do provedor -> formato normalizado. Mantido generico.
  const lista = Array.isArray(dados) ? dados : dados?.documentos || dados?.notas || [];
  return {
    cStat: 'ok',
    ultNSU: dados?.ultNSU || dados?.ult_nsu || nsu,
    maxNSU: dados?.maxNSU || dados?.max_nsu || nsu,
    documentos: lista,
  };
}
