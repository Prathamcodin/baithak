// Google Chirp 3 (listening and voice), Gemini (understanding) and Gemini Live tokens, against stand-ins for
// Google's services: the keys stay on the server, each engine counts its own daily limit, and every
// failure becomes an answer the app acts on (503: use the next engine; 502: say it again).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const http = require('http');
const { speechOnly } = require('../server.js');
const G = require('../google.js');
const { wav, call, JSON_TYPE, fakeService, start, sampleState } = require('./helpers.js');

async function startSpeech(opts) {
  const speech = speechOnly({ wisprKey: '', sarvamKey: '', gnaniKey: '', googleKey: '', geminiKey: '', googleAccount: null, ...opts });
  const server = http.createServer((req, res) => speech(req, res, new URL(req.url, 'http://x').pathname.replace('/api/', '')));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { port: server.address().port, close() { server.closeAllConnections(); server.close(); } };
}
const post = (port, path, body, headers) => call(port, 'POST', path, { headers: { ...JSON_TYPE, ...headers }, body });
const urlsOf = (svc) => ({ stt: `${svc.url}/stt`, tts: `${svc.url}/tts`, gemini: `${svc.url}/gemini`, tokens: `${svc.url}/tokens` });

test('google: /api/config says which Google engines are ready, never a key; Chirp needs a project', async () => {
  const none = await startSpeech({});
  try {
    const c = (await call(none.port, 'GET', '/api/config')).json;
    assert.equal(c.google, false);
    assert.equal(c.googleVoice, false);
    assert.equal(c.gemini, false);
    assert.equal(c.live, false);
    assert.deepEqual(c.speech.thinkOrder, [], 'no THINK_ORDER set: the app uses its usual order (parser, then Gemini)');
    for (const [path, body] of [['/api/stt', { audio: wav(0.5), engine: 'google' }], ['/api/tts', { text: 'Hi', engine: 'google' }], ['/api/think', { text: 'Sunita 100' }], ['/api/live', {}]]) {
      assert.equal((await post(none.port, path, body)).status, 503, `${path} without a key: the app moves to the next engine`);
    }
  } finally { none.close(); }

  const keyOnly = await startSpeech({ googleKey: 'g-secret', geminiKey: 'gm-secret', googleProject: '' });
  try {
    const r = await call(keyOnly.port, 'GET', '/api/config');
    assert.equal(r.json.google, false, 'no project: Chirp 3 cannot be addressed');
    assert.equal(r.json.googleVoice, true);
    assert.equal(r.json.gemini, true);
    assert.equal(r.json.live, true);
    assert.doesNotMatch(r.text, /secret/);
  } finally { keyOnly.close(); }

  const off = await startSpeech({ googleKey: 'g', geminiKey: 'gm', googleProject: 'p', speechOff: ['google', 'gemini', 'live'] });
  try {
    const c = (await call(off.port, 'GET', '/api/config')).json;
    assert.deepEqual([c.google, c.googleVoice, c.gemini, c.live], [false, false, false, false], 'SPEECH_OFF turns each one off for everyone');
  } finally { off.close(); }
});

