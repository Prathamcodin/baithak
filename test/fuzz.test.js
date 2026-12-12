// Simulated meetings: thousands of random spoken sentences (right, garbled, in several scripts, with
// undos and UPI payments) go through the parser and the ledger. Whatever is said, the books must add up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse } = require('../public/parser.js');
const L = require('../public/ledger.js');
const DEMO = require('./fixtures.js');

// A small fixed-seed random generator, so a failure can be run again exactly.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const WORDS = {
  saving: ['bachat', 'jama', 'बचत', 'saving'],
  repay: ['kist', 'किस्त', 'repay', 'loan wapas'],
  interest: ['byaaj', 'ब्याज', 'interest'],
  loan: ['loan diya', 'udhaar', 'लोन दिया'],
  fine: ['jurmana', 'जुर्माना', 'fine'],
};
const NOISE = ['', 'haan', 'ji', 'theek hai', 'umm', 'aur', 'UPI se', 'gpay', 'kal', 'sab ne'];
const AMOUNTS = [10, 50, 100, 120, 250, 500, 1000, 1500, 2000, 'sau', 'do sau', 'paanch sau', 'ek hazaar', 'सौ', 'पचास'];

function sentence(r, g) {
  const pick = (a) => a[Math.floor(r() * a.length)];
  const m = pick(g.members);
  const name = pick([m.name, m.names.hi || m.name, ...(m.aliases || [])].filter(Boolean));
  const kind = pick(Object.keys(WORDS));
  const parts = [name, String(pick(AMOUNTS)), pick(WORDS[kind])];
  if (r() < 0.3) parts.push(pick(NOISE));
  if (r() < 0.2) parts.push(pick(g.members).name, String(pick(AMOUNTS)), pick(WORDS.saving));
  if (r() < 0.1) parts.push(pick(['absent', 'nahi aayi', 'gair hazir']));
  if (r() < 0.05) return pick(['', '???', 'baithak', 'Sunita', '500', 'kist kist kist', '0 bachat Rekha', 'Rekha -50 bachat']);
  // Words swapped around, as people really speak
  if (r() < 0.2) parts.reverse();
  return parts.join(' ');
}

function invariants(g, meeting, label) {
  const s = L.computeState(g, meeting);
  for (const b of meeting.batches) {
    for (const e of b.entries) {
      assert.ok(Number.isFinite(e.amount) && e.amount > 0, `${label}: amount ${e.amount} in "${b.text}"`);
      assert.ok(L.TYPES.includes(e.type), `${label}: type ${e.type}`);
      assert.ok(g.members.some((m) => m.id === e.memberId), `${label}: unknown member in "${b.text}"`);
    }
  }
  // Cash = opening + money in - money out, exactly.
  const t = s.totals;
  const want = g.openingCash + t.saving + t.repay + t.interest + t.fine - t.loan - t.withdraw;
  assert.ok(Math.abs(s.cash - want) < 1e-6, `${label}: cash ${s.cash} vs ${want}`);
  // Group totals are the sum of the members.
  let sv = 0;
  let ln = 0;
  for (const m of g.members) { sv += s.rows[m.id].savingsAfter; ln += s.rows[m.id].loanAfter; assert.ok(s.rows[m.id].loanAfter >= 0, `${label}: loan below 0`); }
  assert.ok(Math.abs(sv - s.savingsTotal) < 1e-6 && Math.abs(ln - s.loansTotal) < 1e-6, `${label}: totals`);
  // The UPI part can never be larger than the money that moved.
  const moved = t.saving + t.repay + t.interest + t.fine + t.loan + t.withdraw;
  assert.ok(Math.abs(s.upiNet) <= moved + 1e-6, `${label}: UPI ${s.upiNet} vs moved ${moved}`);
  // Counting exactly the expected cash always matches.
  const c = L.cashCheck(g, meeting, Math.round(s.cash - s.upiNet));
  assert.equal(c.diff, 0, `${label}: counting the expected cash must match`);
  assert.equal(c.upi, Math.round(s.upiNet));
}

