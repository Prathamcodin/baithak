// The database: what it accepts, how it saves only what changed, and how older databases are upgraded.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openStore, normalize, BadState } = require('../db.js');
const { tempDir, sampleState } = require('./helpers.js');

const stubsOf = (sigs, ids) => ids.map((id) => ({ id, stub: true, sig: sigs[id] }));

test('money: amounts must be real numbers of rupees, and an entry is never below zero', () => {
  const bad = (change) => () => { const s = sampleState(); change(s); return normalize(s); };
  assert.throws(bad((s) => { s.group.members[0].savings = 'lots'; }), BadState);
  assert.throws(bad((s) => { s.group.members[0].loan = Infinity; }), BadState);
  assert.throws(bad((s) => { s.group.openingCash = 1e12; }), BadState, 'far more than any group holds');
  assert.throws(bad((s) => { s.history[0].closingCash = '4,300'; }), BadState, 'text with a comma is not a number');
  assert.throws(bad((s) => { s.meeting.batches[0].entries[0].amount = { $gt: 0 }; }), BadState);
  assert.throws(bad((s) => { s.meeting.batches[0].entries[0].amount = -100; }), /below zero/);
  assert.throws(bad((s) => { s.history[0].batches[0].entries[0].amount = -500; }), /below zero/);

  const ok = sampleState();
  ok.group.members[0].savings = '2500';
  ok.group.members[1].loan = '';
  ok.group.openingCash = -50; // a loan larger than the cash is recorded (and flagged), so cash can go below zero
  ok.meeting.batches[0].entries.push({ memberId: 'a2', type: 'fine', amount: 0 });
  const n = normalize(ok);
  assert.equal(n.group.members[0].savings, 2500);
  assert.equal(n.group.members[1].loan, 0, 'a blank counts as 0');
  assert.equal(n.group.openingCash, -50);
  assert.deepEqual(n.meeting.batches[0].entries, [{ memberId: 'a1', type: 'saving', amount: 100 }], 'a ₹0 entry changes nothing and is dropped');
});

test('open meeting: entries and attendance for someone who is not a member are dropped', () => {
  const s = sampleState();
  s.meeting.batches[0].entries.push({ memberId: 'ghost', type: 'loan', amount: 5000 });
  s.meeting.batches[1].attendance.push({ memberId: 'ghost', present: true });
  const n = normalize(s);
  assert.deepEqual(n.meeting.batches[0].entries, [{ memberId: 'a1', type: 'saving', amount: 100 }]);
  assert.deepEqual(n.meeting.batches[1].attendance, [{ memberId: 'a3', present: false }]);
});

test('checks and the meeting feed keep only known fields and flat values (no stored HTML)', () => {
  const s = sampleState();
  const hostile = [
    { level: '"><img src=x onerror=alert(1)>', code: 'saving_diff', p: {} },
    { level: 'warn', code: '<script>alert(1)</script>', p: {} },
    { level: 'warn', code: 'saving_diff', p: { m: 'a1', v: 50, deep: { html: '<b>x</b>' }, list: [1], 'bad key': 1, __x: 1 }, html: '<img>' },
  ];
  s.meeting.batches[1].notes = hostile;
  s.meeting.batches[0].entries.push({ memberId: 'a1', type: '<img src=x>', amount: 10 });
  s.feed = [{
    role: 'admin', text: 'hi', time: '10:00', html: '<img src=x onerror=alert(1)>', notes: hostile,
    entries: [{ memberId: 'a1', type: 'saving', amount: 100 }, { memberId: 'a1', type: 'bogus', amount: 1 }],
  }];
  const n = normalize(s);
  const kept = [{ level: 'warn', code: 'saving_diff', p: { m: 'a1', v: 50 } }];
  assert.deepEqual(n.meeting.batches[1].notes, kept);
  assert.deepEqual(n.meeting.batches[0].entries, [{ memberId: 'a1', type: 'saving', amount: 100 }]);
  assert.deepEqual(n.feed, [{ role: 'app', time: '10:00', text: 'hi', entries: [{ memberId: 'a1', type: 'saving', amount: 100 }], notes: kept }]);

  s.feed = Array.from({ length: 250 }, (_, i) => ({ role: 'user', text: String(i), time: '' }));
  const long = normalize(s).feed;
  assert.equal(long.length, 200, 'only the latest 200 lines are kept');
  assert.equal(long.at(-1).text, '249');
});

