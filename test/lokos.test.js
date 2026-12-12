// The LokOS entry sheet: one closed meeting laid out the way a CRP types it into the LokOS app.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../public/parser.js');
const L = require('../public/ledger.js');
const I = require('../public/i18n.js');
const { buildSample } = require('../public/sample.js');

const sample = () => buildSample(P, L, { today: '2026-12-07' });

test('lokos sheet: one row per member, in LokOS order, with balances before and after', () => {
  const { group, history } = sample();
  const rec = history[0];
  const sheet = L.lokosSheet(group, rec, history);
  assert.equal(sheet.date, rec.date);
  assert.equal(sheet.number, history.length); // the newest meeting is meeting number N
  assert.equal(sheet.rows.length, rec.members.length);
  for (const r of sheet.rows) {
    const m = rec.members.find((x) => x.id === r.id);
    assert.equal(r.saving, m.saving);
    assert.equal(r.principal, m.repay);
    assert.equal(r.interest, m.interest);
    assert.equal(r.penalty, m.fine);
    assert.equal(r.newLoan, m.loan);
    assert.equal(r.withdrawal, m.withdraw);
    assert.equal(r.savingsBefore, m.savingsAfter - m.saving + m.withdraw);
    assert.equal(r.loanBefore, m.loanAfter - m.loan + m.repay);
    assert.equal(r.savingsAfter, m.savingsAfter);
    assert.equal(r.loanAfter, m.loanAfter);
  }
});

test('lokos sheet: totals match the meeting and the cash book balances', () => {
  const { group, history } = sample();
  for (const rec of history) {
    const s = L.lokosSheet(group, rec, history);
    assert.equal(s.totals.saving, rec.totals.saving);
    assert.equal(s.totals.principal, rec.totals.repay);
    assert.equal(s.totals.interest, rec.totals.interest);
    assert.equal(s.totals.newLoan, rec.totals.loan);
    assert.equal(s.cash.receipts, rec.totals.saving + rec.totals.repay + rec.totals.interest + rec.totals.fine);
    assert.equal(s.cash.payments, rec.totals.loan + (rec.totals.withdraw || 0));
    assert.equal(s.cash.opening + s.cash.receipts - s.cash.payments, s.cash.closing);
    assert.equal(s.cash.balanced, true);
  }
});

test('lokos sheet: meeting numbers count from the oldest meeting', () => {
  const { group, history } = sample();
  const nums = history.map((h) => L.lokosSheet(group, h, history).number);
  assert.deepEqual(nums, [6, 5, 4, 3, 2, 1]);
});

test('lokos sheet: a meeting saved by an older version still gives its amounts, with balances left blank', () => {
  const group = { name: 'Old', members: [{ id: 'a', name: 'Asha' }] };
  const rec = { id: 'old1', date: '2025-01-05', openingCash: 1000, closingCash: 1100, totals: { saving: 100, repay: 0, interest: 0, loan: 0, fine: 0, withdraw: 0, present: 1 },
    entries: [{ memberId: 'a', type: 'saving', amount: 100 }] };
  const s = L.lokosSheet(group, rec, [rec]);
  assert.equal(s.rows.length, 1);
  assert.equal(s.rows[0].name, 'Asha');
  assert.equal(s.rows[0].saving, 100);
  assert.equal(s.rows[0].savingsBefore, null);
  assert.equal(s.rows[0].loanAfter, null);
  assert.equal(s.cash.balanced, true);
});

test('lokos sheet: a cash book that does not add up is flagged, not hidden', () => {
  const { group, history } = sample();
  const rec = JSON.parse(JSON.stringify(history[0]));
  rec.closingCash += 50;
  const s = L.lokosSheet(group, rec, history);
  assert.equal(s.cash.balanced, false);
  assert.equal(s.cash.gap, 50);
});

test('lokos sheet: every label exists in all six languages', () => {
  for (const k of ['lk_btn', 'lk_title', 'lk_sub', 'lk_meeting_no', 'lk_how', 'lk_col_member', 'lk_col_present', 'lk_col_saving', 'lk_col_principal',
    'lk_col_interest', 'lk_col_penalty', 'lk_col_loan', 'lk_col_withdraw', 'lk_col_sav_bal', 'lk_col_loan_bal', 'lk_total', 'lk_cash', 'lk_opening',
    'lk_receipts', 'lk_payments', 'lk_closing', 'lk_balanced', 'lk_gap', 'lk_old', 'lk_typed', 'lk_present', 'lk_absent']) {
    assert.ok(I.STRINGS[k], `${k} missing`);
  }
});

test('UPI money is in the bank after closing: the next count expects only the box, the cash book lists UPI apart', () => {
  const DEMO = require('./fixtures.js');
  const g = JSON.parse(JSON.stringify(DEMO.group));
  const history = [];
  const mt = L.newMeeting('2026-12-10');
  for (const said of ['Rekha 500 kist UPI se', 'Sunita 100 bachat']) L.applyParsed(g, mt, said, P.parse(said, g.members));
  assert.equal(L.cashCheck(g, mt, 4300).diff, 0);
  const rec = L.closeMeeting(g, mt, history);
  assert.equal(rec.closingCash, 4300, 'the box: 4,200 + 100 saving');
  assert.equal(g.members.find((m) => m.id === 'm2').loan, 2500, 'the UPI repayment still lowers her loan');
  const sheet = L.lokosSheet(g, rec, history);
  assert.deepEqual(sheet.cash, { opening: 4200, receipts: 100, payments: 0, closing: 4300, balanced: true, gap: 0 });
  assert.deepEqual(sheet.bank, { in: 500, out: 0 });
  assert.equal(L.cashCheck(g, L.newMeeting('2026-12-17'), 4300).diff, 0, 'not ₹500 short at the next meeting');
  for (const lang of I.LANGS.map((l) => l.code)) assert.ok(!/[{}]/.test(I.t(lang, 'lk_upi_bank', { i: '₹500', o: '₹0' })), lang);
});

test('UPI after closing survives the database: read back, the cash book still balances', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { openStore } = require('../db.js');
  const DEMO = require('./fixtures.js');
  const g = JSON.parse(JSON.stringify(DEMO.group));
  const history = [];
  const mt = L.newMeeting('2026-12-10');
  for (const said of ['Rekha 500 kist UPI se', 'Meena 1000 loan UPI se', 'Sunita 100 bachat']) L.applyParsed(g, mt, said, P.parse(said, g.members));
  L.closeMeeting(g, mt, history);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'baithak-upi-'));
  const store = openStore(dir, { kind: 'sqlite' });
  try {
    assert.equal(store.write(0, { group: g, meeting: L.nextMeeting(), history }).ok, true);
    const back = store.read().state;
    const sheet = L.lokosSheet(back.group, back.history[0], back.history);
    assert.equal(sheet.cash.closing, 4300);
    assert.equal(sheet.cash.balanced, true);
    assert.deepEqual(sheet.bank, { in: 500, out: 1000 });
  } finally { store.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
