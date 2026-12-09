const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../public/i18n.js');
const { parse } = require('../public/parser.js');
const L = require('../public/ledger.js');
const DEMO = require('./fixtures.js');

const CODES = I.LANGS.map((l) => l.code);

test('every string exists in every language', () => {
  for (const [key, entry] of Object.entries(I.STRINGS)) {
    for (const code of CODES) assert.ok(entry[code] && entry[code].trim(), `${key} missing ${code}`);
  }
});

test('placeholders match across languages', () => {
  const holes = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const [key, entry] of Object.entries(I.STRINGS)) {
    for (const code of CODES) assert.equal(holes(entry[code]), holes(entry.en), `${key} ${code}`);
  }
});

test('sample phrases use the group\'s own members and are understood', () => {
  for (const code of CODES) {
    const phrases = I.samples(code, DEMO.group);
    assert.equal(phrases.length, I.SAMPLE_TEMPLATES.en.length);
    for (const phrase of phrases) {
      const r = parse(phrase, DEMO.group.members);
      const understood = r.command || r.entries.length || r.attendance.length || r.issues.some((i) => i.kind === 'no_type');
      assert.ok(understood, `${code}: "${phrase}"`);
    }
  }
});

test('no members means no sample phrases', () => {
  assert.deepEqual(I.samples('hi', { members: [], monthlySaving: 100 }), []);
});

test('the same sample means the same thing in every language', () => {
  const meaning = (phrase) => {
    const r = parse(phrase, DEMO.group.members);
    return JSON.stringify([r.command, r.memberId, r.entries, r.attendance, r.issues.map((i) => [i.kind, i.amount])]);
  };
  const en = I.samples('en', DEMO.group);
  for (let i = 0; i < en.length; i++) {
    const expected = meaning(en[i]);
    for (const code of CODES) assert.equal(meaning(I.samples(code, DEMO.group)[i]), expected, `${code} sample ${i}`);
  }
});

test('meeting-step hints built from translated words are understood', () => {
  const anita = DEMO.group.members[7];
  for (const code of CODES) {
    const name = I.nameOf(anita, code);
    const att = parse(`${name} ${I.t(code, 'present')}`, DEMO.group.members);
    assert.deepEqual(att.attendance, [{ memberId: 'm8', present: true }], code);
    const sav = parse(`${name} 100 ${I.typeWord(code, 'saving')}`, DEMO.group.members);
    assert.deepEqual(sav.entries, [{ memberId: 'm8', type: 'saving', amount: 100 }], code);
    const rep = parse(`${name} 500 ${I.typeWord(code, 'repay')} 100 ${I.typeWord(code, 'interest')}`, DEMO.group.members);
    assert.deepEqual(rep.entries.map((e) => e.type), ['repay', 'interest'], code);
  }
});

test('check messages and read-back render in every language', () => {
  const g = JSON.parse(JSON.stringify(DEMO.group));
  const mt = L.newMeeting();
  const b = L.applyParsed(g, mt, 'x', parse('Pushpa 2000 kist', g.members));
  for (const code of CODES) {
    const text = I.noteText(code, b.notes[0], g);
    assert.ok(text.includes('₹2,000') && text.includes('₹1,500'), `${code}: ${text}`);
    assert.ok(!/\{\w+\}/.test(text));
    const spoken = I.readBack(code, g, b);
    assert.ok(spoken.includes(I.nameOf(g.members[5], code)), `${code}: ${spoken}`);
  }
});

test('review 4: "try saying" examples are ones the ledger accepts right now', () => {
  const { parse } = require('../public/parser.js');
  const L = require('../public/ledger.js');
  const DEMO = require('./fixtures.js');
  for (const lang of ['hi', 'en', 'mr', 'bn', 'ta', 'te']) {
    const g = JSON.parse(JSON.stringify(DEMO.group));
    g.openingCash = 900; // not enough for a 2000 loan
    const mt = L.newMeeting();
    const ex = I.samples(lang, g, L.computeState(g, mt));
    assert.equal(ex.length, 7);
    // tried in the order shown: absent, everyone saves, loan, repayment
    for (const t of ex.slice(0, 2)) assert.deepEqual(L.applyParsed(g, mt, t, parse(t, g.members)).notes.filter((n) => n.level === 'warn' || n.level === 'ask'), [], `${lang}: ${t}`);
    const loan =L.applyParsed(g, mt, ex[2], parse(ex[2], g.members));
    assert.equal(loan.entries.length, 1, `${lang}: ${ex[2]}`);
    assert.ok(loan.entries[0].amount <= 900);
    const repay = L.applyParsed(g, mt, ex[3], parse(ex[3], g.members));
    assert.deepEqual(repay.notes.filter((n) => n.level !== 'info'), [], `${lang}: ${ex[3]}`);
  }
  const none = JSON.parse(JSON.stringify(DEMO.group));
  none.members.forEach((m) => { m.loan = 0; });
  none.openingCash = 0;
  const ex = I.samples('en', none, L.computeState(none, L.newMeeting()));
  assert.equal(ex[2], null, 'no cash: no loan example');
  assert.equal(ex[3], null, 'no loans: no repayment example');
});

test('the speaking voice: the clearest voice in the group\'s language first, never a sound effect, and a voice chosen on the phone wins', () => {
  const { pickVoice, voicesFor } = require('../public/i18n.js');
  const v = (name, lang, localService = true) => ({ name, lang, localService });
  const windows = [v('Microsoft Hemant', 'hi-IN'), v('Microsoft Swara Online (Natural) - Hindi (India)', 'hi-IN', false), v('Microsoft Madhur Online (Natural) - Hindi (India)', 'hi-IN', false)];
  assert.match(pickVoice(windows, 'hi').name, /Natural/, 'a Natural voice, man or woman, before the plain one');
  const chrome = [v('Lekha', 'hi-IN'), v('Google हिन्दी', 'hi-IN', false), v('Rishi', 'en-IN'), v('Google UK English Female', 'en-GB', false), v('Bubbles', 'en-US')];
  assert.equal(pickVoice(chrome, 'hi').name, 'Google हिन्दी');
  assert.equal(pickVoice(chrome, 'mr').name, 'Google हिन्दी', 'Marathi falls back to a Hindi voice');
  const mac = [v('Lekha', 'hi-IN'), v('Lekha (Enhanced)', 'hi-IN'), v('Soumya', 'kn-IN')];
  assert.equal(pickVoice(mac, 'hi').name, 'Lekha (Enhanced)');
  assert.equal(pickVoice(mac, 'kn').name, 'Soumya');
  assert.equal(pickVoice(mac, 'te'), null, 'no Telugu voice on this phone');
  assert.equal(pickVoice(chrome, 'hi', 'Lekha').name, 'Lekha', 'the voice chosen in Settings');
  assert.ok(!voicesFor(chrome, 'en').some((x) => x.name === 'Bubbles'), 'sound effects are not offered');
  assert.equal(pickVoice([v('Bubbles', 'en-US')], 'en'), null);
});
