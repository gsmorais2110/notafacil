import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import pg from 'pg';
import { montarBusca, normalizarBusca, normalizarNota } from './normalizar.mjs';
import { assinarImagens } from './storage.mjs';

const { Pool } = pg;

function agoraISO() {
  return new Date().toISOString();
}

function jsonSeguro(texto, padrao) {
  try {
    const valor = typeof texto === 'string' ? JSON.parse(texto) : texto;
    return valor ?? padrao;
  } catch {
    return padrao;
  }
}

function numero(valor) {
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
}

function notaDaLinha(linha, completa = true, assinadas = null) {
  if (!linha) return null;

  const endereco = (arquivo) => {
    if (!arquivo) return '';
    const assinada = assinadas && assinadas.get(arquivo);
    return assinada || `/fotos/${encodeURIComponent(arquivo)}`;
  };

  const fotoUrl = endereco(linha.foto_arquivo);
  const thumbUrl = endereco(linha.thumb_arquivo) || fotoUrl;

  const nota = {
    id: numero(linha.id),
    tipo_documento: linha.tipo_documento,
    emitente_nome: linha.emitente_nome,
    emitente_cnpj: linha.emitente_cnpj,
    numero: linha.numero,
    serie: linha.serie,
    chave_acesso: linha.chave_acesso,
    data_emissao: linha.data_emissao,
    valor_total: numero(linha.valor_total),
    tributos_total: numero(linha.tributos_total),
    forma_pagamento: linha.forma_pagamento,
    categoria: linha.categoria,
    observacoes: linha.observacoes,
    foto_url: fotoUrl,
    thumb_url: thumbUrl,
    conferida: Boolean(linha.conferida),
    criado_em: linha.criado_em,
    atualizado_em: linha.atualizado_em,
  };

  if (!completa) {
    const itens = jsonSeguro(linha.itens_json, []);
    nota.qtd_itens = itens.length;
    nota.itens_resumo = itens.slice(0, 3).map((item) => item.descricao);
    return nota;
  }

  nota.itens = jsonSeguro(linha.itens_json, []);
  nota.tributos = jsonSeguro(linha.tributos_json, {
    icms: 0,
    ipi: 0,
    pis: 0,
    cofins: 0,
    iss: 0,
    total: 0,
  });
  nota.alertas = jsonSeguro(linha.alertas_json, []);
  return nota;
}

const ESQUEMA = `
  CREATE TABLE IF NOT EXISTS notafacil_notas (
    id SERIAL PRIMARY KEY,
    tipo_documento TEXT NOT NULL DEFAULT '',
    emitente_nome TEXT NOT NULL DEFAULT '',
    emitente_cnpj TEXT NOT NULL DEFAULT '',
    numero TEXT NOT NULL DEFAULT '',
    serie TEXT NOT NULL DEFAULT '',
    chave_acesso TEXT NOT NULL DEFAULT '',
    data_emissao TEXT NOT NULL,
    valor_total DOUBLE PRECISION NOT NULL DEFAULT 0,
    tributos_total DOUBLE PRECISION NOT NULL DEFAULT 0,
    forma_pagamento TEXT NOT NULL DEFAULT '',
    categoria TEXT NOT NULL DEFAULT '',
    observacoes TEXT NOT NULL DEFAULT '',
    itens_json TEXT NOT NULL DEFAULT '[]',
    tributos_json TEXT NOT NULL DEFAULT '{}',
    alertas_json TEXT NOT NULL DEFAULT '[]',
    foto_arquivo TEXT NOT NULL DEFAULT '',
    thumb_arquivo TEXT NOT NULL DEFAULT '',
    conferida BOOLEAN NOT NULL DEFAULT FALSE,
    busca TEXT NOT NULL DEFAULT '',
    criado_em TEXT NOT NULL,
    atualizado_em TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notafacil_config (
    chave TEXT PRIMARY KEY,
    valor TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notafacil_empresas (
    id SERIAL PRIMARY KEY,
    nome TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    cnpj TEXT NOT NULL DEFAULT '',
    senha TEXT NOT NULL DEFAULT '',
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TEXT NOT NULL,
    atualizado_em TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_notas_data ON notafacil_notas (data_emissao DESC);
  CREATE INDEX IF NOT EXISTS idx_notas_categoria ON notafacil_notas (categoria);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_empresas_email
    ON notafacil_empresas (lower(email)) WHERE email <> '';
`;

