// A member's statement between two dates.
const L = require('../../public/ledger.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../public/tools.js');

test('a member statement between two dates, with today when it is in range', () => {
  const history = [
    { id: 'h2', date: '2026-11-15', members: [{ id: 'a', present: true, saving: 100, repay: 500, interest: 40, loan: 0, fine: 0, withdraw: 0 }] },
    { id: 'h1', date: '2026-10-15', members: [{ id: 'a', present: true, saving: 100, repay: 0, interest: 0, loan: 2000, fine: 0, withdraw: 0 }] },
  ];
  const all = T.statement(history, 'a', '', '', L.recordRows);
  assert.deepEqual(all.lines.map((l) => l.date), ['2026-10-15', '2026-11-15']);
  assert.equal(all.totals.saving, 200);
  assert.equal(all.totals.loan, 2000);
  const nov = T.statement(history, 'a', '2026-11-01', '2026-11-30', L.recordRows);
  assert.equal(nov.lines.length, 1);
  const withToday = T.statement(history, 'a', '2026-11-01', '', L.recordRows, { date: '2026-12-10', row: { attendance: true, saving: 100, repay: 0, interest: 0, loan: 0, fine: 0, withdraw: 0 } });
  assert.equal(withToday.lines.length, 2);
  assert.equal(withToday.lines[1].open, true);
});

const rec = (date, line) => ({ id: date, date, members: [{ id: 'a', present: true, saving: 0, repay: 0, interest: 0, loan: 0, fine: 0, withdraw: 0, ...line }] });

test('a meeting she missed shows as absent; a meeting before she joined is left out', () => {
  const history = [rec('2026-11-15', { present: false }), { id: 'x', date: '2026-10-15', members: [{ id: 'z', present: true, saving: 100 }] }];
  const st = T.statement(history, 'a', '', '', L.recordRows);
  assert.equal(st.lines.length, 1);
  assert.equal(st.lines[0].present, false);
});

test('the dates are inclusive, and a range that ends before it starts is empty', () => {
  const history = [rec('2026-11-30', { saving: 100 }), rec('2026-11-01', { saving: 100 })];
  assert.equal(T.statement(history, 'a', '2026-11-01', '2026-11-30', L.recordRows).lines.length, 2);
  assert.equal(T.statement(history, 'a', '2026-12-01', '2026-11-01', L.recordRows).lines.length, 0);
});

test('today counts only once something was said for her', () => {
  const today = (row) => ({ date: '2026-12-10', row: { attendance: null, saving: 0, repay: 0, interest: 0, loan: 0, fine: 0, withdraw: 0, ...row } });
  assert.equal(T.statement([], 'a', '', '', L.recordRows, today({})).lines.length, 0);
  assert.equal(T.statement([], 'a', '', '', L.recordRows, today({ attendance: false })).lines[0].present, false);
  assert.equal(T.statement([], 'a', '', '', L.recordRows, today({ saving: 100 })).totals.saving, 100);
});
