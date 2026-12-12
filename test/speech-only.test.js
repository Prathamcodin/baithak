// Speech with no ledger (api/*.js on Vercel): Sarvam and Wispr Flow work with the key kept on the host,
// the phone keeps the books, and only the app's own page can spend the credit.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { speechOnly, platformClient } = require('../server.js');
const { wav, call, JSON_TYPE, fakeService } = require('./helpers.js');

// The three Vercel functions, served by path the way Vercel routes /api/config, /api/stt and /api/tts.
async function startSpeech(opts) {
  const speech = speechOnly({ wisprKey: '', sarvamKey: '', gnaniKey: '', googleKey: '', geminiKey: '', googleAccount: null, ...opts });
  const server = http.createServer((req, res) => speech(req, res, new URL(req.url, 'http://x').pathname.replace('/api/', '')));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return { port, close() { server.closeAllConnections(); server.close(); } };
}

test('speech only: /api/config says the phone keeps the ledger and which engines have a key, never the key', async () => {
  const none = await startSpeech({});
  try {
    const cfg = (await call(none.port, 'GET', '/api/config')).json;
    assert.equal(cfg.server, false, 'the phone keeps the ledger');
    assert.equal(cfg.storage, 'device');
    assert.equal(cfg.sarvam, false);
    assert.equal(cfg.wispr, false);
    assert.equal((await call(none.port, 'POST', '/api/stt', { headers: JSON_TYPE, body: { audio: wav(0.5), engine: 'sarvam' } })).status, 503, 'no key: the app listens another way');
    assert.equal((await call(none.port, 'POST', '/api/tts', { headers: JSON_TYPE, body: { text: 'Hi', lang: 'en' } })).status, 503);
  } finally { none.close(); }

  const s = await startSpeech({ sarvamKey: 'sv-secret', speechOff: ['wispr'] });
  try {
    const r = await call(s.port, 'GET', '/api/config');
    assert.equal(r.json.sarvam, true);
    assert.deepEqual(r.json.speech.off, ['wispr']);
    assert.doesNotMatch(r.text, /sv-secret/);
    assert.equal((await call(s.port, 'GET', '/api/pull')).status, 404, 'no ledger here');
  } finally { s.close(); }
});

test('speech only: Sarvam hears with the names the phone sent as key terms; only the app itself may ask', async () => {
  const sarvam = await fakeService((body, n, path) => (path.endsWith('/speech-to-text')
    ? [200, { request_id: 'r', transcript: 'Pratham 100 bachat', language_code: 'hi-IN' }]
    : [200, { request_id: 'r', audios: ['SUQz'] }]));
  let s = null;
  const stt = (body, headers) => call(s.port, 'POST', '/api/stt', { headers: { ...JSON_TYPE, ...headers }, body });
  try {
    s = await startSpeech({ sarvamKey: 'sv-key', sarvamUrl: sarvam.url.replace(/\/api$/, ''), sarvamDailyLimit: 3 });
    const heard = await stt({ audio: wav(0.5), lang: 'hi', engine: 'sarvam', words: ['Pratham', 'प्रथम', 7, 'x'.repeat(65)] });
    assert.equal(heard.status, 200);
    assert.equal(heard.json.text, 'Pratham 100 bachat');
    const sent = sarvam.seen[0];
    assert.equal(sent.key, 'sv-key', 'the key goes from the host to Sarvam, not from the phone');
    const text = Buffer.from(sent.raw, 'latin1').toString('utf8');
    assert.match(text, /name="keyterms"\r\n\r\n\["Pratham","प्रथम","bachat"/, 'the phone\'s member names come first, then the money words');
    assert.doesNotMatch(sent.raw, /x{65}/, 'an overlong word is dropped');

    const seen = sarvam.seen.length;
    assert.equal((await stt({ audio: wav(0.5), engine: 'sarvam' }, { Origin: 'https://evil.example' })).status, 403, 'another site cannot spend the credit');
    assert.equal((await stt({ audio: wav(0.5), engine: 'sarvam' }, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
    assert.equal((await call(s.port, 'POST', '/api/stt', { headers: { 'Content-Type': 'text/plain' }, body: {} })).status, 415);
    assert.equal((await call(s.port, 'GET', '/api/stt')).status, 405);
    assert.equal((await stt({ audio: wav(31), engine: 'sarvam' })).status, 400, 'Sarvam takes at most 30 seconds');
    // The phone's wake-up call while she is still speaking: refused at once, before Sarvam or any limit.
    assert.equal((await stt({ engine: 'sarvam' })).status, 400, 'a wake-up call with no audio is refused');
    assert.equal(sarvam.seen.length, seen, 'nothing refused reached Sarvam');

    const said = await call(s.port, 'POST', '/api/tts', { headers: JSON_TYPE, body: { text: 'Saved.', lang: 'en' } });
    assert.equal(said.status, 200);
    assert.equal(said.json.audio, 'SUQz');

    assert.equal((await stt({ audio: wav(0.5), engine: 'sarvam' })).status, 200);
    assert.equal((await stt({ audio: wav(0.5), engine: 'sarvam' })).status, 200);
    const capped = await stt({ audio: wav(0.5), engine: 'sarvam' });
    assert.equal(capped.status, 429, 'the daily limit holds here too');
    assert.equal(capped.json.daily, true);
  } finally { if (s) s.close(); sarvam.close(); }
});

test('speech only on Vercel: each phone is counted by the address the platform gives, not the proxy\'s', () => {
  const req = (headers) => ({ headers, socket: { remoteAddress: '10.0.0.1' } });
  assert.equal(platformClient(req({ 'x-real-ip': '203.0.113.7' })), '203.0.113.7');
  assert.equal(platformClient(req({ 'x-forwarded-for': '198.51.100.4, 10.0.0.1' })), '198.51.100.4');
  assert.equal(platformClient(req({ 'x-real-ip': '2401:4900:1c:1234:aa:bb:cc:dd' })), '2401:4900:1c:1234::/64', 'IPv6 counts per /64, as on the full server');
  assert.equal(platformClient(req({ 'x-real-ip': 'junk' })), '10.0.0.1', 'junk falls back to the connection');
});
