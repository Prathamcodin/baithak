const test = require('node:test');
const assert = require('node:assert/strict');
const { parse } = require('../public/parser.js');
const L = require('../public/ledger.js');
const DEMO = require('./fixtures.js');

const fresh = () => JSON.parse(JSON.stringify(DEMO.group));
const say = (group, meeting, text) => L.applyParsed(group, meeting, text, parse(text, group.members));
const codes = (batch) => batch.notes.map((n) => n.code);

test('balances and group cash update', () => {
  const g = fresh();
  const mt = L.newMeeting('2026-11-30');
  say(g, mt, 'Sunita 100 bachat. Rekha 500 kist, 60 byaaj. Meena ko 2000 loan');
  const s = L.computeState(g, mt);
  assert.equal(s.rows.m1.savingsAfter, 2500);
  assert.equal(s.rows.m2.loanAfter, 2500);
  assert.equal(s.rows.m3.loanAfter, 2000);
  assert.equal(s.cash, 4200 + 100 + 500 + 60 - 2000);
  assert.equal(s.savingsTotal, 23400 + 100);
  assert.equal(s.loansTotal, 9500 - 500 + 2000);
});

test('correct interest gives no warning, wrong interest does', () => {
  const g = fresh();
  const mt = L.newMeeting();
  assert.deepEqual(codes(say(g, mt, 'Rekha 60 byaaj')), []);
  const b = say(g, mt, 'Pushpa 20 byaaj');
  assert.deepEqual(b.notes[0], { level: 'warn', code: 'interest_mismatch', p: { m: 'm6', v: 20, expected: 30 } });
});

test('repayment larger than the loan is caught', () => {
  const b = say(fresh(), L.newMeeting(), 'Pushpa 2000 kist');
  assert.deepEqual(b.notes[0].p, { m: 'm6', v: 2000, due: 1500 });
  assert.equal(b.notes[0].code, 'repay_over');
});

test('loan larger than cash in hand is caught', () => {
  const b = say(fresh(), L.newMeeting(), 'Geeta ko 9000 loan');
  assert.ok(codes(b).includes('loan_cash'));
});

test('"everyone" skips absent members', () => {
  const g = fresh();
  const mt = L.newMeeting();
  say(g, mt, 'Kamla nahi aayi');
  say(g, mt, 'sab ne 100 bachat');
  const s = L.computeState(g, mt);
  assert.equal(s.totals.saving, 900);
  assert.equal(s.rows.m5.saving, 0);
});

test('nothing understood is not stored and asks again', () => {
  const g = fresh();
  const mt = L.newMeeting();
  const b = say(g, mt, 'aaj mausam accha hai');
  assert.equal(mt.batches.length, 0);
  assert.deepEqual(codes(b), ['not_understood']);
});

test('flagged members come from the last warning', () => {
  const g = fresh();
  const mt = L.newMeeting();
  say(g, mt, 'Pushpa 2000 kist');
  assert.deepEqual([...L.flaggedMembers(mt)], ['m6']);
});

test('closing a meeting carries balances forward', () => {
  const g = fresh();
  const mt = L.newMeeting('2026-11-30');
  say(g, mt, 'sab ne 100 bachat');
  say(g, mt, 'Anita 1000 kist 100 byaaj');
  const history = [];
  const rec = L.closeMeeting(g, mt, history);
  assert.equal(g.members[7].loan, 4000);
  assert.equal(g.members[0].savings, 2500);
  assert.equal(g.openingCash, 4200 + 1000 + 1000 + 100);
  assert.equal(rec.savingsTotal, 24400);
  assert.equal(history[0], rec);
});

test('demo history is consistent with demo balances', () => {
  const g = fresh();
  const s = L.computeState(g, L.newMeeting());
  const last = DEMO.history[0];
  assert.equal(last.closingCash, g.openingCash);
  assert.equal(last.savingsTotal, s.savingsTotal);
  assert.equal(last.loansTotal, s.loansTotal);
  for (const h of DEMO.history) {
    const t = h.totals;
    assert.equal(h.openingCash + t.saving + t.repay + t.interest + t.fine - t.loan, h.closingCash, h.date);
  }
});

test('summary counts everyone not present as absent', () => {
  const g = fresh();
  const mt = L.newMeeting();
  say(g, mt, 'Kamla nahi aayi');
  say(g, mt, 'Sunita 100 bachat');
  const t = L.computeState(g, mt).totals;
  assert.equal(t.present, 1);
  assert.equal(t.absent, 9); // 1 said absent + 8 never marked
  assert.equal(t.markedAbsent, 1);
});