// Ajustes pós-criação (funcionam tanto em base nova quanto já existente).
const MIGRACOES = `
  ALTER TABLE notafacil_notas ADD COLUMN IF NOT EXISTS empresa_id INTEGER;

  CREATE INDEX IF NOT EXISTS idx_notas_empresa ON notafacil_notas (empresa_id);

  DROP INDEX IF EXISTS idx_notas_chave;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_notas_chave
    ON notafacil_notas (COALESCE(empresa_id, 0), chave_acesso) WHERE chave_acesso <> '';
`;

export function stringConexao() {
  return (
    process.env.DATABASE_URL ||
    process.env.SUPABASE_DB_URL ||
    process.env.POSTGRES_URL ||
    ''
  ).trim();
}

export async function abrirBanco() {
  const connectionString = stringConexao();
  if (!connectionString) {
    throw new Error(
      'Banco não configurado. Defina DATABASE_URL no arquivo .env com a conexão do Supabase.'
    );
  }

  const pool = new Pool({
    connectionString,
    ssl: /localhost|127\.0\.0\.1/.test(connectionString)
      ? false
      : { rejectUnauthorized: false },
    max: Number(process.env.PG_POOL_MAX || 5),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  });

  pool.on('error', (erro) => {
    console.error('[banco] conexão ociosa falhou:', erro.message);
  });

  // A nuvem pode demorar alguns segundos para responder na primeira conexão.
  let ultimoErro = null;
  for (let tentativa = 1; tentativa <= 3; tentativa += 1) {
    try {
      await pool.query('SELECT 1');
      ultimoErro = null;
      break;
    } catch (erro) {
      ultimoErro = erro;
      if (tentativa < 3) {
        await new Promise((ok) => setTimeout(ok, 2000));
      }
    }
  }
  if (ultimoErro) {
    await pool.end().catch(() => {});
    throw new Error(
      `Não foi possível conectar ao Supabase: ${ultimoErro.message}. Confira a DATABASE_URL no .env e se o projeto está ativo.`
    );
  }

  await pool.query(ESQUEMA);
  await pool.query(MIGRACOES);

  return {
    consultar: (texto, params) => pool.query(texto, params),
    fechar: () => pool.end(),
  };
}

export async function criarNota(db, entrada, arquivos = {}, empresaId = null) {
  const nota = normalizarNota(entrada, { origem: entrada?.origem });
  const agora = agoraISO();
  const busca = montarBusca(nota);
  const tributosTotal = nota.tributos.total || 0;

  const { rows } = await db.consultar(
    `INSERT INTO notafacil_notas (
      tipo_documento, emitente_nome, emitente_cnpj, numero, serie, chave_acesso,
      data_emissao, valor_total, tributos_total, forma_pagamento, categoria,
      observacoes, itens_json, tributos_json, alertas_json, foto_arquivo,
      thumb_arquivo, conferida, busca, criado_em, atualizado_em, empresa_id
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
    RETURNING id`,
    [
      nota.tipo_documento,
      nota.emitente_nome,
      nota.emitente_cnpj,
      nota.numero,
      nota.serie,
      nota.chave_acesso,
      nota.data_emissao,
      nota.valor_total,
      tributosTotal,
      nota.forma_pagamento,
      nota.categoria,
      nota.observacoes,
      JSON.stringify(nota.itens),
      JSON.stringify(nota.tributos),
      JSON.stringify(nota.alertas),
      arquivos.foto || '',
      arquivos.thumb || arquivos.foto || '',
      Boolean(nota.conferida),
      busca,
      agora,
      agora,
      empresaId ?? null,
    ]
  );

  return obterNota(db, rows[0].id);
}

function filtroEmpresa(condicoes, params, empresaId) {
  // empresaId null = admin (sem filtro). number = escopo da empresa.
  if (empresaId === null || empresaId === undefined) return;
  params.push(empresaId);
  condicoes.push(`empresa_id = $${params.length}`);
}

export async function obterNota(db, id, empresaId = null) {
  const condicoes = ['id = $1'];
  const params = [id];
  filtroEmpresa(condicoes, params, empresaId);
  const { rows } = await db.consultar(
    `SELECT * FROM notafacil_notas WHERE ${condicoes.join(' AND ')}`,
    params
  );
  if (!rows[0]) return null;
  const [nota] = await montarNotas(rows, true);
  return nota;
}

