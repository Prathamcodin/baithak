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
