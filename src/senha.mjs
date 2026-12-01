// Troca a senha de acesso direto no banco, útil quando a senha é esquecida.
// Uso: node src/senha.mjs "minha nova senha"
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirBanco } from './db.mjs';
import { definirSenha } from './auth.mjs';

const AQUI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

try {
  process.loadEnvFile(path.join(AQUI, '.env'));
} catch {
  // .env é opcional
}

const senha = process.argv[2];

if (!senha) {
  console.error('Informe a nova senha. Exemplo:');
  console.error('  node src/senha.mjs "minha nova senha"');
  process.exit(1);
}

let db;
try {
  db = await abrirBanco();
  await definirSenha(db, senha);
  console.log('Senha atualizada. Todas as sessões abertas foram encerradas.');
} catch (erro) {
  console.error(erro.message);
  process.exitCode = 1;
} finally {
  await db?.fechar();
}
