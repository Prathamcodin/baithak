// The group's own bank account: cash taken to the bank, cash brought from it, and the passbook
// balance read out in the meeting (often by the bank sakhi), checked against the books.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../public/parser.js');
const L = require('../public/ledger.js');
const I = require('../public/i18n.js');
const DEMO = require('./fixtures.js');

const fresh = (sb) => {
  const g = JSON.parse(JSON.stringify(DEMO.group)); // ₹4,200 in the box
  if (sb !== undefined) g.funds = { ...(g.funds || {}), sb };
  return { g, mt: L.newMeeting('2026-12-10'), history: [] };
};
const say = (g, mt, text) => L.applyParsed(g, mt, text, P.parse(text, g.members));
const moves = (text) => P.parse(text, DEMO.group.members).funds.map((f) => `${f.source} ${f.kind} ${f.amount}`);

test('bank-account sentences are read in all seven languages', () => {
  const cases = {
    '5000 bank mein jama kiya': 'sb deposit 5000', 'bank me 5000 daale': 'sb deposit 5000', 'bank se 3000 nikale': 'sb withdraw 3000',
    'bank se 3000 nikal ke laaye': 'sb withdraw 3000', 'bank balance 42000': 'sb balance 42000', 'passbook mein 42000 hai': 'sb balance 42000',
    'deposited 5000 in the bank': 'sb deposit 5000', 'withdrew 3000 from the bank': 'sb withdraw 3000',
    '5000 बैंक में जमा किए': 'sb deposit 5000', 'बैंक से 3000 निकाले': 'sb withdraw 3000', 'बैंक बैलेंस 42000': 'sb balance 42000',
    'बँकेत 5000 जमा केले': 'sb deposit 5000', 'बँकेतून 3000 काढले': 'sb withdraw 3000',
    'ব্যাংকে 5000 জমা': 'sb deposit 5000', 'ব্যাংক থেকে 3000 তুলেছি': 'sb withdraw 3000', 'ব্যাংক ব্যালেন্স 42000': 'sb balance 42000',
    'வங்கியில் 5000 டெபாசிட்': 'sb deposit 5000', 'வங்கியிலிருந்து 3000 எடுத்தோம்': 'sb withdraw 3000', 'வங்கி இருப்பு 42000': 'sb balance 42000',
    'బ్యాంకులో 5000 జమ చేశాం': 'sb deposit 5000', 'బ్యాంకు నుంచి 3000 తీశాం': 'sb withdraw 3000', 'బ్యాంక్ బ్యాలెన్స్ 42000': 'sb balance 42000',
    'ಬ್ಯಾಂಕ್‌ಗೆ 5000 ಜಮಾ': 'sb deposit 5000', 'ಬ್ಯಾಂಕಿನಿಂದ 3000 ತೆಗೆದೆವು': 'sb withdraw 3000', 'ಬ್ಯಾಂಕ್ ಬ್ಯಾಲೆನ್ಸ್ 42000': 'sb balance 42000',
  };
  for (const [text, want] of Object.entries(cases)) assert.deepEqual(moves(text), [want], text);
});

test('the bank loan, a member’s own money, plans and "not" are not the bank account', () => {
  assert.deepEqual(moves('bank loan 50000 mila'), ['bank in 50000']);
  assert.deepEqual(moves('bank se 50000 mila'), ['bank in 50000']);
  assert.deepEqual(moves('bank ki kist 5000 bhari'), ['bank repay 5000']);
  assert.deepEqual(moves('bank ka byaaj 500'), ['bank interest 500']);
  const own = P.parse('Sunita ne bank se 2000 nikale', DEMO.group.members);
  assert.deepEqual(own.funds, []); // asked about, never guessed
  assert.deepEqual(P.parse('kal 5000 bank mein jama karenge', DEMO.group.members).issues.map((i) => i.kind), ['not_now']);
  assert.deepEqual(P.parse('5000 bank mein jama nahi kiya', DEMO.group.members).issues.map((i) => i.kind), ['negated']);
  assert.deepEqual(P.parse('Sunita 100 bachat', DEMO.group.members).entries.map((e) => e.type), ['saving']);
});

