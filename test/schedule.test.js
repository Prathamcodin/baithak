// Repayment schedule: each loan is repaid in equal instalments over the group's loan term (in meetings),
// starting at the meeting after it was given. Baithak knows who is due today, who has missed instalments,
// and can say it aloud: "आज किसकी किस्त बाकी है?"
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../public/parser.js');
const L = require('../public/ledger.js');
const I = require('../public/i18n.js');
const { openStore, normalize } = require('../db.js');
const { buildSample } = require('../public/sample.js');
const { tempDir, sampleState } = require('./helpers.js');

const group = (extra) => ({
  name: 'Test SHG', village: '', monthlySaving: 100, interestRatePct: 2, meetingFrequency: 'monthly', openingCash: 20000, loanTerm: 5,
  members: [
    { id: 'a', name: 'Asha', names: {}, aliases: [], savings: 1000, loan: 0 },
    { id: 'b', name: 'Bina', names: {}, aliases: [], savings: 1000, loan: 0 },
  ],
  ...extra,
});
const say = (g, mt, text) => L.applyParsed(g, mt, text, P.parse(text, g.members));
// Runs meetings one after another: each item is the sentences of one meeting. Returns the open meeting after them.
function run(g, plan, hist) {
  plan.forEach((lines, k) => {
    const mt = L.newMeeting(`2026-0${k + 1}-10`);
    for (const line of lines) say(g, mt, line);
    L.closeMeeting(g, mt, hist);
  });
  return L.newMeeting(`2026-0${plan.length + 1}-10`);
}

test('a new loan is due from the next meeting, in equal instalments', () => {
  const g = group();
  const hist = [];
  const mt = run(g, [['Asha ko 5000 loan']], hist);
  const s = L.repaySchedule(g, mt, hist);
  assert.equal(s.term, 5);
  assert.deepEqual(s.rows.a, { loan: 5000, installment: 1000, due: 1000, overdue: 0, missed: 0, paid: 0, left: 1000,
    interest: 100, interestPaid: 0, meetingsLeft: 5 });
  assert.equal(s.rows.b, undefined, 'no loan, no schedule');
  assert.deepEqual(s.due.map((d) => d.id), ['a']);
});

test('a loan given today is not due today', () => {
  const g = group();
  const mt = L.newMeeting('2026-01-10');
  say(g, mt, 'Asha ko 5000 loan');
  const s = L.repaySchedule(g, mt, []);
  assert.equal(s.rows.a, undefined);
  assert.deepEqual(s.due, []);
});

test('a missed instalment becomes overdue and adds to what is due', () => {
  const g = group();
  const hist = [];
  const mt = run(g, [['Asha ko 5000 loan'], ['Asha 100 byaaj']], hist);
  const r = L.repaySchedule(g, mt, hist).rows.a;
  assert.equal(r.overdue, 1000);
  assert.equal(r.missed, 1);
  assert.equal(r.due, 2000);
});

test('paying today counts at once; paying ahead covers later meetings', () => {
  const g = group();
  const hist = [];
  const mt = run(g, [['Asha ko 5000 loan']], hist);
  say(g, mt, 'Asha 1000 kist 100 byaaj');
  let r = L.repaySchedule(g, mt, hist).rows.a;
  assert.equal(r.paid, 1000);
  assert.equal(r.left, 0);
  assert.equal(r.interestPaid, 100);
  assert.deepEqual(L.repaySchedule(g, mt, hist).due, []);

  const g2 = group();
  const h2 = [];
  const mt2 = run(g2, [['Asha ko 5000 loan'], ['Asha 3000 kist 100 byaaj']], h2);
  r = L.repaySchedule(g2, mt2, h2).rows.a;
  assert.equal(r.overdue, 0);
  assert.equal(r.due, 0, '3000 paid when 2000 was due by now');
  assert.equal(r.meetingsLeft, 2);
});

test('what is due never goes above what is still owed', () => {
  const g = group({ loanTerm: 3 });
  const hist = [];
  const mt = run(g, [['Asha ko 1000 loan'], [], [], []], hist);
  const r = L.repaySchedule(g, mt, hist).rows.a;
  assert.equal(r.installment, 340, 'rounded up to the next ₹10');
  assert.equal(r.due, 1000);
  assert.equal(r.overdue, 1000);
});