test('"everyone" gives one warning, not one per member', () => {
  const g = fresh();
  const b = say(g, L.newMeeting(), 'sab ne 200 bachat');
  assert.deepEqual(b.notes.filter((n) => n.level === 'warn').map((n) => n.code), ['all_diff']);
});

test('"sab haazir" marks everyone present', () => {
  const g = fresh();
  const mt = L.newMeeting();
  say(g, mt, 'sab haazir');
  assert.equal(L.computeState(g, mt).totals.present, 10);
});

test('closing keeps the date, notes, every sentence and each member\'s line', () => {
  const g = fresh();
  const mt = L.newMeeting('2026-11-30');
  mt.notes = 'Bank visit on Monday';
  say(g, mt, 'Kamla nahi aayi');
  say(g, mt, 'Sunita 100 bachat');
  const history = [];
  const rec = L.closeMeeting(g, mt, history);
  assert.equal(rec.id, mt.id);
  assert.equal(rec.date, '2026-11-30');
  assert.equal(rec.notes, 'Bank visit on Monday');
  assert.deepEqual(rec.batches.map((b) => b.text), ['Kamla nahi aayi', 'Sunita 100 bachat']);
  const rows = L.recordRows(rec);
  assert.equal(rows.m1.saving, 100);
  assert.equal(rows.m1.present, true);
  assert.equal(rows.m1.savingsAfter, 2500);
  assert.equal(rows.m5.present, false);
  assert.equal(rows.m2.present, null);
});

test('the next meeting has no date until it starts', () => {
  const next = L.nextMeeting();
  assert.equal(next.started, false);
  assert.equal(next.date, '');
  const started = L.newMeeting('2026-12-28');
  assert.equal(started.started, true);
  assert.equal(started.date, '2026-12-28');
  assert.notEqual(next.id, started.id);
});

test('register: a tick for every member who saved at each meeting', () => {
  const g = fresh();
  const history = [];
  const oct = L.newMeeting('2026-10-30');
  say(g, oct, 'sab ne 100 bachat');
  L.closeMeeting(g, oct, history);
  const nov = L.newMeeting('2026-11-30');
  say(g, nov, 'Kamla nahi aayi');
  say(g, nov, 'Sunita 100 bachat');
  const reg = L.registerData(g, nov, history);
  assert.deepEqual(reg.columns.map((c) => [c.date, c.live]), [['2026-10-30', false], ['2026-11-30', true]]);
  const row = (id) => reg.rows.find((r) => r.id === id);
  assert.deepEqual(row('m1').cells.map((c) => c.state), ['saved', 'saved']);
  assert.deepEqual([row('m1').saved, row('m1').of, row('m1').total], [2, 2, 200]);
  assert.deepEqual(row('m5').cells.map((c) => c.state), ['saved', 'absent']);
  assert.deepEqual(row('m2').cells.map((c) => c.state), ['saved', 'unmarked']);
  assert.deepEqual(reg.footer, [{ saved: 10, came: 10, amount: 1000 }, { saved: 1, came: 1, amount: 100 }]);
});

test('register: a member who joined later has empty cells before joining', () => {
  const g = fresh();
  const history = [];
  const oct = L.newMeeting('2026-10-30');
  say(g, oct, 'sab ne 100 bachat');
  L.closeMeeting(g, oct, history);
  g.members.push({ id: 'm11', name: 'Asha', names: {}, aliases: [], savings: 0, loan: 0 });
  const reg = L.registerData(g, L.nextMeeting(), history);
  const asha = reg.rows.find((r) => r.id === 'm11');
  assert.deepEqual(asha.cells.map((c) => c.state), ['none', 'unmarked']);
  assert.deepEqual([asha.saved, asha.of], [0, 0], 'neither the meeting before joining nor an unstarted one counts');
  assert.equal(reg.columns[1].started, false);
});

test('register: meetings saved by older versions still show who saved', () => {
  const old = { id: 'old', date: '2026-01-01', totals: {}, entries: [{ memberId: 'm1', type: 'saving', amount: 100 }, { memberId: 'm2', type: 'repay', amount: 500 }] };
  const reg = L.registerData(fresh(), L.nextMeeting(), [old]);
  assert.deepEqual(reg.rows.slice(0, 3).map((r) => r.cells[0].state), ['saved', 'came', 'none']);
});

test('removing one entry, or one whole sentence', () => {
  const g = fresh();
  const mt = L.newMeeting();
  say(g, mt, 'Sunita 100 bachat. Rekha 500 kist');
  say(g, mt, 'Meena 100 bachat');
  assert.deepEqual(L.removeEntry(mt, 'm1', 'saving'), { memberId: 'm1', type: 'saving', amount: 100 });
  assert.equal(L.removeEntry(mt, 'm1', 'saving'), null);
  assert.equal(mt.batches.length, 2, 'the sentence still holds Rekha\'s repayment');
  L.removeEntry(mt, 'm3', 'saving');
  assert.equal(mt.batches.length, 1, 'an empty sentence is dropped');
  const removed = L.removeBatch(mt, mt.batches[0].id);
  assert.equal(removed.text, 'Sunita 100 bachat. Rekha 500 kist');
  assert.equal(mt.batches.length, 0);
  assert.equal(L.removeBatch(mt, 'missing'), null);
});

