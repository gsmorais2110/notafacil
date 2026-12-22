import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import pg from 'pg';
import { montarBusca, normalizarBusca, normalizarNota } from './normalizar.mjs';
import { detectarCodigoPagamento } from './codigo-pagamento.mjs';

export { detectarCodigoPagamento };
import { assinarImagens } from './storage.mjs';

const { Pool } = pg;

function agoraISO() {
  return new Date().toISOString();
}

// Data de hoje no fuso do Brasil (America/Sao_Paulo), no formato AAAA-MM-DD.
export function hojeBrasilISO() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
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
    // PDF original da nota (quando anexado): servido pela rota /arquivos,
    // que confere a empresa da sessão. foto_url é a prévia da 1ª página.
    pdf_url: linha.pdf_arquivo ? `/arquivos/${encodeURIComponent(linha.pdf_arquivo)}` : '',
    pdf_nome: linha.pdf_nome || '',
    pdf_paginas: numero(linha.pdf_paginas),
    pdf_tamanho: numero(linha.pdf_tamanho),
    conferida: Boolean(linha.conferida),
    vencimento: linha.vencimento || '',
    codigo_pagamento: linha.codigo_pagamento || '',
    codigo_tipo: linha.codigo_tipo || '',
    destinatario_cnpj: linha.destinatario_cnpj || '',
    destinatario_nome: linha.destinatario_nome || '',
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

  -- Contas a pagar / a receber ligadas ao CNPJ da empresa.
  CREATE TABLE IF NOT EXISTS notafacil_contas (
    id SERIAL PRIMARY KEY,
    empresa_id INTEGER,
    nota_id INTEGER,
    tipo TEXT NOT NULL DEFAULT 'pagar',
    status TEXT NOT NULL DEFAULT 'aberta',
    cnpj TEXT NOT NULL DEFAULT '',
    contraparte TEXT NOT NULL DEFAULT '',
    contraparte_cnpj TEXT NOT NULL DEFAULT '',
    descricao TEXT NOT NULL DEFAULT '',
    valor DOUBLE PRECISION NOT NULL DEFAULT 0,
    vencimento TEXT NOT NULL DEFAULT '',
    emissao TEXT NOT NULL DEFAULT '',
    criado_em TEXT NOT NULL,
    atualizado_em TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_contas_empresa ON notafacil_contas (empresa_id);
  CREATE INDEX IF NOT EXISTS idx_contas_cnpj ON notafacil_contas (cnpj);
  CREATE INDEX IF NOT EXISTS idx_contas_vencimento ON notafacil_contas (vencimento);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_contas_nota ON notafacil_contas (nota_id) WHERE nota_id IS NOT NULL;
  ALTER TABLE notafacil_contas ADD COLUMN IF NOT EXISTS agendado_em TEXT NOT NULL DEFAULT '';
  ALTER TABLE notafacil_contas ADD COLUMN IF NOT EXISTS pago_em TEXT NOT NULL DEFAULT '';
  -- Código pra pagar: Pix copia e cola ou linha digitável do boleto.
  ALTER TABLE notafacil_contas ADD COLUMN IF NOT EXISTS codigo_pagamento TEXT NOT NULL DEFAULT '';
  ALTER TABLE notafacil_contas ADD COLUMN IF NOT EXISTS codigo_tipo TEXT NOT NULL DEFAULT '';
  -- Foto/PDF do boleto anexado à conta (escanear/Puxar com IA).
  ALTER TABLE notafacil_contas ADD COLUMN IF NOT EXISTS documento_arquivo TEXT NOT NULL DEFAULT '';
  ALTER TABLE notafacil_contas ADD COLUMN IF NOT EXISTS documento_nome TEXT NOT NULL DEFAULT '';

  -- Pagamentos registrados de cada conta (parcial ou total), com comprovante.
  CREATE TABLE IF NOT EXISTS notafacil_conta_pagamentos (
    id SERIAL PRIMARY KEY,
    conta_id INTEGER NOT NULL,
    empresa_id INTEGER,
    valor DOUBLE PRECISION NOT NULL DEFAULT 0,
    data_pagamento TEXT NOT NULL DEFAULT '',
    forma TEXT NOT NULL DEFAULT '',
    observacao TEXT NOT NULL DEFAULT '',
    comprovante_arquivo TEXT NOT NULL DEFAULT '',
    comprovante_nome TEXT NOT NULL DEFAULT '',
    criado_em TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_conta_pag_conta ON notafacil_conta_pagamentos (conta_id);
  CREATE INDEX IF NOT EXISTS idx_conta_pag_empresa ON notafacil_conta_pagamentos (empresa_id, data_pagamento);

  -- Caixa manual: abertura, lançamentos de entrada/saída e fechamento diário.
  CREATE TABLE IF NOT EXISTS notafacil_caixas (
    id SERIAL PRIMARY KEY,
    empresa_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'aberto',
    data_referencia TEXT NOT NULL,
    saldo_inicial DOUBLE PRECISION NOT NULL DEFAULT 0,
    aberto_em TEXT NOT NULL,
    aberto_por TEXT NOT NULL DEFAULT '',
    fechado_em TEXT NOT NULL DEFAULT '',
    fechado_por TEXT NOT NULL DEFAULT '',
    observacoes TEXT NOT NULL DEFAULT '',
    total_notas DOUBLE PRECISION NOT NULL DEFAULT 0,
    total_contas_pagas DOUBLE PRECISION NOT NULL DEFAULT 0,
    total_contas_recebidas DOUBLE PRECISION NOT NULL DEFAULT 0,
    total_entradas_manuais DOUBLE PRECISION NOT NULL DEFAULT 0,
    total_saidas_manuais DOUBLE PRECISION NOT NULL DEFAULT 0,
    saldo_final DOUBLE PRECISION NOT NULL DEFAULT 0,
    criado_em TEXT NOT NULL,
    atualizado_em TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_caixas_empresa ON notafacil_caixas (empresa_id, status);
  CREATE INDEX IF NOT EXISTS idx_caixas_data ON notafacil_caixas (empresa_id, data_referencia DESC);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_caixas_aberto
    ON notafacil_caixas (empresa_id) WHERE status = 'aberto';
  ALTER TABLE notafacil_caixas ADD COLUMN IF NOT EXISTS foto_fechamento TEXT NOT NULL DEFAULT '';

  CREATE TABLE IF NOT EXISTS notafacil_caixa_lancamentos (
    id SERIAL PRIMARY KEY,
    caixa_id INTEGER NOT NULL,
    tipo TEXT NOT NULL DEFAULT 'entrada',
    descricao TEXT NOT NULL DEFAULT '',
    valor DOUBLE PRECISION NOT NULL DEFAULT 0,
    criado_em TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_caixa_lanc_caixa ON notafacil_caixa_lancamentos (caixa_id);

  -- Dados de conta extraídos pela IA da nota (vencimento/duplicata + destinatário).
  ALTER TABLE notafacil_notas ADD COLUMN IF NOT EXISTS vencimento TEXT NOT NULL DEFAULT '';
  ALTER TABLE notafacil_notas ADD COLUMN IF NOT EXISTS destinatario_cnpj TEXT NOT NULL DEFAULT '';
  ALTER TABLE notafacil_notas ADD COLUMN IF NOT EXISTS destinatario_nome TEXT NOT NULL DEFAULT '';

  -- PDF original anexado à nota (foto_arquivo guarda a prévia da 1ª página).
  ALTER TABLE notafacil_notas ADD COLUMN IF NOT EXISTS pdf_arquivo TEXT NOT NULL DEFAULT '';
  ALTER TABLE notafacil_notas ADD COLUMN IF NOT EXISTS pdf_nome TEXT NOT NULL DEFAULT '';
  ALTER TABLE notafacil_notas ADD COLUMN IF NOT EXISTS pdf_paginas INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE notafacil_notas ADD COLUMN IF NOT EXISTS pdf_tamanho BIGINT NOT NULL DEFAULT 0;
  -- Código pra pagar lido na nota (QR Pix/linha digitável): vai junto
  -- quando a nota vira conta pelo Puxar das notas.
  ALTER TABLE notafacil_notas ADD COLUMN IF NOT EXISTS codigo_pagamento TEXT NOT NULL DEFAULT '';
  ALTER TABLE notafacil_notas ADD COLUMN IF NOT EXISTS codigo_tipo TEXT NOT NULL DEFAULT '';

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
      thumb_arquivo, conferida, busca, criado_em, atualizado_em,
      vencimento, destinatario_cnpj, destinatario_nome, empresa_id,
      pdf_arquivo, pdf_nome, pdf_paginas, pdf_tamanho,
      codigo_pagamento, codigo_tipo
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31)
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
      nota.vencimento || '',
      nota.destinatario_cnpj || '',
      nota.destinatario_nome || '',
      empresaId ?? null,
      arquivos.pdf || '',
      arquivos.pdf_nome || '',
      Number(arquivos.pdf_paginas) || 0,
      Number(arquivos.pdf_tamanho) || 0,
      detectarCodigoPagamento(nota.codigo_pagamento).codigo,
      detectarCodigoPagamento(nota.codigo_pagamento).tipo,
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
  const foto = arquivos?.foto ? arquivos.foto : existente.foto_arquivo;
  const thumb = arquivos?.foto ? arquivos.thumb || arquivos.foto : existente.thumb_arquivo;
  const temPdfNovo = arquivos && 'pdf' in arquivos;
  const pdf = temPdfNovo ? arquivos.pdf || '' : existente.pdf_arquivo || '';
  const pdfNome = temPdfNovo ? arquivos.pdf_nome || '' : existente.pdf_nome || '';
  const pdfPaginas = temPdfNovo ? Number(arquivos.pdf_paginas) || 0 : numero(existente.pdf_paginas);
  const pdfTamanho = temPdfNovo ? Number(arquivos.pdf_tamanho) || 0 : numero(existente.pdf_tamanho);

  await db.consultar(
    `UPDATE notafacil_notas SET
      tipo_documento = $1, emitente_nome = $2, emitente_cnpj = $3, numero = $4,
      serie = $5, chave_acesso = $6, data_emissao = $7, valor_total = $8,
      tributos_total = $9, forma_pagamento = $10, categoria = $11, observacoes = $12,
      itens_json = $13, tributos_json = $14, alertas_json = $15, foto_arquivo = $16,
      thumb_arquivo = $17, conferida = $18, busca = $19,
      vencimento = $20, destinatario_cnpj = $21, destinatario_nome = $22,
      pdf_arquivo = $23, pdf_nome = $24, pdf_paginas = $25, pdf_tamanho = $26,
      codigo_pagamento = $27, codigo_tipo = $28,
      atualizado_em = $29
    WHERE id = $30`,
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
      nota.vencimento || '',
      nota.destinatario_cnpj || '',
      nota.destinatario_nome || '',
      pdf,
      pdfNome,
      pdfPaginas,
      pdfTamanho,
      detectarCodigoPagamento(nota.codigo_pagamento).codigo,
      detectarCodigoPagamento(nota.codigo_pagamento).tipo,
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
    `SELECT foto_arquivo, thumb_arquivo, pdf_arquivo FROM notafacil_notas WHERE ${base.join(' AND ')}`,
    paramsSel
  );
  const linha = rows[0];
  if (!linha) return null;
  const baseDel = ['id = $1'];
  const paramsDel = [id];
  filtroEmpresa(baseDel, paramsDel, empresaId);
  await db.consultar(`DELETE FROM notafacil_notas WHERE ${baseDel.join(' AND ')}`, paramsDel);
  return { foto: linha.foto_arquivo, thumb: linha.thumb_arquivo, pdf: linha.pdf_arquivo || '' };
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

// Data (AAAA-MM-DD) de um instante no fuso America/Sao_Paulo.
function dataBrasilISO(data) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(data);
}

function somarDiasISO(iso, dias) {
  const [ano, mes, dia] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia + dias));
  return d.toISOString().slice(0, 10);
}

