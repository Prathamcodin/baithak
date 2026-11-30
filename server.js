// Baithak server: serves the web app, keeps the group's ledger in a database
// and sends optional SMS. No dependencies and no keys needed to start.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { openStore, BadState } = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const SMS_API_KEY = process.env.SMS_API_KEY || '';
const SMS_API_URL = process.env.SMS_API_URL || '';
// Optional. When set, the ledger API and SMS need this PIN (sent by the app as X-Baithak-Pin).
const ACCESS_PIN = process.env.ACCESS_PIN || '';
const smsSent = []; // times of recent SMS, for the hourly limit
const crypto = require('crypto');
const pinFails = new Map(); // address -> recent wrong PIN times
const samePin = (a, b) => { const x = Buffer.from(String(a || '')); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const MAX_BODY = 5 * 1024 * 1024;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

// Collects the raw bytes first, so a Hindi letter split across two network chunks stays whole.
function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Too large.'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(Object.assign(new Error('Bad JSON.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

// Sends an SMS through any HTTP gateway that accepts {to, message} JSON
// with a bearer key. Without a key it says so instead of failing silently.
async function handleSms(store, req, res) {
  if (!SMS_API_KEY || !SMS_API_URL) {
    return sendJson(res, 503, { sent: false, message: 'SMS key not set: preview only. Set SMS_API_KEY and SMS_API_URL in .env.' });
  }
  let body;
  try {
    body = await readJson(req, 10000);
  } catch (e) {
    return sendJson(res, e.status || 400, { sent: false, message: 'Bad request.' });
  }
  const to = String(body.to || '').replace(/\D/g, '');
  if (!/^[6-9]\d{9}$/.test(to.slice(-10))) {
    return sendJson(res, 400, { sent: false, message: 'Enter a valid 10-digit mobile number.' });
  }
  // Not an open relay: slips go only to a phone number saved on a member, at most 30 an hour.
  const state = store.read().state;
  const phones = new Set(((state && state.group.members) || []).map((m) => String(m.phone || '').replace(/\D/g, '').slice(-10)).filter(Boolean));
  if (!phones.has(to.slice(-10))) return sendJson(res, 403, { sent: false, message: "Slips can only go to a member's saved phone number." });
  const hourAgo = Date.now() - 3600000;
  while (smsSent.length && smsSent[0] < hourAgo) smsSent.shift();
  if (smsSent.length >= 30) return sendJson(res, 429, { sent: false, message: 'SMS limit reached for this hour.' });
  smsSent.push(Date.now());
  try {
    const r = await fetch(SMS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SMS_API_KEY}` },
      body: JSON.stringify({ to: '+91' + to.slice(-10), message: String(body.message || '').slice(0, 600) }),
    });
    return sendJson(res, r.ok ? 200 : 502, { sent: r.ok, message: r.ok ? 'SMS sent.' : `Gateway error ${r.status}.` });
  } catch (e) {
    return sendJson(res, 502, { sent: false, message: 'Could not reach the SMS gateway.' });
  }
}

// PUT /api/state {baseRev, state}: saves only if nobody else saved since baseRev,
// otherwise answers 409 with the newer ledger so the app can merge or reload.
async function handleSave(store, req, res) {
  let body;
  try {
    body = await readJson(req, MAX_BODY);
  } catch (e) {
    return sendJson(res, e.status || 400, { error: e.message });
  }
  if (!body || !Number.isInteger(body.baseRev)) return sendJson(res, 400, { error: 'baseRev is required.' });
  try {
    const result = store.write(body.baseRev, body.state);
    if (!result.ok) return sendJson(res, 409, { rev: result.rev, updatedAt: result.updatedAt, state: result.state });
    return sendJson(res, 200, { rev: result.rev, updatedAt: result.updatedAt });
  } catch (e) {
    if (e instanceof BadState) return sendJson(res, 400, { error: e.message });
    console.error('Save failed:', e);
    return sendJson(res, 500, { error: 'Could not save.' });
  }
}

function serveStatic(req, res, pathname) {
  let urlPath;
  try { urlPath = decodeURIComponent(pathname); } catch (e) { res.writeHead(400); return res.end('Bad path'); }
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== PUBLIC_DIR) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(filePath)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

function createServer(opts) {
  const store = (opts && opts.store) || openStore(DATA_DIR);
  const pin = opts && opts.pin !== undefined ? opts.pin : ACCESS_PIN;
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const m = req.method;
    if (pathname === '/api/health') return sendJson(res, 200, { ok: true, storage: store.kind });
    if (pathname === '/api/config') return sendJson(res, 200, { smsConfigured: Boolean(SMS_API_KEY && SMS_API_URL), storage: store.kind, pinRequired: Boolean(pin) });
    if (pin && ['/api/state', '/api/rev', '/api/sms'].includes(pathname)) {
      const who = req.socket.remoteAddress || '?';
      const recent = (pinFails.get(who) || []).filter((t) => t > Date.now() - 600000);
      if (recent.length >= 5) return sendJson(res, 429, { error: 'Too many wrong PINs. Try again in 10 minutes.' });
      if (!samePin(req.headers['x-baithak-pin'], pin)) {
        if (req.headers['x-baithak-pin']) { recent.push(Date.now()); pinFails.set(who, recent); }
        return sendJson(res, 401, { error: 'PIN required.' });
      }
    }
    if (pathname === '/api/rev' && m === 'GET') return sendJson(res, 200, { rev: store.rev() });
    if (pathname === '/api/state' && m === 'GET') return sendJson(res, 200, { ...store.read(), storage: store.kind });
    if (pathname === '/api/state' && m === 'PUT') return handleSave(store, req, res);
    if (pathname === '/api/sms' && m === 'POST') return handleSms(store, req, res);
    if (pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'Not found.' });
    if (m !== 'GET' && m !== 'HEAD') {
      res.writeHead(405);
      return res.end();
    }
    return serveStatic(req, res, pathname);
  });
  server.store = store;
  return server;
}

if (require.main === module) {
  const server = createServer();
  server.on('error', (e) => {
    if (e.code !== 'EADDRINUSE') throw e;
    console.error(`Port ${PORT} is already in use: Baithak may already be running at http://localhost:${PORT}.`);
    console.error('Close the other copy, or pick another port, e.g. in PowerShell:  $env:PORT=3001; npm run dev');
    process.exit(1);
  });
  server.listen(PORT, () => {
    console.log(`Baithak running on http://localhost:${PORT}`);
    console.log(`Ledger saved in ${server.store.file} (${server.store.kind === 'sqlite' ? 'SQLite' : 'JSON file: use Node 22.5+ for SQLite'})`);
    console.log(SMS_API_KEY ? 'SMS gateway: configured' : 'SMS gateway: key not set (preview only)');
  });
  const stop = () => { server.close(); server.store.close(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

module.exports = { createServer };