export async function atualizarNota(db, id, entrada, arquivos = null, empresaId = null) {
  const condicoes = ['id = $1'];
  const params = [id];
  filtroEmpresa(condicoes, params, empresaId);
  const { rows: existentes } = await db.consultar(
    `SELECT * FROM notafacil_notas WHERE ${condicoes.join(' AND ')}`,
    params
  );
  const existente = existentes[0];
  if (!existente) return null;

  const nota = normalizarNota(entrada, { origem: entrada?.origem });
  const busca = montarBusca(nota);
  const tributosTotal = nota.tributos.total || 0;
  const foto = arquivos ? arquivos.foto : existente.foto_arquivo;
  const thumb = arquivos ? arquivos.thumb || arquivos.foto : existente.thumb_arquivo;

  await db.consultar(
    `UPDATE notafacil_notas SET
      tipo_documento = $1, emitente_nome = $2, emitente_cnpj = $3, numero = $4,
      serie = $5, chave_acesso = $6, data_emissao = $7, valor_total = $8,
      tributos_total = $9, forma_pagamento = $10, categoria = $11, observacoes = $12,
      itens_json = $13, tributos_json = $14, alertas_json = $15, foto_arquivo = $16,
      thumb_arquivo = $17, conferida = $18, busca = $19, atualizado_em = $20
    WHERE id = $21`,
    [
      nota.tipo_documento,
      nota.emitente_nome,
      nota.emitente_cnpj,
      nota.numero,
      nota.serie,
      nota.chave_acesso,
      nota.data_emissao,
      nota.valor_total,
      tributosTotal,
      nota.forma_pagamento,
      nota.categoria,
      nota.observacoes,
      JSON.stringify(nota.itens),
      JSON.stringify(nota.tributos),
      JSON.stringify(nota.alertas),
      foto,
      thumb,
      Boolean(nota.conferida),
      busca,
      agoraISO(),
      id,
    ]
  );

  return obterNota(db, id, empresaId);
}

export async function definirConferida(db, id, conferida, empresaId = null) {
  const sqlParams = [Boolean(conferida), agoraISO(), id];
  let sqlEscopo = '';
  if (empresaId !== null && empresaId !== undefined) {
    sqlParams.push(empresaId);
    sqlEscopo = ` AND empresa_id = $${sqlParams.length}`;
  }
  const { rowCount } = await db.consultar(
    `UPDATE notafacil_notas SET conferida = $1, atualizado_em = $2 WHERE id = $3${sqlEscopo}`,
    sqlParams
  );
  if (!rowCount) return null;
  return obterNota(db, id, empresaId);
}

export async function excluirNota(db, id, empresaId = null) {
  const base = ['id = $1'];
  const paramsSel = [id];
  filtroEmpresa(base, paramsSel, empresaId);
  const { rows } = await db.consultar(
    `SELECT foto_arquivo, thumb_arquivo FROM notafacil_notas WHERE ${base.join(' AND ')}`,
    paramsSel
  );
  const linha = rows[0];
  if (!linha) return null;
  const baseDel = ['id = $1'];
  const paramsDel = [id];
  filtroEmpresa(baseDel, paramsDel, empresaId);
  await db.consultar(`DELETE FROM notafacil_notas WHERE ${baseDel.join(' AND ')}`, paramsDel);
  return { foto: linha.foto_arquivo, thumb: linha.thumb_arquivo };
}

export async function buscarPorChave(db, chave, ignorarId = 0, empresaId = null) {
  if (!chave) return null;
  const condicoes = ['chave_acesso = $1', 'id <> $2'];
  const params = [chave, ignorarId];
  filtroEmpresa(condicoes, params, empresaId);
  const { rows } = await db.consultar(
    `SELECT id FROM notafacil_notas WHERE ${condicoes.join(' AND ')} LIMIT 1`,
    params
  );
  return rows[0] ? { id: numero(rows[0].id) } : null;
}