test('register columns are in date order even if meetings were closed out of order', () => {
  const g = fresh();
  const history = [];
  const late = L.newMeeting('2026-11-30');
  say(g, late, 'Sunita 100 bachat');
  L.closeMeeting(g, late, history);
  const early = L.newMeeting('2026-11-15');
  say(g, early, 'Rekha 100 bachat');
  L.closeMeeting(g, early, history);
  const reg = L.registerData(g, L.nextMeeting(), history);
  assert.deepEqual(reg.columns.filter((c) => !c.live).map((c) => c.date), ['2026-11-15', '2026-11-30']);
});

// Two copies of one ledger, as two phones would hold them after both changed it.
function twoPhones() {
  const g = fresh();
  const mt = L.newMeeting('2026-11-30');
  say(g, mt, 'Sunita 100 bachat');
  const base = { group: g, meeting: mt, history: [], feed: [], removed: { batches: [], members: [] }, updatedAt: 1 };
  return [JSON.parse(JSON.stringify(base)), JSON.parse(JSON.stringify(base))];
}

test('merge: sentences recorded on two phones at the same time are both kept', () => {
  const [a, b] = twoPhones();
  say(a.group, a.meeting, 'Rekha 100 bachat');
  a.updatedAt = 2;
  say(b.group, b.meeting, 'Meena 100 bachat');
  b.updatedAt = 3;
  const m = L.mergeLedgers(a, b);
  // entries made in the same millisecond on two phones may come in either order
  assert.deepEqual(m.meeting.batches.map((x) => x.text).sort(), ['Meena 100 bachat', 'Rekha 100 bachat', 'Sunita 100 bachat']);
  assert.equal(m.meeting.batches[0].text, 'Sunita 100 bachat', 'the earlier sentence stays first');
  assert.equal(L.computeState(m.group, m.meeting).totals.saving, 300);
});

test('merge: something removed on one phone does not come back from the other', () => {
  const [a, b] = twoPhones();
  const first = a.meeting.batches[0].id;
  L.removeBatch(a.meeting, first);
  a.removed.batches.push(first);
  a.updatedAt = 2;
  say(b.group, b.meeting, 'Meena 100 bachat');
  b.updatedAt = 3;
  const m = L.mergeLedgers(a, b);
  assert.deepEqual(m.meeting.batches.map((x) => x.text), ['Meena 100 bachat']);
  assert.deepEqual(m.removed.batches, [first]);
});

test('merge: members added on either phone are kept, removed ones stay removed with their entries', () => {
  const [a, b] = twoPhones();
  a.group.members.push({ id: 'm11', name: 'Asha', names: {}, aliases: [], savings: 0, loan: 0 });
  a.updatedAt = 2;
  b.group.members = b.group.members.filter((x) => x.id !== 'm1');
  b.removed.members.push('m1');
  b.updatedAt = 3;
  const m = L.mergeLedgers(a, b);
  const ids = m.group.members.map((x) => x.id);
  assert.ok(ids.includes('m11'));
  assert.ok(!ids.includes('m1'));
  assert.equal(m.meeting.batches.length, 0, "Sunita's saving went with her");
});

test('merge: a phone that closed a meeting wins over one that did not', () => {
  const [a, b] = twoPhones();
  L.closeMeeting(a.group, a.meeting, a.history);
  a.meeting = L.nextMeeting();
  b.updatedAt = 99;
  assert.equal(L.mergeLedgers(a, b), a, 'nothing new on the other phone: the closed ledger as it is');
  assert.equal(L.mergeLedgers(b, a), a);
});

test('merge: a sentence said on the other phone while this one closed the meeting is kept, not lost', () => {
  const [a, b] = twoPhones();
  say(b.group, b.meeting, 'Meena 100 bachat'); // phone B, still in the meeting
  b.updatedAt = 99;
  L.closeMeeting(a.group, a.meeting, a.history); // phone A closes it without B's sentence
  a.meeting = L.nextMeeting();
  for (const m of [L.mergeLedgers(a, b), L.mergeLedgers(b, a)]) {
    assert.equal(m.history.length, 1, "A's closed meeting stands");
    assert.deepEqual(m.meeting.batches.map((x) => x.text), ['Meena 100 bachat'], "B's sentence moves to the open meeting");
    assert.ok(m.meeting.started && m.meeting.date);
    assert.equal(L.computeState(m.group, m.meeting).totals.saving, 100);
  }
});

