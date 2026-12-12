const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { openStore, normalize } = require('../db.js');
const { createServer } = require('../server.js');

const { tempDir, wav, sampleState } = require('./helpers.js');

for (const kind of ['sqlite', 'json']) {
  test(`${kind}: a full ledger comes back exactly as saved`, () => {
    const store = openStore(tempDir(), { kind });
    assert.equal(store.kind, kind);
    assert.deepEqual(store.read(), { rev: 0, updatedAt: '', state: null, sigs: {} });
    const saved = store.write(0, sampleState());
    assert.equal(saved.ok, true);
    assert.equal(saved.rev, 1);
    const back = store.read();
    assert.equal(back.rev, 1);
    assert.deepEqual(back.state, normalize(sampleState()));
    assert.equal(back.state.lang, undefined);
    assert.equal(back.state.history[1].entries.length, 2, 'old-style meetings keep their entries');
    assert.equal(back.state.group.members[2].phone, '');
    store.close();
  });

  test(`${kind}: a save based on an old revision is refused with the newer ledger`, () => {
    const store = openStore(tempDir(), { kind });
    store.write(0, sampleState());
    const phoneB = sampleState();
    phoneB.group.name = 'Changed on phone B';
    assert.equal(store.write(1, phoneB).ok, true);
    const stale = store.write(1, sampleState());
    assert.equal(stale.ok, false);
    assert.equal(stale.rev, 2);
    assert.equal(stale.state.group.name, 'Changed on phone B');
    store.close();
  });

  test(`${kind}: the ledger survives a restart`, () => {
    const dir = tempDir();
    const a = openStore(dir, { kind });
    a.write(0, sampleState());
    a.close();
    const b = openStore(dir, { kind });
    assert.equal(b.rev(), 1);
    assert.equal(b.read().state.meeting.batches[0].text, 'सुनीता 100 बचत');
    b.close();
  });

  test(`${kind}: something that is not a ledger is refused and nothing changes`, () => {
    const store = openStore(tempDir(), { kind });
    store.write(0, sampleState());
    assert.throws(() => store.write(1, { group: {} }), /Not a Baithak ledger/);
    assert.throws(() => store.write(1, null), /Not a Baithak ledger/);
    assert.equal(store.rev(), 1);
    assert.equal(store.read().state.group.members.length, 3);
    store.close();
  });
}

test('sqlite: tables can be queried directly, e.g. who saved at each meeting', () => {
  const store = openStore(tempDir());
  store.write(0, sampleState());
  const rows = store.db.prepare(`SELECT m.date, r.name FROM register r JOIN meetings m ON m.id = r.meeting_id
    WHERE r.saving > 0 ORDER BY m.date, r.position`).all().map((r) => ({ ...r }));
  assert.deepEqual(rows, [{ date: '2026-10-30', name: 'सुनीता' }, { date: '2026-10-30', name: 'Rekha Devi' }]);
  const total = store.db.prepare("SELECT SUM(amount) AS s FROM entries WHERE type = 'saving'").get().s;
  assert.equal(total, 300);
  store.close();
});

test('normalize repairs duplicate ids instead of failing the save', () => {
  const s = sampleState();
  s.history[1].id = 'mt2';
  s.group.members.push({ ...s.group.members[0] });
  const n = normalize(s);
  assert.deepEqual(n.history.map((h) => h.id), ['mt2', 'mt2-2']);
  assert.equal(n.group.members.length, 3);
});