for (const kind of ['sqlite', 'json']) {
  test(`${kind}: meetings the server already has can be sent as stubs, and are left as they were`, () => {
    const store = openStore(tempDir(), { kind });
    const first = store.write(0, sampleState());
    assert.deepEqual(Object.keys(first.sigs), ['mt2', 'mt1'], 'the fingerprint of every meeting sent in full comes back');
    const before = store.read().state.history;

    const next = sampleState();
    next.meeting.notes = 'changed';
    next.history = stubsOf(first.sigs, ['mt2', 'mt1']);
    const second = store.write(1, next);
    assert.equal(second.ok, true);
    assert.deepEqual(second.sigs, {});
    const after = store.read();
    assert.deepEqual(after.state.history, before, 'the stubs were filled in from what was stored');
    assert.equal(after.state.meeting.notes, 'changed');

    // asking with what it already has: those meetings come back as stubs
    const have = store.read({ mt2: first.sigs.mt2, mt1: 'an older copy' });
    assert.deepEqual(have.state.history[0], { id: 'mt2', stub: true, sig: first.sigs.mt2 });
    assert.equal(have.state.history[1].date, '2026-09-30', 'a changed meeting comes in full');
    assert.deepEqual(have.sigs, first.sigs);

    // a stub for a meeting the server does not hold with that fingerprint: the sender is out of date
    const stale = sampleState();
    stale.history = [{ id: 'mt2', stub: true, sig: 'not-this-one' }, ...stubsOf(first.sigs, ['mt1'])];
    const refused = store.write(2, stale);
    assert.equal(refused.ok, false);
    assert.equal(refused.rev, 2);
    assert.equal(refused.state.history[0].date, '2026-10-30', 'what it lacks comes back in full');
    assert.deepEqual(refused.state.history[1], { id: 'mt1', stub: true, sig: first.sigs.mt1 }, 'what it has stays a stub');
    assert.equal(store.rev(), 2, 'nothing was written');

    const unknown = sampleState();
    unknown.history = [{ id: 'never-closed', stub: true, sig: 'x' }];
    assert.equal(store.write(2, unknown).ok, false);

    const twice = sampleState();
    twice.history = stubsOf(first.sigs, ['mt2', 'mt2']);
    assert.throws(() => store.write(2, twice), /listed twice/);

    // a meeting left out is not deleted: only Start over may remove closed meetings
    const fewer = sampleState();
    fewer.history = stubsOf(first.sigs, ['mt2']);
    assert.throws(() => store.write(2, fewer), /Refusing to delete closed meetings/);
    assert.equal(store.read().state.history.length, 2);
    store.close();
  });
}

test('sqlite: a save rewrites only the open meeting, never the closed meetings that did not change', () => {
  const store = openStore(tempDir());
  if (store.kind !== 'sqlite') { store.close(); return; }
  const rowIds = () => store.db.prepare("SELECT b.id FROM batches b JOIN meetings m ON m.id = b.meeting_id WHERE m.status = 'closed' ORDER BY b.id").all().map((r) => r.id);
  const openIds = () => store.db.prepare("SELECT b.id FROM batches b JOIN meetings m ON m.id = b.meeting_id WHERE m.status = 'open' ORDER BY b.id").all().map((r) => r.id);
  const first = store.write(0, sampleState());
  const closed = rowIds();
  const open = openIds();
  const stubbed = sampleState();
  stubbed.history = stubsOf(first.sigs, ['mt2', 'mt1']);
  assert.equal(store.write(1, stubbed).ok, true);
  assert.equal(store.write(2, sampleState()).ok, true, 'the same meetings sent in full are recognised too');
  assert.deepEqual(rowIds(), closed, 'closed meetings kept their rows');
  assert.notDeepEqual(openIds(), open, 'the open meeting was written again');
  // a closed meeting that did change is replaced
  const edited = sampleState();
  edited.history[0].notes = 'corrected later';
  const third = store.write(3, edited);
  assert.ok(third.sigs.mt2 !== first.sigs.mt2);
  assert.equal(store.read().state.history[0].notes, 'corrected later');
  store.close();
});

test('sqlite: meetings saved before fingerprints existed get one when first read, the same the app works out', () => {
  const store = openStore(tempDir());
  if (store.kind !== 'sqlite') { store.close(); return; }
  const first = store.write(0, sampleState());
  store.db.exec('UPDATE meetings SET sig = NULL');
  assert.deepEqual(store.read().sigs, first.sigs);
  const stored = store.db.prepare("SELECT id, sig FROM meetings WHERE status = 'closed' ORDER BY position").all().map((r) => [r.id, r.sig]);
  assert.deepEqual(stored, [['mt2', first.sigs.mt2], ['mt1', first.sigs.mt1]], 'and it is stored');
  store.close();
});

