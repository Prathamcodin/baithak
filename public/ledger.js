// Baithak ledger: meeting state, money maths and sanity checks.
// Pure functions with no DOM and no language text: checks return codes that
// i18n.js turns into words in the user's language.
(function (root) {
  'use strict';

  // withdraw: a member takes part of her savings back out of the group (a payout).
  const TYPES = ['saving', 'repay', 'interest', 'loan', 'fine', 'withdraw'];
  const OUT = new Set(['loan', 'withdraw']); // money that leaves the group's cash
  // The group's own loans and grants, kept apart from members' loans. bank: the bank loan; cif: the
  // Community Investment Fund loan from the village organisation; rf: the revolving fund, a grant never repaid.
  // in: money the group received; repay and interest: money the group paid back.
  const FUND_SOURCES = ['bank', 'cif', 'rf'];
  const FUND_KINDS = ['in', 'repay', 'interest'];
  // The group's own savings-bank account, kept apart from its loans: 'sb'. Money moves between the cash box and
  // the account ("5000 bank mein jama": deposit; "bank se 3000 nikale": withdraw), and the passbook balance read
  // out in the meeting ("bank balance 42000": balance) is checked against the books and then taken as the balance.
  // UPI payments also go through this account. Its balance is group.funds.sb, missing until the group says it.
  const ACCOUNT = 'sb';
  const ACCOUNT_KINDS = ['deposit', 'withdraw', 'balance'];
  const MAX_ENTRY = 10000000; // ₹1 crore: more than any one entry of a self-help group, so it was misheard
  const L_TYPES_IN = (r) => TYPES.some((t) => r[t] > 0); // a member with any money entry at this meeting
  const rupees = (n) => (Math.round(n) < 0 ? '−' : '') + '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN');

  // Interest is quoted per month. A group that meets every week takes a quarter of the
  // monthly rate at each meeting, every two weeks half, every month all of it, and a group
  // that meets every three months (many do) three months' interest.
  const FREQUENCIES = ['weekly', 'fortnightly', 'monthly', 'quarterly'];
  const PER_MEETING = { weekly: 0.25, fortnightly: 0.5, monthly: 1, quarterly: 3 };
  const GAP_DAYS = { weekly: 7, fortnightly: 14, monthly: 30, quarterly: 91 };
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

  // What the group owes each source (rf: what it has received) before and after these sentences.
  function fundState(group, batches) {
    const owed = (group && group.funds) || {};
    const out = {};
    for (const src of FUND_SOURCES) out[src] = { before: Math.max(0, Number(owed[src]) || 0), in: 0, repay: 0, interest: 0 };
    for (const b of batches) {
      for (const f of b.funds || []) if (out[f.source] && FUND_KINDS.includes(f.kind)) out[f.source][f.kind] += f.amount;
    }
    for (const src of FUND_SOURCES) {
      const f = out[src];
      f.after = src === 'rf' ? f.before + f.in : Math.max(0, f.before + f.in - f.repay);
      // More repaid than was owed: only possible when two phones' entries are merged. Shown, and closing waits.
      if (src !== 'rf' && f.repay - f.before - f.in > 0.5) f.over = f.repay - f.before - f.in;
    }
    return out;
  }

  // The group's bank account through these sentences, in order: UPI payments, deposits from the box, withdrawals
  // to the box, and the passbook balance said aloud (checked, then taken as the balance). known: the balance is
  // known (set before, or said at this meeting); until then only the moves are counted.
  function bankState(group, batches) {
    const set = group && group.funds && Number.isFinite(group.funds[ACCOUNT]) ? Math.max(0, group.funds[ACCOUNT]) : null;
    const out = { known: set !== null, before: set, deposit: 0, withdraw: 0, upi: 0, after: set, checks: [] };
    let run = set === null ? 0 : set;
    for (const b of batches || []) {
      if (b.mode === 'upi') {
        for (const e of b.entries || []) if (TYPES.includes(e.type)) { const v = OUT.has(e.type) ? -e.amount : e.amount; out.upi += v; run += v; }
      }
      for (const f of b.funds || []) {
        if (f.source !== ACCOUNT) continue;
        if (f.kind === 'deposit') { out.deposit += f.amount; run += f.amount; }
        if (f.kind === 'withdraw') { out.withdraw += f.amount; run -= f.amount; }
        if (f.kind === 'balance') {
          out.checks.push({ said: f.amount, books: out.known ? Math.round(run) : null, diff: out.known ? Math.round(f.amount - run) : null });
          run = f.amount;
          out.known = true;
        }
      }
    }
    out.after = out.known ? Math.round(run) : null;
    return out;
  }

  // Current state of every member and the group, after all batches so far.
  function computeState(group, meeting) {
    const rows = {};
    for (const m of group.members) {
      rows[m.id] = { id: m.id, attendance: null, saving: 0, repay: 0, interest: 0, loan: 0, fine: 0, withdraw: 0,
        savingsBefore: m.savings, loanBefore: m.loan, touched: false };
    }
    // Lines for a member who is no longer in the group are skipped: they used to crash every page.
    for (const b of meeting.batches) {
      for (const a of b.attendance) if (rows[a.memberId]) rows[a.memberId].attendance = a.present;
      for (const e of b.entries) {
        const r = rows[e.memberId];
        if (!r || !TYPES.includes(e.type)) continue;
        r[e.type] += e.amount;
        r.touched = true;
        if (r.attendance === null) r.attendance = true;
      }
    }
    // absent = everyone not present (said absent, or never marked); markedAbsent = only those said absent.
    const totals = { saving: 0, repay: 0, interest: 0, loan: 0, fine: 0, withdraw: 0, present: 0, absent: 0, markedAbsent: 0 };
    let savingsTotal = 0;
    let loansTotal = 0;
    for (const m of group.members) {
      const r = rows[m.id];
      r.savingsAfter = r.savingsBefore + r.saving - r.withdraw;
      r.loanAfter = Math.max(0, r.loanBefore - r.repay) + r.loan;
      r.expectedInterest = interestDue(group, r.loanBefore);
      for (const t of TYPES) totals[t] += r[t];
      if (r.attendance === true) totals.present++;
      else totals.absent++;
      if (r.attendance === false) totals.markedAbsent++;
      savingsTotal += r.savingsAfter;
      loansTotal += r.loanAfter;
    }
    const funds = fundState(group, meeting.batches);
    let fundNet = 0;
    for (const f of Object.values(funds)) fundNet += f.in - f.repay - f.interest;
    const bank = bankState(group, meeting.batches);
    fundNet += bank.withdraw - bank.deposit; // money taken to the bank leaves the box; money brought back comes in
    const cash = group.openingCash + totals.saving + totals.repay + totals.interest + totals.fine - totals.loan - totals.withdraw + fundNet;
    // Money that moved by UPI at this meeting went through the group's bank account, so the cash box will not have it.
    let upiNet = 0;
    for (const b of meeting.batches) {
      if (b.mode !== 'upi') continue;
      for (const e of b.entries) if (rows[e.memberId] && TYPES.includes(e.type)) upiNet += OUT.has(e.type) ? -e.amount : e.amount;
    }
    // box: what the cash box should hold right now (cash minus the money that moved through the bank by UPI)
    return { rows, totals, cash, savingsTotal, loansTotal, funds, upiNet, box: cash - upiNet, bank };
  }

  // The cash box is counted at the end of a meeting. Returns how far the count is from the books and
  // the entries that would explain it, at most three: an entry written but not paid (or a loan or
  // payout written but not given), an entry written twice, a zero too many or too few, or a fixed
  // saving paid but never said. A cause is a note: { code, p }.
  const CASH_IN = ['saving', 'repay', 'interest', 'fine'];
  // The count at closing is of this meeting's cash: what came in in cash, less what was paid out (most groups
  // count the day's collection; the older cash is in the bank or kept apart). Counting the whole box still
  // works: the count is checked against whichever of the two it is nearer, so the whole box never reads as
  // "₹4,200 short" and today's cash never as "₹4,200 extra". When more went out today than came in, only the
  // whole box makes sense. basis: 'meeting' or 'box'.
  function cashCheck(group, meeting, counted) {
    const s = computeState(group, meeting);
    const box = Math.round(s.cash - s.upiNet); // UPI payments are in the bank, not the box
    const opening = Math.round(group.openingCash || 0);
    const today = box - opening;
    const c = Math.round(counted);
    const basis = today > 0 && Math.abs(c - today) < Math.abs(c - box) ? 'meeting' : 'box';
    const expected = basis === 'meeting' ? today : box;
    const diff = c - expected; // above 0: more cash than the books say
    const causes = [];
    const out = { expected, counted: c, diff, causes, upi: Math.round(s.upiNet), basis, box, today, opening };
    if (!diff) return out;
    const seen = new Set();
    const add = (code, p) => {
      const key = code + JSON.stringify(p);
      if (causes.length < 3 && !seen.has(key)) { seen.add(key); causes.push({ level: 'ask', code, p }); }
    };
    const entries = [];
    for (const b of meeting.batches) if (b.mode !== 'upi') for (const e of b.entries) entries.push(e);
    const times = new Map();
    for (const e of entries) { const k = `${e.memberId}|${e.type}|${e.amount}`; times.set(k, (times.get(k) || 0) + 1); }
    for (const e of entries) {
      const sign = CASH_IN.includes(e.type) ? 1 : -1; // what the entry does to the cash in the books
      const p = { m: e.memberId, type: e.type, v: e.amount };
      // the books are right if this entry goes, or becomes a tenth, or ten times as much
      if (-sign * e.amount === diff) add(times.get(`${e.memberId}|${e.type}|${e.amount}`) > 1 ? 'cash_twice' : sign > 0 ? 'cash_not_paid' : 'cash_not_given', p);
      if (e.amount >= 100 && e.amount % 10 === 0 && -sign * (e.amount * 9) / 10 === diff) add('cash_zero', { ...p, real: e.amount / 10 });
      if (sign * e.amount * 9 === diff) add('cash_zero', { ...p, real: e.amount * 10 });
    }
    // One member's sentence that became several entries ("Rekha ne 560 diye": ₹60 interest and ₹500
    // repayment) and was not paid at all: no single entry matches, the whole sentence does.
    for (const b of meeting.batches) {
      if (b.entries.length < 2 || new Set(b.entries.map((e) => e.memberId)).size !== 1) continue;
      const net = b.entries.reduce((n, e) => n + (CASH_IN.includes(e.type) ? e.amount : -e.amount), 0);
      if (net && -net === diff) add('cash_sentence', { m: b.entries[0].memberId, v: Math.abs(net), text: String(b.text || '').slice(0, 80) });
    }
    // Money written as taken to the bank but still in the box (or written as brought back but never come)
    for (const b of meeting.batches) {
      for (const f of b.funds || []) {
        if (f.source !== ACCOUNT) continue;
        if (f.kind === 'deposit' && diff === f.amount) add('cash_bank_dep', { v: f.amount });
        if (f.kind === 'withdraw' && diff === -f.amount) add('cash_bank_wd', { v: f.amount });
      }
    }
    if (diff > 0 && diff === group.monthlySaving) {
      for (const m of group.members) {
        const r = s.rows[m.id];
        if (r.attendance !== false && r.saving === 0) add('cash_unsaid', { m: m.id, v: diff });
      }
    }
    return out;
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
        // Without a loan there is nothing to split: the repayment check below explains why nothing was recorded.
        if (r.loanBefore > 0) note('info', int > 0 ? 'split' : 'split_paid', { m: e.memberId, v: int, rest: e.amount - int });
      } else {
        entries.push({ memberId: e.memberId, type: e.type, amount: e.amount });
      }
    }
    if (parsed.paise) note('info', 'paise', {});

    // A name that only sounded close ("Kamala" for Kamla) is noted; money going out on such a guess is not recorded.
    const guessed = new Map(parsed.fuzzy.map((f) => [f.memberId, f.heard]));
    const blocked = new Set();

    // Running copy so two entries in one sentence are checked against each other.
    const run = {};
    for (const m of group.members) run[m.id] = { ...before.rows[m.id] };
    // Cash going out is checked against the box. Money paid out by UPI leaves the group's bank account,
    // which Baithak does not track, so it is not checked against the box and does not move it.
    const byUpi = parsed.mode === 'upi';
    let cash = before.box;
    const usedAll = parsed.entries.some((x) => x.memberId === 'ALL');
    const absentIds = new Set([
      ...group.members.filter((m) => before.rows[m.id].attendance === false).map((m) => m.id),
      ...attendance.filter((a) => !a.present).map((a) => a.memberId),
    ]);

    // "Rekha 60 byaaj 60 byaaj": the same entry twice in one sentence is a repeat, so it is recorded once.
    const said = new Set();
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const key = `${e.memberId}|${e.type}|${e.amount}`;
      if (!said.has(key)) { said.add(key); continue; }
      note('info', 'said_twice', { m: e.memberId, type: e.type, v: e.amount });
      entries.splice(i--, 1);
    }

    const once = new Set(); // "everyone" entries give one group-level warning, not one per member
    // Money that cannot be booked against anyone is never recorded: a repayment with no loan,
    // the part of a repayment above what is owed, or a loan larger than the cash in hand.
    const kept = [];
    // Money coming in is counted first, so a saving said after a loan still pays for it.
    // A loan given at this meeting, earlier or in this same sentence ("Meena 2000 loan 500 kist")
    const newLoan = (m) => run[m].loan > 0 || entries.some((x) => x.memberId === m && x.type === 'loan');
    const ordered = [...entries.filter((e) => !OUT.has(e.type)), ...entries.filter((e) => e.type === 'withdraw'), ...entries.filter((e) => e.type === 'loan')];
    for (const e of ordered) {
      const m = e.memberId;
      const r = run[m];
      if (e.amount > MAX_ENTRY) { note('warn', 'too_big', { m, v: e.amount }); continue; }
      // "Meena 2 loan": speech often drops the "hazaar". A loan, repayment or withdrawal under ₹50 is kept
      // (it is what was said) but read back with the amount it probably was, so it can be said again.
      if ((e.type === 'loan' || e.type === 'repay' || e.type === 'withdraw') && e.amount > 0 && e.amount < 50) {
        note('warn', 'tiny_amount', { m, type: e.type, v: e.amount, real: e.amount * 1000 });
      }
      if (OUT.has(e.type) && guessed.has(m)) { blocked.add(m); note('ask', 'fuzzy_out', { m, heard: guessed.get(m), type: e.type, v: e.amount }); continue; }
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
        // A loan given at this meeting is repaid from the next one, so say that instead of "no loan".
        if (due === 0) { note('warn', newLoan(m) ? 'repay_newloan' : r.loanBefore > 0 ? 'repay_done' : 'repay_noloan', { m, v: e.amount }); continue; }
        if (e.amount > due) { note('warn', 'repay_over', { m, v: e.amount, due }); e.amount = due; }
      }
      if (e.type === 'interest') {
        const expected = interestDue(group, r.loanBefore);
        if (r.loanBefore === 0) { note('warn', newLoan(m) ? 'interest_newloan' : 'interest_noloan', { m, v: e.amount }); continue; }
        // Interest already taken at this meeting: still recorded (it may be for a missed meeting), but flagged.
        if (r.interest > 0) note('warn', 'interest_dup', { m, v: e.amount, paid: r.interest });
        else if (e.amount !== expected) note('warn', 'interest_mismatch', { m, v: e.amount, expected });
      }
      if (e.type === 'loan') {
        if (!byUpi && e.amount > cash) { note('warn', 'loan_cash', { m, v: e.amount, cash: Math.round(cash) }); continue; }
        if (due > 0) note('info', 'loan_existing', { m, due });
      }
      if (e.type === 'withdraw') {
        const has = r.savingsBefore + r.saving - r.withdraw;
        if (e.amount > has) { note('warn', 'withdraw_over', { m, v: e.amount, saved: Math.round(has) }); continue; }
        if (!byUpi && e.amount > cash) { note('warn', 'withdraw_cash', { m, v: e.amount, cash: Math.round(cash) }); continue; }
        if (due > 0) note('warn', 'withdraw_loan', { m, due });
      }
      r[e.type] += e.amount;
      if (!byUpi) cash += OUT.has(e.type) ? -e.amount : e.amount;
      kept.push(e);
    }

    for (const [m, heard] of guessed) if (!blocked.has(m)) note('info', 'fuzzy', { heard, m });

    // The group's own money: what it received is counted first, so a loan received pays for a repayment said with it.
    const keptFunds = [];
    const fundRun = fundState(group, meeting.batches);
    const saidFunds = parsed.funds || [];
    // The bank account: a withdrawal brings cash in first, then a deposit takes it out of the box.
    const acct = bankState(group, meeting.batches);
    let acctRun = acct.known ? acct.after : null;
    const acctOrder = ['withdraw', 'deposit', 'balance'];
    for (const f of saidFunds.filter((x) => x.source === ACCOUNT && ACCOUNT_KINDS.includes(x.kind)).sort((a, b) => acctOrder.indexOf(a.kind) - acctOrder.indexOf(b.kind))) {
      const p = { v: f.amount };
      if (!(f.amount > 0)) continue;
      if (f.amount > MAX_ENTRY) { note('warn', 'too_big_fund', { src: 'sb', kind: f.kind, v: f.amount }); continue; }
      if (f.kind === 'deposit') {
        if (f.amount > cash) { note('warn', 'bank_dep_cash', { v: f.amount, cash: Math.round(cash) }); continue; }
        cash -= f.amount;
        if (acctRun !== null) acctRun += f.amount;
        note('info', acctRun === null ? 'bank_dep' : 'bank_dep_bal', { ...p, bal: acctRun });
      } else if (f.kind === 'withdraw') {
        if (acctRun !== null && f.amount > acctRun) { note('warn', 'bank_wd_over', { v: f.amount, bal: acctRun }); continue; }
        cash += f.amount;
        if (acctRun !== null) acctRun -= f.amount;
        note('info', acctRun === null ? 'bank_wd' : 'bank_wd_bal', { ...p, bal: acctRun });
      } else {
        if (acctRun === null) note('info', 'bank_set', p);
        else if (Math.round(f.amount - acctRun) === 0) note('ok', 'bank_match', p);
        else note('warn', f.amount > acctRun ? 'bank_more' : 'bank_less', { v: f.amount, books: acctRun, gap: Math.abs(Math.round(f.amount - acctRun)) });
        acctRun = f.amount;
      }
      keptFunds.push({ source: ACCOUNT, kind: f.kind, amount: f.amount });
    }
    for (const f of [...saidFunds.filter((x) => x.kind === 'in'), ...saidFunds.filter((x) => x.kind !== 'in')]) {
      const src = f.source;
      if (src === ACCOUNT) continue;
      const r = fundRun[src];
      const p = { src, kind: f.kind, v: f.amount };
      if (!r || !FUND_KINDS.includes(f.kind)) continue;
      if (f.amount > MAX_ENTRY) { note('warn', 'too_big_fund', p); continue; }
      let amount = f.amount;
      if (f.kind !== 'in') {
        if (src === 'rf') { note('ask', 'fund_rf', p); continue; }
        const owed = Math.max(0, r.before + r.in - r.repay);
        if (owed === 0) { note('ask', 'fund_none', p); continue; }
        if (f.kind === 'repay' && amount > owed) { note('warn', 'fund_over', { ...p, due: owed }); amount = owed; }
        if (amount > cash) { note('warn', 'fund_cash', { ...p, v: amount, cash: Math.round(cash) }); continue; }
        cash -= amount;
      } else cash += amount;
      r[f.kind] += amount;
      keptFunds.push({ source: src, kind: f.kind, amount });
    }

    // "Anu absent" after Anu's saving was recorded at an earlier sentence: both cannot be right.
    // (Money said in the same sentence as the absence is already flagged as absent_entry.)
    for (const a of parsed.attendance) {
      if (a.memberId === 'ALL' || a.present) continue;
      const r = before.rows[a.memberId];
      if (r && L_TYPES_IN(r)) note('warn', 'absent_has_entry', { m: a.memberId });
    }

    for (const issue of parsed.issues) {
      const m = issue.memberId && issue.memberId !== 'ALL' ? issue.memberId : null;
      if (issue.kind === 'no_type') note('ask', m ? 'ask_type_m' : 'ask_type', { m, v: issue.amount });
      if (issue.kind === 'no_name') note('ask', 'ask_name', {});
      if (issue.kind === 'no_amount') note('ask', 'ask_amount', { type: issue.type });
      if (issue.kind === 'unclear_amount') note('ask', 'unclear_amount', { raw: String(issue.raw || '').slice(0, 60) });
      if (issue.kind === 'ambiguous') note('ask', issue.adjacent ? 'ask_two_names' : 'ask_which', { names: issue.ids.map((id) => (group.members.find((x) => x.id === id) || {}).name).join(' / ') });
      if (issue.kind === 'negated') note('ask', 'negated', {});
      if (issue.kind === 'upi_mixed') note('ask', 'upi_mixed', {});
      if (issue.kind === 'negative') note('ask', 'negative', {});
      if (issue.kind === 'ask_alone') note('ask', 'ask_alone', { m });
      if (issue.kind === 'not_now') note('ask', 'not_now', {}); // a question or a plan, not money given today
      if (issue.kind === 'name_unused') note('ask', 'name_unused', { m });
      if (issue.kind === 'fund_no_kind') note('ask', 'fund_no_kind', { src: issue.source, v: issue.amount });
      if (issue.kind === 'fund_mixed') note('ask', 'fund_mixed', { src: issue.source });
      if (issue.kind === 'multi_out') note('ask', 'multi_out', { names: (issue.ids[0] === 'ALL' ? group.members.map((m) => m.id) : issue.ids).map((id) => (group.members.find((x) => x.id === id) || {}).name).join(', '), type: issue.type, v: issue.amount });
    }

    if (!kept.length && !attendance.length && !keptFunds.length && !notes.some((n) => n.level === 'ask' || n.level === 'warn')) note('ask', 'not_understood', {});

    const batch = { id: uid('b'), text, entries: kept, attendance, notes, at: new Date().toISOString() };
    if (keptFunds.length) batch.funds = keptFunds; // only when there is some, so batches without it keep their old shape
    if (parsed.mode === 'upi' && kept.length) batch.mode = 'upi'; // paid by UPI: in the group's bank account, not the box
    if (kept.length || attendance.length || keptFunds.length) meeting.batches.push(batch);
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

  // Would this change leave the books impossible? Removing a saving that a later withdrawal used,
  // or a repayment whose cash a later loan was paid from, makes savings or cash go below zero.
  function removalBreaks(group, meeting, change) {
    // the box, not cash plus UPI money: a UPI saving must not hide a shortage in the box (Aditya's #8)
    const sound = (s) => (s.box !== undefined ? s.box : s.cash) >= -0.5 && group.members.every((m) => s.rows[m.id].savingsAfter >= -0.5 && s.rows[m.id].loanAfter >= -0.5)
      && FUND_SOURCES.every((src) => { // never repay more than was owed, nor pay interest on nothing owed
        const f = s.funds[src];
        return src === 'rf' || (!f.over && !(f.interest > 0 && f.before + f.in <= 0));
      });
    const trial = JSON.parse(JSON.stringify(meeting));
    change(trial);
    return sound(computeState(group, meeting)) && !sound(computeState(group, trial));
  }

  // Removes a member's latest entry of one type, e.g. a saving tapped by mistake.
  function removeEntry(meeting, memberId, type) {
    for (let i = meeting.batches.length - 1; i >= 0; i--) {
      const b = meeting.batches[i];
      const j = b.entries.map((e) => e.memberId === memberId && e.type === type).lastIndexOf(true);
      if (j === -1) continue;
      const [removed] = b.entries.splice(j, 1);
      if (!b.entries.length && !b.attendance.length && !(b.funds || []).length) meeting.batches.splice(i, 1);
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
        loan: r.loan, fine: r.fine, withdraw: r.withdraw, savingsAfter: r.savingsAfter, loanAfter: r.loanAfter };
    });
    for (const m of group.members) {
      m.savings = s.rows[m.id].savingsAfter;
      m.loan = s.rows[m.id].loanAfter;
    }
    // UPI payments went through the group's bank account: the box carries forward only the cash.
    const boxCash = s.cash - s.upiNet;
    const record = {
      id: meeting.id || uid('mt'),
      date: meeting.date || localDate(),
      notes: meeting.notes || '',
      closedAt: new Date().toISOString(),
      totals: s.totals,
      openingCash: group.openingCash,
      closingCash: boxCash,
      savingsTotal: s.savingsTotal,
      loansTotal: s.loansTotal,
      batches: JSON.parse(JSON.stringify(meeting.batches)),
      members,
    };
    // The group's own loans: kept in the record only for sources it has or used, so meetings without any
    // keep their old shape (and their seals).
    const funds = {};
    for (const src of FUND_SOURCES) {
      const f = s.funds[src];
      if (f.before || f.in || f.repay || f.interest || f.after) funds[src] = { before: f.before, in: f.in, repay: f.repay, interest: f.interest, after: f.after };
    }
    const b = s.bank; // the bank account: kept in the record only when the group has one in Baithak or used it
    if (b.known || b.deposit || b.withdraw) funds[ACCOUNT] = { before: b.before, deposit: b.deposit, withdraw: b.withdraw, upi: b.upi, after: b.after, checks: b.checks };
    if (Object.keys(funds).length) record.funds = funds;
    group.funds = { ...Object.fromEntries(FUND_SOURCES.map((src) => [src, s.funds[src].after])), ...(b.known ? { [ACCOUNT]: b.after } : {}) };
    group.openingCash = boxCash;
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
      const r = rows[e.memberId] || (rows[e.memberId] = { id: e.memberId, present: true, saving: 0, repay: 0, interest: 0, loan: 0, fine: 0, withdraw: 0 });
      r[e.type] = (r[e.type] || 0) + e.amount;
    }
    for (const b of record.batches || []) {
      for (const a of b.attendance) {
        const r = rows[a.memberId] || (rows[a.memberId] = { id: a.memberId, present: a.present, saving: 0, repay: 0, interest: 0, loan: 0, fine: 0, withdraw: 0 });
        r.present = a.present;
      }
    }
    return rows;
  }

  // The LokOS entry sheet for one closed meeting: each member's line in the order the LokOS
  // meeting screens ask for it (attendance, savings, loan repayment as principal and interest,
  // penalty, new loan, withdrawal), with balances before and after, and the cash book.
  // LokOS has no bulk upload for meetings, so this is what the CRP copies in by hand.
  // Meetings saved by older versions have no balances; those are null, not guessed.
  function lokosSheet(group, record, history) {
    const rows = recordRows(record);
    const known = Array.isArray(record.members) && record.members.length;
    const ids = known ? record.members.map((r) => r.id) : [...new Set([...(group.members || []).map((m) => m.id), ...Object.keys(rows)])].filter((id) => rows[id]);
    const nameOf = (id) => { const m = (group.members || []).find((x) => x.id === id); return m ? m.name : (rows[id] && rows[id].name) || '?'; };
    const num = (v) => Math.round(Number(v) || 0);
    const bal = (v) => (v === undefined || v === null ? null : num(v));
    const out = ids.map((id) => {
      const r = rows[id];
      const line = { id, name: nameOf(id), present: r.present === true ? true : r.present === false ? false : null,
        saving: num(r.saving), principal: num(r.repay), interest: num(r.interest), penalty: num(r.fine), newLoan: num(r.loan), withdrawal: num(r.withdraw),
        savingsAfter: bal(r.savingsAfter), loanAfter: bal(r.loanAfter) };
      line.savingsBefore = line.savingsAfter === null ? null : line.savingsAfter - line.saving + line.withdrawal;
      line.loanBefore = line.loanAfter === null ? null : line.loanAfter - line.newLoan + line.principal;
      return line;
    });
    const totals = {};
    for (const k of ['saving', 'principal', 'interest', 'penalty', 'newLoan', 'withdrawal']) totals[k] = out.reduce((a, r) => a + r[k], 0);
    totals.present = out.filter((r) => r.present === true).length;
    const t = record.totals || {};
    const rf = isObj(record.funds) ? record.funds : {};
    const funds = FUND_SOURCES.filter((src) => isObj(rf[src])).map((src) => ({ source: src, before: num(rf[src].before), in: num(rf[src].in),
      repay: num(rf[src].repay), interest: num(rf[src].interest), after: num(rf[src].after) }));
    // Money paid by UPI went in and out of the group's bank account, not the cash box: a bank line, not cash.
    const bank = { in: 0, out: 0 };
    for (const b of Array.isArray(record.batches) ? record.batches : []) {
      if (b.mode !== 'upi') continue;
      for (const e of b.entries || []) if (TYPES.includes(e.type)) bank[OUT.has(e.type) ? 'out' : 'in'] += num(e.amount);
    }
    // Cash taken to the bank account is paid out of the box; cash brought from it is a receipt.
    // Only meetings that used the bank account get these lines, so older sheets keep their shape.
    const sb = isObj(rf[ACCOUNT]) ? rf[ACCOUNT] : null;
    if (sb) Object.assign(bank, { deposit: num(sb.deposit), withdraw: num(sb.withdraw), balance: sb.after === null || sb.after === undefined ? null : num(sb.after) });
    const receipts = num(t.saving) + num(t.repay) + num(t.interest) + num(t.fine) + funds.reduce((a, f) => a + f.in, 0) - bank.in + (bank.withdraw || 0);
    const payments = num(t.loan) + num(t.withdraw) + funds.reduce((a, f) => a + f.repay + f.interest, 0) - bank.out + (bank.deposit || 0);
    const opening = num(record.openingCash);
    const closing = num(record.closingCash);
    const gap = closing - (opening + receipts - payments);
    const oldest = (history || [record]).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.closedAt || '').localeCompare(String(b.closedAt || '')));
    const at = oldest.findIndex((h) => h.id === record.id);
    return { date: record.date, number: at < 0 ? null : at + 1, rows: out, totals, funds,
      cash: { opening, receipts, payments, closing, balanced: gap === 0, gap }, bank };
  }

  // One cell of the register: saved (a tick), came without saving, absent, not marked,
  // or empty when the member was not in the group yet.
  function cellOf(row) {
    if (!row) return { state: 'none', saving: 0 };
    if (row.saving > 0) return { state: 'saved', saving: row.saving, absent: row.present === false }; // saved, but marked absent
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
    const late = Math.round((GAP_DAYS[group.meetingFrequency] || 30) * 1.5); // weekly 11 days, monthly 45, quarterly 137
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

  // Repayment schedule. Every loan is repaid in equal instalments over the group's loan term (a number of
  // meetings), from the meeting after it was given. A loan entered at setup is scheduled from the first
  // meeting recorded. What is due is counted, not guessed: all instalments due so far minus all principal
  // repaid so far, so paying ahead covers later meetings and a missed one carries forward as overdue.
  // Interest is due at every meeting on the loan before it (interestDue), as the meeting checks already say.
  const DEFAULT_TERM = 10;
  const loanTerm = (group) => Math.min(60, Math.max(1, Math.round(Number(group.loanTerm) || DEFAULT_TERM)));
  const instalmentOf = (amount, term) => Math.ceil(amount / term / 10) * 10; // rounded up to the next ₹10
  function repaySchedule(group, meeting, history) {
    const term = loanTerm(group);
    const s = computeState(group, meeting);
    const records = (history || []).slice().reverse(); // oldest first
    const n = records.length; // the open meeting's place in the line
    const rowsAt = records.map((h) => recordRows(h));
    const rows = {};
    const due = [];
    for (const m of group.members) {
      const today = s.rows[m.id];
      if (!today || today.loanBefore <= 0) continue;
      const tranches = [];
      let paidBefore = 0;
      const first = rowsAt.findIndex((r) => r[m.id] && Number.isFinite(r[m.id].loanAfter));
      // Old records without her balances: the loan's start is not known, so what is overdue is a guess.
      let estimated = (first === -1 ? rowsAt : rowsAt.slice(0, first)).some((r) => r[m.id]); // a row of hers without balances
      if (first === -1) tranches.push({ amount: today.loanBefore, start: n - 1 });
      else {
        const r0 = rowsAt[first][m.id];
        const opening = r0.loanAfter - (r0.loan || 0) + (r0.repay || 0);
        if (opening > 0) tranches.push({ amount: opening, start: first - 1 });
        for (let k = first; k < n; k++) {
          const r = rowsAt[k][m.id];
          if (!r) continue;
          if (r.loan > 0) tranches.push({ amount: r.loan, start: k });
          paidBefore += r.repay || 0;
        }
      }
      // Repayments go to the oldest loan first; each loan keeps its own schedule, so paying off an old loan
      // early never counts towards a new one.
      let pool = paidBefore;
      let installment = 0;
      for (const t of tranches) {
        t.inst = instalmentOf(t.amount, term);
        t.paid = Math.min(pool, t.amount);
        pool -= t.paid;
        if (t.amount - t.paid > 0) installment += t.inst;
      }
      const unpaidBy = (k) => tranches.reduce((a, t) => a + Math.max(0, Math.min(t.amount, t.inst * Math.max(0, k - t.start)) - t.paid), 0);
      const owed = today.loanBefore;
      if (Math.abs(tranches.reduce((a, t) => a + t.amount, 0) - paidBefore - owed) > 0.5) estimated = true; // the records do not add up to what she owes
      const overdue = Math.min(owed, unpaidBy(n - 1));
      const dueNow = Math.min(owed, unpaidBy(n));
      installment = Math.min(installment, owed);
      const interest = today.expectedInterest;
      const row = {
        loan: owed, installment, due: dueNow, overdue, missed: overdue > 0 && installment > 0 ? Math.ceil(overdue / installment) : 0,
        paid: today.repay, left: Math.max(0, dueNow - today.repay), interest, interestPaid: today.interest,
        meetingsLeft: installment > 0 ? Math.ceil(today.loanAfter / installment) : 0,
      };
      if (estimated) row.estimated = true;
      rows[m.id] = row;
      const interestLeft = Math.max(0, interest - today.interest);
      if (row.left > 0 || interestLeft > 0) due.push({ id: m.id, left: row.left, interestLeft, overdue: Math.max(0, overdue - today.repay) });
    }
    due.sort((a, b) => b.overdue - a.overdue || b.left - a.left);
    return { term, rows, due };
  }

  // "Meena ko kitna loan de sakte hain?": the most the group can lend her today, and why.
  // The group's rule (group.loanMultiple: up to that many times her savings, less what she still owes)
  // and the cash in the box set the limit; her repayments at the last six meetings are said alongside.
  // asked: an amount she asked for, if any. Nothing is recorded.
  function loanAdvice(group, meeting, history, memberId, asked) {
    const s = computeState(group, meeting);
    const r = s.rows[memberId];
    if (!r) return null;
    const saved = Math.round(r.savingsAfter);
    const due = Math.round(r.loanAfter);
    const cash = Math.max(0, Math.round(s.box));
    const x = Number(group.loanMultiple) > 0 ? Number(group.loanMultiple) : 0;
    const rule = x ? Math.max(0, Math.round(saved * x - due)) : null;
    const limit = rule === null ? cash : Math.min(rule, cash);
    let owed = 0;
    let paid = 0;
    for (const h of (history || []).slice(0, 6)) {
      const row = (h.members || []).find((m) => m.id === memberId);
      if (!row || (row.loanAfter || 0) - (row.loan || 0) + (row.repay || 0) <= 0) continue; // no loan before that meeting
      owed++;
      if (row.repay > 0 || row.interest > 0) paid++;
    }
    const want = Number(asked) > 0 ? Math.round(Number(asked)) : 0;
    return { memberId, saved, due, cash, x, rule, limit, owed, paid, asked: want, ok: want ? want <= limit : null, bound: rule !== null && rule <= cash ? 'rule' : 'cash' };
  }

  const copy = (o) => JSON.parse(JSON.stringify(o));

  // ---------- the stored shape of a closed meeting ----------
  // The server keeps each closed meeting in exactly this shape, with its fields always in this
  // order. The app and the server both fingerprint this shape (recordSig), so a meeting both sides
  // already have is sent as {id, stub: true, sig} instead of in full, and a save stays small however
  // many meetings the group has held. The server passes a strict number check as `num`.
  const NOTE_LEVELS = ['warn', 'ask', 'info', 'ok'];
  const TOTAL_KEYS = [...TYPES, 'present', 'absent', 'markedAbsent'];
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const arr = (v) => (Array.isArray(v) ? v : []);
  const str = (v, max) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
  const lenient = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : 0);
  // Ids end up in links and attributes in the app, so only letters, digits, - and _ are kept.
  const safeId = (v) => str(v, 64).replace(/[^A-Za-z0-9_-]/g, '_');
  const tri = (v) => (v === true ? true : v === false ? false : null);
  const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : '');

  // A check shown under a sentence: a known level, a code, and flat values only.
  function shapeNotes(raw) {
    const out = [];
    for (const n of arr(raw)) {
      if (!isObj(n) || !NOTE_LEVELS.includes(n.level) || typeof n.code !== 'string' || !/^[a-z0-9_]{1,40}$/.test(n.code)) continue;
      const p = {};
      if (isObj(n.p)) {
        for (const key of Object.keys(n.p).sort().slice(0, 30)) {
          const v = n.p[key];
          if (!/^[A-Za-z][A-Za-z0-9_]{0,23}$/.test(key)) continue;
          if (typeof v === 'string') p[key] = v.slice(0, 500);
          else if ((typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean' || v === null) p[key] = v;
        }
      }
      out.push({ level: n.level, code: n.code, p });
      if (out.length >= 50) break;
    }
    return out;
  }
  function shapeEntries(raw, num) {
    const out = [];
    for (const e of arr(raw)) {
      if (!isObj(e) || !TYPES.includes(e.type) || !e.memberId) continue;
      const amount = (num || lenient)(e.amount, true);
      if (amount > 0) out.push({ memberId: safeId(e.memberId), type: e.type, amount }); // a ₹0 entry changes nothing
    }
    return out;
  }
  const shapeAttendance = (raw) => arr(raw).filter((a) => isObj(a) && a.memberId && typeof a.present === 'boolean')
    .map((a) => ({ memberId: safeId(a.memberId), present: a.present }));
  const shapeBatches = (raw, num) => arr(raw).filter(isObj).slice(0, 5000).map((b) => ({
    id: safeId(b.id),
    text: str(b.text, 2000),
    at: str(b.at, 40),
    entries: shapeEntries(b.entries, num),
    attendance: shapeAttendance(b.attendance),
    notes: shapeNotes(b.notes),
    ...withFunds(shapeFundMoves(b.funds, num)),
    ...(b.mode === 'upi' ? { mode: 'upi' } : {}), // paid by UPI into the group's bank account, not into the cash box
  }));
  const withFunds = (list) => (list.length ? { funds: list } : {}); // left out when empty: old shapes and seals stay the same
  function shapeFundMoves(raw, num) {
    const out = [];
    for (const f of arr(raw)) {
      const ok = f && (f.source === ACCOUNT ? ACCOUNT_KINDS.includes(f.kind) : FUND_SOURCES.includes(f.source) && FUND_KINDS.includes(f.kind));
      if (!isObj(f) || !ok) continue;
      const amount = (num || lenient)(f.amount, true);
      if (amount > 0) out.push({ source: f.source, kind: f.kind, amount });
      if (out.length >= 50) break;
    }
    return out;
  }
  // A closed meeting's group money: per source, what was owed before and after and what moved.
  function shapeRecordFunds(raw, num) {
    const n = num || lenient;
    if (!isObj(raw)) return null;
    const out = {};
    for (const src of FUND_SOURCES) {
      const f = raw[src];
      if (!isObj(f)) continue;
      out[src] = { before: n(f.before), in: n(f.in), repay: n(f.repay), interest: n(f.interest), after: n(f.after) };
    }
    const a = raw[ACCOUNT];
    if (isObj(a)) {
      const opt = (v) => (v === null || v === undefined ? null : n(v)); // the balance is unknown until the group says it
      out[ACCOUNT] = { before: opt(a.before), deposit: n(a.deposit), withdraw: n(a.withdraw), upi: Math.round(Number(a.upi) || 0), after: opt(a.after),
        checks: arr(a.checks).filter(isObj).slice(0, 10).map((c) => ({ said: n(c.said), books: opt(c.books), diff: c.diff === null || c.diff === undefined ? null : Math.round(Number(c.diff) || 0) })) };
    }
    return Object.keys(out).length ? out : null;
  }
  // What the group owes the bank and the village organisation, and the revolving fund it has received.
  function shapeGroupFunds(raw, num) {
    const n = num || lenient;
    const src = isObj(raw) ? raw : {};
    const out = Object.fromEntries(FUND_SOURCES.map((k) => [k, Math.max(0, n(src[k]))]));
    if (src[ACCOUNT] !== undefined && src[ACCOUNT] !== null && src[ACCOUNT] !== '') out[ACCOUNT] = Math.max(0, n(src[ACCOUNT])); // the bank balance, once known
    return out;
  }
  function shapeRegister(raw, num) {
    const seen = new Set();
    const out = [];
    for (const r of arr(raw)) {
      const id = isObj(r) ? safeId(r.id) : '';
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const row = { id, name: str(r.name, 80), present: tri(r.present) };
      for (const k of TYPES) row[k] = num(r[k]);
      row.savingsAfter = num(r.savingsAfter);
      row.loanAfter = num(r.loanAfter);
      out.push(row);
    }
    return out;
  }
  function shapeRecord(h, num) {
    const n = num || lenient;
    const t = isObj(h.totals) ? h.totals : {};
    const totals = {};
    for (const k of TOTAL_KEYS) totals[k] = n(t[k]);
    const rec = {
      id: safeId(h.id),
      date: day(h.date),
      notes: str(h.notes, 5000),
      closedAt: str(h.closedAt, 40),
      openingCash: n(h.openingCash),
      closingCash: n(h.closingCash),
      savingsTotal: n(h.savingsTotal),
      loansTotal: n(h.loansTotal),
      totals,
      batches: shapeBatches(h.batches, n),
      members: shapeRegister(h.members, n),
    };
    // meetings saved by older versions kept only a flat list of entries
    const flat = shapeEntries(h.entries, n);
    if (!rec.batches.length && flat.length) rec.entries = flat;
    const funds = shapeRecordFunds(h.funds, n);
    if (funds) rec.funds = funds;
    return rec;
  }
  const shape = { isObj, safeId, text: str, day, tri, notes: shapeNotes, entries: shapeEntries, attendance: shapeAttendance, batches: shapeBatches, record: shapeRecord, groupFunds: shapeGroupFunds, fundMoves: shapeFundMoves };

  // A short fingerprint of a closed meeting in its stored shape.
  function recordSig(rec) {
    const s = JSON.stringify(shapeRecord(rec));
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(36) + '.' + (h1 >>> 0).toString(36) + '.' + s.length.toString(36);
  }

  // ---------- seals ----------
  // SHA-256 in plain JavaScript: the same in Node and in every browser, also on phones that reach the
  // server over plain http, where the browser's own crypto is not available.
  const K256 = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb,
    0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f,
    0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  const utf8 = (text) => {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(String(text));
    const out = [];
    for (const ch of String(text)) {
      const c = ch.codePointAt(0);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return Uint8Array.from(out);
  };
  const W256 = new Int32Array(64);
  // HMAC-SHA256 (RFC 2104) as hex. keyHex: the server's passbook key. Signs a passbook link so the server
  // can later tell a genuine one from one made up by someone else.
  function hmacHex(keyHex, message) {
    const key = new Uint8Array(64);
    for (let i = 0; i < Math.min(64, keyHex.length / 2); i++) key[i] = parseInt(keyHex.slice(2 * i, 2 * i + 2), 16);
    const msg = utf8(message);
    const pad = (x) => { const b = new Uint8Array(64 + (x === 0x36 ? msg.length : 32)); for (let i = 0; i < 64; i++) b[i] = key[i] ^ x; return b; };
    const inner = pad(0x36);
    inner.set(msg, 64);
    const outer = pad(0x5c);
    const ih = sha256(inner);
    for (let i = 0; i < 32; i++) outer[64 + i] = parseInt(ih.slice(2 * i, 2 * i + 2), 16);
    return sha256(outer);
  }

  function sha256(text) {
    const data = typeof text === 'string' ? utf8(text) : text; // text, or bytes (for hmacHex)
    const len = data.length;
    const total = Math.ceil((len + 9) / 64) * 64;
    const buf = new Uint8Array(total);
    buf.set(data);
    buf[len] = 0x80;
    const view = new DataView(buf.buffer);
    view.setUint32(total - 8, Math.floor(len / 0x20000000));
    view.setUint32(total - 4, (len * 8) >>> 0);
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a, h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = W256;
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getInt32(off + 4 * i);
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15], y = w[i - 2];
        const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, hh = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const t1 = (hh + S1 + ((e & f) ^ (~e & g)) + K256[i] + w[i]) | 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + hh) | 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }

  // What a closed meeting's seal covers: everything in its stored shape except the notes, which stay
  // editable after closing. Any amount, name tick, attendance or sentence changed changes the hash.
  function recordHash(rec) {
    const shaped = shapeRecord(rec);
    delete shaped.notes;
    return sha256(JSON.stringify(shaped));
  }
  // Each closed meeting's seal is the hash of the seal before it and its own content, so changing any
  // earlier meeting changes every seal after it: the newest seal stands for the whole history.
  // history is newest first, as kept; `hashOf` lets the app pass a remembered recordHash.
  function sealChain(history, hashOf) {
    const out = new Map();
    let prev = '';
    for (let i = history.length - 1; i >= 0; i--) {
      const h = history[i];
      const hash = hashOf ? hashOf(h) : recordHash(h);
      prev = sha256(prev + '|' + hash);
      out.set(h.id, { seal: prev, hash });
    }
    return out;
  }
  const sealCode = (seal) => String(seal).slice(0, 8).toUpperCase().replace(/^(.{4})/, '$1-');

  // Two devices changed the ledger at the same time. With the same closed meetings on both, every
  // sentence and member from both is kept (minus anything removed on either). Otherwise the device that
  // closed more meetings wins whole, because balances carry forward from each closed meeting.
  // A ledger's generation. Start over and restoring a backup begin a new one (time first, so a later one
  // sorts higher). Two copies of different generations are never merged: the newer is the group's books
  // and the older is kept aside whole. Merging them brought back the old members, the old group's UPI ID
  // and its entries after a Start over or a restore (Aditya's #1, #3, #10). A ledger from before this has ''.
  const newEpoch = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const epochTime = (e) => { const t = /^(\d{10,16})-[a-z0-9]{1,12}$/.test(String(e || '')) ? Number(String(e).split('-')[0]) : 0; return t; };
  const epochNewer = (a, b) => epochTime(a) > epochTime(b) || (epochTime(a) === epochTime(b) && String(a || '') > String(b || ''));
  function mergeLedgers(mine, theirs) {
    if (String(mine.epoch || '') !== String(theirs.epoch || '')) return epochNewer(mine.epoch, theirs.epoch) ? mine : theirs;
    const closedIds = (st) => st.history.map((h) => h.id).join();
    if (closedIds(mine) !== closedIds(theirs)) {
      // One device closed meetings the other had not seen: its ledger wins. Sentences the other device
      // added to its open meeting meanwhile are not lost: those the winner has nowhere (not open, not in a
      // closed meeting, not removed) are carried into the winner's open meeting.
      const win = mine.history.length >= theirs.history.length ? mine : theirs;
      const lose = win === mine ? theirs : mine;
      const seen = new Set([...win.meeting.batches, ...win.history.flatMap((h) => h.batches || [])].map((b) => b.id));
      for (const id of [...win.removed.batches, ...lose.removed.batches]) seen.add(id);
      // Members the other device added meanwhile come along too (unless either device removed them), so
      // their entries are not dropped.
      const goneMembers = new Set([...win.removed.members, ...lose.removed.members]);
      const have = new Set(win.group.members.map((m) => m.id));
      const newMembers = lose.group.members.filter((m) => !have.has(m.id) && !goneMembers.has(m.id));
      const live = new Set([...have, ...newMembers.map((m) => m.id)]);
      const extra = lose.meeting.batches
        .filter((b) => !seen.has(b.id))
        .map((b) => ({ ...copy(b), entries: b.entries.filter((e) => live.has(e.memberId)), attendance: b.attendance.filter((a) => live.has(a.memberId)) }))
        .filter((b) => b.entries.length || b.attendance.length || (b.funds || []).length);
      if (!extra.length && !newMembers.length) return win;
      const out = copy(win);
      out.group.members.push(...newMembers.map(copy));
      out.meeting.batches.push(...extra);
      const carried = new Set(extra.map((b) => b.id)); // what was said there stays on screen with its checks
      out.feed = (out.feed || []).concat((lose.feed || []).filter((f) => f.batchId && carried.has(f.batchId)).map(copy));
      if (extra.length && !out.meeting.started) Object.assign(out.meeting, { started: true, date: localDate(), startedAt: new Date().toISOString() });
      out.updatedAt = Date.now();
      return out;
    }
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
      if (om.notes && !String(mt.notes || '').includes(om.notes)) mt.notes = mt.notes ? mt.notes + '\n' + om.notes : om.notes; // both phones' notes are kept
      const have = new Set(mt.batches.map((b) => b.id));
      for (const b of om.batches) if (!have.has(b.id)) mt.batches.push(copy(b));
    }
    mt.batches = mt.batches
      .filter((b) => !gone.batches.has(b.id))
      .map((b) => ({ ...b, entries: b.entries.filter((e) => live.has(e.memberId)), attendance: b.attendance.filter((a) => live.has(a.memberId)) }))
      .filter((b) => b.entries.length || b.attendance.length || (b.funds || []).length)
      .sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
    const shown = new Set(out.feed.map((f) => f.batchId).filter(Boolean));
    const inMeeting = new Set(mt.batches.map((b) => b.id));
    out.feed = out.feed.concat(older.feed.filter((f) => f.batchId && !shown.has(f.batchId) && inMeeting.has(f.batchId)));
    out.updatedAt = Date.now();
    return out;
  }

  // mergeLedgers puts two phones' sentences together, but each phone checked only its own. This looks at
  // the merged meeting as a whole, in the order things were said: an entry recorded on both phones, and
  // money the cash box, her savings or her loan cannot cover once both phones' entries count. Each finding
  // is a warning on the later sentence, so that member is flagged on every phone, and is returned for the
  // app to show. Nothing is removed: the people at the meeting decide which one stands.
  function mergeChecks(merged, mine, theirs) {
    const found = [];
    if (!merged || merged === mine || merged === theirs) return found; // one side was kept whole: nothing was combined
    const onMine = new Set(mine.meeting.batches.map((b) => b.id));
    const onTheirs = new Set(theirs.meeting.batches.map((b) => b.id));
    const sideOf = (b) => (onMine.has(b.id) && onTheirs.has(b.id) ? 'both' : onMine.has(b.id) ? 'mine' : 'theirs');
    const warn = (b, code, p) => {
      const n = { level: 'warn', code, p };
      const same = JSON.stringify(n);
      if ((b.notes || []).some((x) => JSON.stringify(x) === same)) return; // flagged at an earlier merge
      b.notes = [...(b.notes || []), n];
      found.push(n);
    };
    const run = {};
    for (const m of merged.group.members) run[m.id] = { saved: m.savings || 0, due: m.loan || 0 };
    let cash = merged.group.openingCash || 0;
    const firstSide = new Map(); // "member|type|amount" -> the phone it was first recorded on
    for (const b of merged.meeting.batches) {
      const side = sideOf(b);
      const alone = side !== 'both'; // a sentence both phones had was checked with everything before it
      for (const e of b.entries) {
        const r = run[e.memberId];
        if (!r) continue;
        const key = `${e.memberId}|${e.type}|${e.amount}`;
        const first = firstSide.get(key);
        if (alone && first && first !== 'both' && first !== side) warn(b, 'merge_twice', { m: e.memberId, type: e.type, v: e.amount });
        if (!first) firstSide.set(key, side);
        const left = Math.max(0, Math.round(cash));
        if (e.type === 'loan') {
          if (alone && e.amount > cash + 0.5) warn(b, 'merge_cash', { m: e.memberId, type: e.type, v: e.amount, cash: left });
          cash -= e.amount;
        } else if (e.type === 'withdraw') {
          if (alone && e.amount > r.saved + 0.5) warn(b, 'merge_saved', { m: e.memberId, v: e.amount, saved: Math.max(0, Math.round(r.saved)) });
          else if (alone && e.amount > cash + 0.5) warn(b, 'merge_cash', { m: e.memberId, type: e.type, v: e.amount, cash: left });
          r.saved -= e.amount;
          cash -= e.amount;
        } else {
          // a loan given at this meeting is repaid from the next one, so only the loan she came with is due
          if (e.type === 'repay') {
            if (alone && e.amount > r.due + 0.5) warn(b, 'merge_due', { m: e.memberId, v: e.amount, due: Math.max(0, Math.round(r.due)) });
            r.due -= e.amount;
          }
          if (e.type === 'saving') r.saved += e.amount;
          cash += e.amount;
        }
      }
    }
    return found;
  }

  const api = { newEpoch, epochTime, epochNewer, TYPES, rupees, localDate, newMeeting, nextMeeting, computeState, cashCheck, applyParsed, flaggedMembers, removeBatch, removeEntry, removalBreaks,
    closeMeeting, recordRows, registerData, mergeLedgers, mergeChecks, groupHealth, interestDue, recordSig, shape, FREQUENCIES, MAX_ENTRY,
    sha256, recordHash, sealChain, sealCode, loanAdvice, lokosSheet, fundState, bankState, FUND_SOURCES, FUND_KINDS, ACCOUNT, ACCOUNT_KINDS, repaySchedule, loanTerm, hmacHex };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BaithakLedger = api;
})(typeof window !== 'undefined' ? window : globalThis);
