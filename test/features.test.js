// The sample group, the loan advisor, the loan rule in the database, and the voice passbook.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const P = require('../public/parser.js');
const L = require('../public/ledger.js');
const I = require('../public/i18n.js');
const PB = require('../public/passbook.js');
const { buildSample } = require('../public/sample.js');
const { openStore, normalize } = require('../db.js');
const DEMO = require('./fixtures.js');
const { tempDir, sampleState } = require('./helpers.js');

const sample = (today) => buildSample(P, L, { today: today || '2026-12-07' });
const stateOf = (s) => ({ v: 5, updatedAt: 1, onboarded: true, setupStep: 0, group: s.group, meeting: L.nextMeeting(), history: s.history, feed: [], removed: { batches: [], members: [] } });

test('sample group: six past monthly meetings, every sentence recorded, nothing flagged, health 5 of 5', () => {
  const { group, history } = sample();
  assert.deepEqual(history.map((h) => h.date).reverse(), ['2026-06-28', '2026-07-28', '2026-08-28', '2026-09-28', '2026-10-28', '2026-11-28']);
  for (const h of history) for (const b of h.batches) {
    assert.ok(b.entries.length || b.attendance.length, `"${b.text}" recorded something`);
    assert.deepEqual(b.notes.filter((n) => n.level === 'warn' || n.level === 'ask').map((n) => n.code), [], `"${b.text}"`);
  }
  assert.equal(L.groupHealth(group, L.nextMeeting(), history, '2026-12-07').score, 5);
  assert.equal(group.loanMultiple, 3);
  assert.ok(group.members.every((m) => !m.phone), 'no phone numbers in made-up data');
  const n = normalize(stateOf({ group, history })); // the server accepts it as it is
  assert.equal(n.history.length, 6);
  assert.equal(n.group.loanMultiple, 3);
  assert.equal(L.sealChain(history).size, 6);
});

test('sample group: dates across a new year and a short February', () => {
  assert.deepEqual(sample('2027-01-15').history.map((h) => h.date).reverse(), ['2026-07-28', '2026-08-28', '2026-09-28', '2026-10-28', '2026-11-28', '2026-12-28']);
  assert.ok(sample('2026-03-31').history.map((h) => h.date).includes('2026-02-28'));
});

test('loan questions in six languages are answered, never recorded', () => {
  const M = DEMO.group.members;
  const asks = ['Meena ko kitna loan de sakte hain', 'मीना को कितना लोन दे सकते हैं', 'मीनाला किती कर्ज देऊ शकतो', 'মীনাকে কত ঋণ দেওয়া যায়',
    'மீனாவுக்கு எவ்வளவு கடன் கொடுக்கலாம்', 'మీనాకు ఎంత అప్పు ఇవ్వవచ్చు', 'How much loan can Meena get', 'Can we lend Meena some money'];
  for (const q of asks) {
    const r = P.parse(q, M);
    assert.equal(r.command, 'loanq', q);
    assert.equal(r.memberId, 'm3', q);
    assert.deepEqual(r.entries, [], q);
  }
  const withAmount = P.parse('Meena ko 3000 loan de sakte hain?', M);
  assert.deepEqual([withAmount.command, withAmount.amount, withAmount.entries], ['loanq', 3000, []]);
  // these stay what they were
  assert.deepEqual(P.parse('Meena ko 2000 loan', M).entries.map((e) => [e.memberId, e.type, e.amount]), [['m3', 'loan', 2000]]);
  assert.equal(P.parse('Meena ka kitna loan baaki hai', M).command, 'balance');
  assert.equal(P.parse('Meena aur Rekha ko loan de sakte hain', M).command, null); // two names: not a question about one member
});

