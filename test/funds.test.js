// The group's own loans and grants: a bank loan, a CIF loan from the village organisation, and the
// revolving fund (RF), a grant that is never repaid. Said by voice, kept apart from members' loans.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../public/parser.js');
const L = require('../public/ledger.js');
const I = require('../public/i18n.js');
const { openStore, normalize } = require('../db.js');
const { buildSample } = require('../public/sample.js');
const DEMO = require('./fixtures.js');
const { tempDir, sampleState } = require('./helpers.js');

const fresh = (funds) => Object.assign(JSON.parse(JSON.stringify(DEMO.group)), funds ? { funds } : {});
const say = (g, mt, text) => L.applyParsed(g, mt, text, P.parse(text, g.members));
const codes = (b) => b.notes.map((n) => n.code);
const fundsOf = (text) => P.parse(text, DEMO.group.members).funds;

test('parser: group money is understood in every language and never booked to a member', () => {
  const cases = [
    ['bank se 1 lakh loan mila', [{ source: 'bank', kind: 'in', amount: 100000 }]],
    ['bank loan 50000', [{ source: 'bank', kind: 'in', amount: 50000 }]],
    ['bank kist 5000 byaaj 800', [{ source: 'bank', kind: 'repay', amount: 5000 }, { source: 'bank', kind: 'interest', amount: 800 }]],
    ['CIF kist 2000', [{ source: 'cif', kind: 'repay', amount: 2000 }]],
    ['RF 15000 mila', [{ source: 'rf', kind: 'in', amount: 15000 }]],
    ['revolving fund 20000 aaya', [{ source: 'rf', kind: 'in', amount: 20000 }]],
    ['बैंक की किस्त 5000', [{ source: 'bank', kind: 'repay', amount: 5000 }]],
    ['बैंक को 800 ब्याज दिया', [{ source: 'bank', kind: 'interest', amount: 800 }]],
    ['सीआईएफ 30000 मिला', [{ source: 'cif', kind: 'in', amount: 30000 }]],
    ['बँकेचा हप्ता 4000', [{ source: 'bank', kind: 'repay', amount: 4000 }]],
    ['ব্যাংকের কিস্তি 3000', [{ source: 'bank', kind: 'repay', amount: 3000 }]],
    ['வங்கி தவணை 2500', [{ source: 'bank', kind: 'repay', amount: 2500 }]],
    ['బ్యాంకు వాయిదా 2500', [{ source: 'bank', kind: 'repay', amount: 2500 }]],
    ['bank installment 5000 and interest 700', [{ source: 'bank', kind: 'repay', amount: 5000 }, { source: 'bank', kind: 'interest', amount: 700 }]],
  ];
  for (const [text, want] of cases) {
    const r = P.parse(text, DEMO.group.members);
    assert.deepEqual(r.funds, want, text);
    assert.deepEqual(r.entries, [], `${text}: nothing booked to a member`);
    assert.deepEqual(r.issues.filter((x) => x.kind === 'no_name'), [], `${text}: no "whose?" question`);
  }
});

test('parser: a sentence that names a member is still about the member', () => {
  const r = P.parse('Sunita 100 bachat', DEMO.group.members);
  assert.deepEqual(r.funds || [], []);
  assert.equal(r.entries.length, 1);
});

test('parser: a source with an amount but no word for what happened asks', () => {
  const r = P.parse('bank 5000', DEMO.group.members);
  assert.deepEqual(r.funds, []);
  assert.ok(r.issues.some((x) => x.kind === 'fund_no_kind' && x.source === 'bank' && x.amount === 5000));
});

test('ledger: money in from a bank loan adds to cash and to what the group owes', () => {
  const g = fresh();
  const mt = L.newMeeting('2026-12-01');
  const b = say(g, mt, 'bank se 50000 loan mila');
  assert.deepEqual(codes(b), []);
  assert.deepEqual(b.funds, [{ source: 'bank', kind: 'in', amount: 50000 }]);
  const s = L.computeState(g, mt);
  assert.equal(s.cash, 4200 + 50000);
  assert.equal(s.funds.bank.after, 50000);
  assert.equal(s.funds.bank.in, 50000);
});

