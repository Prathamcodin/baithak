// Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, readNumber, normalizeText } = require('../public/parser.js');
const { group } = require('./fixtures.js');

const M = group.members;

test('"did not pay" in Bengali, Tamil, Telugu and Kannada is asked about, never booked (Aditya #4)', () => {
  for (const t of ['রেখা ৫০০ টাকা কিস্তি দেয়নি', 'রেখা পাঁচশো টাকা কিস্তি দিল না', 'ரேகா ஐநூறு தவணை கட்டவில்லை', 'రేఖ ఐదు వందలు వాయిదా కట్టలేదు', 'ರೇಖಾ 500 ಕಂತು ಕಟ್ಟಿಲ್ಲ']) {
    const p = parse(t, group.members);
    assert.deepEqual(p.entries, [], t);
    assert.ok(p.issues.some((x) => x.kind === 'negated'), t);
  }
  // paid: still booked
  for (const t of ['রেখা ৫০০ টাকা কিস্তি দিয়েছে', 'ரேகா ஐநூறு தவணை கட்டினார்', 'రేఖ 500 వాయిదా కట్టింది', 'ರೇಖಾ 500 ಕಂತು ಕಟ್ಟಿದಳು']) {
    assert.deepEqual(parse(t, group.members).entries.map((e) => [e.memberId, e.type, e.amount]), [['m2', 'repay', 500]], t);
  }
});

test('a question or a plan for later books nothing (Aditya #6), and English "100 not 200" is asked about (#7)', () => {
  for (const t of ['Did Rekha repay 500?', 'kya Rekha ne 500 kist di?', 'Rekha will save 100 next week', 'Rekha agle hafte 100 bachat karegi']) {
    const p = parse(t, group.members);
    assert.deepEqual(p.entries, [], t);
    assert.ok(p.issues.some((x) => x.kind === 'not_now'), t);
  }
  for (const t of ['Sunita saved 100 not 200', 'Sunita saved 100, not 200']) {
    const p = parse(t, group.members);
    assert.deepEqual(p.entries, [], t);
    assert.ok(p.issues.some((x) => x.kind === 'unclear_amount'), t);
  }
  // the Hinglish correction keeps working, and so do questions that are commands
  assert.deepEqual(parse('Sunita 200 nahi 100 bachat', group.members).entries.map((e) => e.amount), [100]);
  assert.equal(parse('Rekha ka hisaab batao', group.members).command, 'balance');
  assert.deepEqual(parse('Rekha 500 kist', group.members).entries.map((e) => e.amount), [500]);
});

test('speech engines: "so" after a number is hundred, words in the wrong script are matched by sound', () => {
  const got = (t) => parse(t, group.members).entries.map((e) => [e.memberId, e.type, e.amount]);
  assert.deepEqual(got('रेखा का पांच सो किस्त'), [['m2', 'repay', 500]]);
  assert.deepEqual(got('अनीता ने 15 साव किस्ट जामा की'), [['m8', 'repay', 1500]]);
  assert.deepEqual(got('Rekha paanch so kist'), [['m2', 'repay', 500]]);
  assert.deepEqual(got('पुष्पा ने डेड़ हजार लोटा दिये'), [['m6', 'repay', 1500]]);
  // Tamil written in Devanagari by the speech engine
  assert.deepEqual(got('अनिदा आयिरम रूपाय तवणै'), [['m8', 'repay', 1000]]);
  // a word that is not after a number stays itself
  assert.deepEqual(got('so Sunita 100 bachat'), [['m1', 'saving', 100]]);
  // a same-script word that only sounds near a number is never a number ("der" is late, not dedh)
  assert.deepEqual(got('Lakshmi jurmana 20 rupaye, der se aayi'), [['m9', 'fine', 20]]);
  assert.deepEqual(parse('लक्षमी जुर्माना बीज रुपए देर से आई', group.members).entries, []);
  // a misspelled rupee word is not the English "repay"; a money word one sound off is still found
  assert.deepEqual(got('அனிதா நூறு ருபாய் வட்டி கட்டினார்'), [['m8', 'interest', 100]]);
  assert.deepEqual(got('अनिता ने शंभर व्यास भरले'), [['m8', 'interest', 100]]);
  assert.deepEqual(got('সুনিতা এক্শো টাকা সন্চা'), [['m1', 'saving', 100]]);
  // a number word cut short in its own script is asked about, never a smaller number ("পন্চা" is not 5)
  assert.deepEqual(parse('গিতা পন্চা স্টাকা জুডিমানা দিলো', group.members).entries, []);
  // a word one sound off at its start is a different word: ಬಂತು (came) is not ಕಂತು (instalment)
  assert.deepEqual(parse('ಸುನೀತಾ 500 ಬಂತು', group.members).entries.filter((e) => e.type === 'repay'), []);
  // a word another list understands is never rewritten by sound ("परत", paid back, is not "bachat")
  assert.ok(!parse('Sunita परत 100', group.members).entries.some((e) => e.type === 'saving'));
  // and an everyday word one sound from a number is not a number ("hamara" is not হাজার)
  assert.deepEqual(got('Sunita hamara 100 bachat'), [['m1', 'saving', 100]]);
  // in a noisy room: a misheard thousand-word after a number is asked about, never saved as ₹1
  assert.deepEqual(parse('অনিতা এক হাজাক তাকা কিসতি দিয়ছে', group.members).entries, []);
  assert.ok(parse('অনিতা এক হাজাক তাকা কিসতি দিয়ছে', group.members).issues.some((x) => x.kind === 'unclear_amount'));
  // and in an amount-first language, money word + amount right after a misheard word is asked about
  assert.deepEqual(parse('ரேகா ஐனூரு தவணை அறுபது வட்டு', group.members).entries, []);
  // Hindi and English say the money word first, so these are kept
  assert.deepEqual(got('Rekha bas kist 500'), [['m2', 'repay', 500]]);
  assert.deepEqual(got('Sunita ek hajar kist'), [['m1', 'repay', 1000]]);
  // a new woman whose name sounds like a money word keeps her name, so she can be added (Sudha ~ sood)
  for (const t of ['Sudha 500 bachat', 'Rina ne 200 bachat di', 'Kanta ne 300 bachat jama ki', 'सुधा ने 100 बचत दी']) {
    const p = parse(t, group.members);
    assert.deepEqual(p.entries, [], t);
    assert.ok(p.unknown.length > 0, t + ': the name is kept as an unknown word');
  }
});

test('every common spelling of saadhe, sava, paune and adhai keeps the fraction', () => {
  const amt = (t) => parse('Sunita ' + t + ' bachat', group.members).entries.map((e) => e.amount);
  for (const w of ['saade', 'saadhe', 'sadhe', 'sade', 'saadhey']) assert.deepEqual(amt(w + ' teen sau'), [350], w);
  assert.deepEqual(amt('saadhe teen hazaar'), [3500]);
  assert.deepEqual(amt('sadhe paanch sau'), [550]);
  assert.deepEqual(amt('savva do sau'), [225]);
  assert.deepEqual(amt('pone do sau'), [175]);
  assert.deepEqual(amt('adhai sau'), [250]);
  assert.deepEqual(amt('dedh sau'), [150]);
});

