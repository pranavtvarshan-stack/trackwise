// TrackWise Service Worker v7
// 1. /api/* and other sites are never touched: they always use the network.
// 2. Pages come from the network. The last good copy is kept for offline launches,
//    together with the exact JS and CSS files it needs.
// 3. Built files in /assets/ have a content hash in their name, so they never change.

const CACHE_NAME = 'trackwise-v7';
const SHELL = '/index.html'; // one cache entry for every route
const STATIC_ASSETS = [
  '/trackwise.webmanifest',
  '/favicon.ico',
  '/icons/wallet-tab-96.png',
  '/icons/wallet-180.png',
  '/icons/wallet-192.png',
  '/icons/wallet-512.png',
  '/icons/wallet-maskable-192.png',
  '/icons/wallet-maskable-512.png',
];

const isHtml = (res) => (res.headers.get('content-type') || '').includes('text/html');
// The host answers unknown paths with the HTML page, which must not be saved as a script.
const isUsableAsset = (res) => res.ok && !isHtml(res);

const fromCache = async (key) => (await caches.open(CACHE_NAME)).match(key, { ignoreVary: true });

/**
 * Saves a page as the offline shell. Its files are saved first, so an interrupted
 * update leaves the previous version complete instead of a page with missing scripts.
 */
async function saveShell(response) {
  const cache = await caches.open(CACHE_NAME);
  const html = await response.clone().text();
  const files = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]))];

  await Promise.all(
    files.map(async (file) => {
      if (await cache.match(file, { ignoreVary: true })) return;
      const res = await fetch(file);
      if (!isUsableAsset(res)) throw new Error(`Could not cache ${file}`);
      await cache.put(file, res);
    })
  );
  await cache.put(SHELL, response);

  // Files from earlier releases are no longer needed
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/assets/') && !files.includes(pathname)) await cache.delete(request);
  }
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(STATIC_ASSETS);
      const page = await fetch('/', { cache: 'no-cache' });
      if (!page.ok || page.redirected || !isHtml(page)) throw new Error('Could not cache the app page');
      await saveShell(page);
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function handleNavigation(event) {
  try {
    const res = await fetch(event.request);
    if (res.ok && !res.redirected && isHtml(res)) {
      event.waitUntil(
        saveShell(res.clone()).catch((err) => console.warn('[TrackWise SW] Offline copy not updated:', err))
      );
    }
    return res;
  } catch (err) {
    const shell = await fromCache(SHELL);
    if (shell) return shell;
    throw err;
  }
}

/** Built files: the cached copy is always right, because a changed file gets a new name. */
async function handleBuiltFile(request) {
  return (await fromCache(request)) || fetch(request);
}

/** Icons and manifest: answer from the cache and refresh it in the background. */
async function handleStaticAsset(event) {
  const refresh = fetch(event.request).then(async (res) => {
    if (isUsableAsset(res)) await (await caches.open(CACHE_NAME)).put(event.request, res.clone());
    return res;
  });
  const cached = await fromCache(event.request);
  if (!cached) return refresh;
  event.waitUntil(refresh.catch(() => undefined));
  return cached;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') event.respondWith(handleNavigation(event));
  else if (url.pathname.startsWith('/assets/')) event.respondWith(handleBuiltFile(request));
  else if (STATIC_ASSETS.includes(url.pathname)) event.respondWith(handleStaticAsset(event));
});
