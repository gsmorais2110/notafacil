// Integracao com a SEFAZ (NFeDistribuicaoDFe) — ESQUELETO.
//
// IMPORTANTE / HONESTIDADE:
// - Este modulo NAO esta ativo por padrao (NFE_SEFAZ_MODO=off).
// - A comunicacao real exige certificado digital ICP-Brasil e-CNPJ A1
//   (ou A3) + convencio com a SEFAZ estadual + ambiente de homologacao.
//   Sem esses elementos NAO e possivel conversar com a SEFAZ, e este
//   codigo NAO foi validado contra uma SEFAZ real.
// - Assinatura XML-DSig e ponto marcado TODO; nao reimplementamos cripto
//   critica sem testar. Em producao, preferir um provedor de NFe (ver
//   `src/nfe-provider.mjs`) ou uma lib de NFe bem testada.
//
// Servico usado para notas RECEBIDAS (destinatario = seu CNPJ):
//   NFeDistribuicaoDFe / nfeDistDFeInteresse (ambiente nacional),
//   paginando por NSU (ultNSU/maxNSU/distNSU/consNSU).
// Notas EMITIDAS por voce: consulta por chave (NFeConsultaProtocolo) no
//   webservice da UF, ou no seu proprio sistema de emissao.

import { parsearNFeXml } from './nfe-xml.mjs';

export const NFE_MODO_OFF = 'off';
export const NFE_MODO_HOMOLOGACAO = 'homologacao';
export const NFE_MODO_PRODUCAO = 'producao';

// Endpoints NFeDistribuicaoDFe por UF (ambiente nacional usa 'AN').
// NOTA: URLs mudam; confirme na documentacao oficial da SEFAZ/UF.
// "AN" = ambiente nacional. Mantido em codigo mas nao validado.
export const UF_WEBSERVICES = {
  AN: {
    homologacao: 'https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx',
    producao: 'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx',
  },
};

export class SefazNaoConfigurado extends Error {
  constructor(mensagem) {
    super(mensagem || 'SEFAZ nao configurado.');
    this.name = 'SefazNaoConfigurado';
    this.codigo = 'sefaz_nao_configurado';
    this.status = 501;
  }
}

function bool(v) {
  return /^(1|true|sim|on)$/i.test(String(v ?? '').trim());
}

// Le configuracao de uma empresa + ambiente global. `empresa` = linha de
// notafacil_empresas + `notafacil_nfe_config` (scoped por empresa).
export function configSefaz(empresa = {}) {
  const env = process.env;
  const cfg = empresa.nfe_config || {};
  const modo = String(cfg.ambiente || env.NFE_SEFAZ_MODO || NFE_MODO_OFF).toLowerCase();
  return {
    ativo: bool(cfg.ativo ?? env.NFE_SEFAZ_ATIVO) && modo !== NFE_MODO_OFF,
    modo,
    uf: String(cfg.uf || empresa.uf || env.NFE_SEFAZ_UF || 'AN').toUpperCase(),
    cnpj: String(cfg.cnpj || empresa.cnpj || '').replace(/\D/g, ''),
    // certificado: caminho/referencia + senha. NUNCA versionar. Aqui so
    // referencia; a chave privada fica em disco/cofre e nao no banco.
    certPfx: cfg.cert_pfx_path || cfg.cert_referencia || env.NFE_CERT_PFX_PATH || '',
    certKey: cfg.cert_key_path || env.NFE_CERT_KEY_PATH || '',
    certCer: cfg.cert_cer_path || env.NFE_CERT_CER_PATH || '',
    certSenhaEnv: cfg.cert_senha_env || env.NFE_CERT_SENHA_ENV || 'NFE_CERT_SENHA',
    // provedor de NFe (caminho simples, recomendado) vs SEFAZ direto
    provedor: String(cfg.provedor || env.NFE_PROVEDOR || '').toLowerCase(), // 'nuvemfiscal','enotas','focusnfe',...
    providerBaseUrl: cfg.provider_base_url || env.NFE_PROVIDER_BASE_URL || '',
    providerApiKey: cfg.provider_api_key || env.NFE_PROVIDER_API_KEY || '',
  };
}

export function endpointDistribuicaoDFe(cfg) {
  const tabela = UF_WEBSERVICES[cfg.uf] || UF_WEBSERVICES.AN;
  return tabela[cfg.modo === NFE_MODO_PRODUCAO ? 'producao' : 'homologacao'];
}

function exigirConfigurado(cfg) {
  if (!cfg.ativo) throw new SefazNaoConfigurado('Integracao SEFAZ desativada (NFE_SEFAZ_MODO=off).');
  if (!cfg.cnpj || cfg.cnpj.length !== 14) throw new SefazNaoConfigurado('CNPJ da empresa invalido para SEFAZ.');
  const usaProvedor = Boolean(cfg.provedor || cfg.providerBaseUrl || process.env.NFE_PROVEDOR);
  if (usaProvedor && !(cfg.providerBaseUrl || process.env.NFE_PROVIDER_BASE_URL)) {
    throw new SefazNaoConfigurado('Provedor de NFe sem URL (provider_base_url / NFE_PROVIDER_BASE_URL).');
  }
  if (usaProvedor && !(cfg.providerApiKey || process.env.NFE_PROVIDER_API_KEY)) {
    throw new SefazNaoConfigurado('Provedor de NFe sem API key (provider_api_key / NFE_PROVIDER_API_KEY).');
  }
  if (!usaProvedor && !cfg.certPfx && !cfg.certKey) {
    throw new SefazNaoConfigurado('Sem certificado digital e-CNPJ (A1 .pfx + senha, ou A3) e sem provedor de NFe.');
  }
}