test('merge: the moved sentence stays on screen with what Baithak said about it', () => {
  const [a, b] = twoPhones();
  b.feed = [];
  say(b.group, b.meeting, 'Meena 100 bachat');
  const moved = b.meeting.batches[b.meeting.batches.length - 1];
  b.feed.push({ role: 'user', text: 'Meena 100 bachat' }, { role: 'app', batchId: moved.id, entries: moved.entries, notes: [] });
  L.closeMeeting(a.group, a.meeting, a.history);
  a.meeting = L.nextMeeting();
  a.feed = [];
  const m = L.mergeLedgers(a, b);
  assert.deepEqual(m.feed.map((f) => f.batchId), [moved.id]);
});

test('merge: a meeting started on one phone stays started', () => {
  const [a, b] = twoPhones();
  b.meeting.started = false;
  b.meeting.date = '';
  b.meeting.batches = [];
  b.updatedAt = 5;
  const m = L.mergeLedgers(a, b);
  assert.equal(m.meeting.started, true);
  assert.equal(m.meeting.date, '2026-11-30');
  assert.equal(m.meeting.batches.length, 1);
});

test('money that belongs to nobody is not recorded', () => {
  const g = fresh();
  const mt = L.newMeeting();
  const none = say(g, mt, 'Sunita 500 kist'); // Sunita has no loan
  assert.equal(none.entries.length, 0);
  assert.equal(mt.batches.length, 0, 'nothing stored');
  assert.deepEqual(codes(none), ['repay_noloan']);
  const over = say(g, mt, 'Pushpa 2000 kist'); // owes 1500
  assert.deepEqual(over.entries, [{ memberId: 'm6', type: 'repay', amount: 1500 }]);
  const big = say(g, mt, 'Geeta ko 90000 loan');
  assert.equal(big.entries.length, 0);
  const s = L.computeState(g, mt);
  assert.equal(s.cash, 4200 + 1500, 'cash only moves by what was recorded');
  assert.equal(s.rows.m6.loanAfter, 0);
  assert.ok(s.cash >= 0);
});

test('"needs check" keeps every warning of the meeting until its sentence is removed', () => {
  const g = fresh();
  const mt = L.newMeeting();
  const w = say(g, mt, 'Rekha 40 byaaj');
  say(g, mt, 'Sunita 100 bachat');
  assert.deepEqual([...L.flaggedMembers(mt)], ['m2']);
  L.removeBatch(mt, w.id);
  assert.equal(L.flaggedMembers(mt).size, 0);
});

test('negative money shows a real minus sign', () => {
  assert.equal(L.rupees(-5740), '−₹5,740');
  assert.equal(L.rupees(5740), '₹5,740');
});

test('"everyone except" leaves the exception out', () => {
  const g = fresh();
  const mt = L.newMeeting();
  say(g, mt, 'sab haazir siway Sunita');
  say(g, mt, 'sab ne 100 bachat siway Rekha');
  const s = L.computeState(g, mt);
  assert.equal(s.rows.m1.attendance, false);
  assert.equal(s.rows.m1.saving, 0, 'absent Sunita gets no saving');
  assert.equal(s.rows.m2.saving, 0, 'Rekha was excepted');
  assert.equal(s.totals.saving, 800);
});

test('review 3: no-loan interest dropped, loan check ignores word order, "milake" split', () => {
  const g = fresh();
  const mt = L.newMeeting();
  const b = say(g, mt, 'Sunita 500 kist 60 byaaj');
  assert.deepEqual(b.entries, []);
  assert.equal(L.computeState(g, mt).cash, 4200);
  const m = say(g, mt, 'Rekha 560 kist byaaj milake');
  assert.deepEqual(m.entries.map((e) => [e.type, e.amount]), [['interest', 60], ['repay', 500]]);
  const g2 = fresh();
  g2.openingCash = 1000;
  const mt2 = L.newMeeting();
  const o = say(g2, mt2, 'Meena ko 2000 loan, Sunita 1500 bachat');
  assert.deepEqual(o.entries.map((e) => e.type).sort(), ['loan', 'saving'], 'the saving pays for the loan whatever the order');
});

