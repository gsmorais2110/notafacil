// Copia notas, configurações e fotos do banco local (SQLite) para o Supabase.
// Uso: node src/migrar-sqlite.mjs
// Requer o .env preenchido e a pasta data/ com o notafacil.db antigo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { abrirBanco, stringConexao } from './db.mjs';
import { enviarImagem, garantirBucket, storageConfigurado } from './storage.mjs';

const AQUI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

try {
  process.loadEnvFile(path.join(AQUI, '.env'));
} catch {
  // .env é opcional
}

const PASTA_DADOS = process.env.NOTAFACIL_DATA
  ? path.resolve(process.env.NOTAFACIL_DATA)
  : path.join(AQUI, 'data');
const ARQUIVO_SQLITE = path.join(PASTA_DADOS, 'notafacil.db');
const PASTA_FOTOS = path.join(PASTA_DADOS, 'fotos');

const MIMES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function abrirSqlite() {
  if (!fs.existsSync(ARQUIVO_SQLITE)) {
    throw new Error(`Banco local não encontrado em ${ARQUIVO_SQLITE}.`);
  }
  return new DatabaseSync(ARQUIVO_SQLITE, { readOnly: true });
}

async function subirFoto(nome) {
  if (!nome) return;
  const arquivo = path.join(PASTA_FOTOS, nome);
  if (!fs.existsSync(arquivo)) {
    console.warn(`  ! foto ausente: ${nome}`);
    return;
  }
  const ext = path.extname(nome).toLowerCase();
  const mime = MIMES[ext] || 'application/octet-stream';
  await enviarImagem(nome, fs.readFileSync(arquivo), mime);
}

async function principal() {
  if (!stringConexao()) {
    throw new Error('DATABASE_URL não configurada no .env.');
  }
  if (!storageConfigurado()) {
    throw new Error('SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY precisam estar no .env.');
  }

  const local = abrirSqlite();
  const remoto = await abrirBanco();
  await garantirBucket();

  try {
    const config = local.prepare('SELECT chave, valor FROM config').all();
    for (const linha of config) {
      await remoto.consultar(
        `INSERT INTO notafacil_config (chave, valor) VALUES ($1, $2)
         ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`,
        [linha.chave, String(linha.valor ?? '')]
      );
    }
    console.log(`Configurações copiadas: ${config.length}`);

    const notas = local.prepare('SELECT * FROM notas ORDER BY id').all();
    let copiadas = 0;
    let puladas = 0;
    let fotos = 0;

    for (const nota of notas) {
      const existe = await remoto.consultar('SELECT 1 FROM notafacil_notas WHERE id = $1', [nota.id]);
      if (existe.rowCount) {
        puladas += 1;
        continue;
      }

      for (const nome of new Set([nota.foto_arquivo, nota.thumb_arquivo])) {
        if (nome) await subirFoto(nome);
        if (nome) fotos += 1;
      }

      await remoto.consultar(
        `INSERT INTO notafacil_notas (
          id, tipo_documento, emitente_nome, emitente_cnpj, numero, serie, chave_acesso,
          data_emissao, valor_total, tributos_total, forma_pagamento, categoria,
          observacoes, itens_json, tributos_json, alertas_json, foto_arquivo,
          thumb_arquivo, conferida, busca, criado_em, atualizado_em
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
        [
          nota.id,
          nota.tipo_documento,
          nota.emitente_nome,
          nota.emitente_cnpj,
          nota.numero,
          nota.serie,
          nota.chave_acesso,
          nota.data_emissao,
          nota.valor_total,
          nota.tributos_total,
          nota.forma_pagamento,
          nota.categoria,
          nota.observacoes,
          nota.itens_json,
          nota.tributos_json,
          nota.alertas_json,
          nota.foto_arquivo,
          nota.thumb_arquivo || nota.foto_arquivo,
          Boolean(nota.conferida),
          nota.busca,
          nota.criado_em,
          nota.atualizado_em,
        ]
      );
      copiadas += 1;
    }

    await remoto.consultar(
      `SELECT setval(
         pg_get_serial_sequence('notafacil_notas', 'id'),
         COALESCE((SELECT MAX(id) FROM notafacil_notas), 1),
         (SELECT COUNT(*) > 0 FROM notafacil_notas)
       )`
    );

    console.log(`Notas copiadas: ${copiadas} (já existiam: ${puladas})`);
    console.log(`Fotos enviadas: ${fotos}`);
    console.log('Migração concluída.');
  } finally {
    local.close();
    await remoto.fechar();
  }
}

principal().catch((erro) => {
  console.error('Falha na migração:', erro.message);
  process.exitCode = 1;
});