test('google: Chirp 3 hears with the members\' names as phrases, and once more without them if refused', async () => {
  const svc = await fakeService((body, n) => {
    if (n === 1) return [200, { results: [{ alternatives: [{ transcript: 'Pratham 100' }], languageCode: 'hi-in' }, { alternatives: [{ transcript: 'bachat' }] }] }];
    if (n === 2) return [400, { error: { status: 'INVALID_ARGUMENT', message: 'adaptation not supported' } }];
    return [200, { results: [{ alternatives: [{ transcript: 'Rekha 200 kist' }] }] }];
  });
  const s = await startSpeech({ googleKey: 'g-key', googleProject: 'proj', googleUrls: urlsOf(svc), googleDailyLimit: 3 });
  try {
    const one = await post(s.port, '/api/stt', { audio: wav(0.5), lang: 'hi', engine: 'google', words: ['Pratham', 'प्रथम'] });
    assert.equal(one.status, 200);
    assert.equal(one.json.text, 'Pratham 100 bachat', 'every result is joined');
    assert.equal(one.json.language, 'hi');
    assert.equal(one.json.engine, 'google');
    const sent = svc.seen[0];
    assert.equal(sent.goog, 'g-key', 'the key goes from the server to Google');
    assert.equal(sent.body.config.model, 'chirp_3');
    assert.deepEqual(sent.body.config.languageCodes, ['hi-IN']);
    assert.ok(Buffer.from(sent.body.content, 'base64').toString('latin1', 0, 4) === 'RIFF', 'the WAV itself is sent');
    const phrases = sent.body.config.adaptation.phraseSets[0].inlinePhraseSet.phrases.map((p) => p.value);
    assert.deepEqual(phrases.slice(0, 3), ['Pratham', 'प्रथम', 'bachat'], 'the phone\'s names first, then the money words');

    const two = await post(s.port, '/api/stt', { audio: wav(0.5), lang: 'ta', engine: 'google', words: ['Pratham'] });
    assert.equal(two.status, 200);
    assert.equal(two.json.text, 'Rekha 200 kist');
    assert.equal(two.json.language, 'ta', 'no language in the answer: the one asked for');
    assert.ok(svc.seen[1].body.config.adaptation, 'first try with the phrases');
    assert.equal(svc.seen[2].body.config.adaptation, undefined, 'then without');

    assert.equal((await post(s.port, '/api/stt', { audio: wav(0.5), engine: 'google' })).status, 200);
    const limit = await post(s.port, '/api/stt', { audio: wav(0.5), engine: 'google' });
    assert.equal(limit.status, 429, 'Google has its own daily limit');
    assert.equal(limit.json.daily, true);
    assert.equal((await post(s.port, '/api/stt', { audio: wav(0.5), engine: 'chirp' })).status, 400, 'an unknown engine is refused');
  } finally { s.close(); svc.close(); }
});

test('google: a refused key, quota or outage becomes an answer the app acts on', async () => {
  const replies = [[403, { error: { status: 'PERMISSION_DENIED' } }], [429, { error: { status: 'RESOURCE_EXHAUSTED' } }], [500, {}]];
  const svc = await fakeService((body, n) => replies[(n - 1) % 3]);
  const s = await startSpeech({ googleKey: 'k', googleProject: 'p', googleUrls: urlsOf(svc) });
  const errors = console.error;
  console.error = () => {};
  try {
    const refused = await post(s.port, '/api/stt', { audio: wav(0.5), engine: 'google' });
    assert.equal(refused.status, 503);
    assert.equal(refused.json.key, true, 'key refused, API off or billing off: the next engine takes over');
    const quota = await post(s.port, '/api/stt', { audio: wav(0.5), engine: 'google' });
    assert.equal(quota.status, 503);
    assert.equal(quota.json.credit, true);
    assert.equal((await post(s.port, '/api/stt', { audio: wav(0.5), engine: 'google' })).status, 502, 'a passing failure: say it again');
  } finally { console.error = errors; s.close(); svc.close(); }

  // Google not reachable at all
  const dead = await startSpeech({ googleKey: 'k', googleProject: 'p', geminiKey: 'g', googleUrls: { stt: 'http://127.0.0.1:1/x', tts: 'http://127.0.0.1:1/x', gemini: 'http://127.0.0.1:1/x', tokens: 'http://127.0.0.1:1/x' } });
  try {
    assert.equal((await post(dead.port, '/api/stt', { audio: wav(0.5), engine: 'google' })).status, 502);
    assert.equal((await post(dead.port, '/api/tts', { text: 'Hi', engine: 'google' })).status, 502);
    assert.equal((await post(dead.port, '/api/think', { text: 'Sunita sau' })).status, 502);
    assert.equal((await post(dead.port, '/api/live', {})).status, 502);
  } finally { dead.close(); }
});

