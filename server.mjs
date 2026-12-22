import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { gzipSync } from 'node:zlib';

import {
  abrirBanco,
  criarNota,
  obterNota,
  atualizarNota,
  definirConferida,
  excluirNota,
  buscarPorChave,
  listarNotas,
  todasNotas,
  estatisticas,
  relatorio,
  relatorioContabil,
  lerConfig,
  gravarConfig,
  apagarConfig,
  criarEmpresa,
  conferirEmpresa,
  obterEmpresa,
  listarEmpresas,
  atualizarEmpresa,
  definirEmpresaSenha,
  excluirEmpresa,
  fotoPermitida,
  listarContas,
  obterConta,
  criarConta,
  atualizarConta,
  excluirConta,
  registrarPagamento,
  excluirPagamento,
  importarContasDasNotas,
  criarContaDaNotaIA,
  definirCodigoConta,
  caixaAberto,
  obterCaixa,
  listarCaixas,
  abrirCaixa,
  adicionarLancamento,
  excluirLancamento,
  excluirCaixa,
  resumoCaixa,
  fecharCaixa,
  hojeBrasilISO,
} from './src/db.mjs';
import { normalizarNota, normalizarBusca } from './src/normalizar.mjs';
import { escolherCodigoPagamento } from './src/codigo-pagamento.mjs';
import {
  PRESETS,
  configIA,
  configPublica,
  extrairNota,
  extrairFechamento,
  testarConexao,
} from './src/ai.mjs';
import {
  conferirSenha,
  cookieLimpar,
  cookieSessao,
  criarLimitador,
  criarToken,
  definirSenha,
  lerCookie,
  limparCacheEmpresas,
  requisicaoSegura,
  temSenha,
  tokenValido,
  COOKIE_SESSAO,
} from './src/auth.mjs';
import {
  garantirBucket,
  lerImagem,
  removerImagem,
  storageConfigurado,
  enviarImagem,
} from './src/storage.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

try {
  process.loadEnvFile(path.join(AQUI, '.env'));
} catch {
  // .env é opcional
}

const PUBLICO = path.join(AQUI, 'public');
const PORTA = Number(process.env.PORT || 3210);
const HOST = process.env.HOST || process.env.IP || '0.0.0.0';
const VERSAO = '2.4.0';

const db = await abrirBanco();
const limitadorLogin = criarLimitador();
// Limites por conta (valem mesmo se o atacante trocar de IP) para não deixar
// a senha do admin nem a de uma empresa sob ataque indefinido.
const limitadorConta = criarLimitador({ janelaMs: 15 * 60 * 1000, maximo: 50 });
const limitadorCadastro = criarLimitador({ janelaMs: 60 * 60 * 1000, maximo: 5 });
const limitadorAcoes = criarLimitador({ janelaMs: 5 * 60 * 1000, maximo: 60 });
const limitadorIA = criarLimitador({ janelaMs: 5 * 60 * 1000, maximo: 20 });

const ROTULO_DADOS = storageConfigurado() ? 'Supabase (nuvem)' : 'Supabase (sem fotos)';

if (!storageConfigurado()) {
  console.warn('[aviso] SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY não definidos: as fotos não funcionarão.');
} else {
  await garantirBucket();
}

const MIMES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

class HttpError extends Error {
  constructor(status, mensagem, extra = {}) {
    super(mensagem);
    this.status = status;
    this.extra = extra;
  }
}

// Origem das fotos assinadas (Supabase Storage) liberada no CSP.
const ORIGEM_SUPABASE = (() => {
  try {
    const url = new URL(String(process.env.SUPABASE_URL || ''));
    return url.protocol === 'https:' ? ` ${url.origin}` : '';
  } catch {
    return '';
  }
})();

function cabecalhosSeguranca(res, seguro) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  const csp = [
    "default-src 'self'",
    `img-src 'self' data: blob:${ORIGEM_SUPABASE}`,
    `connect-src 'self'${ORIGEM_SUPABASE}`,
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (seguro) csp.push('upgrade-insecure-requests');
  res.setHeader('Content-Security-Policy', csp.join('; '));
  if (seguro) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  return seguro;
}

function responderJson(res, status, dados) {
  if (res.headersSent) return;
  const corpo = JSON.stringify(dados);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(corpo),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(corpo);
}

function lerCorpo(req, limite = 32 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const partes = [];
    req.on('data', (parte) => {
      total += parte.length;
      if (total > limite) {
        reject(new HttpError(413, 'Arquivo muito grande. Envie uma imagem menor.'));
        req.destroy();
        return;
      }
      partes.push(parte);
    });
    req.on('end', () => resolve(Buffer.concat(partes)));
    req.on('error', reject);
  });
}

async function lerJson(req, limite) {
  const corpo = await lerCorpo(req, limite);
  if (!corpo.length) return {};
  try {
    return JSON.parse(corpo.toString('utf8'));
  } catch {
    throw new HttpError(400, 'Dados inválidos na requisição.');
  }
}

// Assets compilados da casca React + Astryx (public/assets, nomes com hash).
// O manifest do Vite diz quais arquivos o HTML deve carregar.
let manifestoCache = { mtimeMs: 0, js: '/assets/astryx-shell.js', css: '/assets/astryx.css' };
function assetsAstryx() {
  const caminhoManifesto = path.join(PUBLICO, 'assets', '.vite', 'manifest.json');
  try {
    const stat = fs.statSync(caminhoManifesto);
    if (stat.mtimeMs !== manifestoCache.mtimeMs) {
      const manifesto = JSON.parse(fs.readFileSync(caminhoManifesto, 'utf8'));
      const entrada = manifesto['web/main.jsx'] || Object.values(manifesto)[0] || {};
      manifestoCache = {
        mtimeMs: stat.mtimeMs,
        js: entrada.file ? `/assets/${entrada.file}` : manifestoCache.js,
        css: (() => {
          const arquivoCss =
            entrada.css?.[0] ||
            manifesto['style.css']?.file ||
            Object.values(manifesto).find((item) => item.file?.endsWith('.css'))?.file;
          return arquivoCss ? `/assets/${arquivoCss}` : manifestoCache.css;
        })(),
      };
    }
  } catch {
    // sem build (dev): mantém os nomes fixos de reserva
  }
  return manifestoCache;
}

const EXTENSOES_TEXTO = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.webmanifest']);
const gzipCache = new Map();

// Sem hash no nome, nunca pode ficar preso em cache: o Cloudflare
// sobrescrevia 'no-cache' dos .js/.css para max-age=14400 (4h), e o
// aparelho ficava com código velho. no-store + cabeçalhos de CDN fazem
// navegador e Cloudflare buscarem sempre a versão atual na origem.
const CACHE_SEM_HASH = 'no-store, no-cache, must-revalidate, max-age=0';

async function servirArquivo(res, arquivo, cache = CACHE_SEM_HASH, req = null) {
  let stat;
  try {
    stat = await fsp.stat(arquivo);
  } catch {
    throw new HttpError(404, 'Arquivo não encontrado.');
  }
  if (!stat.isFile()) throw new HttpError(404, 'Arquivo não encontrado.');

  const ext = path.extname(arquivo).toLowerCase();
  const cabecalhos = {
    'Content-Type': MIMES[ext] || 'application/octet-stream',
    'Cache-Control': cache,
    'X-Content-Type-Options': 'nosniff',
  };
  if (cache === CACHE_SEM_HASH) {
    cabecalhos['CDN-Cache-Control'] = 'no-store';
    cabecalhos['Cloudflare-CDN-Cache-Control'] = 'no-store';
  }

  // HTML referencia a casca compilada por marcadores trocados aqui.
  if (ext === '.html') {
    const { js, css } = assetsAstryx();
    const html = (await fsp.readFile(arquivo, 'utf8'))
      .replaceAll('__ASTRYX_JS__', js)
      .replaceAll('__ASTRYX_CSS__', css);
    const corpo = Buffer.from(html);
    cabecalhos['Content-Length'] = corpo.length;
    res.writeHead(200, cabecalhos);
    res.end(corpo);
    return;
  }

  // Texto grande (bundle/CSS do Astryx) vai comprimido quando o cliente aceita.
  const aceitaGzip = String(req?.headers?.['accept-encoding'] || '').includes('gzip');
  if (aceitaGzip && EXTENSOES_TEXTO.has(ext) && stat.size > 1024) {
    const chave = `${arquivo}:${stat.mtimeMs}:${stat.size}`;
    let comprimido = gzipCache.get(chave);
    if (!comprimido) {
      comprimido = gzipSync(await fsp.readFile(arquivo), { level: 6 });
      if (gzipCache.size > 32) gzipCache.clear();
      gzipCache.set(chave, comprimido);
    }
    cabecalhos['Content-Encoding'] = 'gzip';
    cabecalhos['Content-Length'] = comprimido.length;
    cabecalhos.Vary = 'Accept-Encoding';
    res.writeHead(200, cabecalhos);
    res.end(comprimido);
    return;
  }

  cabecalhos['Content-Length'] = stat.size;
  res.writeHead(200, cabecalhos);
  fs.createReadStream(arquivo).pipe(res);
}