test('ledger: repaying the bank lowers cash and what is owed; interest lowers cash only', () => {
  const g = fresh({ bank: 20000 });
  const mt = L.newMeeting('2026-12-01');
  const b = say(g, mt, 'bank kist 2000 byaaj 300');
  assert.deepEqual(codes(b), []);
  const s = L.computeState(g, mt);
  assert.equal(s.cash, 4200 - 2300);
  assert.equal(s.funds.bank.before, 20000);
  assert.equal(s.funds.bank.after, 18000);
  assert.equal(s.funds.bank.interest, 300);
});

test('ledger: repaying more than the group owes is capped and flagged', () => {
  const g = fresh({ cif: 1500 });
  const mt = L.newMeeting();
  const b = say(g, mt, 'CIF kist 2000');
  assert.ok(codes(b).includes('fund_over'));
  assert.deepEqual(b.funds, [{ source: 'cif', kind: 'repay', amount: 1500 }]);
});

test('ledger: repaying a loan Baithak does not know of is not recorded, and asks', () => {
  const g = fresh();
  const mt = L.newMeeting();
  const b = say(g, mt, 'bank kist 2000');
  assert.ok(codes(b).includes('fund_none'));
  assert.equal(mt.batches.length, 0);
});

test('ledger: paying out more than the cash in hand is not recorded', () => {
  const g = fresh({ bank: 90000 });
  const mt = L.newMeeting();
  const b = say(g, mt, 'bank kist 9000');
  assert.ok(codes(b).includes('fund_cash'));
  assert.equal(mt.batches.length, 0);
});

test('ledger: the revolving fund is a grant, so it is never repaid', () => {
  const g = fresh({ rf: 15000 });
  const mt = L.newMeeting();
  const b = say(g, mt, 'RF kist 1000');
  assert.ok(codes(b).includes('fund_rf'));
  assert.equal(mt.batches.length, 0);
  say(g, mt, 'RF 15000 mila');
  assert.equal(L.computeState(g, mt).funds.rf.after, 30000);
});

test('ledger: closing carries the balances forward and keeps them in the record', () => {
  const g = fresh({ bank: 20000 });
  const mt = L.newMeeting('2026-12-01');
  say(g, mt, 'Sunita 100 bachat');
  say(g, mt, 'bank kist 2000 byaaj 300');
  const hist = [];
  const rec = L.closeMeeting(g, mt, hist);
  assert.deepEqual(g.funds, { bank: 18000, cif: 0, rf: 0 });
  assert.deepEqual(rec.funds.bank, { before: 20000, in: 0, repay: 2000, interest: 300, after: 18000 });
  assert.equal(rec.closingCash, 4200 + 100 - 2300);
  assert.equal(rec.funds.cif, undefined, 'sources never used are left out');
});

test('ledger: a meeting with no group money keeps exactly the old shape, so old seals never change', () => {
  const g = fresh();
  const mt = L.newMeeting('2026-12-01');
  say(g, mt, 'Sunita 100 bachat');
  const rec = L.closeMeeting(g, mt, []);
  assert.equal('funds' in rec, false);
  assert.equal('funds' in L.shape.record(rec), false);
  assert.equal('funds' in L.shape.batches(rec.batches)[0], false);
  const { history } = buildSample(P, L, { today: '2026-12-07' });
  for (const h of history) assert.equal(L.recordHash(h), L.recordHash(JSON.parse(JSON.stringify(h))));
});

test('ledger: undo removes a sentence of group money with everything else', () => {
  const g = fresh({ bank: 20000 });
  const mt = L.newMeeting();
  const b = say(g, mt, 'bank kist 2000');
  L.removeBatch(mt, b.id);
  assert.equal(L.computeState(g, mt).funds.bank.after, 20000);
});

test('ledger: merging two devices keeps a sentence that only has group money', () => {
  const g = fresh({ bank: 20000 });
  const mt = L.newMeeting('2026-12-01');
  say(g, mt, 'bank kist 2000');
  const mine = { v: 5, updatedAt: 2, group: g, meeting: mt, history: [], feed: [], removed: { batches: [], members: [] } };
  const theirs = JSON.parse(JSON.stringify(mine));
  theirs.updatedAt = 1;
  const out = L.mergeLedgers(mine, theirs);
  assert.equal(out.meeting.batches.length, 1);
  assert.equal(out.meeting.batches[0].funds[0].amount, 2000);
});