test('finale: savings withdrawal lowers savings and cash, with checks', () => {
  const g = fresh();
  const mt = L.newMeeting();
  const b = say(g, mt, 'Sunita ne 500 nikale');
  assert.deepEqual(b.entries, [{ memberId: 'm1', type: 'withdraw', amount: 500 }]);
  let s = L.computeState(g, mt);
  assert.equal(s.rows.m1.savingsAfter, 2400 - 500);
  assert.equal(s.cash, 4200 - 500);
  assert.equal(s.totals.withdraw, 500);
  // more than she has saved: not recorded
  const over = say(g, mt, 'Sunita bachat 5000 wapas');
  assert.deepEqual(over.entries, []);
  assert.ok(codes(over).includes('withdraw_over'));
  // more than the cash in hand: not recorded
  g.openingCash = 100;
  const cash = say(g, L.newMeeting(), 'Geeta ne 500 nikale');
  assert.ok(codes(cash).includes('withdraw_cash'));
  // a member with a loan can withdraw, with a warning
  const loan = say(fresh(), L.newMeeting(), 'Rekha ne 200 nikale');
  assert.equal(loan.entries.length, 1);
  assert.ok(codes(loan).includes('withdraw_loan'));
  // the closed record keeps it
  const g2 = fresh();
  const mt2 = L.newMeeting('2026-12-13');
  say(g2, mt2, 'Meena ne 300 nikale');
  const rec = L.closeMeeting(g2, mt2, []);
  assert.equal(rec.members.find((r) => r.id === 'm3').withdraw, 300);
  assert.equal(g2.members.find((m) => m.id === 'm3').savings, 2000);
  assert.equal(rec.closingCash, 4200 - 300);
});

test('finale: a loan said with its own amount before a repayment is kept', () => {
  const g = fresh();
  const b = say(g, L.newMeeting(), 'Rekha 2000 loan 500 kist');
  assert.deepEqual(b.entries.map((e) => [e.type, e.amount]).sort(), [['loan', 2000], ['repay', 500]]);
});

test('review 4: interest twice, absence after money, repaying a loan given today', () => {
  const g = fresh();
  const mt = L.newMeeting();
  say(g, mt, 'Rekha 560 kist byaaj milake');
  const twice = say(g, mt, 'Rekha 60 byaaj');
  assert.ok(codes(twice).includes('interest_dup'), 'a second interest payment is flagged');
  assert.ok(!codes(twice).includes('interest_mismatch'));
  say(g, mt, 'Sunita 100 bachat');
  assert.ok(codes(say(g, mt, 'Sunita absent')).includes('absent_has_entry'));
  assert.ok(!codes(say(g, mt, 'Geeta absent')).includes('absent_has_entry'), 'no money, no warning');
  say(g, mt, 'Meena 2000 loan');
  assert.deepEqual(codes(say(g, mt, 'Meena 500 kist')), ['repay_newloan']);
  assert.deepEqual(codes(say(g, mt, 'Meena 40 byaaj')), ['interest_newloan']);
  assert.deepEqual(codes(say(g, mt, 'Kamla 500 kist byaaj milake')), ['repay_noloan'], 'no confusing "split" note without a loan');
});

test('review 5: clearer refusals and safe undo', () => {
  const { parse } = require('../public/parser.js');
  const DEMO = require('./fixtures.js');
  const g = JSON.parse(JSON.stringify(DEMO.group));
  const mt = L.newMeeting();
  const say = (t) => L.applyParsed(g, mt, t, parse(t, g.members));
  assert.deepEqual(say('Meena 2000 loan 500 kist').notes.map((n) => n.code), ['repay_newloan'], 'loan said in the same sentence');
  say('Pushpa 1500 kist');
  assert.deepEqual(say('Pushpa 500 kist').notes.map((n) => n.code), ['repay_done'], 'already repaid in full today');

  const g2 = JSON.parse(JSON.stringify(DEMO.group));
  const m2 = L.newMeeting();
  const s = L.applyParsed(g2, m2, 'x', parse('Sunita 100 bachat', g2.members));
  L.applyParsed(g2, m2, 'x', parse('Sunita 2500 bachat nikali', g2.members));
  assert.ok(L.removalBreaks(g2, m2, (m) => L.removeBatch(m, s.id)), 'the withdrawal used this saving');
  assert.ok(L.removalBreaks(g2, m2, (m) => L.removeEntry(m, 'm1', 'saving')));
  assert.equal(m2.batches.length, 2, 'the check changes nothing');
  assert.ok(!L.removalBreaks(g2, m2, (m) => m.batches.pop()), 'the newest sentence can always go');
});

test('cash count: a match needs no causes', () => {
  const g = fresh();
  const mt = L.newMeeting();
  say(g, mt, 'Sunita 100 bachat. Rekha 500 kist');
  const r = L.cashCheck(g, mt, 4800);
  assert.deepEqual([r.expected, r.counted, r.diff, r.causes], [4800, 4800, 0, []]);
});