export async function estatisticas(db, referencia = new Date(), empresaId = null) {
  const mesAtual = chaveMes(referencia);
  // Heatmap: notas lancadas (criado_em) nos ultimos 84 dias, dia no fuso BR.
  const ateDias = dataBrasilISO(referencia);
  const deDias = somarDiasISO(ateDias, -83);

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
  params.push(deDias, ateDias);
  const pDeDias = `$${params.length - 1}`;
  const pAteDias = `$${params.length}`;
  const filtroEmpresas = temEscopo ? ' WHERE id = $3' : '';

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
          FROM (SELECT * FROM base ORDER BY criado_em DESC, id DESC LIMIT 5) x) AS recentes,
       (SELECT COALESCE(json_agg(json_build_object('id', id, 'nome', nome) ORDER BY nome), '[]'::json)
          FROM notafacil_empresas${filtroEmpresas}) AS empresas,
       (SELECT COALESCE(json_agg(json_build_object('empresa_id', empresa_id, 'dia', dia, 'qtd', qtd, 'total', total) ORDER BY dia), '[]'::json)
          FROM (SELECT empresa_id, dia, COUNT(*) AS qtd, COALESCE(SUM(valor_total), 0) AS total
                  FROM (SELECT empresa_id, valor_total,
                               to_char((criado_em::timestamptz AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM-DD') AS dia
                          FROM base
                         WHERE criado_em ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T') lancadas
                 WHERE dia BETWEEN ${pDeDias} AND ${pAteDias}
                 GROUP BY empresa_id, dia) d) AS por_dia,
       (SELECT COALESCE(json_agg(json_build_object('empresa_id', empresa_id, 'chave', chave, 'nome', nome, 'cnpj', cnpj, 'qtd', qtd, 'total', total)), '[]'::json)
          FROM (SELECT * FROM (
                  SELECT empresa_id, chave, nome, cnpj, qtd, total,
                         ROW_NUMBER() OVER (PARTITION BY empresa_id ORDER BY total DESC, qtd DESC) AS rank_valor,
                         ROW_NUMBER() OVER (PARTITION BY empresa_id ORDER BY qtd DESC, total DESC) AS rank_qtd
                    FROM (SELECT empresa_id,
                                 COALESCE(NULLIF(regexp_replace(emitente_cnpj, '\\D', '', 'g'), ''),
                                          NULLIF(lower(trim(emitente_nome)), ''),
                                          'sem-emitente') AS chave,
                                 COALESCE((array_agg(NULLIF(trim(emitente_nome), '') ORDER BY criado_em DESC))[1],
                                          'Sem emitente identificado') AS nome,
                                 COALESCE(MAX(NULLIF(regexp_replace(emitente_cnpj, '\\D', '', 'g'), '')), '') AS cnpj,
                                 COUNT(*) AS qtd,
                                 COALESCE(SUM(valor_total), 0) AS total
                            FROM base
                           WHERE data_emissao >= $2
                           GROUP BY empresa_id, 2) agrupado) ranqueado
                 WHERE rank_valor <= 8 OR rank_qtd <= 8) f) AS fornecedores,
       (SELECT COALESCE(json_agg(json_build_object('empresa_id', empresa_id, 'qtd', qtd, 'total', total)), '[]'::json)
          FROM (SELECT empresa_id, COUNT(*) AS qtd, COALESCE(SUM(valor_total), 0) AS total
                  FROM base
                 WHERE data_emissao >= $2
                 GROUP BY empresa_id) tp) AS totais_periodo`,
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
    graficos: montarGraficos(r, { deDias, ateDias, inicio, temEscopo }),
  };
}

// Heatmap de lancamentos + ranking de fornecedores, sempre rotulados por
// empresa: admin recebe um grupo por empresa (mais "sem empresa" se houver
// nota antiga sem vinculo) e a visao "todas" montada a partir deles; login
// de empresa recebe so o grupo dela.
function montarGraficos(r, { deDias, ateDias, inicio, temEscopo }) {
  const lista = (v) => (Array.isArray(v) ? v : []);
  const porDia = lista(r.por_dia);
  const fornecedores = lista(r.fornecedores);
  const totais = lista(r.totais_periodo);

  const grupo = (empresaId, nome) => {
    const dias = porDia
      .filter((d) => (d.empresa_id ?? null) === empresaId)
      .map((d) => ({ dia: d.dia, qtd: numero(d.qtd), total: numero(d.total) }));
    const forn = fornecedores
      .filter((f) => (f.empresa_id ?? null) === empresaId)
      .map((f) => ({
        chave: f.chave,
        nome: f.nome,
        cnpj: f.cnpj || '',
        qtd: numero(f.qtd),
        total: numero(f.total),
      }));
    const tot = totais.find((t) => (t.empresa_id ?? null) === empresaId);
    return {
      empresa_id: empresaId,
      nome,
      dias,
      fornecedores: forn,
      periodo_qtd: numero(tot?.qtd),
      periodo_total: numero(tot?.total),
    };
  };

  const grupos = lista(r.empresas).map((e) => grupo(numero(e.id), e.nome || `Empresa ${e.id}`));
  const temSemEmpresa =
    porDia.some((d) => d.empresa_id == null) ||
    fornecedores.some((f) => f.empresa_id == null) ||
    totais.some((t) => t.empresa_id == null);
  if (temSemEmpresa && !temEscopo) grupos.push(grupo(null, 'Sem empresa'));
  if (!grupos.length) grupos.push(grupo(null, 'Sem empresa'));

  // Visao de todas as empresas (rotulada como tal na tela), so para admin
  // com mais de um grupo. Dias somam por data; fornecedores somam pela
  // chave (CNPJ ou nome), a partir dos rankings de cada empresa.
  let todas = null;
  if (!temEscopo && grupos.length > 1) {
    const mapaDias = new Map();
    const mapaForn = new Map();
    for (const g of grupos) {
      for (const d of g.dias) {
        const atual = mapaDias.get(d.dia) || { dia: d.dia, qtd: 0, total: 0 };
        atual.qtd += d.qtd;
        atual.total += d.total;
        mapaDias.set(d.dia, atual);
      }
      for (const f of g.fornecedores) {
        const atual = mapaForn.get(f.chave) || { ...f, qtd: 0, total: 0 };
        atual.qtd += f.qtd;
        atual.total += f.total;
        mapaForn.set(f.chave, atual);
      }
    }
    todas = {
      empresa_id: 'todas',
      nome: 'Todas as empresas',
      dias: [...mapaDias.values()].sort((a, b) => a.dia.localeCompare(b.dia)),
      fornecedores: [...mapaForn.values()],
      periodo_qtd: grupos.reduce((s, g) => s + g.periodo_qtd, 0),
      periodo_total: grupos.reduce((s, g) => s + g.periodo_total, 0),
    };
  }

  return {
    periodo_dias: { de: deDias, ate: ateDias },
    periodo_fornecedores: { de: inicio },
    todas,
    grupos,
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

// Relatorio completo para o escritorio de contabilidade: cabecalho por nota,
// totais e links assinados das fotos (para anexar/imprimir junto).
export async function relatorioContabil(db, filtros = {}, empresaId = null) {
  const where = montarWhere(filtros, empresaId);
  const { rows } = await db.consultar(
    `SELECT n.*,
            (SELECT c.status FROM notafacil_contas c WHERE c.nota_id = n.id ORDER BY c.id LIMIT 1) AS conta_status,
            (SELECT c.tipo FROM notafacil_contas c WHERE c.nota_id = n.id ORDER BY c.id LIMIT 1) AS conta_tipo,
            (SELECT c.pago_em FROM notafacil_contas c WHERE c.nota_id = n.id ORDER BY c.id LIMIT 1) AS conta_pago_em
       FROM notafacil_notas n
       ${where.sql}
      ORDER BY n.data_emissao ASC, n.id ASC
      LIMIT 1000`,
    where.params
  );

  const arquivos = [];
  for (const linha of rows) {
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

  const notas = rows.map((linha) => {
    const nota = notaDaLinha(linha, true, assinadas);
    nota.conta_status = linha.conta_status || '';
    nota.conta_tipo = linha.conta_tipo || '';
    nota.conta_pago_em = linha.conta_pago_em || '';
    return nota;
  });

  let somaTotal = 0;
  let somaTributos = 0;
  let conferidas = 0;
  const categorias = new Map();
  const formas = new Map();
  const tipos = new Map();

  const acumular = (mapa, chave, valor) => {
    const rotulo = String(chave || '').trim() || 'Não informado';
    const atual = mapa.get(rotulo) || { chave: rotulo, qtd: 0, total: 0 };
    atual.qtd += 1;
    atual.total += valor;
    mapa.set(rotulo, atual);
  };

  for (const nota of notas) {
    somaTotal += nota.valor_total;
    somaTributos += nota.tributos_total;
    if (nota.conferida) conferidas += 1;
    acumular(categorias, nota.categoria, nota.valor_total);
    acumular(formas, nota.forma_pagamento, nota.valor_total);
    acumular(tipos, nota.tipo_documento, nota.valor_total);
  }

  const lista = (mapa) =>
    [...mapa.values()]
      .map((item) => ({ ...item, total: round2(item.total) }))
      .sort((a, b) => b.total - a.total);

  return {
    gerado_em: agoraISO(),
    truncado: rows.length >= 1000,
    total: {
      qtd: notas.length,
      total: round2(somaTotal),
      tributos: round2(somaTributos),
      media: notas.length ? round2(somaTotal / notas.length) : 0,
      conferidas,
      pendentes: notas.length - conferidas,
    },
    porCategoria: lista(categorias),
    porFormaPagamento: lista(formas),
    porTipo: lista(tipos),
    notas,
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
    'SELECT foto_arquivo, thumb_arquivo, pdf_arquivo FROM notafacil_notas WHERE empresa_id = $1',
    [id]
  );
  const { rows: fotosCaixa } = await db.consultar(
    "SELECT foto_fechamento FROM notafacil_caixas WHERE empresa_id = $1 AND foto_fechamento <> ''",
    [id]
  );
  for (const f of fotosCaixa) rows.push({ foto_arquivo: f.foto_fechamento, thumb_arquivo: '' });
  const { rows: comprovantes } = await db.consultar(
    "SELECT comprovante_arquivo FROM notafacil_conta_pagamentos WHERE empresa_id = $1 AND comprovante_arquivo <> ''",
    [id]
  );
  for (const f of comprovantes) rows.push({ foto_arquivo: f.comprovante_arquivo, thumb_arquivo: '' });
  const { rows: documentos } = await db.consultar(
    "SELECT documento_arquivo FROM notafacil_contas WHERE empresa_id = $1 AND documento_arquivo <> ''",
    [id]
  );
  for (const f of documentos) rows.push({ foto_arquivo: f.documento_arquivo, thumb_arquivo: '' });
  await db.consultar(
    'DELETE FROM notafacil_caixa_lancamentos WHERE caixa_id IN (SELECT id FROM notafacil_caixas WHERE empresa_id = $1)',
    [id]
  );
  await db.consultar('DELETE FROM notafacil_caixas WHERE empresa_id = $1', [id]);
  await db.consultar('DELETE FROM notafacil_notas WHERE empresa_id = $1', [id]);
  await db.consultar('DELETE FROM notafacil_conta_pagamentos WHERE empresa_id = $1', [id]);
  await db.consultar('DELETE FROM notafacil_contas WHERE empresa_id = $1', [id]);
  const { rowCount } = await db.consultar('DELETE FROM notafacil_empresas WHERE id = $1', [id]);
  return { removida: Boolean(rowCount), arquivos: rows };
}

export async function fotoPermitida(db, nome, empresaId = null) {
  const { rows } = await db.consultar(
    `SELECT empresa_id FROM notafacil_notas WHERE foto_arquivo = $1 OR thumb_arquivo = $1 OR pdf_arquivo = $1
     UNION ALL
     SELECT empresa_id FROM notafacil_caixas WHERE foto_fechamento = $1
     UNION ALL
     SELECT empresa_id FROM notafacil_conta_pagamentos WHERE comprovante_arquivo = $1
     UNION ALL
     SELECT empresa_id FROM notafacil_contas WHERE documento_arquivo = $1
     LIMIT 1`,
    [nome]
  );
  const linha = rows[0];
  if (!linha) return false;
  if (empresaId === null || empresaId === undefined) return true; // admin
  return numero(linha.empresa_id) === numero(empresaId);
}


// ---------- Contas a pagar / a receber (por CNPJ) ----------

export const CONTAS_TIPOS = ['pagar', 'receber'];
export const CONTAS_STATUS = ['aberta', 'parcial', 'paga', 'recebida', 'cancelada'];
export const PAGAMENTO_FORMAS = ['pix', 'boleto', 'cartao', 'dinheiro', 'transferencia', 'outro'];

function roundCentavos(valor) {
  return Math.round((Number(valor) || 0) * 100) / 100;
}

function pagamentoDaLinha(linha) {
  const arquivo = linha.comprovante_arquivo || '';
  return {
    id: numero(linha.id),
    conta_id: numero(linha.conta_id),
    valor: roundCentavos(linha.valor),
    data_pagamento: linha.data_pagamento || '',
    forma: PAGAMENTO_FORMAS.includes(linha.forma) ? linha.forma : 'outro',
    observacao: linha.observacao || '',
    comprovante_arquivo: arquivo,
    comprovante_nome: linha.comprovante_nome || '',
    comprovante_url: arquivo
      ? arquivo.toLowerCase().endsWith('.pdf')
        ? `/arquivos/${encodeURIComponent(arquivo)}`
        : `/fotos/${encodeURIComponent(arquivo)}`
      : '',
    criado_em: linha.criado_em,
  };
}

async function pagamentosDasContas(db, contaIds) {
  const mapa = new Map();
  if (!contaIds.length) return mapa;
  const { rows } = await db.consultar(
    'SELECT * FROM notafacil_conta_pagamentos WHERE conta_id = ANY($1::int[]) ORDER BY data_pagamento ASC, id ASC',
    [contaIds]
  );
  for (const linha of rows) {
    const p = pagamentoDaLinha(linha);
    if (!mapa.has(p.conta_id)) mapa.set(p.conta_id, []);
    mapa.get(p.conta_id).push(p);
  }
  return mapa;
}

// Preenche pago/saldo/pagamentos. Conta quitada pelo Quitar antigo (sem
// registro de pagamento) conta como paga por inteiro.
function completarConta(conta, pagamentos = []) {
  const pagoRegistrado = roundCentavos(pagamentos.reduce((s, p) => s + p.valor, 0));
  const quitadaLegado = !pagamentos.length && (conta.status === 'paga' || conta.status === 'recebida');
  const pago = quitadaLegado ? roundCentavos(conta.valor) : pagoRegistrado;
  conta.pagamentos = pagamentos;
  conta.pago = pago;
  conta.saldo = roundCentavos(Math.max(0, conta.valor - pago));
  return conta;
}

function soDigitos(valor, max = 30) {
  return String(valor ?? '').replace(/\D/g, '').slice(0, max);
}

function textoCurto(valor, max = 200) {
  return String(valor ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function contaDaLinha(linha) {
  return {
    id: numero(linha.id),
    empresa_id: linha.empresa_id === null || linha.empresa_id === undefined ? null : numero(linha.empresa_id),
    nota_id: linha.nota_id === null || linha.nota_id === undefined ? null : numero(linha.nota_id),
    tipo: CONTAS_TIPOS.includes(linha.tipo) ? linha.tipo : 'pagar',
    status: CONTAS_STATUS.includes(linha.status) ? linha.status : 'aberta',
    cnpj: linha.cnpj || '',
    contraparte: linha.contraparte || '',
    contraparte_cnpj: linha.contraparte_cnpj || '',
    descricao: linha.descricao || '',
    valor: numero(linha.valor),
    vencimento: linha.vencimento || '',
    emissao: linha.emissao || '',
    agendado_em: linha.agendado_em || '',
    pago_em: linha.pago_em || '',
    codigo_pagamento: linha.codigo_pagamento || '',
    codigo_tipo: linha.codigo_tipo || '',
    documento_arquivo: linha.documento_arquivo || '',
    documento_nome: linha.documento_nome || '',
    documento_url: linha.documento_arquivo
      ? linha.documento_arquivo.toLowerCase().endsWith('.pdf')
        ? `/arquivos/${encodeURIComponent(linha.documento_arquivo)}`
        : `/fotos/${encodeURIComponent(linha.documento_arquivo)}`
      : '',
    criado_em: linha.criado_em,
    atualizado_em: linha.atualizado_em,
  };
}

function escopoConta(condicoes, params, empresaId) {
  if (empresaId === null || empresaId === undefined) return;
  params.push(empresaId);
  condicoes.push(`empresa_id = \$${params.length}`);
}

export async function listarContas(db, filtros = {}, empresaId = null) {
  const condicoes = [];
  const params = [];

  if (filtros.tipo && CONTAS_TIPOS.includes(filtros.tipo)) {
    params.push(filtros.tipo);
    condicoes.push(`tipo = \$${params.length}`);
  }
  if (filtros.status && CONTAS_STATUS.includes(filtros.status)) {
    params.push(filtros.status);
    condicoes.push(`status = \$${params.length}`);
  }
  if (filtros.cnpj) {
    params.push(soDigitos(filtros.cnpj));
    condicoes.push(`cnpj = \$${params.length}`);
  }
  if (filtros.mes && /^\d{4}-\d{2}$/.test(filtros.mes)) {
    params.push(`${filtros.mes}%`);
    condicoes.push(`vencimento LIKE \$${params.length}`);
  }
  if (filtros.de) {
    params.push(filtros.de);
    condicoes.push(`vencimento >= \$${params.length}`);
  }
  if (filtros.ate) {
    params.push(filtros.ate);
    condicoes.push(`vencimento <= \$${params.length}`);
  }
  if (filtros.busca) {
    const tokens = normalizarBusca(filtros.busca).split(' ').filter(Boolean).slice(0, 8);
    for (const token of tokens) {
      params.push(`%${token}%`);
      condicoes.push(
        `(lower(contraparte) LIKE \$${params.length} OR lower(descricao) LIKE \$${params.length} OR replace(contraparte_cnpj, '.', '') LIKE \$${params.length} OR replace(contraparte_cnpj, '/', '') LIKE \$${params.length} OR contraparte_cnpj LIKE \$${params.length} OR replace(cnpj, '.', '') LIKE \$${params.length})`
      );
    }
  }

  escopoConta(condicoes, params, empresaId);
  const where = condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : '';

  const { rows } = await db.consultar(
    `SELECT * FROM notafacil_contas ${where} ORDER BY vencimento ASC, id DESC LIMIT 10000`,
    params
  );

  const contas = rows.map(contaDaLinha);
  const pagamentos = await pagamentosDasContas(db, contas.map((c) => c.id));
  for (const c of contas) completarConta(c, pagamentos.get(c.id) || []);
  const hoje = hojeBrasilISO();
  // Em aberto = aberta ou parcial com saldo; resumo soma só o saldo restante.
  const abertas = contas.filter((c) => (c.status === 'aberta' || c.status === 'parcial') && c.saldo > 0);
  const resumo = {
    total: contas.length,
    abertas: abertas.length,
    aPagar: roundCentavos(abertas.filter((c) => c.tipo === 'pagar').reduce((s, c) => s + c.saldo, 0)),
    aReceber: roundCentavos(abertas.filter((c) => c.tipo === 'receber').reduce((s, c) => s + c.saldo, 0)),
    vencidas: abertas.filter((c) => c.vencimento && c.vencimento < hoje).length,
  };
  return { contas, resumo };
}

export async function obterConta(db, id, empresaId = null) {
  const condicoes = ['id = \$1'];
  const params = [id];
  escopoConta(condicoes, params, empresaId);
  const { rows } = await db.consultar(`SELECT * FROM notafacil_contas WHERE ${condicoes.join(' AND ')}`, params);
  if (!rows[0]) return null;
  const conta = contaDaLinha(rows[0]);
  const pagamentos = await pagamentosDasContas(db, [conta.id]);
  return completarConta(conta, pagamentos.get(conta.id) || []);
}

export async function criarConta(db, entrada, empresaId = null, cnpjPadrao = '') {
  const tipo = CONTAS_TIPOS.includes(entrada?.tipo) ? entrada.tipo : 'pagar';
  const status = CONTAS_STATUS.includes(entrada?.status) ? entrada.status : 'aberta';
  const valor = numero(entrada?.valor, 0);
  const agora = agoraISO();
  const pagoEm = status === 'paga' || status === 'recebida'
    ? (safeData(entrada?.pago_em) || hojeBrasilISO())
    : '';
  const codigo = detectarCodigoPagamento(entrada?.codigo_pagamento);

  const { rows } = await db.consultar(
    `INSERT INTO notafacil_contas
      (empresa_id, nota_id, tipo, status, cnpj, contraparte, contraparte_cnpj, descricao, valor, vencimento, emissao, pago_em, codigo_pagamento, codigo_tipo, documento_arquivo, documento_nome, criado_em, atualizado_em)
     VALUES (\$1,\$2,\$3,\$4,\$5,\$6,\$7,\$8,\$9,\$10,\$11,\$12,\$13,\$14,\$15,\$16,\$17,\$17)
     RETURNING *`,
    [
      empresaId ?? null,
      entrada?.nota_id ? numero(entrada.nota_id) : null,
      tipo,
      status,
      soDigitos(entrada?.cnpj ?? cnpjPadrao),
      textoCurto(entrada?.contraparte, 200),
      soDigitos(entrada?.contraparte_cnpj, 30),
      textoCurto(entrada?.descricao, 500),
      valor,
      safeData(entrada?.vencimento),
      safeData(entrada?.emissao),
      pagoEm,
      codigo.codigo,
      codigo.tipo,
      textoCurto(entrada?.documento_arquivo, 200),
      textoCurto(entrada?.documento_nome, 200),
      agora,
    ]
  );
  return completarConta(contaDaLinha(rows[0]), []);
}

function safeData(valor) {
  const s = String(valor ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

export async function atualizarConta(db, id, entrada, empresaId = null) {
  const atual = await obterConta(db, id, empresaId);
  if (!atual) return null;

  const tipo = CONTAS_TIPOS.includes(entrada?.tipo) ? entrada.tipo : atual.tipo;
  let status = CONTAS_STATUS.includes(entrada?.status) ? entrada.status : atual.status;
  const valor = entrada?.valor !== undefined && Number.isFinite(Number(entrada.valor)) ? numero(entrada.valor) : atual.valor;
  const cnpj = entrada?.cnpj !== undefined ? soDigitos(entrada.cnpj) : atual.cnpj;
  const contraparte = entrada?.contraparte !== undefined ? textoCurto(entrada.contraparte, 200) : atual.contraparte;
  const contraparteCnpj = entrada?.contraparte_cnpj !== undefined ? soDigitos(entrada.contraparte_cnpj, 30) : atual.contraparte_cnpj;
  const descricao = entrada?.descricao !== undefined ? textoCurto(entrada.descricao, 500) : atual.descricao;
  const vencimento = entrada?.vencimento !== undefined ? safeData(entrada.vencimento) : atual.vencimento;
  const emissao = entrada?.emissao !== undefined ? safeData(entrada.emissao) : atual.emissao;
  const agendadoEm = entrada?.agendado_em !== undefined ? safeData(entrada.agendado_em) : (atual.agendado_em || '');
  let pagoEm = entrada?.pago_em !== undefined ? safeData(entrada.pago_em) : (atual.pago_em || '');
  const codigo = entrada?.codigo_pagamento !== undefined
    ? detectarCodigoPagamento(entrada.codigo_pagamento)
    : { codigo: atual.codigo_pagamento || '', tipo: atual.codigo_tipo || '' };
  // Com pagamentos registrados, a situação vem do saldo (parcial/quitada);
  // reabrir/quitar manual só vale pra conta sem registro (legado).
  if ((atual.pagamentos || []).length && status !== 'cancelada') {
    const pago = roundCentavos(atual.pagamentos.reduce((soma, pg) => soma + pg.valor, 0));
    status = pago >= roundCentavos(valor) - 0.005 ? (tipo === 'receber' ? 'recebida' : 'paga') : 'parcial';
    pagoEm = status === 'paga' || status === 'recebida'
      ? (atual.pagamentos[atual.pagamentos.length - 1]?.data_pagamento || pagoEm || hojeBrasilISO())
      : '';
  } else if (status === 'paga' || status === 'recebida') {
    if (!pagoEm) pagoEm = hojeBrasilISO();
  } else {
    pagoEm = '';
    if (status === 'parcial') status = 'aberta';
  }

  const condicoes = ['id = \$1'];
  const params = [id];
  escopoConta(condicoes, params, empresaId);

  const { rows } = await db.consultar(
    `UPDATE notafacil_contas
       SET tipo=\$${params.length + 1}, status=\$${params.length + 2}, cnpj=\$${params.length + 3},
           contraparte=\$${params.length + 4}, contraparte_cnpj=\$${params.length + 5}, descricao=\$${params.length + 6},
           valor=\$${params.length + 7}, vencimento=\$${params.length + 8}, emissao=\$${params.length + 9}, agendado_em=\$${params.length + 10},
           pago_em=\$${params.length + 11}, codigo_pagamento=\$${params.length + 12}, codigo_tipo=\$${params.length + 13}, atualizado_em=\$${params.length + 14}
     WHERE ${condicoes.join(' AND ')} RETURNING *`,
    [...params, tipo, status, cnpj, contraparte, contraparteCnpj, descricao, valor, vencimento, emissao, agendadoEm, pagoEm, codigo.codigo, codigo.tipo, agoraISO()]
  );
  return rows[0] ? completarConta(contaDaLinha(rows[0]), atual.pagamentos || []) : null;
}

// Recalcula status/pago_em da conta a partir dos pagamentos registrados.
async function recalcularConta(db, contaId) {
  const { rows } = await db.consultar('SELECT * FROM notafacil_contas WHERE id = \$1', [contaId]);
  if (!rows[0]) return null;
  const conta = contaDaLinha(rows[0]);
  const pagamentos = (await pagamentosDasContas(db, [contaId])).get(contaId) || [];
  const pago = roundCentavos(pagamentos.reduce((soma, pg) => soma + pg.valor, 0));
  let status = conta.status;
  let pagoEm = conta.pago_em || '';
  if (status !== 'cancelada') {
    if (!pagamentos.length) {
      if (status === 'parcial') status = 'aberta';
      if (status !== 'paga' && status !== 'recebida') pagoEm = '';
    } else if (pago >= roundCentavos(conta.valor) - 0.005) {
      status = conta.tipo === 'receber' ? 'recebida' : 'paga';
      pagoEm = pagamentos[pagamentos.length - 1].data_pagamento || hojeBrasilISO();
    } else {
      status = 'parcial';
      pagoEm = '';
    }
  }
  await db.consultar(
    'UPDATE notafacil_contas SET status = \$1, pago_em = \$2, atualizado_em = \$3 WHERE id = \$4',
    [status, pagoEm, agoraISO(), contaId]
  );
  conta.status = status;
  conta.pago_em = pagoEm;
  return completarConta(conta, pagamentos);
}

export async function registrarPagamento(db, contaId, entrada, empresaId = null) {
  const conta = await obterConta(db, contaId, empresaId);
  if (!conta) return null;
  if (conta.status === 'cancelada') throw new Error('Esta conta está cancelada.');
  const valor = roundCentavos(entrada?.valor);
  if (!(valor > 0)) throw new Error('Informe um valor de pagamento maior que zero.');
  if (valor > conta.saldo + 0.005) {
    throw new Error('O valor é maior que o saldo em aberto desta conta.');
  }
  const forma = PAGAMENTO_FORMAS.includes(entrada?.forma) ? entrada.forma : 'outro';
  const data = safeData(entrada?.data_pagamento) || hojeBrasilISO();
  const { rows } = await db.consultar(
    `INSERT INTO notafacil_conta_pagamentos
      (conta_id, empresa_id, valor, data_pagamento, forma, observacao, comprovante_arquivo, comprovante_nome, criado_em)
     VALUES (\$1,\$2,\$3,\$4,\$5,\$6,\$7,\$8,\$9) RETURNING *`,
    [
      conta.id,
      conta.empresa_id,
      valor,
      data,
      forma,
      textoCurto(entrada?.observacao, 500),
      textoCurto(entrada?.comprovante_arquivo, 200),
      textoCurto(entrada?.comprovante_nome, 200),
      agoraISO(),
    ]
  );
  const atualizada = await recalcularConta(db, conta.id);
  return { pagamento: pagamentoDaLinha(rows[0]), conta: atualizada };
}

export async function excluirPagamento(db, contaId, pagamentoId, empresaId = null) {
  const conta = await obterConta(db, contaId, empresaId);
  if (!conta) return null;
  const alvo = (conta.pagamentos || []).find((pg) => pg.id === Number(pagamentoId));
  if (!alvo) return null;
  await db.consultar('DELETE FROM notafacil_conta_pagamentos WHERE id = \$1 AND conta_id = \$2', [alvo.id, conta.id]);
  const atualizada = await recalcularConta(db, conta.id);
  return { conta: atualizada, comprovante_arquivo: alvo.comprovante_arquivo || '' };
}

export async function excluirConta(db, id, empresaId = null) {
  const conta = await obterConta(db, id, empresaId);
  if (!conta) return { excluida: false, comprovantes: [] };
  const comprovantes = [...(conta.pagamentos || []).map((pg) => pg.comprovante_arquivo), conta.documento_arquivo].filter(Boolean);
  await db.consultar('DELETE FROM notafacil_conta_pagamentos WHERE conta_id = \$1', [conta.id]);
  const condicoes = ['id = \$1'];
  const params = [id];
  escopoConta(condicoes, params, empresaId);
  const { rowCount } = await db.consultar(`DELETE FROM notafacil_contas WHERE ${condicoes.join(' AND ')}`, params);
  return { excluida: Boolean(rowCount), comprovantes };
}

// "Puxa as notas": cria contas a pagar a partir das notas do CNPJ/empresa
// que ainda nao viraram conta. Idempotente (indice unico em nota_id).
export async function importarContasDasNotas(db, empresaId = null, cnpj = '') {
  const condicoes = ['n.id NOT IN (SELECT nota_id FROM notafacil_contas WHERE nota_id IS NOT NULL)'];
  const params = [];
  if (empresaId !== null && empresaId !== undefined) {
    params.push(empresaId);
    condicoes.push(`n.empresa_id = \$${params.length}`);
  }

  const { rows } = await db.consultar(
    `SELECT n.* FROM notafacil_notas n WHERE ${condicoes.join(' AND ')} ORDER BY n.data_emissao DESC LIMIT 1000`,
    params
  );

  let criadas = 0;
  const meuCnpj = soDigitos(cnpj);
  for (const nota of rows) {
    const emissao = safeData(nota.data_emissao);
    // vencimento reconhecido (IA/duplicata) ou cai na emissao
    const vencimento = safeData(nota.vencimento) || emissao;
    // nota emitida PARA a empresa (destinatario = meu CNPJ) -> conta a receber
    const destinatario = soDigitos(nota.destinatario_cnpj, 30);
    const tipoConta = meuCnpj && destinatario && destinatario === meuCnpj ? 'receber' : 'pagar';
    const insercao = await db.consultar(
      `INSERT INTO notafacil_contas
        (empresa_id, nota_id, tipo, status, cnpj, contraparte, contraparte_cnpj, descricao, valor, vencimento, emissao, codigo_pagamento, codigo_tipo, criado_em, atualizado_em)
       VALUES (\$1,\$2,\$3,'aberta',\$4,\$5,\$6,\$7,\$8,\$9,\$10,\$11,\$12,\$13,\$13)
       ON CONFLICT DO NOTHING`,
      [
        empresaId ?? null,
        nota.id,
        tipoConta,
        meuCnpj,
        textoCurto(nota.emitente_nome, 200),
        soDigitos(nota.emitente_cnpj, 30),
        textoCurto(
          [nota.tipo_documento, nota.numero ? `nº ${nota.numero}` : '', nota.emitente_nome].filter(Boolean).join(' - '),
          500
        ),
        numero(nota.valor_total, 0),
        vencimento,
        emissao,
        detectarCodigoPagamento(nota.codigo_pagamento).codigo,
        detectarCodigoPagamento(nota.codigo_pagamento).tipo,
        agoraISO(),
      ]
    );
    criadas += insercao.rowCount || 0;
  }
  return criadas;
}

// Grava o código pra pagar numa conta existente (Buscar código / QR).
// Não sobrescreve código existente sem confirmação explícita.
export async function definirCodigoConta(db, id, codigoBruto, empresaId = null, opcoes = {}) {
  const conta = await obterConta(db, id, empresaId);
  if (!conta) return null;
  const detectado = detectarCodigoPagamento(codigoBruto);
  if (!detectado.codigo) {
    const erro = new Error(detectado.motivo || 'Nenhum código válido foi encontrado.');
    erro.codigo = 'codigo-invalido';
    throw erro;
  }
  if (conta.codigo_pagamento && conta.codigo_pagamento !== detectado.codigo && !opcoes.sobrescrever) {
    const erro = new Error('Esta conta já tem um código salvo. Confirme para substituir.');
    erro.codigo = 'codigo-existente';
    erro.conta = conta;
    throw erro;
  }
  const condicoes = ['id = \$1'];
  const params = [id];
  escopoConta(condicoes, params, empresaId);
  await db.consultar(
    `UPDATE notafacil_contas SET codigo_pagamento = $${params.length + 1},
       codigo_tipo = $${params.length + 2}, atualizado_em = $${params.length + 3}
     WHERE ${condicoes.join(' AND ')}`,
    [...params, detectado.codigo, detectado.tipo, agoraISO()]
  );
  return obterConta(db, id, empresaId);
}

// Completa conta que já existia com código/documento que faltavam (ex.:
// escanear o mesmo boleto de novo, agora com QR legível). Devolve true
// se o documento foi aproveitado.
async function completarContaExistente(db, conta, nota) {
  const codigo = detectarCodigoPagamento(nota?.codigo_pagamento || '');
  let documentoAproveitado = false;
  const campos = [];
  const params = [conta.id];
  if (!conta.codigo_pagamento && codigo.codigo) {
    params.push(codigo.codigo, codigo.tipo);
    campos.push(`codigo_pagamento = $${params.length - 1}`, `codigo_tipo = $${params.length}`);
  }
  if (!conta.documento_arquivo && nota?.documento_arquivo) {
    params.push(textoCurto(nota.documento_arquivo, 200), textoCurto(nota.documento_nome, 200));
    campos.push(`documento_arquivo = $${params.length - 1}`, `documento_nome = $${params.length}`);
    documentoAproveitado = true;
  }
  if (campos.length) {
    params.push(agoraISO());
    campos.push(`atualizado_em = $${params.length}`);
    await db.consultar(
      `UPDATE notafacil_contas SET ${campos.join(', ')} WHERE id = \$1`,
      params
    );
  }
  return documentoAproveitado;
}

// Conta reconhecida pela IA a partir de uma nota (foto ou nota ja salva).
// Usa vencimento/duplicata + destinatario para classificar pagar/receber.
export async function criarContaDaNotaIA(db, nota, empresaId = null, cnpj = '') {
  const meuCnpj = soDigitos(cnpj);
  const destinatario = soDigitos(nota?.destinatario_cnpj, 30);
  const tipo = meuCnpj && destinatario && destinatario === meuCnpj ? 'receber' : 'pagar';
  const emissao = safeData(nota?.emissao || nota?.data_emissao);
  const duplicatas = Array.isArray(nota?.duplicatas) ? nota.duplicatas : [];
  const vencimento =
    safeData(nota?.vencimento) ||
    (duplicatas[0] && safeData(duplicatas[0].vencimento)) ||
    emissao;

  const notaId = nota?.id ? numero(nota.id) : null;
  const codigoDetectado = detectarCodigoPagamento(nota?.codigo_pagamento || '');

  // Duplicidade: mesma nota, ou mesmo código de pagamento (escanear o
  // mesmo boleto de novo) dentro do escopo da empresa.
  let existente = null;
  if (notaId) {
    const condicoes = ['nota_id = \$1'];
    const params = [notaId];
    escopoConta(condicoes, params, empresaId);
    const { rows } = await db.consultar(
      `SELECT * FROM notafacil_contas WHERE ${condicoes.join(' AND ')} LIMIT 1`,
      params
    );
    if (rows[0]) existente = contaDaLinha(rows[0]);
  }
  if (!existente && codigoDetectado.codigo) {
    const condicoes = ['codigo_pagamento = \$1', "status <> 'cancelada'"];
    const params = [codigoDetectado.codigo];
    escopoConta(condicoes, params, empresaId);
    const { rows } = await db.consultar(
      `SELECT * FROM notafacil_contas WHERE ${condicoes.join(' AND ')} ORDER BY id DESC LIMIT 1`,
      params
    );
    if (rows[0]) existente = contaDaLinha(rows[0]);
  }
  if (existente) {
    const documentoAproveitado = await completarContaExistente(db, existente, nota);
    const completa = await obterConta(db, existente.id, empresaId);
    return { jaExistia: true, contas: completa ? [completa] : [], documentoAproveitado };
  }

  const contraparte = textoCurto(nota?.contraparte || nota?.emitente_nome || '', 200);
  const contraparteCnpj = soDigitos(nota?.contraparte_cnpj || nota?.emitente_cnpj, 30);
  const descricao = textoCurto(
    nota?.descricao ||
      [nota?.tipo_documento, nota?.numero ? `nº ${nota.numero}` : '', contraparte].filter(Boolean).join(' - '),
    500
  );

  const conta = await criarConta(
    db,
    {
      tipo,
      status: 'aberta',
      cnpj: meuCnpj,
      contraparte,
      contraparte_cnpj: contraparteCnpj,
      descricao,
      valor: numero(nota?.valor ?? nota?.valor_total, 0),
      vencimento,
      emissao,
      codigo_pagamento: nota?.codigo_pagamento || '',
      documento_arquivo: nota?.documento_arquivo || '',
      documento_nome: nota?.documento_nome || '',
      nota_id: notaId,
    },
    empresaId,
    meuCnpj
  );
  return { jaExistia: false, contas: [conta], documentoAproveitado: Boolean(nota?.documento_arquivo) };
}


// ---------- Caixa manual (abertura, lançamentos e fechamento) ----------

export const CAIXA_LANCAMENTOS = ['entrada', 'saida'];

function round2(valor) {
  return Math.round((Number(valor) || 0) * 100) / 100;
}

function caixaLinha(linha) {
  if (!linha) return null;
  return {
    id: numero(linha.id),
    empresa_id: numero(linha.empresa_id),
    status: linha.status === 'fechado' ? 'fechado' : 'aberto',
    data_referencia: linha.data_referencia || '',
    saldo_inicial: numero(linha.saldo_inicial),
    aberto_em: linha.aberto_em || '',
    aberto_por: linha.aberto_por || '',
    fechado_em: linha.fechado_em || '',
    fechado_por: linha.fechado_por || '',
    observacoes: linha.observacoes || '',
    total_notas: numero(linha.total_notas),
    total_contas_pagas: numero(linha.total_contas_pagas),
    total_contas_recebidas: numero(linha.total_contas_recebidas),
    total_entradas_manuais: numero(linha.total_entradas_manuais),
    total_saidas_manuais: numero(linha.total_saidas_manuais),
    saldo_final: numero(linha.saldo_final),
    foto_fechamento: linha.foto_fechamento || '',
    foto_fechamento_url: linha.foto_fechamento
      ? `/fotos/${encodeURIComponent(linha.foto_fechamento)}`
      : '',
    criado_em: linha.criado_em,
    atualizado_em: linha.atualizado_em,
  };
}

function lancamentoDaLinha(linha) {
  return {
    id: numero(linha.id),
    caixa_id: numero(linha.caixa_id),
    tipo: CAIXA_LANCAMENTOS.includes(linha.tipo) ? linha.tipo : 'entrada',
    descricao: linha.descricao || '',
    valor: numero(linha.valor),
    criado_em: linha.criado_em,
  };
}

export async function caixaAberto(db, empresaId) {
  const { rows } = await db.consultar(
    `SELECT * FROM notafacil_caixas WHERE empresa_id = \$1 AND status = 'aberto'
      ORDER BY id DESC LIMIT 1`,
    [empresaId]
  );
  return rows[0] ? caixaLinha(rows[0]) : null;
}

export async function obterCaixa(db, empresaId, id) {
  const { rows } = await db.consultar(
    'SELECT * FROM notafacil_caixas WHERE empresa_id = \$1 AND id = \$2 LIMIT 1',
    [empresaId, id]
  );
  return rows[0] ? caixaLinha(rows[0]) : null;
}

export async function listarCaixas(db, empresaId, limite = 30) {
  const { rows } = await db.consultar(
    `SELECT * FROM notafacil_caixas WHERE empresa_id = \$1 AND status = 'fechado'
      ORDER BY fechado_em DESC, id DESC LIMIT \$2`,
    [empresaId, Math.min(Math.max(Number(limite) || 30, 1), 100)]
  );
  return rows.map(caixaLinha);
}

export async function abrirCaixa(db, empresaId, entrada = {}, por = '') {
  const aberto = await caixaAberto(db, empresaId);
  if (aberto) return { jaAberto: true, caixa: aberto };

  const dataReferencia = safeData(entrada?.data_referencia) || hojeBrasilISO();
  const saldoInicial = round2(entrada?.saldo_inicial);
  const agora = agoraISO();

  try {
    const { rows } = await db.consultar(
      `INSERT INTO notafacil_caixas
        (empresa_id, status, data_referencia, saldo_inicial, aberto_em, aberto_por,
         observacoes, criado_em, atualizado_em)
       VALUES (\$1,'aberto',\$2,\$3,\$4,\$5,\$6,\$4,\$4)
       RETURNING *`,
      [empresaId, dataReferencia, saldoInicial, agora, textoCurto(por, 60), textoCurto(entrada?.observacoes, 500)]
    );
    return { jaAberto: false, caixa: caixaLinha(rows[0]) };
  } catch (erro) {
    if (erro?.code === '23505' || String(erro?.message || '').includes('UNIQUE')) {
      const existente = await caixaAberto(db, empresaId);
      return { jaAberto: true, caixa: existente };
    }
    throw erro;
  }
}

export async function adicionarLancamento(db, empresaId, caixaId, entrada = {}) {
  const caixa = await obterCaixa(db, empresaId, caixaId);
  if (!caixa) return null;
  if (caixa.status !== 'aberto') throw new Error('Este caixa já está fechado.');

  const tipo = CAIXA_LANCAMENTOS.includes(entrada?.tipo) ? entrada.tipo : 'entrada';
  const valor = round2(entrada?.valor);
  if (!(valor > 0)) throw new Error('Informe um valor maior que zero.');
  const descricao = textoCurto(entrada?.descricao, 200);

  const { rows } = await db.consultar(
    `INSERT INTO notafacil_caixa_lancamentos (caixa_id, tipo, descricao, valor, criado_em)
     VALUES (\$1,\$2,\$3,\$4,\$5) RETURNING *`,
    [caixaId, tipo, descricao, valor, agoraISO()]
  );
  return lancamentoDaLinha(rows[0]);
}

export async function excluirLancamento(db, empresaId, caixaId, lancamentoId) {
  const caixa = await obterCaixa(db, empresaId, caixaId);
  if (!caixa || caixa.status !== 'aberto') return false;
  const { rowCount } = await db.consultar(
    'DELETE FROM notafacil_caixa_lancamentos WHERE id = \$1 AND caixa_id = \$2',
    [lancamentoId, caixaId]
  );
  return Boolean(rowCount);
}

export async function excluirCaixa(db, empresaId, caixaId) {
  const caixa = await obterCaixa(db, empresaId, caixaId);
  if (!caixa) return { ok: false, foto: '' };
  await db.consultar('DELETE FROM notafacil_caixa_lancamentos WHERE caixa_id = $1', [caixaId]);
  const { rowCount } = await db.consultar(
    'DELETE FROM notafacil_caixas WHERE id = $1 AND empresa_id = $2',
    [caixaId, empresaId]
  );
  return { ok: Boolean(rowCount), foto: rowCount ? caixa.foto_fechamento || '' : '' };
}

async function lancamentosDoCaixa(db, caixaId) {
  const { rows } = await db.consultar(
    'SELECT * FROM notafacil_caixa_lancamentos WHERE caixa_id = \$1 ORDER BY id ASC',
    [caixaId]
  );
  return rows.map(lancamentoDaLinha);
}

export async function resumoCaixa(db, caixa) {
  if (!caixa) return null;
  const dataRef = caixa.data_referencia || hojeBrasilISO();

  const [notasRes, contasRes, lancamentos] = await Promise.all([
    db.consultar(
      `SELECT n.id, n.emitente_nome, n.numero, n.valor_total, n.forma_pagamento, n.categoria,
              EXISTS (SELECT 1 FROM notafacil_contas c WHERE c.nota_id = n.id) AS tem_conta
         FROM notafacil_notas n
        WHERE n.empresa_id = \$1 AND n.data_emissao = \$2
        ORDER BY n.id DESC`,
      [caixa.empresa_id, dataRef]
    ),
    // Pagamentos registrados no dia + contas quitadas pelo Quitar antigo
    // (sem registro) com pago_em no dia. Sem dupla contagem: conta com
    // pagamento registrado entra só pelos pagamentos.
    db.consultar(
      `SELECT c.*, pg.valor AS valor_pago_dia, pg.forma AS forma_pagamento_dia
         FROM notafacil_conta_pagamentos pg
         JOIN notafacil_contas c ON c.id = pg.conta_id
        WHERE pg.empresa_id = \$1 AND pg.data_pagamento = \$2
       UNION ALL
       SELECT c.*, c.valor AS valor_pago_dia, '' AS forma_pagamento_dia
         FROM notafacil_contas c
        WHERE c.empresa_id = \$1 AND c.status IN ('paga','recebida')
          AND substr(c.pago_em, 1, 10) = \$2
          AND NOT EXISTS (SELECT 1 FROM notafacil_conta_pagamentos pg WHERE pg.conta_id = c.id)
        ORDER BY id DESC`,
      [caixa.empresa_id, dataRef]
    ),
    lancamentosDoCaixa(db, caixa.id),
  ]);

  const notas = notasRes.rows.map((linha) => ({
    id: numero(linha.id),
    emitente_nome: linha.emitente_nome || '',
    numero: linha.numero || '',
    valor_total: numero(linha.valor_total),
    forma_pagamento: linha.forma_pagamento || '',
    categoria: linha.categoria || '',
    tem_conta: Boolean(linha.tem_conta),
  }));

  const contas = contasRes.rows.map((linha) => {
    const c = contaDaLinha(linha);
    c.valor = roundCentavos(linha.valor_pago_dia); // valor que entrou/saiu no dia
    c.forma_pagamento_dia = linha.forma_pagamento_dia || '';
    return c;
  });
  const contasPagas = contas.filter((c) => c.tipo === 'pagar');
  const contasRecebidas = contas.filter((c) => c.tipo === 'receber');

  const notasSemConta = notas.filter((n) => !n.tem_conta);
  const soma = (lista, campo) => round2(lista.reduce((total, item) => total + numero(item[campo]), 0));

  const totalNotas = soma(notasSemConta, 'valor_total');
  const totalContasPagas = soma(contasPagas, 'valor');
  const totalContasRecebidas = soma(contasRecebidas, 'valor');
  const totalEntradasManuais = soma(lancamentos.filter((l) => l.tipo === 'entrada'), 'valor');
  const totalSaidasManuais = soma(lancamentos.filter((l) => l.tipo === 'saida'), 'valor');

  const saldoFinal = round2(
    caixa.saldo_inicial + totalContasRecebidas + totalEntradasManuais
      - totalContasPagas - totalNotas - totalSaidasManuais
  );

  return {
    ...caixa,
    notas,
    notas_sem_conta: notasSemConta.length,
    contas_pagas: contasPagas,
    contas_recebidas: contasRecebidas,
    lancamentos,
    resumo: {
      saldo_inicial: caixa.saldo_inicial,
      total_notas: totalNotas,
      total_contas_pagas: totalContasPagas,
      total_contas_recebidas: totalContasRecebidas,
      total_entradas_manuais: totalEntradasManuais,
      total_saidas_manuais: totalSaidasManuais,
      saldo_final: saldoFinal,
    },
  };
}

export async function fecharCaixa(db, empresaId, caixaId, entrada = {}, por = '') {
  const caixa = await obterCaixa(db, empresaId, caixaId);
  if (!caixa) return null;
  if (caixa.status !== 'aberto') throw new Error('Este caixa já está fechado.');

  const detalhe = await resumoCaixa(db, caixa);
  const r = detalhe.resumo;
  const agora = agoraISO();

  const { rows } = await db.consultar(
    `UPDATE notafacil_caixas
        SET status = 'fechado', fechado_em = \$1, fechado_por = \$2,
            observacoes = CASE WHEN \$3 <> '' THEN \$3 ELSE observacoes END,
            total_notas = \$4, total_contas_pagas = \$5, total_contas_recebidas = \$6,
            total_entradas_manuais = \$7, total_saidas_manuais = \$8, saldo_final = \$9,
            foto_fechamento = CASE WHEN \$12 <> '' THEN \$12 ELSE foto_fechamento END,
            atualizado_em = \$1
      WHERE id = \$10 AND empresa_id = \$11 AND status = 'aberto'
      RETURNING *`,
    [
      agora,
      textoCurto(por, 60),
      textoCurto(entrada?.observacoes, 500),
      r.total_notas,
      r.total_contas_pagas,
      r.total_contas_recebidas,
      r.total_entradas_manuais,
      r.total_saidas_manuais,
      r.saldo_final,
      caixaId,
      empresaId,
      textoCurto(entrada?.foto_fechamento, 200),
    ]
  );
  return rows[0] ? caixaLinha(rows[0]) : null;
}


