// Field-test numbers: counted while a group uses Baithak, with no names, amounts or words.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../public/tools.js');

test('field-test numbers: median entry time, how often it asked, how often it was corrected', () => {
  let p = [];
  for (const ms of [3000, 5000, 9000]) p = T.pilotAdd(p, { kind: 'entry', ms, lang: 'hi' });
  p = T.pilotAdd(p, { kind: 'entry', lang: 'hi' }); // typed: counted, no time
  p = T.pilotAdd(p, { kind: 'asked', lang: 'hi' });
  p = T.pilotAdd(p, { kind: 'corrected', lang: 'hi' });
  const s = T.pilotSummary(p);
  assert.equal(s.entries, 4);
  assert.equal(s.medianMs, 5000);
  assert.equal(s.askedPct, 20);
  assert.equal(s.correctedPct, 25);
  assert.ok(T.pilotCsv(p).split('\n').length === 7);
  assert.equal(T.pilotSummary([]).medianMs, null);
});

test('an undo counts as a correction, and nothing is divided by zero', () => {
  let p = T.pilotAdd([], { kind: 'entry', ms: 4000, lang: 'ta' });
  p = T.pilotAdd(p, { kind: 'undone', lang: 'ta' });
  const s = T.pilotSummary(p);
  assert.equal(s.correctedPct, 100);
  assert.equal(s.corrected, 1);
  const none = T.pilotSummary(T.pilotAdd([], { kind: 'asked' }));
  assert.equal(none.correctedPct, null);
  assert.equal(none.askedPct, 100);
});

test('the median of an even number of times is the middle two averaged', () => {
  let p = [];
  for (const ms of [2000, 4000, 6000, 9000]) p = T.pilotAdd(p, { kind: 'entry', ms });
  assert.equal(T.pilotSummary(p).medianMs, 5000);
});

test('the CSV has times, kinds and languages only, and a bad time is left out', () => {
  let p = T.pilotAdd([], { kind: 'entry', ms: -5, lang: 'hi', at: Date.UTC(2026, 11, 10) });
  p = T.pilotAdd(p, { kind: 'asked', ms: NaN, lang: 'mr', at: Date.UTC(2026, 11, 10) });
  assert.equal(T.pilotCsv(p), 'time,kind,language,milliseconds\n2026-12-10T00:00:00.000Z,entry,hi,\n2026-12-10T00:00:00.000Z,asked,mr,');
});
