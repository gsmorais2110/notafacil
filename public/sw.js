// Service worker do NotaFácil (PWA instalável).
// Regra de ouro: só arquivos estáticos entram em cache. API, fotos e
// qualquer resposta com dados da empresa NUNCA são cacheadas — passam
// direto para a rede, como se o service worker não existisse.
const VERSAO = 'notafacil-v2';
const CACHE_ESTATICO = `${VERSAO}-estatico`;
const CACHE_PAGINAS = `${VERSAO}-paginas`;

const PRE_CACHE = [
  '/entrar',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icone-192.png',
  '/icons/icone-512.png',
  '/icons/icone-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/icons/icone-escanear-192.png',
  '/icons/icone-escanear-512.png',
  '/icons/apple-touch-escanear.png',
  '/manifest-escanear.webmanifest',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE_ESTATICO)
      .then((cache) => cache.addAll(PRE_CACHE))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nomes) =>
        Promise.all(
          nomes.filter((nome) => !nome.startsWith(VERSAO)).map((nome) => caches.delete(nome))
        )
      )
      .then(() => self.clients.claim())
  );
});

function ehEstaticoComHash(caminho) {
  // Assets compilados têm hash no nome e ícones não mudam sem novo deploy.
  return caminho.startsWith('/assets/') || caminho.startsWith('/icons/');
}

function ehEstatico(caminho) {
  return (
    caminho === '/styles.css' ||
    caminho === '/views.css' ||
    caminho === '/manifest.webmanifest' ||
    caminho === '/manifest-escanear.webmanifest' ||
    caminho === '/favicon.svg' ||
    caminho.startsWith('/js/')
  );
}

async function cacheFirst(requisicao) {
  const cache = await caches.open(CACHE_ESTATICO);
  const guardado = await cache.match(requisicao);
  if (guardado) return guardado;
  const resposta = await fetch(requisicao);
  if (resposta.ok) cache.put(requisicao, resposta.clone());
  return resposta;
}

async function networkFirst(requisicao, nomeCache) {
  const cache = await caches.open(nomeCache);
  try {
    const resposta = await fetch(requisicao);
    if (resposta.ok) cache.put(requisicao, resposta.clone());
    return resposta;
  } catch (erro) {
    const guardado = await cache.match(requisicao);
    if (guardado) return guardado;
    throw erro;
  }
}

self.addEventListener('fetch', (evento) => {
  const requisicao = evento.request;
  if (requisicao.method !== 'GET') return;

  const url = new URL(requisicao.url);
  if (url.origin !== self.location.origin) return;

  // Dados nunca entram em cache: API e fotos vão sempre à rede.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/fotos/')) return;

  if (ehEstaticoComHash(url.pathname)) {
    evento.respondWith(cacheFirst(requisicao));
    return;
  }

  if (requisicao.mode === 'navigate') {
    // HTML sempre fresco (aponta para os assets do deploy atual);
    // sem rede, cai para a última página guardada ou a tela de entrar.
    evento.respondWith(
      networkFirst(requisicao, CACHE_PAGINAS).catch(async () => {
        const cache = await caches.open(CACHE_PAGINAS);
        return (await cache.match('/entrar')) || Response.error();
      })
    );
    return;
  }

  if (ehEstatico(url.pathname)) {
    evento.respondWith(networkFirst(requisicao, CACHE_ESTATICO));
  }
});
