// Baithak storage: one self-help group per server.
// Uses SQLite (built into Node 22.5+, no install). On older Node it falls back
// to a JSON file with exactly the same behaviour, so the app always starts.
//
// Each save is checked against a revision number (so two phones cannot silently overwrite each
// other) and is written in one transaction (so a crash never leaves half a meeting). A closed
// meeting the server already has arrives as {id, stub: true, sig} and is left as it is, so a save
// only writes what changed, however many meetings the group has held.
'use strict';
const fs = require('fs');
const path = require('path');
const L = require('./public/ledger.js');

const S = L.shape; // the stored shape of meetings, shared with the app
const LIMIT = 1e9; // ₹100 crore: no figure of a self-help group comes anywhere near it

// ---------- checking what the app sends ----------
class BadState extends Error {}
const isObj = S.isObj;
const list = (v) => (Array.isArray(v) ? v : []);
const text = S.text;
const lenient = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : 0);
const plain = (v) => JSON.parse(JSON.stringify(v)); // the exact form a JSON column gives back
// Closed meetings may be removed only by Start over, which sends an empty history and says so.
const allowsDrop = (opts, s) => Boolean(opts && opts.allowDrop) && s.history.length === 0;
// A copy from an older generation (an offline phone's books from before a Start over or a restore) is never
// saved over the newer one: the sender is told the server's books instead and takes them. A newer generation
// replaces the books whole, even if this server saved since the sender last read it (Aditya's #1, #3, #10).
function generationRule(stored, incoming) {
  if (L.epochNewer(stored, incoming)) return 'older';
  return L.epochNewer(incoming, stored) ? 'newer' : 'same';
}
// Copies kept before a Start over, beside the ledger. Kept: the very first copy (the group's books before
// anyone ever started over), the ten newest, and every copy from the last 30 days up to 100 of them. So
// starting over again and again cannot push the good copies out, and cannot fill the disk either.
const backupDir = (file) => path.join(path.dirname(file), 'backups');
const BACKUP_DAYS = 30;
const BACKUP_MAX = 100;
function backupsToRemove(files, now) { // files: [{ f, t }] (t in ms); returns the names to delete
  const byAge = [...files].sort((a, b) => a.t - b.t);
  const keep = new Set();
  if (byAge.length) keep.add(byAge[0].f);
  byAge.slice(-10).forEach(({ f }) => keep.add(f));
  byAge.filter(({ t }) => now - t <= BACKUP_DAYS * 86400000).slice(-BACKUP_MAX).forEach(({ f }) => keep.add(f));
  return byAge.filter(({ f }) => !keep.has(f)).map(({ f }) => f);
}
function pruneBackups(dir) {
  try {
    const files = fs.readdirSync(dir).filter((f) => f.startsWith('before-reset-')).map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }));
    backupsToRemove(files, Date.now()).forEach((f) => fs.unlinkSync(path.join(dir, f)));
  } catch (e) { /* nothing to prune */ }
}

// Reads a JSON column. A damaged one (edited by hand, a disk fault) is named in the server log:
// - words (notes, names, the feed) fall back to empty, so the ledger still opens;
// - money (the group's loans, a meeting's totals) stops the load with the row named, because
//   guessing a rupee amount would be worse than not opening. The phone keeps its own copy meanwhile.
class DamagedRow extends Error {}
function col(text, fallback, where, isMoney) {
  if (text === null || text === undefined || text === '') return fallback;
  try {
    return JSON.parse(text);
  } catch (e) {
    if (isMoney) throw new DamagedRow(`The database row ${where} is damaged and holds money, so the ledger was not opened. Restore it from a backup.`);
    console.error(`The database row ${where} is damaged; it was read as empty.`);
    return fallback;
  }
}
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// Money must be a real number of rupees. A blank counts as 0, as it always has; text, Infinity and
// absurd sizes are refused, and an entry is never below zero.
function money(v, entry) {
  if (v === null || v === undefined || v === '') return 0;
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v) ? Number(v) : NaN;
  if (!Number.isFinite(n) || Math.abs(n) > LIMIT) throw new BadState('The ledger has an amount that is not a real number of rupees.');
  if (entry && n < 0) throw new BadState('The ledger has an entry below zero.');
  return n;
}

function names(o) {
  const out = {};
  if (isObj(o)) for (const [k, v] of Object.entries(o)) if (typeof v === 'string' && v) out[k.slice(0, 8)] = v.slice(0, 80);
  return out;
}

function members(raw) {
  const seen = new Set();
  const out = [];
  for (const m of list(raw)) {
    const id = isObj(m) ? S.safeId(m.id) : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: text(m.name, 80),
      names: names(m.names),
      aliases: list(m.aliases).filter((a) => typeof a === 'string').map((a) => a.slice(0, 80)).slice(0, 20),
      phone: text(m.phone, 20),
      savings: money(m.savings, true),
      loan: money(m.loan, true),
    });
  }
  return out.slice(0, 1000);
}

