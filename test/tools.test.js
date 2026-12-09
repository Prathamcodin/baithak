const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../public/tools.js');
const P = require('../public/parser.js');
const L = require('../public/ledger.js');
const DEMO = require('./fixtures.js');

test('a UPI link has the group ID, the exact amount and rupees, and refuses a bad ID', () => {
  const link = T.upiLink({ vpa: 'jaimaa.shg@sbi', name: 'Jai Maa SHG', amount: 560, note: 'Rekha kist' });
  assert.equal(link, 'upi://pay?pa=jaimaa.shg%40sbi&pn=Jai%20Maa%20SHG&am=560.00&cu=INR&tn=Rekha%20kist');
  assert.equal(T.upiLink({ vpa: 'not an id', amount: 10 }), null);
  assert.equal(T.upiLink({ vpa: '@sbi', amount: 10 }), null);
  assert.ok(!T.upiLink({ vpa: 'a.b@okaxis' }).includes('am='), 'no amount: the payer types it');
  assert.ok(T.validVpa('9876543210@ybl'));
});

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

test('the activity log keeps the last 500 and trims long details', () => {
  let log = [];
  for (let i = 0; i < 510; i++) log = T.logAdd(log, 'export', 'x'.repeat(300), `2026-12-10T00:00:${String(i % 60).padStart(2, '0')}Z`);
  assert.equal(log.length, T.LOG_MAX);
  assert.equal(log[0].detail.length, 120);
});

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

test('a member statement between two dates, with today when it is in range', () => {
  const history = [
    { id: 'h2', date: '2026-11-15', members: [{ id: 'a', present: true, saving: 100, repay: 500, interest: 40, loan: 0, fine: 0, withdraw: 0 }] },
    { id: 'h1', date: '2026-10-15', members: [{ id: 'a', present: true, saving: 100, repay: 0, interest: 0, loan: 2000, fine: 0, withdraw: 0 }] },
  ];
  const all = T.statement(history, 'a', '', '', L.recordRows);
  assert.deepEqual(all.lines.map((l) => l.date), ['2026-10-15', '2026-11-15']);
  assert.equal(all.totals.saving, 200);
  assert.equal(all.totals.loan, 2000);
  const nov = T.statement(history, 'a', '2026-11-01', '2026-11-30', L.recordRows);
  assert.equal(nov.lines.length, 1);
  const withToday = T.statement(history, 'a', '2026-11-01', '', L.recordRows, { date: '2026-12-10', row: { attendance: true, saving: 100, repay: 0, interest: 0, loan: 0, fine: 0, withdraw: 0 } });
  assert.equal(withToday.lines.length, 2);
  assert.equal(withToday.lines[1].open, true);
});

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

test('a nickname said aloud: Hinglish, Hindi, Marathi and English', () => {
  assert.deepEqual(T.nicknameSentence('Sunita ko Sunu bhi kehte hain'), { name: 'Sunita', nickname: 'Sunu' });
  assert.deepEqual(T.nicknameSentence('सुनीता को सुनु भी कहते हैं।'), { name: 'सुनीता', nickname: 'सुनु' });
  assert.deepEqual(T.nicknameSentence('Rekha ka doosra naam Rekhu hai'), { name: 'Rekha', nickname: 'Rekhu' });
  assert.deepEqual(T.nicknameSentence('Meena is also called Minu'), { name: 'Meena', nickname: 'Minu' });
  assert.deepEqual(T.nicknameSentence('call Geeta Gitu too'), { name: 'Geeta', nickname: 'Gitu' });
  assert.deepEqual(T.nicknameSentence('सुनीता ला सुनु पण म्हणतात'), { name: 'सुनीता', nickname: 'सुनु' });
  assert.equal(T.nicknameSentence('Sunita 100 bachat'), null);
  assert.equal(T.nicknameSentence('Sunita ko 500 bhi kehte hain'), null, 'a number is never a nickname');
});