function montarWhere(filtros = {}, empresaId = null) {
  const condicoes = [];
  const params = [];
  const filtro = (coluna, operador, valor) => {
    params.push(valor);
    condicoes.push(`${coluna} ${operador} $${params.length}`);
  };

  if (filtros.mes && /^\d{4}-\d{2}$/.test(filtros.mes)) {
    filtro('data_emissao', 'LIKE', `${filtros.mes}%`);
  }
  if (filtros.categoria) {
    filtro('categoria', '=', filtros.categoria);
  }
  if (filtros.tipo) {
    filtro('tipo_documento', '=', filtros.tipo);
  }
  if (filtros.de) {
    filtro('data_emissao', '>=', filtros.de);
  }
  if (filtros.ate) {
    filtro('data_emissao', '<=', filtros.ate);
  }
  if (filtros.status === 'pendente') condicoes.push('conferida = FALSE');
  if (filtros.status === 'conferida') condicoes.push('conferida = TRUE');

  if (filtros.busca) {
    const tokens = normalizarBusca(filtros.busca).split(' ').filter(Boolean).slice(0, 8);
    for (const token of tokens) {
      filtro('busca', 'LIKE', `%${token}%`);
    }
  }

  // escopo por empresa (admin = null, sem filtro)
  filtroEmpresa(condicoes, params, empresaId);

  return {
    sql: condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : '',
    params,
  };
}

async function montarNotas(linhas, completa) {
  const arquivos = [];
  for (const linha of linhas) {
    if (linha.foto_arquivo) arquivos.push(linha.foto_arquivo);
    if (linha.thumb_arquivo) arquivos.push(linha.thumb_arquivo);
  }

  let assinadas = null;
  if (arquivos.length) {
    try {
      assinadas = await assinarImagens([...new Set(arquivos)]);
    } catch {
      assinadas = null;
    }
  }

  return linhas.map((linha) => notaDaLinha(linha, completa, assinadas));
}

export async function listarNotas(db, filtros = {}, limite = 100, offset = 0, empresaId = null) {
  const where = montarWhere(filtros, empresaId);
  const limiteSeguro = Math.min(Math.max(Number(limite) || 100, 1), 1000);
  const offsetSeguro = Math.max(Number(offset) || 0, 0);

  const paramsPagina = [...where.params, limiteSeguro, offsetSeguro];
  const base = where.params.length;
  // Uma consulta viaja com o resumo (window function) para evitar ida extra ao banco.
  const linhas = await db.consultar(
    `SELECT *, COUNT(*) OVER() AS total_geral,
            COALESCE(SUM(valor_total) OVER(), 0) AS soma_geral,
            COALESCE(SUM(tributos_total) OVER(), 0) AS tributos_geral
     FROM notafacil_notas ${where.sql}
     ORDER BY data_emissao DESC, id DESC
     LIMIT $${base + 1} OFFSET $${base + 2}`,
    paramsPagina
  );

  const r = linhas.rows[0] || {};
  return {
    notas: await montarNotas(linhas.rows, false),
    total: numero(r.total_geral),
    soma: numero(r.soma_geral),
    tributos: numero(r.tributos_geral),
  };
}

export async function todasNotas(db, filtros = {}, empresaId = null) {
  const where = montarWhere(filtros, empresaId);
  const { rows } = await db.consultar(
    `SELECT * FROM notafacil_notas ${where.sql}
     ORDER BY data_emissao DESC, id DESC
     LIMIT 10000`,
    where.params
  );
  return montarNotas(rows, true);
}

function chaveMes(data) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
}

