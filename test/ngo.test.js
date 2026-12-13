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

test('review 5: a group meeting on the same date every month has all its meetings on any day, and idle cash is marked on the exact share', () => {
  const mk = (cash, loans, dates) => {
    const g = { name: 'T', village: '', monthlySaving: 100, interestRatePct: 1, meetingFrequency: 'monthly', openingCash: cash, loanMultiple: 3,
      members: [{ id: 'x', name: 'Asha', names: {}, aliases: [], savings: 0, loan: loans }] };
    const h = [];
    for (const d of dates) L.closeMeeting(g, L.newMeeting(d), h);
    return { g, h };
  };
  const item = (st, key, day) => N.grade(L, st.g, L.nextMeeting(), st.h, day).items.find((x) => x.key === key);
  const regular = mk(1000, 9000, ['2026-09-10', '2026-10-10', '2026-11-10']);
  for (const day of ['2026-12-09', '2026-12-08', '2026-11-20']) {
    const m = item(regular, 'meetings', day);
    assert.deepEqual([m.p.n, m.p.t, m.value], [3, 3, 100], day);
  }
  const skipped = item(mk(1000, 9000, ['2026-09-10', '2026-11-10']), 'meetings', '2026-12-09');
  assert.deepEqual([skipped.p.n, skipped.p.t], [2, 3], 'a skipped month still shows');
  const idle = (cash, loans) => item(mk(cash, loans, ['2026-10-10', '2026-11-10']), 'idle', '2026-12-09').value;
  assert.deepEqual([idle(1040, 8960), idle(1040, 18960), idle(400, 9600)], [0, 50, 100], '10.4% none, 5.2% half, 4% full');
});

const itemOf = (id, key) => { const g = byId(id); return N.grade(L, g.state.group, g.state.meeting, g.state.history, TODAY).items.find((x) => x.key === key); };

test('found by Pratham: skipping meetings never raises the savings score; savings are due at every meeting that was due', () => {
  const g = byId('d6');
  const s = g.state;
  const it = itemOf('d6', 'savings');
  const meetings = itemOf('d6', 'meetings');
  assert.ok(meetings.p.n < meetings.p.t, 'Shakti missed meetings');
  assert.equal(it.p.t, s.group.monthlySaving * s.group.members.length * meetings.p.t, 'due for every meeting that was due');
  assert.ok(it.value <= 25, `about 22% by the sheet, was 67%: ${it.value}`);
});

test('found by Pratham: loans out and no meetings held scores 0 for repayment, never "not judged"', () => {
  const g = byId('d9');
  assert.ok(g.state.group.members.some((m) => m.loan > 0));
  for (const key of ['principal', 'interest']) {
    const it = itemOf('d9', key);
    assert.equal(it.marks, 0, key);
    assert.ok(it.p.t > 0 || it.p.n === 0, key);
  }
  const graded = N.grade(L, g.state.group, g.state.meeting, g.state.history, TODAY);
  assert.equal(graded.max, 90, 'the 40 repayment marks stay in the score');
});

test('a group with no loans out is still "not judged" on repayment, not given zero', () => {
  for (const d of demo()) {
    if (d.state.history.length < 2 || d.state.group.members.some((m) => m.loan > 0) || d.state.history.some((h) => h.loansTotal > 0)) continue;
    assert.equal(itemOf(d.id, 'principal').marks, null, d.id);
  }
});

test('quarterly (AAs Indore): a group meeting every three months has its meeting due, and is not flagged for a visit', () => {
  const g = { name: 'Q', village: '', monthlySaving: 300, interestRatePct: 1, meetingFrequency: 'quarterly', openingCash: 1000, loanMultiple: 3,
    members: [{ id: 'x', name: 'Asha', names: {}, aliases: [], savings: 0, loan: 0 }] };
  const h = [];
  for (const d of ['2026-03-10', '2026-06-10', '2026-09-10']) L.closeMeeting(g, L.newMeeting(d), h);
  const m = N.grade(L, g, L.nextMeeting(), h, '2026-11-30').items.find((x) => x.key === 'meetings');
  assert.deepEqual([m.p.n, m.p.t, m.value], [1, 1, 100]);
  assert.ok(!N.alerts(L, g, L.nextMeeting(), h, '2026-11-30').some((a) => a.code === 'no_meeting'), '81 days is on time for a quarterly group');
  assert.ok(N.alerts(L, g, L.nextMeeting(), h, '2027-02-20').some((a) => a.code === 'no_meeting'), 'over five months is late');
});