test('google: a Chirp 3 HD voice in the language, kept after the first time; the language\'s own voice if that one is missing', async () => {
  const svc = await fakeService((body) => (body.voice.name === 'ta-IN-Chirp3-HD-Kore' ? [400, { error: { status: 'INVALID_ARGUMENT' } }] : [200, { audioContent: 'SUQz' }]));
  const s = await startSpeech({ googleKey: 'k', googleUrls: urlsOf(svc), googleDailyChars: 40 });
  try {
    const a = await post(s.port, '/api/tts', { text: 'सुनीता 100 बचत', lang: 'hi', engine: 'google' });
    assert.equal(a.status, 200);
    assert.equal(a.json.audio, 'SUQz');
    assert.equal(a.json.type, 'audio/mpeg');
    assert.deepEqual(svc.seen[0].body.voice, { languageCode: 'hi-IN', name: 'hi-IN-Chirp3-HD-Kore' });
    assert.equal(svc.seen[0].body.audioConfig.audioEncoding, 'MP3');
    const again = await post(s.port, '/api/tts', { text: 'सुनीता 100 बचत', lang: 'hi', engine: 'google' });
    assert.equal(again.json.cached, true, 'the same sentence again costs nothing');
    assert.equal(svc.seen.length, 1);

    const ta = await post(s.port, '/api/tts', { text: 'வணக்கம்', lang: 'ta', engine: 'google' });
    assert.equal(ta.status, 200);
    assert.deepEqual(svc.seen[2].body.voice, { languageCode: 'ta-IN' }, 'no Chirp 3 HD voice of that name: the language\'s default');

    const over = await post(s.port, '/api/tts', { text: 'x'.repeat(30), lang: 'en', engine: 'google' });
    assert.equal(over.status, 429, 'Google\'s characters a day are counted apart from Sarvam\'s');
    assert.equal((await post(s.port, '/api/tts', { text: 'Hi', lang: 'en' })).status, 503, 'no engine named: Sarvam, which has no key here');
  } finally { s.close(); svc.close(); }
});

test('gemini: rewrites a sentence into the parser\'s form with the members\' names; a bad answer is not used', async () => {
  const answers = [
    { candidates: [{ content: { parts: [{ text: 'thinking...', thought: true }, { text: '{"sentence":"Sunita 500 bachat, Rekha 200 kist","understood":true}' }] } }] },
    { candidates: [{ content: { parts: [{ text: '```json\n{"sentence":"Meena gairhaazir","understood":true}\n```' }] } }] },
    { candidates: [{ content: { parts: [{ text: '{"sentence":"<script>","understood":true}' }] } }] },
    { candidates: [{ content: { parts: [{ text: 'not json at all' }] } }] },
    { candidates: [{ content: { parts: [{ text: '{"sentence":"Sunita 100","understood":false}' }] } }] },
  ];
  const svc = await fakeService((body, n) => [200, answers[n - 1]]);
  const s = await startSpeech({ geminiKey: 'gm-key', googleUrls: urlsOf(svc), geminiDailyLimit: 5, geminiModel: 'gemini-test' });
  try {
    const members = [{ name: 'Sunita', other: ['सुनीता'] }, { name: 'Rekha', other: [] }];
    const r = await post(s.port, '/api/think', { text: 'सुनीता ने पाँच सौ जमा किए और रेखा ने दो सौ किस्त', alts: ['sunita paanch sau'], lang: 'hi', members });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { sentence: 'Sunita 500 bachat, Rekha 200 kist', understood: true }, 'its thoughts are left out');
    const sent = svc.seen[0];
    assert.equal(sent.goog, 'gm-key');
    assert.match(sent.path, /\/gemini\/models\/gemini-test:generateContent$/);
    const prompt = sent.body.contents[0].parts[0].text;
    assert.match(prompt, /- Sunita \/ सुनीता/);
    assert.match(prompt, /Other readings: sunita paanch sau/);
    assert.match(sent.body.systemInstruction.parts[0].text, /Never invent an amount/);
    assert.equal(sent.body.generationConfig.responseMimeType, 'application/json');

    assert.equal((await post(s.port, '/api/think', { text: 'meena nahi aayi', members })).json.sentence, 'Meena gairhaazir', 'a fenced answer is read too');
    assert.deepEqual((await post(s.port, '/api/think', { text: 'x', members })).json, { sentence: '', understood: false }, 'markup is never passed on');
    assert.deepEqual((await post(s.port, '/api/think', { text: 'x', members })).json, { sentence: '', understood: false });
    assert.deepEqual((await post(s.port, '/api/think', { text: 'x', members })).json, { sentence: '', understood: false }, 'not understood: nothing');
    assert.equal((await post(s.port, '/api/think', { text: 'x' })).status, 429, 'its own daily limit');
    assert.equal((await post(s.port, '/api/think', { text: '' })).status, 400);
    assert.equal((await post(s.port, '/api/think', { text: 'x' }, { Origin: 'https://evil.example' })).status, 403, 'another site cannot spend the credit');
  } finally { s.close(); svc.close(); }
});