test('Indian English "one fifty" is 150, and "dus hazaar" is 10,000', () => {
  const amt = (t) => parse('Sunita ' + t, group.members).entries.map((e) => e.amount);
  assert.deepEqual(amt('one fifty savings'), [150]);
  assert.deepEqual(amt('two twenty five repayment'), [225]);
  assert.deepEqual(amt('nine ninety savings'), [990]);
  assert.deepEqual(amt('dus hazaar loan'), [10000]);
  // a ones word that is not straight before a tens word stays itself
  assert.deepEqual(amt('fifty savings'), [50]);
  assert.deepEqual(amt('one hundred savings'), [100]);
  assert.deepEqual(amt('twenty five savings'), [25]);
});

test('a half before a one-word hundred, and one-word fractions, in Marathi, Bengali, Tamil and Telugu', () => {
  const amt = (t) => parse(t, group.members).entries.map((e) => e.amount);
  assert.deepEqual(amt('সুনীতা সাড়ে তিনশো টাকা সঞ্চয়'), [350]);
  assert.deepEqual(amt('সুনীতা আড়াইশো টাকা সঞ্চয়'), [250]);
  assert.deepEqual(amt('सुनीताने दीडशे रुपये बचत भरली'), [150]);
  assert.deepEqual(amt('सुनीता ने साडेतीनशे बचत भरली'), [350]);
  assert.deepEqual(amt('சுனிதா இரண்டரை ஆயிரம் தவணை'), [2500]);
  assert.deepEqual(amt('సునీత రెండున్నర వేలు వాయిదా'), [2500]);
  assert.deepEqual(amt('సునీత వెయ్యిన్నర వాయిదా'), [1500]);
  assert.deepEqual(amt('Sunita saade teen sau bachat'), [350]);
});

test('common speech misspellings of money words and numbers are understood', () => {
  const got = (t) => parse(t, group.members).entries.map((e) => [e.memberId, e.type, e.amount]);
  assert.deepEqual(got('अनीता की बचत 100, किस्ट 1000, ब्याज 100'), [['m8', 'saving', 100], ['m8', 'repay', 1000], ['m8', 'interest', 100]]);
  assert.deepEqual(got('पुष्पा ने तीन शे हपता भरला'), [['m6', 'repay', 300]]);
  assert.deepEqual(got('মিনাকে দুই হাজার টাকা রিন'), [['m3', 'loan', 2000]]);
  assert.deepEqual(got('ரேகா ஐனோரு தவனே அறுபது வட்டி'), [['m2', 'repay', 500], ['m2', 'interest', 60]]);
  assert.deepEqual(got('అనితా వందా రూపాయలు వడ్డి కట్టింది'), [['m8', 'interest', 100]]);
  assert.deepEqual(got('ಮೀನಾಗೆ ಎರಡುಸಾವಿರ ಸಾಲಾ'), [['m3', 'loan', 2000]]);
});

test('a joining number word with no number after it is asked about, never cut short', () => {
  const p = parse('மீனாவுக்கு மூவாயிரத்து ழெஃபு கடன்', group.members);
  assert.deepEqual(p.entries, []);
  assert.ok(p.issues.some((x) => x.kind === 'unclear_amount'));
  assert.deepEqual(parse('மீனாவுக்கு மூவாயிரத்து ஐநூறு கடன்', group.members).entries.map((e) => e.amount), [3500]);
  assert.deepEqual(parse('ಸುನೀತಾ ಸಾವಿರದ ಐನೂರು ಕಂತು', group.members).entries.map((e) => e.amount), [1500]);
});

test('an amount between two money words with nothing else to show the order is asked about', () => {
  for (const t of ['Rekha kist 60 byaaj', 'రేఖ వాయిదా అరవై వడ్డీ', 'ಅನಿತಾ ಕಂತು ನೂರು ಬಡ್ಡಿ']) {
    const p = parse(t, group.members);
    assert.deepEqual(p.entries, [], t);
    assert.ok(p.issues.some((x) => x.kind === 'no_type'), t);
  }
  // the order is clear from the rest of the sentence: kept
  const got = (t) => parse(t, group.members).entries.map((e) => [e.type, e.amount]);
  assert.deepEqual(got('Anita bachat 100, kist 1000, byaaj 100'), [['saving', 100], ['repay', 1000], ['interest', 100]]);
  assert.deepEqual(got('Rekha 500 kist 60 byaaj'), [['repay', 500], ['interest', 60]]);
  assert.deepEqual(got('Rekha kist 500'), [['repay', 500]]);
});
const p = (text) => parse(text, M);
const entries = (text) => p(text).entries.map((e) => [e.memberId, e.type, e.amount]);
const FULL = [
  ['m1', 'saving', 100],
  ['m2', 'repay', 500],
  ['m2', 'interest', 60],
  ['m3', 'loan', 2000],
];

test('Hinglish: savings, repayment, interest and loan in one sentence', () => {
  assert.deepEqual(entries('Sunita 100 bachat. Rekha 500 kist, 60 byaaj. Meena ko 2000 loan.'), FULL);
});

test('Hindi in Devanagari, as Chrome hi-IN returns it', () => {
  assert.deepEqual(entries('सुनीता 100 बचत रेखा 500 किस्त 60 ब्याज मीना को 2000 लोन'), FULL);
});

test('English', () => {
  assert.deepEqual(entries('Sunita 100 saving, Rekha 500 repayment 60 interest, Meena 2000 loan'), FULL);
});

test('Marathi, with a case ending on the name', () => {
  assert.deepEqual(entries('सुनीता 100 बचत रेखा 500 हप्ता 60 व्याज मीनाला 2000 कर्ज'), FULL);
});

test('Bengali', () => {
  assert.deepEqual(entries('সুনীতা ১০০ সঞ্চয় রেখা ৫০০ কিস্তি ৬০ সুদ মীনাকে ২০০০ ঋণ'), FULL);
});

test('Tamil, with endings on names and keywords', () => {
  assert.deepEqual(entries('சுனிதா 100 சேமிப்பு ரேகா 500 தவணை 60 வட்டி மீனாவுக்கு 2000 கடனாக'), FULL);
});

test('Telugu', () => {
  assert.deepEqual(entries('సునీత 100 పొదుపు రేఖ 500 వాయిదా 60 వడ్డీ మీనాకు 2000 అప్పు'), FULL);
});

