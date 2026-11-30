// Baithak storage: one self-help group per server.
// Uses SQLite (built into Node 22.5+, no install). On older Node it falls back
// to a JSON file with exactly the same behaviour, so the app always starts.
//
// The app sends its whole ledger on every change. Each save is checked against
// a revision number (so two phones cannot silently overwrite each other) and is
// written in one transaction (so a crash never leaves half a meeting).
'use strict';
const fs = require('fs');
const path = require('path');

const TYPES = ['saving', 'repay', 'interest', 'loan', 'fine'];
const TOTAL_KEYS = [...TYPES, 'present', 'absent', 'markedAbsent'];

// ---------- checking what the app sends ----------
class BadState extends Error {}
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const text = (v, max) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
const amount = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : 0);
const tri = (v) => (v === true ? true : v === false ? false : null);
const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : '');
const plain = (v) => JSON.parse(JSON.stringify(v)); // the exact form a JSON column gives back
// Ids end up in links and attributes in the app, so only letters, digits, - and _ are kept.
const safeId = (v) => text(v, 64).replace(/[^A-Za-z0-9_-]/g, '_');

function names(o) {
  const out = {};
  if (isObj(o)) for (const [k, v] of Object.entries(o)) if (typeof v === 'string' && v) out[k.slice(0, 8)] = v.slice(0, 80);
  return out;
}

function entries(raw) {
  return list(raw)
    .filter((e) => isObj(e) && TYPES.includes(e.type) && e.memberId && Number.isFinite(Number(e.amount)))
    .map((e) => ({ memberId: safeId(e.memberId), type: e.type, amount: Number(e.amount) }));
}

function attendance(raw) {
  return list(raw)
    .filter((a) => isObj(a) && a.memberId && typeof a.present === 'boolean')
    .map((a) => ({ memberId: safeId(a.memberId), present: a.present }));
}

function batches(raw) {
  return list(raw).filter(isObj).slice(0, 5000).map((b) => ({
    id: safeId(b.id),
    text: text(b.text, 2000),
    at: text(b.at, 40),
    entries: entries(b.entries),
    attendance: attendance(b.attendance),
    notes: plain(list(b.notes).filter(isObj)),
  }));
}

function totals(raw) {
  const t = isObj(raw) ? raw : {};
  const out = {};
  for (const k of TOTAL_KEYS) out[k] = amount(t[k]);
  return out;
}

// Each member's line in a closed meeting: the row of the register.
function register(raw) {
  const seen = new Set();
  const out = [];
  for (const r of list(raw)) {
    const id = isObj(r) ? safeId(r.id) : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const row = { id, name: text(r.name, 80), present: tri(r.present) };
    for (const k of TYPES) row[k] = amount(r[k]);
    row.savingsAfter = amount(r.savingsAfter);
    row.loanAfter = amount(r.loanAfter);
    out.push(row);
  }
  return out;
}

function members(raw) {
  const seen = new Set();
  const out = [];
  for (const m of list(raw)) {
    const id = isObj(m) ? safeId(m.id) : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: text(m.name, 80),
      names: names(m.names),
      aliases: list(m.aliases).filter((a) => typeof a === 'string').map((a) => a.slice(0, 80)).slice(0, 20),
      phone: text(m.phone, 20),
      savings: amount(m.savings),
      loan: amount(m.loan),
    });
  }
  return out.slice(0, 1000);
}

