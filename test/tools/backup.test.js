// Backups: the whole ledger in one file, sealed with a password when one is given.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../public/tools.js');

test('a backup without a password opens as it was', async () => {
  const data = { group: { name: 'G' }, history: [1, 2] };
  const file = await T.sealBackup(data);
  const back = await T.openBackup(file);
  assert.deepEqual(back.data, data);
  assert.equal(back.sealed, false);
});

test('a sealed backup needs its password; a wrong one or a changed file is refused', async () => {
  const data = { group: { name: 'Sealed' }, money: 1234 };
  const file = await T.sealBackup(data, 'neem-tree-42');
  assert.ok(!file.includes('Sealed'), 'nothing of the ledger is readable');
  assert.deepEqual((await T.openBackup(file, 'neem-tree-42')).data, data);
  await assert.rejects(T.openBackup(file), /needs_password/);
  await assert.rejects(T.openBackup(file, 'wrong'), /wrong_password/);
  const f = JSON.parse(file);
  const bytes = Buffer.from(f.sealed, 'base64');
  bytes[3] ^= 1;
  await assert.rejects(T.openBackup(JSON.stringify({ ...f, sealed: bytes.toString('base64') }), 'neem-tree-42'), /wrong_password/);
  await assert.rejects(T.openBackup('{"hello":1}'), /not_backup/);
  await assert.rejects(T.openBackup('not json'), /not_backup/);
});

test('Indian scripts come back exactly from a sealed backup', async () => {
  const data = { group: { name: 'जय माँ दुर्गा', members: [{ name: 'சுனிதா' }, { name: 'రేఖ' }, { name: 'ಮೀನಾ' }, { name: 'মীনা' }] } };
  assert.deepEqual((await T.openBackup(await T.sealBackup(data, 'पासवर्ड'), 'पासवर्ड')).data, data);
});

test('two backups of the same ledger with the same password never look alike', async () => {
  const data = { money: 1 };
  const a = JSON.parse(await T.sealBackup(data, 'pw'));
  const b = JSON.parse(await T.sealBackup(data, 'pw'));
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.sealed, b.sealed);
});

test('the backup says when it was made, and an empty password means no seal', async () => {
  const file = await T.sealBackup({ a: 1 }, '', '2026-12-10T10:00:00.000Z');
  const back = await T.openBackup(file);
  assert.equal(back.made, '2026-12-10T10:00:00.000Z');
  assert.equal(back.sealed, false);
});

test('a backup claiming too few or too many key rounds is refused as not a backup', async () => {
  const f = JSON.parse(await T.sealBackup({ a: 1 }, 'pw'));
  await assert.rejects(T.openBackup(JSON.stringify({ ...f, iter: 10 }), 'pw'), /not_backup/);
  await assert.rejects(T.openBackup(JSON.stringify({ ...f, iter: 1e9 }), 'pw'), /not_backup/);
  await assert.rejects(T.openBackup(JSON.stringify({ ...f, enc: 'ROT13' }), 'pw'), /not_backup/);
});