test('http: state API saves, refuses stale saves and serves the app', async () => {
  const store = openStore(tempDir());
  const server = createServer({ store });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const put = (baseRev, state) => fetch(base + '/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRev, state }) });
  try {
    let r = await fetch(base + '/api/state');
    assert.deepEqual(await r.json(), { rev: 0, updatedAt: '', state: null, sigs: {}, storage: 'sqlite' }, 'no PIN: no signing key');
    r = await put(0, sampleState());
    assert.equal(r.status, 200);
    assert.equal((await r.json()).rev, 1);
    r = await put(0, sampleState());
    assert.equal(r.status, 409);
    assert.equal((await r.json()).state.group.village, 'सीहोर');
    r = await put(1, { nope: true });
    assert.equal(r.status, 400);
    r = await fetch(base + '/api/rev');
    assert.deepEqual(await r.json(), { rev: 1 });
    r = await fetch(base + '/');
    assert.equal(r.status, 200);
    assert.match(await r.text(), /<title>/);
    r = await fetch(base + '/%2e%2e%2fserver.js');
    assert.equal(r.status, 403, 'files outside public/ are never served');
    r = await fetch(base + '/api/unknown');
    assert.equal(r.status, 404);
  } finally {
    server.close();
    store.close();
  }
});

test('ids are limited to safe characters, everywhere they are used', () => {
  const s = sampleState();
  s.group.members[0].id = 'a1"><img src=x onerror=alert(1)>';
  s.meeting.batches[0].entries[0].memberId = 'a1"><img src=x onerror=alert(1)>';
  const n = normalize(s);
  assert.match(n.group.members[0].id, /^[A-Za-z0-9_-]+$/);
  assert.equal(n.meeting.batches[0].entries[0].memberId, n.group.members[0].id, 'entries still point at the same member');
});

test('sqlite: a database made before meeting frequency existed is upgraded on open', () => {
  const dir = tempDir();
  const { DatabaseSync } = require('node:sqlite');
  const old = new DatabaseSync(path.join(dir, 'baithak.db'));
  old.exec(`CREATE TABLE shg (id INTEGER PRIMARY KEY CHECK (id = 1), name TEXT NOT NULL, village TEXT NOT NULL,
    monthly_saving REAL NOT NULL, interest_rate_pct REAL NOT NULL, opening_cash REAL NOT NULL);
    INSERT INTO shg VALUES (1, 'Old group', 'Wardha', 100, 2, 500);`);
  old.close();
  const store = openStore(dir);
  const g = store.read().state.group;
  assert.equal(g.name, 'Old group');
  assert.equal(g.meetingFrequency, 'monthly');
  assert.equal(store.write(store.rev(), { ...sampleState() }).ok, true);
  assert.equal(store.read().state.group.meetingFrequency, 'weekly');
  store.close();
});

test('http: with ACCESS_PIN set, the ledger API needs the PIN', async () => {
  const store = openStore(tempDir());
  const server = createServer({ store, pin: '4321' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(base + '/api/state')).status, 401);
    assert.equal((await fetch(base + '/api/state', { headers: { 'X-Baithak-Pin': 'wrong' } })).status, 401);
    assert.equal((await fetch(base + '/api/state', { headers: { 'X-Baithak-Pin': '4321' } })).status, 200);
    assert.equal((await fetch(base + '/')).status, 200, 'the app itself still opens');
    assert.equal((await (await fetch(base + '/api/config')).json()).pinRequired, true);
  } finally { server.close(); store.close(); }
});

test('finale: an older database is upgraded for withdrawals and keeps its rows', (t) => {
  const store = openStore(tempDir());
  if (store.kind !== 'sqlite') { store.close(); return t.skip('needs node:sqlite'); }
  const file = store.file;
  store.close();
  // Recreate the old shape: entries limited to five types, register without the withdraw column.
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file);
  db.exec(`DROP TABLE entries; DROP TABLE register;
    CREATE TABLE entries (id INTEGER PRIMARY KEY, meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
      batch_id INTEGER REFERENCES batches(id) ON DELETE CASCADE, position INTEGER NOT NULL, member_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('saving', 'repay', 'interest', 'loan', 'fine')), amount REAL NOT NULL);
    CREATE TABLE register (meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE, member_id TEXT NOT NULL,
      position INTEGER NOT NULL, name TEXT NOT NULL, present INTEGER, saving REAL NOT NULL, repay REAL NOT NULL,
      interest REAL NOT NULL, loan REAL NOT NULL, fine REAL NOT NULL, savings_after REAL NOT NULL, loan_after REAL NOT NULL,
      PRIMARY KEY (meeting_id, member_id));
    INSERT INTO meetings (id, status, position, date) VALUES ('old', 'open', 0, '2026-11-30');
    INSERT INTO batches (id, meeting_id, position, uid, text) VALUES (1, 'old', 0, 'b1', 'x');
    INSERT INTO entries (meeting_id, batch_id, position, member_id, type, amount) VALUES ('old', 1, 0, 'a1', 'saving', 100);`);
  db.close();
  const up = openStore(path.dirname(file));
  const kept = up.db.prepare('SELECT type, amount FROM entries').all().map((r) => ({ ...r }));
  assert.deepEqual(kept, [{ type: 'saving', amount: 100 }]);
  const s = sampleState();
  s.meeting.batches[0].entries.push({ memberId: 'a1', type: 'withdraw', amount: 50 });
  s.history[0].members = [{ id: 'a1', name: 'सुनीता', present: true, saving: 100, repay: 0, interest: 0, loan: 0, fine: 0, withdraw: 30, savingsAfter: 2400, loanAfter: 0 }];
  assert.equal(up.write(up.rev(), s).ok, true);
  const back = up.read().state;
  assert.deepEqual(back.meeting.batches[0].entries.at(-1), { memberId: 'a1', type: 'withdraw', amount: 50 });
  assert.equal(back.history[0].members[0].withdraw, 30);
  up.close();
});

