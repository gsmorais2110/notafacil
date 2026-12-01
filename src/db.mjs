import pg from 'pg';
import { montarBusca, normalizarBusca, normalizarNota } from './normalizar.mjs';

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

function notaDaLinha(linha, completa = true) {
  if (!linha) return null;

  const fotoUrl = linha.foto_arquivo
    ? `/fotos/${encodeURIComponent(linha.foto_arquivo)}`
    : '';
  const thumbUrl = linha.thumb_arquivo
    ? `/fotos/${encodeURIComponent(linha.thumb_arquivo)}`
    : fotoUrl;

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

  CREATE INDEX IF NOT EXISTS idx_notas_data ON notafacil_notas (data_emissao DESC);
  CREATE INDEX IF NOT EXISTS idx_notas_categoria ON notafacil_notas (categoria);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_notas_chave
    ON notafacil_notas (chave_acesso) WHERE chave_acesso <> '';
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

  return {
    consultar: (texto, params) => pool.query(texto, params),
    fechar: () => pool.end(),
  };
}

export async function criarNota(db, entrada, arquivos = {}) {
  const nota = normalizarNota(entrada, { origem: entrada?.origem });
  const agora = agoraISO();
  const busca = montarBusca(nota);
  const tributosTotal = nota.tributos.total || 0;

  const { rows } = await db.consultar(
    `INSERT INTO notafacil_notas (
      tipo_documento, emitente_nome, emitente_cnpj, numero, serie, chave_acesso,
      data_emissao, valor_total, tributos_total, forma_pagamento, categoria,
      observacoes, itens_json, tributos_json, alertas_json, foto_arquivo,
      thumb_arquivo, conferida, busca, criado_em, atualizado_em
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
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
    ]
  );

  return obterNota(db, rows[0].id);
}

export async function obterNota(db, id) {
  const { rows } = await db.consultar('SELECT * FROM notafacil_notas WHERE id = $1', [id]);
  return notaDaLinha(rows[0], true);
}

export async function atualizarNota(db, id, entrada, arquivos = null) {
  const { rows: existentes } = await db.consultar('SELECT * FROM notafacil_notas WHERE id = $1', [id]);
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

  return obterNota(db, id);
}

export async function definirConferida(db, id, conferida) {
  const { rowCount } = await db.consultar(
    'UPDATE notafacil_notas SET conferida = $1, atualizado_em = $2 WHERE id = $3',
    [Boolean(conferida), agoraISO(), id]
  );
  if (!rowCount) return null;
  return obterNota(db, id);
}

export async function excluirNota(db, id) {
  const { rows } = await db.consultar(
    'SELECT foto_arquivo, thumb_arquivo FROM notafacil_notas WHERE id = $1',
    [id]
  );
  const linha = rows[0];
  if (!linha) return null;
  await db.consultar('DELETE FROM notafacil_notas WHERE id = $1', [id]);
  return { foto: linha.foto_arquivo, thumb: linha.thumb_arquivo };
}

export async function buscarPorChave(db, chave, ignorarId = 0) {
  if (!chave) return null;
  const { rows } = await db.consultar(
    'SELECT id FROM notafacil_notas WHERE chave_acesso = $1 AND id <> $2 LIMIT 1',
    [chave, ignorarId]
  );
  return rows[0] ? { id: numero(rows[0].id) } : null;
}

function montarWhere(filtros = {}) {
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
  if (filtros.status === 'pendente') condicoes.push('conferida = FALSE');
  if (filtros.status === 'conferida') condicoes.push('conferida = TRUE');

  if (filtros.busca) {
    const tokens = normalizarBusca(filtros.busca).split(' ').filter(Boolean).slice(0, 8);
    for (const token of tokens) {
      filtro('busca', 'LIKE', `%${token}%`);
    }
  }

  return {
    sql: condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : '',
    params,
  };
}

export async function listarNotas(db, filtros = {}, limite = 100, offset = 0) {
  const where = montarWhere(filtros);
  const limiteSeguro = Math.min(Math.max(Number(limite) || 100, 1), 1000);
  const offsetSeguro = Math.max(Number(offset) || 0, 0);

  const resumo = await db.consultar(
    `SELECT COUNT(*) AS qtd,
            COALESCE(SUM(valor_total), 0) AS soma,
            COALESCE(SUM(tributos_total), 0) AS tributos
     FROM notafacil_notas ${where.sql}`,
    where.params
  );

  const paramsPagina = [...where.params, limiteSeguro, offsetSeguro];
  const base = where.params.length;
  const linhas = await db.consultar(
    `SELECT * FROM notafacil_notas ${where.sql}
     ORDER BY data_emissao DESC, id DESC
     LIMIT $${base + 1} OFFSET $${base + 2}`,
    paramsPagina
  );

  const r = resumo.rows[0] || {};
  return {
    notas: linhas.rows.map((linha) => notaDaLinha(linha, false)),
    total: numero(r.qtd),
    soma: numero(r.soma),
    tributos: numero(r.tributos),
  };
}

export async function todasNotas(db, filtros = {}) {
  const where = montarWhere(filtros);
  const { rows } = await db.consultar(
    `SELECT * FROM notafacil_notas ${where.sql}
     ORDER BY data_emissao DESC, id DESC
     LIMIT 10000`,
    where.params
  );
  return rows.map((linha) => notaDaLinha(linha, true));
}

function chaveMes(data) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
}

export async function estatisticas(db, referencia = new Date()) {
  const mesAtual = chaveMes(referencia);

  const doMes = await db.consultar(
    `SELECT COUNT(*) AS qtd,
            COALESCE(SUM(valor_total), 0) AS total,
            COALESCE(SUM(tributos_total), 0) AS tributos
     FROM notafacil_notas WHERE data_emissao LIKE $1`,
    [`${mesAtual}%`]
  );

  const pendentes = await db.consultar(
    'SELECT COUNT(*) AS qtd FROM notafacil_notas WHERE conferida = FALSE'
  );

  const geral = await db.consultar(
    `SELECT COUNT(*) AS qtd,
            COALESCE(SUM(valor_total), 0) AS total,
            COALESCE(SUM(tributos_total), 0) AS tributos
     FROM notafacil_notas`
  );

  const meses = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(referencia.getFullYear(), referencia.getMonth() - i, 1);
    meses.push({ mes: chaveMes(d), total: 0, qtd: 0 });
  }

  const inicio = `${meses[0].mes}-01`;
  const porMes = await db.consultar(
    `SELECT substr(data_emissao, 1, 7) AS mes,
            COUNT(*) AS qtd,
            COALESCE(SUM(valor_total), 0) AS total
     FROM notafacil_notas
     WHERE data_emissao >= $1
     GROUP BY mes`,
    [inicio]
  );

  const mapaMeses = new Map(
    porMes.rows.map((linha) => [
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

  const categorias = await db.consultar(
    `SELECT COALESCE(NULLIF(categoria, ''), 'Sem categoria') AS categoria,
            COUNT(*) AS qtd,
            COALESCE(SUM(valor_total), 0) AS total
     FROM notafacil_notas
     WHERE data_emissao LIKE $1
     GROUP BY categoria
     ORDER BY total DESC
     LIMIT 6`,
    [`${mesAtual}%`]
  );

  const recentes = await db.consultar(
    `SELECT * FROM notafacil_notas
     ORDER BY criado_em DESC, id DESC
     LIMIT 5`
  );

  const mes = doMes.rows[0] || {};
  const total = geral.rows[0] || {};
  return {
    mesAtual,
    doMes: {
      qtd: numero(mes.qtd),
      total: numero(mes.total),
      tributos: numero(mes.tributos),
    },
    pendentes: numero(pendentes.rows[0]?.qtd),
    geral: {
      qtd: numero(total.qtd),
      total: numero(total.total),
      tributos: numero(total.tributos),
    },
    meses,
    categorias: categorias.rows.map((linha) => ({
      categoria: linha.categoria,
      qtd: numero(linha.qtd),
      total: numero(linha.total),
    })),
    recentes: recentes.rows.map((linha) => notaDaLinha(linha, false)),
  };
}

export async function lerConfig(db) {
  const { rows } = await db.consultar('SELECT chave, valor FROM notafacil_config');
  return Object.fromEntries(rows.map((linha) => [linha.chave, linha.valor]));
}

export async function gravarConfig(db, pares) {
  for (const [chave, valor] of Object.entries(pares)) {
    await db.consultar(
      `INSERT INTO notafacil_config (chave, valor) VALUES ($1, $2)
       ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`,
      [chave, String(valor ?? '')]
    );
  }
}

export async function apagarConfig(db, chave) {
  await db.consultar('DELETE FROM notafacil_config WHERE chave = $1', [chave]);
}