test('lokos sheet: the cash book counts group money and still balances', () => {
  const g = fresh({ bank: 20000 });
  const mt = L.newMeeting('2026-12-01');
  say(g, mt, 'Sunita 100 bachat');
  say(g, mt, 'bank kist 2000 byaaj 300');
  const hist = [];
  const rec = L.closeMeeting(g, mt, hist);
  const sh = L.lokosSheet(g, rec, hist);
  assert.equal(sh.cash.payments, 2300);
  assert.equal(sh.cash.balanced, true);
  assert.deepEqual(sh.funds.map((f) => f.source), ['bank']);
});

for (const kind of ['sqlite', 'json']) {
  test(`${kind}: group money survives a save and a reload`, () => {
    const st = sampleState();
    st.group.funds = { bank: 18000, cif: 500, rf: 15000 };
    st.meeting.batches.push({ id: 'bf1', text: 'bank kist 2000', at: '', entries: [], attendance: [], notes: [], funds: [{ source: 'bank', kind: 'repay', amount: 2000 }] });
    st.history[0].funds = { bank: { before: 20000, in: 0, repay: 2000, interest: 300, after: 18000 } };
    const store = openStore(tempDir(), { kind });
    store.write(0, st);
    const back = store.read().state;
    assert.deepEqual(back, normalize(st));
    assert.deepEqual(back.group.funds, { bank: 18000, cif: 500, rf: 15000 });
    assert.deepEqual(back.meeting.batches.at(-1).funds, [{ source: 'bank', kind: 'repay', amount: 2000 }]);
    assert.deepEqual(back.history[0].funds.bank.after, 18000);
    store.close();
  });
}

test('server shape: junk in group money is dropped, not stored', () => {
  const st = sampleState();
  st.group.funds = { bank: -5, evil: 9, rf: 100 };
  st.meeting.batches.push({ id: 'bf2', text: 'x', at: '', entries: [], attendance: [], notes: [], funds: [{ source: 'mars', kind: 'in', amount: 5 }, { source: 'cif', kind: 'steal', amount: 5 }, { source: 'bank', kind: 'in', amount: 0 }] });
  const n = normalize(st);
  assert.deepEqual(n.group.funds, { bank: 0, cif: 0, rf: 100 });
  assert.equal('funds' in n.meeting.batches.at(-1), false);
  // like every other amount: text where rupees belong refuses the save instead of guessing
  st.group.funds = { cif: 'x' };
  assert.throws(() => normalize(st), /real number of rupees/);
  st.group.funds = {};
  st.meeting.batches.at(-1).funds = [{ source: 'bank', kind: 'in', amount: -50 }];
  assert.throws(() => normalize(st), /below zero/);
});

