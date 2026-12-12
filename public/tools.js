// Baithak tools: UPI links, password-sealed backups, the phone lock PIN, the activity log, field-test numbers,
// the voice check's scoring, member statements, the collection list and nicknames said aloud.
// Pure functions (crypto through Web Crypto, which browsers and Node 18+ both have). No DOM, no language text.
(function (root) {
  'use strict';
  const cryptoApi = () => (typeof crypto !== 'undefined' ? crypto : root.crypto);
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const toB64 = (bytes) => {
    let s = '';
    for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
    return btoa(s);
  };
  const fromB64 = (s) => Uint8Array.from(atob(String(s)), (c) => c.charCodeAt(0));
  const randomBytes = (n) => cryptoApi().getRandomValues(new Uint8Array(n));

  // ---------- UPI ----------
  // A UPI ID is name@bank. The link opens any UPI app with the group's ID and the exact amount filled in.
  // Paying through it changes nothing in Baithak: the payment is recorded only when it is said or typed.
  const VPA = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/;
  const validVpa = (v) => VPA.test(String(v || '').trim());
  function upiLink({ vpa, name, amount, note }) {
    const id = String(vpa || '').trim();
    if (!validVpa(id)) return null;
    const q = [`pa=${encodeURIComponent(id)}`];
    if (name) q.push(`pn=${encodeURIComponent(String(name).slice(0, 50))}`);
    const amt = Math.round(Number(amount) * 100) / 100;
    if (amt > 0) q.push(`am=${amt.toFixed(2)}`);
    q.push('cu=INR');
    if (note) q.push(`tn=${encodeURIComponent(String(note).slice(0, 50))}`);
    return `upi://pay?${q.join('&')}`;
  }

  // ---------- password-sealed backups ----------
  // A backup is the whole ledger in one file. With a password it is sealed with AES-256-GCM, the key made
  // from the password by PBKDF2-SHA-256 (200,000 rounds). A wrong password or a changed file is refused.
  const ITER = 200000;
  async function keyFrom(password, salt, iter, usage) {
    const base = await cryptoApi().subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveKey']);
    return cryptoApi().subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, usage);
  }
  async function sealBackup(data, password, when) {
    const head = { baithakBackup: 1, made: when || new Date().toISOString() };
    if (!password) return JSON.stringify({ ...head, data });
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const key = await keyFrom(password, salt, ITER, ['encrypt']);
    const sealed = await cryptoApi().subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(data)));
    return JSON.stringify({ ...head, enc: 'AES-GCM', kdf: 'PBKDF2-SHA256', iter: ITER, salt: toB64(salt), iv: toB64(iv), sealed: toB64(sealed) });
  }
  // Returns { data, sealed } or throws an Error whose message is 'not_backup', 'needs_password' or 'wrong_password'.
  async function openBackup(text, password) {
    let f = null;
    try { f = JSON.parse(text); } catch (e) { throw new Error('not_backup'); }
    if (!f || f.baithakBackup !== 1) throw new Error('not_backup');
    if (!f.enc) {
      if (!f.data || typeof f.data !== 'object') throw new Error('not_backup');
      return { data: f.data, sealed: false, made: f.made };
    }
    if (!password) throw new Error('needs_password');
    const iter = Number(f.iter);
    if (f.enc !== 'AES-GCM' || !(iter >= 100000 && iter <= 2000000)) throw new Error('not_backup');
    try {
      const key = await keyFrom(password, fromB64(f.salt), iter, ['decrypt']);
      const plain = await cryptoApi().subtle.decrypt({ name: 'AES-GCM', iv: fromB64(f.iv) }, key, fromB64(f.sealed));
      return { data: JSON.parse(dec.decode(plain)), sealed: true, made: f.made };
    } catch (e) { throw new Error('wrong_password'); }
  }

  // ---------- this phone's lock PIN ----------
  // Kept only as a PBKDF2 hash with a random salt, never as itself. Separate from the group's sync PIN.
  async function hashPin(pin, saltB64) {
    const salt = saltB64 ? fromB64(saltB64) : randomBytes(16);
    const base = await cryptoApi().subtle.importKey('raw', enc.encode(String(pin)), 'PBKDF2', false, ['deriveBits']);
    const bits = await cryptoApi().subtle.deriveBits({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, 256);
    return { salt: toB64(salt), hash: toB64(bits), iter: ITER };
  }
  async function checkPin(pin, rec) {
    if (!rec || !rec.salt || !rec.hash) return false;
    const h = await hashPin(pin, rec.salt);
    // compared in full, whatever the first wrong character
    let diff = h.hash.length ^ rec.hash.length;
    for (let i = 0; i < Math.max(h.hash.length, rec.hash.length); i++) diff |= (h.hash.charCodeAt(i) || 0) ^ (rec.hash.charCodeAt(i) || 0);
    return diff === 0;
  }
  // Five wrong tries in a row: wait 30 seconds (and 30 more for each further wrong try).
  function lockWait(tries, lastAt, now) {
    if (tries < 5) return 0;
    const until = lastAt + 30000 * (tries - 4);
    return Math.max(0, until - now);
  }
  const validLockPin = (p) => /^\d{4,8}$/.test(String(p || ''));

  // ---------- activity log ----------
  // Exports, shares, backups, restores, settings changes, PIN changes and wrong PINs, with the time.
  // Money needs no log: every sentence and closed meeting is already kept. The last 500 are kept.
  const LOG_MAX = 500;
  function logAdd(list, kind, detail, at) {
    const item = { at: at || new Date().toISOString(), kind: String(kind) };
    if (detail !== undefined && detail !== null && detail !== '') item.detail = String(detail).slice(0, 120);
    return [...(Array.isArray(list) ? list : []), item].slice(-LOG_MAX);
  }

  // ---------- field-test numbers ----------
  // Counted on the phone while the group uses Baithak: how long an entry takes from the mic to the ledger,
  // how often Baithak had to ask, and how often an entry was taken back or corrected. Times and counts only:
  // no names, amounts or words. Kept apart from the ledger and never in backups.
  const PILOT_MAX = 2000;
  function pilotAdd(list, ev) {
    const e = { at: ev.at || Date.now(), kind: ev.kind, lang: ev.lang || '' };
    if (Number.isFinite(ev.ms) && ev.ms >= 0) e.ms = Math.round(ev.ms);
    return [...(Array.isArray(list) ? list : []), e].slice(-PILOT_MAX);
  }
  const median = (xs) => {
    if (!xs.length) return null;
    const s = xs.slice().sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
  };
  function pilotSummary(list) {
    const ev = Array.isArray(list) ? list : [];
    const of = (k) => ev.filter((e) => e.kind === k);
    const entries = of('entry');
    const asked = of('asked').length;
    const corrected = of('corrected').length + of('undone').length;
    const spoken = entries.filter((e) => Number.isFinite(e.ms));
    const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : null);
    return {
      entries: entries.length,
      medianMs: median(spoken.map((e) => e.ms)),
      askedPct: pct(asked, entries.length + asked),
      correctedPct: pct(corrected, entries.length),
      asked, corrected, sentences: entries.length + asked,
    };
  }
  // only letters, digits, _ and -: nothing a spreadsheet could run as a formula, and no comma or quote
  const word = (v) => String(v == null ? '' : v).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30);
  function pilotCsv(list) {
    const rows = [['time', 'kind', 'language', 'milliseconds']];
    for (const e of Array.isArray(list) ? list : []) {
      const when = new Date(e && e.at);
      if (Number.isNaN(when.getTime())) continue;
      rows.push([when.toISOString(), word(e.kind), word(e.lang), Number.isFinite(e.ms) ? e.ms : '']);
    }
    return rows.map((r) => r.join(',')).join('\n');
  }

  // ---------- voice check ----------
  // Word error rate: the share of the card's words that speech got wrong (left out, changed or added).
  // Words are compared after normalize (the parser's: lower case, no punctuation, digits as digits).
  function wordErrors(ref, hyp, normalize) {
    const norm = normalize || ((s) => String(s || '').toLowerCase().replace(/[.,!?।:;"'()₹-]/g, ' '));
    const a = norm(ref).split(/\s+/).filter(Boolean);
    const b = norm(hyp).split(/\s+/).filter(Boolean);
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    return { errors: d[a.length][b.length], words: a.length };
  }
  // What a sentence means for the ledger, in a form two readings can be compared by.
  function meaning(parsed) {
    if (!parsed) return '';
    if (parsed.command) return 'cmd:' + parsed.command;
    const e = (parsed.entries || []).map((x) => `${x.memberId}:${x.type}:${x.amount}`).sort();
    const a = (parsed.attendance || []).map((x) => `${x.memberId}:${x.present ? 'p' : 'a'}`).sort();
    return [...e, ...a].join('|');
  }
  // Compares words by sound, so a word heard in another script ("बचत" for "bachat") is not counted wrong.
  // P is the parser (normalizeText, romanize, phoneticKey). Digits stay digits.
  const soundWords = (P) => (s) => P.normalizeText(s).split(' ').filter(Boolean)
    .map((w) => (/^\d+$/.test(w) ? w : (P.phoneticKey(P.romanize(w)) || w).replace(/(.{3,})a$/, '$1'))).join(' ');
  // One card read aloud: card text, what speech heard, and both parsed. right: the ledger would be the same.
  function scoreCard(card, heard, parse, normalize) {
    const we = wordErrors(card, heard, normalize);
    const want = meaning(parse(card));
    const got = meaning(parse(heard || ''));
    return { card, heard: heard || '', errors: we.errors, words: we.words, right: Boolean(want) && want === got, silent: !heard };
  }
  function voiceSummary(results) {
    const rs = Array.isArray(results) ? results : [];
    const words = rs.reduce((n, r) => n + r.words, 0);
    const errors = rs.reduce((n, r) => n + r.errors, 0);
    return { cards: rs.length, right: rs.filter((r) => r.right).length, wer: words ? Math.round((errors / words) * 1000) / 10 : null };
  }

  // ---------- member statement ----------
  // Her lines at each closed meeting between two dates (inclusive), and today's if it falls in the range.
  // rowsOf(record) gives each member's line at a closed meeting (ledger.recordRows).
  const TYPES = ['saving', 'repay', 'interest', 'loan', 'fine', 'withdraw'];
  function statement(history, memberId, from, to, rowsOf, today) {
    const inRange = (d) => (!from || d >= from) && (!to || d <= to);
    const lines = [];
    for (const h of (history || []).slice().reverse()) {
      if (!inRange(h.date)) continue;
      const r = rowsOf(h)[memberId];
      if (!r) continue;
      const line = { date: h.date, present: r.present !== false };
      for (const t of TYPES) line[t] = r[t] || 0;
      lines.push(line);
    }
    if (today && today.row && inRange(today.date)) {
      const line = { date: today.date, present: today.row.attendance !== false, open: true };
      for (const t of TYPES) line[t] = today.row[t] || 0;
      if (TYPES.some((t) => line[t] > 0) || today.row.attendance !== null) lines.push(line);
    }
    const totals = Object.fromEntries(TYPES.map((t) => [t, lines.reduce((n, l) => n + l[t], 0)]));
    return { lines, totals };
  }

  // ---------- collection list ----------
  // Everyone who still owes, the most overdue first: from the repayment schedule (ledger.repaySchedule).
  function collectionList(group, schedule) {
    const out = [];
    for (const m of group.members) {
      const r = schedule.rows[m.id];
      if (!r || !(r.loan > 0)) continue;
      const interestLeft = Math.max(0, (r.interest || 0) - (r.interestPaid || 0));
      out.push({ id: m.id, owed: r.loan, dueNow: r.left || 0, overdue: r.overdue || 0, missed: r.missed || 0, interestLeft, phone: m.phone || '' });
    }
    return out.sort((a, b) => b.missed - a.missed || b.overdue - a.overdue || b.dueNow - a.dueNow || b.owed - a.owed);
  }
  // wa.me wants the number with its country code and no plus or spaces. Indian mobiles: 10 digits from 6-9.
  function waNumber(phone) {
    const d = String(phone || '').replace(/\D/g, '').replace(/^0+/, '');
    if (/^[6-9]\d{9}$/.test(d)) return '91' + d;
    if (/^91[6-9]\d{9}$/.test(d)) return d;
    return '';
  }

  // ---------- nicknames said aloud ----------
  // "Sunita ko Sunu bhi kehte hain", "Sunita ka doosra naam Sunu hai", "सुनीता को सुनु भी कहते हैं",
  // "Sunita is also called Sunu", "call Sunita Sunu too". Returns { name, nickname } (the words as said) or null.
  const NICK = [
    /^(.+?)\s+(?:ko|को)\s+(.+?)\s+(?:bhi|भी)\s+(?:kehte|kahte|kahate|bulate|bolte|कहते|बुलाते|बोलते)(?:\s+(?:hain|hai|हैं|है))?$/i,
    /^(.+?)\s+(?:ka|की|ki|का)\s+(?:doosra|dusra|dusara|दूसरा|दुसरा)\s+(?:naam|नाम)\s+(.+?)(?:\s+(?:hai|है))?$/i,
    /^(.+?)\s+is\s+also\s+called\s+(.+)$/i,
    /^call\s+(.+?)\s+(.+?)\s+(?:too|also)$/i,
    /^(.+?)\s+(?:la|ला)\s+(.+?)\s+(?:pan|पण)\s+(?:mhanatat|म्हणतात)$/i,
  ];
  function nicknameSentence(text) {
    const t = String(text || '').trim().replace(/[.!?।]+$/, '').replace(/\s+/g, ' ');
    for (const re of NICK) {
      const m = t.match(re);
      if (!m) continue;
      const name = m[1].trim();
      const nick = m[2].trim();
      if (!name || !nick || nick.split(' ').length > 3 || name.split(' ').length > 4 || /\d/.test(nick)) return null;
      return { name, nickname: nick };
    }
    return null;
  }

  const api = { validVpa, upiLink, sealBackup, openBackup, hashPin, checkPin, lockWait, validLockPin, logAdd, LOG_MAX, pilotAdd, pilotSummary, pilotCsv,
    wordErrors, soundWords, meaning, scoreCard, voiceSummary, statement, collectionList, waNumber, nicknameSentence };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BaithakTools = api;
})(typeof self !== 'undefined' ? self : this);