test('cash count: names the entry that explains the gap', () => {
  const causes = (text, counted) => {
    const g = fresh();
    const mt = L.newMeeting();
    for (const t of [].concat(text)) say(g, mt, t);
    return L.cashCheck(g, mt, counted).causes.map((c) => [c.code, c.p.m, c.p.v, c.p.real]);
  };
  // 4200 + 500 + 100 = 4800 in the books
  assert.deepEqual(causes('Rekha 500 kist. Sunita 100 bachat', 4300), [['cash_not_paid', 'm2', 500, undefined]]);
  // the loan was written down but not handed over: 2000 more cash than the books say
  assert.deepEqual(causes('Meena ko 2000 loan', 4200), [['cash_not_given', 'm3', 2000, undefined]]);
  // one saving said again later (twice in one sentence is already merged)
  assert.deepEqual(causes(['Sunita 100 bachat', 'Sunita 100 bachat'], 4300), [['cash_twice', 'm1', 100, undefined]]);
  // an extra zero (1000 instead of 100) and a missing one (50 instead of 500)
  assert.deepEqual(causes('Geeta 1000 bachat', 4300), [['cash_zero', 'm4', 1000, 100]]);
  assert.deepEqual(causes('Pushpa 50 kist', 4700), [['cash_zero', 'm6', 50, 500]]);
  // no entry fits: nothing to suggest
  assert.deepEqual(causes('Rekha 500 kist', 4690), []);
});

test('cash count: a saving that was paid but not said, at most 3 causes', () => {
  const g = fresh();
  const mt = L.newMeeting();
  say(g, mt, 'Sunita, Rekha, Meena, Geeta, Kamla, Pushpa, Savitri, Anita, Lakshmi 100 bachat. Radha absent');
  const r = L.cashCheck(g, mt, 5200); // 4200 + 900 in the books, Radha absent: no one left who did not save
  assert.equal(r.diff, 100);
  assert.deepEqual(r.causes, []);
  const g2 = fresh();
  const mt2 = L.newMeeting();
  say(g2, mt2, 'Sunita, Rekha, Meena, Geeta, Kamla, Pushpa, Savitri, Anita, Lakshmi 100 bachat');
  assert.deepEqual(L.cashCheck(g2, mt2, 5200).causes.map((c) => [c.code, c.p.m]), [['cash_unsaid', 'm10']]);
  const g3 = fresh();
  const mt3 = L.newMeeting();
  say(g3, mt3, 'Sunita 100 bachat');
  assert.equal(L.cashCheck(g3, mt3, 4400).causes.length, 3); // nine could have saved: only three are named
});

test('a line for a member who left the group never crashes the maths', () => {
  const g = fresh();
  const mt = L.newMeeting('2026-12-06');
  const id = g.members[0].id;
  mt.batches.push({ id: 'bx', text: '', notes: [], entries: [{ memberId: 'gone', type: 'saving', amount: 100 }, { memberId: id, type: 'saving', amount: 100 }],
    attendance: [{ memberId: 'gone', present: true }] });
  const s = L.computeState(g, mt);
  assert.equal(s.totals.saving, 100);
  assert.equal(s.rows[id].saving, 100);
});

// Two phones in the same meeting, each sentence stamped with the time it was said.
function twoPhonesAt() {
  const [a, b] = twoPhones(); // cash ₹4,300 after "Sunita 100 bachat"
  for (const st of [a, b]) st.meeting.batches[0].at = '2026-11-30T10:00:00.000Z';
  const sayAt = (st, text, at) => { say(st.group, st.meeting, text); st.meeting.batches[st.meeting.batches.length - 1].at = at; };
  return [a, b, sayAt];
}
const mergeBoth = (a, b) => { a.updatedAt = 2; b.updatedAt = 3; const m = L.mergeLedgers(a, b); return [m, L.mergeChecks(m, a, b)]; };

test('merge check: two loans that each fit the cash, but not together, are flagged on every phone', () => {
  const [a, b, sayAt] = twoPhonesAt();
  sayAt(a, 'Meena ko 4000 loan', '2026-11-30T10:01:00.000Z');
  sayAt(b, 'Geeta ko 4000 loan', '2026-11-30T10:02:00.000Z');
  const [m, warns] = mergeBoth(a, b);
  assert.deepEqual(warns, [{ level: 'warn', code: 'merge_cash', p: { m: 'm4', type: 'loan', v: 4000, cash: 300 } }]);
  assert.deepEqual([...L.flaggedMembers(m.meeting)], ['m4'], 'the later loan is the one to check');
  assert.equal(L.computeState(m.group, m.meeting).cash, -3700, 'nothing is removed: the people at the meeting decide');
});