test('names typed once in English match speech in every script', () => {
  const typed = ['Sunita', 'Rekha', 'Kamla', 'Lakshmi', 'Meena', 'Geeta'].map((name, i) => ({ id: 'x' + i, name, names: {}, aliases: [] }));
  const who = (text) => {
    const r = parse(text, typed);
    return [...r.entries, ...r.attendance].map((e) => e.memberId);
  };
  assert.deepEqual(who('सुनीता 100 बचत'), ['x0']);
  assert.deepEqual(who('রেখা 500 কিস্তি'), ['x1']);
  assert.deepEqual(who('कमला नहीं आई'), ['x2']);
  assert.deepEqual(who('லட்சுமி 100 சேமிப்பு'), ['x3']);
  assert.deepEqual(who('மீனாவுக்கு 2000 கடன்'), ['x4']);
  assert.deepEqual(who('మీనాకు 2000 అప్పు'), ['x4']);
  assert.deepEqual(who('मीनाला 2000 कर्ज'), ['x4']);
  assert.deepEqual(who('గీత 100 పొదుపు'), ['x5']);
  assert.deepEqual(who('Sunita Devi 100 bachat'), ['x0']);
});

test('a two-word name matches by its first word, in any script', () => {
  const ms = [{ id: 'k', name: 'Kamla Devi', names: {}, aliases: [] }, { id: 's', name: 'Sunita', names: {}, aliases: [] }];
  assert.deepEqual(parse('कमला नहीं आई', ms).attendance, [{ memberId: 'k', present: false }]);
  assert.deepEqual(parse('Kamla 100 bachat', ms).entries, [{ memberId: 'k', type: 'saving', amount: 100 }]);
});

test('keyword before amount works too', () => {
  assert.deepEqual(entries('Geeta bachat 100, jurmana 10'), [
    ['m4', 'saving', 100],
    ['m4', 'fine', 10],
  ]);
});

test('number words in several languages', () => {
  const n = (s) => readNumber(normalizeText(s).split(' '), 0).value;
  assert.equal(n('do hazaar'), 2000);
  assert.equal(n('paanch sau pachaas'), 550);
  assert.equal(n('dedh hazaar'), 1500);
  assert.equal(n('ढाई हज़ार'), 2500);
  assert.equal(n('साढ़े तीन सौ'), 350);
  assert.equal(n('१,२००'), 1200);
  assert.equal(n('two thousand five hundred'), 2500);
  assert.equal(n('दोन हजार पाचशे'), 2500);
  assert.equal(n('অড়াই'), 0); // not a number word: guards against false matches
  assert.equal(n('আড়াই হাজার'), 2500);
  assert.equal(n('இரண்டாயிரம்'), 2000);
  assert.equal(n('రెండు వేల ఐదు వందలు'), 2500);
});

test('word numbers inside a sentence', () => {
  assert.deepEqual(entries('मीना को दो हज़ार लोन, पुष्पा पाँच सौ किस्त'), [
    ['m3', 'loan', 2000],
    ['m6', 'repay', 500],
  ]);
});

test('attendance in every language', () => {
  const absent = (text) => p(text).attendance.map((a) => [a.memberId, a.present]);
  assert.deepEqual(absent('Kamla nahi aayi, Radha gair haazir. Lakshmi haazir'), [['m5', false], ['m10', false], ['m9', true]]);
  assert.deepEqual(absent('Kamla absent'), [['m5', false]]);
  assert.deepEqual(absent('कमला आली नाही'), [['m5', false]]);
  assert.deepEqual(absent('কমলা আসেনি'), [['m5', false]]);
  assert.deepEqual(absent('கமலா வரவில்லை'), [['m5', false]]);
  assert.deepEqual(absent('కమల రాలేదు'), [['m5', false]]);
});

test('"everyone" in every language', () => {
  for (const s of ['sab ne 100 bachat', 'everyone 100 saving', 'सगळ्यांनी 100 बचत', 'সবাই 100 সঞ্চয়', 'எல்லோரும் 100 சேமிப்பு', 'అందరూ 100 పొదుపు']) {
    assert.deepEqual(entries(s), [['ALL', 'saving', 100]], s);
  }
});

test('commands in every language', () => {
  for (const s of ['pichla hatao', 'undo', 'मागचे काढा', 'আগেরটা মুছে দাও', 'கடைசியை நீக்கு', 'చివరిది తీసేయి']) assert.equal(p(s).command, 'undo', s);
  for (const s of ['हिसाब सुनाओ', 'summary', 'हिशोब सांगा', 'হিসাব শোনাও', 'கணக்கு சொல்லுங்கள்', 'లెక్క చెప్పు']) assert.equal(p(s).command, 'summary', s);
  for (const s of ['baithak band karo', 'close meeting', 'সভা শেষ', 'கூட்டம் முடிந்தது', 'సమావేశం ముగించు']) assert.equal(p(s).command, 'close', s);
  for (const s of ['বৈঠক বন্ধ', 'সভা বন্ধ করো', 'बैठक संपली', 'मीटिंग बंद करो', 'meeting khatam', 'बैठक समाप्त', 'மீட்டிங் முடிந்தது', 'மீட்டிங் முடிஞ்சது', 'మీటింగ్ అయిపోయింది', 'ಸಭೆ ಮುಕ್ತಾಯ']) assert.equal(p(s).command, 'close', s);
  for (const s of ['baithak band mat karo', 'Meena ka loan band', 'Sunita 100 bachat']) assert.notEqual(p(s).command, 'close', s);
  for (const s of ['last wala hatao', 'आखिरी हटाओ', 'শেষেরটা মুছে দাও', 'ভুল হয়ে গেছে', 'கடைசி பதிவை நீக்கு', 'தப்பு ஆயிடுச்சு', 'చివరిది తీసేయండి', 'मागचे काढून टाका']) assert.equal(p(s).command, 'undo', s);
  // "मिल" (get) sounds like मीना (Meena): it is never taken for her name
  const meena = M.find((m) => /meena/i.test(m.name));
  const sunita = M.find((m) => /sunita/i.test(m.name));
  const got = p('सुनीता को 2000 लोन मिल गया');
  assert.deepEqual(got.entries.map((e) => [e.memberId, e.type, e.amount]), [[sunita.id, 'loan', 2000]]);
  assert.ok(!got.fuzzy.some((f) => f.memberId === meena.id) && !got.issues.some((x) => x.memberId === meena.id), 'no false "Meena was named" warning');
  assert.equal(p('मीना को कितना लोन मिल सकता है').command, 'loanq');
  for (const s of ['सुनीता 100 बचत दे रहा', 'सुनीता 100 बचत कल', 'सुनीता 100 बचत काम', 'Sunita 100 bachat de raha', 'সুনীতা 100 সঞ্চয় রেখে দাও', 'সুনীতা 100 সঞ্চয় কাল']) {
    const r = p(s);
    assert.deepEqual(r.entries.map((e) => e.memberId), [sunita.id], s);
    assert.deepEqual(r.fuzzy, [], s + ': no other member guessed');
  }
  assert.equal(p('सुनीता को कितना लोन मिल सकता है').memberId, sunita.id);
  for (const s of ['हिसाब सुनाइए', 'হিসাব শোনান', 'கணக்கை சொல்லுங்க', 'లెక్క చెప్పండి']) assert.equal(p(s).command, 'summary', s);
});

