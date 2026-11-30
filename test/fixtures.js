// Test fixture only: a sample self-help group (not real people) used by the automated tests.
// The app itself starts empty. Names are given in every script to test each language.
(function (root) {
  'use strict';
  const member = (id, en, hi, bn, ta, te, savings, loan, extra) => ({
    id,
    name: en,
    names: { en, hi, mr: hi, bn, ta, te },
    aliases: extra || [],
    savings,
    loan,
  });

  const DEMO_GROUP = {
    name: 'Jai Maa Durga Mahila SHG',
    village: 'Sehore, Madhya Pradesh',
    monthlySaving: 100, // fixed saving each member deposits per meeting
    interestRatePct: 2, // interest per month on internal loans
    openingCash: 4200, // cash with the group before this meeting
    members: [
      member('m1', 'Sunita', 'सुनीता', 'সুনীতা', 'சுனிதா', 'సునీత', 2400, 0, ['suneeta', 'sunitha']),
      member('m2', 'Rekha', 'रेखा', 'রেখা', 'ரேகா', 'రేఖ', 2400, 3000),
      member('m3', 'Meena', 'मीना', 'মীনা', 'மீனா', 'మీనా', 2300, 0, ['mina']),
      member('m4', 'Geeta', 'गीता', 'গীতা', 'கீதா', 'గీత', 2400, 0, ['gita']),
      member('m5', 'Kamla', 'कमला', 'কমলা', 'கமலா', 'కమల', 2200, 0, ['kamala']),
      member('m6', 'Pushpa', 'पुष्पा', 'পুষ্পা', 'புஷ்பா', 'పుష్ప', 2400, 1500),
      member('m7', 'Savitri', 'सावित्री', 'সাবিত্রী', 'சாவித்திரி', 'సావిత్రి', 2400, 0, ['savitry']),
      member('m8', 'Anita', 'अनीता', 'অনিতা', 'அனிதா', 'అనిత', 2100, 5000, ['aneeta', 'अनिता']),
      member('m9', 'Lakshmi', 'लक्ष्मी', 'লক্ষ্মী', 'லட்சுமி', 'లక్ష్మి', 2400, 0, ['laxmi', 'lakshami', 'லக்ஷ்மி']),
      member('m10', 'Radha', 'राधा', 'রাধা', 'ராதா', 'రాధ', 2400, 0),
    ],
  };

  // Six earlier monthly meetings, newest first, consistent with the balances above.
  const h = (date, present, saving, repay, interest, loan, fine, openingCash, closingCash, savingsTotal, loansTotal) => ({
    date,
    totals: { saving, repay, interest, loan, fine, present, absent: 10 - present },
    openingCash,
    closingCash,
    savingsTotal,
    loansTotal,
  });
  const DEMO_HISTORY = [
    h('2026-10-30', 10, 1000, 1000, 150, 3000, 0, 5050, 4200, 23400, 9500),
    h('2026-09-27', 8, 800, 1500, 120, 3000, 20, 5610, 5050, 22400, 7500),
    h('2026-08-29', 10, 1000, 1500, 150, 0, 0, 2960, 5610, 21600, 6000),
    h('2026-07-30', 10, 1000, 1000, 70, 5000, 0, 5890, 2960, 20600, 7500),
    h('2026-06-28', 9, 900, 1200, 94, 0, 20, 3676, 5890, 19600, 3500),
    h('2026-05-30', 10, 1000, 1500, 64, 3000, 0, 4112, 3676, 18700, 4700),
  ];

  const api = { group: DEMO_GROUP, history: DEMO_HISTORY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BAITHAK_DEMO = api;
})(typeof window !== 'undefined' ? window : globalThis);