export async function estatisticas(db, referencia = new Date(), empresaId = null) {
  const mesAtual = chaveMes(referencia);

  const meses = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(referencia.getFullYear(), referencia.getMonth() - i, 1);
    meses.push({ mes: chaveMes(d), total: 0, qtd: 0 });
  }
  const inicio = `${meses[0].mes}-01`;

  const temEscopo = empresaId !== null && empresaId !== undefined;
  const params = [`${mesAtual}%`, inicio];
  if (temEscopo) params.push(empresaId);
  const filtroEmpresa = temEscopo ? ' WHERE empresa_id = $3' : '';

  // Uma unica ida ao banco para todos os numeros da tela inicial.
  const agregado = await db.consultar(
    `WITH base AS (SELECT * FROM notafacil_notas${filtroEmpresa})
     SELECT
       (SELECT COUNT(*) FROM base) AS qtd_geral,
       (SELECT COALESCE(SUM(valor_total), 0) FROM base) AS total_geral,
       (SELECT COALESCE(SUM(tributos_total), 0) FROM base) AS trib_geral,
       (SELECT COUNT(*) FROM base WHERE data_emissao LIKE $1) AS qtd_mes,
       (SELECT COALESCE(SUM(valor_total), 0) FROM base WHERE data_emissao LIKE $1) AS total_mes,
       (SELECT COALESCE(SUM(tributos_total), 0) FROM base WHERE data_emissao LIKE $1) AS trib_mes,
       (SELECT COUNT(*) FROM base WHERE conferida = FALSE) AS pendentes,
       (SELECT COALESCE(json_agg(json_build_object('mes', mes, 'qtd', qtd, 'total', total)), '[]'::json)
          FROM (SELECT substr(data_emissao, 1, 7) AS mes,
                       COUNT(*) AS qtd,
                       COALESCE(SUM(valor_total), 0) AS total
                  FROM base
                 WHERE data_emissao >= $2
                 GROUP BY 1
                 ORDER BY 1) m) AS por_mes,
       (SELECT COALESCE(json_agg(json_build_object('categoria', categoria, 'qtd', qtd, 'total', total)), '[]'::json)
          FROM (SELECT COALESCE(NULLIF(categoria, ''), 'Sem categoria') AS categoria,
                       COUNT(*) AS qtd,
                       COALESCE(SUM(valor_total), 0) AS total
                  FROM base
                 WHERE data_emissao LIKE $1
                 GROUP BY 1
                 ORDER BY 3 DESC
                 LIMIT 6) c) AS categorias,
       (SELECT COALESCE(json_agg(to_jsonb(x)), '[]'::json)
          FROM (SELECT * FROM base ORDER BY criado_em DESC, id DESC LIMIT 5) x) AS recentes`,
    params
  );

  const r = agregado.rows[0] || {};

  const mapaMeses = new Map(
    (Array.isArray(r.por_mes) ? r.por_mes : []).map((linha) => [
      linha.mes,
      { mes: linha.mes, total: numero(linha.total), qtd: numero(linha.qtd) },
    ])
  );
  for (const mes of meses) {
    const encontrado = mapaMeses.get(mes.mes);
    if (encontrado) {
      mes.total = encontrado.total;
      mes.qtd = encontrado.qtd;
    }
  }

  const recentes = Array.isArray(r.recentes) ? r.recentes : [];

  return {
    mesAtual,
    doMes: {
      qtd: numero(r.qtd_mes),
      total: numero(r.total_mes),
      tributos: numero(r.trib_mes),
    },
    pendentes: numero(r.pendentes),
    geral: {
      qtd: numero(r.qtd_geral),
      total: numero(r.total_geral),
      tributos: numero(r.trib_geral),
    },
    meses,
    categorias: (Array.isArray(r.categorias) ? r.categorias : []).map((linha) => ({
      categoria: linha.categoria,
      qtd: numero(linha.qtd),
      total: numero(linha.total),
    })),
    recentes: await montarNotas(recentes, false),
  };
}