test('fuzzy name match is flagged', () => {
  assert.equal(p('Rekhaa 500 kist').fuzzy.length, 0); // same sound, so not a guess
  const r = p('Rekla 500 kist');
  assert.deepEqual(r.entries, [{ memberId: 'm2', type: 'repay', amount: 500 }]);
  assert.equal(r.fuzzy.length, 1);
});

test('amount without a type is reported, not guessed', () => {
  const r = p('Anita 300');
  assert.equal(r.entries.length, 0);
  assert.equal(r.issues[0].kind, 'no_type');
  assert.equal(r.issues[0].amount, 300);
});

test('amount without a name is reported', () => {
  const r = p('500 kist');
  assert.equal(r.entries.length, 0);
  assert.equal(r.issues[0].kind, 'no_name');
});

test('two bare numbers stay separate', () => {
  const r = p('Savitri 100 200 bachat');
  assert.deepEqual(r.entries, [{ memberId: 'm7', type: 'saving', amount: 200 }]);
  assert.equal(r.issues[0].amount, 100);
});

test('real Chrome-style Hindi transcripts', () => {
  const ms = ['Sunita', 'Rekha', 'Meena', 'Geeta', 'Kamla Devi'].map((name, i) => ({ id: 'r' + i, name, names: {}, aliases: [] }));
  const r = (t) => parse(t, ms);
  const ent = (t) => r(t).entries.map((e) => [e.memberId, e.type, e.amount]);
  assert.deepEqual(ent('सुनीता ने ₹100 जमा किए'), [['r0', 'saving', 100]]);
  assert.deepEqual(ent('मीना को ₹2000 का लोन दिया'), [['r2', 'loan', 2000]]);
  assert.deepEqual(ent('सभी ने 100-100 रुपये जमा किए'), [['ALL', 'saving', 100]]);
  assert.equal(r('सभी ने 100-100 रुपये जमा किए').issues.length, 0);
  assert.deepEqual(ent('सुनीता और रेखा 100 बचत'), [['r0', 'saving', 100], ['r1', 'saving', 100]]);
  assert.deepEqual(ent('Rekha 500 kist aur 40 byaaj'), [['r1', 'repay', 500], ['r1', 'interest', 40]]);
  assert.deepEqual(r('कमला छुट्टी पर है').attendance, [{ memberId: 'r4', present: false }]);
  assert.deepEqual(r('कमला आज नहीं आई').attendance, [{ memberId: 'r4', present: false }]);
  assert.deepEqual(r('सुनीता आ गई').attendance, [{ memberId: 'r0', present: true }]);
  assert.equal(r('हिसाब बताओ').command, 'summary');
  assert.equal(r('पिछली एंट्री हटाओ').command, 'undo');
  // ambiguous: 500 before "और ब्याज" is asked about, never booked as interest
  const amb = r('रेखा 500 और ब्याज 40');
  assert.deepEqual(amb.entries.map((e) => [e.type, e.amount]), [['interest', 40]]);
  assert.equal(amb.issues[0].kind, 'no_type');
  assert.equal(amb.issues[0].amount, 500);
});

test('natural sentences in Marathi, Bengali, Tamil and Telugu', () => {
  const ms = ['Sunita', 'Rekha', 'Meena', 'Geeta', 'Kamla Devi'].map((name, i) => ({ id: 'n' + i, name, names: {}, aliases: [] }));
  const ent = (t) => parse(t, ms).entries.map((e) => [e.memberId, e.type, e.amount]);
  const att = (t) => parse(t, ms).attendance.map((a) => [a.memberId, a.present]);
  assert.deepEqual(ent('रेखाने 500 रुपयांचा हप्ता भरला'), [['n1', 'repay', 500]]);
  assert.deepEqual(ent('মীনাকে ২০০০ টাকা ঋণ দেওয়া হল'), [['n2', 'loan', 2000]]);
  assert.deepEqual(ent('மீனாவுக்கு 2000 ரூபாய் கடன் கொடுத்தோம்'), [['n2', 'loan', 2000]]);
  assert.deepEqual(ent('సునీత 100 రూపాయలు పొదుపు కట్టింది'), [['n0', 'saving', 100]]);
  assert.deepEqual(att('कमला आज आली नाही'), [['n4', false]]);
  assert.deepEqual(att('কমলা আজ আসেনি'), [['n4', false]]);
  assert.deepEqual(att('கமலா இன்று வரவில்லை'), [['n4', false]]);
  assert.deepEqual(att('కమల ఈ రోజు రాలేదు'), [['n4', false]]);
});

test('names heard with punctuation are cleaned, and non-names rejected', () => {
  const { cleanName, findMember } = require('../public/parser.js');
  assert.equal(cleanName('Mohan.'), 'Mohan');
  assert.equal(cleanName('मोहन।'), 'मोहन');
  assert.equal(cleanName('mohan devi'), 'Mohan Devi');
  assert.equal(cleanName('.'), '');
  assert.equal(cleanName('123'), '');
  const ms = [{ id: 'mo', name: 'Mohan', names: {}, aliases: [] }, { id: 'su', name: 'Sunita', names: {}, aliases: [] }];
  assert.equal(findMember('मोहन', ms).id, 'mo');
  assert.equal(findMember('Mohan.', ms).id, 'mo');
  assert.equal(findMember('hello', ms), null);
  // a name saved with a stray full stop by an older version still matches
  assert.deepEqual(parse('मोहन 100 बचत', [{ id: 'old', name: 'Mohan.', names: {}, aliases: [] }]).entries, [{ memberId: 'old', type: 'saving', amount: 100 }]);
});

test('asking about one member is a balance question in every language, not an entry', () => {
  const ms = group.members;
  for (const text of ['रेखा का हिसाब बताओ', 'Rekha ka hisaab batao', "Rekha's balance", 'How much does Rekha owe', 'Rekha ka loan kitna baaki hai',
    'रेखाचा हिशोब', 'রেখার হিসাব', 'ரேகாவின் கணக்கு', 'ரேகா கணக்கு சொல்லு', 'రేఖ లెక్క చెప్పు']) {
    const r = parse(text, ms);
    assert.equal(r.command, 'balance', text);
    assert.equal(r.memberId, 'm2', text);
    assert.equal(r.entries.length, 0, text);
  }
});

test('without a name the same words still ask for the group summary, and amounts are still entries', () => {
  const ms = group.members;
  assert.equal(parse('हिसाब बताओ', ms).command, 'summary');
  assert.equal(parse('లెక్క చెప్పు', ms).command, 'summary');
  assert.deepEqual(parse('Rekha 500 kist', ms).entries, [{ memberId: 'm2', type: 'repay', amount: 500 }]);
  assert.equal(parse('Rekha 500 baaki', ms).command, null);
});

