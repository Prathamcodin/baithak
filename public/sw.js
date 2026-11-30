// Baithak service worker: keeps a copy of the app so it opens without internet.
// Records are not cached here: the app keeps them on the device and sends them to the
// server database itself. Files are fetched from the network first, so a new version
// shows at once; the saved copy is used only when the network is not there.
const CACHE = 'baithak-v1';
const APP_FILES = ['./', 'index.html', 'styles.css', 'parser.js', 'ledger.js', 'i18n.js', 'app.js',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const own = url.origin === self.location.origin;
  if (own && url.pathname.startsWith('/api/')) return; // the ledger always comes from the server
  if (!own && !FONT_HOSTS.includes(url.hostname)) return;
  event.respondWith(fetch(req)
    .then((res) => {
      if (res && (res.ok || res.type === 'opaque')) {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy));
      }
      return res;
    })
    .catch(() => caches.match(req, { ignoreSearch: true })
      .then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