export async function relatorio(db, filtros = {}, empresaId = null) {
  const where = montarWhere(filtros, empresaId);

  // Uma unica consulta entrega todos os blocos do relatorio.
  const { rows } = await db.consultar(
    `WITH base AS (SELECT * FROM notafacil_notas ${where.sql}),
     tot AS (
       SELECT COUNT(*) AS qtd,
              COALESCE(SUM(valor_total), 0) AS total,
              COALESCE(SUM(tributos_total), 0) AS tributos,
              COALESCE(AVG(valor_total), 0) AS media
         FROM base
     )
     SELECT t.qtd, t.total, t.tributos, t.media,
       (SELECT COUNT(*) FROM base WHERE conferida = FALSE) AS pendentes,
       (SELECT COALESCE(json_agg(json_build_object('chave', chave, 'qtd', qtd, 'total', total)), '[]'::json)
          FROM (SELECT substr(data_emissao, 1, 7) AS chave,
                       COUNT(*) AS qtd,
                       COALESCE(SUM(valor_total), 0) AS total
                  FROM base GROUP BY 1 ORDER BY 1) m) AS por_mes,
       (SELECT COALESCE(json_agg(json_build_object('chave', chave, 'qtd', qtd, 'total', total)), '[]'::json)
          FROM (SELECT COALESCE(NULLIF(categoria, ''), 'Outros') AS chave,
                       COUNT(*) AS qtd,
                       COALESCE(SUM(valor_total), 0) AS total
                  FROM base GROUP BY 1 ORDER BY 3 DESC) c) AS por_categoria,
       (SELECT COALESCE(json_agg(json_build_object('chave', chave, 'qtd', qtd, 'total', total)), '[]'::json)
          FROM (SELECT COALESCE(NULLIF(tipo_documento, ''), 'Outro') AS chave,
                       COUNT(*) AS qtd,
                       COALESCE(SUM(valor_total), 0) AS total
                  FROM base GROUP BY 1 ORDER BY 3 DESC) tp) AS por_tipo
     FROM tot t`,
    where.params
  );

  const t = rows[0] || {};
  const lista = (valor) => (Array.isArray(valor) ? valor : []);

  return {
    total: {
      qtd: numero(t.qtd),
      total: numero(t.total),
      tributos: numero(t.tributos),
      media: numero(t.media),
      pendentes: numero(t.pendentes),
    },
    porMes: lista(t.por_mes).map((r) => ({ chave: r.chave, qtd: numero(r.qtd), total: numero(r.total) })),
    porCategoria: lista(t.por_categoria).map((r) => ({ chave: r.chave, qtd: numero(r.qtd), total: numero(r.total) })),
    porTipo: lista(t.por_tipo).map((r) => ({ chave: r.chave, qtd: numero(r.qtd), total: numero(r.total) })),
  };
}

let cacheConfig = { valor: null, expiraEm: 0 };
const TTL_CONFIG = 30000;

export async function lerConfig(db) {
  const agora = Date.now();
  if (cacheConfig.valor && cacheConfig.expiraEm > agora) return cacheConfig.valor;
  const { rows } = await db.consultar('SELECT chave, valor FROM notafacil_config');
  const mapa = Object.fromEntries(rows.map((linha) => [linha.chave, linha.valor]));
  cacheConfig = { valor: mapa, expiraEm: agora + TTL_CONFIG };
  return mapa;
}

export async function gravarConfig(db, pares) {
  cacheConfig = { valor: null, expiraEm: 0 };
  for (const [chave, valor] of Object.entries(pares)) {
    await db.consultar(
      `INSERT INTO notafacil_config (chave, valor) VALUES ($1, $2)
       ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`,
      [chave, String(valor ?? '')]
    );
  }
}

export async function apagarConfig(db, chave) {
  cacheConfig = { valor: null, expiraEm: 0 };
  await db.consultar('DELETE FROM notafacil_config WHERE chave = $1', [chave]);
}

// ---------- Empresas (multi-tenant) ----------

function hashSenhaPg(senha, salt = randomBytes(16).toString('hex')) {
  // Reusa scrypt como no login de admin (importado por server/auth); aqui reimplementa simples.
  // Mantém o mesmo formato scrypt$salt$hash para compatibilidade.
  return `scrypt$${salt}$${scryptSync(String(senha), salt, 64).toString('hex')}`;
}

function conferirScrypt(senha, guardado) {
  const [algoritmo, salt, hash] = String(guardado || '').split('$');
  if (algoritmo !== 'scrypt' || !salt || !hash) return false;
  const esperado = Buffer.from(hash, 'hex');
  const calculado = scryptSync(String(senha ?? ''), salt, esperado.length);
  return esperado.length === calculado.length && timingSafeEqual(esperado, calculado);
}