function soapEnvelope(corpoInterno) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">
  <soap12:Body>${corpoInterno}</soap12:Body>
</soap12:Envelope>`;
}

// Envelope nfeDistDFeInteresse. NSU numerico sem zeros a esquerda no distNSU/consNSU.
export function envelopeDistribuicaoDFe(cfg, { nsu = '0', tipo = 'distNSU' } = {}) {
  const tpAmb = cfg.modo === NFE_MODO_PRODUCAO ? '1' : '2';
  const nsuNum = String(Number(String(nsu).replace(/\D/g, '') || '0'));
  const filtro =
    tipo === 'consNSU'
      ? `<consNSU><NSU>${nsuNum.padStart(15, '0')}</NSU></consNSU>`
      : `<distNSU><ultNSU>${nsuNum}</ultNSU></distNSU>`;
  return soapEnvelope(
    `<nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe">
      <nfeDadosMsg>
        <distDFeInt versao="1.01" xmlns="http://www.portalfiscal.inf.br/nfe">
          <tpAmb>${tpAmb}</tpAmb>
          <cUFAutor>${cfg.uf === 'AN' ? '91' : cfg.uf}</cUFAutor>
          <CNPJ>${cfg.cnpj}</CNPJ>
          ${filtro}
        </distDFeInt>
      </nfeDadosMsg>
    </nfeDistDFeInteresse>`
  );
}

// TODO: XML-DSig real. Assina um trecho XML com certificado (X509 + chave).
// Mantido separado para plugar uma lib validada. NAO usar isto em producao.
export async function assinarXml(_cfg, _xmlParaAssinar) {
  throw new SefazNaoConfigurado('assinarXml (XML-DSig) nao implementado: conecte certificado + lib de NFe validada.');
}

// Consulta DFe (notas recebidas) por NSU. `fetchImpl` injetavel para teste.
// NAO validado contra SEFAZ real.
export async function consultarDFe(cfg, { nsu = '0', tipo = 'distNSU', fetchImpl = fetch } = {}) {
  exigirConfigurado(cfg);

  // Caminho recomendado: provedor de NFe. Ver src/nfe-provider.mjs.
  if (cfg.provedor || cfg.providerBaseUrl) {
    const { consultarProvedor } = await import('./nfe-provider.mjs');
    return consultarProvedor(cfg, { nsu });
  }

  // Modo SEFAZ DIRETO nao esta completo. Em vez de enviar uma requisicao SEM
  // certificado de cliente (que a SEFAZ rejeitaria) e fingir que funciona,
  // falhamos claramente. Para ativar de verdade, implemente:
  //   1) assinarXml() com XML-DSig (certificado e-CNPJ);
  //   2) dispatcher TLS com cert/key/pfx (node:undici Agent ou https.Agent);
  //   3) parsearRespostaDistribuicao(): gunzip(base64 docZip) + parsearNFeXml;
  //   4) persistencia de NSU + manifestacao do destinatario;
  //   5) validacao em homologacao (tpAmb=2) com a SEFAZ/UF.
  // O envelope abaixo ja fica montado para quando isso for plugado:
  //   const corpo = envelopeDistribuicaoDFe(cfg, { nsu, tipo });
  //   ... POST endpointDistribuicaoDFe(cfg) com TLS + assinatura ...
  throw new SefazNaoConfigurado(
    'Modo SEFAZ direto (NFeDistribuicaoDFe) ainda nao esta implementado/validado. Use um provedor de NFe (NFE_PROVEDOR + NFE_PROVIDER_*) ou conecte certificado + assinatura XML-DSig + dispatcher TLS.'
  );
}

// Le o certificado do disco (nao do repo). NAO implementado sem arquivo real.
async function carregarCertificado(cfg) {
  if (!cfg.certPfx && !cfg.certKey) return null;
  const fs = await import('node:fs/promises');
  const senha = process.env[cfg.certSenhaEnv] || '';
  try {
    if (cfg.certPfx) {
      const pfx = await fs.readFile(cfg.certPfx);
      return { pfx, passphrase: senha };
    }
    const key = await fs.readFile(cfg.certKey);
    const cert = cfg.certCer ? await fs.readFile(cfg.certCer) : undefined;
    return { key, cert };
  } catch (erro) {
    throw new SefazNaoConfigurado(`Nao foi possivel ler o certificado: ${erro.message}`);
  }
}

// Parse da resposta retDistDFeInt. docZip vem compactado (gzip + base64).
// Usa zlib. Nao valida assinatura do protocolo.
export function parsearRespostaDistribuicao(xmlResposta) {
  const cStat = (xmlResposta.match(/<cStat>(\d+)<\/cStat>/i) || [])[1] || '';
  const ultNSU = (xmlResposta.match(/<ultNSU>(\d+)<\/ultNSU>/i) || [])[1] || '0';
  const maxNSU = (xmlResposta.match(/<maxNSU>(\d+)<\/maxNSU>/i) || [])[1] || ultNSU;
  return { cStat, ultNSU, maxNSU, documentos: [], _xmlBruto: xmlResposta };
  // TODO: extrair <docZip>, gunzip(base64) -> parsearNFeXml.
}

// Manifestacao do destinatario (evento). NAO implementado/validado.
export async function manifestarDestinatario(_cfg, _evento) {
  throw new SefazNaoConfigurado('manifestarDestinatario nao implementado (exige assinatura + evento SEFAZ).');
}

export { parsearNFeXml };