test('repayments said as "loan ... wapas" or "chukaya" are repayments, not new loans', () => {
  const ms = group.members;
  for (const t of ['Sunita loan 500 wapas', 'Rekha ka loan 500 wapas', 'Sunita ne 500 loan chukaya']) {
    assert.deepEqual(parse(t, ms).entries.map((e) => [e.type, e.amount]), [['repay', 500]], t);
  }
  assert.deepEqual(parse('Meena ko 2000 loan, Rekha 500 wapas', ms).entries.map((e) => e.type), ['loan', 'repay']);
});

test('amounts: hazaar with sau, decimals, sava', () => {
  const amt = (t) => parse(t, group.members).entries.map((e) => e.amount);
  assert.deepEqual(amt('Sunita 2 hazaar 5 sau loan'), [2500]);
  assert.deepEqual(amt('Sunita 1.5 hazaar bachat'), [1500]);
  assert.deepEqual(amt('Sunita 2500.50 loan'), [2500]);
  assert.deepEqual(amt('Sunita sava sau bachat'), [125]);
  assert.deepEqual(amt('Sunita paune sau bachat'), [75]);
});

test('two members with their own amounts in one sentence', () => {
  const r = parse('Sunita ka 100 aur Rekha ka 200 bachat', group.members);
  assert.deepEqual(r.entries.map((e) => [e.memberId, e.amount]).sort(), [['m1', 100], ['m2', 200]]);
  assert.deepEqual(parse('Sunita 100, Rekha 500 kist', group.members).issues.map((i) => i.kind), ['no_type'], 'no guessing without "aur"');
});

test('names: unknown names ask, shared first names ask, full names work', () => {
  const ms = group.members.filter((m) => m.id !== 'm1').concat([
    { id: 'd1', name: 'Sunita Devi', names: {}, aliases: [] }, { id: 'd2', name: 'Sunita Kumari', names: {}, aliases: [] },
    { id: 's9', name: 'Sab Devi', names: {}, aliases: [] }]);
  assert.deepEqual(parse('Sita 100 bachat', group.members).issues.map((i) => i.kind), ['no_name']);
  assert.equal(parse('Rekla 100 bachat', group.members).entries[0].memberId, 'm2', 'a sound-alike still works');
  assert.deepEqual(parse('Sunita 100 bachat', ms).issues[0].ids, ['d1', 'd2']);
  assert.equal(parse('Sunita 100 bachat', ms).entries.length, 0);
  assert.equal(parse('Sunita Devi 100 bachat', ms).entries[0].memberId, 'd1');
  assert.deepEqual(parse('Sab Devi 100 bachat', ms).entries, [{ memberId: 's9', type: 'saving', amount: 100 }]);
});

test('negations and exceptions', () => {
  const ms = group.members;
  assert.deepEqual(parse('Sunita not present', ms).attendance, [{ memberId: 'm1', present: false }]);
  assert.deepEqual(parse('Sunita 100 bachat nahi', ms).entries, []);
  assert.equal(parse('baithak band mat karo', ms).command, null);
  assert.equal(parse('Kamla nahi aayi', ms).attendance[0].present, false);
  assert.deepEqual(parse('sab haazir siway Sunita', ms).exclude, ['m1']);
  assert.deepEqual(parse('Sunita ke alawa sab haazir', ms).exclude, ['m1']);
});

test('nothing in a sentence is dropped silently', () => {
  const ms = group.members;
  const mixed = parse('Rekha ka hisaab batao aur Sunita 100 bachat', ms);
  assert.deepEqual(mixed.entries, [{ memberId: 'm1', type: 'saving', amount: 100 }]);
  assert.deepEqual(mixed.issues, [{ kind: 'ask_alone', memberId: 'm2' }]);
  assert.deepEqual(parse('Sunita 100 bachat Rekha bhi', ms).entries.map((e) => e.memberId), ['m1', 'm2']);
  assert.deepEqual(parse('Sunita 100 bachat Rekha', ms).issues, [{ kind: 'name_unused', memberId: 'm2' }]);
  assert.equal(parse('Sunita ki bachat batao', ms).command, 'balance');
});

test('review 3: minus, zero, crore, sau sau, paise, bhara, corrections, dates', () => {
  const ms = group.members;
  const p = (t) => parse(t, ms);
  assert.deepEqual(p('Sunita -100 bachat').issues.map((i) => i.kind), ['negative']);
  assert.deepEqual(p('Sunita minus 100 bachat').entries, []);
  assert.deepEqual(p('Sunita 0 bachat').entries, []);
  assert.equal(p('Sunita 10 crore loan').entries[0].amount, 100000000);
  assert.notEqual(p('Sunita sau sau bachat').entries[0].amount, 10000);
  assert.equal(p('Sunita 2500.50 loan').paise, true);
  assert.deepEqual(p('Sunita 500 bhara').entries, [{ memberId: 'm1', type: 'repay', amount: 500 }]);
  assert.deepEqual(p('Sunita ne 100 bachat bhari').entries, [{ memberId: 'm1', type: 'saving', amount: 100 }]);
  assert.deepEqual(p('Sunita 100 bachat, nahi nahi 200').entries, [{ memberId: 'm1', type: 'saving', amount: 200 }]);
  assert.deepEqual(p('aaj 30 tarikh Sunita 100 bachat').issues, []);
  assert.equal(p('Rekha 560 kist byaaj milake').entries[0].withInterest, true);
});

test('finale: withdrawals and loan-then-repayment', () => {
  const p = (t) => parse(t, group.members);
  const w = (amount) => [{ memberId: 'm1', type: 'withdraw', amount }];
  assert.deepEqual(p('Sunita ne 500 nikale').entries, w(500));
  assert.deepEqual(p('सुनीता ने 500 निकाले').entries, w(500));
  assert.deepEqual(p('Sunita bachat 500 wapas').entries, w(500));
  assert.deepEqual(p('Sunita 500 bachat nikali').entries, w(500));
  assert.deepEqual(p('Sunita withdrew 300 from savings').entries, w(300));
  assert.deepEqual(p('Sunita withdrew 300 from savings').issues, []);
  assert.deepEqual(p('Sunita 100 bachat 500 wapas').entries.map((e) => e.type), ['saving', 'repay']);
  assert.deepEqual(p('Rekha loan 500 wapas').entries, [{ memberId: 'm2', type: 'repay', amount: 500 }]);
  assert.deepEqual(p('Rekha 500 loan wapas').entries, [{ memberId: 'm2', type: 'repay', amount: 500 }]);
  assert.deepEqual(p('Meena 2000 loan 500 kist').entries, [{ memberId: 'm3', type: 'loan', amount: 2000 }, { memberId: 'm3', type: 'repay', amount: 500 }]);
});

