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

// ---------------------------------------------------------------------------
// Links assinados
//
// O navegador busca as fotos direto no Supabase (mesma regiao dos dados), sem
// passar pelo servidor do Render. Isso tira dois saltos por imagem.
// O bucket continua privado: a URL expira em 1 hora.
// ---------------------------------------------------------------------------

const VALIDADE_SEGUNDOS = 3600;
const MARGEM_SEGUNDOS = 300;
const cacheAssinadas = new Map(); // nome -> { url, expiraEm }

function urlAbsoluta(assinada) {
  if (/^https?:\/\//i.test(assinada)) return assinada;
  return `${urlBase()}/storage/v1${assinada.startsWith('/') ? '' : '/'}${assinada}`;
}

export async function assinarImagens(nomes = []) {
  const mapa = new Map();
  if (!storageConfigurado() || !nomes.length) return mapa;

  const agora = Date.now();
  const faltando = [];

  for (const nome of nomes) {
    const guardada = cacheAssinadas.get(nome);
    if (guardada && guardada.expiraEm > agora) mapa.set(nome, guardada.url);
    else faltando.push(nome);
  }

  if (!faltando.length) return mapa;

  try {
    const resposta = await fetch(
      `${urlBase()}/storage/v1/object/sign/${encodeURIComponent(nomeBucket())}`,
      {
        method: 'POST',
        headers: cabecalhos({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ expiresIn: VALIDADE_SEGUNDOS, paths: faltando }),
      }
    );

    if (!resposta.ok) {
      console.warn(`[storage] nao foi possivel assinar ${faltando.length} foto(s) (${resposta.status}).`);
      return mapa;
    }

    const lista = await resposta.json();
    if (!Array.isArray(lista)) return mapa;

    for (const item of lista) {
      if (!item || !item.path || !item.signedURL) continue;
      const endereco = urlAbsoluta(item.signedURL);
      mapa.set(item.path, endereco);
      cacheAssinadas.set(item.path, {
        url: endereco,
        expiraEm: agora + (VALIDADE_SEGUNDOS - MARGEM_SEGUNDOS) * 1000,
      });
    }
  } catch (erro) {
    console.warn('[storage] falha ao assinar fotos:', erro.message);
  }

  return mapa;
}
