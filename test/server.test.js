// The server's protections: who it answers, PIN lockout, speech and SMS limits, and caching of the app files.
const test = require('node:test');
const assert = require('node:assert/strict');
const { clientKey, hostAllowed, wavSeconds } = require('../server.js');
const { wav, sampleState, call, JSON_TYPE, start, fakeService } = require('./helpers.js');

test('without a PIN the ledger answers only at local names, addresses and ALLOWED_HOSTS', async () => {
  const s = await start({ allowedHosts: ['baithak.example.org', '.trycloudflare.com'] });
  const at = (host, method = 'GET', urlPath = '/api/rev') => call(s.port, method, urlPath, { headers: { Host: host, ...JSON_TYPE }, body: method === 'GET' ? undefined : {} });
  try {
    for (const host of [`localhost:${s.port}`, `127.0.0.1:${s.port}`, `[::1]:${s.port}`, 'phone.localhost', '192.168.1.20:3000', 'baithak.example.org', 'demo-1.trycloudflare.com']) {
      assert.equal((await at(host)).status, 200, host);
    }
    for (const host of ['evil.example', 'baithak.example.org.evil.example', 'notlocalhost', 'evil.example:3000']) {
      const r = await at(host);
      assert.equal(r.status, 403, host);
      assert.match(r.json.error, /ACCESS_PIN|ALLOWED_HOSTS/);
    }
    assert.equal((await at('evil.example', 'POST', '/api/stt')).status, 403, 'speech too');
    assert.equal((await at('evil.example', 'GET', '/')).status, 200, 'the app files themselves are public');
  } finally { s.close(); }

  // with a PIN, the PIN is the protection, at any name (a tunnel address, for example)
  const p = await start({ pin: '246810' });
  try {
    assert.equal((await call(p.port, 'GET', '/api/rev', { headers: { Host: 'demo.ngrok.app' } })).status, 401);
    assert.equal((await call(p.port, 'GET', '/api/rev', { headers: { Host: 'demo.ngrok.app', 'X-Baithak-Pin': '246810' } })).status, 200);
  } finally { p.close(); }
});

test('host names: local names and addresses pass, other names only when listed', () => {
  assert.equal(hostAllowed('localhost', []), true);
  assert.equal(hostAllowed('10.0.0.5', []), true);
  assert.equal(hostAllowed('[fe80::1]', []), true);
  assert.equal(hostAllowed('', []), false);
  assert.equal(hostAllowed('baithak.example.org', []), false);
  assert.equal(hostAllowed('example.org', ['.example.org']), true, 'a leading dot allows the name and every name under it');
  assert.equal(hostAllowed('a.b.example.org', ['.example.org']), true);
  assert.equal(hostAllowed('badexample.org', ['.example.org']), false);
});