test('review 5: everyday phrasing', () => {
  const { group } = require('./fixtures.js');
  const ents = (t) => parse(t, group.members).entries.map((e) => `${e.memberId}:${e.type}:${e.amount}${e.withInterest ? '+i' : ''}`).join(' ');
  const r = parse('sabne 100 bachat jama ki', group.members);
  assert.deepEqual(r.issues, [], 'bachat jama is one word for saving');
  assert.equal(ents('Pushpa 2k kist'), 'm6:repay:2000');
  assert.equal(ents('Savitri 1.5k loan'), 'm7:loan:1500');
  assert.equal(ents('Sunita Meena Geeta 100 bachat'), 'm1:saving:100 m3:saving:100 m4:saving:100');
  assert.equal(ents('Rekha 500 nahi 600 kist'), 'm2:repay:600');
  assert.equal(ents('Meena 100 bachat nahi nahi 200 bachat'), 'm3:saving:200');
  assert.equal(ents('Anita returned 1000 with interest'), 'm8:repay:1000+i');
  assert.equal(ents('Anita 500 kist byaj ke saath'), 'm8:repay:500+i');
  assert.equal(ents('Meena borrowed 2000'), 'm3:loan:2000');
  assert.equal(ents('Lakshmi deposited 200'), 'm9:saving:200');
  assert.equal(ents('Sunita took out 200 from savings'), 'm1:withdraw:200');
  assert.equal(ents('Kamla took out a loan of 1000'), 'm5:loan:1000');
  assert.equal(parse('எல்லோரும் வந்தனர்', group.members).attendance[0].memberId, 'ALL');
  assert.equal(ents('Kamla 2kg'), '', '"kg" is not thousand');
});

test('amountOf reads the first amount said', () => {
  const { amountOf } = require('../public/parser.js');
  assert.equal(amountOf('4200'), 4200);
  assert.equal(amountOf('do hazaar ek sau rupaye'), 2100);
  assert.equal(amountOf('ढाई हज़ार'), 2500);
  assert.equal(amountOf('இரண்டாயிரம்'), 2000);
  assert.equal(amountOf('kitna hai'), null);
});

test('yesNo hears a short yes or no in each language', () => {
  const { yesNo } = require('../public/parser.js');
  for (const t of ['haan', 'haan ji', 'sahi hai', 'हाँ', 'ठीक है', 'हो', 'হ্যাঁ', 'ஆமாம்', 'అవును', 'yes', 'ok'])
    assert.equal(yesNo(t), 'yes', t);
  for (const t of ['nahi', 'galat hai', 'sahi nahi hai', 'नहीं', 'नाही', 'না', 'இல்லை', 'కాదు', 'no'])
    assert.equal(yesNo(t), 'no', t);
  for (const t of ['', 'Sunita 100 bachat', 'hai', 'haan Sunita 100 bachat', 'haan haan haan haan haan haan'])
    assert.equal(yesNo(t), null, t);
});

test('found by the accuracy sets (eval/): name said last, Tamil thousands, lauta, saath = 60, did not come', () => {
  assert.deepEqual(entries('ढाई हज़ार का लोन गीता को'), [['m4', 'loan', 2500]]);
  assert.deepEqual(entries('500 loan Sunita ko'), [['m1', 'loan', 500]]);
  assert.ok(!entries('500 bachat Sunita ko, Rekha 100 bachat').some((e) => e[2] === 500)); // two names: the 500 is asked about, not given
  assert.deepEqual(entries('லட்சுமிக்கு இரண்டாயிரத்து ஐநூறு கடன்'), [['m9', 'loan', 2500]]);
  assert.deepEqual(entries('मीनाவுக்கு மூவாயிரத்து ஐநூறு கடன்'.replace('मीना', 'மீனா')), [['m3', 'loan', 3500]]);
  assert.deepEqual(entries('पुष्पा ने डेढ़ हज़ार लौटा दिए'), [['m6', 'repay', 1500]]);
  assert.deepEqual(entries('Rekha ka byaaj saath rupaye aur kist ek hazaar'), [['m2', 'interest', 60], ['m2', 'repay', 1000]]);
  assert.equal(p('Rekha 560 byaj ke saath').entries[0].withInterest, true); // "ke saath" still means "with"
  assert.deepEqual(p("Sunita didn't come today").attendance, [{ memberId: 'm1', present: false }]);
  assert.deepEqual(p('Sunita did not come').attendance, [{ memberId: 'm1', present: false }]);
});

test('an amount said twice is one amount, not a huge one', () => {
  assert.equal(readNumber('paanch sau paanch sau'.split(' '), 0).value, 500);
  assert.equal(readNumber('ek hazaar ek hazaar'.split(' '), 0).value, 1000);
  assert.equal(readNumber('1 hazaar 1 hazaar'.split(' '), 0).value, 1000);
  assert.equal(readNumber('ek lakh pachaas hazaar'.split(' '), 0).value, 150000, 'different multipliers still join');
  assert.equal(readNumber('teen hazaar do sau pachaas'.split(' '), 0).value, 3250);
});

test('paise are left out, never read as rupees', () => {
  const r = parse('Sunita 50 paise bachat', M);
  assert.deepEqual(r.entries, []);
  assert.equal(r.paise, true);
  assert.deepEqual(parse('Sunita 100 rupaye 50 paise bachat', M).entries.map((e) => e.amount), [100]);
});

test('two members with the same full name are asked about, not guessed', () => {
  const twins = [{ id: 'a', name: 'Sunita Devi' }, { id: 'b', name: 'Sunita Devi' }];
  const r = parse('Sunita Devi 100 bachat', twins);
  assert.deepEqual(r.entries, []);
  assert.ok(r.issues.some((i) => i.kind === 'ambiguous'));
});

test('"sab 500 loan" asks instead of lending to the whole group', () => {
  const r = parse('sab 500 loan', M);
  assert.deepEqual(r.entries, []);
  assert.ok(r.issues.some((i) => i.kind === 'multi_out'));
  assert.ok(parse('sab 100 bachat', M).entries.length > 0, 'savings from everyone still work');
});