test('a deposit leaves the box and goes to the bank; the cash count is not "short"', () => {
  const { g, mt, history } = fresh(15000);
  say(g, mt, 'Sunita 100 bachat');
  const b = say(g, mt, '3000 bank mein jama kiya');
  assert.deepEqual(b.notes.map((n) => n.code), ['bank_dep_bal']);
  const s = L.computeState(g, mt);
  assert.equal(s.box, 4200 + 100 - 3000);
  assert.equal(s.bank.after, 18000);
  assert.equal(L.cashCheck(g, mt, 1300).diff, 0, 'the box holds 1,300 after the deposit: no false shortage');
  const rec = L.closeMeeting(g, mt, history);
  assert.equal(rec.closingCash, 1300);
  assert.equal(g.funds.sb, 18000, 'the balance carries to the next meeting');
  assert.deepEqual(rec.funds.sb, { before: 15000, deposit: 3000, withdraw: 0, upi: 0, after: 18000, checks: [] });
  const sheet = L.lokosSheet(g, rec, history);
  assert.equal(sheet.cash.balanced, true, 'the LokOS cash book still balances');
  assert.equal(sheet.bank.deposit, 3000);
});

test('a withdrawal brings cash to the box; more than the bank holds is refused', () => {
  const { g, mt } = fresh(2000);
  const over = say(g, mt, 'bank se 3000 nikale');
  assert.deepEqual(over.notes.map((n) => n.code), ['bank_wd_over']);
  assert.equal(L.computeState(g, mt).box, 4200, 'nothing recorded');
  say(g, mt, 'bank se 1500 nikale');
  const s = L.computeState(g, mt);
  assert.equal(s.box, 5700);
  assert.equal(s.bank.after, 500);
  // and the loan paid from it is covered by the box
  say(g, mt, 'Meena ko 5000 loan');
  assert.equal(L.computeState(g, mt).box, 700);
});

test('a deposit larger than the box is refused', () => {
  const { g, mt } = fresh(0);
  const b = say(g, mt, '9000 bank mein jama kiya');
  assert.deepEqual(b.notes.map((n) => n.code), ['bank_dep_cash']);
  assert.equal(L.computeState(g, mt).box, 4200);
});

test('the passbook balance read out: noted when unknown, then matched, or the gap is shown', () => {
  const { g, mt, history } = fresh(); // the group never said its balance
  assert.equal(L.computeState(g, mt).bank.known, false);
  assert.deepEqual(say(g, mt, 'bank balance 20000').notes.map((n) => n.code), ['bank_set']);
  assert.equal(L.computeState(g, mt).bank.after, 20000);
  say(g, mt, 'Rekha 500 kist UPI se'); // UPI goes through the bank account
  assert.equal(L.computeState(g, mt).bank.after, 20500);
  assert.deepEqual(say(g, mt, 'bank balance 20500').notes.map((n) => n.code), ['bank_match']);
  const more = say(g, mt, 'bank balance 20600');
  assert.deepEqual(more.notes.map((n) => [n.code, n.p.gap]), [['bank_more', 100]]);
  assert.equal(L.computeState(g, mt).bank.after, 20600, 'the passbook is the bank’s own record: it becomes the balance');
  const less = say(g, mt, 'bank balance 20550');
  assert.deepEqual(less.notes.map((n) => [n.code, n.p.gap]), [['bank_less', 50]]);
  const rec = L.closeMeeting(g, mt, history);
  assert.equal(g.funds.sb, 20550);
  assert.equal(rec.funds.sb.checks.length, 4);
  assert.deepEqual(rec.funds.sb.checks[2], { said: 20600, books: 20500, diff: 100 });
});

test('UPI money lands in the bank balance at closing instead of disappearing', () => {
  const { g, mt, history } = fresh(1000);
  say(g, mt, 'Rekha 500 kist UPI se');
  L.closeMeeting(g, mt, history);
  assert.equal(g.openingCash, 4200, 'the box is unchanged');
  assert.equal(g.funds.sb, 1500, 'the UPI repayment is in the bank');
});

