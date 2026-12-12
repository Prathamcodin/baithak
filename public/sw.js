// Baithak service worker: keeps a copy of the app so it opens at once, even without internet.
// Records are not cached here: the app keeps them on the device and sends them to the server
// database itself.
// - App files come from the saved copy straight away, so a slow network never holds up opening.
//   Each time the app is opened the newest files are fetched in the background, and saved only
//   if every one of them arrived, all together, so the copy is never half old and half new. The
//   open app is then told, and it opens the new version when nothing is being said or typed.
// - Fonts are the app's own (fonts/). A font file never changes at the same address, so it is saved
//   the first time it is used, in a cache of its own that app updates keep.
const CACHE = 'baithak-v23';
const APP_FILES = ['./', 'index.html', 'boot.js', 'styles.css', 'parser.js', 'ledger.js', 'i18n-more.js', 'i18n.js', 'tools.js', 'vendor/qrcode.js', 'sample.js', 'ngo.js', 'passbook.js', 'crowd.js', 'effects.js', 'live.js', 'app.js', 'passbook.html',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png',
  'fonts/base.css', 'fonts/deva.css', 'fonts/bn.css', 'fonts/ta.css', 'fonts/te.css', 'fonts/kn.css'];
const FONTS = 'baithak-fonts';
// A shared voice note waiting to be written down, and the replies Sarvam already said, survive an update.
const KEEP = new Set([CACHE, FONTS, 'baithak-shared', 'baithak-voice']);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(APP_FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => !KEEP.has(key)).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

const sameBytes = (a, b) => {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
};

// Fetches every app file; saves them all, and tells the open app, only if all arrived and one changed.
let refreshing = null;
let refreshedAt = 0;
function refresh() {
  if (refreshing) return refreshing;
  if (Date.now() - refreshedAt < 10000) return Promise.resolve();
  refreshedAt = Date.now();
  refreshing = (async () => {
    const cache = await caches.open(CACHE);
    const fresh = await Promise.all(APP_FILES.map((f) => fetch(f, { cache: 'no-cache' })));
    // Saved only if every file arrived and is what it should be: a Wi-Fi login page answering with "200"
    // in place of the app's code is never kept as the app.
    const fits = (r, f) => !/\.js$/.test(f) || /javascript/i.test(r.headers.get('content-type') || '');
    if (!fresh.every((r, i) => r.ok && fits(r, APP_FILES[i]))) return;
    const bodies = await Promise.all(fresh.map((r) => r.clone().arrayBuffer()));
    let changed = false;
    for (let i = 0; i < APP_FILES.length && !changed; i++) {
      const old = await cache.match(APP_FILES[i]);
      changed = !old || !sameBytes(await old.arrayBuffer(), bodies[i]);
    }
    if (!changed) return;
    await Promise.all(fresh.map((r, i) => cache.put(APP_FILES[i], r)));
    for (const w of await self.clients.matchAll({ type: 'window' })) w.postMessage({ type: 'baithak-updated' });
  })().catch(() => { /* offline or a file missing: the saved copy stays as it is */ }).finally(() => { refreshing = null; });
  return refreshing;
}

const keep = (cache, req, res) => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {}); return res; };

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // A voice note shared to Baithak from another app (the share target in the manifest): kept for the app
  // to write down, then the app is opened on the Meeting page.
  if (req.method === 'POST' && new URL(req.url).pathname.endsWith('/share')) {
    event.respondWith((async () => {
      // Only the phone's share sheet (or the app itself) may hand over a voice note: a form on some
      // other website must not be able to put words into the meeting.
      const site = req.headers.get('sec-fetch-site');
      if (site && site !== 'none' && site !== 'same-origin') return Response.redirect('./', 303);
      const origin = req.headers.get('origin'); // older browsers send no Sec-Fetch-Site; a foreign Origin still gives it away
      if (origin && origin !== 'null' && origin !== self.location.origin) return Response.redirect('./', 303);
      try {
        const form = await req.formData();
        const file = form.getAll('audio').find((f) => f && typeof f !== 'string' && f.size);
        if (file) await (await caches.open('baithak-shared')).put('shared-audio', new Response(file, { headers: { 'content-type': file.type || 'audio/ogg' } }));
      } catch (e) { /* nothing usable was shared: the app just opens */ }
      return Response.redirect('./?shared=1#/meeting', 303);
    })());
    return;
  }
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/api/')) return; // the ledger always comes from the server
    if (url.pathname.endsWith('.woff2')) {
      event.respondWith(caches.open(FONTS).then(async (cache) => (await cache.match(req)) || keep(cache, req, await fetch(req))));
      return;
    }
    event.respondWith(caches.open(CACHE).then(async (cache) => {
      const hit = (await cache.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? await cache.match('index.html') : undefined);
      return hit || fetch(req);
    }).catch(() => Response.error()));
    if (req.mode === 'navigate') event.waitUntil(refresh());
    return;
  }
});