test('every new label and check is in all six languages', () => {
  for (const k of ['fund_bank', 'fund_cif', 'fund_rf_name', 'fund_kind_in', 'fund_kind_repay', 'fund_kind_interest', 'fund_title', 'fund_owed',
    'fund_rf_got', 'fund_settings', 'fund_before', 'fund_after', 'fund_bank_owed', 'fund_cif_owed', 'fund_rf_total']) assert.ok(I.STRINGS[k], `${k} missing`);
  for (const code of ['fund_over', 'fund_none', 'fund_cash', 'fund_rf', 'fund_no_kind', 'too_big_fund']) {
    for (const lang of I.LANGS.map((l) => l.code)) {
      const text = I.noteText(lang, { level: 'warn', code, p: { src: 'bank', kind: 'repay', v: 2000, due: 1500, cash: 900 } }, DEMO.group);
      assert.ok(text && !/undefined|\{/.test(text), `${code} ${lang}: ${text}`);
    }
  }
});

test('a "nahi" in a bank sentence: with a new amount it corrects, alone it cancels and asks', () => {
  const r = P.parse('bank kist 5000 nahi', DEMO.group.members);
  assert.deepEqual(r.funds || [], []);
  assert.ok(r.issues.some((i) => i.kind === 'negated'));
  // found by Pratham: the amount after "nahi" replaces the first, as it does for a member
  assert.deepEqual(fundsOf('bank kist 5000 nahi 4000'), [{ source: 'bank', kind: 'repay', amount: 4000 }]);
  assert.deepEqual(fundsOf('बैंक किस्त 5000 नहीं 4000'), [{ source: 'bank', kind: 'repay', amount: 4000 }]);
  assert.deepEqual(fundsOf('bank loan 20000 mila nahi 25000'), [{ source: 'bank', kind: 'in', amount: 25000 }]);
  // the correction said before the word for what happened replaces the amount
  assert.deepEqual(fundsOf('bank se 5000 nahi 4000 kist'), [{ source: 'bank', kind: 'repay', amount: 4000 }]);
  assert.deepEqual(fundsOf('bank kist 4000'), [{ source: 'bank', kind: 'repay', amount: 4000 }]);
});

test('"bank" said in passing next to a member is not the group\'s money; next to an amount it still asks', () => {
  const m = DEMO.group.members;
  const r1 = P.parse('Rekha bank gayi thi, 500 bachat', m);
  assert.deepEqual(r1.entries.map((e) => `${e.memberId}:${e.type}:${e.amount}`), ['m2:saving:500']);
  assert.equal(r1.issues.length, 0);
  const r2 = P.parse('रेखा बैंक गई थी, 500 बचत', m);
  assert.equal(r2.entries.length, 1);
  assert.equal(r2.entries[0].amount, 500);
  const r3 = P.parse('Rekha bank se aayi, 100 bachat 50 jurmana', m);
  assert.deepEqual(r3.entries.map((e) => `${e.memberId}:${e.type}:${e.amount}`), ['m2:saving:100', 'm2:fine:50']);
  for (const t of ['Rekha 500 kist bank', 'Sunita bank 500', 'Rekha bank kist 5000']) {
    const r = P.parse(t, m);
    assert.equal(r.entries.length, 0, t);
    assert.equal(r.issues[0].kind, 'fund_mixed', t);
  }
});

test('Kannada: the group\'s bank, CIF and revolving fund money by voice', () => {
  const m = DEMO.group.members;
  const f = (t) => P.parse(t, m).funds.map((x) => `${x.source}:${x.kind}:${x.amount}`);
  assert.deepEqual(f('ಬ್ಯಾಂಕ್ ಕಂತು 5000'), ['bank:repay:5000']);
  assert.deepEqual(f('ಬ್ಯಾಂಕಿಗೆ 5000 ಕಂತು 300 ಬಡ್ಡಿ'), ['bank:repay:5000', 'bank:interest:300']);
  assert.deepEqual(f('ಬ್ಯಾಂಕ್ ಸಾಲ 50000 ಬಂತು'), ['bank:in:50000']);
  assert.deepEqual(f('ಸಿಐಎಫ್ 30000 ಬಂತು'), ['cif:in:30000']);
  assert.deepEqual(f('ಆರ್ಎಫ್ 15000 ಸಿಕ್ಕಿತು'), ['rf:in:15000']);
  assert.deepEqual(f('ಸುತ್ತು ನಿಧಿ 15000 ಬಂತು'), ['rf:in:15000']);
  assert.deepEqual(f('ಬ್ಯಾಂಕ್ ಕಂತು 5000 ಅಲ್ಲ 4000'), ['bank:repay:4000'], 'the corrected amount, never the first');
});

test('"bank se nikale" asks: money taken out with the bank named is the group\'s, not her savings', () => {
  const g = JSON.parse(JSON.stringify(DEMO.group));
  for (const said of ['Sunita ne bank se 2000 nikale', 'सुनीता ने बैंक से 2000 निकाले', 'Sunita withdrew 2000 from the bank', 'সুনীতা ব্যাংক থেকে 2000 তুলল', 'ಸುನೀತಾ ಬ್ಯಾಂಕಿನಿಂದ 2000 ಹಿಂಪಡೆದರು']) {
    const r = P.parse(said, g.members);
    assert.deepEqual(r.entries, [], said);
    assert.ok(r.issues.some((i) => i.kind === 'fund_mixed'), said);
  }
  for (const said of ['Sunita ne apni bachat se 2000 nikale', 'Sunita 2000 nikale']) {
    assert.deepEqual(P.parse(said, g.members).entries.map((e) => `${e.memberId}:${e.type}:${e.amount}`), ['m1:withdraw:2000'], said);
  }
});