test('the cash count points at a deposit written but still in the box', () => {
  const { g, mt } = fresh(15000);
  say(g, mt, 'Sunita 100 bachat');
  say(g, mt, '2000 bank mein jama kiya');
  const c = L.cashCheck(g, mt, 4300); // the 2,000 never left
  assert.equal(c.diff, 2000);
  assert.ok(c.causes.some((x) => x.code === 'cash_bank_dep' && x.p.v === 2000));
});

test('groups without a bank balance keep their old shapes and sheets', () => {
  const { g, mt, history } = fresh();
  say(g, mt, 'Sunita 100 bachat');
  const rec = L.closeMeeting(g, mt, history);
  assert.equal(rec.funds, undefined, 'no funds in the record, so old seals stay the same');
  assert.equal('sb' in g.funds, false);
  assert.deepEqual(L.lokosSheet(g, rec, history).bank, { in: 0, out: 0 });
});

test('the bank account survives the database and the shared shape checks', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { openStore } = require('../db.js');
  const { g, mt, history } = fresh(15000);
  say(g, mt, '3000 bank mein jama kiya');
  say(g, mt, 'bank balance 18000');
  L.closeMeeting(g, mt, history);
  const next = L.nextMeeting();
  for (const kind of ['sqlite', 'json']) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'baithak-bank-'));
    const store = openStore(dir, { kind });
    try {
      assert.equal(store.write(0, { group: g, meeting: next, history }).ok, true, kind);
      const back = store.read().state;
      assert.equal(back.group.funds.sb, 18000, kind);
      assert.deepEqual(back.history[0].funds.sb.checks, [{ said: 18000, books: 18000, diff: 0 }], kind);
      assert.equal(L.lokosSheet(back.group, back.history[0], back.history).cash.balanced, true, kind);
    } finally { store.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  }
  // a stored meeting with a bank move keeps it
  const shaped = L.shape.batches([{ id: 'b1', text: 'x', entries: [], attendance: [], notes: [], funds: [{ source: 'sb', kind: 'deposit', amount: 500 }, { source: 'sb', kind: 'loan', amount: 9 }] }]);
  assert.deepEqual(shaped[0].funds, [{ source: 'sb', kind: 'deposit', amount: 500 }]);
});

test('every new message reads in every language with nothing left unfilled', () => {
  const g = DEMO.group;
  const notes = [['bank_dep', { v: 5000 }], ['bank_dep_bal', { v: 5000, bal: 20000 }], ['bank_wd', { v: 3000 }], ['bank_wd_bal', { v: 3000, bal: 17000 }],
    ['bank_set', { v: 20000 }], ['bank_match', { v: 20000 }], ['bank_more', { v: 20600, books: 20500, gap: 100 }], ['bank_less', { v: 20550, books: 20600, gap: 50 }],
    ['bank_dep_cash', { v: 9000, cash: 4200 }], ['bank_wd_over', { v: 3000, bal: 2000 }], ['cash_bank_dep', { v: 2000 }], ['cash_bank_wd', { v: 2000 }]];
  for (const lang of I.LANGS.map((l) => l.code)) {
    for (const [code, p] of notes) {
      const text = I.noteText(lang, { code, p }, g);
      assert.ok(text && !/[{}]/.test(text) && !text.startsWith('n_'), `${lang} ${code}: ${text}`);
    }
    for (const [key, p] of [['fund_sb', {}], ['bank_in_hand', { v: '₹1' }], ['bank_balance_is', { v: '₹1' }], ['bank_not_set', {}], ['bank_field', {}], ['bank_field_hint', {}], ['sp_bank', { v: 1 }], ['lk_bank_moves', { d: '₹1', w: '₹2' }], ['fund_kind_deposit', {}], ['fund_kind_withdraw', {}], ['fund_kind_balance', {}]]) {
      const text = I.t(lang, key, p);
      assert.ok(text && text !== key && !/[{}]/.test(text), `${lang} ${key}`);
    }
  }
});
