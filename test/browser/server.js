// Starts Baithak for the browser tests, on throwaway folders (never data/):
//   :3210  the app with a test group and a fake Wispr Flow that answers with set sentences
//   :3211  the same group behind ACCESS_PIN, for a new phone joining
//   :3219  a control port the tests use to reset the ledger and set what the fake Wispr Flow says
// Run by Playwright (playwright.config.js); `node test/browser/server.js` starts it by hand.
'use strict';
// Browser tests never use a real speech key from this computer's environment (set for other tools): each test
// that needs an engine starts it with a fake key and a fake service. Cleared before server.js reads them.
for (const k of ['WISPR_API_KEY', 'SARVAM_API_KEY', 'GNANI_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_SERVICE_ACCOUNT', 'GOOGLE_PROJECT_ID', 'SMS_API_KEY', 'SMS_API_URL', 'SPEECH_ORDER', 'SPEECH_OFF', 'VOICE_ORDER', 'THINK_ORDER']) delete process.env[k];
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { openStore } = require('../../db.js');
const { createServer } = require('../../server.js');
const L = require('../../public/ledger.js');
const DEMO = require('../fixtures.js');
const { PORTS, TEST_PIN } = require('./config.js');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'baithak-browser-'));
let n = 0;
const seeded = () => ({ v: 5, updatedAt: Date.now(), onboarded: true, setupStep: 0, group: JSON.parse(JSON.stringify(DEMO.group)),
  meeting: L.nextMeeting(), history: [], feed: [], removed: { batches: [], members: [] } });

// The server keeps the store it was given, so each server gets a stand-in that can be pointed at a fresh one.
function swappable(kind) {
  const box = {};
  box.reset = (k) => {
    if (box.s) box.s.close();
    box.s = openStore(path.join(root, `${kind}-${++n}`));
    if (k !== 'empty') box.s.write(0, seeded());
  };
  box.reset();
  box.store = new Proxy({}, { get: (_, key) => { const v = box.s[key]; return typeof v === 'function' ? v.bind(box.s) : v; } });
  return box;
}

// Fake Wispr Flow: answers each piece of audio with the next set sentence and notes how long it was.
const wispr = { replies: [], seen: [] };
const fake = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const audio = Buffer.from(JSON.parse(body).audio, 'base64');
    wispr.seen.push({ seconds: audio.readUInt32LE(40) / (audio.readUInt32LE(24) * 2), rate: audio.readUInt32LE(24) });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ text: wispr.replies.length ? wispr.replies.shift() : '', detected_language: 'hi', total_time: 120 }));
  });
});

const main = swappable('main');
const locked = swappable('pin');
fake.listen(PORTS.wispr, '127.0.0.1');
createServer({ store: main.store, pin: '', wisprKey: 'fake-test-key', wisprUrl: `http://127.0.0.1:${PORTS.wispr}/` }).listen(PORTS.app);
createServer({ store: locked.store, pin: TEST_PIN, wisprKey: '' }).listen(PORTS.pin);

const read = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch (e) { ok({}); } }); });
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (code, data) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (url.pathname === '/ready') return send(200, { ok: true });
  if (req.method === 'POST' && url.pathname === '/reset') {
    const body = await read(req);
    main.reset(body.empty ? 'empty' : 'seeded');
    locked.reset('seeded');
    wispr.replies = []; wispr.seen = [];
    return send(200, { ok: true });
  }
  if (req.method === 'POST' && url.pathname === '/wispr') { wispr.replies = (await read(req)).replies || []; wispr.seen = []; return send(200, { ok: true }); }
  if (url.pathname === '/wispr') return send(200, wispr);
  if (url.pathname === '/state') return send(200, main.s.read());
  send(404, {});
}).listen(PORTS.control, '127.0.0.1', () => console.log(`Browser-test servers ready (app :${PORTS.app}, PIN :${PORTS.pin}, control :${PORTS.control})`));

process.on('exit', () => { try { fs.rmSync(root, { recursive: true, force: true }); } catch (e) { /* temp folder */ } });
process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));