test('500 simulated meetings of 25 sentences each keep the books adding up', () => {
  for (let seed = 1; seed <= 500; seed++) {
    const r = rng(seed);
    const g = JSON.parse(JSON.stringify(DEMO.group));
    const meeting = L.newMeeting('2026-12-10');
    for (let i = 0; i < 25; i++) {
      const text = sentence(r, g);
      let parsed;
      assert.doesNotThrow(() => { parsed = parse(text, g.members); }, `seed ${seed}: parse "${text}"`);
      assert.doesNotThrow(() => L.applyParsed(g, meeting, text, parsed), `seed ${seed}: apply "${text}"`);
      // Sometimes the last sentence is taken back
      if (r() < 0.1 && meeting.batches.length) L.removeBatch(meeting, meeting.batches[meeting.batches.length - 1].id);
      invariants(g, meeting, `seed ${seed} after "${text}"`);
    }
  }
});

test('a payment said "UPI se" is in the bank: the box is counted without it', () => {
  const g = JSON.parse(JSON.stringify(DEMO.group));
  const meeting = L.newMeeting('2026-12-10');
  const say = (t) => L.applyParsed(g, meeting, t, parse(t, g.members));
  say('Sunita 100 bachat');
  const b = say('Rekha 500 kist UPI se');
  assert.equal(b.mode, 'upi');
  const s = L.computeState(g, meeting);
  assert.equal(s.upiNet, 500);
  assert.equal(s.cash, g.openingCash + 600, 'the books still have the repayment');
  assert.equal(L.cashCheck(g, meeting, g.openingCash + 100).diff, 0, 'the box only has the cash');
  assert.ok(L.cashCheck(g, meeting, g.openingCash + 600).diff > 0, 'counting the UPI money too is extra');
  // a UPI loan paid out leaves the box untouched as well
  say('Meena 1000 loan diya gpay');
  assert.equal(L.computeState(g, meeting).upiNet, -500);
  assert.equal(L.cashCheck(g, meeting, g.openingCash + 100).diff, 0);
});

test('UPI said with cash, or with two members, is asked about instead of marking cash as UPI', () => {
  const g = JSON.parse(JSON.stringify(DEMO.group));
  const meeting = L.newMeeting('2026-12-10');
  const say = (t) => L.applyParsed(g, meeting, t, parse(t, g.members));
  for (const t of ['Sunita 100 bachat, Rekha 500 kist UPI se', 'Rekha 500 kist UPI se aur 100 bachat cash', 'सुनीता 100 बचत नकद, 500 किस्त UPI से']) {
    const b = say(t);
    assert.equal(b.entries.length, 0, t);
    assert.ok(b.notes.some((n) => n.code === 'upi_mixed'), t);
  }
  assert.equal(meeting.batches.length, 0, 'nothing saved');
  // one member, several kinds of payment, all by UPI: still one UPI payment
  assert.equal(say('Rekha 500 kist aur 60 byaaj UPI se').mode, 'upi');
  assert.equal(say('sabne 100 bachat UPI se').mode, 'upi');
});

test('a UPI loan is paid from the bank: it is not refused for want of cash, and the box keeps its cash', () => {
  const g = JSON.parse(JSON.stringify(DEMO.group));
  const meeting = L.newMeeting('2026-12-10');
  const say = (t) => L.applyParsed(g, meeting, t, parse(t, g.members));
  const b = say('Sunita ko 10000 loan UPI se');
  assert.ok(!b.notes.some((n) => n.code === 'loan_cash'));
  assert.equal(b.entries.length, 1);
  assert.equal(L.computeState(g, meeting).box, g.openingCash);
  // a cash loan is checked against the box, which does not have the UPI money received
  say('Rekha 3000 kist UPI se');
  const c = say('Meena ko 4500 loan');
  assert.ok(c.notes.some((n) => n.code === 'loan_cash'), 'the box has 4200, not 7200');
  assert.equal(L.loanAdvice(g, meeting, [], 'm3').cash, g.openingCash);
});