test('changes must be JSON and come from the app\'s own page', async () => {
  const s = await start({});
  s.store.write(0, sampleState());
  const pull = (headers, body = { have: {} }) => call(s.port, 'POST', '/api/pull', { headers: { ...JSON_TYPE, ...headers }, body });
  try {
    assert.equal((await pull({ 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await call(s.port, 'PUT', '/api/state', { headers: { 'Content-Type': 'text/plain' }, body: { baseRev: 1, state: sampleState() } })).status, 415);
    assert.equal((await pull({ Origin: 'https://evil.example' })).status, 403);
    assert.equal((await pull({ Origin: 'null' })).status, 403);
    assert.equal((await pull({ 'Sec-Fetch-Site': 'cross-site' })).status, 403);
    assert.equal((await pull({ 'Sec-Fetch-Site': 'same-site' })).status, 403, 'a sister site is still another site');
    assert.equal((await pull({ Origin: `http://127.0.0.1:${s.port}`, 'Sec-Fetch-Site': 'same-origin' })).status, 200);
    assert.equal((await pull({})).status, 200, 'no Origin: not a request from another site in a browser');
    assert.equal((await pull({}, '{"have": ')).status, 400, 'broken JSON');
  } finally { s.close(); }
});

test('wrong PINs lock out only the phone that sent them', async () => {
  const s = await start({ pin: '246810', trustProxy: true });
  const get = (ip, pin) => call(s.port, 'GET', '/api/rev', { headers: { 'X-Forwarded-For': ip, ...(pin === undefined ? {} : { 'X-Baithak-Pin': pin }) } });
  try {
    for (let i = 0; i < 5; i++) assert.equal((await get('203.0.113.5', '000000')).status, 401);
    const locked = await get('203.0.113.5', '246810');
    assert.equal(locked.status, 429, 'after 5 wrong PINs even the right one waits');
    assert.match(locked.json.error, /10 minutes/);
    assert.equal((await get('203.0.113.6', '246810')).status, 200, 'another phone is not locked out');
    for (let i = 0; i < 8; i++) assert.equal((await get('198.51.100.7')).status, 401, 'no PIN at all');
    assert.equal((await get('198.51.100.7', '246810')).status, 200, 'asking without a PIN is not a wrong guess');
  } finally { s.close(); }
});

test('limits count per phone: IPv4, IPv6 per /64, and the proxy\'s address only with TRUST_PROXY', () => {
  const req = (addr, fwd) => ({ socket: { remoteAddress: addr }, headers: fwd ? { 'x-forwarded-for': fwd } : {} });
  assert.equal(clientKey(req('::ffff:192.168.1.5')), '192.168.1.5');
  assert.equal(clientKey(req('2001:db8:1:2:3:4:5:6')), '2001:db8:1:2::/64');
  assert.equal(clientKey(req('2001:db8:1:2:aaaa::1')), '2001:db8:1:2::/64', 'one /64 is one home or phone');
  assert.equal(clientKey(req('2001:0db8:0001:0002::9')), '2001:db8:1:2::/64', 'however it is written');
  assert.equal(clientKey(req('2001:db8::1')), '2001:db8:0:0::/64');
  assert.equal(clientKey(req('fe80::1%eth0')), 'fe80:0:0:0::/64');
  assert.equal(clientKey(req('10.0.0.2', '1.2.3.4, 198.51.100.9'), true), '198.51.100.9', 'the address the proxy saw');
  assert.equal(clientKey(req('10.0.0.2', '1.2.3.4'), false), '10.0.0.2', 'without TRUST_PROXY the header is ignored');
  assert.equal(clientKey(req('203.0.113.7', '1.2.3.4'), true), '203.0.113.7', 'a phone reaching the port directly cannot make up an address');
  assert.equal(clientKey(req('::1', '198.51.100.9'), true), '198.51.100.9', 'a tunnel on this machine is believed');
});

test('speech: only a real 16 kHz mono WAV is accepted', () => {
  const buf = (seconds, rate, channels) => Buffer.from(wav(seconds, rate, channels), 'base64');
  assert.equal(wavSeconds(buf(1)), 1);
  assert.equal(wavSeconds(buf(1, 8000)), -1, 'another sample rate');
  assert.equal(wavSeconds(buf(1, 16000, 2)), -1, 'stereo');
  assert.equal(wavSeconds(Buffer.from('RIFF')), -1, 'a 4-byte "WAV"');
  const padded = Buffer.concat([buf(1), Buffer.alloc(64000)]);
  assert.equal(wavSeconds(padded), 3, 'audio past the length the header claims still counts: the time limits cannot be dodged');
  assert.equal(wavSeconds(Buffer.from('RIFF0000WAVEdata', 'latin1')), -1, 'no format');
  const eightBit = buf(1);
  eightBit.writeUInt16LE(8, 34);
  assert.equal(wavSeconds(eightBit), -1, '8-bit');
  assert.equal(wavSeconds(buf(1).subarray(0, 44 + 16000)), 0.5, 'only the sound that actually came is counted');
});

test('speech: bad audio never reaches Wispr Flow, and the per-phone and daily limits hold', async () => {
  const mode = { fail: false };
  const wispr = await fakeService(() => (mode.fail ? [500, {}] : [200, { text: 'सुनीता 100 बचत', detected_language: 'hi', total_time: 300 }]));
  const s = await start({ wisprKey: 'test-key', wisprUrl: wispr.url, wisprDailyLimit: 3 });
  s.store.write(0, sampleState());
  const stt = (body, headers) => call(s.port, 'POST', '/api/stt', { headers: { ...JSON_TYPE, ...headers }, body });
  try {
    assert.equal((await stt({ audio: wav(0.5) }, { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await stt({ audio: 'UklGRg==' })).status, 400, 'a 4-byte "WAV"');
    assert.equal((await stt({ audio: wav(0.1) })).status, 400, 'too short');
    assert.equal((await stt({ audio: wav(61) })).status, 400, 'over a minute');
    assert.equal((await stt({ audio: wav(1, 44100) })).status, 400, 'not 16 kHz');
    assert.equal(wispr.seen.length, 0, 'none of those were sent on');
    for (let i = 0; i < 3; i++) assert.equal((await stt({ audio: wav(0.5), lang: 'ta' })).status, 200);
    assert.deepEqual(wispr.seen[0].body.language, ['ta', 'en']);
    const capped = await stt({ audio: wav(0.5) });
    assert.equal(capped.status, 429);
    assert.equal(capped.json.daily, true, 'the app switches to the browser for the rest of the day');
    assert.equal(wispr.seen.length, 3);
  } finally { s.close(); }

  const t = await start({ wisprKey: 'test-key', wisprUrl: wispr.url, wisprDailyLimit: 100, trustProxy: true });
  const from = (ip) => call(t.port, 'POST', '/api/stt', { headers: { ...JSON_TYPE, 'X-Forwarded-For': ip }, body: { audio: wav(0.5) } });
  try {
    for (let i = 0; i < 15; i++) assert.equal((await from('203.0.113.5')).status, 200);
    const busy = await from('203.0.113.5');
    assert.equal(busy.status, 429, '15 a minute from one phone');
    assert.equal(busy.json.daily, undefined);
    assert.equal((await from('203.0.113.6')).status, 200, 'other phones go on working');
    mode.fail = true;
    const down = await from('203.0.113.7');
    assert.equal(down.status, 502, 'a Wispr Flow error is passed on, and the app retries or uses the browser');
    assert.match(down.json.error, /Wispr Flow error 500/);
  } finally { t.close(); }

  const u = await start({ wisprKey: 'test-key', wisprUrl: 'http://127.0.0.1:9/api' });
  try {
    const r = await call(u.port, 'POST', '/api/stt', { headers: JSON_TYPE, body: { audio: wav(0.5) } });
    assert.equal(r.status, 502, 'Wispr Flow cannot be reached');
  } finally { u.close(); wispr.close(); }
});

test('SMS: the server writes the slip from the ledger and sends it only to the member\'s saved number', async () => {
  const gateway = await fakeService(() => [200, { ok: true }]);
  const s = await start({ smsKey: 'sms-key', smsUrl: gateway.url });
  s.store.write(0, sampleState());
  const sms = (body) => call(s.port, 'POST', '/api/sms', { headers: JSON_TYPE, body });
  try {
    const r = await sms({ memberId: 'a1', lang: 'en', to: '+910000000000', message: 'Your OTP is 1234', text: 'Your OTP is 1234' });
    assert.equal(r.status, 200);
    assert.equal(r.json.sent, true);
    assert.equal(gateway.seen.length, 1);
    const sent = gateway.seen[0];
    assert.equal(sent.auth, 'Bearer sms-key');
    assert.equal(sent.body.to, '+919876543210', 'the number saved for her, not one in the request');
    assert.equal(sent.body.message, r.json.text);
    assert.doesNotMatch(sent.body.message, /OTP/);
    assert.match(sent.body.message, /Sunita/);
    assert.match(sent.body.message, /₹2,600/, 'her savings after today\'s ₹100');

    assert.equal((await sms({ memberId: 'a2' })).status, 400, 'no number saved');
    assert.equal((await sms({ memberId: 'ghost' })).status, 404);
    assert.equal((await sms({ memberId: 'a1' })).status, 200);
    assert.equal((await sms({ memberId: 'a1' })).status, 200);
    const fourth = await sms({ memberId: 'a1' });
    assert.equal(fourth.status, 429, 'at most 3 slips an hour to one member');
    assert.equal(gateway.seen.length, 3);
  } finally { s.close(); gateway.close(); }

  const off = await start({});
  try {
    const r = await call(off.port, 'POST', '/api/sms', { headers: JSON_TYPE, body: { memberId: 'a1' } });
    assert.equal(r.status, 503, 'no gateway set: the app shows the slip to share instead');
  } finally { off.close(); }
});

test('pull: the app gets only the meetings it lacks; a stale save is refused with what it needs', async () => {
  const s = await start({});
  const first = s.store.write(0, sampleState());
  const pull = (have) => call(s.port, 'POST', '/api/pull', { headers: JSON_TYPE, body: { have } });
  try {
    let r = await pull(first.sigs);
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.state.history, [{ id: 'mt2', stub: true, sig: first.sigs.mt2 }, { id: 'mt1', stub: true, sig: first.sigs.mt1 }]);
    assert.deepEqual(r.json.sigs, first.sigs);
    assert.equal(r.json.storage, s.store.kind);
    r = await pull({ mt2: first.sigs.mt2 });
    assert.equal(r.json.state.history[1].notes, 'पहली बैठक', 'a meeting it lacks comes in full');
    r = await pull([]);
    assert.equal(r.json.state.history[0].date, '2026-10-30', 'nothing usable in "have": everything in full');

    const stale = sampleState();
    stale.history = [{ id: 'mt2', stub: true, sig: 'old' }, { id: 'mt1', stub: true, sig: first.sigs.mt1 }];
    r = await call(s.port, 'PUT', '/api/state', { headers: JSON_TYPE, body: { baseRev: 1, state: stale } });
    assert.equal(r.status, 409);
    assert.equal(r.json.state.history[0].date, '2026-10-30');
    assert.equal(r.json.state.history[1].stub, true);
  } finally { s.close(); }
});

test('app files: an ETag lets the browser and the service worker skip unchanged files', async () => {
  const s = await start({});
  try {
    const first = await call(s.port, 'GET', '/app.js');
    assert.equal(first.status, 200);
    assert.match(first.headers.etag, /^W\/"[0-9a-f]+-[0-9a-f]+"$/);
    assert.equal(first.headers['cache-control'], 'no-cache');
    assert.match(first.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.equal(first.headers['x-content-type-options'], 'nosniff');
    const again = await call(s.port, 'GET', '/app.js', { headers: { 'If-None-Match': first.headers.etag } });
    assert.equal(again.status, 304);
    assert.equal(again.text, '');
    assert.equal((await call(s.port, 'GET', '/app.js', { headers: { 'If-None-Match': 'W/"0-0"' } })).status, 200);
    assert.equal((await call(s.port, 'GET', '/no-such-file.js')).status, 404);
  } finally { s.close(); }
});

test('app files: a font (its name carries its version) is kept for a year; the app code is checked each time', async () => {
  const fs = require('fs');
  const path = require('path');
  const font = fs.readdirSync(path.join(__dirname, '..', 'public', 'fonts')).find((f) => f.endsWith('.woff2'));
  const s = await start({});
  try {
    const r = await call(s.port, 'GET', '/fonts/' + font);
    assert.equal(r.status, 200);
    assert.equal(r.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal((await call(s.port, 'GET', '/fonts/base.css')).headers['cache-control'], 'no-cache');
    assert.equal((await call(s.port, 'GET', '/index.html')).headers['cache-control'], 'no-cache');
  } finally { s.close(); }
});

test('app files: text goes compressed to phones that accept it, pictures and fonts as they are', async () => {
  const zlib = require('zlib');
  const fs = require('fs');
  const path = require('path');
  const s = await start({});
  try {
    const raw = await new Promise((resolve, reject) => {
      require('http').get({ host: '127.0.0.1', port: s.port, path: '/app.js', headers: { 'Accept-Encoding': 'gzip, deflate, br' } }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ headers: res.headers, body: Buffer.concat(chunks) }));
      }).on('error', reject);
    });
    assert.equal(raw.headers['content-encoding'], 'gzip');
    assert.equal(raw.headers.vary, 'Accept-Encoding');
    const original = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'));
    assert.ok(raw.body.length < original.length / 2, 'compressed to under half');
    assert.ok(zlib.gunzipSync(raw.body).equals(original), 'unzips to the same file');
    const plain = await call(s.port, 'GET', '/app.js');
    assert.equal(plain.headers['content-encoding'], undefined, 'not compressed when not asked for');
    const png = await call(s.port, 'GET', '/icon-192.png', { headers: { 'Accept-Encoding': 'gzip' } });
    assert.equal(png.headers['content-encoding'], undefined);
    assert.equal(png.headers['cross-origin-resource-policy'], 'same-origin');
    assert.equal(png.headers['cross-origin-opener-policy'], 'same-origin');
  } finally { s.close(); }
});

test('saves and pulls are limited per phone, and the answer says the server is busy, not a PIN lockout', async () => {
  const s = await start({ pin: '246810', trustProxy: true });
  const pull = (ip) => call(s.port, 'POST', '/api/pull', { headers: { ...JSON_TYPE, 'X-Forwarded-For': ip, 'X-Baithak-Pin': '246810' }, body: { have: {} } });
  try {
    for (let i = 0; i < 60; i++) assert.equal((await pull('203.0.113.9')).status, 200);
    const busy = await pull('203.0.113.9');
    assert.equal(busy.status, 429);
    assert.equal(busy.json.busy, true);
    assert.equal((await pull('203.0.113.10')).status, 200, 'another phone still saves');
  } finally { s.close(); }
});

test('passbook links: a signed one checks out, a changed or made-up one does not, and members need no PIN', async () => {
  const L = require('../public/ledger.js');
  const PB = require('../public/passbook.js');
  const s = await start({ pin: '246810' });
  const H = { ...JSON_TYPE, 'X-Baithak-Pin': '246810' };
  try {
    const key = (await call(s.port, 'POST', '/api/pull', { headers: H, body: { have: {} } })).json.passbookKey;
    assert.match(key, /^[0-9a-f]{64}$/, 'the app gets the signing key with the ledger');
    assert.equal((await call(s.port, 'POST', '/api/pull', { headers: JSON_TYPE, body: { have: {} } })).json.passbookKey, undefined, 'not without the PIN');
    const payload = PB.encode(PB.make({ lang: 'hi', groupName: 'Test', date: '2026-12-01', member: { name: 'Asha', names: {} }, row: { saving: 100, savingsAfter: 1100, loanAfter: 0 } }));
    const sig = L.hmacHex(key, payload).slice(0, 32);
    const check = (p, sg) => call(s.port, 'POST', '/api/passbook/check', { headers: JSON_TYPE, body: { p, s: sg } });
    assert.equal((await check(payload, sig)).json.ok, true);
    const forged = PB.encode({ ...PB.decode(payload), s: 999999 });
    assert.deepEqual((await check(forged, sig)).json, { ok: false }, 'balances changed: no longer matches');
    assert.equal((await check(payload, 'nothex')).status, 400);
    const d = PB.decode('#' + payload + '.' + sig);
    assert.equal(d.sig.sig, sig);
    assert.equal(JSON.stringify(d).includes(sig), false, 'the signature is not part of the data');
    assert.ok(PB.decode('#' + payload), 'old links without a signature still open');
  } finally { s.close(); }
});

test('passbook key is made once and kept beside the ledger', () => {
  const { createServer } = require('../server.js');
  const { tempDir } = require('./helpers.js');
  const fs = require('fs');
  const dir = tempDir();
  const a = createServer({ keyDir: dir, store: { close() {} } });
  const k = fs.readFileSync(require('path').join(dir, 'passbook.key'), 'utf8');
  assert.match(k, /^[0-9a-f]{64}$/);
  // Windows has no Unix permission bits: there every file reports as readable by all, whatever the code does.
  if (process.platform !== 'win32') assert.equal((fs.statSync(require('path').join(dir, 'passbook.key')).mode & 0o077), 0, 'readable by the server only');
  createServer({ keyDir: dir, store: { close() {} } });
  assert.equal(fs.readFileSync(require('path').join(dir, 'passbook.key'), 'utf8'), k);
  a.close();
});

test('a genuine passbook from an older meeting is told apart: the check says when the group last met', async () => {
  const L = require('../public/ledger.js');
  const PB = require('../public/passbook.js');
  const s = await start({ pin: '246810' });
  try {
    const st = sampleState();
    s.store.write(0, st);
    const key = (await call(s.port, 'POST', '/api/pull', { headers: { ...JSON_TYPE, 'X-Baithak-Pin': '246810' }, body: { have: {} } })).json.passbookKey;
    const payload = PB.encode(PB.make({ lang: 'en', groupName: 'T', date: '2000-01-01', member: { name: 'Asha', names: {} }, row: { savingsAfter: 1, loanAfter: 0 } }));
    const r = await call(s.port, 'POST', '/api/passbook/check', { headers: JSON_TYPE, body: { p: payload, s: L.hmacHex(key, payload).slice(0, 32) } });
    assert.equal(r.json.ok, true);
    assert.equal(r.json.latest, st.history[0].date);
    const bad = await call(s.port, 'POST', '/api/passbook/check', { headers: JSON_TYPE, body: { p: payload, s: '0'.repeat(32) } });
    assert.deepEqual(bad.json, { ok: false }, 'nothing about the group is told for a link that does not match');
  } finally { s.close(); }
});

test('PASSBOOK_KEY must be 64 hex characters', () => {
  const { execFileSync } = require('child_process');
  const run = (k) => { try { execFileSync(process.execPath, ['-e', "require('./server.js').createServer({ store: { close() {} } })"], { env: { ...process.env, PASSBOOK_KEY: k }, cwd: require('path').join(__dirname, '..'), stdio: 'pipe' }); return 'ok'; } catch (e) { return String(e.stderr); } };
  assert.match(run('short'), /64 hex/);
  assert.equal(run('a'.repeat(64)), 'ok');
});

test('review 5: other people\'s wrong PINs do not shut out a phone that already gave the right one', async () => {
  const s = await start({ pin: '246810', trustProxy: true });
  const get = (ip, pin) => call(s.port, 'GET', '/api/rev', { headers: { 'X-Forwarded-For': ip, 'X-Baithak-Pin': pin } });
  try {
    assert.equal((await get('203.0.113.9', '246810')).status, 200, 'the group\'s phone is in');
    for (let i = 0; i < 100; i++) await get(`198.51.${Math.floor(i / 4)}.${i % 4 + 1}`, '000000'); // guesses from many addresses
    assert.equal((await get('192.0.2.77', '246810')).status, 429, 'a new address waits while guessing is going on');
    assert.equal((await get('203.0.113.9', '246810')).status, 200, 'the group\'s phone keeps working');
  } finally { s.close(); }
});

test('Sarvam: listening and the voice work only with a key, keep it on the server and keep to their own daily limits', async () => {
  const mode = { status: 200 };
  const sarvam = await fakeService((body, n, path) => {
    if (mode.status !== 200) return [mode.status, { error: { message: 'no' } }];
    return path.endsWith('/speech-to-text')
      ? [200, { request_id: 'r', transcript: 'Sunita 100 bachat', language_code: 'hi-IN' }]
      : [200, { request_id: 'r', audios: ['SUQz'] }];
  });
  const base = sarvam.url.replace(/\/api$/, '');
  const none = await start({});
  try {
    assert.equal((await call(none.port, 'GET', '/api/config')).json.sarvam, false);
    assert.equal((await call(none.port, 'POST', '/api/tts', { headers: JSON_TYPE, body: { text: 'Hi', lang: 'en' } })).status, 503);
    assert.equal((await call(none.port, 'POST', '/api/stt', { headers: JSON_TYPE, body: { audio: wav(0.5), engine: 'sarvam' } })).status, 503);
  } finally { none.close(); }

  const s = await start({ sarvamKey: 'sv-key', sarvamUrl: base, sarvamDailyLimit: 2, sarvamDailyChars: 40 });
  s.store.write(0, sampleState());
  const stt = (body) => call(s.port, 'POST', '/api/stt', { headers: JSON_TYPE, body });
  const tts = (body) => call(s.port, 'POST', '/api/tts', { headers: JSON_TYPE, body });
  try {
    const cfg = (await call(s.port, 'GET', '/api/config')).json;
    assert.equal(cfg.sarvam, true);
    assert.doesNotMatch(JSON.stringify(cfg), /sv-key/, 'the key itself is never sent to the app');
    assert.equal((await stt({ audio: wav(0.5), engine: 'shouty' })).status, 400, 'only known engines');
    assert.equal((await stt({ audio: wav(31), engine: 'sarvam' })).status, 400, 'Sarvam takes at most 30 seconds');
    assert.equal(sarvam.seen.length, 0);

    const heard = await stt({ audio: wav(0.5), lang: 'ta', engine: 'sarvam' });
    assert.equal(heard.status, 200);
    assert.equal(heard.json.text, 'Sunita 100 bachat');
    assert.equal(heard.json.engine, 'sarvam');
    const sent = sarvam.seen[0];
    assert.equal(sent.key, 'sv-key');
    assert.equal(sent.path, '/speech-to-text');
    assert.match(sent.raw, /name="language_code"\r\n\r\nta-IN/);
    assert.match(sent.raw, /name="model"\r\n\r\nsaaras:v4/);
    assert.match(sent.raw, /name="keyterms"\r\n\r\n\[.*Sunita/, 'member names go along as key terms');
    assert.equal((await stt({ audio: wav(0.5), engine: 'sarvam' })).status, 200);
    const capped = await stt({ audio: wav(0.5), engine: 'sarvam' });
    assert.equal(capped.status, 429);
    assert.equal(capped.json.daily, true);
    assert.equal((await stt({ audio: wav(0.5) })).status, 503, 'Wispr Flow still needs its own key');

    const said = await tts({ text: 'Removed the last entry.', lang: 'en' });
    assert.equal(said.status, 200);
    assert.equal(said.json.audio, 'SUQz');
    const asked = sarvam.seen[sarvam.seen.length - 1];
    assert.equal(asked.path, '/text-to-speech');
    assert.equal(asked.body.language_code, 'en-IN');
    assert.equal(asked.body.speaker, 'priya');
    const again = await tts({ text: 'Removed the last entry.', lang: 'en' });
    assert.equal(again.json.cached, true, 'the same sentence is not paid for twice');
    const calls = sarvam.seen.length;
    assert.equal((await tts({ text: 'x'.repeat(601), lang: 'en' })).status, 400);
    const over = await tts({ text: 'Sunita, one hundred rupees saved today.', lang: 'en' });
    assert.equal(over.status, 429, 'the daily character limit holds');
    assert.equal(over.json.daily, true);
    assert.equal(sarvam.seen.length, calls, 'nothing over the limit reached Sarvam');
  } finally { s.close(); }

  const t = await start({ sarvamKey: 'sv-key', sarvamUrl: base });
  try {
    mode.status = 402;
    const broke = await call(t.port, 'POST', '/api/tts', { headers: JSON_TYPE, body: { text: 'Hello', lang: 'hi' } });
    assert.equal(broke.status, 503, 'used-up credit: the app switches to the next voice');
    assert.equal(broke.json.credit, true);
    for (const refused of [401, 403]) {
      mode.status = refused;
      const tts = await call(t.port, 'POST', '/api/tts', { headers: JSON_TYPE, body: { text: `Key ${refused}`, lang: 'hi' } });
      const stt = await call(t.port, 'POST', '/api/stt', { headers: JSON_TYPE, body: { audio: wav(0.5), engine: 'sarvam' } });
      assert.equal(tts.status, 503, 'a refused key: the app switches to the next voice instead of retrying');
      assert.equal(tts.json.key, true);
      assert.equal(stt.status, 503, 'a refused key: the app listens another way instead of asking her again');
    }
    mode.status = 500;
    assert.equal((await call(t.port, 'POST', '/api/stt', { headers: JSON_TYPE, body: { audio: wav(0.5), engine: 'sarvam' } })).status, 502);
  } finally { t.close(); sarvam.close(); }
});

test('SPEECH_OFF and the orders, set by whoever runs the server, reach every phone; a removed engine is refused', async () => {
  const sarvam = await fakeService(() => [200, { audios: ['SUQz'], transcript: 'x' }]);
  const s = await start({ sarvamKey: 'sv-key', sarvamUrl: sarvam.url.replace(/\/api$/, ''), wisprKey: 'w-key', speechOff: ['sarvam', 'wisprbox', 'nonsense'], speechOrder: ['browser', 'wispr'] });
  try {
    const cfg = (await call(s.port, 'GET', '/api/config')).json;
    assert.deepEqual(cfg.speech.off, ['sarvam', 'wisprbox'], 'unknown names are dropped');
    assert.deepEqual(cfg.speech.order, ['browser', 'wispr']);
    assert.equal(cfg.sarvam, false, 'phones see Sarvam as not there');
    assert.equal(cfg.wispr, true);
    assert.equal((await call(s.port, 'POST', '/api/tts', { headers: JSON_TYPE, body: { text: 'Hi', lang: 'en' } })).status, 503);
    assert.equal((await call(s.port, 'POST', '/api/stt', { headers: JSON_TYPE, body: { audio: wav(0.5), engine: 'sarvam' } })).status, 503);
    assert.equal(sarvam.seen.length, 0, 'a removed engine is never called, even with its key set');
  } finally { s.close(); sarvam.close(); }
});

test('device pass: a phone that gave the right PIN once is never shut out by other people\'s wrong PINs, and the pass alone opens nothing', async () => {
  const s = await start({ pin: 'group-pin-2468', trustProxy: true });
  const get = (ip, pin, pass) => call(s.port, 'GET', '/api/rev', { headers: { 'X-Forwarded-For': ip, 'X-Baithak-Pin': pin, ...(pass ? { 'X-Baithak-Device': pass } : {}) } });
  try {
    const first = await get('203.0.113.20', 'group-pin-2468');
    assert.equal(first.status, 200);
    const pass = first.headers['x-baithak-device'];
    assert.match(pass, /^[0-9a-f]{24}\.\d{13}\.[0-9a-f]{32}$/, 'the right PIN gives the phone a pass');
    assert.equal((await get('203.0.113.20', 'group-pin-2468', pass)).headers['x-baithak-device'], undefined, 'a phone with a pass is not given another');
    // Someone on the same village Wi-Fi types the PIN wrong 5 times: that address is locked...
    for (let i = 0; i < 5; i++) await get('203.0.113.20', 'wrong-pin-0000');
    assert.equal((await get('203.0.113.20', 'group-pin-2468')).status, 429, 'without a pass, the shared address waits');
    assert.equal((await get('203.0.113.20', 'group-pin-2468', pass)).status, 200, '...but the phone with a pass carries on');
    // A flood of guesses from many addresses, and the pass moves with the phone to another network.
    for (let i = 0; i < 100; i++) await get(`198.51.${Math.floor(i / 4)}.${i % 4 + 1}`, 'guess');
    assert.equal((await get('192.0.2.90', 'group-pin-2468')).status, 429, 'a new phone waits while guessing is going on');
    assert.equal((await get('192.0.2.91', 'group-pin-2468', pass)).status, 200, 'the phone with a pass gets in from anywhere');
    assert.equal((await get('192.0.2.92', 'not-the-pin', pass)).status, 401, 'the pass never stands in for the PIN');
    const forged = pass.slice(0, -1) + (pass.endsWith('0') ? '1' : '0');
    assert.equal((await get('192.0.2.93', 'group-pin-2468', forged)).status, 429, 'a changed pass counts for nothing');
  } finally { s.close(); }
  const other = await start({ pin: 'a-new-pin-1357', trustProxy: true });
  try {
    const first = await call(other.port, 'GET', '/api/rev', { headers: { 'X-Forwarded-For': '203.0.113.30', 'X-Baithak-Pin': 'a-new-pin-1357' } });
    const old = first.headers['x-baithak-device'];
    for (let i = 0; i < 5; i++) await call(other.port, 'GET', '/api/rev', { headers: { 'X-Forwarded-For': '203.0.113.31', 'X-Baithak-Pin': 'nope-nope' } });
    const s2 = await call(other.port, 'GET', '/api/rev', { headers: { 'X-Forwarded-For': '203.0.113.31', 'X-Baithak-Pin': 'a-new-pin-1357', 'X-Baithak-Device': old.replace(/^./, (c) => (c === 'a' ? 'b' : 'a')) } });
    assert.equal(s2.status, 429, 'a pass with a changed id is refused');
  } finally { other.close(); }
});

test('device pass: a new group PIN retires every pass given before', async () => {
  const dir = require('./helpers.js').tempDir();
  const ask = (port, ip, pin, pass) => call(port, 'GET', '/api/rev', { headers: { 'X-Forwarded-For': ip, 'X-Baithak-Pin': pin, ...(pass ? { 'X-Baithak-Device': pass } : {}) } });
  const before = await start({ pin: 'old-pin-24680', trustProxy: true, keyDir: dir });
  let pass;
  try { pass = (await ask(before.port, '203.0.113.40', 'old-pin-24680')).headers['x-baithak-device']; } finally { before.close(); }
  const after = await start({ pin: 'new-pin-13579', trustProxy: true, keyDir: dir });
  try {
    for (let i = 0; i < 5; i++) await ask(after.port, '203.0.113.40', 'wrong-wrong');
    assert.equal((await ask(after.port, '203.0.113.40', 'new-pin-13579', pass)).status, 429, 'the old pass no longer spares it');
  } finally { after.close(); }
});

test('device pass: a pass still has its own limit of 10 wrong PINs, so a copied pass cannot guess without end', async () => {
  const s = await start({ pin: 'group-pin-2468', trustProxy: true });
  const get = (ip, pin, pass) => call(s.port, 'GET', '/api/rev', { headers: { 'X-Forwarded-For': ip, 'X-Baithak-Pin': pin, ...(pass ? { 'X-Baithak-Device': pass } : {}) } });
  try {
    const pass = (await get('203.0.113.40', 'group-pin-2468')).headers['x-baithak-device'];
    for (let i = 0; i < 10; i++) assert.equal((await get(`198.51.100.${i + 1}`, `guess-${i}`, pass)).status, 401, 'each guess from a new address is counted against the pass');
    assert.equal((await get('198.51.100.99', 'guess-x', pass)).status, 429, 'the 11th guess with that pass waits');
    assert.equal((await get('203.0.113.41', 'group-pin-2468')).status, 200, 'another phone, never part of the guessing, carries on');
  } finally { s.close(); }
});

test('Gnani: listening works only with its key, keeps it on the server, sends names as key terms and keeps its own daily limit', async () => {
  const mode = { status: 200 };
  const gnani = await fakeService(() => (mode.status !== 200
    ? [mode.status, { detail: { error_code: 'INVALID_API_KEY', message: 'no' } }]
    : [200, { success: true, request_id: 'r', transcript: 'Sunita 100 bachat', model: 'prisma-v3.0', detected_language_code: 'ta-IN' }]));
  try {
    const none = await start({});
    try { // (the fake Gnani is closed at the very end, whatever happens)
      assert.equal((await call(none.port, 'GET', '/api/config')).json.gnani, false);
      assert.equal((await call(none.port, 'POST', '/api/stt', { headers: JSON_TYPE, body: { audio: wav(0.5), engine: 'gnani' } })).status, 503);
    } finally { none.close(); }

    const s = await start({ gnaniKey: 'gn-key', gnaniUrl: gnani.url + '/stt/v3', gnaniDailyLimit: 2 });
    s.store.write(0, sampleState());
    const stt = (body) => call(s.port, 'POST', '/api/stt', { headers: JSON_TYPE, body });
    try {
      const cfg = (await call(s.port, 'GET', '/api/config')).json;
      assert.equal(cfg.gnani, true);
      assert.doesNotMatch(JSON.stringify(cfg), /gn-key/, 'the key itself is never sent to the app');
      assert.equal((await stt({ audio: wav(31), engine: 'gnani' })).status, 400, 'Gnani takes at most 30 seconds');
      assert.equal(gnani.seen.length, 0);

      const heard = await stt({ audio: wav(0.5), lang: 'ta', engine: 'gnani' });
      assert.equal(heard.status, 200);
      assert.equal(heard.json.text, 'Sunita 100 bachat');
      assert.equal(heard.json.engine, 'gnani');
      assert.equal(heard.json.language, 'ta');
      const sent = gnani.seen[0];
      assert.equal(sent.gnani, 'gn-key', 'the key goes in the X-API-Key-ID header');
      assert.equal(sent.path, '/api/stt/v3');
      assert.match(sent.raw, /name="language_code"\r\n\r\nta-IN/);
      assert.match(sent.raw, /name="model"\r\n\r\nprisma-v3\.0/);
      assert.match(sent.raw, /name="format"\r\n\r\ncodemix/);
      assert.match(sent.raw, /name="keyterms"\r\n\r\n\[.*Sunita/, 'member names go along as key terms');
      assert.match(sent.raw, /name="audio_file"; filename="speech\.wav"/);

      assert.equal((await stt({ audio: wav(0.5), engine: 'gnani' })).status, 200);
      const capped = await stt({ audio: wav(0.5), engine: 'gnani' });
      assert.equal(capped.status, 429, 'its own daily limit holds');
      assert.equal(capped.json.daily, true);
      assert.equal(gnani.seen.length, 2, 'nothing over the limit reached Gnani');
    } finally { s.close(); }

    // A refused key: the app is told to use the next engine (503 with key: true), not to ask her to repeat.
    mode.status = 401;
    const t = await start({ gnaniKey: 'gn-bad', gnaniUrl: gnani.url + '/stt/v3' });
    try {
      const refused = await call(t.port, 'POST', '/api/stt', { headers: JSON_TYPE, body: { audio: wav(0.5), engine: 'gnani' } });
      assert.equal(refused.status, 503);
      assert.equal(refused.json.key, true);
    } finally { t.close(); }
  } finally { gnani.close(); }
});
