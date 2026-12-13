// The same protections on both ways Baithak is served: the Node server (a group's own laptop or
// server) and the static site on Vercel (vercel.json). A header added to one and forgotten in the
// other would leave the public site weaker than the one tested.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { start, call } = require('./helpers.js');

const ROOT = path.join(__dirname, '..');
const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const onVercel = Object.fromEntries(vercel.headers.find((h) => h.source === '/(.*)').headers.map((h) => [h.key.toLowerCase(), h.value]));

test('every page from the server and from Vercel carries the same security headers', async () => {
  const s = await start({});
  try {
    for (const file of ['/', '/index.html', '/passbook.html', '/app.js', '/styles.css']) {
      const r = await call(s.port, 'GET', file);
      assert.equal(r.status, 200, file);
      for (const key of ['content-security-policy', 'x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy', 'cross-origin-opener-policy', 'cross-origin-resource-policy']) {
        assert.ok(r.headers[key], `${file}: ${key} from the server`);
        assert.equal(onVercel[key], r.headers[key], `${key} differs between server.js and vercel.json`);
      }
      assert.ok(r.headers['strict-transport-security'] && onVercel['strict-transport-security']);
    }
  } finally { s.close(); }
});

test('the policy allows no scripts from elsewhere, no framing, and the microphone only for Baithak', () => {
  const csp = onVercel['content-security-policy'];
  assert.match(csp, /script-src 'self'(;|$)/);
  assert.ok(!/unsafe-eval/.test(csp));
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(onVercel['permissions-policy'], /microphone=\(self\)/);
  assert.match(onVercel['permissions-policy'], /camera=\(\)/);
});

test('no page has an inline script or event handler, which the policy would block', () => {
  for (const page of fs.readdirSync(path.join(ROOT, 'public')).filter((f) => f.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(ROOT, 'public', page), 'utf8');
    for (const tag of html.match(/<script\b[^>]*>/g) || []) assert.match(tag, /\ssrc="/, `${page}: ${tag}`);
    assert.ok(!/\son[a-z]+="/i.test(html), `${page} has an inline on…= handler`);
  }
});

test('on Vercel the service worker is always checked for a new version, and there is no ledger API, only speech', () => {
  const sw = vercel.headers.find((h) => h.source === '/sw.js').headers;
  assert.deepEqual(sw, [{ key: 'Cache-Control', value: 'no-cache' }]);
  // Speech (Sarvam, Google, Gemini, Wispr Flow) runs in small functions that keep the keys; every other
  // /api/ path, the ledger included, answers "no server", so the phone keeps the books.
  const speech = ['config', 'stt', 'tts', 'think', 'live'];
  assert.deepEqual(vercel.rewrites, [
    ...speech.map((r) => ({ source: `/api/${r}`, destination: `/api/${r}` })),
    { source: '/api/pull', destination: '/api/pull' },
    { source: '/api/:path*', destination: '/no-server.json' },
  ]);
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'api')).sort(), [...speech, 'pull'].map((r) => `${r}.js`).sort(), 'no function for the ledger');
  assert.ok(fs.existsSync(path.join(ROOT, 'public', 'no-server.json')));
});

test('on Vercel /api/pull only ever says "no server" (a static file cannot answer its POST)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'api', 'pull.js'), 'utf8');
  assert.ok(!/require\(/.test(src), 'pull.js loads nothing: it holds no ledger and no keys');
  const pull = require(path.join(ROOT, 'api', 'pull.js'));
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body) { this.body = body; } };
  pull({ method: 'POST' }, res);
  assert.equal(res.statusCode, 200);
  const data = JSON.parse(res.body);
  assert.equal(data.server, false);
  assert.ok(!('rev' in data) && !('state' in data), 'never a ledger');
});