test('loan advice: the group rule, what is still owed, the cash in the box, and the repayment record', () => {
  const { group, history } = sample();
  const mt = L.nextMeeting();
  const meena = L.loanAdvice(group, mt, history, 's3', 0);
  assert.deepEqual([meena.saved, meena.due, meena.x, meena.rule, meena.cash, meena.limit, meena.bound], [2300, 1000, 3, 5900, 9550, 5900, 'rule']);
  assert.deepEqual([meena.owed, meena.paid], [2, 2]);
  assert.equal(L.loanAdvice(group, mt, history, 's3', 5000).ok, true);
  assert.equal(L.loanAdvice(group, mt, history, 's3', 8000).ok, false);
  assert.equal(L.loanAdvice({ ...group, loanMultiple: 0 }, mt, history, 's3', 0).limit, 9550, 'no rule set: only the cash limits it');
  const poor = { ...group, openingCash: group.openingCash - 8000 }; // only ₹1,550 in the box
  const cashBound = L.loanAdvice(poor, mt, history, 's1', 0);
  assert.deepEqual([cashBound.limit, cashBound.bound], [1550, 'cash']);
  // a member who skipped a repayment
  const skipped = JSON.parse(JSON.stringify(history));
  const row = skipped[0].members.find((r) => r.id === 's2');
  row.repay = 0; row.interest = 0;
  assert.deepEqual(L.loanAdvice(group, mt, skipped, 's2', 0).paid, 5);
  assert.equal(L.loanAdvice(group, mt, history, 'nobody', 0), null);
  // every answer line renders in every language
  for (const lang of I.LANGS.map((l) => l.code)) {
    for (const [code, p] of [['adv_limit', { m: 's3', v: 5900 }], ['adv_none', { m: 's3' }], ['adv_yes', { m: 's3', asked: 3000, limit: 5900 }], ['adv_no', { m: 's3', asked: 8000, limit: 5900 }],
      ['adv_rule', { x: 3, saved: 2300, full: 6900 }], ['adv_due', { due: 1000 }], ['adv_cash', { cash: 9550 }], ['adv_cash_bound', { cash: 1550 }], ['adv_norule', { cash: 9550 }], ['adv_paid', { n: 2, t: 2 }]]) {
      const text = I.noteText(lang, { code, p }, group);
      assert.ok(!/\{\w+\}|n_adv/.test(text), `${lang} ${code}: ${text}`);
    }
  }
});

test('the loan rule is kept by both databases, and older databases get it with "not set"', () => {
  for (const kind of ['sqlite', 'json']) {
    const store = openStore(tempDir(), { kind });
    const s = sampleState();
    s.group.loanMultiple = 2.5;
    assert.equal(store.write(0, s).ok, true);
    assert.equal(store.read().state.group.loanMultiple, 2.5, kind);
    store.close();
  }
  assert.equal(normalize({ ...sampleState(), group: { ...sampleState().group, loanMultiple: 99 } }).group.loanMultiple, 20, 'kept within 0 to 20');
  const dir = tempDir();
  const { DatabaseSync } = require('node:sqlite');
  const old = new DatabaseSync(path.join(dir, 'baithak.db'));
  old.exec(`CREATE TABLE shg (id INTEGER PRIMARY KEY CHECK (id = 1), name TEXT NOT NULL, village TEXT NOT NULL,
    monthly_saving REAL NOT NULL, interest_rate_pct REAL NOT NULL, meeting_frequency TEXT NOT NULL DEFAULT 'monthly', opening_cash REAL NOT NULL);
    INSERT INTO shg VALUES (1, 'Old group', 'Wardha', 100, 2, 'monthly', 500);`);
  old.close();
  const store = openStore(dir);
  assert.equal(store.read().state.group.loanMultiple, 0);
  store.close();
});

test('voice passbook: the link carries one member\'s balance, reads in every language, and rejects anything changed', () => {
  const { group, history } = sample();
  const h = history[0];
  const row = L.recordRows(h).s3;
  const meena = group.members.find((m) => m.id === 's3');
  const d = PB.make({ lang: 'hi', groupName: group.name, date: h.date, member: meena, row, seal: L.sealCode(L.sealChain(history).get(h.id).seal) });
  const code = PB.encode(d);
  assert.match(code, /^[A-Za-z0-9_-]+$/, 'safe in a URL');
  assert.deepEqual(PB.decode('#' + code), d);
  assert.deepEqual([d.s, d.o, d.e.saving], [2300, 1000, 100]);
  for (const lang of I.LANGS.map((l) => l.code)) {
    const shown = PB.sentences(I, d, lang, false).join(' ');
    const spoken = PB.sentences(I, d, lang, true).join(' ');
    assert.ok(!/\{\w+\}|n_pb/.test(shown + spoken), `${lang}: ${shown}`);
    assert.ok(shown.includes('₹2,300') && shown.includes(I.nameOf(meena, lang)), `${lang}: ${shown}`);
    assert.ok(!spoken.includes('₹') && spoken.includes('2300'), `${lang} spoken: ${spoken}`);
  }
  const bad = (change) => { const x = JSON.parse(JSON.stringify(d)); change(x); return PB.decode(PB.encode(x)); };
  assert.equal(bad((x) => { x.l = 'xx'; }), null);
  assert.equal(bad((x) => { x.s = -5; }), null);
  assert.equal(bad((x) => { x.e.bribe = 10; }), null);
  assert.equal(bad((x) => { x.m.name = '<img src=x onerror=alert(1)>'.repeat(20); }), null, 'too long');
  assert.equal(bad((x) => { x.k = 'not a seal'; }), null);
  assert.equal(PB.decode(code.slice(0, -4)), null);
  assert.equal(PB.decode('nonsense'), null);
});