test('names that sound alike are asked about, never guessed (found testing "Soumy" with Chrome speech)', () => {
  const mk = (id, name, extra) => ({ id, name, names: {}, aliases: [], ...extra });
  const G = [mk('a', 'Prat'), mk('b', 'Soumy'), mk('c', 'Ramesh'), mk('e', 'Dhanyavad Pratham'), mk('f', 'Somi Ka Lover Saumya')];
  // speech wrote "Saumya": a later word of one member's name that sounds like what another member is called
  for (const said of ['Saumya ne do hazar rupay JAMA kiye.', 'सौम्या ने 2000 जमा किए']) {
    const r = parse(said, G);
    assert.deepEqual(r.entries, [], said);
    const amb = r.issues.find((x) => x.kind === 'ambiguous');
    assert.deepEqual([...amb.ids].sort(), ['b', 'f'], said);
    assert.deepEqual(amb.pending, [{ type: 'saving', amount: 2000 }], `${said}: the amount waits for the answer`);
  }
  // the name each member is called by still goes straight to them
  assert.deepEqual(parse('Soumy ne 2000 rupee jama kiye', G).entries.map((e) => e.memberId), ['b']);
  assert.deepEqual(parse('Somi ne 500 bachat', G).entries.map((e) => e.memberId), ['f']);
  assert.deepEqual(parse('Pratham 100 bachat', G).entries.map((e) => e.memberId), ['e']); // Pratham does not sound like Prat
  // a word that matched no one is asked about; once kept as her spelling, it is hers
  const lost = parse('Swami ne do hazar rupay JAMA kiye.', G);
  assert.deepEqual([lost.entries, lost.issues.map((x) => x.kind), lost.unknown], [[], ['no_name'], ['swami']]);
  const learned = G.map((m) => (m.id === 'b' ? { ...m, aliases: ['swami'] } : m));
  assert.deepEqual(parse('Swami ne 100 jama kiye', learned).entries.map((e) => [e.memberId, e.type, e.amount]), [['b', 'saving', 100]]);
  // two members with the same first name: the amount waits too
  const twins = [mk('x', 'Sunita Devi'), mk('y', 'Sunita Bai')];
  assert.deepEqual(parse('Sunita 100 bachat', twins).issues.find((i) => i.kind === 'ambiguous').pending, [{ type: 'saving', amount: 100 }]);
});


test('"nahi" and then another name never crashes: nothing is guessed, the sentence is asked about (found by fuzzing)', () => {
  for (const said of ['Sunita 500 bachat nahi Rekha 600', 'bachat sau nahi Sunita hazaar', 'Sunita 100 bachat nahi sab 200', 'जमा सौ नहीं Sunita सौ']) {
    const r = p(said);
    assert.deepEqual(r.entries, [], said);
  }
  assert.ok(p('Sunita 500 bachat nahi Rekha 600').issues.some((i) => i.kind === 'negated'));
  assert.deepEqual(entries('Sunita 100 bachat, nahi, Sunita 200'), [['m1', 'saving', 200]]); // the same name again: a correction
  assert.deepEqual(entries('Sunita 100 bachat, nahi nahi 200'), [['m1', 'saving', 200]]);
});

test('everyday words are never taken for an unknown name, so tapping a member never teaches them as her name', () => {
  for (const w of ['Akka', 'Maine', 'bhabhi', 'usne', 'kal', 'phir', 'madam', 'अक्का', 'मैंने', 'அக்கா', 'అక్క']) {
    assert.deepEqual(p(`${w} 500 bachat`).unknown, [], w);
  }
  assert.deepEqual(p('Swami 500 bachat').unknown, ['swami'], 'a misheard name can still be learned');
  const amma = [{ id: 'a', name: 'Amma Devi', names: {}, aliases: [] }];
  assert.deepEqual(parse('Amma 300 bachat', amma).entries.map((e) => e.memberId), ['a'], 'a member really called by one of them is still found');
});

test('every Hindi number from 11 to 99 is read, so "solah sau" is 1,600 and never ₹100', () => {
  const HI = ['ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस', 'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस',
    'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस', 'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
    'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास', 'पचास', 'इक्यावन',
    'बावन', 'तिरपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ', 'साठ', 'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ',
    'सड़सठ', 'अड़सठ', 'उनहत्तर', 'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उनासी',
    'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी', 'नब्बे', 'इक्यानबे', 'बानबे',
    'तिरानबे', 'चौरानबे', 'पचानबे', 'छियानबे', 'सत्तानबे', 'अट्ठानबे', 'निन्यानबे'];
  HI.forEach((w, i) => assert.equal(readNumber(normalizeText(`${w} सौ`).split(' '), 0).value, (i + 11) * 100, w));
  for (const [said, v] of [['solah sau', 1600], ['pachpan sau', 5500], ['ikkees sau', 2100], ['unnis sau', 1900], ['ek hazaar pachpan', 1055],
    ['fifteen hundred', 1500], ['twenty five', 25], ['twenty five hundred', 2500], ['ఇరవై ఐదు', 25], ['இருபத்தி ஐந்து', 25],
    ['நாலாயிரத்து முன்னூறு', 4300], ['ஐநூற்று ஐம்பது', 550], ['పదిహేను వందలు', 1500], ['পনেরো শো', 1500], ['पंधरा शे', 1500]]) {
    assert.equal(readNumber(normalizeText(said).split(' '), 0).value, v, said);
  }
  assert.deepEqual(entries('Sunita solah sau bachat'), [['m1', 'saving', 1600]]);
  assert.deepEqual(entries('Sunita twenty five bachat'), [['m1', 'saving', 25]]);
  assert.equal(p('sab bees bees').issues.filter((i) => i.kind === 'no_type').length, 2, '"bees bees" is still two amounts');
});

test('a word Baithak does not know right before "sau" makes the amount a question, never ₹100', () => {
  const r = p('Sunita xyzzy sau bachat');
  assert.deepEqual(r.entries, []);
  assert.deepEqual(r.issues.map((i) => i.kind), ['unclear_amount']);
  assert.equal(r.issues[0].raw, 'xyzzy sau');
  assert.deepEqual(entries('Sunita ne sau bachat'), [['m1', 'saving', 100]], 'a filler word before "sau" is fine');
});

test('the cash counted, said aloud: corrections, zero, and unreadable numbers', () => {
  const { amountOf } = require('../public/parser.js');
  assert.equal(amountOf('4300 nahi 4200'), 4200);
  assert.equal(amountOf('chaar hazaar teen sau nahi chaar hazaar do sau'), 4200);
  assert.equal(amountOf('zero'), 0);
  assert.equal(amountOf('शून्य'), 0);
  assert.equal(amountOf('pachpan sau'), 5500);
  assert.equal(amountOf('box mein sau hain'), 100);
  assert.equal(amountOf('xyzzy sau'), null, 'asked again, not taken as ₹100');
  assert.equal(amountOf('4300 rupaye 50 paise'), 4300);
});

