/* Service worker: guarda o site no aparelho para abrir rápido e sem internet. */
const VERSION = 'v23';
const CORE_CACHE = 'roteiro-core-' + VERSION;
const EXT_CACHE = 'roteiro-ext-' + VERSION;
const CORE = [
  './',
  './index.html',
  './styles.css?v=16',
  './data.js?v=9',
  './sync-merge.js?v=4',
  './app-v17.js',
  './vendor/leaflet/leaflet.js',
  './vendor/leaflet/leaflet.css',
  './vendor/qrcode/qrcode.js',
  './manifest.webmanifest',
  './covers/paris.jpg',
  './covers/interlaken.jpg',
  './covers/florenca.jpg',
  './covers/roma.jpg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CORE_CACHE)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith('roteiro-') && k !== CORE_CACHE && k !== EXT_CACHE)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request, fallbackUrl) {
  try {
    const res = await fetch(request);
    if (res && res.ok) {
      const copy = res.clone();
      caches.open(CORE_CACHE).then((cache) => cache.put('./index.html', copy));
    }
    return res;
  } catch (err) {
    const cached = await caches.match(fallbackUrl);
    if (cached) return cached;
    return new Response('Sem conexão', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res && res.ok) {
    const copy = res.clone();
    caches.open(CORE_CACHE).then((cache) => cache.put(request, copy));
  }
  return res;
}

async function staleWhileRevalidate(request) {
  const cached = await caches.match(request);
  const network = fetch(request).then((res) => {
    if (res && (res.ok || res.type === 'opaque')) {
      const copy = res.clone();
      caches.open(EXT_CACHE).then((cache) => cache.put(request, copy));
    }
    return res;
  }).catch(() => null);
  if (cached) return cached;
  const res = await network;
  return res || new Response('', { status: 504 });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    // Só fontes, estilos e imagens externas (mapas) vão para o cache.
    // Chamadas de dados (API de sincronização, busca de endereço) vão direto à rede, sempre atualizadas.
    if (request.destination === 'image' || request.destination === 'font' || request.destination === 'style') {
      event.respondWith(staleWhileRevalidate(request));
    }
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, './index.html'));
    return;
  }

  event.respondWith(cacheFirst(request));
});

// Baixa imagens do mapa (blocos do OpenStreetMap) e guarda no cache para abrir sem internet.
async function cacheTiles(urls, port) {
  const cache = await caches.open(EXT_CACHE);
  const queue = urls.slice();
  let done = 0, saved = 0, failed = 0;
  port.postMessage({ type: 'start', total: urls.length });
  async function worker() {
    while (queue.length) {
      const url = queue.shift();
      try {
        const hit = await cache.match(url);
        if (hit) {
          saved++;
        } else {
          const res = await fetch(new Request(url, { mode: 'no-cors', credentials: 'omit' }));
          if (res && (res.type === 'opaque' || res.ok)) {
            await cache.put(url, res);
            saved++;
          } else {
            failed++;
          }
        }
      } catch (e) { failed++; }
      done++;
      port.postMessage({ type: 'progress', done, total: urls.length, saved, failed });
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  port.postMessage({ type: 'done', done, total: urls.length, saved, failed });
}

self.addEventListener('message', (event) => {
  const data = event.data || {};
  const port = event.ports && event.ports[0];
  if (data.type === 'cache-tiles' && port) {
    event.waitUntil(cacheTiles(Array.isArray(data.urls) ? data.urls : [], port));
  }
});
