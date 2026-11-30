const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openStore, normalize } = require('../db.js');
const { createServer } = require('../server.js');

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'baithak-'));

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

for (const kind of ['sqlite', 'json']) {
  test(`${kind}: a full ledger comes back exactly as saved`, () => {
    const store = openStore(tempDir(), { kind });
    assert.equal(store.kind, kind);
    assert.deepEqual(store.read(), { rev: 0, updatedAt: '', state: null });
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
    assert.deepEqual(await r.json(), { rev: 0, updatedAt: '', state: null, storage: 'sqlite' });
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