function empresaPublica(linha) {
  if (!linha) return null;
  return {
    id: numero(linha.id),
    nome: linha.nome,
    email: linha.email,
    cnpj: linha.cnpj,
    ativo: Boolean(linha.ativo),
    criado_em: linha.criado_em,
  };
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function criarEmpresa(db, entrada) {
  const nome = String(entrada?.nome ?? '').trim().slice(0, 160);
  const email = String(entrada?.email ?? '').trim().toLowerCase().slice(0, 200);
  const cnpj = String(entrada?.cnpj ?? '').replace(/\D/g, '').slice(0, 20);
  const senha = String(entrada?.senha ?? '');

  if (nome.length < 2) throw new Error('Informe o nome da empresa.');
  if (!EMAIL_RE.test(email)) throw new Error('E-mail inválido.');
  if (senha.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres.');
  if (senha.length > 200) throw new Error('A senha é muito longa.');

  const agora = agoraISO();
  try {
    const { rows } = await db.consultar(
      `INSERT INTO notafacil_empresas (nome, email, cnpj, senha, ativo, criado_em, atualizado_em)
       VALUES ($1,$2,$3,$4,TRUE,$5,$5) RETURNING *`,
      [nome, email, cnpj, hashSenhaPg(senha), agora]
    );
    return empresaPublica(rows[0]);
  } catch (erro) {
    if (erro?.code === '23505') throw new Error('Já existe uma empresa com este e-mail.');
    throw erro;
  }
}

export async function conferirEmpresa(db, email, senha) {
  const alvo = String(email ?? '').trim().toLowerCase();
  const { rows } = await db.consultar(
    'SELECT * FROM notafacil_empresas WHERE lower(email) = $1 AND ativo = TRUE LIMIT 1',
    [alvo]
  );
  const empresa = rows[0];
  if (!empresa) return null;
  if (!conferirScrypt(senha, empresa.senha)) return null;
  return empresaPublica(empresa);
}

export async function obterEmpresa(db, id) {
  const { rows } = await db.consultar('SELECT * FROM notafacil_empresas WHERE id = $1', [id]);
  return empresaPublica(rows[0]);
}

export async function listarEmpresas(db) {
  const { rows } = await db.consultar('SELECT * FROM notafacil_empresas ORDER BY id');
  return rows.map(empresaPublica);
}

export async function atualizarEmpresa(db, id, dados) {
  const atual = await obterEmpresa(db, id);
  if (!atual) return null;
  const nome = dados?.nome !== undefined ? String(dados.nome).trim().slice(0, 160) : atual.nome;
  const email = dados?.email !== undefined ? String(dados.email).trim().toLowerCase().slice(0, 200) : atual.email;
  const cnpj = dados?.cnpj !== undefined ? String(dados.cnpj).replace(/\D/g, '').slice(0, 20) : atual.cnpj;
  const ativo = dados?.ativo !== undefined ? Boolean(dados.ativo) : atual.ativo;
  if (email && !EMAIL_RE.test(email)) throw new Error('E-mail inválido.');
  const agora = agoraISO();
  try {
    const { rows } = await db.consultar(
      `UPDATE notafacil_empresas SET nome=$1, email=$2, cnpj=$3, ativo=$4, atualizado_em=$5 WHERE id=$6 RETURNING *`,
      [nome, email, cnpj, ativo, agora, id]
    );
    return empresaPublica(rows[0]);
  } catch (erro) {
    if (erro?.code === '23505') throw new Error('Já existe uma empresa com este e-mail.');
    throw erro;
  }
}

export async function definirEmpresaSenha(db, id, senha) {
  const texto = String(senha ?? '');
  if (texto.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres.');
  if (texto.length > 200) throw new Error('A senha é muito longa.');
  const { rowCount } = await db.consultar(
    'UPDATE notafacil_empresas SET senha=$1, atualizado_em=$2 WHERE id=$3',
    [hashSenhaPg(texto), agoraISO(), id]
  );
  return Boolean(rowCount);
}

// Excluir a empresa leva junto as notas dela (e as fotos, apagadas pelo
// servidor). Sem isso os dados ficariam órfãos no banco depois da exclusão.
export async function excluirEmpresa(db, id) {
  const { rows } = await db.consultar(
    'SELECT foto_arquivo, thumb_arquivo FROM notafacil_notas WHERE empresa_id = $1',
    [id]
  );
  await db.consultar('DELETE FROM notafacil_notas WHERE empresa_id = $1', [id]);
  const { rowCount } = await db.consultar('DELETE FROM notafacil_empresas WHERE id = $1', [id]);
  return { removida: Boolean(rowCount), arquivos: rows };
}

export async function fotoPermitida(db, nome, empresaId = null) {
  const { rows } = await db.consultar(
    `SELECT empresa_id FROM notafacil_notas WHERE foto_arquivo = $1 OR thumb_arquivo = $1 LIMIT 1`,
    [nome]
  );
  const linha = rows[0];
  if (!linha) return false;
  if (empresaId === null || empresaId === undefined) return true; // admin
  return numero(linha.empresa_id) === numero(empresaId);
}
