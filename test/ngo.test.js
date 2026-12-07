const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../public/parser.js');
const L = require('../public/ledger.js');
const N = require('../public/ngo.js');

const TODAY = '2026-12-08';
const demo = () => N.demoGroups(P, L, TODAY);
const byId = (id) => demo().find((g) => g.id === id);
const gradeOf = (g) => N.grade(L, g.state.group, g.state.meeting, g.state.history, TODAY);
const alertsOf = (g) => N.alerts(L, g.state.group, g.state.meeting, g.state.history, TODAY);

test('ngo: grade bands follow LokOS (A+ 90, A 80, B+ 70, B 60, C below)', () => {
  assert.deepEqual([100, 90, 89, 80, 79, 70, 69, 60, 59, 0].map(N.band), ['A+', 'A+', 'A', 'A', 'B+', 'B+', 'B', 'B', 'C', 'C']);
  assert.equal(N.band(null), null);
});

test('ngo: the demo is the same every time for the same day', () => {
  assert.deepEqual(demo().map((g) => gradeOf(g).pct), demo().map((g) => gradeOf(g).pct));
});

test('ngo: every demo group is real ledger data whose money adds up', () => {
  for (const g of demo()) {
    const { group, history } = g.state;
    for (let k = 0; k + 1 < history.length; k++) {
      assert.equal(history[k + 1].closingCash, history[k].openingCash, `${g.name}: cash carries from one meeting to the next`);
    }
    const s = L.computeState(group, L.newMeeting(TODAY));
    const savings = group.members.reduce((n, m) => n + m.savings, 0);
    assert.equal(Math.round(s.savingsTotal), Math.round(savings), `${g.name}: savings total is the sum of members`);
  }
});

test('ngo: marks are the measures weighted as in the grading sheet, and missing data is named, not guessed', () => {
  const r = gradeOf(byId('d1'));
  assert.equal(r.state, 'graded');
  const judged = r.items.filter((x) => x.marks !== null);
  assert.equal(r.max, judged.reduce((n, x) => n + x.max, 0));
  assert.equal(r.pct, Math.round((r.marks / r.max) * 100));
  assert.deepEqual(r.items.map((x) => [x.key, x.max]), [['meetings', 10], ['attendance', 10], ['savings', 10], ['books', 10], ['principal', 20], ['interest', 20], ['idle', 10]]);
  assert.deepEqual(r.missing, ['federation', 'bank']);
});

test('ngo: each demo story shows up as its grade and its alert', () => {
  const codes = (id) => alertsOf(byId(id)).map((a) => a.code);
  assert.match(gradeOf(byId('d1')).grade, /^A/, 'steady group grades A or A+');
  assert.equal(gradeOf(byId('d4')).grade, 'C', 'repayments stopped');
  assert.ok(codes('d4').includes('overdue'));
  assert.ok(codes('d5').includes('idle'), 'money lying in the box');
  assert.equal(gradeOf(byId('d5')).items.find((x) => x.key === 'principal').marks, null, 'no loans: repayment is not judged');
  assert.ok(codes('d6').includes('no_meeting'), 'stopped meeting');
  assert.ok(codes('d7').includes('attendance'), 'attendance fell');
  assert.equal(gradeOf(byId('d8')).state, 'new', 'one meeting is too few to grade');
  assert.ok(codes('d9').includes('open_meeting'), 'a meeting left open');
  assert.equal(alertsOf(byId('d1')).length, 0, 'a healthy group asks for nothing');
});

test('ngo: urgent alerts come first', () => {
  const rank = { urgent: 0, watch: 1, info: 2 };
  for (const g of demo()) {
    const levels = alertsOf(g).map((a) => rank[a.level]);
    assert.deepEqual(levels, [...levels].sort((a, b) => a - b), g.name);
  }
});

test('ngo: a group with no records yet asks for its first meeting', () => {
  const group = { name: 'New', village: '', monthlySaving: 100, interestRatePct: 1, meetingFrequency: 'monthly', openingCash: 0, loanMultiple: 3, members: [] };
  assert.deepEqual(N.alerts(L, group, L.nextMeeting(), [], TODAY).map((a) => a.code), ['no_data']);
  assert.equal(N.grade(L, group, L.nextMeeting(), [], TODAY).state, 'new');
});