test('merge check: the same saving recorded on both phones is flagged, not silently counted twice', () => {
  const [a, b, sayAt] = twoPhonesAt();
  sayAt(a, 'Rekha 100 bachat', '2026-11-30T10:01:00.000Z');
  sayAt(b, 'Rekha 100 bachat', '2026-11-30T10:01:05.000Z');
  const [m, warns] = mergeBoth(a, b);
  assert.deepEqual(warns.map((n) => [n.code, n.p.m, n.p.v]), [['merge_twice', 'm2', 100]]);
  assert.equal(L.computeState(m.group, m.meeting).rows.m2.saving, 200);
});

test('merge check: payouts and repayments that only fit on one phone are flagged', () => {
  const [a, b, sayAt] = twoPhonesAt();
  sayAt(a, 'Kamla 2000 nikala', '2026-11-30T10:01:00.000Z'); // Kamla has ₹2,200 saved
  sayAt(b, 'Kamla 1500 nikala', '2026-11-30T10:02:00.000Z');
  sayAt(a, 'Rekha 3000 kist', '2026-11-30T10:03:00.000Z'); // Rekha owes ₹3,000
  sayAt(b, 'Rekha 500 kist', '2026-11-30T10:04:00.000Z');
  const [, warns] = mergeBoth(a, b);
  assert.deepEqual(warns.map((n) => [n.code, n.p.m]), [['merge_saved', 'm5'], ['merge_due', 'm2']]);
  assert.equal(warns[0].p.saved, 200);
  assert.equal(warns[1].p.due, 0);
});

test('merge check: different entries on two phones raise nothing, and a check is never added twice', () => {
  const [a, b, sayAt] = twoPhonesAt();
  sayAt(a, 'Rekha 100 bachat', '2026-11-30T10:01:00.000Z');
  sayAt(b, 'Meena 100 bachat. Geeta ko 1000 loan', '2026-11-30T10:02:00.000Z');
  assert.deepEqual(mergeBoth(a, b)[1], []);
  const [c, d, sayAt2] = twoPhonesAt();
  sayAt2(c, 'Meena ko 4000 loan', '2026-11-30T10:01:00.000Z');
  sayAt2(d, 'Geeta ko 4000 loan', '2026-11-30T10:02:00.000Z');
  const [m] = mergeBoth(c, d);
  assert.deepEqual(L.mergeChecks(m, c, d), [], 'checked again: the warning is already there');
  assert.equal(m.meeting.batches.flatMap((x) => x.notes).filter((n) => n.code === 'merge_cash').length, 1);
});

test('merge check: when one phone’s ledger is kept whole, nothing was combined and nothing is flagged', () => {
  const [a, b, sayAt] = twoPhonesAt();
  L.closeMeeting(a.group, a.meeting, a.history);
  a.meeting = L.nextMeeting();
  sayAt(b, 'Meena ko 4000 loan', '2026-11-30T10:01:00.000Z');
  const m = L.mergeLedgers(a, b);
  assert.deepEqual(L.mergeChecks(m, a, b), []);
});

test('cash count: a combined payment that was not paid is named as one sentence', () => {
  const g = fresh();
  const mt = L.newMeeting('2026-12-08');
  say(g, mt, 'Rekha ne kist aur byaaj milake 560 diye'); // ₹60 interest and ₹500 repayment
  const c = L.cashCheck(g, mt, 4200);
  assert.equal(c.diff, -560);
  assert.deepEqual(c.causes.map((x) => [x.code, x.p.m, x.p.v]), [['cash_sentence', 'm2', 560]]);
});

test('an amount that cannot be read is asked about, and nothing is recorded', () => {
  const g = fresh();
  const mt = L.newMeeting('2026-12-08');
  const b = say(g, mt, 'Sunita xyzzy sau bachat');
  assert.deepEqual(b.entries, []);
  assert.deepEqual(codes(b), ['unclear_amount']);
  assert.equal(mt.batches.length, 0);
});

test('review 5: a member added on the phone that lost the merge comes along with her entries, and both phones\' notes are kept', () => {
  const [a, b] = twoPhones();
  b.group.members.push({ id: 'm11', name: 'Asha', names: {}, aliases: [], savings: 0, loan: 0 });
  say(b.group, b.meeting, 'Asha 100 bachat');
  L.closeMeeting(a.group, a.meeting, a.history); // phone A closes the meeting meanwhile
  a.meeting = L.nextMeeting();
  for (const m of [L.mergeLedgers(a, b), L.mergeLedgers(b, a)]) {
    assert.ok(m.group.members.some((x) => x.id === 'm11'), 'Asha is kept');
    assert.deepEqual(m.meeting.batches.map((x) => x.text), ['Asha 100 bachat']);
  }
  const [c, d] = twoPhones();
  c.meeting.notes = 'Next meeting at the school';
  c.updatedAt = 2;
  d.meeting.notes = 'Bank visit on Monday';
  d.updatedAt = 3;
  const n = L.mergeLedgers(c, d).meeting.notes;
  assert.ok(n.includes('Next meeting at the school') && n.includes('Bank visit on Monday'), n);
  assert.equal(L.mergeLedgers(L.mergeLedgers(c, d), d).meeting.notes, n, 'merging again adds nothing twice');
});

