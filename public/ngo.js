// Baithak for an NGO (or a VO / federation office) that looks after many self-help groups.
//
// grade():  each group's grade, following the DAY-NRLM monthly SHG grading sheet (Sept 2022) used with LokOS,
//           plus idle money from the quarterly sheet. Savings and repayments are due at every meeting that
//           was due, held or not (A+ 90 and over, A 80-89, B+ 70-79, B 60-69, C under 60). Baithak computes the seven
//           measures it keeps records for; the two it does not (repaying the federation and the
//           bank) are left out and the score is out of what is left, so nothing is guessed.
// alerts(): what a field worker should look at first, most urgent first.
// demoGroups(): nine made-up groups for trying the NGO view. Like the sample group, every one is
//           built by saying ordinary sentences into the real parser and ledger, so all numbers agree.
(function (root) {
  'use strict';

  const WINDOW_DAYS = 90; // grade over the last three months (LokOS also grades quarterly)
  const GAP = { weekly: 7, fortnightly: 14, monthly: 30, quarterly: 91 };
  const DAY = 86400000;
  const days = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  const pct = (a, b) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : null);

  // LokOS bands, on the percentage of marks.
  function band(p) {
    if (p === null || p === undefined) return null;
    if (p >= 90) return 'A+';
    if (p >= 80) return 'A';
    if (p >= 70) return 'B+';
    if (p >= 60) return 'B';
    return 'C';
  }

  // Before a meeting: what a member owed, from a closed meeting's row.
  const loanBefore = (r) => Math.max(0, (r.loanAfter || 0) - (r.loan || 0) + (r.repay || 0));

  // L: the ledger. Returns { state: 'graded' | 'new', pct, grade, marks, max, items, missing, from, to }.
  // Each item: { key, max, marks (null if it cannot be judged), value: the % or figure behind it, p: details }.
  function grade(L, group, meeting, history, today) {
    const now = today || L.localDate();
    const gap = GAP[group.meetingFrequency] || 30;
    const late = Math.round(gap * 1.5);
    const from = addDays(now, -WINDOW_DAYS);
    const recent = (history || []).filter((h) => h.date && h.date > from && h.date <= now);
    const missing = ['federation', 'bank'];
    if ((history || []).length < 2) return { state: 'new', pct: null, grade: null, items: [], missing, from, to: now, held: (history || []).length };

    const items = [];
    const add = (key, max, value, p) => items.push({ key, max, value, marks: value === null ? null : Math.round((value * max) / 10) / 10, p: p || {} });

    // 1. Meetings held, against the meetings due in the window.
    // Months are not 30 days, so a meeting up to half a gap before the window still counts: a group that
    // meets on the same date every month always has its 3 of 3, whatever day it is graded.
    const due = Math.max(1, Math.round(WINDOW_DAYS / gap));
    const edge = addDays(from, -Math.floor(gap / 2));
    const held = Math.min(due, (history || []).filter((h) => h.date && h.date > edge && h.date <= now).length);
    add('meetings', 10, pct(held, due), { n: held, t: due });

    // 2. Attendance: members present, against members x meetings.
    let came = 0; let seats = 0;
    for (const h of recent) { came += h.totals.present || 0; seats += (h.members && h.members.length) || group.members.length; }
    add('attendance', 10, recent.length ? pct(came, seats) : 0, { n: came, t: seats }); // no meeting held: nobody came

    // 3. Savings: compulsory savings paid, against what was due for the whole period (the sheet's "required to
    // be deposited during the period"): every meeting that was due, held or not. A group that skips meetings
    // does not raise its score by owing less.
    const missed = Math.max(0, due - held);
    let saved = 0; let owedSaving = (group.monthlySaving || 0) * group.members.length * missed;
    for (const h of recent) {
      const n = (h.members && h.members.length) || group.members.length;
      owedSaving += (group.monthlySaving || 0) * n;
      saved += Math.min(h.totals.saving || 0, (group.monthlySaving || 0) * n);
    }
    add('savings', 10, owedSaving ? pct(saved, owedSaving) : recent.length ? 100 : 0, { v: saved, t: owedSaving });

    // 4. Records up to date: the last meeting is closed into the books on time, none left hanging.
    const lastClosed = history[0] && history[0].date;
    const hanging = meeting && meeting.started && meeting.date && days(meeting.date, now) > late;
    const fresh = lastClosed && days(lastClosed, now) <= late;
    add('books', 10, fresh && !hanging ? 100 : 0, { date: hanging ? meeting.date : lastClosed, open: Boolean(hanging) });

    // 5 and 6. Members repaying their loans: principal (paid at each meeting a loan was owed) and
    // interest (paid against the interest due). With no loans owed in the window, they are not judged.
    let owing = 0; let paid = 0; let intDue = 0; let intPaid = 0;
    for (const h of recent) {
      for (const r of h.members || []) {
        const before = loanBefore(r);
        if (before <= 0) continue;
        owing++;
        if ((r.repay || 0) > 0) paid++;
        intDue += L.interestDue(group, before);
        intPaid += r.interest || 0;
      }
    }
    // A meeting that was due and not held is an instalment and its interest not collected, from every member
    // who owes now. So a group that stops meeting with loans out scores 0 here, never "not judged".
    for (const m of group.members) {
      if (!(m.loan > 0) || !missed) continue;
      owing += missed;
      intDue += L.interestDue(group, m.loan) * missed;
    }
    add('principal', 20, owing ? pct(paid, owing) : null, { n: paid, t: owing });
    add('interest', 20, intDue ? pct(intPaid, intDue) : null, { v: intPaid, t: intDue });

    // 7. Idle money: cash in the box as a share of the group's funds (cash + loans out).
    // LokOS: under 5% = full marks, 6-10% = half, over 10% = none.
    const s = L.computeState(group, meeting && meeting.started ? meeting : L.newMeeting(now));
    const cash = Math.max(0, s.cash);
    const funds = cash + (s.loansTotal || 0);
    const ratio = funds > 0 ? (cash / funds) * 100 : null; // marked on the exact share, shown rounded
    const idle = ratio === null ? null : Math.round(ratio);
    const idleMarks = ratio === null ? null : ratio <= 5 ? 100 : ratio <= 10 ? 50 : 0;
    add('idle', 10, idleMarks, { pct: idle, v: Math.round(cash) });

    const judged = items.filter((x) => x.marks !== null);
    const marks = Math.round(judged.reduce((n, x) => n + x.marks, 0) * 10) / 10;
    const max = judged.reduce((n, x) => n + x.max, 0);
    const p = max ? Math.round((marks / max) * 100) : null;
    return { state: 'graded', pct: p, grade: band(p), marks, max, items, missing, from, to: now, held: history.length };
  }

  // What needs a visit, most urgent first. Each: { code, level: 'urgent' | 'watch' | 'info', p }.
  function alerts(L, group, meeting, history, today) {
    const now = today || L.localDate();
    const gap = GAP[group.meetingFrequency] || 30;
    const late = Math.round(gap * 1.5);
    const out = [];
    const hist = history || [];
    if (!hist.length && !(meeting && meeting.started)) return [{ code: 'no_data', level: 'info', p: {} }];

    const lastDate = [meeting && meeting.started ? meeting.date : '', hist[0] ? hist[0].date : ''].filter(Boolean).sort().pop();
    if (lastDate && days(lastDate, now) > late) out.push({ code: 'no_meeting', level: 'urgent', p: { d: days(lastDate, now) } });
    if (meeting && meeting.started && meeting.date && days(meeting.date, now) > late) out.push({ code: 'open_meeting', level: 'urgent', p: { date: meeting.date } });

    // Members who owed a loan at each of the last two meetings and repaid nothing at either.
    if (hist.length >= 2) {
      const [a, b] = hist;
      const skipped = (h, id) => { const r = (h.members || []).find((x) => x.id === id); return r && loanBefore(r) > 0 && !(r.repay > 0) && !(r.interest > 0); };
      const ids = (a.members || []).map((r) => r.id).filter((id) => skipped(a, id) && skipped(b, id));
      if (ids.length) {
        const v = ids.reduce((n, id) => n + ((a.members.find((r) => r.id === id) || {}).loanAfter || 0), 0);
        out.push({ code: 'overdue', level: 'urgent', p: { n: ids.length, v: Math.round(v), ids } });
      }
    }

    if (hist[0]) {
      const h = hist[0];
      const n = (h.members && h.members.length) || group.members.length;
      const came = pct(h.totals.present || 0, n);
      if (came !== null && came < 70) out.push({ code: 'attendance', level: 'watch', p: { p: came, date: h.date } });
      const savers = (h.members || []).filter((r) => r.saving > 0).length;
      const noSave = n - savers;
      if (group.monthlySaving > 0 && noSave > 0 && savers / n < 0.8) out.push({ code: 'savings', level: 'watch', p: { n: noSave, date: h.date } });
    }

    const s = L.computeState(group, meeting && meeting.started ? meeting : L.newMeeting(now));
    const cash = Math.max(0, s.cash);
    const funds = cash + (s.loansTotal || 0);
    if (funds > 0 && cash / funds > 0.25 && cash >= 5000) out.push({ code: 'idle', level: 'watch', p: { v: Math.round(cash), p: Math.round((cash / funds) * 100) } });

    if (hist.length < 2) out.push({ code: 'new', level: 'info', p: { n: hist.length } });
    const rank = { urgent: 0, watch: 1, info: 2 };
    return out.sort((x, y) => rank[x.level] - rank[y.level]);
  }

  // ---------- demo groups ----------

  // A small seeded random, so the same demo comes out every time for the same day.
  function rng(seed) {
    let t = seed >>> 0;
    return () => {
      t = (t + 0x6d2b79f5) >>> 0;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  const NAMES = [['Sunita', 'सुनीता'], ['Rekha', 'रेखा'], ['Meena', 'मीना'], ['Geeta', 'गीता'], ['Kamla', 'कमला'],
    ['Pushpa', 'पुष्पा'], ['Savitri', 'सावित्री'], ['Anita', 'अनीता'], ['Lakshmi', 'लक्ष्मी'], ['Radha', 'राधा'],
    ['Saroj', 'सरोज'], ['Usha', 'उषा'], ['Kusum', 'कुसुम'], ['Shanti', 'शांति'], ['Rani', 'रानी'], ['Babita', 'बबीता'],
    ['Seema', 'सीमा'], ['Lalita', 'ललिता'], ['Mamta', 'ममता'], ['Asha', 'आशा'], ['Sangeeta', 'संगीता'], ['Kiran', 'किरण'],
    ['Pooja', 'पूजा'], ['Durga', 'दुर्गा'], ['Parvati', 'पार्वती'], ['Sushila', 'सुशीला'], ['Vimla', 'विमला'], ['Shobha', 'शोभा']];

  // Each group's story. attend/save/pay: how likely each member is to come, save and repay.
  // last: the meeting index from which a change starts (attendance falls, repayments stop).
  const STORIES = [
    { id: 'd1', name: 'Laxmi Mahila SHG', hi: 'लक्ष्मी महिला समूह', village: 'Ichhawar', size: 12, months: 6, attend: 0.98, save: 1, pay: 1, lend: 0.9 },
    { id: 'd2', name: 'Saraswati SHG', hi: 'सरस्वती समूह', village: 'Ashta', size: 10, months: 6, attend: 0.92, save: 0.97, pay: 0.95, lend: 0.85 },
    { id: 'd3', name: 'Jai Bhavani SHG', hi: 'जय भवानी समूह', village: 'Budhni', size: 11, months: 6, attend: 0.85, save: 0.85, pay: 0.85, lend: 0.75 },
    { id: 'd4', name: 'Ekta Mahila SHG', hi: 'एकता महिला समूह', village: 'Nasrullaganj', size: 10, months: 6, attend: 0.85, save: 0.9, pay: 0.9, lend: 0.85, stopPay: { from: 2, members: 4 } },
    { id: 'd5', name: 'Pragati SHG', hi: 'प्रगति समूह', village: 'Rehti', size: 10, months: 6, attend: 0.95, save: 1, pay: 1, lend: 0, cash: 24000 },
    { id: 'd6', name: 'Shakti SHG', hi: 'शक्ति समूह', village: 'Shyampur', size: 9, months: 6, attend: 0.8, save: 0.85, pay: 0.8, lend: 0.6, stopAt: 3 },
    { id: 'd7', name: 'Ujala Mahila SHG', hi: 'उजाला महिला समूह', village: 'Bherunda', size: 12, months: 6, attend: 0.92, save: 0.95, pay: 0.9, lend: 0.8, fall: { from: 4, attend: 0.45 } },
    { id: 'd8', name: 'Navjyoti SHG', hi: 'नवज्योति समूह', village: 'Dodi', size: 10, months: 2, attend: 1, save: 1, pay: 1, lend: 0, fresh: true },
    { id: 'd9', name: 'Gayatri SHG', hi: 'गायत्री समूह', village: 'Jawar', size: 10, months: 5, attend: 0.9, save: 0.95, pay: 0.9, lend: 0.8, leaveOpen: true, day: 4 },
  ];
  const DISTRICT = 'Sehore, Madhya Pradesh';

  // Monthly meeting dates, oldest first, ending `endMonthsAgo` months before today.
  function monthDates(today, count, endMonthsAgo, dayOfMonth) {
    const [y, m] = today.split('-').map(Number);
    const out = [];
    for (let k = count - 1 + endMonthsAgo; k >= endMonthsAgo; k--) {
      const d = new Date(Date.UTC(y, m - 1 - k, 1));
      const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      const day = Math.min(dayOfMonth, last);
      const iso = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (iso <= today) out.push(iso);
    }
    return out;
  }

  // P: the parser, L: the ledger. Returns [{ id, name, village, demo: true, state: { group, meeting, history } }].
  function demoGroups(P, L, today) {
    const now = today || L.localDate();
    return STORIES.map((st, gi) => {
      const rand = rng(gi * 7919 + 17);
      const people = NAMES.slice((gi * 5) % NAMES.length).concat(NAMES).slice(0, st.size);
      const members = people.map(([en, hi], k) => ({
        id: `${st.id}m${k + 1}`, name: en, names: { en, hi, mr: hi }, aliases: [], phone: '',
        savings: st.fresh ? 0 : 1200 + Math.round(rand() * 6) * 100, loan: 0,
      }));
      const group = {
        name: st.name, names: { en: st.name, hi: st.hi, mr: st.hi }, village: `${st.village}, ${DISTRICT}`,
        monthlySaving: 100, interestRatePct: 1, meetingFrequency: 'monthly', loanMultiple: 3,
        openingCash: st.cash || (st.fresh ? 0 : Math.round(members.reduce((n, m) => n + m.savings, 0) * (st.lend ? 0.6 : 1))),
        members,
      };
      // The money not in the box is already lent out: give it to a few members as running loans.
      if (st.lend && !st.fresh) {
        let out = members.reduce((n, m) => n + m.savings, 0) - group.openingCash;
        for (let k = 0; k < members.length && out > 0; k += 2) {
          const v = Math.min(out, Math.round((members[k].savings * 2) / 500) * 500);
          members[k].loan = v;
          out -= v;
        }
        group.openingCash += Math.max(0, out);
      }

      const history = [];
      // A meeting left open is the last one, two months back, so it is late enough to need closing.
      const endAgo = st.stopAt || (st.leaveOpen ? 2 : 0);
      const when = monthDates(now, st.months, endAgo, st.day || 10 + gi * 2);
      let meeting = L.nextMeeting();
      when.forEach((date, k) => {
        meeting = L.newMeeting(date);
        meeting.startedAt = date + 'T10:30:00.000Z';
        const say = (text) => { const b = L.applyParsed(group, meeting, text, P.parse(text, group.members)); if (b) b.at = meeting.startedAt; };
        const attend = st.fall && k >= st.fall.from ? st.fall.attend : st.attend;
        const stopping = st.stopPay && k >= st.stopPay.from;
        const debtors = group.members.filter((m) => m.loan > 0).slice(0, st.stopPay ? st.stopPay.members : 0).map((m) => m.id);
        for (const m of group.members) {
          if (rand() > attend) { say(`${m.name} nahi aayi`); continue; }
          if (rand() <= st.save) say(`${m.name} ${group.monthlySaving} bachat`);
          else say(`${m.name} haazir`);
          const row = L.computeState(group, meeting).rows[m.id];
          if (row.loanBefore > 0 && !(stopping && debtors.includes(m.id)) && rand() <= st.pay) {
            const kist = Math.min(row.loanBefore, Math.max(200, Math.round(row.loanBefore / 8 / 100) * 100));
            say(`${m.name} ${kist} kist, ${row.expectedInterest} byaaj`);
          }
        }
        // New loans from the box, within the group's rule, for members without one.
        if (st.lend && rand() < st.lend) {
          const s = L.computeState(group, meeting);
          const free = group.members.filter((m) => s.rows[m.id].loanAfter === 0 && s.rows[m.id].attendance === true);
          const who = free[Math.floor(rand() * free.length)];
          if (who) {
            const limit = L.loanAdvice(group, meeting, history, who.id).limit;
            const amount = Math.floor(Math.min(limit, s.cash * 0.8) / 500) * 500;
            if (amount >= 1000) say(`${who.name} ko ${amount} loan`);
          }
        }
        const leave = st.leaveOpen && k === when.length - 1;
        if (!leave) {
          const rec = L.closeMeeting(group, meeting, history);
          rec.closedAt = date + 'T12:30:00.000Z';
          meeting = L.nextMeeting();
        }
      });
      return { id: st.id, name: st.name, names: group.names, village: group.village, demo: true, state: { group, meeting, history } };
    });
  }

  const api = { grade, alerts, band, demoGroups, WINDOW_DAYS, STORIES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BaithakNgo = api;
})(typeof window !== 'undefined' ? window : globalThis);
