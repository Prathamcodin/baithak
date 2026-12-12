// The voice check: a card read aloud, scored on the words heard and on what the ledger would do.
const P = require('../../public/parser.js');
const DEMO = require('../fixtures.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../public/tools.js');

test('voice check: word errors, and whether the ledger would come out the same', () => {
  const ms = DEMO.group.members;
  const parse = (t) => P.parse(t, ms);
  const norm = T.soundWords(P);
  assert.deepEqual(T.wordErrors('Sunita 100 bachat', 'sunita 100 bachat', norm), { errors: 0, words: 3 });
  assert.equal(T.wordErrors('Sunita 100 bachat', 'Sunita sau bachat', norm).errors, 1, 'a word error, though the entry is the same');
  assert.equal(T.scoreCard('Sunita 100 bachat', 'Sunita sau bachat', (t) => P.parse(t, DEMO.group.members), norm).right, true);
  assert.equal(T.wordErrors('Rekha 500 kist', 'Rekha 500', norm).errors, 1);
  const right = T.scoreCard('Sunita 100 bachat', 'सुनीता 100 बचत', parse, norm);
  assert.equal(right.right, true, 'heard in another script, same entry');
  const wrong = T.scoreCard('Sunita 100 bachat', 'Sunita 1000 bachat', parse, norm);
  assert.equal(wrong.right, false);
  const silent = T.scoreCard('Sunita 100 bachat', '', parse, norm);
  assert.equal(silent.silent, true);
  assert.deepEqual(T.voiceSummary([right, wrong]), { cards: 2, right: 1, wer: 16.7 });
});

test('a command and attendance are scored by what they mean', () => {
  const parse = (t) => P.parse(t, DEMO.group.members);
  const norm = T.soundWords(P);
  assert.equal(T.scoreCard('Radha nahi aayi', 'राधा नहीं आई', parse, norm).right, true);
  assert.equal(T.scoreCard('Radha nahi aayi', 'Radha aayi', parse, norm).right, false);
  assert.equal(T.meaning(parse('baithak band')), 'cmd:close');
});

test('a card the ledger would not understand is never counted right, even heard perfectly', () => {
  const parse = (t) => P.parse(t, DEMO.group.members);
  const r = T.scoreCard('hello there', 'hello there', parse, T.soundWords(P));
  assert.equal(r.errors, 0);
  assert.equal(r.right, false);
});

test('word errors: words left out, added and changed each count once', () => {
  assert.deepEqual(T.wordErrors('a b c d', 'a c d', null), { errors: 1, words: 4 });
  assert.deepEqual(T.wordErrors('a b c d', 'a b x c d', null), { errors: 1, words: 4 });
  assert.deepEqual(T.wordErrors('a b c d', 'a b c e', null), { errors: 1, words: 4 });
  assert.deepEqual(T.wordErrors('', 'a', null), { errors: 1, words: 0 });
  assert.equal(T.voiceSummary([]).wer, null);
});