test('gemini: with the ledger on the server, its own member list is used, not what the phone sent', async () => {
  const svc = await fakeService(() => [200, { candidates: [{ content: { parts: [{ text: '{"sentence":"Sunita 100 bachat","understood":true}' }] } }] }]);
  const srv = await start({ geminiKey: 'gm', googleUrls: urlsOf(svc) });
  try {
    srv.store.write(0, sampleState());
    const r = await post(srv.port, '/api/think', { text: 'sunita sau', lang: 'hi', members: [{ name: 'Intruder' }] });
    assert.equal(r.status, 200);
    const prompt = svc.seen[0].body.contents[0].parts[0].text;
    assert.match(prompt, /Sunita \/ सुनीता/);
    assert.doesNotMatch(prompt, /Intruder/);
  } finally { srv.close(); svc.close(); }
});

test('gemini live: a token for one session comes back, the key never does; a malformed token is refused', async () => {
  const svc = await fakeService((body, n) => (n === 1 ? [200, { name: 'auth_tokens/abc-123' }] : [200, { name: 'https://evil.example/x' }]));
  const s = await startSpeech({ geminiKey: 'gm-key', googleUrls: urlsOf(svc), liveModel: 'live-test', liveDailyLimit: 2 });
  try {
    const r = await post(s.port, '/api/live', {});
    assert.equal(r.status, 200);
    assert.equal(r.json.token, 'auth_tokens/abc-123');
    assert.equal(r.json.model, 'live-test');
    assert.doesNotMatch(r.text, /gm-key/);
    const asked = svc.seen[0].body;
    assert.equal(asked.uses, 1, 'one session only');
    assert.deepEqual(asked.bidiGenerateContentSetup, { model: 'models/live-test' }, 'locked to Baithak\'s Live model');
    const life = Date.parse(asked.expireTime) - Date.now();
    assert.ok(life > 0 && life <= 10 * 60000 + 1000, 'it runs out within ten minutes');
    assert.ok(Date.parse(asked.newSessionExpireTime) - Date.now() <= 61000, 'and must be used within a minute');
    assert.equal((await post(s.port, '/api/live', {})).status, 502, 'a token that is not Google\'s form is not passed on');
    assert.equal((await post(s.port, '/api/live', {})).status, 429, 'Live sessions a day are limited');
    assert.equal((await post(s.port, '/api/live', {}, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  } finally { s.close(); svc.close(); }
});

test('google: a service account signs in with its own key, and the token is kept until it runs out', async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  let tokens = 0;
  const auth = await fakeService((body, n, path) => {
    if (path.endsWith('/token')) { tokens++; return [200, { access_token: 'ya29.test', expires_in: 3600 }]; }
    return [200, { audioContent: 'SUQz' }];
  });
  // the token request is form-encoded: read the JWT from the raw body
  const account = { email: 'bot@proj.iam.gserviceaccount.com', key: privateKey.export({ type: 'pkcs8', format: 'pem' }), project: 'proj', tokenUri: `${auth.url}/token` };
  const s = await startSpeech({ googleAccount: account, googleUrls: urlsOf(auth) });
  try {
    assert.equal((await call(s.port, 'GET', '/api/config')).json.google, true, 'the project comes from the account');
    assert.equal((await post(s.port, '/api/tts', { text: 'one', lang: 'en', engine: 'google' })).status, 200);
    assert.equal((await post(s.port, '/api/tts', { text: 'two', lang: 'en', engine: 'google' })).status, 200);
    assert.equal(tokens, 1, 'one sign-in for both');
    const form = new URLSearchParams(auth.seen[0].raw);
    assert.equal(form.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
    const [h, c, sig] = form.get('assertion').split('.');
    assert.ok(crypto.verify('RSA-SHA256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(sig, 'base64url')), 'signed with the account\'s key');
    const claims = JSON.parse(Buffer.from(c, 'base64url').toString());
    assert.equal(claims.iss, account.email);
    assert.equal(claims.aud, account.tokenUri);
    assert.equal(auth.seen[1].auth, 'Bearer ya29.test');
    assert.equal(auth.seen[1].goog, undefined, 'no API key when an account is used');
  } finally { s.close(); auth.close(); }
});

test('google: the service account is read from JSON or base64 JSON, and anything else is ignored', () => {
  const json = JSON.stringify({ client_email: 'a@b', private_key: 'k', project_id: 'p' });
  assert.equal(G.readServiceAccount(json).project, 'p');
  assert.equal(G.readServiceAccount(Buffer.from(json).toString('base64')).email, 'a@b');
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(G.readServiceAccount('not a key'), null);
    assert.equal(G.readServiceAccount('{"x":1}'), null);
  } finally { console.warn = warn; }
  assert.equal(G.readServiceAccount(''), null);
});