test('http: /api/stt sends the audio to Wispr Flow with the members as dictionary words', async () => {
  const http = require('http');
  let seen = null;
  const fake = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      seen = { auth: req.headers.authorization, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'x', text: 'सुनीता 100 बचत', detected_language: 'hi', total_time: 400 }));
    });
  });
  await new Promise((r) => fake.listen(0, r));
  const store = openStore(tempDir());
  store.write(0, sampleState());
  const wisprUrl = `http://127.0.0.1:${fake.address().port}/api`;
  const server = createServer({ store, wisprKey: 'test-key', wisprUrl });
  const off = createServer({ store, wisprKey: '' });
  await new Promise((r) => server.listen(0, r));
  await new Promise((r) => off.listen(0, r));
  const post = (port, body) => fetch(`http://127.0.0.1:${port}/api/stt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    assert.equal((await (await fetch(`http://127.0.0.1:${server.address().port}/api/config`)).json()).wispr, true);
    assert.equal((await (await fetch(`http://127.0.0.1:${off.address().port}/api/config`)).json()).wispr, false);
    assert.equal((await post(off.address().port, { audio: 'UklGRg==', lang: 'hi' })).status, 503, 'no key: the app uses the browser instead');
    assert.equal((await post(server.address().port, { audio: '<not base64>' })).status, 400);
    const audio = wav(0.5);
    const r = await post(server.address().port, { audio, lang: 'hi' });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { text: 'सुनीता 100 बचत', language: 'hi', ms: 400 });
    assert.equal(seen.auth, 'Bearer test-key');
    assert.equal(seen.body.audio, audio);
    assert.deepEqual(seen.body.language, ['hi', 'en']);
    for (const w of ['सुनीता', 'Sunita', 'suneeta', 'Rekha Devi', 'bachat']) assert.ok(seen.body.context.dictionary_context.includes(w), w);
  } finally {
    server.close(); off.close(); fake.close(); store.close();
  }
});

