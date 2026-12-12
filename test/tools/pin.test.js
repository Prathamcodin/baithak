// This phone's lock PIN: kept only as a salted hash, with a growing wait after wrong tries.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../public/tools.js');

test('the lock PIN is kept as a salted hash and checked in full', async () => {
  const rec = await T.hashPin('4826');
  assert.ok(!JSON.stringify(rec).includes('4826'));
  assert.equal(await T.checkPin('4826', rec), true);
  assert.equal(await T.checkPin('4827', rec), false);
  assert.equal(await T.checkPin('', rec), false);
  assert.notEqual((await T.hashPin('4826')).hash, rec.hash, 'a new salt each time');
  assert.ok(T.validLockPin('1234') && !T.validLockPin('12') && !T.validLockPin('12ab'));
});

test('five wrong PINs wait 30 seconds, each further one 30 more', () => {
  assert.equal(T.lockWait(4, 1000, 1000), 0);
  assert.equal(T.lockWait(5, 1000, 1000), 30000);
  assert.equal(T.lockWait(5, 1000, 31000), 0);
  assert.equal(T.lockWait(6, 1000, 1000), 60000);
});

test('a PIN is 4 to 8 digits', () => {
  for (const ok of ['1234', '00000000', '482619']) assert.ok(T.validLockPin(ok), ok);
  for (const bad of ['123', '123456789', '12 34', '१२३४', '', null, '12.4']) assert.equal(T.validLockPin(bad), false, String(bad));
});

test('the same PIN and salt give the same hash; a missing record never unlocks', async () => {
  const rec = await T.hashPin('2468');
  assert.equal((await T.hashPin('2468', rec.salt)).hash, rec.hash);
  assert.equal(await T.checkPin('2468', null), false);
  assert.equal(await T.checkPin('2468', {}), false);
  assert.equal(await T.checkPin('2468', { salt: rec.salt }), false);
});

test('the wait after wrong PINs counts from the last wrong try', () => {
  const last = 100000;
  assert.equal(T.lockWait(7, last, last + 10000), 80000); // 3 tries past 4: 90 s, 10 s gone
  assert.equal(T.lockWait(7, last, last + 90000), 0);
  assert.equal(T.lockWait(0, 0, Date.now()), 0);
});