// Returns the ledger in one fixed shape, or throws BadState if it is not a ledger.
function normalize(s) {
  if (!isObj(s) || !isObj(s.group) || !Array.isArray(s.group.members) || !isObj(s.meeting) || !Array.isArray(s.history)) {
    throw new BadState('Not a Baithak ledger.');
  }
  const used = new Set();
  const uniqueId = (id, fallback) => {
    let v = safeId(id) || fallback;
    for (let n = 2; used.has(v); n++) v = `${safeId(id) || fallback}-${n}`;
    used.add(v);
    return v;
  };
  const g = s.group;
  const mt = s.meeting;
  const meeting = {
    id: uniqueId(mt.id, 'open'),
    date: day(mt.date),
    notes: text(mt.notes, 5000),
    started: typeof mt.started === 'boolean' ? mt.started : list(mt.batches).length > 0,
    startedAt: text(mt.startedAt, 40),
    batches: batches(mt.batches),
  };
  const history = s.history.filter(isObj).slice(0, 5000).map((h, i) => {
    const rec = {
      id: uniqueId(h.id, `m${i + 1}-${day(h.date) || 'x'}`),
      date: day(h.date),
      notes: text(h.notes, 5000),
      closedAt: text(h.closedAt, 40),
      openingCash: amount(h.openingCash),
      closingCash: amount(h.closingCash),
      savingsTotal: amount(h.savingsTotal),
      loansTotal: amount(h.loansTotal),
      totals: totals(h.totals),
      batches: batches(h.batches),
      members: register(h.members),
    };
    // meetings saved by older versions kept only a flat list of entries
    const flat = entries(h.entries);
    if (!rec.batches.length && flat.length) rec.entries = flat;
    return rec;
  });
  return {
    v: 5,
    updatedAt: amount(s.updatedAt),
    onboarded: s.onboarded === true,
    setupStep: Math.min(2, Math.max(0, Math.round(amount(s.setupStep)))),
    group: {
      name: text(g.name, 120),
      village: text(g.village, 120),
      monthlySaving: amount(g.monthlySaving),
      interestRatePct: amount(g.interestRatePct),
      meetingFrequency: ['weekly', 'fortnightly', 'monthly'].includes(g.meetingFrequency) ? g.meetingFrequency : 'monthly',
      openingCash: amount(g.openingCash),
      members: members(g.members),
    },
    meeting,
    history,
    feed: plain(list(s.feed).filter(isObj).slice(-200)),
    // ids removed on some device, so that merging two devices never brings them back
    removed: {
      batches: list(s.removed && s.removed.batches).map(safeId).filter(Boolean).slice(-2000),
      members: list(s.removed && s.removed.members).map(safeId).filter(Boolean).slice(-2000),
    },
  };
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
  meeting_frequency TEXT NOT NULL DEFAULT 'monthly' CHECK (meeting_frequency IN ('weekly', 'fortnightly', 'monthly')),
  opening_cash      REAL NOT NULL            -- cash before the open meeting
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
  totals        TEXT                         -- JSON: attendance and money totals
);

CREATE TABLE IF NOT EXISTS batches (        -- one sentence said or typed in a meeting
  id         INTEGER PRIMARY KEY,
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL,
  uid        TEXT NOT NULL DEFAULT '',
  text       TEXT NOT NULL,
  at         TEXT NOT NULL DEFAULT '',
  notes      TEXT NOT NULL DEFAULT '[]'      -- JSON: the checks shown for it
);

