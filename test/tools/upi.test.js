// UPI links and IDs: the group's ID and the exact amount, and nothing an app could misread.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../public/tools.js');

test('a UPI link has the group ID, the exact amount and rupees, and refuses a bad ID', () => {
  const link = T.upiLink({ vpa: 'jaimaa.shg@sbi', name: 'Jai Maa SHG', amount: 560, note: 'Rekha kist' });
  assert.equal(link, 'upi://pay?pa=jaimaa.shg%40sbi&pn=Jai%20Maa%20SHG&am=560.00&cu=INR&tn=Rekha%20kist');
  assert.equal(T.upiLink({ vpa: 'not an id', amount: 10 }), null);
  assert.equal(T.upiLink({ vpa: '@sbi', amount: 10 }), null);
  assert.ok(!T.upiLink({ vpa: 'a.b@okaxis' }).includes('am='), 'no amount: the payer types it');
  assert.ok(T.validVpa('9876543210@ybl'));
});

test('UPI amounts are rupees with paise, rounded to the paisa; no amount when there is none to ask for', () => {
  const at = (amount) => (T.upiLink({ vpa: 'gp@sbi', amount }).match(/am=([^&]+)/) || [])[1] || null;
  assert.equal(at(560.5), '560.50');
  assert.equal(at(99.999), '100.00');
  assert.equal(at(0), null);
  assert.equal(at(-50), null);
  assert.equal(at('abc'), null);
});

test('names and notes are encoded and kept short, so a UPI app reads them whole', () => {
  const link = T.upiLink({ vpa: 'gp@sbi', name: 'Jai Maa & Sons SHG', note: 'रेखा की किस्त' });
  assert.ok(link.includes('pn=Jai%20Maa%20%26%20Sons%20SHG'));
  assert.ok(link.includes('tn=' + encodeURIComponent('रेखा की किस्त')));
  const long = T.upiLink({ vpa: 'gp@sbi', note: 'x'.repeat(200) });
  assert.equal(decodeURIComponent(long.match(/tn=([^&]+)/)[1]).length, 50);
});

test('a UPI ID with spaces around it is trimmed; one with spaces inside or no bank is refused', () => {
  assert.ok(T.validVpa('  jaimaa.shg@sbi  '));
  assert.ok(T.upiLink({ vpa: ' jaimaa.shg@sbi ' }).startsWith('upi://pay?pa=jaimaa.shg%40sbi'));
  for (const bad of ['jai maa@sbi', 'jaimaa@', 'jaimaa', '@', '', null, 'a@1bank', 'javascript:alert(1)@x']) assert.equal(T.validVpa(bad), false, String(bad));
});
