// Fotos no Supabase Storage, acessadas pelo servidor com a chave de serviço.
// O bucket é privado: o navegador só recebe as imagens pela rota /fotos do NotaFácil.
//
// As variáveis são lidas a cada uso (e não na importação), porque o .env
// é carregado depois que os módulos são importados.

function urlBase() {
  return String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
}

function chave() {
  return String(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || ''
  ).trim();
}

export function nomeBucket() {
  return String(process.env.SUPABASE_BUCKET || 'notafacil').trim();
}

export function storageConfigurado() {
  return Boolean(urlBase() && chave());
}

function url(objeto) {
  return `${urlBase()}/storage/v1/object/${encodeURIComponent(nomeBucket())}/${encodeURIComponent(objeto)}`;
}

function cabecalhos(extra = {}) {
  return {
    Authorization: `Bearer ${chave()}`,
    apikey: chave(),
    ...extra,
  };
}

export async function garantirBucket() {
  if (!storageConfigurado()) {
    throw new Error(
      'Armazenamento não configurado. Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env.'
    );
  }
  try {
    const resposta = await fetch(`${urlBase()}/storage/v1/bucket`, {
      method: 'POST',
      headers: cabecalhos({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ id: nomeBucket(), name: nomeBucket(), public: false }),
    });
    if (!resposta.ok) {
      const texto = await resposta.text();
      if (!/already exists|duplicate|já existe/i.test(texto)) {
        console.warn(`[storage] não foi possível criar o bucket (${resposta.status}).`);
      }
    }
  } catch (erro) {
    console.warn('[storage] falha ao verificar o bucket:', erro.message);
  }
}

export async function enviarImagem(nome, buffer, contentType) {
  const resposta = await fetch(url(nome), {
    method: 'POST',
    headers: cabecalhos({
      'Content-Type': contentType,
      'x-upsert': 'true',
      'cache-control': 'max-age=31536000',
    }),
    body: buffer,
  });
  if (!resposta.ok) {
    const texto = (await resposta.text()).slice(0, 300);
    throw new Error(`Falha ao enviar a foto para a nuvem (${resposta.status}): ${texto}`);
  }
  return nome;
}

export async function lerImagem(nome) {
  const resposta = await fetch(url(nome), { headers: cabecalhos() });
  if (!resposta.ok) return null;
  return {
    buffer: Buffer.from(await resposta.arrayBuffer()),
    contentType: resposta.headers.get('content-type') || 'application/octet-stream',
  };
}

export async function removerImagem(nome) {
  try {
    const resposta = await fetch(url(nome), { method: 'DELETE', headers: cabecalhos() });
    return resposta.ok;
  } catch {
    return false;
  }
}
