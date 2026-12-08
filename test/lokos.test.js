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