test('sqlite: upgrading an older database keeps the indexes on entries, and puts back ones lost earlier', (t) => {
  const dir = tempDir();
  const fresh = openStore(dir);
  if (fresh.kind !== 'sqlite') { fresh.close(); return t.skip('needs node:sqlite'); }
  const file = fresh.file;
  fresh.close();
  const { DatabaseSync } = require('node:sqlite');
  const ENTRY_INDEXES = ['entries_by_batch', 'entries_by_meeting', 'entries_by_member'];
  const indexes = (store) => store.db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'entries' ORDER BY name").all().map((r) => r.name);

  // the entries table as it was before withdrawals, with its indexes
  let db = new DatabaseSync(file);
  db.exec(`DROP TABLE entries;
    CREATE TABLE entries (id INTEGER PRIMARY KEY, meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
      batch_id INTEGER REFERENCES batches(id) ON DELETE CASCADE, position INTEGER NOT NULL, member_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('saving', 'repay', 'interest', 'loan', 'fine')), amount REAL NOT NULL);
    CREATE INDEX entries_by_meeting ON entries (meeting_id, position);
    CREATE INDEX entries_by_member ON entries (member_id, type);
    CREATE INDEX entries_by_batch ON entries (batch_id);`);
  db.close();
  let store = openStore(dir);
  assert.deepEqual(indexes(store), ENTRY_INDEXES);
  assert.ok(!store.db.prepare("SELECT name FROM sqlite_master WHERE name = 'entries_old'").get(), 'the old table is gone');
  store.close();

  // a database upgraded by the first version of that step, which lost them
  db = new DatabaseSync(file);
  db.exec('DROP INDEX entries_by_meeting; DROP INDEX entries_by_member; DROP INDEX entries_by_batch;');
  db.close();
  store = openStore(dir);
  assert.deepEqual(indexes(store), ENTRY_INDEXES);
  const plan = store.db.prepare('EXPLAIN QUERY PLAN SELECT * FROM entries WHERE meeting_id = ? ORDER BY position').all('x').map((r) => r.detail).join(' ');
  assert.match(plan, /entries_by_meeting/, 'reading one meeting uses the index');
  store.close();
});

test('seals: the same after saving and reading back (sqlite and json), blind to notes, broken by any amount', () => {
  const L = require('../public/ledger.js');
  const base = sampleState();
  for (const kind of ['sqlite', 'json']) {
    const store = openStore(tempDir(), { kind });
    store.write(0, base);
    const back = store.read().state;
    const a = L.sealChain(base.history), b = L.sealChain(back.history);
    for (const h of base.history) assert.equal(b.get(h.id).seal, a.get(h.id).seal, `${kind}: ${h.id}`);
    store.close && store.close();
  }
  const seals = (st) => st.history.map((h) => L.sealChain(st.history).get(h.id).seal);
  const before = seals(base);
  const notes = JSON.parse(JSON.stringify(base));
  notes.history[notes.history.length - 1].notes = 'written later';
  assert.deepEqual(seals(notes), before, 'notes stay editable after closing');
  const edited = JSON.parse(JSON.stringify(base));
  const oldest = edited.history[edited.history.length - 1];
  (oldest.batches && oldest.batches.length ? oldest.batches[0].entries : oldest.entries)[0].amount += 1;
  const after = seals(edited);
  assert.ok(after.every((s, i) => s !== before[i]), 'changing the oldest meeting changes every seal after it');
  assert.match(L.sealCode(before[0]), /^[0-9A-F]{4}-[0-9A-F]{4}$/);
});

// Aditya's #1, #3, #10: after Start over or a restore, an old copy must never come back through sync.
test('generations: an older copy never saves over a Start over or a restore, and a newer one replaces the books', () => {
  const L = require('../public/ledger.js');
  for (const kind of ['sqlite', 'json']) {
    const store = openStore(tempDir(), { kind });
    // Both phones have the group's books (an old ledger has no generation: '').
    const first = store.write(0, sampleState(), {});
    assert.ok(first.ok, kind);
    const oldCopy = store.read().state; // the offline phone's copy
    oldCopy.group.upi = 'oldgroup@sbi';
    // Phone A: Start over. A new group, a new generation, no closed meetings.
    const neu = sampleState();
    neu.epoch = L.newEpoch();
    neu.group.name = 'New SHG';
    neu.group.members = neu.group.members.slice(0, 1);
    neu.group.upi = 'newgroup@hdfc';
    neu.meeting.batches = [];
    neu.history = [];
    const reset = store.write(first.rev, neu, { allowDrop: true });
    assert.ok(reset.ok, kind + ': Start over is saved');
    // Phone B comes back online with its old copy, even with the newest revision number: refused, told the new books.
    const back = store.write(reset.rev, oldCopy, {});
    assert.equal(back.ok, false, kind + ': the old copy is not saved');
    assert.equal(back.state.group.name, 'New SHG', kind);
    assert.equal(back.state.group.upi, 'newgroup@hdfc', kind + ': payments still go to the new group');
    assert.equal(back.state.group.members.length, 1, kind + ': the old members do not come back');
    // The ledger's own merge never mixes the two generations either.
    assert.equal(L.mergeLedgers(oldCopy, back.state), back.state, kind);
    assert.equal(L.mergeLedgers(back.state, oldCopy), back.state, kind);
    // A restore on another phone: an older backup, a newer generation. It replaces the books even though
    // that phone last read an older revision, and closed meetings it does not have are dropped (a copy is kept).
    const restored = sampleState();
    restored.epoch = L.newEpoch().replace(/^\d+/, (t) => String(Number(t) + 1000));
    restored.history = [];
    const r = store.write(first.rev, restored, {});
    assert.ok(r.ok, kind + ': the restore is saved');
    assert.equal(store.read().state.epoch, restored.epoch, kind);
    // Phone A, still on the Start over generation, cannot bring its books back over the restore.
    const stale = store.write(r.rev, neu, {});
    assert.equal(stale.ok, false, kind);
    assert.equal(stale.state.epoch, restored.epoch, kind);
    store.close();
  }
});
