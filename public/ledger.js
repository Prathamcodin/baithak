// Baithak ledger: meeting state, money maths and sanity checks.
// Pure functions with no DOM and no language text: checks return codes that
// i18n.js turns into words in the user's language.
(function (root) {
  'use strict';

  const TYPES = ['saving', 'repay', 'interest', 'loan', 'fine'];
  const rupees = (n) => (Math.round(n) < 0 ? '−' : '') + '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN');

  // Interest is quoted per month. A group that meets every week takes a quarter of the
  // monthly rate at each meeting, every two weeks half, every month all of it.
  const FREQUENCIES = ['weekly', 'fortnightly', 'monthly'];
  const PER_MEETING = { weekly: 0.25, fortnightly: 0.5, monthly: 1 };
  const GAP_DAYS = { weekly: 7, fortnightly: 14, monthly: 30 };
  function interestDue(group, loan) {
    return Math.round((loan * group.interestRatePct * (PER_MEETING[group.meetingFrequency] || 1)) / 100);
  }

  // Today's date in the user's own time zone (toISOString alone is UTC, a day behind in early IST mornings).
  function localDate() {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  const uid = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // A meeting that has started on a date. Every entry is kept under this date.
  function newMeeting(date) {
    return { id: uid('mt'), date: date || localDate(), notes: '', started: true, startedAt: new Date().toISOString(), batches: [] };
  }

  // The next meeting before anyone starts it: its date is chosen when it starts.
  function nextMeeting() {
    return { id: uid('mt'), date: '', notes: '', started: false, startedAt: '', batches: [] };
  }

  // Current state of every member and the group, after all batches so far.
  function computeState(group, meeting) {
    const rows = {};
    for (const m of group.members) {
      rows[m.id] = { id: m.id, attendance: null, saving: 0, repay: 0, interest: 0, loan: 0, fine: 0,
        savingsBefore: m.savings, loanBefore: m.loan, touched: false };
    }
    for (const b of meeting.batches) {
      for (const a of b.attendance) rows[a.memberId].attendance = a.present;
      for (const e of b.entries) {
        const r = rows[e.memberId];
        r[e.type] += e.amount;
        r.touched = true;
        if (r.attendance === null) r.attendance = true;
      }
    }
    // absent = everyone not present (said absent, or never marked); markedAbsent = only those said absent.
    const totals = { saving: 0, repay: 0, interest: 0, loan: 0, fine: 0, present: 0, absent: 0, markedAbsent: 0 };
    let savingsTotal = 0;
    let loansTotal = 0;
    for (const m of group.members) {
      const r = rows[m.id];
      r.savingsAfter = r.savingsBefore + r.saving;
      r.loanAfter = Math.max(0, r.loanBefore - r.repay) + r.loan;
      r.expectedInterest = interestDue(group, r.loanBefore);
      for (const t of TYPES) totals[t] += r[t];
      if (r.attendance === true) totals.present++;
      else totals.absent++;
      if (r.attendance === false) totals.markedAbsent++;
      savingsTotal += r.savingsAfter;
      loansTotal += r.loanAfter;
    }
    const cash = group.openingCash + totals.saving + totals.repay + totals.interest + totals.fine - totals.loan;
    return { rows, totals, cash, savingsTotal, loansTotal };
  }

  // Applies one parsed sentence. Expands "everyone", checks every entry against
  // the state before it, and returns the stored batch with its notes.
  // A note is { level: 'info' | 'warn' | 'ask', code, p: params }.
  function applyParsed(group, meeting, text, parsed) {
    const before = computeState(group, meeting);
    const notes = [];
    const note = (level, code, p) => notes.push({ level, code, p: p || {} });

    // "sab haazir" marks everyone
    // "everyone ... except Sunita": the exceptions get the opposite mark and no share of "everyone" entries
    const except = new Set(parsed.exclude || []);
    const attendance = parsed.attendance.flatMap((a) => (a.memberId === 'ALL'
      ? group.members.map((m) => ({ memberId: m.id, present: except.has(m.id) ? !a.present : a.present }))
      : [a]));
    const entries = [];
    for (const e of parsed.entries) {
      if (e.memberId === 'ALL') {
        const absentNow = new Set(attendance.filter((a) => !a.present).map((a) => a.memberId));
        for (const m of group.members) {
          if (before.rows[m.id].attendance === false || absentNow.has(m.id) || except.has(m.id)) continue;
          entries.push({ memberId: m.id, type: e.type, amount: e.amount });
        }
        note('info', 'all_applied', { type: e.type, v: e.amount });
      } else if (e.withInterest) {
        const r = before.rows[e.memberId];
        const owed = Math.max(0, interestDue(group, r.loanBefore) - r.interest);
        const int = Math.min(owed, e.amount);
        if (int > 0) entries.push({ memberId: e.memberId, type: 'interest', amount: int });
        if (e.amount - int > 0) entries.push({ memberId: e.memberId, type: 'repay', amount: e.amount - int });
        note('info', 'split', { m: e.memberId, v: int, rest: e.amount - int });
      } else {
        entries.push({ memberId: e.memberId, type: e.type, amount: e.amount });
      }
    }
    if (parsed.paise) note('info', 'paise', {});

    for (const f of parsed.fuzzy) note('info', 'fuzzy', { heard: f.heard, m: f.memberId });

    // Running copy so two entries in one sentence are checked against each other.
    const run = {};
    for (const m of group.members) run[m.id] = { ...before.rows[m.id] };
    let cash = before.cash;
    const usedAll = parsed.entries.some((x) => x.memberId === 'ALL');
    const absentIds = new Set([
      ...group.members.filter((m) => before.rows[m.id].attendance === false).map((m) => m.id),
      ...attendance.filter((a) => !a.present).map((a) => a.memberId),
    ]);

    const once = new Set(); // "everyone" entries give one group-level warning, not one per member
    // Money that cannot be booked against anyone is never recorded: a repayment with no loan,
    // the part of a repayment above what is owed, or a loan larger than the cash in hand.
    const kept = [];
    const ordered = [...entries.filter((e) => e.type !== 'loan'), ...entries.filter((e) => e.type === 'loan')];
    for (const e of ordered) {
      const m = e.memberId;
      const r = run[m];
      const due = Math.max(0, r.loanBefore - r.repay);
      if (absentIds.has(m) && !usedAll) note('warn', 'absent_entry', { m, type: e.type });
      if (e.type === 'saving') {
        if (r.saving > 0) {
          if (!usedAll) note('warn', 'saving_dup', { m, v: e.amount });
          else if (!once.has('dup')) { once.add('dup'); note('warn', 'all_dup', { v: e.amount }); }
        }
        if (e.amount !== group.monthlySaving) {
          if (!usedAll) note('warn', 'saving_diff', { m, v: e.amount, fixed: group.monthlySaving });
          else if (!once.has('diff')) { once.add('diff'); note('warn', 'all_diff', { v: e.amount, fixed: group.monthlySaving }); }
        }
      }
      if (e.type === 'repay') {
        if (due === 0) { note('warn', 'repay_noloan', { m, v: e.amount }); continue; }
        if (e.amount > due) { note('warn', 'repay_over', { m, v: e.amount, due }); e.amount = due; }
      }
      if (e.type === 'interest') {
        const expected = interestDue(group, r.loanBefore);
        if (r.loanBefore === 0) { note('warn', 'interest_noloan', { m, v: e.amount }); continue; }
        else if (e.amount !== expected) note('warn', 'interest_mismatch', { m, v: e.amount, expected });
      }
      if (e.type === 'loan') {
        if (e.amount > cash) { note('warn', 'loan_cash', { m, v: e.amount, cash: Math.round(cash) }); continue; }
        if (due > 0) note('info', 'loan_existing', { m, due });
      }
      r[e.type] += e.amount;
      cash += e.type === 'loan' ? -e.amount : e.amount;
      kept.push(e);
    }

    for (const issue of parsed.issues) {
      const m = issue.memberId && issue.memberId !== 'ALL' ? issue.memberId : null;
      if (issue.kind === 'no_type') note('ask', m ? 'ask_type_m' : 'ask_type', { m, v: issue.amount });
      if (issue.kind === 'no_name') note('ask', 'ask_name', {});
      if (issue.kind === 'no_amount') note('ask', 'ask_amount', { type: issue.type });
      if (issue.kind === 'ambiguous') note('ask', 'ask_which', { names: issue.ids.map((id) => (group.members.find((x) => x.id === id) || {}).name).join(' / ') });
      if (issue.kind === 'negated') note('ask', 'negated', {});
      if (issue.kind === 'negative') note('ask', 'negative', {});
      if (issue.kind === 'ask_alone') note('ask', 'ask_alone', { m });
      if (issue.kind === 'name_unused') note('ask', 'name_unused', { m });
    }

    if (!kept.length && !attendance.length && !notes.some((n) => n.level === 'ask' || n.level === 'warn')) note('ask', 'not_understood', {});

    const batch = { id: uid('b'), text, entries: kept, attendance, notes, at: new Date().toISOString() };
    if (kept.length || attendance.length) meeting.batches.push(batch);
    return batch;
  }

  // Members with a warning anywhere in this meeting. Removing the sentence clears its warning.
  function flaggedMembers(meeting, extra) {
    const ids = new Set();
    for (const b of meeting.batches.concat(extra || [])) for (const n of b.notes) if (n.level === 'warn' && n.p && n.p.m) ids.add(n.p.m);
    return ids;
  }

  // Removes one sentence (and everything it recorded) from the meeting.
  function removeBatch(meeting, batchId) {
    const i = meeting.batches.findIndex((b) => b.id === batchId);
    return i === -1 ? null : meeting.batches.splice(i, 1)[0];
  }

  // Removes a member's latest entry of one type, e.g. a saving tapped by mistake.
  function removeEntry(meeting, memberId, type) {
    for (let i = meeting.batches.length - 1; i >= 0; i--) {
      const b = meeting.batches[i];
      const j = b.entries.map((e) => e.memberId === memberId && e.type === type).lastIndexOf(true);
      if (j === -1) continue;
      const [removed] = b.entries.splice(j, 1);
      if (!b.entries.length && !b.attendance.length) meeting.batches.splice(i, 1);
      return removed;
    }
    return null;
  }

  // Ends the meeting: carries balances forward and keeps the full record:
  // its date and notes, every sentence said, and each member's line (the register).
  function closeMeeting(group, meeting, history) {
    const s = computeState(group, meeting);
    const members = group.members.map((m) => {
      const r = s.rows[m.id];
      return { id: m.id, name: m.name, present: r.attendance, saving: r.saving, repay: r.repay, interest: r.interest,
        loan: r.loan, fine: r.fine, savingsAfter: r.savingsAfter, loanAfter: r.loanAfter };
    });
    for (const m of group.members) {
      m.savings = s.rows[m.id].savingsAfter;
      m.loan = s.rows[m.id].loanAfter;
    }
    const record = {
      id: meeting.id || uid('mt'),
      date: meeting.date || localDate(),
      notes: meeting.notes || '',
      closedAt: new Date().toISOString(),
      totals: s.totals,
      openingCash: group.openingCash,
      closingCash: s.cash,
      savingsTotal: s.savingsTotal,
      loansTotal: s.loansTotal,
      batches: JSON.parse(JSON.stringify(meeting.batches)),
      members,
    };
    group.openingCash = s.cash;
    history.unshift(record);
    return record;
  }

  // Each member's line in a closed meeting. Meetings saved by older versions
  // only kept their entries, so attendance there is known only for members with an entry.
  function recordRows(record) {
    const rows = {};
    if (Array.isArray(record.members) && record.members.length) {
      for (const r of record.members) rows[r.id] = r;
      return rows;
    }
    const flat = record.entries || (record.batches || []).flatMap((b) => b.entries);
    for (const e of flat) {
      const r = rows[e.memberId] || (rows[e.memberId] = { id: e.memberId, present: true, saving: 0, repay: 0, interest: 0, loan: 0, fine: 0 });
      r[e.type] += e.amount;
    }
    for (const b of record.batches || []) {
      for (const a of b.attendance) {
        const r = rows[a.memberId] || (rows[a.memberId] = { id: a.memberId, present: a.present, saving: 0, repay: 0, interest: 0, loan: 0, fine: 0 });
        r.present = a.present;
      }
    }
    return rows;
  }

  // One cell of the register: saved (a tick), came without saving, absent, not marked,
  // or empty when the member was not in the group yet.
  function cellOf(row) {
    if (!row) return { state: 'none', saving: 0 };
    if (row.saving > 0) return { state: 'saved', saving: row.saving };
    if (row.present === false) return { state: 'absent', saving: 0 };
    if (row.present === true) return { state: 'came', saving: 0 };
    return { state: 'unmarked', saving: 0 };
  }

  // The savings register: members down the side, meeting dates across (oldest first),
  // ending with the open meeting (or today, if the next meeting has not started).
  function registerData(group, meeting, history, limit) {
    const closed = history.slice(0, limit || 24).reverse().sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const live = computeState(group, meeting);
    const columns = closed.map((h) => ({ id: h.id, date: h.date, live: false, notes: h.notes || '', rows: recordRows(h) }));
    const liveRows = {};
    for (const m of group.members) {
      const r = live.rows[m.id];
      liveRows[m.id] = { present: r.attendance, saving: r.saving };
    }
    columns.push({ id: meeting.id, date: meeting.started ? meeting.date : localDate(), live: true, started: Boolean(meeting.started), notes: meeting.notes || '', rows: liveRows });
    const rows = group.members.map((m) => {
      const cells = columns.map((c) => cellOf(c.rows[m.id]));
      const counted = cells.filter((c, i) => c.state !== 'none' && !(columns[i].live && !columns[i].started));
      return { id: m.id, cells, saved: counted.filter((c) => c.state === 'saved').length, of: counted.length, total: cells.reduce((n, c) => n + c.saving, 0) };
    });
    const footer = columns.map((c, i) => ({
      saved: rows.filter((r) => r.cells[i].state === 'saved').length,
      came: rows.filter((r) => ['saved', 'came'].includes(r.cells[i].state)).length,
      amount: rows.reduce((n, r) => n + r.cells[i].saving, 0),
    }));
    return { columns: columns.map(({ rows: _r, ...c }) => c), rows, footer };
  }

  // The five rules (Panchasutra) that banks and NRLM look at for a self-help group, checked from
  // the group's own records. Each is 'ok', 'warn', or 'wait' (not enough meetings yet to tell).
  function groupHealth(group, meeting, history, today) {
    const now = today || localDate();
    const late = Math.round((GAP_DAYS[group.meetingFrequency] || 30) * 1.5); // weekly 11 days, monthly 45
    const days = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
    const recent = history.slice(0, 6);
    const items = [];

    // 1. Regular meetings: no long gap between meetings, and the next one is not overdue.
    const dates = recent.map((h) => h.date).filter(Boolean).sort();
    if (dates.length < 2) items.push({ key: 'meetings', state: 'wait', p: {} });
    else {
      const gaps = dates.slice(1).map((d, i) => days(dates[i], d));
      gaps.push(days(dates[dates.length - 1], meeting.started && meeting.date ? meeting.date : now));
      const onTime = gaps.filter((g) => g <= late).length;
      items.push({ key: 'meetings', state: onTime === gaps.length ? 'ok' : 'warn', p: { n: onTime, t: gaps.length } });
    }

    // 2. Regular savings: how many of the members saved at each recent meeting.
    if (!recent.length) items.push({ key: 'savings', state: 'wait', p: {} });
    else {
      let saved = 0;
      let total = 0;
      for (const h of recent) {
        const rows = recordRows(h);
        const ids = h.members && h.members.length ? h.members.map((r) => r.id) : group.members.map((m) => m.id);
        total += ids.length;
        saved += ids.filter((id) => rows[id] && rows[id].saving > 0).length;
      }
      const pct = total ? Math.round((saved / total) * 100) : 0;
      items.push({ key: 'savings', state: pct >= 80 ? 'ok' : 'warn', p: { pct, t: recent.length } });
    }

    // 3. Internal lending: the group's savings go out as loans instead of lying idle.
    const s = computeState(group, meeting);
    const borrowers = group.members.filter((m) => s.rows[m.id].loanAfter > 0).length;
    if (s.loansTotal > 0) items.push({ key: 'lending', state: 'ok', p: { v: s.loansTotal, n: borrowers } });
    else if (s.cash > 0) items.push({ key: 'lending', state: 'warn', p: { v: s.cash } });
    else items.push({ key: 'lending', state: 'wait', p: {} });

    // 4. Repayment on time: members who had a loan paid something (repayment or interest) at the meeting.
    let due = 0;
    let paid = 0;
    for (const h of recent) {
      for (const r of h.members || []) {
        if ((r.loanAfter || 0) - (r.loan || 0) + (r.repay || 0) <= 0) continue; // no loan before that meeting
        due++;
        if (r.repay > 0 || r.interest > 0) paid++;
      }
    }
    if (!due) items.push({ key: 'repay', state: 'wait', p: {} });
    else items.push({ key: 'repay', state: paid / due >= 0.8 ? 'ok' : 'warn', p: { n: paid, t: due } });

    // 5. Books up to date: meetings are closed into the books, none left hanging open.
    if (meeting.started && meeting.date && days(meeting.date, now) > late) items.push({ key: 'books', state: 'warn', p: { date: meeting.date } });
    else if (!history.length) items.push({ key: 'books', state: 'wait', p: {} });
    else items.push({ key: 'books', state: 'ok', p: { date: history[0].date } });

    return { score: items.filter((x) => x.state === 'ok').length, total: items.length, items };
  }

  const copy = (o) => JSON.parse(JSON.stringify(o));

  // Two devices changed the ledger at the same time. With the same closed meetings on both, every
  // sentence and member from both is kept (minus anything removed on either). Otherwise the device that
  // closed more meetings wins whole, because balances carry forward from each closed meeting.
  function mergeLedgers(mine, theirs) {
    const closedIds = (st) => st.history.map((h) => h.id).join();
    if (closedIds(mine) !== closedIds(theirs)) return mine.history.length >= theirs.history.length ? mine : theirs;
    const newer = (mine.updatedAt || 0) >= (theirs.updatedAt || 0) ? mine : theirs;
    const older = newer === mine ? theirs : mine;
    const out = copy(newer);
    const gone = {
      batches: new Set([...mine.removed.batches, ...theirs.removed.batches]),
      members: new Set([...mine.removed.members, ...theirs.removed.members]),
    };
    out.removed = { batches: [...gone.batches].slice(-2000), members: [...gone.members].slice(-2000) };
    const known = new Set(out.group.members.map((m) => m.id));
    for (const m of older.group.members) if (!known.has(m.id)) out.group.members.push(copy(m));
    out.group.members = out.group.members.filter((m) => !gone.members.has(m.id));
    const live = new Set(out.group.members.map((m) => m.id));
    const mt = out.meeting;
    const om = older.meeting;
    if (mt.id === om.id) {
      if (!mt.started && om.started) Object.assign(mt, { started: true, date: om.date, startedAt: om.startedAt });
      if (!mt.notes && om.notes) mt.notes = om.notes;
      const have = new Set(mt.batches.map((b) => b.id));
      for (const b of om.batches) if (!have.has(b.id)) mt.batches.push(copy(b));
    }
    mt.batches = mt.batches
      .filter((b) => !gone.batches.has(b.id))
      .map((b) => ({ ...b, entries: b.entries.filter((e) => live.has(e.memberId)), attendance: b.attendance.filter((a) => live.has(a.memberId)) }))
      .filter((b) => b.entries.length || b.attendance.length)
      .sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
    const shown = new Set(out.feed.map((f) => f.batchId).filter(Boolean));
    const inMeeting = new Set(mt.batches.map((b) => b.id));
    out.feed = out.feed.concat(older.feed.filter((f) => f.batchId && !shown.has(f.batchId) && inMeeting.has(f.batchId)));
    out.updatedAt = Date.now();
    return out;
  }

  const api = { TYPES, rupees, localDate, newMeeting, nextMeeting, computeState, applyParsed, flaggedMembers, removeBatch, removeEntry,
    closeMeeting, recordRows, registerData, mergeLedgers, groupHealth, interestDue, FREQUENCIES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BaithakLedger = api;
})(typeof window !== 'undefined' ? window : globalThis);
