// Who owes: everyone with a loan, the most overdue first.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../public/tools.js');

test('the collection list puts the most overdue first and makes WhatsApp numbers', () => {
  const group = { members: [{ id: 'a', phone: '98765 43210' }, { id: 'b' }, { id: 'c' }] };
  const sched = { rows: { a: { loan: 1000, left: 200, overdue: 0, missed: 0, interest: 20, interestPaid: 0 }, b: { loan: 3000, left: 900, overdue: 600, missed: 2, interest: 60, interestPaid: 60 } } };
  const list = T.collectionList(group, sched);
  assert.deepEqual(list.map((x) => x.id), ['b', 'a']);
  assert.equal(list[1].interestLeft, 20);
  assert.equal(T.waNumber('98765 43210'), '919876543210');
  assert.equal(T.waNumber('+91 98765-43210'), '919876543210');
  assert.equal(T.waNumber('12345'), '');
});

test('members with no loan are not on the list; ties fall back to what is due, then what is owed', () => {
  const group = { members: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }] };
  const sched = { rows: {
    a: { loan: 5000, left: 500, overdue: 0, missed: 0 },
    b: { loan: 2000, left: 500, overdue: 0, missed: 0 },
    c: { loan: 0, left: 0 },
    d: { loan: 1000, left: 800, overdue: 0, missed: 0 },
  } };
  assert.deepEqual(T.collectionList(group, sched).map((x) => x.id), ['d', 'a', 'b']);
});

test('WhatsApp numbers: Indian mobiles with or without 0 or +91; anything else is left blank', () => {
  assert.equal(T.waNumber('09876543210'), '919876543210');
  assert.equal(T.waNumber('919876543210'), '919876543210');
  assert.equal(T.waNumber('5876543210'), '', 'Indian mobiles start with 6 to 9');
  assert.equal(T.waNumber(undefined), '');
});