test('http: an oversized save is answered with 413, not a dropped connection', async () => {
  const store = openStore(tempDir());
  const server = createServer({ store });
  await new Promise((r) => server.listen(0, r));
  try {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/state`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: 'x'.repeat(13 * 1024 * 1024) /* over MAX_BODY (12 MB) */ });
    assert.equal(r.status, 413);
  } finally {
    server.close();
    store.close();
  }
});

test('http: a request with a NUL byte in the path is refused, and the server keeps running', async () => {
  const store = openStore(tempDir());
  const server = createServer({ store });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const http = require('http');
  const get = (p) => new Promise((resolve, reject) => http.get({ host: '127.0.0.1', port, path: p }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject));
  try {
    assert.equal(await get('/%00'), 400);
    assert.equal(await get('/'), 200, 'still answering');
  } finally {
    server.close();
    store.close();
  }
});

test('review 5: a member with savings or a loan below zero is refused', () => {
  for (const field of ['savings', 'loan']) {
    const s = sampleState();
    s.group.members[0][field] = -5000;
    assert.throws(() => normalize(s), /below zero/, field);
  }
});

for (const kind of ['sqlite', 'json']) {
  test(`${kind}: a save can never drop closed meetings, except Start over, which keeps a copy first`, () => {
    const fs = require('fs');
    const dir = tempDir();
    const store = openStore(dir, { kind });
    const full = sampleState();
    assert.ok(full.history.length > 0);
    const first = store.write(0, full);
    assert.equal(first.ok, true);
    // An old or broken copy of the app sends the ledger without its past meetings.
    assert.throws(() => store.write(first.rev, { ...full, history: [] }), /Refusing to delete closed meetings/);
    assert.throws(() => store.write(first.rev, { ...full, history: full.history.slice(1) }, { allowDrop: true }), /Refusing/, 'only an empty history, as Start over sends');
    assert.equal(store.read().state.history.length, full.history.length, 'nothing was lost');
    // Start over: allowed, and the old ledger is kept aside.
    const reset = store.write(first.rev, { ...full, onboarded: false, group: { ...full.group, members: [] }, meeting: { ...full.meeting, batches: [] }, history: [] }, { allowDrop: true });
    assert.equal(reset.ok, true);
    assert.equal(store.read().state.history.length, 0);
    const kept = fs.readdirSync(path.join(dir, 'backups')).filter((f) => f.startsWith('before-reset-'));
    assert.equal(kept.length, 1);
    store.close();
  });
}

for (const kind of ['sqlite', 'json']) {
  test(`${kind}: the group UPI ID, the large-amount limit and UPI sentences are kept; a bad UPI ID is not`, () => {
    const store = openStore(tempDir(), { kind });
    const st = sampleState();
    st.group.upi = 'jaimaa.shg@sbi';
    st.group.bigAmount = 8000;
    st.meeting.batches[0].mode = 'upi';
    assert.equal(store.write(0, st).ok, true);
    const back = store.read().state;
    assert.equal(back.group.upi, 'jaimaa.shg@sbi');
    assert.equal(back.group.bigAmount, 8000);
    assert.equal(back.meeting.batches[0].mode, 'upi');
    const bad = sampleState();
    bad.group.upi = 'javascript:alert(1)';
    bad.group.bigAmount = -5;
    const n = normalize(bad);
    assert.equal(n.group.upi, '');
    assert.ok(n.group.bigAmount === undefined || n.group.bigAmount >= 0);
    // An older app that does not know these fields does not wipe them.
    const old = sampleState();
    delete old.group.upi;
    delete old.group.bigAmount;
    assert.equal(store.write(1, old).ok, true);
    assert.equal(store.read().state.group.upi, 'jaimaa.shg@sbi');
    assert.equal(store.read().state.group.bigAmount, 8000);
    store.close();
  });
}

test('backups: the first copy, the ten newest and 30 days are kept, so starting over again and again cannot wipe them', () => {
  const { backupsToRemove } = require('../db.js');
  const day = 86400000;
  const now = 1000 * day;
  const at = (n, t) => ({ f: `before-reset-${n}.db`, t });
  // A good copy from long ago, one from 40 days ago, then 20 Start overs in one afternoon.
  const files = [at('first', now - 400 * day), at('old', now - 40 * day), ...Array.from({ length: 20 }, (_, i) => at(`spam${i}`, now - 3600000 + i * 1000))];
  const gone = backupsToRemove(files, now);
  assert.ok(!gone.includes('before-reset-first.db'), 'the very first copy is never removed');
  assert.ok(gone.includes('before-reset-old.db'), 'older than 30 days and not among the newest ten: removed');
  assert.equal(gone.length, 1, 'every copy from the last 30 days stays');
  // A flood of 150 in a month keeps the first, and at most 100 of the month.
  const flood = [at('first', now - 400 * day), ...Array.from({ length: 150 }, (_, i) => at(`f${i}`, now - i * 1000))];
  assert.equal(flood.length - backupsToRemove(flood, now).length, 101);
  assert.deepEqual(backupsToRemove([], now), []);
});
