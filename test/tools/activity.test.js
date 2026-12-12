// The activity log on this phone: what was exported, shared, restored or changed, and when.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../public/tools.js');

test('the activity log keeps the last 500 and trims long details', () => {
  let log = [];
  for (let i = 0; i < 510; i++) log = T.logAdd(log, 'export', 'x'.repeat(300), `2026-12-10T00:00:${String(i % 60).padStart(2, '0')}Z`);
  assert.equal(log.length, T.LOG_MAX);
  assert.equal(log[0].detail.length, 120);
});

test('each line has its time and kind; an empty detail is left out', () => {
  let log = T.logAdd([], 'backup', '', '2026-12-10T01:00:00Z');
  log = T.logAdd(log, 'pin_wrong', null, '2026-12-10T01:01:00Z');
  log = T.logAdd(log, 'export', 'meeting CSV', '2026-12-10T01:02:00Z');
  assert.deepEqual(log, [
    { at: '2026-12-10T01:00:00Z', kind: 'backup' },
    { at: '2026-12-10T01:01:00Z', kind: 'pin_wrong' },
    { at: '2026-12-10T01:02:00Z', kind: 'export', detail: 'meeting CSV' },
  ]);
});

test('a damaged log on the phone starts again instead of failing', () => {
  for (const bad of [null, undefined, 'text', { a: 1 }]) assert.equal(T.logAdd(bad, 'export').length, 1);
  assert.ok(!Number.isNaN(Date.parse(T.logAdd([], 'export')[0].at)), 'a time is filled in when none is given');
});