CREATE TABLE IF NOT EXISTS entries (
  id         INTEGER PRIMARY KEY,
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  batch_id   INTEGER REFERENCES batches(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL,
  member_id  TEXT NOT NULL,
  type       TEXT NOT NULL CHECK (type IN ('saving', 'repay', 'interest', 'loan', 'fine')),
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
  savings_after REAL NOT NULL,
  loan_after    REAL NOT NULL,
  PRIMARY KEY (meeting_id, member_id)
);

CREATE INDEX IF NOT EXISTS batches_by_meeting ON batches (meeting_id, position);
CREATE INDEX IF NOT EXISTS entries_by_meeting ON entries (meeting_id, position);
CREATE INDEX IF NOT EXISTS entries_by_member ON entries (member_id, type);
CREATE INDEX IF NOT EXISTS attendance_by_meeting ON attendance (meeting_id, position);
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
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
    this.db.exec(SCHEMA);
    // Databases made before a column existed get it added here.
    const columns = this.db.prepare('PRAGMA table_info(shg)').all().map((c) => c.name);
    if (!columns.includes('meeting_frequency')) this.db.exec("ALTER TABLE shg ADD COLUMN meeting_frequency TEXT NOT NULL DEFAULT 'monthly'");
    this.q = {
      meta: this.db.prepare('SELECT value FROM meta WHERE key = ?'),
      setMeta: this.db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
      group: this.db.prepare('INSERT INTO shg (id, name, village, monthly_saving, interest_rate_pct, meeting_frequency, opening_cash) VALUES (1, ?, ?, ?, ?, ?, ?)'),
      member: this.db.prepare('INSERT INTO members (id, position, name, names, aliases, phone, savings, loan) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
      meeting: this.db.prepare(`INSERT INTO meetings (id, status, position, date, notes, started, started_at, closed_at,
        opening_cash, closing_cash, savings_total, loans_total, totals) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
      batch: this.db.prepare('INSERT INTO batches (meeting_id, position, uid, text, at, notes) VALUES (?, ?, ?, ?, ?, ?)'),
      entry: this.db.prepare('INSERT INTO entries (meeting_id, batch_id, position, member_id, type, amount) VALUES (?, ?, ?, ?, ?, ?)'),
      attend: this.db.prepare('INSERT INTO attendance (meeting_id, batch_id, position, member_id, present) VALUES (?, ?, ?, ?, ?)'),
      row: this.db.prepare(`INSERT INTO register (meeting_id, member_id, position, name, present, saving, repay, interest, loan, fine,
        savings_after, loan_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    };
  }

  meta(key, fallback) {
    const row = this.q.meta.get(key);
    return row ? row.value : fallback;
  }

  rev() {
    return Number(this.meta('rev', '0'));
  }

  read() {
    const rev = this.rev();
    const updatedAt = this.meta('updated_at', '');
    const g = this.db.prepare('SELECT * FROM shg WHERE id = 1').get();
    if (!g) return { rev, updatedAt, state: null };
    const app = JSON.parse(this.meta('app', '{}'));
    const all = (sql) => this.db.prepare(sql).all();

    const byBatch = new Map();
    const flatByMeeting = new Map();
    const push = (map, key, item) => { if (!map.has(key)) map.set(key, []); map.get(key).push(item); };
    for (const e of all('SELECT * FROM entries ORDER BY position')) {
      const item = { memberId: e.member_id, type: e.type, amount: e.amount };
      if (e.batch_id === null) push(flatByMeeting, e.meeting_id, item);
      else push(byBatch, e.batch_id, item);
    }
    const attendByBatch = new Map();
    for (const a of all('SELECT * FROM attendance ORDER BY position')) push(attendByBatch, a.batch_id, { memberId: a.member_id, present: a.present === 1 });
    const batchesByMeeting = new Map();
    for (const b of all('SELECT * FROM batches ORDER BY position')) {
      push(batchesByMeeting, b.meeting_id, {
        id: b.uid, text: b.text, at: b.at,
        entries: byBatch.get(b.id) || [], attendance: attendByBatch.get(b.id) || [], notes: JSON.parse(b.notes),
      });
    }
    const rowsByMeeting = new Map();
    for (const r of all('SELECT * FROM register ORDER BY position')) {
      push(rowsByMeeting, r.meeting_id, {
        id: r.member_id, name: r.name, present: r.present === null ? null : r.present === 1,
        saving: r.saving, repay: r.repay, interest: r.interest, loan: r.loan, fine: r.fine,
        savingsAfter: r.savings_after, loanAfter: r.loan_after,
      });
    }

    let meeting = null;
    const history = [];
    for (const m of all("SELECT * FROM meetings ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, position")) {
      const own = batchesByMeeting.get(m.id) || [];
      if (m.status === 'open') {
        meeting = { id: m.id, date: m.date, notes: m.notes, started: m.started === 1, startedAt: m.started_at, batches: own };
        continue;
      }
      const rec = {
        id: m.id, date: m.date, notes: m.notes, closedAt: m.closed_at,
        openingCash: m.opening_cash, closingCash: m.closing_cash, savingsTotal: m.savings_total, loansTotal: m.loans_total,
        totals: JSON.parse(m.totals || '{}'), batches: own, members: rowsByMeeting.get(m.id) || [],
      };
      if (flatByMeeting.has(m.id)) rec.entries = flatByMeeting.get(m.id);
      history.push(rec);
    }

    const state = {
      v: app.v || 5,
      updatedAt: app.updatedAt || 0,
      onboarded: app.onboarded === true,
      setupStep: app.setupStep || 0,
      group: {
        name: g.name, village: g.village, monthlySaving: g.monthly_saving, interestRatePct: g.interest_rate_pct,
        meetingFrequency: g.meeting_frequency, openingCash: g.opening_cash,
        members: all('SELECT * FROM members ORDER BY position').map((m) => ({
          id: m.id, name: m.name, names: JSON.parse(m.names), aliases: JSON.parse(m.aliases), phone: m.phone, savings: m.savings, loan: m.loan,
        })),
      },
      meeting: meeting || { id: 'open', date: '', notes: '', started: false, startedAt: '', batches: [] },
      history,
      feed: JSON.parse(this.meta('feed', '[]')),
      removed: app.removed || { batches: [], members: [] },
    };
    return { rev, updatedAt, state };
  }

  // Saves the whole ledger if nobody else saved since baseRev.
  write(baseRev, input) {
    const s = normalize(input);
    const db = this.db;
    const q = this.q;
    db.exec('BEGIN IMMEDIATE');
    try {
      const rev = this.rev();
      if (baseRev !== rev) {
        db.exec('ROLLBACK');
        return { ok: false, ...this.read() };
      }
      db.exec('DELETE FROM register; DELETE FROM attendance; DELETE FROM entries; DELETE FROM batches; DELETE FROM meetings; DELETE FROM members; DELETE FROM shg;');
      const g = s.group;
      q.group.run(g.name, g.village, g.monthlySaving, g.interestRatePct, g.meetingFrequency, g.openingCash);
      g.members.forEach((m, i) => q.member.run(m.id, i, m.name, JSON.stringify(m.names), JSON.stringify(m.aliases), m.phone, m.savings, m.loan));

      const saveBatches = (meetingId, list) => list.forEach((b, i) => {
        const batchId = Number(q.batch.run(meetingId, i, b.id, b.text, b.at, JSON.stringify(b.notes)).lastInsertRowid);
        b.entries.forEach((e, j) => q.entry.run(meetingId, batchId, j, e.memberId, e.type, e.amount));
        b.attendance.forEach((a, j) => q.attend.run(meetingId, batchId, j, a.memberId, a.present ? 1 : 0));
      });

      const mt = s.meeting;
      q.meeting.run(mt.id, 'open', 0, mt.date, mt.notes, mt.started ? 1 : 0, mt.startedAt, '', null, null, null, null, null);
      saveBatches(mt.id, mt.batches);

      s.history.forEach((h, i) => {
        q.meeting.run(h.id, 'closed', i, h.date, h.notes, 1, '', h.closedAt, h.openingCash, h.closingCash, h.savingsTotal, h.loansTotal, JSON.stringify(h.totals));
        saveBatches(h.id, h.batches);
        (h.entries || []).forEach((e, j) => q.entry.run(h.id, null, j, e.memberId, e.type, e.amount));
        h.members.forEach((r, j) => q.row.run(h.id, r.id, j, r.name, r.present === null ? null : r.present ? 1 : 0,
          r.saving, r.repay, r.interest, r.loan, r.fine, r.savingsAfter, r.loanAfter));
      });

      const next = rev + 1;
      const updatedAt = new Date().toISOString();
      q.setMeta.run('rev', String(next));
      q.setMeta.run('updated_at', updatedAt);
      q.setMeta.run('app', JSON.stringify({ v: s.v, updatedAt: s.updatedAt, onboarded: s.onboarded, setupStep: s.setupStep, removed: s.removed }));
      q.setMeta.run('feed', JSON.stringify(s.feed));
      db.exec('COMMIT');
      return { ok: true, rev: next, updatedAt };
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch (ignored) { /* already rolled back */ }
      throw e;
    }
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
    try { this.data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* first start */ }
  }

  rev() {
    return this.data.rev;
  }

  read() {
    return plain(this.data);
  }

  write(baseRev, input) {
    const state = normalize(input);
    if (baseRev !== this.data.rev) return { ok: false, ...this.read() };
    const next = { rev: this.data.rev + 1, updatedAt: new Date().toISOString(), state };
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(next));
    fs.renameSync(tmp, this.file); // replace in one step, never a half-written file
    this.data = next;
    return { ok: true, rev: next.rev, updatedAt: next.updatedAt };
  }

  close() {}
}

function openStore(dir, opts) {
  fs.mkdirSync(dir, { recursive: true });
  const sqlite = opts && opts.kind === 'json' ? null : loadSqlite();
  if (sqlite) return new SqliteStore(path.join(dir, 'baithak.db'), sqlite);
  return new JsonStore(path.join(dir, 'baithak.json'));
}

module.exports = { openStore, normalize, BadState };
