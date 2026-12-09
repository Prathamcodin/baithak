// One set of checks, run for each language with that language's own words (test/lang/<code>.test.js).
// What the app shows a bookkeeper in her language must be what it understands when she says it back.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../public/parser.js');
const L = require('../../public/ledger.js');
const I = require('../../public/i18n.js');
const DEMO = require('../fixtures.js');

const fresh = () => JSON.parse(JSON.stringify(DEMO.group));
const entries = (r) => r.entries.map((e) => `${e.memberId}:${e.type}:${e.amount}`);

function languageSuite(lang, spec) {
  const name = (m) => I.nameOf(m, lang);
  const label = I.langInfo(lang).native;

  test(`${label}: every money word the app shows is understood, before or after the amount, for every member`, () => {
    const g = fresh();
    for (const type of L.TYPES) {
      const word = I.typeWord(lang, type);
      for (const m of g.members) {
        for (const said of [`${name(m)} 300 ${word}`, `${name(m)} ${word} 300`]) {
          assert.deepEqual(entries(P.parse(said, g.members)), [`${m.id}:${type}:300`], said);
        }
      }
    }
  });

  test(`${label}: amounts said as words`, () => {
    const g = fresh();
    const saving = I.typeWord(lang, 'saving');
    for (const [words, value] of spec.numbers) {
      assert.equal(P.amountOf(words), value, words);
      const said = `${name(g.members[2])} ${words} ${saving}`;
      assert.deepEqual(entries(P.parse(said, g.members)), [`m3:saving:${value}`], said);
    }
  });

  test(`${label}: who came and who did not`, () => {
    const g = fresh();
    for (const [said, present] of spec.attendance) {
      const r = P.parse(said, g.members);
      assert.deepEqual(r.attendance.map((a) => `${a.memberId}:${a.present}`), [`m2:${present}`], said);
      assert.equal(r.entries.length, 0, said);
    }
  });

  test(`${label}: a short yes or no to "Is this right?"`, () => {
    for (const [said, answer] of spec.yesNo) assert.equal(P.yesNo(said), answer, said);
  });

  test(`${label}: the read-back and the interest check are spoken in this language`, () => {
    const g = fresh();
    const meeting = L.newMeeting('2026-12-10');
    // Rekha owes 3,000 at 2% a month, so ₹60 interest is due; ₹200 is said.
    const said = `${name(g.members[1])} 500 ${I.typeWord(lang, 'repay')} 200 ${I.typeWord(lang, 'interest')}`;
    const batch = L.applyParsed(g, meeting, said, P.parse(said, g.members));
    const spoken = I.readBack(lang, g, batch);
    assert.ok(spoken.includes(name(g.members[1])), spoken);
    for (const v of ['500', '200', '60']) assert.ok(spoken.includes(v), `${v} in: ${spoken}`);
    assert.ok(!/[{}]/.test(spoken), `no unfilled placeholder: ${spoken}`);
    assert.ok(batch.notes.some((n) => n.code === 'interest_mismatch' || n.level === 'warn'), 'the wrong interest is flagged');
    if (lang !== 'en') assert.notEqual(spoken, I.readBack('en', g, batch), 'not left in English');
  });

  test(`${label}: a whole meeting said in this language adds up`, () => {
    const g = fresh();
    const meeting = L.newMeeting('2026-12-10');
    const w = (t) => I.typeWord(lang, t);
    const lines = [
      `${name(g.members[0])} 100 ${w('saving')}`,
      `${name(g.members[1])} 500 ${w('repay')} 60 ${w('interest')}`,
      `${name(g.members[2])} 1000 ${w('loan')}`,
      `${name(g.members[3])} 20 ${w('fine')}`,
      `${name(g.members[4])} 200 ${w('withdraw')}`,
    ];
    for (const said of lines) L.applyParsed(g, meeting, said, P.parse(said, g.members));
    const s = L.computeState(g, meeting);
    assert.equal(s.cash, g.openingCash + 100 + 500 + 60 - 1000 + 20 - 200);
    assert.equal(s.rows.m3.loanAfter, 1000);
    assert.equal(s.rows.m5.savingsAfter, g.members[4].savings - 200);
    assert.equal(s.rows.m2.loanAfter, 2500);
  });
}

module.exports = { languageSuite };