test('a loan entered at setup is scheduled from the first meeting', () => {
  const g = group();
  g.members[1].loan = 2000;
  const s = L.repaySchedule(g, L.newMeeting('2026-01-10'), []);
  assert.equal(s.rows.b.installment, 400);
  assert.equal(s.rows.b.due, 400);
});

test('groups saved before the loan term existed use 10 meetings', () => {
  const g = group();
  delete g.loanTerm;
  const hist = [];
  const mt = run(g, [['Asha ko 5000 loan']], hist);
  assert.equal(L.repaySchedule(g, mt, hist).term, 10);
  assert.equal(L.repaySchedule(g, mt, hist).rows.a.installment, 500);
});

test('the sample group gives a sensible list for today', () => {
  const { group: g, history } = buildSample(P, L, { today: '2026-12-07' });
  const s = L.repaySchedule(g, L.newMeeting('2026-12-07'), history);
  for (const d of s.due) {
    const r = s.rows[d.id];
    assert.ok(r.due <= r.loan && r.left >= 0 && r.overdue >= 0, d.id);
  }
  assert.ok(s.due.length >= 3, 'members with loans are due');
});

test('voice: "who is due?" in six languages is a question, not an entry', () => {
  const g = group();
  for (const text of ['aaj kiski kist baaki hai', 'who is due today', 'आज किसकी किस्त बाकी है', 'आज कोणाचा हप्ता बाकी आहे', 'আজ কার কিস্তি বাকি',
    'இன்று யாருக்கு தவணை பாக்கி', 'ఈరోజు ఎవరి వాయిదా బాకీ']) {
    const r = P.parse(text, g.members);
    assert.equal(r.command, 'dues', text);
    assert.deepEqual(r.entries, [], text);
  }
  assert.equal(P.parse('Asha ka hisaab batao', g.members).command, 'balance', 'a name still asks about that member');
  assert.equal(P.parse('Asha 1000 kist', g.members).command, null, 'an amount is an entry');
  for (const text of ['Asha ki kist overdue hai kya', 'Asha overdue', 'Asha kist baaki']) {
    const r = P.parse(text, g.members);
    assert.equal(r.command, 'balance', text);
    assert.equal(r.memberId, 'a', text);
  }
});