test('Kannada: entries, numbers, attendance, commands and answers', () => {
  const kn = [['ಸುನೀತಾ ನೂರು ರೂಪಾಯಿ ಉಳಿತಾಯ ಕಟ್ಟಿದರು', [['m1', 'saving', 100]]], ['ರೇಖಾ ಐನೂರು ಕಂತು ಅರವತ್ತು ಬಡ್ಡಿ', [['m2', 'repay', 500], ['m2', 'interest', 60]]],
    ['ಮೀನಾಗೆ ಒಂದೂವರೆ ಸಾವಿರ ಸಾಲ', [['m3', 'loan', 1500]]], ['ಸುನೀತಾ ಎರಡು ಸಾವಿರದ ಐನೂರು ಉಳಿತಾಯ', [['m1', 'saving', 2500]]],
    ['ಸುನೀತಾ ಹದಿನೈದು ನೂರು ಉಳಿತಾಯ', [['m1', 'saving', 1500]]], ['ಸುನೀತಾ ನೂರ ಐವತ್ತು ಉಳಿತಾಯ', [['m1', 'saving', 150]]],
    ['ಸುನೀತಾ ೧೦೦ ಉಳಿತಾಯ', [['m1', 'saving', 100]]], ['ಸುನೀತಾ 50 ದಂಡ', [['m1', 'fine', 50]]], ['ಸುನೀತಾ 200 ಹಿಂಪಡೆದರು', [['m1', 'withdraw', 200]]]];
  for (const [said, want] of kn) assert.deepEqual(entries(said), want, said);
  assert.deepEqual(p('ಕಮಲಾ ಬಂದಿಲ್ಲ').attendance, [{ memberId: 'm5', present: false }]);
  assert.deepEqual(p('ಎಲ್ಲರೂ 100 ಉಳಿತಾಯ').entries, [{ memberId: 'ALL', type: 'saving', amount: 100 }]);
  assert.equal(p('ಲೆಕ್ಕ ಹೇಳಿ').command, 'summary');
  assert.equal(p('ಸಭೆ ಮುಗಿಸಿ').command, 'close');
  assert.deepEqual([p('ರೇಖಾ ಲೆಕ್ಕ ಹೇಳಿ').command, p('ರೇಖಾ ಲೆಕ್ಕ ಹೇಳಿ').memberId], ['balance', 'm2']);
  assert.equal(p('ಮೀನಾಗೆ ಎಷ್ಟು ಸಾಲ ಕೊಡಬಹುದು').command, 'loanq');
  const { yesNo, amountOf } = require('../public/parser.js');
  assert.deepEqual([yesNo('ಹೌದು'), yesNo('ಇಲ್ಲ'), amountOf('ನಾಲ್ಕು ಸಾವಿರದ ಮುನ್ನೂರು'), amountOf('ಸೊನ್ನೆ')], ['yes', 'no', 4300, 0]);
});

test('review 5: "and" inside an amount, savaa, Kannada "except", ₹80 in Kannada, giant and endless input', () => {
  const { amountOf } = require('../public/parser.js');
  assert.deepEqual(entries('Rekha paid five hundred and twenty savings'), [['m2', 'saving', 520]]);
  assert.deepEqual(entries('Rekha two thousand and five hundred savings'), [['m2', 'saving', 2500]]);
  // Hindi "aur" between amounts is ambiguous in a meeting, so it is asked about, never joined
  assert.ok(!entries('Rekha ne ek sau aur bees bachat').some((e) => e[2] === 120), '"ek sau aur bees" is not joined into 120');
  const kistByaaj = p('Rekha paanch sau aur bees byaaj');
  assert.deepEqual(kistByaaj.entries.map((e) => [e.memberId, e.type, e.amount]), [['m2', 'interest', 20]], 'not 520 interest');
  assert.ok(kistByaaj.issues.some((i) => i.kind === 'no_type' && i.amount === 500), 'the 500 is asked about');
  assert.deepEqual([amountOf('three hundred and fifty'), amountOf('two thousand and five hundred')], [350, 2500]);
  assert.deepEqual(entries('Rekha ne do sau aur Sunita ne teen sau bachat'), [['m1', 'saving', 300], ['m2', 'saving', 200]], '"aur" between two members still splits');
  assert.deepEqual(entries('Rekha ne savaa do sau bachat'), [['m2', 'saving', 225]]);
  const ex = p('ರೇಖಾ ಹೊರತುಪಡಿಸಿ ಎಲ್ಲರೂ 100 ಉಳಿತಾಯ');
  assert.deepEqual([ex.exclude, ex.unknown], [['m2'], []], 'everyone except Rekha');
  assert.deepEqual(entries('ರೇಖಾ ಎಂಭತ್ತು ಉಳಿತಾಯ'), [['m2', 'saving', 80]]);
  const huge = p('Rekha ne 99999999999999999999 bachat');
  assert.deepEqual([huge.entries, huge.issues.map((i) => i.kind)], [[], ['unclear_amount']], 'asked about, never recorded');
  assert.deepEqual(entries('Rekha ne 5 crore bachat'), [['m2', 'saving', 50000000]]);
  const t = Date.now();
  p('1'.repeat(200000) + '-1 k');
  assert.ok(Date.now() - t < 1000, 'a pasted page of digits does not freeze the phone');
});

test('two names back to back are asked about, never both paid (speech changing its mind: "Anita" then "Sunita")', () => {
  for (const said of ['Anita Sunita 500 bachat', 'Geeta Meena 500 bachat', 'Radha Rekha ko 2000 loan']) {
    const r = p(said);
    assert.deepEqual(r.entries, [], said);
    const amb = r.issues.find((x) => x.kind === 'ambiguous');
    assert.ok(amb && amb.adjacent && amb.ids.length === 2, said);
    assert.equal(amb.pending.length, 1, `${said}: the amount waits for the tap`);
  }
  // all the amounts for those names wait together; the rest of the sentence is still recorded
  const r = p('Anita Sunita 500 bachat 20 byaj, Rekha 100 bachat');
  assert.deepEqual(r.entries.map((e) => [e.memberId, e.type, e.amount]), [['m2', 'saving', 100]]);
  assert.deepEqual(r.issues.find((x) => x.kind === 'ambiguous').pending, [{ type: 'saving', amount: 500 }, { type: 'interest', amount: 20 }]);
  // said on purpose: "aur" (in any language), commas, or a longer list
  for (const said of ['Sunita aur Rekha 100 bachat', 'सुनीता और रेखा 100 बचत', 'Sunita aani Rekha 100 bachat', 'Sunita mattu Rekha 100 bachat',
    'Sunita mariyu Rekha 100 bachat', 'Sunita marrum Rekha 100 bachat', 'Sunita, Rekha 100 bachat']) {
    assert.deepEqual(entries(said), [['m1', 'saving', 100], ['m2', 'saving', 100]], said);
  }
  assert.deepEqual(entries('Sunita Meena Geeta 100 bachat').map((e) => e[0]), ['m1', 'm3', 'm4']);
});

test('a near miss goes to the nearest member, and a tie is asked about', () => {
  // "Savita" is two letters from both Sunita and Savitri, but shares "savit" with Savitri
  assert.deepEqual(entries('Savita 100 bachat'), [['m7', 'saving', 100]]);
  for (const [said, id] of [['Sunitha', 'm1'], ['Anitha', 'm8'], ['Rekla', 'm2'], ['Geetha', 'm4'], ['Radhika', 'm10']]) {
    assert.deepEqual(entries(`${said} 100 bachat`).map((e) => e[0]), [id], said);
  }
  const G = [{ id: 'a', name: 'Sarita' }, { id: 'b', name: 'Savita' }];
  const r = parse('Sajita 100 bachat', G);
  assert.deepEqual(r.entries, []);
  assert.deepEqual([...r.issues.find((x) => x.kind === 'ambiguous').ids].sort(), ['a', 'b']);
});