function caminhoSeguro(base, nome) {
  if (!/^[A-Za-z0-9._-]+$/.test(nome) || nome.startsWith('.')) return null;
  const completo = path.resolve(base, nome);
  if (!completo.startsWith(path.resolve(base) + path.sep)) return null;
  return completo;
}

function caminhoEstatico(base, relativo) {
  if (!relativo || relativo.includes('\\') || relativo.startsWith('/')) return null;
  const segmentos = relativo.split('/');
  if (segmentos.some((parte) => !parte || parte === '.' || parte === '..')) return null;
  if (!/^[A-Za-z0-9._/-]+$/.test(relativo)) return null;
  const completo = path.resolve(base, relativo);
  if (!completo.startsWith(path.resolve(base) + path.sep)) return null;
  return completo;
}

const ASSINATURAS = {
  'image/jpeg': (buf) => buf.length > 2 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  'image/png': (buf) =>
    buf.length > 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47,
  'image/webp': (buf) =>
    buf.length > 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP',
};

const EXTENSOES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

async function salvarImagem(dataUrl, prefixo) {
  if (typeof dataUrl !== 'string' || !dataUrl) {
    throw new HttpError(400, 'Imagem inválida.');
  }
  const encontrado = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    dataUrl
  );
  if (!encontrado) {
    throw new HttpError(400, 'Formato de imagem não suportado. Use JPG, PNG ou WebP.');
  }

  const mime = encontrado[1].toLowerCase();
  const buffer = Buffer.from(encontrado[2].replace(/\s/g, ''), 'base64');
  if (!buffer.length) throw new HttpError(400, 'Imagem vazia.');
  if (buffer.length > 12 * 1024 * 1024) {
    throw new HttpError(413, 'A imagem é muito grande (máximo de 12 MB).');
  }
  if (!ASSINATURAS[mime]?.(buffer)) {
    throw new HttpError(400, 'O conteúdo da imagem não confere com o formato.');
  }

  const nome = `${prefixo}-${Date.now()}-${randomUUID().slice(0, 8)}.${EXTENSOES[mime]}`;
  await enviarImagem(nome, buffer, mime);
  return nome;
}

async function apagarImagem(nome) {
  if (!nome) return;
  await removerImagem(nome);
}

async function salvarParDeImagens(foto, thumb) {
  const fotoArquivo = await salvarImagem(foto, 'nota');
  try {
    const thumbArquivo = thumb ? await salvarImagem(thumb, 'thumb') : fotoArquivo;
    return { foto: fotoArquivo, thumb: thumbArquivo };
  } catch (erro) {
    await apagarImagem(fotoArquivo);
    throw erro;
  }
}

const PDF_MAX_BYTES = 15 * 1024 * 1024;

// PDF original da nota: valida assinatura %PDF no servidor (não confia na
// extensão/MIME que o navegador declarou) e guarda no mesmo storage.
async function salvarPdf(dataUrl, prefixo = 'nota-pdf') {
  if (typeof dataUrl !== 'string' || !dataUrl) {
    throw new HttpError(400, 'PDF inválido.');
  }
  const encontrado = /^data:application\/pdf;base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!encontrado) {
    throw new HttpError(400, 'Formato não suportado. Envie um arquivo PDF.');
  }
  const buffer = Buffer.from(encontrado[1].replace(/\s/g, ''), 'base64');
  if (!buffer.length) throw new HttpError(400, 'O PDF está vazio.');
  if (buffer.length > PDF_MAX_BYTES) {
    throw new HttpError(413, 'O PDF é muito grande (máximo de 15 MB).');
  }
  if (!buffer.subarray(0, 1024).includes('%PDF-')) {
    throw new HttpError(400, 'Este arquivo não é um PDF válido ou está corrompido.');
  }
  const nome = `${prefixo}-${Date.now()}-${randomUUID().slice(0, 8)}.pdf`;
  await enviarImagem(nome, buffer, 'application/pdf');
  return nome;
}

function dadosNota(body) {
  const copia = { ...body };
  delete copia.foto;
  delete copia.thumb;
  delete copia.pdf;
  delete copia.pdf_nome;
  delete copia.pdf_paginas;
  delete copia.pdf_tamanho;
  delete copia.remover_pdf;
  return copia;
}