test('a tiny loan or repayment is kept but asked about: the "hazaar" was probably lost', () => {
  const b = say(fresh(), L.newMeeting(), 'Geeta ko 2 loan');
  const n = b.notes.find((x) => x.code === 'tiny_amount');
  assert.ok(n, 'warned');
  assert.equal(n.p.real, 2000);
  assert.equal(b.entries[0].amount, 2, 'what was said is still what is written');
  assert.ok(!codes(say(fresh(), L.newMeeting(), 'Geeta ko 2000 loan')).includes('tiny_amount'));
  assert.ok(!codes(say(fresh(), L.newMeeting(), 'Geeta 20 bachat')).includes('tiny_amount'), 'savings have their own check');
});

test('dotted thousands from a speech engine ("5.000") are read as thousands, not rupees', () => {
  const g = fresh();
  const name = g.members[0].name;
  for (const [said, amount] of [['5.000', 5000], ['12.500', 12500], ['1.50.000', 150000], ['2.5 hazaar', 2500]]) {
    assert.equal(parse(`${name} ${said} bachat`, g.members).entries[0].amount, amount, said);
  }
});

test('a UPI payment never hides a shortage in the cash box, and the spoken summary says the box (Aditya #8, #11)', () => {
  const P = require('../public/parser.js');
  const I = require('../public/i18n.js');
  const D = require('./fixtures.js');
  const g = JSON.parse(JSON.stringify(D.group));
  const mt = L.newMeeting('2026-12-12');
  const say = (t) => L.applyParsed(g, mt, t, P.parse(t, g.members));
  const cash = say('Sunita 100 bachat');
  say('Geeta 300 bachat UPI se');
  say('Meena ko 4300 loan'); // the box: 4200 + 100 = 4300, all lent
  // Taking out the cash saving would leave the box at -100: refused, even with UPI money in the bank.
  assert.equal(L.removalBreaks(g, mt, (m) => L.removeBatch(m, cash.id)), true);
  // A UPI payment is in the bank: the spoken "in hand" is the box, as the screen shows.
  const g2 = JSON.parse(JSON.stringify(D.group));
  const m2 = L.newMeeting('2026-12-12');
  L.applyParsed(g2, m2, 'Rekha 560 kist UPI se', P.parse('Rekha 560 kist UPI se', g2.members));
  const s = L.computeState(g2, m2);
  assert.equal(s.box, 4200);
  assert.match(I.summaryText('en', s), /4200 rupees in hand/);
});

test('the cash count is of this meeting\'s cash; the whole box is still taken, and the reasons still come', () => {
  const g = JSON.parse(JSON.stringify(DEMO.group)); // ₹4,200 brought from before
  const mt = L.newMeeting('2026-12-13');
  const say = (t) => L.applyParsed(g, mt, t, parse(t, g.members));
  say('Sunita 100 bachat');
  say('Rekha 500 kist');
  say('Geeta 300 bachat UPI se'); // in the bank: counted in neither
  const c = (n) => L.cashCheck(g, mt, n);
  assert.deepEqual([c(600).basis, c(600).diff], ['meeting', 0], 'this meeting brought in ₹600 in cash');
  assert.deepEqual([c(4800).basis, c(4800).diff], ['box', 0], 'the whole box (₹4,200 + ₹600) also matches');
  assert.deepEqual([c(550).basis, c(550).diff], ['meeting', -50], 'never "₹4,250 short"');
  assert.deepEqual([c(4750).basis, c(4750).diff], ['box', -50], 'never "₹4,150 extra"');
  // Rekha's ₹500 never handed over: counted against today's cash, the reason is still found
  assert.ok(c(100).causes.some((x) => x.code === 'cash_not_paid' && x.p.m === 'm2'));
  // More paid out today than came in: only the whole box makes sense
  const g2 = JSON.parse(JSON.stringify(DEMO.group));
  const m2 = L.newMeeting('2026-12-13');
  L.applyParsed(g2, m2, 'Sunita 100 bachat', parse('Sunita 100 bachat', g2.members));
  L.applyParsed(g2, m2, 'Meena ko 2000 loan', parse('Meena ko 2000 loan', g2.members));
  assert.equal(L.cashCheck(g2, m2, 0).basis, 'box');
  assert.equal(L.cashCheck(g2, m2, 2300).diff, 0);
});