// The meeting screen's conversation, rebuilt from known fields only: every device shows it.
function feed(raw) {
  return list(raw).filter(isObj).slice(-200).map((f) => {
    const item = { role: f.role === 'user' ? 'user' : 'app', time: text(f.time, 40) };
    if (typeof f.text === 'string') item.text = f.text.slice(0, 2000);
    if (f.batchId) item.batchId = S.safeId(f.batchId);
    if (Array.isArray(f.entries)) item.entries = S.entries(f.entries);
    if (Array.isArray(f.attendance)) item.attendance = S.attendance(f.attendance);
    if (Array.isArray(f.funds)) { const funds = S.fundMoves(f.funds, money); if (funds.length) item.funds = funds; }
    if (Array.isArray(f.notes)) item.notes = S.notes(f.notes);
    if (f.removed === true) item.removed = true;
    return item;
  });
}

// Returns the ledger in one fixed shape, or throws BadState if it is not a ledger.
// Closed meetings sent as {id, stub: true, sig} stay stubs: the store fills them in.
// An app still running an older cached copy does not know the group's own loans or the loan term.
// When its save leaves them out, keep what is stored instead of resetting them to zero and 10.
function keepStored(input, live) {
  const g = input && input.group;
  if (!g || typeof g !== 'object' || !live || !live.group) return input;
  const add = {};
  if (!('funds' in g)) add.funds = live.group.funds;
  if (!('loanTerm' in g)) add.loanTerm = live.group.loanTerm;
  if (!('upi' in g) && live.group.upi) add.upi = live.group.upi;
  if (!('bigAmount' in g) && live.group.bigAmount !== undefined) add.bigAmount = live.group.bigAmount;
  return Object.keys(add).length ? { ...input, group: { ...g, ...add } } : input;
}

function normalize(s) {
  if (!isObj(s) || !isObj(s.group) || !Array.isArray(s.group.members) || !isObj(s.meeting) || !Array.isArray(s.history)) {
    throw new BadState('Not a Baithak ledger.');
  }
  const used = new Set();
  const uniqueId = (id, fallback) => {
    let v = S.safeId(id) || fallback;
    for (let n = 2; used.has(v); n++) v = `${S.safeId(id) || fallback}-${n}`;
    used.add(v);
    return v;
  };
  const g = s.group;
  const mt = s.meeting;
  const people = members(g.members);
  const known = new Set(people.map((m) => m.id));
  const meeting = {
    id: uniqueId(mt.id, 'open'),
    date: S.day(mt.date),
    notes: text(mt.notes, 5000),
    started: typeof mt.started === 'boolean' ? mt.started : list(mt.batches).length > 0,
    startedAt: text(mt.startedAt, 40),
    // an entry for someone who is not a member could never be shown, checked or closed
    batches: S.batches(mt.batches, money).map((b) => ({
      ...b,
      entries: b.entries.filter((e) => known.has(e.memberId)),
      attendance: b.attendance.filter((a) => known.has(a.memberId)),
    })),
  };
  const history = s.history.filter(isObj).slice(0, 5000).map((h, i) => {
    if (h.stub === true) {
      const id = S.safeId(h.id);
      if (!id || used.has(id)) throw new BadState('A meeting is listed twice.');
      used.add(id);
      return { id, stub: true, sig: text(h.sig, 64) };
    }
    const rec = S.record(h, money);
    rec.id = uniqueId(h.id, `m${i + 1}-${rec.date || 'x'}`);
    return rec;
  });
  return {
    v: 5,
    // the ledger's generation (Start over and restore begin a new one): see generationRule
    epoch: /^\d{10,16}-[a-z0-9]{1,12}$/.test(String(s.epoch || '')) ? String(s.epoch) : '',
    updatedAt: lenient(s.updatedAt),
    onboarded: s.onboarded === true,
    setupStep: Math.min(2, Math.max(0, Math.round(lenient(s.setupStep)))),
    group: {
      name: text(g.name, 120),
      village: text(g.village, 120),
      monthlySaving: clamp(money(g.monthlySaving), 0, 10000000),
      interestRatePct: clamp(money(g.interestRatePct), 0, 100), // per month
      meetingFrequency: L.FREQUENCIES.includes(g.meetingFrequency) ? g.meetingFrequency : 'monthly',
      loanMultiple: clamp(money(g.loanMultiple), 0, 20), // loan limit: this many times a member's savings; 0 = no limit set
      loanTerm: L.loanTerm(g), // loans are repaid in this many meetings (1 to 60; 10 if never set)
      openingCash: money(g.openingCash),
      funds: S.groupFunds(g.funds, money), // what the group owes the bank and the village organisation; rf: grants received
      upi: /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/.test(String(g.upi || '').trim()) ? String(g.upi).trim() : '', // the group's UPI ID
      ...(g.bigAmount === undefined || g.bigAmount === null ? {} : { bigAmount: clamp(money(g.bigAmount), 0, 10000000) }), // a clear yes from this amount; 0: off
      members: people,
    },
    meeting,
    history,
    feed: feed(s.feed),
    // ids removed on some device, so that merging two devices never brings them back
    removed: {
      batches: list(s.removed && s.removed.batches).map(S.safeId).filter(Boolean).slice(-2000),
      members: list(s.removed && s.removed.members).map(S.safeId).filter(Boolean).slice(-2000),
    },
  };
}

