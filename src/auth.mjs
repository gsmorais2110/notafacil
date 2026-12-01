// Senha de acesso e sessões assinadas, sem dependências externas.
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { gravarConfig, lerConfig } from './db.mjs';

export const COOKIE_SESSAO = 'notafacil_sessao';

const DIAS_SESSAO = 30;
const MIN_SENHA = 8;
const MAX_SENHA = 200;
const JANELA_TENTATIVAS = 10 * 60 * 1000;
const MAX_TENTATIVAS = 10;

// Cache curto do estado da empresa (ativo + versão da senha). Uma empresa só
// pode continuar usando a sessão se ainda existir, estiver ativa e se a senha
// não tiver sido trocada depois do login.
const TTL_EMPRESA = 60 * 1000;
const cacheEmpresas = new Map();

export function limparCacheEmpresas(id = null) {
  if (id === null || id === undefined) cacheEmpresas.clear();
  else cacheEmpresas.delete(Number(id));
}

function impressaoSenha(senhaGuardada) {
  return createHash('sha256').update(String(senhaGuardada ?? '')).digest('hex').slice(0, 16);
}

async function estadoEmpresa(db, id) {
  const agora = Date.now();
  const guardado = cacheEmpresas.get(id);
  if (guardado && guardado.expiraEm > agora) return guardado.estado;

  const { rows } = await db.consultar(
    'SELECT ativo, senha FROM notafacil_empresas WHERE id = $1',
    [id]
  );
  const linha = rows[0];
  const estado = linha
    ? { ativo: Boolean(linha.ativo), versao: impressaoSenha(linha.senha) }
    : null;

  cacheEmpresas.set(id, { estado, expiraEm: agora + TTL_EMPRESA });
  return estado;
}

export async function temSenha(db) {
  const cfg = await lerConfig(db);
  return Boolean(cfg.auth_senha);
}

function hashSenha(senha, salt = randomBytes(16).toString('hex')) {
  const hash = scryptSync(senha, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export async function definirSenha(db, senha) {
  const texto = String(senha ?? '');
  if (texto.length < MIN_SENHA) {
    throw new Error(`A senha precisa ter pelo menos ${MIN_SENHA} caracteres.`);
  }
  if (texto.length > MAX_SENHA) {
    throw new Error('A senha é muito longa.');
  }
  // Rotacionar o segredo invalida todas as sessões antigas.
  await gravarConfig(db, {
    auth_senha: hashSenha(texto),
    auth_segredo: randomBytes(32).toString('hex'),
  });
}

export async function conferirSenha(db, senha) {
  const guardado = (await lerConfig(db)).auth_senha;
  if (!guardado) return false;
  const [algoritmo, salt, hash] = String(guardado).split('$');
  if (algoritmo !== 'scrypt' || !salt || !hash) return false;
  const esperado = Buffer.from(hash, 'hex');
  const calculado = scryptSync(String(senha ?? ''), salt, esperado.length);
  return esperado.length === calculado.length && timingSafeEqual(esperado, calculado);
}

async function segredo(db) {
  const atual = (await lerConfig(db)).auth_segredo;
  if (atual) return atual;
  const novo = randomBytes(32).toString('hex');
  await gravarConfig(db, { auth_segredo: novo });
  return novo;
}

function base64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}

function assinar(segredoValor, dado) {
  return createHmac('sha256', segredoValor).update(dado).digest('hex');
}

// identidade: { role: 'admin' } ou { role: 'empresa', id }
export async function criarToken(db, identidade = { role: 'admin', id: null }) {
  const seg = await segredo(db);
  const expira = Date.now() + DIAS_SESSAO * 24 * 60 * 60 * 1000;

  let versao = null;
  if (identidade.role === 'empresa') {
    const estado = await estadoEmpresa(db, Number(identidade.id));
    if (!estado || !estado.ativo) throw new Error('Empresa inativa.');
    versao = estado.versao;
  }

  const payload = base64url({
    role: identidade.role === 'empresa' ? 'empresa' : 'admin',
    id: identidade.role === 'empresa' ? Number(identidade.id) : null,
    v: versao,
    exp: expira,
  });
  const assinatura = assinar(seg, payload);
  return {
    token: `${payload}.${assinatura}`,
    maxAge: DIAS_SESSAO * 24 * 60 * 60,
  };
}

// Devolve { role, id } ou false.
export async function tokenValido(db, token) {
  if (!token || typeof token !== 'string') return false;
  const partes = token.split('.');
  if (partes.length !== 2) return false;
  const [dado, assinatura] = partes;
  const seg = await segredo(db);
  const esperada = assinar(seg, dado);
  if (assinatura.length !== esperada.length) return false;
  if (!timingSafeEqual(Buffer.from(assinatura), Buffer.from(esperada))) return false;

  // Formato antigo (admin): "<expiraNum>.<sig>"
  if (/^\d+$/.test(dado)) {
    const expira = Number(dado);
    if (!Number.isFinite(expira) || expira < Date.now()) return false;
    return { role: 'admin', id: null };
  }

  // Formato novo: base64url(JSON).<sig>
  try {
    const payload = JSON.parse(Buffer.from(dado, 'base64url').toString('utf8'));
    if (!Number.isFinite(payload.exp) || payload.exp < Date.now()) return false;
    if (payload.role === 'empresa') {
      const id = Number(payload.id);
      if (!Number.isFinite(id)) return false;
      const estado = await estadoEmpresa(db, id);
      // Empresa excluída/desativada ou senha trocada derrubam a sessão.
      if (!estado || !estado.ativo) return false;
      if (!payload.v || payload.v !== estado.versao) return false;
      return { role: 'empresa', id };
    }
    return { role: 'admin', id: null };
  } catch {
    return false;
  }
}

export function lerCookie(req, nome) {
  const cabecalho = req.headers?.cookie;
  if (!cabecalho) return null;
  for (const parte of String(cabecalho).split(';')) {
    const [chave, ...resto] = parte.trim().split('=');
    if (chave !== nome) continue;
    try {
      return decodeURIComponent(resto.join('='));
    } catch {
      return null;
    }
  }
  return null;
}

export function requisicaoSegura(req) {
  if (req.socket?.encrypted) return true;
  const encaminhado = String(req.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return encaminhado === 'https';
}

function atributosCookie(seguro) {
  return `Path=/; HttpOnly; SameSite=Strict${seguro ? '; Secure' : ''}`;
}

export function cookieSessao(token, maxAge, seguro) {
  return `${COOKIE_SESSAO}=${encodeURIComponent(token)}; ${atributosCookie(seguro)}; Max-Age=${maxAge}`;
}

export function cookieLimpar(seguro) {
  return `${COOKIE_SESSAO}=; ${atributosCookie(seguro)}; Max-Age=0`;
}

export function criarLimitador({
  janelaMs = JANELA_TENTATIVAS,
  maximo = MAX_TENTATIVAS,
} = {}) {
  const tentativas = new Map();

  function limpar() {
    const agora = Date.now();
    for (const [chave, dados] of tentativas) {
      if (agora - dados.desde > janelaMs) tentativas.delete(chave);
    }
  }

  return {
    bloqueado(chave) {
      limpar();
      const dados = tentativas.get(chave);
      return Boolean(dados && dados.qtd >= maximo);
    },
    falhou(chave) {
      limpar();
      const agora = Date.now();
      const dados = tentativas.get(chave);
      if (!dados || agora - dados.desde > janelaMs) {
        tentativas.set(chave, { qtd: 1, desde: agora });
      } else {
        dados.qtd += 1;
      }
    },
    acertou(chave) {
      tentativas.delete(chave);
    },
  };
}
