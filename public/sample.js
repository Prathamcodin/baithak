// A made-up group with six past monthly meetings, so Baithak can be tried in a few seconds.
// It is built by saying ordinary sentences into the real parser and ledger, so every number in it
// agrees: balances, the savings register, interest, the group's health and each meeting's seal.
// The people are invented; no phone numbers are included.
(function (root) {
  'use strict';
  const person = (id, en, hi, bn, ta, te, savings, loan, aliases, kn) => ({
    id, name: en, names: { en, hi, mr: hi, bn, ta, te, ...(kn ? { kn } : {}) }, aliases: aliases || [], phone: '', savings, loan,
  });
  // Balances six meetings ago.
  const MEMBERS = [
    person('s1', 'Sunita', 'सुनीता', 'সুনীতা', 'சுனிதா', 'సునీత', 1800, 0, ['suneeta', 'sunitha'], 'ಸುನೀತಾ'),
    person('s2', 'Rekha', 'रेखा', 'রেখা', 'ரேகா', 'రేఖ', 1800, 4000, undefined, 'ರೇಖಾ'),
    person('s3', 'Meena', 'मीना', 'মীনা', 'மீனா', 'మీనా', 1700, 0, ['mina'], 'ಮೀನಾ'),
    person('s4', 'Geeta', 'गीता', 'গীতা', 'கீதா', 'గీత', 1800, 0, ['gita'], 'ಗೀತಾ'),
    person('s5', 'Kamla', 'कमला', 'কমলা', 'கமலா', 'కమల', 1700, 0, ['kamala'], 'ಕಮಲಾ'),
    person('s6', 'Pushpa', 'पुष्पा', 'পুষ্পা', 'புஷ்பா', 'పుష్ప', 1800, 1500, undefined, 'ಪುಷ್ಪಾ'),
    person('s7', 'Savitri', 'सावित्री', 'সাবিত্রী', 'சாவித்திரி', 'సావిత్రి', 1800, 0, ['savitry'], 'ಸಾವಿತ್ರಿ'),
    person('s8', 'Anita', 'अनीता', 'অনিতা', 'அனிதா', 'అనిత', 1500, 0, ['aneeta', 'अनिता'], 'ಅನಿತಾ'),
    person('s9', 'Lakshmi', 'लक्ष्मी', 'লক্ষ্মী', 'லட்சுமி', 'లక్ష్మి', 1800, 0, ['laxmi', 'லக்ஷ்மி'], 'ಲಕ್ಷ್ಮಿ'),
    person('s10', 'Radha', 'राधा', 'রাধা', 'ராதா', 'రాధ', 1800, 0, undefined, 'ರಾಧಾ'),
  ];
  // What the bookkeeper said at each meeting, oldest first. kist(name, amount) adds the interest due.
  const MEETINGS = [
    (say, kist) => { say('sab haazir'); say('sab ne 100 bachat'); kist('Rekha', 500); kist('Pushpa', 500); },
    (say, kist) => { say('Kamla nahi aayi'); say('Kamla ke alawa sab ne 100 bachat'); kist('Rekha', 500); kist('Pushpa', 500); say('Anita ko 5000 loan'); },
    (say, kist) => { say('sab haazir'); say('sab ne 100 bachat'); kist('Rekha', 500); kist('Pushpa', 500); kist('Anita', 1000); say('Geeta jurmana 10'); },
    (say, kist) => { say('Savitri nahi aayi'); say('Savitri ke alawa sab ne 100 bachat'); kist('Rekha', 500); kist('Anita', 1000); say('Meena ko 2000 loan'); },
    (say, kist) => { say('sab haazir'); say('sab ne 100 bachat'); kist('Rekha', 500); kist('Anita', 1000); kist('Meena', 500); },
    (say, kist) => { say('Radha nahi aayi'); say('Radha ke alawa sab ne 100 bachat'); kist('Rekha', 500); kist('Anita', 1000); kist('Meena', 500); say('Pushpa ko 3000 loan'); },
  ];

  // Dates of the six meetings: the 28th (or the month's last day) of each of the six months before this one.
  function dates(today) {
    const [y, m] = today.split('-').map(Number);
    const out = [];
    for (let k = 6; k >= 1; k--) {
      const d = new Date(Date.UTC(y, m - 1 - k, 1));
      const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(28, last)).padStart(2, '0')}`);
    }
    return out;
  }

  // P: the parser, L: the ledger. Returns { group, history } ready to be the app's state.
  function buildSample(P, L, opts) {
    const o = opts || {};
    const group = {
      name: o.name || 'Jai Maa Durga Mahila SHG (sample)', village: o.village || 'Sehore, Madhya Pradesh',
      monthlySaving: 100, interestRatePct: 2, meetingFrequency: 'monthly', openingCash: 3600, loanMultiple: 3,
      funds: { bank: 0, cif: 0, rf: 0, sb: 15000 }, // ₹15,000 in the group's bank account, as its passbook says
      members: MEMBERS.map((m) => JSON.parse(JSON.stringify(m))),
    };
    const history = [];
    const when = dates(o.today || L.localDate());
    MEETINGS.forEach((plan, k) => {
      const meeting = L.newMeeting(when[k]);
      meeting.startedAt = when[k] + 'T10:30:00.000Z';
      const say = (text) => {
        const b = L.applyParsed(group, meeting, text, P.parse(text, group.members));
        if (b) b.at = meeting.startedAt;
      };
      const kist = (name, amount) => {
        const m = group.members.find((x) => x.name === name);
        const due = L.computeState(group, meeting).rows[m.id].expectedInterest;
        say(`${name} ${amount} kist, ${due} byaaj`);
      };
      plan(say, kist);
      const rec = L.closeMeeting(group, meeting, history);
      rec.closedAt = when[k] + 'T12:30:00.000Z';
    });
    return { group, history };
  }

  const api = { buildSample, SAMPLE_MEMBERS: MEMBERS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BaithakSample = api;
})(typeof window !== 'undefined' ? window : globalThis);