// The fingerprints of what a save sent, for answering it with only what the sender lacks.
function haveOf(s) {
  const have = {};
  for (const h of s.history) have[h.id] = h.stub ? h.sig : L.recordSig(h);
  return have;
}

// ---------- SQLite ----------
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS shg (
  id                INTEGER PRIMARY KEY CHECK (id = 1),
  name              TEXT NOT NULL,
  village           TEXT NOT NULL,
  monthly_saving    REAL NOT NULL,
  interest_rate_pct REAL NOT NULL,            -- per month
  meeting_frequency TEXT NOT NULL DEFAULT 'monthly' CHECK (meeting_frequency IN ('weekly', 'fortnightly', 'monthly', 'quarterly')),
  loan_multiple     REAL NOT NULL DEFAULT 0,  -- loan limit: this many times a member's savings; 0 = no limit set
  loan_term         INTEGER NOT NULL DEFAULT 10, -- loans are repaid in this many meetings
  opening_cash      REAL NOT NULL,           -- cash before the open meeting
  funds             TEXT NOT NULL DEFAULT '{}', -- JSON: owed to the bank and the CIF, revolving fund received
  upi               TEXT NOT NULL DEFAULT '', -- the group's UPI ID, for payment links and QR codes
  big_amount        REAL                      -- entries this large need a clear yes; NULL: the default, 0: off
);