test('spoken answer names each member with what is due, and says when nothing is', () => {
  const g = group();
  const hist = [];
  const mt = run(g, [['Asha ko 5000 loan'], ['Asha 100 byaaj']], hist);
  const s = L.repaySchedule(g, mt, hist);
  for (const lang of I.LANGS.map((l) => l.code)) {
    const text = I.duesSpeech(lang, g, s);
    assert.ok(text.includes('2000') && !/undefined|\{/.test(text), `${lang}: ${text}`);
  }
  const none = I.duesSpeech('en', g, L.repaySchedule(group(), L.newMeeting(), []));
  assert.match(none, /No instalments/);
});

for (const kind of ['sqlite', 'json']) {
  test(`${kind}: the loan term is saved`, () => {
    const st = sampleState();
    st.group.loanTerm = 12;
    const store = openStore(tempDir(), { kind });
    store.write(0, st);
    assert.equal(store.read().state.group.loanTerm, 12);
    store.close();
  });
}

test('server shape: the loan term is kept between 1 and 60 meetings, 10 if missing', () => {
  const st = sampleState();
  delete st.group.loanTerm;
  assert.equal(normalize(st).group.loanTerm, 10);
  st.group.loanTerm = 500;
  assert.equal(normalize(st).group.loanTerm, 60);
  st.group.loanTerm = -3;
  assert.equal(normalize(st).group.loanTerm, 1);
  st.group.loanTerm = 0; // blank in the form: not set
  assert.equal(normalize(st).group.loanTerm, 10);
});

test('paying off an old loan early never counts towards a new one', () => {
  const g = group();
  const hist = [];
  const mt = run(g, [['Asha ko 1000 loan'], ['Asha 1000 kist 20 byaaj', 'Asha ko 5000 loan']], hist);
  const r = L.repaySchedule(g, mt, hist).rows.a;
  assert.equal(r.loan, 5000);
  assert.equal(r.due, 1000, 'the new loan\'s first instalment');
  assert.equal(r.installment, 1000);
});

for (const kind of ['sqlite', 'json']) {
  test(`${kind}: a save from an older app that does not know group loans or the loan term keeps them`, () => {
    const st = sampleState();
    st.group.loanTerm = 12;
    st.group.funds = { bank: 18000, cif: 0, rf: 5000 };
    const store = openStore(tempDir(), { kind });
    store.write(0, st);
    const old = store.read().state;
    delete old.group.funds;
    delete old.group.loanTerm;
    store.write(1, old);
    const back = store.read().state.group;
    assert.equal(back.loanTerm, 12);
    assert.deepEqual(back.funds, { bank: 18000, cif: 0, rf: 5000 });
    store.close();
  });
}

test('undo cannot leave a repayment of a bank loan that was never received', () => {
  const g = group({ openingCash: 50000 });
  const mt = L.newMeeting('2026-01-10');
  const got = say(g, mt, 'bank se 20000 loan mila');
  say(g, mt, 'bank kist 15000');
  assert.equal(L.removalBreaks(g, mt, (m) => L.removeBatch(m, got.id)), true);
});

test('a sentence naming a member and the bank with amounts books nothing and asks', () => {
  const g = group();
  g.members[0].loan = 5000;
  const mt = L.newMeeting('2026-01-10');
  const b = say(g, mt, 'Asha 500 bachat bank kist 200');
  assert.deepEqual(mt.batches, []);
  assert.ok(b.notes.some((n) => n.code === 'fund_mixed'));
  assert.equal(P.parse('Asha bank gayi thi, nahi aayi', g.members).issues.some((x) => x.kind === 'fund_mixed'), false, 'no amount: still just attendance');
  for (const lang of I.LANGS.map((l) => l.code)) {
    const text = I.noteText(lang, { level: 'ask', code: 'fund_mixed', p: { src: 'bank' } }, g);
    assert.ok(text && !/undefined|\{/.test(text), lang);
  }
});

test('old records without her balances mark what is overdue as an estimate', () => {
  const g = group();
  const hist = [];
  const mt = run(g, [['Asha ko 5000 loan'], ['Asha 100 byaaj']], hist);
  for (const h of hist) for (const r of h.members) delete r.loanAfter; // as saved by a very old version
  const r = L.repaySchedule(g, mt, hist).rows.a;
  assert.equal(r.estimated, true);
  const g2 = group();
  const h2 = [];
  const mt2 = run(g2, [['Asha ko 5000 loan']], h2);
  assert.equal('estimated' in L.repaySchedule(g2, mt2, h2).rows.a, false, 'complete records: no flag');
  assert.match(I.duesSpeech('en', g, { ...L.repaySchedule(g, mt, hist), due: [{ id: 'a', left: 1000, interestLeft: 0, overdue: 500 }] }), /estimate/);
});

test('two phones repaying the same bank loan: shown as more than owed, and undo of either is allowed', () => {
  const g = group({ openingCash: 50000, funds: { bank: 10000, cif: 0, rf: 0 } });
  const mt = L.newMeeting('2026-01-10');
  const a = say(g, mt, 'bank kist 10000');
  mt.batches.push({ ...JSON.parse(JSON.stringify(a)), id: 'other-phone' }); // what a merge of two phones can give
  const s = L.computeState(g, mt);
  assert.equal(s.funds.bank.over, 10000);
  assert.equal(L.removalBreaks(g, mt, (m) => L.removeBatch(m, 'other-phone')), false, 'removing the duplicate fixes it');
  assert.equal('over' in L.computeState(group({ funds: { bank: 10000, cif: 0, rf: 0 } }), L.newMeeting()).funds.bank, false);
});

test('undo cannot leave bank interest paid on nothing owed', () => {
  const g = group({ openingCash: 50000 });
  const mt = L.newMeeting('2026-01-10');
  const got = say(g, mt, 'bank se 20000 loan mila');
  say(g, mt, 'bank byaaj 300');
  assert.equal(L.removalBreaks(g, mt, (m) => L.removeBatch(m, got.id)), true);
});

test('sqlite: a damaged row of words opens empty; a damaged row of money is named, never read as zero', () => {
  const { DamagedRow } = require('../db.js');
  const st = sampleState();
  st.group.funds = { bank: 18000, cif: 0, rf: 0 };
  const store = openStore(tempDir(), { kind: 'sqlite' });
  store.write(0, st);
  const err = console.error;
  const logged = [];
  console.error = (m) => logged.push(String(m));
  try {
    store.db.exec("UPDATE members SET names = '{broken' WHERE rowid = (SELECT min(rowid) FROM members)");
    const back = store.read().state;
    assert.deepEqual(back.group.members[0].names, {});
    assert.ok(logged.some((m) => /damaged/.test(m)));
    store.db.exec("UPDATE shg SET funds = '{broken'");
    assert.throws(() => store.read(), (e) => e instanceof DamagedRow && /shg funds/.test(e.message));
  } finally {
    console.error = err;
    store.close();
  }
});

// AAs Indore (NGO visit, 10 Dec 2026): many groups meet every three months, so a group can choose that too.
test('quarterly: a group that meets every three months pays three months of interest at each meeting', () => {
  const g = group({ meetingFrequency: 'quarterly' });
  assert.ok(L.FREQUENCIES.includes('quarterly'));
  assert.equal(L.interestDue(g, 10000), 600, '2% a month for three months on 10,000');
  assert.equal(L.interestDue(group({ meetingFrequency: 'monthly' }), 10000), 200);
  assert.equal(L.interestDue(group({ meetingFrequency: 'weekly' }), 10000), 50);
});

test('quarterly: a meeting every three months is regular, not late', () => {
  const g = group({ meetingFrequency: 'quarterly' });
  const hist = [];
  for (const d of ['2026-03-10', '2026-06-10', '2026-09-10']) L.closeMeeting(g, L.newMeeting(d), hist);
  const meet = (day) => L.groupHealth(g, L.nextMeeting(), hist, day).items.find((x) => x.key === 'meetings').state;
  assert.equal(meet('2026-12-01'), 'ok', '82 days after the last meeting');
  assert.equal(meet('2027-02-15'), 'warn', 'five months without a meeting');
  const monthly = group({ meetingFrequency: 'monthly' });
  assert.equal(L.groupHealth(monthly, L.nextMeeting(), hist, '2026-12-01').items.find((x) => x.key === 'meetings').state, 'warn', 'the same dates are late for a monthly group');
});

for (const kind of ['sqlite', 'json']) {
  test(`${kind}: quarterly meetings are saved`, () => {
    const store = openStore(tempDir(), { kind });
    const st = sampleState();
    st.group.meetingFrequency = 'quarterly';
    assert.equal(store.write(0, st).ok, true);
    assert.equal(store.read().state.group.meetingFrequency, 'quarterly');
    store.close();
  });
}

test('quarterly: an unknown frequency still falls back to monthly', () => {
  assert.equal(normalize({ ...sampleState(), group: { ...sampleState().group, meetingFrequency: 'yearly' } }).group.meetingFrequency, 'monthly');
});

test('sqlite: a database made when only weekly, fortnightly and monthly were allowed takes quarterly after opening', () => {
  const dir = tempDir();
  const first = openStore(dir);
  assert.equal(first.write(0, sampleState()).ok, true);
  first.close();
  // Put back the old rule, as databases made before 13 Dec 2026 have it.
  const { DatabaseSync } = require('node:sqlite');
  const path = require('path');
  const db = new DatabaseSync(path.join(dir, 'baithak.db'));
  const sql = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'shg'").get().sql.replace(", 'quarterly'", '');
  db.exec('PRAGMA foreign_keys = OFF; BEGIN; ALTER TABLE shg RENAME TO shg_x;');
  db.exec(sql);
  db.exec('INSERT INTO shg SELECT * FROM shg_x; DROP TABLE shg_x; COMMIT;');
  assert.throws(() => db.exec("UPDATE shg SET meeting_frequency = 'quarterly'"), /CHECK/);
  db.close();
  const store = openStore(dir);
  const before = store.read();
  assert.equal(before.state.group.name, normalize(sampleState()).group.name, 'the group is kept');
  assert.equal(before.state.history.length, normalize(sampleState()).history.length, 'its meetings are kept');
  const st = before.state;
  st.group.meetingFrequency = 'quarterly';
  assert.equal(store.write(before.rev, st).ok, true);
  assert.equal(store.read().state.group.meetingFrequency, 'quarterly');
  store.close();
});
