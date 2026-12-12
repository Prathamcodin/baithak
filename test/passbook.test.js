// The voice passbook link, beyond the round trip in features.test.js: signatures, the wording for a
// member with no loan or nothing paid today, and what is kept or dropped from a member's names.
const test = require('node:test');
const assert = require('node:assert/strict');
const PB = require('../public/passbook.js');
const I = require('../public/i18n.js');

const row = (over) => ({ saving: 0, repay: 0, interest: 0, loan: 0, fine: 0, withdraw: 0, savingsAfter: 1200, loanAfter: 0, ...over });
const member = { name: 'Rekha', names: { hi: 'रेखा', kn: 'ರೇಖಾ', xx: 'junk', ta: '' } };
const make = (over, seal) => PB.make({ lang: 'kn', groupName: 'Jai Maa', date: '2026-12-10', member, row: row(over), seal });

test('only known languages and non-empty names are kept; amounts are whole rupees', () => {
  const d = make({ saving: 100.4, repay: 499.6, savingsAfter: 1200.7 });
  assert.deepEqual(d.m.names, { hi: 'रेखा', kn: 'ರೇಖಾ' });
  assert.deepEqual(d.e, { saving: 100, repay: 500 });
  assert.equal(d.s, 1201);
  assert.equal(d.o, 0);
});

test('a signature after the dot is kept beside the data, not inside it; a malformed one is ignored', () => {
  const code = PB.encode(make({ saving: 100 }));
  const sig = 'a'.repeat(32);
  const signed = PB.decode(`#${code}.${sig}`);
  assert.deepEqual(signed.sig, { payload: code, sig });
  assert.ok(!Object.keys(signed).includes('sig'), 'not enumerable, so it never goes back into a link');
  assert.equal(PB.decode(`#${code}.not-hex`).sig, undefined);
  assert.notEqual(PB.decode(`#${code}.not-hex`), null, 'the passbook still opens, just unchecked');
});

test('a member with no loan hears her savings only; nothing paid today is said plainly', () => {
  for (const lang of ['hi', 'kn', 'en']) {
    const none = PB.sentences(I, make({}), lang, false);
    assert.equal(none.length, 3);
    assert.ok(none[2].includes('₹1,200'), none[2]);
    const owes = PB.sentences(I, make({ repay: 500, loanAfter: 2500 }), lang, false);
    assert.ok(owes[2].includes('₹2,500') && owes[2].includes('₹1,200'), owes[2]);
    assert.notEqual(none[1], owes[1]);
  }
});

test('her name is shown in the passbook\'s language, the seal code is shown but never read aloud', () => {
  const d = make({ saving: 100 }, 'AB12-CD34');
  assert.ok(PB.sentences(I, d, 'kn', false)[0].includes('ರೇಖಾ'));
  assert.ok(PB.sentences(I, d, 'en', false)[0].includes('Rekha'));
  assert.ok(PB.sentences(I, d, 'kn', false).join(' ').includes('AB12-CD34'));
  assert.ok(!PB.sentences(I, d, 'kn', true).join(' ').includes('AB12-CD34'));
});

test('a date that is not a date, or a group name too long for a link, is refused', () => {
  const bad = (change) => { const x = JSON.parse(JSON.stringify(make({ saving: 100 }))); change(x); return PB.decode(PB.encode(x)); };
  assert.equal(bad((x) => { x.d = '10/12/2026'; }), null);
  assert.equal(bad((x) => { x.g = 'G'.repeat(121); }), null);
  assert.equal(bad((x) => { x.v = 2; }), null);
  assert.equal(bad((x) => { x.e.saving = 1e9; }), null);
});