// Nome de exibição do PDF: só o nome do arquivo, sem caminho nem aspas.
function nomePdfSeguro(nome) {
  return String(nome || 'nota.pdf')
    .replace(/[\\/"]/g, '')
    .replace(/[\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 200) || 'nota.pdf';
}

function filtrosDaContas(url) {
  return {
    tipo: url.searchParams.get('tipo') || '',
    status: url.searchParams.get('status') || '',
    cnpj: url.searchParams.get('cnpj') || '',
    busca: url.searchParams.get('busca') || '',
    mes: url.searchParams.get('mes') || '',
    de: url.searchParams.get('de') || '',
    ate: url.searchParams.get('ate') || '',
  };
}

async function cnpjDaEmpresa(empresaId) {
  if (!empresaId) return '';
  const empresa = await obterEmpresa(db, empresaId);
  return String(empresa?.cnpj || '').replace(/\D/g, '');
}

// Caixa sempre pertence a uma empresa. Admin precisa escolher qual; a empresa
// logada só pode operar o próprio caixa.
async function empresaDoCaixa(req, valor) {
  if (!req.admin) {
    if (!req.empresaId) throw new HttpError(403, 'Entre como empresa para usar o caixa.');
    return { id: req.empresaId, por: 'empresa' };
  }
  const id = Number(valor);
  if (!Number.isFinite(id) || id <= 0) {
    throw new HttpError(400, 'Escolha a empresa do caixa.');
  }
  const empresa = await obterEmpresa(db, id);
  if (!empresa) throw new HttpError(404, 'Empresa não encontrada.');
  return { id, por: 'admin' };
}

function filtrosDaUrl(url) {
  return {
    busca: url.searchParams.get('busca') || '',
    mes: url.searchParams.get('mes') || '',
    categoria: url.searchParams.get('categoria') || '',
    status: url.searchParams.get('status') || '',
    tipo: url.searchParams.get('tipo') || '',
    de: url.searchParams.get('de') || '',
    ate: url.searchParams.get('ate') || '',
  };
}

function csvCampo(valor) {
  let texto = String(valor ?? '');
  // Evita que um campo vindo da nota vire fórmula ao abrir o CSV no Excel.
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return `"${texto.replace(/"/g, '""')}"`;
}

function gerarCsv(notas) {
  const cabecalho = [
    'Data',
    'Tipo',
    'Emitente',
    'CNPJ/CPF',
    'Número',
    'Série',
    'Chave de acesso',
    'Valor total',
    'Tributos',
    'Forma de pagamento',
    'Categoria',
    'Conferida',
    'Itens',
    'Observações',
  ];

  const linhas = [cabecalho.map(csvCampo).join(';')];
  const dinheiro = (n) => Number(n || 0).toFixed(2).replace('.', ',');

  for (const nota of notas) {
    const itens = (nota.itens || [])
      .map(
        (item) =>
          `${item.descricao} (${item.quantidade}${item.unidade ? ` ${item.unidade}` : ''}) = ${dinheiro(item.valor_total)}`
      )
      .join(' | ');

    linhas.push(
      [
        nota.data_emissao,
        nota.tipo_documento,
        nota.emitente_nome,
        nota.emitente_cnpj,
        nota.numero,
        nota.serie,
        nota.chave_acesso,
        dinheiro(nota.valor_total),
        dinheiro(nota.tributos_total),
        nota.forma_pagamento,
        nota.categoria,
        nota.conferida ? 'Sim' : 'Não',
        itens,
        nota.observacoes,
      ]
        .map(csvCampo)
        .join(';')
    );
  }

  return `\uFEFF${linhas.join('\r\n')}`;
}

const PAGINA_LOGIN = path.join(PUBLICO, 'entrar.html');

function ipDaRequisicao(req) {
  // Atrás do proxy do Render o socket é sempre do proxy: o IP real vem no
  // X-Forwarded-For. Assim uma tentativa de terceiros não bloqueia o login de
  // todo mundo (antes todas as requisições caíam no mesmo balde).
  const encaminhado = String(req.headers?.['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  if (/^[0-9a-fA-F:.]{3,45}$/.test(encaminhado)) return encaminhado;
  return req.socket?.remoteAddress || 'desconhecido';
}

function origemPermitida(req) {
  const origem = req.headers?.origin;
  if (!origem) return true; // clientes que não mandam Origin (curl, apps)
  try {
    return new URL(String(origem)).host === String(req.headers?.host || '');
  } catch {
    return false;
  }
}

// Limite de uso por sessão: protege a cota de CPU do servidor e a chave de IA
// sem punir outras empresas.
function limitarAcao(req, limitador, rotulo) {
  const identidade = req.identidade;
  const dono = identidade ? `${identidade.role}:${identidade.id ?? 'admin'}` : 'anon';
  const chave = `${rotulo}|${dono}|${ipDaRequisicao(req)}`;
  if (limitador.bloqueado(chave)) {
    throw new HttpError(429, 'Muitas ações em pouco tempo. Aguarde um instante.');
  }
  limitador.falhou(chave);
}

async function tratarAutenticacao(req, res, caminho, metodo) {
  const seguro = requisicaoSegura(req);
  const identidade = await tokenValido(db, lerCookie(req, COOKIE_SESSAO));
  const sessaoOk = Boolean(identidade);
  const admin = identidade?.role === 'admin';
  const empresaId = identidade?.role === 'empresa' ? identidade.id : null;
  req.identidade = identidade || null;
  req.admin = admin;
  req.empresaId = empresaId;
  // escopo por empresa: admin (null) vê tudo
  const escopo = admin ? null : empresaId;
  req.escopo = escopo;
  const senhaDefinida = await temSenha(db);

  if (caminho === '/api/saude' && metodo === 'GET') {
    responderJson(res, 200, { ok: true, versao: VERSAO });
    return true;
  }

  // Versão do build, pública e sem cache: o cliente compara com a versão
  // da página aberta e avisa quando há atualização esperando.
  if (caminho === '/api/versao' && metodo === 'GET') {
    responderJson(res, 200, { versao: VERSAO });
    return true;
  }

  if (caminho === '/api/sessao' && metodo === 'GET') {
    responderJson(res, 200, {
      autenticado: sessaoOk,
      tem_senha: senhaDefinida,
      role: identidade?.role || null,
      empresa_id: empresaId,
      admin,
      versao: VERSAO,
    });
    return true;
  }

  if (caminho === '/api/entrar' && metodo === 'POST') {
    if (!senhaDefinida) {
      throw new HttpError(409, 'Crie uma senha antes de entrar.', { codigo: 'sem_senha' });
    }
    const ip = ipDaRequisicao(req);
    const porIp = `admin|${ip}`;
    const porConta = 'admin';
    if (limitadorLogin.bloqueado(porIp) || limitadorConta.bloqueado(porConta)) {
      throw new HttpError(429, 'Muitas tentativas. Aguarde alguns minutos e tente de novo.');
    }
    const body = await lerJson(req, 16 * 1024);
    if (!(await conferirSenha(db, body.senha))) {
      limitadorLogin.falhou(porIp);
      limitadorConta.falhou(porConta);
      throw new HttpError(401, 'Senha incorreta.');
    }
    limitadorLogin.acertou(porIp);
    limitadorConta.acertou(porConta);
    const { token, maxAge } = await criarToken(db, { role: 'admin' });
    res.setHeader('Set-Cookie', cookieSessao(token, maxAge, seguro));
    responderJson(res, 200, { ok: true });
    return true;
  }

  // ---- Cadastro por empresa (público) ----
  if (caminho === '/api/cadastro-empresa' && metodo === 'POST') {
    const ip = ipDaRequisicao(req);
    if (limitadorCadastro.bloqueado(ip) || limitadorLogin.bloqueado(`cadastro|${ip}`)) {
      throw new HttpError(429, 'Muitas contas criadas deste endereço. Tente mais tarde.');
    }
    const body = await lerJson(req, 16 * 1024);
    try {
      const empresa = await criarEmpresa(db, body);
      const { token, maxAge } = await criarToken(db, { role: 'empresa', id: empresa.id });
      res.setHeader('Set-Cookie', cookieSessao(token, maxAge, seguro));
      responderJson(res, 201, { ok: true, empresa });
    } catch (erro) {
      limitadorCadastro.falhou(ip);
      limitadorLogin.falhou(`cadastro|${ip}`);
      throw new HttpError(400, erro.message);
    }
    return true;
  }

  // ---- Login por empresa (público) ----
  if (caminho === '/api/entrar-empresa' && metodo === 'POST') {
    const ip = ipDaRequisicao(req);
    if (limitadorLogin.bloqueado(`empresa|${ip}`)) {
      throw new HttpError(429, 'Muitas tentativas. Aguarde alguns minutos e tente de novo.');
    }
    const body = await lerJson(req, 16 * 1024);
    const chaveConta = `empresa-conta|${String(body.email || '').trim().toLowerCase()}`;
    if (limitadorConta.bloqueado(chaveConta)) {
      throw new HttpError(429, 'Muitas tentativas para esta conta. Aguarde alguns minutos.');
    }
    const empresa = await conferirEmpresa(db, body.email, body.senha);
    if (!empresa) {
      limitadorLogin.falhou(`empresa|${ip}`);
      limitadorConta.falhou(chaveConta);
      throw new HttpError(401, 'E-mail ou senha incorretos.');
    }
    limitadorLogin.acertou(`empresa|${ip}`);
    limitadorConta.acertou(chaveConta);
    const { token, maxAge } = await criarToken(db, { role: 'empresa', id: empresa.id });
    res.setHeader('Set-Cookie', cookieSessao(token, maxAge, seguro));
    responderJson(res, 200, { ok: true, empresa });
    return true;
  }

  // ---- Administração de empresas (só admin) ----
  if (caminho === '/api/empresas' && metodo === 'GET') {
    if (!req.admin) throw new HttpError(403, 'Apenas o administrador.');
    responderJson(res, 200, { empresas: await listarEmpresas(db) });
    return true;
  }

  if (caminho === '/api/empresas' && metodo === 'POST') {
    if (!req.admin) throw new HttpError(403, 'Apenas o administrador.');
    const body = await lerJson(req, 16 * 1024);
    try {
      const empresa = await criarEmpresa(db, body);
      responderJson(res, 201, { ok: true, empresa });
    } catch (erro) {
      throw new HttpError(400, erro.message);
    }
    return true;
  }

  const empresaMatch = caminho.match(/^\/api\/empresas\/(\d+)$/);
  if (empresaMatch) {
    if (!req.admin) throw new HttpError(403, 'Apenas o administrador.');
    const id = Number(empresaMatch[1]);
    if (metodo === 'PATCH') {
      const body = await lerJson(req, 16 * 1024);
      try {
        const empresa = await atualizarEmpresa(db, id, body);
        if (!empresa) throw new HttpError(404, 'Empresa não encontrada.');
        limparCacheEmpresas(id);
        responderJson(res, 200, { ok: true, empresa });
      } catch (erro) {
        if (erro instanceof HttpError) throw erro;
        throw new HttpError(400, erro.message);
      }
      return true;
    }
  }

  const empresaSenhaMatch = caminho.match(/^\/api\/empresas\/(\d+)\/senha$/);
  if (empresaSenhaMatch && metodo === 'POST') {
    if (!req.admin) throw new HttpError(403, 'Apenas o administrador.');
    const id = Number(empresaSenhaMatch[1]);
    const body = await lerJson(req, 16 * 1024);
    try {
      const ok = await definirEmpresaSenha(db, id, body.senha);
      if (!ok) throw new HttpError(404, 'Empresa não encontrada.');
      // Senha trocada encerra as sessões abertas daquela empresa.
      limparCacheEmpresas(id);
      responderJson(res, 200, { ok: true });
    } catch (erro) {
      if (erro instanceof HttpError) throw erro;
      throw new HttpError(400, erro.message);
    }
    return true;
  }

  if (empresaMatch && metodo === 'DELETE') {
    if (!req.admin) throw new HttpError(403, 'Apenas o administrador.');
    const id = Number(empresaMatch[1]);
    // Excluir a empresa apaga as notas dela e as fotos no Storage.
    const { removida, arquivos } = await excluirEmpresa(db, id);
    if (!removida) throw new HttpError(404, 'Empresa não encontrada.');
    limparCacheEmpresas(id);
    for (const linha of arquivos || []) {
      await apagarImagem(linha.foto_arquivo);
      if (linha.thumb_arquivo && linha.thumb_arquivo !== linha.foto_arquivo) {
        await apagarImagem(linha.thumb_arquivo);
      }
      if (linha.pdf_arquivo) await apagarImagem(linha.pdf_arquivo);
    }
    responderJson(res, 200, { ok: true, notas_excluidas: (arquivos || []).length });
    return true;
  }

  if (caminho === '/api/sair' && metodo === 'POST') {
    res.setHeader('Set-Cookie', cookieLimpar(seguro));
    responderJson(res, 200, { ok: true });
    return true;
  }

  if (caminho === '/api/senha' && metodo === 'POST') {
    // primeiro acesso (sem senha ainda) pode criar; depois só admin
    if (senhaDefinida && !admin) {
      throw new HttpError(403, 'Apenas o administrador pode trocar esta senha.');
    }
    if (senhaDefinida && !sessaoOk) {
      throw new HttpError(401, 'Entre novamente para trocar a senha.', {
        codigo: 'nao_autenticado',
      });
    }
    const body = await lerJson(req, 16 * 1024);
    if (senhaDefinida && !(await conferirSenha(db, body.senha_atual))) {
      throw new HttpError(401, 'Senha atual incorreta.');
    }
    try {
      await definirSenha(db, body.senha);
    } catch (erro) {
      throw new HttpError(400, erro.message);
    }
    const { token, maxAge } = await criarToken(db);
    res.setHeader('Set-Cookie', cookieSessao(token, maxAge, seguro));
    responderJson(res, 200, { ok: true });
    return true;
  }

  if ((caminho === '/entrar' || caminho === '/entrar.html') && metodo === 'GET') {
    if (sessaoOk) {
      res.writeHead(302, { Location: '/' });
      res.end();
      return true;
    }
    await servirArquivo(res, PAGINA_LOGIN, CACHE_SEM_HASH, req);
    return true;
  }

  // Página pública do atalho de câmera (iOS): vira segundo ícone na Tela de
  // Início e leva para /#/escanear; sem sessão ela precisa abrir igual.
  if ((caminho === '/escanear' || caminho === '/escanear.html') && metodo === 'GET') {
    await servirArquivo(res, path.join(PUBLICO, 'escanear.html'), CACHE_SEM_HASH, req);
    return true;
  }

  if ((caminho === '/cadastro' || caminho === '/cadastro.html') && metodo === 'GET') {
    await servirArquivo(res, path.join(PUBLICO, 'cadastro.html'), CACHE_SEM_HASH, req);
    return true;
  }

  if (caminho === '/favicon.svg' && metodo === 'GET') {
    await servirArquivo(res, path.join(PUBLICO, 'favicon.svg'));
    return true;
  }

  if (sessaoOk) return false;

  // Arquivos estáticos que a própria tela de login/cadastro precisa antes de
  // existir sessão. Sem isso a página de entrada ficaria sem o script.
  const PUBLICOS = new Set([
    '/js/entrar.js',
    '/js/cadastro.js',
    '/js/pwa.js',
    '/js/escanear-atalho.js',
    '/favicon.svg',
    '/manifest.webmanifest',
    '/manifest-escanear.webmanifest',
    '/sw.js',
  ]);
  if (
    metodo === 'GET' &&
    (PUBLICOS.has(caminho) || caminho.startsWith('/assets/') || caminho.startsWith('/icons/'))
  )
    return false;

  const querHtml =
    metodo === 'GET' &&
    (caminho === '/' ||
      caminho === '/index.html' ||
      String(req.headers.accept || '').includes('text/html'));

  if (querHtml) {
    res.writeHead(302, { Location: '/entrar' });
    res.end();
    return true;
  }

  throw new HttpError(401, 'Entre para continuar.', { codigo: 'nao_autenticado' });
}

async function rotear(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  let caminho;
  try {
    caminho = decodeURIComponent(url.pathname);
  } catch {
    throw new HttpError(400, 'Endereço inválido.');
  }
  const metodo = req.method || 'GET';

  // Requisições que mudam dados só valem quando vêm da própria página.
  if (metodo !== 'GET' && metodo !== 'HEAD' && !origemPermitida(req)) {
    throw new HttpError(403, 'Origem não permitida.');
  }

  if (await tratarAutenticacao(req, res, caminho, metodo)) return;

  if (metodo === 'GET' && (caminho === '/' || caminho === '/index.html')) {
    await servirArquivo(res, path.join(PUBLICO, 'index.html'), CACHE_SEM_HASH, req);
    return;
  }

  if (metodo === 'GET' && caminho.startsWith('/fotos/')) {
    const nome = caminho.slice('/fotos/'.length);
    if (!/^[A-Za-z0-9._-]+$/.test(nome) || nome.startsWith('.')) {
      throw new HttpError(404, 'Foto não encontrada.');
    }
    // Confere se a foto pertence à empresa da sessão antes de buscar no Storage.
    if (!(await fotoPermitida(db, nome, req.escopo ?? null))) {
      throw new HttpError(404, 'Foto não encontrada.');
    }
    const imagem = await lerImagem(nome);
    if (!imagem) throw new HttpError(404, 'Foto não encontrada.');
    res.writeHead(200, {
      'Content-Type': imagem.contentType,
      'Content-Length': imagem.buffer.length,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(imagem.buffer);
    return;
  }

  if (metodo === 'GET' && caminho.startsWith('/arquivos/')) {
    const nome = caminho.slice('/arquivos/'.length);
    if (!/^[A-Za-z0-9._-]+\.pdf$/.test(nome) || nome.startsWith('.')) {
      throw new HttpError(404, 'Arquivo não encontrado.');
    }
    if (!(await fotoPermitida(db, nome, req.escopo ?? null))) {
      throw new HttpError(404, 'Arquivo não encontrado.');
    }
    const arquivo = await lerImagem(nome);
    if (!arquivo) throw new HttpError(404, 'Arquivo não encontrado.');
    const baixar = url.searchParams.get('baixar') === '1';
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Length': arquivo.buffer.length,
      'Content-Disposition': `${baixar ? 'attachment' : 'inline'}; filename="nota.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      // PDF não executa nada na origem do app: sandbox sem permissões.
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    res.end(arquivo.buffer);
    return;
  }

  if (metodo === 'GET' && !caminho.startsWith('/api/')) {
    const relativo = caminho.replace(/^\/+/, '');
    const arquivo = caminhoEstatico(PUBLICO, relativo);
    if (arquivo) {
      // Assets compilados têm hash no nome: podem ficar em cache para sempre.
      const cache = caminho.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : caminho.startsWith('/icons/') || caminho.startsWith('/vendor/')
          ? 'public, max-age=604800'
          : CACHE_SEM_HASH;
      await servirArquivo(res, arquivo, cache, req);
      return;
    }
    throw new HttpError(404, 'Arquivo não encontrado.');
  }

  // escopo por empresa: admin (null) vê tudo; empresa só o que é dela
  const escopo = req.escopo ?? null;



  // ---- Contas a pagar / a receber do CNPJ da empresa ----
  if (caminho === '/api/contas' && metodo === 'GET') {
    responderJson(res, 200, await listarContas(db, filtrosDaContas(url), escopo));
    return;
  }

  if (caminho === '/api/contas' && metodo === 'POST') {
    limitarAcao(req, limitadorAcoes, 'conta-nova');
    const body = await lerJson(req, 16 * 1024);
    const cnpj = await cnpjDaEmpresa(req.escopo);
    const conta = await criarConta(db, body, req.escopo ?? null, cnpj);
    responderJson(res, 201, { conta });
    return;
  }

  // "Puxar": cria contas a pagar a partir das notas do meu CNPJ que ainda
  // nao viraram conta. Idempotente.
  if (caminho === '/api/contas/importar-notas' && metodo === 'POST') {
    limitarAcao(req, limitadorAcoes, 'conta-importar');
    const cnpj = await cnpjDaEmpresa(req.escopo);
    const criadas = await importarContasDasNotas(db, req.escopo ?? null, cnpj);
    responderJson(res, 200, { ok: true, criadas });
    return;
  }

  // CNPJ da empresa logada + quantas notas/contas existem no meu escopo.
  if (caminho === '/api/minha-empresa' && metodo === 'GET') {
    const empresa = req.escopo ? await obterEmpresa(db, req.escopo) : null;
    responderJson(res, 200, {
      empresa_id: req.escopo ?? null,
      admin: Boolean(req.admin),
      cnpj: (empresa?.cnpj || '').replace(/\D/g, ''),
      nome: empresa?.nome || '',
    });
    return;
  }


  // IA reconhece a conta: recebe uma foto (imagem) OU nota_id de uma nota ja
  // salva, extrai vencimento/duplicata/destinatario e cria a conta a pagar/
  // a receber com o CNPJ da empresa.
  if (caminho === '/api/contas/ia' && metodo === 'POST') {
    limitarAcao(req, limitadorIA, 'conta-ia');
    const body = await lerJson(req);
    const cnpj = await cnpjDaEmpresa(req.escopo);

    let nota;
    if (body?.nota_id !== undefined && body?.nota_id !== null && String(body.nota_id) !== '') {
      const alvo = await obterNota(db, Number(body.nota_id), escopo);
      if (!alvo) throw new HttpError(404, 'Nota não encontrada.');
      nota = alvo; // ja tem vencimento/destinatario reconhecidos
    } else if (body?.nota_extraida && typeof body.nota_extraida === 'object') {
      // Leitura já feita no Escanear: não chama a IA de novo.
      nota = normalizarNota(body.nota_extraida, { origem: 'ia' });
    } else if (
      (typeof body?.imagem === 'string' && body.imagem) ||
      (typeof body?.texto_pdf === 'string' && body.texto_pdf.trim()) ||
      (Array.isArray(body?.imagens) && body.imagens.length)
    ) {
      const resultado = await extrairNota(await configIA(db), {
        texto: body.texto_pdf,
        imagens: Array.isArray(body.imagens) ? body.imagens : body.imagem ? [body.imagem] : [],
      });
      nota = resultado.nota;
    } else {
      throw new HttpError(400, 'Envie uma foto, um PDF ou o id de uma nota.');
    }

    // QR decodificado no aparelho é exato e vence o código lido pela IA.
    const escolhido = escolherCodigoPagamento({
      qr: body?.codigo_qr || '',
      ia: nota.codigo_pagamento || '',
    });
    nota = { ...nota, codigo_pagamento: escolhido.codigo };

    // Foto/PDF do boleto fica como documento da conta.
    let documentoArquivo = '';
    if (typeof body?.documento === 'string' && body.documento) {
      documentoArquivo = body.documento.startsWith('data:application/pdf')
        ? await salvarPdf(body.documento, 'conta-doc')
        : await salvarImagem(body.documento, 'conta-doc');
      nota = {
        ...nota,
        documento_arquivo: documentoArquivo,
        documento_nome: nomePdfSeguro(body.documento_nome || 'boleto'),
      };
    }

    try {
      const r = await criarContaDaNotaIA(db, nota, req.escopo ?? null, cnpj);
      if (documentoArquivo && !r.documentoAproveitado) {
        await apagarImagem(documentoArquivo);
      }
      responderJson(res, r.jaExistia ? 200 : 201, {
        ok: true,
        ja_existia: r.jaExistia,
        contas: r.contas,
        aviso_codigo: escolhido.aviso || '',
        reconhecido: {
          vencimento: nota.vencimento || '',
          duplicatas: nota.duplicatas || [],
          destinatario_cnpj: nota.destinatario_cnpj || '',
          destinatario_nome: nota.destinatario_nome || '',
          emitente_cnpj: nota.emitente_cnpj || '',
          codigo_pagamento: escolhido.codigo || '',
          codigo_origem: escolhido.origem || '',
          codigo_tipo: escolhido.tipo || '',
          classificacao: nota.classificacao || '',
        },
      });
    } catch (erro) {
      if (documentoArquivo) await apagarImagem(documentoArquivo).catch(() => {});
      throw erro;
    }
    return;
  }

  // Buscar código: anexa foto/PDF do boleto numa conta sem código.
  // QR decodificado no aparelho resolve sem IA; sem QR, a IA lê a linha
  // digitável/Pix impresso. Não sobrescreve código existente sem confirmar.
  const buscarCodigoMatch = caminho.match(/^\/api\/contas\/(\d+)\/codigo$/);
  if (buscarCodigoMatch && metodo === 'POST') {
    limitarAcao(req, limitadorIA, 'conta-buscar-codigo');
    const body = await lerJson(req);
    const contaId = Number(buscarCodigoMatch[1]);
    const existente = await obterConta(db, contaId, escopo);
    if (!existente) throw new HttpError(404, 'Conta não encontrada.');

    let escolhido = escolherCodigoPagamento({ qr: body?.codigo_qr || '', ia: '' });
    if (!escolhido.codigo) {
      const temDocumento =
        (typeof body?.imagem === 'string' && body.imagem) ||
        (typeof body?.texto_pdf === 'string' && body.texto_pdf.trim()) ||
        (Array.isArray(body?.imagens) && body.imagens.length);
      if (!temDocumento) {
        throw new HttpError(
          422,
          escolhido.aviso ||
            'Não achei QR Pix neste arquivo. Anexe a foto ou o PDF do boleto inteiro.'
        );
      }
      const resultado = await extrairNota(await configIA(db), {
        texto: body.texto_pdf,
        imagens: Array.isArray(body.imagens) ? body.imagens : body.imagem ? [body.imagem] : [],
      });
      escolhido = escolherCodigoPagamento({
        qr: body?.codigo_qr || '',
        ia: resultado.nota.codigo_pagamento || '',
      });
    }
    if (!escolhido.codigo) {
      throw new HttpError(
        422,
        escolhido.aviso ||
          'Não achei código de pagamento neste documento. Confira se é o boleto inteiro, com o QR ou a linha digitável visíveis.'
      );
    }
    try {
      const conta = await definirCodigoConta(db, contaId, escolhido.codigo, escopo, {
        sobrescrever: body?.sobrescrever === true,
      });
      responderJson(res, 200, {
        ok: true,
        conta,
        codigo_origem: escolhido.origem,
        aviso_codigo: escolhido.aviso || '',
      });
    } catch (erro) {
      if (erro?.codigo === 'codigo-existente') {
        throw new HttpError(409, erro.message, { conta: erro.conta });
      }
      if (erro?.codigo === 'codigo-invalido') throw new HttpError(422, erro.message);
      throw erro;
    }
    return;
  }

  // Registrar pagamento (parcial ou total) com comprovante opcional foto/PDF.
  const pagamentoMatch = caminho.match(/^\/api\/contas\/(\d+)\/pagamentos$/);
  if (pagamentoMatch && metodo === 'POST') {
    limitarAcao(req, limitadorAcoes, 'conta-pagamento');
    const body = await lerJson(req);
    const contaId = Number(pagamentoMatch[1]);
    let comprovanteArquivo = '';
    let comprovanteNome = '';
    if (typeof body?.comprovante === 'string' && body.comprovante) {
      if (body.comprovante.startsWith('data:application/pdf')) {
        comprovanteArquivo = await salvarPdf(body.comprovante, 'comprovante');
      } else {
        comprovanteArquivo = await salvarImagem(body.comprovante, 'comprovante');
      }
      comprovanteNome = nomePdfSeguro(body.comprovante_nome || 'comprovante');
    }
    try {
      const r = await registrarPagamento(db, contaId, { ...body, comprovante_arquivo: comprovanteArquivo, comprovante_nome: comprovanteNome }, escopo);
      if (!r) throw new HttpError(404, 'Conta não encontrada.');
      responderJson(res, 201, { ok: true, pagamento: r.pagamento, conta: r.conta });
    } catch (erro) {
      if (comprovanteArquivo) await apagarImagem(comprovanteArquivo);
      if (erro instanceof HttpError) throw erro;
      throw new HttpError(400, erro.message || 'Não foi possível registrar o pagamento.');
    }
    return;
  }

  const desfazerMatch = caminho.match(/^\/api\/contas\/(\d+)\/pagamentos\/(\d+)$/);
  if (desfazerMatch && metodo === 'DELETE') {
    limitarAcao(req, limitadorAcoes, 'conta-pagamento-desfazer');
    const r = await excluirPagamento(db, Number(desfazerMatch[1]), Number(desfazerMatch[2]), escopo);
    if (!r) throw new HttpError(404, 'Pagamento não encontrado.');
    if (r.comprovante_arquivo) await apagarImagem(r.comprovante_arquivo);
    responderJson(res, 200, { ok: true, conta: r.conta });
    return;
  }

  const contaMatch = caminho.match(/^\/api\/contas\/(\d+)$/);
  if (contaMatch) {
    const id = Number(contaMatch[1]);
    const existente = await obterConta(db, id, escopo);
    if (!existente) throw new HttpError(404, 'Conta não encontrada.');

    if (metodo === 'GET') {
      responderJson(res, 200, { conta: existente });
      return;
    }
    if (metodo === 'PATCH') {
      limitarAcao(req, limitadorAcoes, 'conta-status');
      const body = await lerJson(req, 8 * 1024);
      const conta = await atualizarConta(db, id, body, escopo);
      responderJson(res, 200, { conta });
      return;
    }
    if (metodo === 'PUT') {
      limitarAcao(req, limitadorAcoes, 'conta-editar');
      const body = await lerJson(req, 16 * 1024);
      const conta = await atualizarConta(db, id, body, escopo);
      responderJson(res, 200, { conta });
      return;
    }
    if (metodo === 'DELETE') {
      limitarAcao(req, limitadorAcoes, 'conta-apagar');
      const exclusao = await excluirConta(db, id, escopo);
      for (const arquivo of exclusao.comprovantes || []) await apagarImagem(arquivo);
      responderJson(res, 200, { ok: true });
      return;
    }
  }

  // ---- Caixa manual: abertura, lançamentos e fechamento ----
  if (caminho === '/api/caixa' && metodo === 'GET') {
    if (req.admin && !url.searchParams.get('empresa_id')) {
      responderJson(res, 200, {
        admin: true,
        empresa_id: null,
        empresas: await listarEmpresas(db),
        aberto: null,
        historico: [],
        hoje: hojeBrasilISO(),
      });
      return;
    }
    const empresa = await empresaDoCaixa(req, req.admin ? url.searchParams.get('empresa_id') : req.empresaId);
    const abertoBase = await caixaAberto(db, empresa.id);
    const aberto = abertoBase ? await resumoCaixa(db, abertoBase) : null;
    const dadosEmpresa = await obterEmpresa(db, empresa.id);
    responderJson(res, 200, {
      admin: Boolean(req.admin),
      empresa_id: empresa.id,
      empresa_nome: dadosEmpresa?.nome || '',
      hoje: hojeBrasilISO(),
      aberto,
      historico: await listarCaixas(db, empresa.id, 40),
      empresas: req.admin ? await listarEmpresas(db) : [],
    });
    return;
  }

  if (caminho === '/api/caixa/abrir' && metodo === 'POST') {
    limitarAcao(req, limitadorAcoes, 'caixa-abrir');
    const body = await lerJson(req, 16 * 1024);
    const empresa = await empresaDoCaixa(req, body?.empresa_id);
    const r = await abrirCaixa(db, empresa.id, body, empresa.por);
    responderJson(res, r.jaAberto ? 200 : 201, {
      ok: true,
      ja_aberto: r.jaAberto,
      caixa: await resumoCaixa(db, r.caixa),
    });
    return;
  }

  if (caminho === '/api/caixa/lancamentos' && metodo === 'POST') {
    limitarAcao(req, limitadorAcoes, 'caixa-lancamento');
    const body = await lerJson(req, 16 * 1024);
    const empresa = await empresaDoCaixa(req, body?.empresa_id);
    const aberto = body?.caixa_id
      ? await obterCaixa(db, empresa.id, Number(body.caixa_id))
      : await caixaAberto(db, empresa.id);
    if (!aberto) throw new HttpError(404, 'Abra o caixa antes de lançar.');
    let lancamento;
    try {
      lancamento = await adicionarLancamento(db, empresa.id, aberto.id, body);
    } catch (erro) {
      throw new HttpError(400, erro.message);
    }
    if (!lancamento) throw new HttpError(404, 'Caixa não encontrado.');
    responderJson(res, 201, { ok: true, lancamento });
    return;
  }

  const lancamentoMatch = caminho.match(/^\/api\/caixa\/lancamentos\/(\d+)$/);
  if (lancamentoMatch && metodo === 'DELETE') {
    limitarAcao(req, limitadorAcoes, 'caixa-lancamento-apagar');
    const empresa = await empresaDoCaixa(req, url.searchParams.get('empresa_id'));
    const caixaId = Number(url.searchParams.get('caixa_id'));
    const ok = await excluirLancamento(db, empresa.id, caixaId, Number(lancamentoMatch[1]));
    responderJson(res, 200, { ok });
    return;
  }

  if (caminho === '/api/caixa/fechar' && metodo === 'POST') {
    limitarAcao(req, limitadorAcoes, 'caixa-fechar');
    const body = await lerJson(req);
    const empresa = await empresaDoCaixa(req, body?.empresa_id);
    const aberto = body?.caixa_id
      ? await obterCaixa(db, empresa.id, Number(body.caixa_id))
      : await caixaAberto(db, empresa.id);
    if (!aberto) throw new HttpError(404, 'Nenhum caixa aberto para fechar.');
    if (aberto.status !== 'aberto') throw new HttpError(409, 'O caixa já foi fechado.');
    let fotoFechamento = '';
    if (typeof body?.foto_fechamento === 'string' && body.foto_fechamento) {
      fotoFechamento = await salvarImagem(body.foto_fechamento, 'caixa');
    }
    let caixa;
    try {
      caixa = await fecharCaixa(
        db,
        empresa.id,
        aberto.id,
        { ...body, foto_fechamento: fotoFechamento },
        empresa.por
      );
    } catch (erro) {
      if (fotoFechamento) await apagarImagem(fotoFechamento).catch(() => {});
      throw new HttpError(400, erro.message);
    }
    if (!caixa) {
      if (fotoFechamento) await apagarImagem(fotoFechamento).catch(() => {});
      throw new HttpError(409, 'O caixa já foi fechado.');
    }
    responderJson(res, 200, { ok: true, caixa: await resumoCaixa(db, caixa) });
    return;
  }

  const caixaMatch = caminho.match(/^\/api\/caixa\/(\d+)$/);
  if (caixaMatch && metodo === 'DELETE') {
    limitarAcao(req, limitadorAcoes, 'caixa-excluir');
    const empresa = await empresaDoCaixa(req, req.admin ? url.searchParams.get('empresa_id') : req.empresaId);
    const exclusao = await excluirCaixa(db, empresa.id, Number(caixaMatch[1]));
    if (!exclusao.ok) throw new HttpError(404, 'Caixa não encontrado.');
    if (exclusao.foto) await apagarImagem(exclusao.foto).catch(() => {});
    responderJson(res, 200, { ok: true });
    return;
  }

  if (caixaMatch && metodo === 'GET') {
    const empresa = await empresaDoCaixa(req, req.admin ? url.searchParams.get('empresa_id') : req.empresaId);
    const caixa = await obterCaixa(db, empresa.id, Number(caixaMatch[1]));
    if (!caixa) throw new HttpError(404, 'Caixa não encontrado.');
    responderJson(res, 200, { caixa: await resumoCaixa(db, caixa) });
    return;
  }

  if (caminho === '/api/relatorios' && metodo === 'GET') {
    responderJson(res, 200, await relatorio(db, filtrosDaUrl(url), escopo));
    return;
  }

  // Relatorio para o escritorio de contabilidade. Empresa: so a propria.
  // Admin: pode escolher a empresa; sem escolha, considera todas.
  if (caminho === '/api/relatorios/contabil' && metodo === 'GET') {
    limitarAcao(req, limitadorAcoes, 'relatorio-contabil');
    const filtros = filtrosDaUrl(url);
    let empresaRelatorio = escopo;
    if (req.admin) {
      const escolhida = Number(url.searchParams.get('empresa_id'));
      if (Number.isFinite(escolhida) && escolhida > 0) {
        const empresa = await obterEmpresa(db, escolhida);
        if (!empresa) throw new HttpError(404, 'Empresa não encontrada.');
        empresaRelatorio = escolhida;
      }
    }
    const empresa = empresaRelatorio ? await obterEmpresa(db, empresaRelatorio) : null;
    const dados = await relatorioContabil(db, filtros, empresaRelatorio);
    responderJson(res, 200, {
      ...dados,
      empresa: {
        id: empresaRelatorio ?? null,
        nome: empresa?.nome || '',
        cnpj: String(empresa?.cnpj || '').replace(/\D/g, ''),
      },
      filtros,
    });
    return;
  }

  if (caminho === '/api/estatisticas' && metodo === 'GET') {
    responderJson(res, 200, await estatisticas(db, new Date(), escopo));
    return;
  }

  if (caminho === '/api/notas' && metodo === 'GET') {
    const filtros = filtrosDaUrl(url);
    const limite = url.searchParams.get('limite') || 100;
    const offset = url.searchParams.get('offset') || 0;
    responderJson(res, 200, await listarNotas(db, filtros, limite, offset, escopo));
    return;
  }

  if (caminho === '/api/notas' && metodo === 'POST') {
    limitarAcao(req, limitadorAcoes, 'nota-nova');
    const body = await lerJson(req);
    if (typeof body.foto !== 'string' || !body.foto) {
      throw new HttpError(400, 'Anexe a foto ou o PDF da nota.');
    }

    const previa = normalizarNota(body);
    if (previa.chave_acesso) {
      const duplicada = await buscarPorChave(db, previa.chave_acesso, 0, escopo);
      if (duplicada) {
        throw new HttpError(409, 'Esta nota já está cadastrada.', { id: duplicada.id });
      }
    }

    const arquivos = await salvarParDeImagens(body.foto, body.thumb);
    if (typeof body.pdf === 'string' && body.pdf) {
      try {
        arquivos.pdf = await salvarPdf(body.pdf);
        arquivos.pdf_nome = nomePdfSeguro(body.pdf_nome);
        arquivos.pdf_paginas = Math.min(Math.max(Number(body.pdf_paginas) || 0, 0), 10000);
        arquivos.pdf_tamanho = Math.min(Math.max(Number(body.pdf_tamanho) || 0, 0), PDF_MAX_BYTES);
      } catch (erro) {
        await apagarImagem(arquivos.foto);
        if (arquivos.thumb !== arquivos.foto) await apagarImagem(arquivos.thumb);
        throw erro;
      }
    }
    try {
      const nota = await criarNota(db, dadosNota(body), arquivos, req.empresaId ?? null);
      responderJson(res, 201, { nota });
    } catch (erro) {
      await apagarImagem(arquivos.foto);
      if (arquivos.thumb !== arquivos.foto) await apagarImagem(arquivos.thumb);
      if (arquivos.pdf) await apagarImagem(arquivos.pdf);
      if (erro?.code === '23505' || String(erro?.message || '').includes('UNIQUE')) {
        throw new HttpError(409, 'Esta nota já está cadastrada.');
      }
      throw erro;
    }
    return;
  }

  const notaMatch = caminho.match(/^\/api\/notas\/(\d+)$/);
  if (notaMatch) {
    const id = Number(notaMatch[1]);
    const existente = await obterNota(db, id, escopo);
    if (!existente) throw new HttpError(404, 'Nota não encontrada.');

    if (metodo === 'GET') {
      responderJson(res, 200, { nota: existente });
      return;
    }

    if (metodo === 'PUT') {
      const body = await lerJson(req);
      const previa = normalizarNota(body);
      if (previa.chave_acesso) {
        const duplicada = await buscarPorChave(db, previa.chave_acesso, id, escopo);
        if (duplicada) {
          throw new HttpError(409, 'A chave desta nota já pertence a outra nota.', {
            id: duplicada.id,
          });
        }
      }

      let arquivos = null;
      if (typeof body.foto === 'string' && body.foto) {
        arquivos = await salvarParDeImagens(body.foto, body.thumb);
      }
      const temPdfNovo = typeof body.pdf === 'string' && body.pdf;
      if (temPdfNovo) {
        arquivos = arquivos || {};
        try {
          arquivos.pdf = await salvarPdf(body.pdf);
        } catch (erro) {
          if (arquivos.foto) {
            await apagarImagem(arquivos.foto);
            if (arquivos.thumb !== arquivos.foto) await apagarImagem(arquivos.thumb);
          }
          throw erro;
        }
        arquivos.pdf_nome = nomePdfSeguro(body.pdf_nome);
        arquivos.pdf_paginas = Math.min(Math.max(Number(body.pdf_paginas) || 0, 0), 10000);
        arquivos.pdf_tamanho = Math.min(Math.max(Number(body.pdf_tamanho) || 0, 0), PDF_MAX_BYTES);
      } else if (body.remover_pdf === true || (arquivos?.foto && existente.pdf_url)) {
        // Remover explícito, ou trocou o anexo por foto: o PDF antigo sai.
        arquivos = { ...(arquivos || {}), pdf: '', pdf_nome: '', pdf_paginas: 0, pdf_tamanho: 0 };
      }

      try {
        const nota = await atualizarNota(db, id, dadosNota(body), arquivos, escopo);
        if (arquivos?.foto) {
          if (existente.foto_url && arquivos.foto !== existente.foto_url.split('/').pop()) {
            await apagarImagem(existente.foto_url.split('/').pop());
          }
          if (
            existente.thumb_url &&
            arquivos.thumb !== existente.thumb_url.split('/').pop() &&
            existente.thumb_url !== existente.foto_url
          ) {
            await apagarImagem(existente.thumb_url.split('/').pop());
          }
        }
        if (arquivos && 'pdf' in arquivos && existente.pdf_url) {
          const pdfAntigo = existente.pdf_url.split('/').pop();
          if (pdfAntigo && pdfAntigo !== arquivos.pdf) await apagarImagem(pdfAntigo);
        }
        responderJson(res, 200, { nota });
      } catch (erro) {
        if (arquivos?.foto) {
          await apagarImagem(arquivos.foto);
          if (arquivos.thumb !== arquivos.foto) await apagarImagem(arquivos.thumb);
        }
        if (arquivos?.pdf) await apagarImagem(arquivos.pdf);
        throw erro;
      }
      return;
    }

    if (metodo === 'PATCH') {
      const body = await lerJson(req);
      if (typeof body.conferida !== 'boolean') {
        throw new HttpError(400, 'Informe se a nota foi conferida.');
      }
      const nota = await definirConferida(db, id, body.conferida, escopo);
      responderJson(res, 200, { nota });
      return;
    }

    if (metodo === 'DELETE') {
      const arquivos = await excluirNota(db, id, escopo);
      if (arquivos) {
        await apagarImagem(arquivos.foto);
        if (arquivos.thumb !== arquivos.foto) await apagarImagem(arquivos.thumb);
        if (arquivos.pdf) await apagarImagem(arquivos.pdf);
      }
      responderJson(res, 200, { ok: true });
      return;
    }
  }

  if (caminho === '/api/config' && metodo === 'GET') {
    responderJson(res, 200, {
      ai: configPublica(await configIA(db)),
      presets: PRESETS,
      data_dir: ROTULO_DADOS,
      versao: VERSAO,
    });
    return;
  }

  if (caminho === '/api/config' && metodo === 'PUT') {
    if (!req.admin) {
      throw new HttpError(403, 'Apenas o administrador pode alterar a configuração de IA.');
    }
    const body = await lerJson(req);
    const base = String(body.base_url || '').trim();
    if (base && !/^https?:\/\//i.test(base)) {
      throw new HttpError(400, 'O endereço da IA deve começar com http:// ou https://.');
    }

    const pares = {
      ai_base_url: base,
      ai_model: String(body.model || '').trim().slice(0, 200),
      ai_provider: String(body.provider || '').trim().slice(0, 40),
    };

    if (body.clear_key === true) {
      await apagarConfig(db, 'ai_api_key');
    } else if (typeof body.api_key === 'string' && body.api_key.trim()) {
      pares.ai_api_key = body.api_key.trim().slice(0, 500);
    }

    await gravarConfig(db, pares);
    responderJson(res, 200, {
      ai: configPublica(await configIA(db)),
      data_dir: ROTULO_DADOS,
      versao: VERSAO,
    });
    return;
  }

  if (caminho === '/api/ia/testar' && metodo === 'POST') {
    limitarAcao(req, limitadorIA, 'ia-testar');
    const resultado = await testarConexao(await configIA(db));
    responderJson(res, 200, resultado);
    return;
  }

  if (caminho === '/api/ia/extrair' && metodo === 'POST') {
    limitarAcao(req, limitadorIA, 'ia-extrair');
    const body = await lerJson(req);
    try {
      const resultado = await extrairNota(await configIA(db), {
        texto: body.texto_pdf,
        imagens: Array.isArray(body.imagens) ? body.imagens : body.imagem ? [body.imagem] : [],
      });
      const escolhido = escolherCodigoPagamento({
        qr: body.codigo_qr || '',
        ia: resultado.nota.codigo_pagamento || '',
      });
      resultado.nota = { ...resultado.nota, codigo_pagamento: escolhido.codigo };
      responderJson(res, 200, {
        ok: true,
        ...resultado,
        codigo_origem: escolhido.origem,
        aviso_codigo: escolhido.aviso || '',
      });
    } catch (erro) {
      if (erro instanceof HttpError) throw erro;
      const status = Number(erro?.status) || 502;
      responderJson(res, status >= 400 && status < 600 ? status : 502, {
        ok: false,
        erro: erro?.message || 'Nao foi possivel analisar a nota.',
        codigo: erro?.codigo || 'ia',
      });
    }
    return;
  }

  if (caminho === '/api/ia/fechamento' && metodo === 'POST') {
    limitarAcao(req, limitadorIA, 'ia-fechamento');
    const body = await lerJson(req);
    try {
      const resultado = await extrairFechamento(await configIA(db), body.imagem);
      responderJson(res, 200, { ok: true, ...resultado });
    } catch (erro) {
      if (erro instanceof HttpError) throw erro;
      const status = Number(erro?.status) || 502;
      responderJson(res, status >= 400 && status < 600 ? status : 502, {
        ok: false,
        erro: erro?.message || 'Não foi possível ler o fechamento.',
        codigo: erro?.codigo || 'ia',
      });
    }
    return;
  }

  if (caminho === '/api/exportar.csv' && metodo === 'GET') {
    const notas = await todasNotas(db, filtrosDaUrl(url), escopo);
    const csv = gerarCsv(notas);
    const nome = `notas-${new Date().toISOString().slice(0, 10)}.csv`;
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${nome}"`,
      'Content-Length': Buffer.byteLength(csv),
      'Cache-Control': 'no-store',
    });
    res.end(csv);
    return;
  }

  throw new HttpError(404, 'Rota não encontrada.');
}

const servidor = http.createServer(async (req, res) => {
  try {
    cabecalhosSeguranca(res, requisicaoSegura(req));
    await rotear(req, res);
  } catch (erro) {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    if (erro instanceof HttpError) {
      responderJson(res, erro.status, { erro: erro.message, ...erro.extra });
      return;
    }
    console.error('[erro]', erro?.message || erro);
    responderJson(res, 500, { erro: 'Erro interno no servidor.' });
  }
});

function enderecosRede() {
  const lista = [];
  for (const [nome, interfaces] of Object.entries(os.networkInterfaces())) {
    for (const item of interfaces || []) {
      if (item.family !== 'IPv4' || item.internal) continue;
      // Só endereços de rede local de verdade (Wi-Fi/Ethernet), sem VPN ou link-local.
      if (!/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(item.address)) continue;
      lista.push({ ip: item.address, interface: nome });
    }
  }
  const peso = (nome) => (/wi-?fi|wlan|ethernet/i.test(nome) ? 0 : 1);
  return lista.sort((a, b) => peso(a.interface) - peso(b.interface));
}

servidor.on('error', (erro) => {
  if (erro?.code === 'EADDRINUSE') {
    console.error(`\nA porta ${PORTA} já está em uso. Feche o outro programa ou use outra porta:`);
    console.error(`  set PORT=3211 && node server.mjs\n`);
  } else {
    console.error(erro);
  }
  process.exit(1);
});

servidor.listen(PORTA, HOST, async () => {
  const local = `http://localhost:${PORTA}`;
  console.log('\nNotaFacil iniciado.');
  console.log(`  Neste computador: ${local}`);
  if (HOST === '0.0.0.0') {
    const redes = enderecosRede();
    for (const rede of redes) {
      console.log(`  No celular (mesmo Wi-Fi): http://${rede.ip}:${PORTA}`);
    }
    if (redes.length) {
      console.log('  Dica: o endereço pode mudar quando o Wi-Fi reconectar. Confira sempre aqui.');
      console.log('  No celular, digite o endereço completo começando com http://');
    } else {
      console.log('  Nenhum endereço de rede local encontrado. Confira se o Wi-Fi está conectado.');
    }
  }
  console.log(`  Dados: ${ROTULO_DADOS}`);
  console.log(
    (await temSenha(db))
      ? '  Senha de acesso: ativa'
      : `  Primeiro acesso: defina a senha em ${local}/entrar`
  );
  console.log('');

  if (process.argv.includes('--open')) {
    const comando =
      process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', local]]
        : process.platform === 'darwin'
          ? ['open', [local]]
          : ['xdg-open', [local]];
    try {
      spawn(comando[0], comando[1], { detached: true, stdio: 'ignore' }).unref();
    } catch {
      // se nao conseguir abrir, o endereco ja foi mostrado no terminal
    }
  }
});

function encerrar() {
  db.fechar().catch(() => {});
  process.exit(0);
}

process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);