CREATE TABLE IF NOT EXISTS members (
  id       TEXT PRIMARY KEY,
  position INTEGER NOT NULL,
  name     TEXT NOT NULL,
  names    TEXT NOT NULL DEFAULT '{}',       -- JSON: the name in each script
  aliases  TEXT NOT NULL DEFAULT '[]',       -- JSON: other spellings
  phone    TEXT NOT NULL DEFAULT '',
  savings  REAL NOT NULL DEFAULT 0,          -- balances after the last closed meeting
  loan     REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS meetings (
  id            TEXT PRIMARY KEY,
  status        TEXT NOT NULL CHECK (status IN ('open', 'closed')),
  position      INTEGER NOT NULL,            -- closed meetings: 0 is the newest
  date          TEXT NOT NULL,               -- YYYY-MM-DD
  notes         TEXT NOT NULL DEFAULT '',
  started       INTEGER NOT NULL DEFAULT 1,
  started_at    TEXT NOT NULL DEFAULT '',
  closed_at     TEXT NOT NULL DEFAULT '',
  opening_cash  REAL,
  closing_cash  REAL,
  savings_total REAL,
  loans_total   REAL,
  totals        TEXT,                        -- JSON: attendance and money totals
  sig           TEXT,                        -- closed meetings: fingerprint of the stored record
  funds         TEXT                         -- closed meetings: JSON of the group's own loans; NULL if none
);

CREATE TABLE IF NOT EXISTS batches (        -- one sentence said or typed in a meeting
  id         INTEGER PRIMARY KEY,
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL,
  uid        TEXT NOT NULL DEFAULT '',
  text       TEXT NOT NULL,
  at         TEXT NOT NULL DEFAULT '',
  notes      TEXT NOT NULL DEFAULT '[]',     -- JSON: the checks shown for it
  funds      TEXT,                           -- JSON: the group's own money in it (bank, CIF, RF); NULL if none
  mode       TEXT                            -- 'upi': paid by UPI into the group's bank account; NULL: cash
);

CREATE TABLE IF NOT EXISTS entries (
  id         INTEGER PRIMARY KEY,
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  batch_id   INTEGER REFERENCES batches(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL,
  member_id  TEXT NOT NULL,
  type       TEXT NOT NULL CHECK (type IN ('saving', 'repay', 'interest', 'loan', 'fine', 'withdraw')),
  amount     REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS attendance (
  id         INTEGER PRIMARY KEY,
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  batch_id   INTEGER NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL,
  member_id  TEXT NOT NULL,
  present    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS register (       -- every member at every closed meeting: the ticks
  meeting_id    TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  member_id     TEXT NOT NULL,
  position      INTEGER NOT NULL,
  name          TEXT NOT NULL,
  present       INTEGER,                     -- 1 present, 0 absent, NULL not marked
  saving        REAL NOT NULL,
  repay         REAL NOT NULL,
  interest      REAL NOT NULL,
  loan          REAL NOT NULL,
  fine          REAL NOT NULL,
  withdraw      REAL NOT NULL DEFAULT 0,     -- savings paid back out to the member
  savings_after REAL NOT NULL,
  loan_after    REAL NOT NULL,
  PRIMARY KEY (meeting_id, member_id)
);

CREATE INDEX IF NOT EXISTS batches_by_meeting ON batches (meeting_id, position);
CREATE INDEX IF NOT EXISTS entries_by_meeting ON entries (meeting_id, position);
CREATE INDEX IF NOT EXISTS entries_by_member ON entries (member_id, type);
CREATE INDEX IF NOT EXISTS entries_by_batch ON entries (batch_id);
CREATE INDEX IF NOT EXISTS attendance_by_meeting ON attendance (meeting_id, position);
CREATE INDEX IF NOT EXISTS attendance_by_batch ON attendance (batch_id);
CREATE INDEX IF NOT EXISTS register_by_member ON register (member_id);
`;

function loadSqlite() {
  // Node prints a one-line "SQLite is experimental" notice on load; hide only that one.
  const emit = process.emitWarning;
  process.emitWarning = function (warning, ...rest) {
    const type = typeof rest[0] === 'string' ? rest[0] : rest[0] && rest[0].type;
    if (type === 'ExperimentalWarning' && /sqlite/i.test(String((warning && warning.message) || warning))) return undefined;
    return emit.call(process, warning, ...rest);
  };
  try {
    return require('node:sqlite');
  } catch (e) {
    return null;
  } finally {
    process.emitWarning = emit;
  }
}

class SqliteStore {
  constructor(file, sqlite) {
    this.kind = 'sqlite';
    this.file = file;
    this.db = new sqlite.DatabaseSync(file);
    const db = this.db;
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
    db.exec(SCHEMA);
    // Databases made before a column existed get it added here.
    const columns = (table) => db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!columns('shg').includes('meeting_frequency')) db.exec("ALTER TABLE shg ADD COLUMN meeting_frequency TEXT NOT NULL DEFAULT 'monthly'");
    if (!columns('shg').includes('loan_multiple')) db.exec('ALTER TABLE shg ADD COLUMN loan_multiple REAL NOT NULL DEFAULT 0');
    if (!columns('register').includes('withdraw')) db.exec('ALTER TABLE register ADD COLUMN withdraw REAL NOT NULL DEFAULT 0');
    if (!columns('meetings').includes('sig')) db.exec('ALTER TABLE meetings ADD COLUMN sig TEXT');
    if (!columns('shg').includes('loan_term')) db.exec('ALTER TABLE shg ADD COLUMN loan_term INTEGER NOT NULL DEFAULT 10');
    if (!columns('shg').includes('funds')) db.exec("ALTER TABLE shg ADD COLUMN funds TEXT NOT NULL DEFAULT '{}'");
    if (!columns('batches').includes('funds')) db.exec('ALTER TABLE batches ADD COLUMN funds TEXT');
    if (!columns('batches').includes('mode')) db.exec('ALTER TABLE batches ADD COLUMN mode TEXT');
    if (!columns('shg').includes('upi')) db.exec("ALTER TABLE shg ADD COLUMN upi TEXT NOT NULL DEFAULT ''");
    if (!columns('shg').includes('big_amount')) db.exec('ALTER TABLE shg ADD COLUMN big_amount REAL');
    if (!columns('meetings').includes('funds')) db.exec('ALTER TABLE meetings ADD COLUMN funds TEXT');
    // The entries table of older databases only allows the first five types: rebuild it with the same rows.
    const ent = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'entries'").get();
    if (ent && !ent.sql.includes("'withdraw'")) {
      db.exec('BEGIN IMMEDIATE');
      try {
        // The indexes go first: renamed along with the table, they would be dropped with it.
        db.exec('DROP INDEX IF EXISTS entries_by_meeting; DROP INDEX IF EXISTS entries_by_member; DROP INDEX IF EXISTS entries_by_batch;');
        db.exec('ALTER TABLE entries RENAME TO entries_old;');
        db.exec(SCHEMA);
        db.exec('INSERT INTO entries (id, meeting_id, batch_id, position, member_id, type, amount) SELECT id, meeting_id, batch_id, position, member_id, type, amount FROM entries_old; DROP TABLE entries_old;');
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    }
    // The group table of older databases only allows weekly, fortnightly and monthly meetings: rebuild it
    // with the same row so a group that meets every three months can be saved.
    const shg = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'shg'").get();
    if (shg && shg.sql.includes('CHECK (meeting_frequency') && !shg.sql.includes("'quarterly'")) {
      const cols = columns('shg').join(', ');
      db.exec('PRAGMA foreign_keys = OFF');
      db.exec('BEGIN IMMEDIATE');
      try {
        db.exec('ALTER TABLE shg RENAME TO shg_old;');
        db.exec(SCHEMA);
        db.exec(`INSERT INTO shg (${cols}) SELECT ${cols} FROM shg_old; DROP TABLE shg_old;`);
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      } finally {
        db.exec('PRAGMA foreign_keys = ON');
      }
    }
    // Databases rebuilt by the first version of the step above lost their entries indexes: put them back.
    db.exec(SCHEMA);
    const p = (sql) => db.prepare(sql);
    this.q = {
      meta: p('SELECT value FROM meta WHERE key = ?'),
      setMeta: p('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
      shg: p('SELECT * FROM shg WHERE id = 1'),
      members: p('SELECT * FROM members ORDER BY position'),
      meetings: p("SELECT * FROM meetings ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, position"),
      open: p("SELECT * FROM meetings WHERE status = 'open' LIMIT 1"),
      closed: p("SELECT id, sig, position FROM meetings WHERE status = 'closed'"),
      allBatches: p('SELECT * FROM batches ORDER BY position'),
      allEntries: p('SELECT * FROM entries ORDER BY position'),
      allAttendance: p('SELECT * FROM attendance ORDER BY position'),
      allRegister: p('SELECT * FROM register ORDER BY position'),
      batchesOf: p('SELECT * FROM batches WHERE meeting_id = ? ORDER BY position'),
      entriesOf: p('SELECT * FROM entries WHERE meeting_id = ? ORDER BY position'),
      attendanceOf: p('SELECT * FROM attendance WHERE meeting_id = ? ORDER BY position'),
      registerOf: p('SELECT * FROM register WHERE meeting_id = ? ORDER BY position'),
      group: p('INSERT INTO shg (id, name, village, monthly_saving, interest_rate_pct, meeting_frequency, loan_multiple, loan_term, opening_cash, funds, upi, big_amount) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'),
      member: p('INSERT INTO members (id, position, name, names, aliases, phone, savings, loan) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
      meeting: p(`INSERT INTO meetings (id, status, position, date, notes, started, started_at, closed_at,
        opening_cash, closing_cash, savings_total, loans_total, totals, sig, funds) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
      dropMeeting: p('DELETE FROM meetings WHERE id = ?'),
      setPosition: p('UPDATE meetings SET position = ? WHERE id = ?'),
      setSig: p('UPDATE meetings SET sig = ? WHERE id = ?'),
      batch: p('INSERT INTO batches (meeting_id, position, uid, text, at, notes, funds, mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
      entry: p('INSERT INTO entries (meeting_id, batch_id, position, member_id, type, amount) VALUES (?, ?, ?, ?, ?, ?)'),
      attend: p('INSERT INTO attendance (meeting_id, batch_id, position, member_id, present) VALUES (?, ?, ?, ?, ?)'),
      row: p(`INSERT INTO register (meeting_id, member_id, position, name, present, saving, repay, interest, loan, fine,
        withdraw, savings_after, loan_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    };
  }

  meta(key, fallback) {
    const row = this.q.meta.get(key);
    return row ? row.value : fallback;
  }

  rev() {
    return Number(this.meta('rev', '0'));
  }

  // The sentences, entries, attendance and register rows of some meetings (ids), or of all of them (null).
  children(ids) {
    const q = this.q;
    const parts = ids === null
      ? [[q.allEntries.all(), q.allAttendance.all(), q.allBatches.all(), q.allRegister.all()]]
      : ids.map((id) => [q.entriesOf.all(id), q.attendanceOf.all(id), q.batchesOf.all(id), q.registerOf.all(id)]);
    const push = (map, key, item) => { if (!map.has(key)) map.set(key, []); map.get(key).push(item); };
    const byBatch = new Map();
    const attendByBatch = new Map();
    const out = { batches: new Map(), flat: new Map(), rows: new Map() };
    for (const [entries, attendance, batches, register] of parts) {
      for (const e of entries) {
        const item = { memberId: e.member_id, type: e.type, amount: e.amount };
        if (e.batch_id === null) push(out.flat, e.meeting_id, item);
        else push(byBatch, e.batch_id, item);
      }
      for (const a of attendance) push(attendByBatch, a.batch_id, { memberId: a.member_id, present: a.present === 1 });
      for (const b of batches) {
        const item = {
          id: b.uid, text: b.text, at: b.at,
          entries: byBatch.get(b.id) || [], attendance: attendByBatch.get(b.id) || [], notes: col(b.notes, [], `batches ${b.id} notes`),
        };
        if (b.funds) item.funds = col(b.funds, [], `batches ${b.id} funds`, true);
        if (b.mode === 'upi') item.mode = 'upi';
        push(out.batches, b.meeting_id, item);
      }
      for (const r of register) {
        push(out.rows, r.meeting_id, {
          id: r.member_id, name: r.name, present: r.present === null ? null : r.present === 1,
          saving: r.saving, repay: r.repay, interest: r.interest, loan: r.loan, fine: r.fine, withdraw: r.withdraw,
          savingsAfter: r.savings_after, loanAfter: r.loan_after,
        });
      }
    }
    return out;
  }

  groupOf(g) {
    return {
      name: g.name, village: g.village, monthlySaving: g.monthly_saving, interestRatePct: g.interest_rate_pct,
      meetingFrequency: g.meeting_frequency, loanMultiple: g.loan_multiple || 0, loanTerm: g.loan_term || 10, openingCash: g.opening_cash,
      funds: S.groupFunds(col(g.funds, {}, 'shg funds', true), money),
      upi: g.upi || '',
      ...(g.big_amount === null || g.big_amount === undefined ? {} : { bigAmount: g.big_amount }),
      members: this.q.members.all().map((m) => ({
        id: m.id, name: m.name, names: col(m.names, {}, `members ${m.id} names`), aliases: col(m.aliases, [], `members ${m.id} aliases`), phone: m.phone, savings: m.savings, loan: m.loan,
      })),
    };
  }

  static openOf(m, kids) {
    if (!m) return { id: 'open', date: '', notes: '', started: false, startedAt: '', batches: [] };
    return { id: m.id, date: m.date, notes: m.notes, started: m.started === 1, startedAt: m.started_at, batches: kids.batches.get(m.id) || [] };
  }

  // The whole ledger, plus the fingerprint of every closed meeting. With `have` ({id: fingerprint}
  // of the meetings the asker already holds), those meetings come back as {id, stub: true, sig}.
  read(have) {
    const rev = this.rev();
    const updatedAt = this.meta('updated_at', '');
    const g = this.q.shg.get();
    if (!g) return { rev, updatedAt, state: null, sigs: {} };
    const app = col(this.meta('app', '{}'), {}, 'meta app');
    const want = isObj(have) ? have : null;
    const rows = this.q.meetings.all();
    const same = (m) => want !== null && m.status === 'closed' && Boolean(m.sig) && want[m.id] === m.sig;
    const full = rows.filter((m) => !same(m));
    // A few meetings are read one by one; most or all of them in one pass over each table.
    const kids = this.children(want && full.length <= 60 ? full.map((m) => m.id) : null);
    let open = null;
    const history = [];
    const sigs = {};
    for (const m of rows) {
      if (m.status === 'open') { open = m; continue; }
      if (same(m)) {
        history.push({ id: m.id, stub: true, sig: m.sig });
        sigs[m.id] = m.sig;
        continue;
      }
      const rec = {
        id: m.id, date: m.date, notes: m.notes, closedAt: m.closed_at,
        openingCash: m.opening_cash, closingCash: m.closing_cash, savingsTotal: m.savings_total, loansTotal: m.loans_total,
        totals: col(m.totals, {}, `meetings ${m.id} totals`, true), batches: kids.batches.get(m.id) || [], members: kids.rows.get(m.id) || [],
      };
      if (kids.flat.has(m.id)) rec.entries = kids.flat.get(m.id);
      if (m.funds) rec.funds = col(m.funds, {}, `meetings ${m.id} funds`, true);
      let sig = m.sig;
      if (!sig) { sig = L.recordSig(rec); this.q.setSig.run(sig, m.id); } // saved before fingerprints existed
      sigs[m.id] = sig;
      history.push(rec);
    }
    const state = {
      v: app.v || 5,
      epoch: app.epoch || '',
      updatedAt: app.updatedAt || 0,
      onboarded: app.onboarded === true,
      setupStep: app.setupStep || 0,
      group: this.groupOf(g),
      meeting: SqliteStore.openOf(open, kids),
      history,
      feed: col(this.meta('feed', '[]'), [], 'meta feed'),
      removed: app.removed || { batches: [], members: [] },
    };
    return { rev, updatedAt, state, sigs };
  }

  // Only the group, its members and the open meeting: what speech hints and SMS slips need.
  live() {
    const g = this.q.shg.get();
    if (!g) return null;
    const open = this.q.open.get();
    return { group: this.groupOf(g), meeting: SqliteStore.openOf(open, this.children(open ? [open.id] : [])) };
  }

  // Saves the ledger if nobody else saved since baseRev. Closed meetings that did not change are
  // left in place, so a save during a meeting writes only the group, its members and that meeting.
  write(baseRev, input, opts) {
    const s = normalize(keepStored(input, this.live()));
    const db = this.db;
    const q = this.q;
    db.exec('BEGIN IMMEDIATE');
    try {
      const rev = this.rev();
      const gen = generationRule(col(this.meta('app', '{}'), {}, 'meta app').epoch || '', s.epoch);
      if (gen === 'older') { db.exec('ROLLBACK'); return { ok: false, ...this.read(haveOf(s)) }; }
      const stored = new Map(q.closed.all().map((r) => [r.id, r]));
      // A stub must name a meeting stored here with that very fingerprint; otherwise the sender is out of date.
      const stale = s.history.some((h) => h.stub && (!stored.has(h.id) || stored.get(h.id).sig !== h.sig));
      if ((baseRev !== rev && gen !== 'newer') || stale) {
        db.exec('ROLLBACK');
        return { ok: false, ...this.read(haveOf(s)) };
      }
      const keep = new Set(s.history.map((h) => h.id));
      const dropped = [...stored.keys()].filter((id) => !keep.has(id));
      if (dropped.length) {
        // Closed meetings are removed only by Start over, which says so; a copy is kept aside first.
        if (!allowsDrop(opts, s) && gen !== 'newer') { db.exec('ROLLBACK'); throw new BadState('Refusing to delete closed meetings.'); }
        db.exec('COMMIT');
        this.backup(rev);
        db.exec('BEGIN IMMEDIATE');
        if (this.rev() !== rev) { db.exec('ROLLBACK'); return { ok: false, ...this.read(haveOf(s)) }; }
      }
      for (const id of dropped) q.dropMeeting.run(id);
      db.exec("DELETE FROM meetings WHERE status = 'open'; DELETE FROM members; DELETE FROM shg;");
      const g = s.group;
      q.group.run(g.name, g.village, g.monthlySaving, g.interestRatePct, g.meetingFrequency, g.loanMultiple, g.loanTerm, g.openingCash, JSON.stringify(g.funds), g.upi || '', g.bigAmount === undefined ? null : g.bigAmount);
      g.members.forEach((m, i) => q.member.run(m.id, i, m.name, JSON.stringify(m.names), JSON.stringify(m.aliases), m.phone, m.savings, m.loan));

      const saveBatches = (meetingId, batches) => batches.forEach((b, i) => {
        const batchId = Number(q.batch.run(meetingId, i, b.id, b.text, b.at, JSON.stringify(b.notes), b.funds ? JSON.stringify(b.funds) : null, b.mode === 'upi' ? 'upi' : null).lastInsertRowid);
        b.entries.forEach((e, j) => q.entry.run(meetingId, batchId, j, e.memberId, e.type, e.amount));
        b.attendance.forEach((a, j) => q.attend.run(meetingId, batchId, j, a.memberId, a.present ? 1 : 0));
      });

      const mt = s.meeting;
      q.meeting.run(mt.id, 'open', 0, mt.date, mt.notes, mt.started ? 1 : 0, mt.startedAt, '', null, null, null, null, null, null, null);
      saveBatches(mt.id, mt.batches);

      const sigs = {}; // fingerprints of the meetings sent in full, so the sender can send them as stubs next time
      s.history.forEach((h, i) => {
        const old = stored.get(h.id);
        const sig = h.stub ? h.sig : L.recordSig(h);
        if (!h.stub) sigs[h.id] = sig;
        if (old && old.sig === sig) {
          if (old.position !== i) q.setPosition.run(i, h.id);
          return;
        }
        if (old) q.dropMeeting.run(h.id);
        q.meeting.run(h.id, 'closed', i, h.date, h.notes, 1, '', h.closedAt, h.openingCash, h.closingCash, h.savingsTotal, h.loansTotal, JSON.stringify(h.totals), sig, h.funds ? JSON.stringify(h.funds) : null);
        saveBatches(h.id, h.batches);
        (h.entries || []).forEach((e, j) => q.entry.run(h.id, null, j, e.memberId, e.type, e.amount));
        h.members.forEach((r, j) => q.row.run(h.id, r.id, j, r.name, r.present === null ? null : r.present ? 1 : 0,
          r.saving, r.repay, r.interest, r.loan, r.fine, r.withdraw, r.savingsAfter, r.loanAfter));
      });

      const next = rev + 1;
      const updatedAt = new Date().toISOString();
      q.setMeta.run('rev', String(next));
      q.setMeta.run('updated_at', updatedAt);
      q.setMeta.run('app', JSON.stringify({ v: s.v, epoch: s.epoch, updatedAt: s.updatedAt, onboarded: s.onboarded, setupStep: s.setupStep, removed: s.removed }));
      q.setMeta.run('feed', JSON.stringify(s.feed));
      db.exec('COMMIT');
      return { ok: true, rev: next, updatedAt, sigs };
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch (ignored) { /* already rolled back */ }
      throw e;
    }
  }

  // A whole, consistent copy of the database, kept aside before Start over removes the meetings.
  backup(rev) {
    const dir = backupDir(this.file);
    fs.mkdirSync(dir, { recursive: true });
    const to = path.join(dir, `before-reset-${rev}-${Date.now()}.db`);
    this.db.exec(`VACUUM INTO '${to.replace(/'/g, "''")}'`);
    pruneBackups(dir);
  }

  close() {
    this.db.close();
  }
}

// ---------- JSON file (fallback) ----------
class JsonStore {
  constructor(file) {
    this.kind = 'json';
    this.file = file;
    this.data = { rev: 0, updatedAt: '', state: null };
    let text = null;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; } // no file yet: first start
    if (text !== null) {
      try {
        this.data = JSON.parse(text);
      } catch (e) {
        // A damaged file is kept aside, never overwritten by the next save.
        const aside = `${file}.corrupt-${Date.now()}`;
        fs.renameSync(file, aside);
        console.error(`The ledger file could not be read; it was kept as ${aside}. Starting with an empty ledger.`);
      }
    }
    this.sigMemo = new WeakMap(); // stored meetings are replaced, never edited, so a fingerprint stays right
  }

  sigOf(h) {
    let sig = this.sigMemo.get(h);
    if (!sig) { sig = L.recordSig(h); this.sigMemo.set(h, sig); }
    return sig;
  }

  rev() {
    return this.data.rev;
  }

  read(have) {
    const { rev, updatedAt, state } = this.data;
    if (!state) return { rev, updatedAt, state: null, sigs: {} };
    const want = isObj(have) ? have : null;
    const sigs = {};
    const history = state.history.map((h) => {
      const sig = this.sigOf(h);
      sigs[h.id] = sig;
      return want && want[h.id] === sig ? { id: h.id, stub: true, sig } : h;
    });
    return plain({ rev, updatedAt, state: { ...state, history }, sigs });
  }

  live() {
    const st = this.data.state;
    return st ? plain({ group: st.group, meeting: st.meeting }) : null;
  }

  write(baseRev, input, opts) {
    const s = normalize(keepStored(input, this.live()));
    const gen = generationRule((this.data.state && this.data.state.epoch) || '', s.epoch);
    if (gen === 'older') return { ok: false, ...this.read(haveOf(s)) };
    const before = new Map(((this.data.state && this.data.state.history) || []).map((h) => [h.id, h]));
    const stale = s.history.some((h) => h.stub && (!before.has(h.id) || this.sigOf(before.get(h.id)) !== h.sig));
    if ((baseRev !== this.data.rev && gen !== 'newer') || stale) return { ok: false, ...this.read(haveOf(s)) };
    const keep = new Set(s.history.map((h) => h.id));
    if ([...before.keys()].some((id) => !keep.has(id))) {
      if (!allowsDrop(opts, s) && gen !== 'newer') throw new BadState('Refusing to delete closed meetings.');
      if (fs.existsSync(this.file)) { fs.mkdirSync(backupDir(this.file), { recursive: true }); fs.copyFileSync(this.file, path.join(backupDir(this.file), `before-reset-${this.data.rev}-${Date.now()}.json`)); pruneBackups(backupDir(this.file)); }
    }
    const sigs = {};
    s.history = s.history.map((h) => {
      if (h.stub) return before.get(h.id);
      sigs[h.id] = L.recordSig(h);
      return h;
    });
    const next = { rev: this.data.rev + 1, updatedAt: new Date().toISOString(), state: s };
    const tmp = this.file + '.tmp';
    const fd = fs.openSync(tmp, 'w');
    try { fs.writeSync(fd, JSON.stringify(next)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); } // on disk before the swap: a power cut cannot leave half a ledger
    fs.renameSync(tmp, this.file); // replace in one step, never a half-written file
    this.data = next;
    for (const h of s.history) if (sigs[h.id]) this.sigMemo.set(h, sigs[h.id]);
    return { ok: true, rev: next.rev, updatedAt: next.updatedAt, sigs };
  }

  close() {}
}

function openStore(dir, opts) {
  fs.mkdirSync(dir, { recursive: true });
  const sqlite = opts && opts.kind === 'json' ? null : loadSqlite();
  if (sqlite) return new SqliteStore(path.join(dir, 'baithak.db'), sqlite);
  return new JsonStore(path.join(dir, 'baithak.json'));
}

module.exports = { openStore, normalize, BadState, DamagedRow, backupsToRemove };
