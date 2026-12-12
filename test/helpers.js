// Shared by the database and server tests: a sample ledger, a WAV maker and a small HTTP client.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { openStore } = require('../db.js');
const { createServer } = require('../server.js');

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'baithak-'));

// A base64 16 kHz mono 16-bit WAV of silence, the format the app sends for speech.
function wav(seconds, rate = 16000, channels = 1) {
  const n = Math.round(seconds * rate) * channels;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8, 'latin1'); b.write('fmt ', 12, 'latin1');
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(channels, 22); b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2 * channels, 28); b.writeUInt16LE(2 * channels, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36, 'latin1'); b.writeUInt32LE(n * 2, 40);
  return b.toString('base64');
}

// A ledger with every kind of record: names in Indian scripts, an open meeting,
// a closed meeting with its register, and an old-style closed meeting.
function sampleState() {
  return {
    v: 5,
    updatedAt: 1764480000000,
    onboarded: true,
    setupStep: 0,
    lang: 'hi', // device setting: never stored on the server
    group: {
      name: 'जय माँ दुर्गा महिला समूह', village: 'सीहोर', monthlySaving: 100, interestRatePct: 2.5, meetingFrequency: 'weekly', openingCash: 4300,
      members: [
        { id: 'a1', name: 'सुनीता', names: { hi: 'सुनीता', en: 'Sunita' }, aliases: ['suneeta'], phone: '9876543210', savings: 2500, loan: 0 },
        { id: 'a2', name: 'Rekha Devi', names: {}, aliases: [], phone: '', savings: 2400, loan: 2500 },
        { id: 'a3', name: 'মীনা', names: {}, aliases: [], savings: 100, loan: 0 },
      ],
    },
    meeting: {
      id: 'mt3', date: '2026-11-30', notes: 'पानी की टंकी पर चर्चा', started: true, startedAt: '2026-11-30T10:00:00.000Z',
      batches: [
        { id: 'b1', text: 'सुनीता 100 बचत', at: '2026-11-30T10:01:00.000Z', entries: [{ memberId: 'a1', type: 'saving', amount: 100 }], attendance: [], notes: [] },
        { id: 'b2', text: 'मीना नहीं आई', at: '2026-11-30T10:02:00.000Z', entries: [], attendance: [{ memberId: 'a3', present: false }],
          notes: [{ level: 'warn', code: 'saving_diff', p: { m: 'a1', v: 50, fixed: 100 } }] },
      ],
    },
    history: [
      {
        id: 'mt2', date: '2026-10-30', notes: '', closedAt: '2026-10-30T12:00:00.000Z',
        openingCash: 3600, closingCash: 4300, savingsTotal: 5000, loansTotal: 2500,
        totals: { saving: 200, repay: 500, interest: 0, loan: 0, fine: 0, present: 2, absent: 1, markedAbsent: 1 },
        batches: [{ id: 'b0', text: 'Rekha 500 kist', at: '', entries: [{ memberId: 'a2', type: 'repay', amount: 500 }], attendance: [{ memberId: 'a2', present: true }], notes: [] }],
        members: [
          { id: 'a1', name: 'सुनीता', present: true, saving: 100, repay: 0, interest: 0, loan: 0, fine: 0, savingsAfter: 2500, loanAfter: 0 },
          { id: 'a2', name: 'Rekha Devi', present: true, saving: 100, repay: 500, interest: 0, loan: 0, fine: 0, savingsAfter: 2400, loanAfter: 2500 },
          { id: 'a3', name: 'মীনা', present: null, saving: 0, repay: 0, interest: 0, loan: 0, fine: 0, savingsAfter: 0, loanAfter: 0 },
        ],
      },
      {
        id: 'mt1', date: '2026-09-30', notes: 'पहली बैठक', closedAt: '',
        openingCash: 0, closingCash: 3600, savingsTotal: 4800, loansTotal: 3000,
        totals: { saving: 300, repay: 0, interest: 0, loan: 0, fine: 0, present: 3, absent: 0 },
        entries: [{ memberId: 'a1', type: 'saving', amount: 100 }, { memberId: 'a2', type: 'saving', amount: 100 }],
      },
    ],
    feed: [{ role: 'user', text: 'सुनीता 100 बचत', time: '10:01' }],
    removed: { batches: ['bOld'], members: ['a9'] },
  };
}

// One HTTP request with exactly the headers given (fetch would not let a test set Host).
function call(port, method, urlPath, opts) {
  const o = opts || {};
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: urlPath, headers: o.headers || {} }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    req.end(o.body === undefined ? undefined : typeof o.body === 'string' ? o.body : JSON.stringify(o.body));
  });
}
const JSON_TYPE = { 'Content-Type': 'application/json' };

// A Baithak server on a free port, with nothing taken from the environment unless a test asks for it.
async function start(opts) {
  // Every speech key blank unless a test passes one: a key in this computer's environment must never be used by tests.
  const o = { pin: '', allowedHosts: [], trustProxy: false, wisprKey: '', sarvamKey: '', gnaniKey: '', smsKey: '', smsUrl: '', googleKey: '', geminiKey: '', googleAccount: null, ...opts };
  const store = o.store || openStore(tempDir());
  const server = createServer({ ...o, store });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    store,
    port: server.address().port,
    close() { server.closeAllConnections(); server.close(); store.close(); },
  };
}

// A stand-in for an outside service (Wispr Flow, an SMS gateway) that records what it was sent.
async function fakeService(reply) {
  const seen = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      let body = null;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { /* not JSON */ }
      seen.push({ auth: req.headers.authorization, key: req.headers['api-subscription-key'], goog: req.headers['x-goog-api-key'], gnani: req.headers['x-api-key-id'], path: req.url, raw: Buffer.concat(chunks).toString('latin1'), body });
      const [status, data] = reply(body, seen.length, req.url);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { seen, url: `http://127.0.0.1:${server.address().port}/api`, close() { server.closeAllConnections(); server.close(); } };
}

module.exports = { tempDir, wav, sampleState, call, JSON_TYPE, start, fakeService };
