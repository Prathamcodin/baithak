// Baithak app: router, pages, voice engine and state.
(function () {
  'use strict';
  const P = window.BaithakParser;
  const PB = window.BaithakPassbook;
  const L = window.BaithakLedger;
  const I = window.BaithakI18n;
  const STORE_KEY = 'baithak.v5';
  const OLD_KEYS = ['baithak.v4'];
  const SYNC_KEY = 'baithak.sync'; // older versions kept the sync state here; it now lives in STORE_KEY
  const MEETING_KEY = 'baithak.mt.'; // one closed meeting per key, so a save rewrites only what changed
  const $ = (id) => document.getElementById(id);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // One spreadsheet cell. Text that a spreadsheet would run as a formula (=, +, -, @, or a tab or
  // return first, even after spaces) is written with a leading apostrophe; numbers stay numbers.
  const csvCell = (v) => {
    let t = String(v == null ? '' : v);
    if (typeof v === 'string' && /^\s*[=+\-@\t\r]/.test(t)) t = "'" + t;
    return `"${t.replace(/"/g, '""')}"`;
  };
  const R = I.rupees;
  // a figure in the NGO strip: long amounts (crores) shrink to fit instead of breaking mid-number
  const stripB = (txt) => `<b class="${txt.length >= 13 ? 'fit-xl' : txt.length >= 10 ? 'fit-l' : ''}">${esc(txt)}</b>`;
  const T = window.BaithakTools;
  // Kept on this phone only, never synced or in backups of the ledger: the activity log, the field-test
  // numbers, the voice-check results and the phone lock.
  const LOG_KEY = 'baithak.activity';
  const PILOT_KEY = 'baithak.pilot';
  const VC_KEY = 'baithak.voicecheck';
  const LOCK_KEY = 'baithak.lock';
  const readJson = (key, dflt) => { try { const v = JSON.parse(localStorage.getItem(key)); return v === null || v === undefined ? dflt : v; } catch (e) { return dflt; } };
  const writeJson = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* storage full: kept for this visit only */ } };
  const logAct = (kind, detail) => writeJson(LOG_KEY, T.logAdd(readJson(LOG_KEY, []), kind, detail));
  const pilot = (kind, ms) => writeJson(PILOT_KEY, T.pilotAdd(readJson(PILOT_KEY, []), { kind, ms, lang: state.lang }));
  // Entries of this many rupees or more need a clear yes, even with "Is this right?" off. Not set: ₹5,000; 0: off.
  const bigLimit = (g) => (g.bigAmount === undefined || g.bigAmount === null ? 5000 : Math.max(0, Number(g.bigAmount) || 0));
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- icons ----------
  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M19 11a7 7 0 0 1-14 0M12 18v3"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/>',
    org: '<path d="M3 21h18M5 21V10l7-5 7 5v11M9 21v-5h6v5M10 12h4"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    sound: '<path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
    mute: '<path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="m22 9-6 6M16 9l6 6"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
    send: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    wallet: '<path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2Z"/><circle cx="16" cy="14.5" r="1.2"/>',
    piggy: '<path d="M5 11a7 6 0 0 1 13-2h2v4l-2 1v3h-3v-2H9v2H6v-3a6 6 0 0 1-1-3Z"/><circle cx="15" cy="10.5" r=".8"/>',
    repay: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    coin: '<path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>',
    alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 4.9.8c0 1.7-2.4 2.2-2.4 3.7M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    check: '<path d="m5 12 5 5L20 7"/>',
    checkc: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    sms: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    left: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/>',
    play: '<path d="M7 5v14l12-7L7 5Z"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.9 9 4.75 4.75 0 0 1 17 18.5H7Z"/><path d="m9.5 13.5 2 2 3.5-3.5"/>',
    cloudoff: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.9 9 4.75 4.75 0 0 1 17 18.5H7Z"/><path d="m3 3 18 18"/>',
    device: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    wave: '<path d="M3 12h1.5M7 8v8M11 4.5v15M15 8v8M19 10.5v3M21.5 12H20"/>',
    note: '<path d="M5 3h10l4 4v14H5Z"/><path d="M15 3v4h4M8.5 12h7M8.5 16h5"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
    down: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    up: '<path d="M6 15l6-6 6 6"/>',
    dn: '<path d="M6 9l6 6 6-6"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    register: '<rect x="3" y="3.5" width="18" height="17" rx="2.5"/><path d="M3 9h18M9 9v11.5"/><path d="m12.5 15 1.8 1.8 3.4-3.6"/>',
  };
  const icon = (name) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  // Nav icons that can draw themselves in when their page opens (idea from Skiper UI "Animated icons", skiper99).
  const drawIcon = (name) => icon(name).replace(/<(path|circle|rect)\b/g, '<$1 pathLength="1"');
  // Speaker with three level bars: dots when replies are off, bars when on, bouncing while a reply plays
  // (idea from Skiper UI "Music toggle btn", skiper25).
  const speakerIcon = () => '<svg class="i spk" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z"/>'
    + '<path class="spk-b" d="M15 9.5v5"/><path class="spk-b" d="M18 7v10"/><path class="spk-b" d="M21 10v4"/></svg>';
  const AVATAR = ['#0b7a6c', '#6c4cf1', '#c2255c', '#c2410c', '#2563eb', '#15803d', '#c0359b', '#b45309', '#0e7490', '#7c3aed']; // white initials at 4.5:1 or more
  const NOTE_ICON = { warn: 'alert', ask: 'help', info: 'info', ok: 'checkc' };

  // ---------- state ----------
  // Everything starts empty: the user creates the group and its members.
  const emptyGroup = () => ({ name: '', village: '', monthlySaving: 100, interestRatePct: 2, meetingFrequency: 'monthly', loanMultiple: 0, openingCash: 0, members: [] });
  const FREQS = ['weekly', 'fortnightly', 'monthly', 'quarterly'];
  const freqOptions = (g) => FREQS.map((f) => `<option value="${f}"${(g.meetingFrequency || 'monthly') === f ? ' selected' : ''}>${esc(tt('freq_' + f))}</option>`).join('');
  // "Is this right?" (each entry read back, the member says haan or nahi) is on unless it was turned off on
  // this phone. The choice has its own key, so phones that kept the old default (off) have it on.
  const CONFIRM_KEY = 'baithak.confirm';
  // Hands-free: after each reply is read out, the mic opens again by itself. A choice of this phone only.
  const HANDS_KEY = 'baithak.handsfree';
  let handsFree = (() => { try { return localStorage.getItem(HANDS_KEY) === 'on'; } catch (e) { return false; } })();
  const confirmPref = () => { try { return localStorage.getItem(CONFIRM_KEY) !== 'off'; } catch (e) { return true; } };
  const fresh = (lang) => ({ v: 5, group: emptyGroup(), meeting: L.nextMeeting(), history: [], feed: [],
    removed: { batches: [], members: [] }, lang: lang || 'hi', speak: true, confirm: confirmPref(), onboarded: false, setupStep: 0, updatedAt: 0 });
  const newId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const uid = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // Adds names typed or spoken; several can be separated by commas. Returns how many were added.
  // A name said into the mic is never added straight away: speech writes the commonest word it knows
  // ("Swami" for Soumy) and often adds a full stop, which would split one name into two. What it heard goes
  // into the name box with its other guesses as buttons; she checks the spelling and taps Add.
  const SPOKEN_FILLER = new Set(['mera', 'meri', 'mere', 'naam', 'name', 'my', 'is', 'hai', 'he', 'ji', 'jee', 'didi', 'behen', 'bahan',
    'मेरा', 'मेरी', 'नाम', 'है', 'जी', 'दीदी', 'बहन', 'माझे', 'माझं', 'नाव', 'आहे', 'আমার', 'নাম', 'என்', 'பெயர்', 'నా', 'పేరు', 'ನನ್ನ', 'ಹೆಸರು']);
  function spokenName(t) {
    const c = P.cleanName(t);
    if (!c) return '';
    const words = c.split(' ').filter((w) => !SPOKEN_FILLER.has(w.toLowerCase()));
    return words.length ? words.join(' ') : c;
  }
  function heardNames(text, options) {
    const seen = new Set();
    return [text, ...(options || [])].map(spokenName).filter((n) => {
      const k = n && P.normalizeWord(n);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    }).slice(0, 3);
  }
  // Fills the name box from the mic and shows speech's other guesses as buttons under it (in `box`).
  // Returns a getter for what was heard, kept with the member when she is added.
  function nameByVoice(input, mic, box) {
    let heard = [];
    const show = () => {
      box.innerHTML = heard.length ? `<div class="pick-row"><small>${esc(tt(heard.length > 1 ? 'heard_pick' : 'heard_check'))}</small>${heard.length > 1
        ? `<div class="pick-btns">${heard.map((n, i) => `<button type="button" class="btn ghost sm" data-heard="${i}">${esc(n)}</button>`).join('')}</div>` : ''}</div>` : '';
      box.querySelectorAll('[data-heard]').forEach((b) => { b.onclick = () => { input.value = heard[Number(b.dataset.heard)]; input.focus(); }; });
    };
    mic.onclick = () => listenOnce((text, options) => {
      heard = heardNames(text, options);
      if (!heard.length) { toast(tt('not_a_name')); return; }
      input.value = heard[0];
      show();
      input.focus();
    }, (on) => {
      mic.classList.toggle('on', on === true);
      mic.classList.toggle('busy', on === 'busy');
      mic.setAttribute('aria-busy', on === 'busy' ? 'true' : 'false');
      input.placeholder = on === 'busy' ? tt('transcribing') : on ? tt('say_name') : tt('member_name');
    });
    return { heard: () => heard, clear: () => { heard = []; show(); } };
  }

  function addMembers(text, heard) {
    const raw = String(text).split(/[,\n;،।.]+|\s+(?:aur|and|और|आणि|আর|এবং|மற்றும்|మరియు)\s+/i).map((x) => x.trim()).filter(Boolean);
    const names = raw.map(P.cleanName).filter(Boolean);
    if (!names.length) { toast(tt('not_a_name')); return 0; }
    let added = 0;
    const dup = [];
    const bad = raw.filter((x) => !P.cleanName(x)); // "123": nothing in it is a name
    for (const name of names) {
      const key = P.phoneticKey(name);
      const exists = state.group.members.some((m) => P.normalizeWord(m.name) === P.normalizeWord(name) || (key.length > 2 && P.phoneticKey(m.name) === key));
      if (exists) { dup.push(name); continue; }
      state.group.members.push({ id: newId(), name, names: {}, aliases: [], savings: 0, loan: 0 });
      added++;
    }
    // One name added after the mic heard it: speech's other spellings ("Swami" when she corrected it to Soumy)
    // are kept as other ways of saying her name, so the same mishearing finds her in a meeting.
    if (added === 1 && names.length === 1 && heard && heard.length) {
      const m = state.group.members[state.group.members.length - 1];
      const others = state.group.members.filter((x) => x !== m);
      const own = P.normalizeWord(m.name);
      m.aliases = heard.filter((h) => {
        if (P.normalizeWord(h) === own) return false;
        const hit = P.findMember(h, others); // never a word that already means someone else
        return !(hit && !hit.fuzzy);
      }).slice(0, 5);
    }
    if (added) save();
    // One message for everything left out, so a repeated or mistyped name never just disappears.
    const skipped = [dup.length ? tt('names_dup', { list: dup.join(', ') }) : '', bad.length ? tt('names_bad', { list: bad.join(', ') }) : ''].filter(Boolean);
    if (skipped.length) setTimeout(() => toast(skipped.join(' · ')), 0);
    return added;
  }
  function removeMember(id) {
    state.group.members = state.group.members.filter((m) => m.id !== id);
    remember('members', id);
    for (const b of state.meeting.batches) {
      const n = b.entries.length + b.attendance.length;
      b.entries = b.entries.filter((e) => e.memberId !== id);
      b.attendance = b.attendance.filter((a) => a.memberId !== id);
      if (b.entries.length + b.attendance.length !== n) renewBatch(b);
    }
    state.meeting.batches = state.meeting.batches.filter((b) => b.entries.length || b.attendance.length || (b.funds || []).length);
    save();
  }
  // Removed sentences and members are remembered so that merging with another device never brings them back.
  function remember(kind, id) {
    const list = state.removed[kind];
    if (!list.includes(id)) list.push(id);
    if (list.length > 2000) list.splice(0, list.length - 2000);
  }
  // A sentence that changed is synced as a new one: the old version is remembered as removed.
  function renewBatch(b) {
    const old = b.id;
    remember('batches', old);
    b.id = uid('b');
    for (const f of state.feed) if (f.batchId === old) f.batchId = b.id;
  }
  // Fingerprints of closed meetings, kept per meeting object (see L.recordSig). A closed meeting only
  // ever changes its notes in place; anything else that changes one replaces it, so the notes and the
  // lists are checked along with the object.
  const sigMemo = new WeakMap();
  function sigOf(h) {
    const hit = sigMemo.get(h);
    if (hit && hit.notes === h.notes && hit.batches === h.batches && hit.members === h.members) return hit.sig;
    const sig = L.recordSig(h);
    sigMemo.set(h, { notes: h.notes, batches: h.batches, members: h.members, sig });
    return sig;
  }
  // ---------- seals ----------
  // Each closed meeting's seal (L.sealChain) goes out in its WhatsApp summary. Each phone also keeps the
  // hash of every closed meeting the first time it sees it: if that meeting later arrives changed, from
  // the server or another phone, this phone says so. Every member's phone is a witness.
  const hashMemo = new WeakMap();
  function hashOf(h) {
    const hit = hashMemo.get(h);
    if (hit && hit.batches === h.batches && hit.members === h.members) return hit.hash;
    const hash = L.recordHash(h);
    hashMemo.set(h, { batches: h.batches, members: h.members, hash });
    return hash;
  }
  const hashReady = (h) => { const hit = hashMemo.get(h); return Boolean(hit && hit.batches === h.batches && hit.members === h.members); };
  // Hashing years of meetings takes a moment on a cheap phone, so Home does it a few meetings at a
  // time in the background and shows a warning once it is done; a meeting's own page checks at once.
  let warming = false;
  function warmHashes() {
    if (warming) return;
    warming = true;
    const todo = state.history.filter((h) => !hashReady(h));
    const step = () => {
      for (const h of todo.splice(0, 8)) hashOf(h);
      if (todo.length) { setTimeout(step, 0); return; }
      warming = false;
      if (route().page === 'home' && witnessCheck().changed.size) render();
    };
    setTimeout(step, 0);
  }
  const WITNESS_KEY = 'baithak_witness';
  let witnessed = null;
  function witnessCheck(lazy) {
    if (lazy && !state.history.every(hashReady)) { warmHashes(); return { seals: new Map(), changed: new Map() }; }
    if (!witnessed) { try { witnessed = JSON.parse(localStorage.getItem(WITNESS_KEY) || '{}') || {}; } catch (e) { witnessed = {}; } }
    const seals = L.sealChain(state.history, hashOf);
    const changed = new Map();
    let added = false;
    for (const h of state.history) {
      const seen = witnessed[h.id];
      const now = seals.get(h.id);
      if (!seen) { witnessed[h.id] = { h: now.hash, s: now.seal, at: L.localDate() }; added = true; }
      else if (seen.h !== now.hash) changed.set(h.id, { was: seen, now });
    }
    if (added) { try { localStorage.setItem(WITNESS_KEY, JSON.stringify(witnessed)); } catch (e) { /* storage full: checked again next time */ } }
    return { seals, changed };
  }
  function acceptChange(id) {
    const { seals } = witnessCheck();
    const now = seals.get(id);
    if (now) witnessed[id] = { h: now.hash, s: now.seal, at: L.localDate() };
    try { localStorage.setItem(WITNESS_KEY, JSON.stringify(witnessed)); } catch (e) { /* ignore */ }
    render();
  }
  let changeNo = 0;
  let storedSigs = {}; // closed meetings written on this device: id -> fingerprint of what was written
  let embeddedSync = null;
  const loadedSigs = new Map(); // meeting read from this device -> { sig, id, date } stored with it
  const raw = load();
  // A large amount still waiting for its yes when the app was closed or reloaded: asked again below
  // (repair() drops the question from the feed, and without this the amount would stand with no yes).
  const bigWaiting = (() => {
    const f = raw && Array.isArray(raw.feed) ? raw.feed[raw.feed.length - 1] : null;
    // hold: Gemini's reading, which waits for its yes the same way
    const n = f && f.batchId && Array.isArray(f.notes) ? f.notes.find((x) => x && (x.code === 'big_q' || (x.code === 'confirm_q' && x.hold === true))) : null;
    return n ? { id: f.batchId, note: n } : null;
  })();
  const loaded = repair(raw);
  // A fingerprint read with a meeting is used only if repair() left the meeting as it was written.
  if (loaded) for (const h of loaded.history) {
    const k = loadedSigs.get(h);
    if (k && k.id === h.id && k.date === h.date) sigMemo.set(h, { notes: h.notes, batches: h.batches, members: h.members, sig: k.sig });
  }
  loadedSigs.clear();
  let state = loaded || fresh();
  state.confirm = confirmPref(); // phones that kept the old default (off) now have it on
  let sync = loadSync(Boolean(loaded));
  function load() {
    for (const key of [STORE_KEY, ...OLD_KEYS]) {
      let raw = null;
      try {
        raw = localStorage.getItem(key);
        if (!raw) continue;
        const st = JSON.parse(raw);
        if (st && Array.isArray(st.historyIds)) {
          // Closed meetings are kept one per key. One that cannot be read comes back from the server; its
          // key is left as it is (never deleted by the next save), so nothing is thrown away on this phone.
          const unread = [];
          st.history = st.historyIds.map((id) => {
            let h = null;
            try { h = JSON.parse(localStorage.getItem(MEETING_KEY + id)); } catch (e) { h = null; }
            if (!h || typeof h !== 'object' || Array.isArray(h)) { unread.push(id); return null; }
            return h;
          }).filter(Boolean);
          storedSigs = st.historySigs && typeof st.historySigs === 'object' ? st.historySigs : {};
          for (const id of unread) delete storedSigs[id];
          for (const h of st.history) {
            if (typeof h._sig === 'string') loadedSigs.set(h, { sig: h._sig, id: h.id, date: h.date });
            else delete storedSigs[h.id]; // saved by an older version: written again, with its fingerprint, at the next save
            delete h._sig;
          }
          embeddedSync = st.sync || null;
          delete st.historyIds;
          delete st.historySigs;
          delete st.sync;
        }
        return st;
      } catch (e) { // unreadable: a copy is kept aside before the next save writes over it, then the next key is tried
        if (raw) { try { localStorage.setItem('baithak.unreadable', raw); } catch (e2) { /* no room */ } }
      }
    }
    return null;
  }
  function loadSync(hadLocal) {
    let v = embeddedSync;
    if (!v) { try { v = JSON.parse(localStorage.getItem(SYNC_KEY)); } catch (e) { v = null; } }
    if (v && Number.isInteger(v.rev)) return { rev: v.rev, dirty: Boolean(v.dirty), sigs: v.sigs && typeof v.sigs === 'object' ? v.sigs : {} };
    return { rev: 0, dirty: hadLocal, sigs: {} }; // data from before the database existed has never been sent
  }
  // Brings data saved by older versions up to date: cleans names ("Mohan." or "."), gives every
  // meeting and sentence an id, and no longer reuses the last closing day as the next meeting's date.
  function repair(st) {
    if (!st || typeof st !== 'object' || !st.group || !Array.isArray(st.group.members)) return null;
    if (!st.meeting || !Array.isArray(st.meeting.batches)) st.meeting = L.nextMeeting();
    const mt = st.meeting;
    const dropped = new Set();
    // Ids are written into the page and the server's records: a copy with a strange one is not taken.
    if (st.group.members.some((m) => m && typeof m === 'object' && !/^[A-Za-z0-9_-]{1,64}$/.test(String(m.id)))) return null;
    st.group.members = st.group.members.filter((m) => {
      if (!m || typeof m !== 'object') return false;
      const clean = P.cleanName(m.name);
      if (clean) m.name = clean;
      else if ((m.savings || 0) > 0 || (m.loan || 0) > 0) m.name = '?';
      else { dropped.add(m.id); return false; }
      if (!m.names || typeof m.names !== 'object') m.names = {};
      if (!Array.isArray(m.aliases)) m.aliases = [];
      if (typeof m.phone !== 'string') m.phone = m.phone ? String(m.phone) : '';
      return true;
    });
    // Lines for members who are gone (dropped here, or removed on another device) are dropped too.
    const known = new Set(st.group.members.map((m) => m.id));
    for (const b of mt.batches) {
      b.entries = (Array.isArray(b.entries) ? b.entries : []).filter((e) => e && known.has(e.memberId));
      b.attendance = (Array.isArray(b.attendance) ? b.attendance : []).filter((a) => a && known.has(a.memberId));
      if (!Array.isArray(b.notes)) b.notes = [];
    }
    mt.batches = mt.batches.filter((b) => b.entries.length || b.attendance.length || (b.funds || []).length);
    if (!mt.id) mt.id = uid('mt');
    if (typeof mt.notes !== 'string') mt.notes = '';
    mt.started = mt.batches.length > 0 || mt.started === true;
    if (mt.started && !mt.date) mt.date = L.localDate();
    // A meeting started earlier but with nothing in it (say, only a balance was asked) moves to today.
    if (mt.started && !mt.batches.length && !mt.notes.trim() && mt.date < L.localDate()) mt.date = L.localDate();
    if (!FREQS.includes(st.group.meetingFrequency)) st.group.meetingFrequency = 'monthly';
    if (!(Number(st.group.loanMultiple) >= 0)) st.group.loanMultiple = 0;
    if (!mt.started) mt.date = '';
    for (const b of mt.batches) if (!b.id) b.id = uid('b');
    if (!Array.isArray(st.history)) st.history = [];
    const seen = new Set([mt.id]);
    for (const h of st.history) {
      if (!h.id || seen.has(h.id)) h.id = uid('mt');
      seen.add(h.id);
      if (typeof h.notes !== 'string') h.notes = '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(h.date || '')) h.date = String(h.closedAt || '').slice(0, 10) || L.localDate();
    }
    if (!Array.isArray(st.feed)) st.feed = [];
    // "Is this right?" waits only in memory: after a reload its question would show without buttons.
    for (const f of st.feed) if (f && Array.isArray(f.notes)) f.notes = f.notes.filter((n) => !n || !['confirm_q', 'big_q', 'nick_q'].includes(n.code));
    if (!st.removed || typeof st.removed !== 'object') st.removed = {};
    for (const kind of ['batches', 'members']) if (!Array.isArray(st.removed[kind])) st.removed[kind] = [];
    if (typeof st.lang !== 'string') st.lang = 'hi';
    if (typeof st.speak !== 'boolean') st.speak = true;
    if (typeof st.confirm !== 'boolean') st.confirm = confirmPref();
    st.v = 5;
    return st;
  }
  // Writes the ledger on this device. Each closed meeting has its own key and is written only when it
  // changed. The main key (the group, the open meeting and the sync state) goes last, so a write cut
  // short by full storage leaves the previous copy whole.
  let storageWarned = false;
  function writeLocal() {
    try {
      const ids = [];
      const sigs = {};
      for (const h of state.history) {
        const sig = sigOf(h);
        if (storedSigs[h.id] !== sig) localStorage.setItem(MEETING_KEY + h.id, JSON.stringify({ ...h, _sig: sig }));
        ids.push(h.id);
        sigs[h.id] = sig;
      }
      const { history: _h, ...rest } = state;
      localStorage.setItem(STORE_KEY, JSON.stringify({ ...rest, historyIds: ids, historySigs: sigs, sync }));
      for (const id of Object.keys(storedSigs)) if (!(id in sigs)) localStorage.removeItem(MEETING_KEY + id);
      storedSigs = sigs;
      for (const key of [SYNC_KEY, ...OLD_KEYS]) localStorage.removeItem(key); // upgraded copy is saved, the old one can go
      if (storageWarned) { storageWarned = false; paintSync(); }
    } catch (e) {
      // Storage full or blocked: the ledger stays in memory, and on the server when it can be reached.
      if (!storageWarned) { storageWarned = true; paintSync(); setTimeout(() => toast(tt('storage_full')), 0); }
    }
  }
  // Every change is written on this device at once, then sent to the server database.
  function save() {
    pendingRemote = null; // a newer local change: the server copy will be merged with it instead
    state.feed = state.feed.slice(-80);
    state.updatedAt = Date.now();
    sync.dirty = true;
    changeNo++;
    writeLocal();
    schedulePush();
  }
  const tt = (key, p) => I.t(state.lang, key, p);
  // The browser's own "Please fill out this field." bubble is in the browser's language, not the group's:
  // say it in the app's language instead.
  document.addEventListener('invalid', (e) => {
    const el = e.target;
    if (!el || typeof el.setCustomValidity !== 'function') return;
    const v = el.validity;
    const msg = v.valueMissing ? tt('field_required') : v.rangeOverflow ? tt('field_max', { v: el.max }) : v.rangeUnderflow ? tt('field_min', { v: el.min }) : '';
    if (msg) { el.setCustomValidity(msg); el.addEventListener('input', () => el.setCustomValidity(''), { once: true }); }
  }, true);
  const nm = (m) => I.nameOf(m, state.lang);
  const memberOf = (id) => state.group.members.find((m) => m.id === id);
  const avatarColor = (id) => AVATAR[[...String(id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATAR.length];
  const dateFormats = new Map();
  const fmtDate = (d, opts) => {
    const when = new Date(d + 'T00:00:00');
    if (Number.isNaN(when.getTime())) return String(d || '');
    const o = opts || { day: 'numeric', month: 'short', year: 'numeric' };
    const key = state.lang + JSON.stringify(o);
    let f = dateFormats.get(key);
    if (!f) { f = new Intl.DateTimeFormat(I.locale(state.lang), o); dateFormats.set(key, f); }
    return f.format(when);
  };
  // Short money for chart axes and the register, the Indian way: ₹4,500 · ₹1.25L (lakh) · ₹2.5Cr (crore).
  const k = (n) => {
    const v = Math.round(Number(n) || 0), a = Math.abs(v);
    const short = (x, unit) => '₹' + Number(x.toFixed(2)) + unit;
    return (v < 0 ? '−' : '') + (a >= 1e7 ? short(a / 1e7, 'Cr') : a >= 1e5 ? short(a / 1e5, 'L') : '₹' + a.toLocaleString('en-IN'));
  };
  // The open meeting's date, or today while the next meeting has not started.
  const liveDate = () => (state.meeting.started && state.meeting.date) || L.localDate();

  // ---------- sync with the server database ----------
  // The ledger is kept on this device and in the server's SQLite database. Each save says which
  // revision it started from; if another phone saved first, the newer ledger is kept and the
  // replaced copy stays on this device as a backup.
  let syncStatus = 'saving';
  let hasServer = null; // null: not known yet; false: hosted without the database API
  let pushTimer = null;
  let pushing = false;
  let pushAgain = false;
  let pendingRemote = null;
  let lastSaved = null;
  // The PIN is kept on this phone, or only until the app is closed if "remember" was not ticked.
  // A remembered PIN is forgotten after 30 days, so a lost or passed-on phone does not open the ledger for ever.
  let memoryPin = '';
  const PIN_DAYS = 30;
  function rememberedPin() {
    let raw = null;
    try { raw = localStorage.getItem('baithak.pin'); } catch (e) { return ''; }
    if (!raw) return '';
    let kept = null;
    try { kept = JSON.parse(raw); } catch (e) { /* an older version kept the PIN as plain text */ }
    if (!kept || typeof kept !== 'object' || typeof kept.p !== 'string') {
      kept = { p: raw, t: Date.now() }; // start its 30 days now
      try { localStorage.setItem('baithak.pin', JSON.stringify(kept)); } catch (e) { /* ignore */ }
    }
    if (!(Date.now() - Number(kept.t) < PIN_DAYS * 86400000)) {
      try { localStorage.removeItem('baithak.pin'); localStorage.removeItem('baithak-pbkey'); } catch (e) { /* ignore */ }
      return '';
    }
    return kept.p;
  }
  function getPin() {
    const kept = rememberedPin();
    if (kept) return kept;
    try { return sessionStorage.getItem('baithak.pin') || memoryPin; } catch (e) { return memoryPin; }
  }
  const pinRemembered = () => Boolean(rememberedPin());
  function setPin(pin, keep) {
    memoryPin = pin;
    try {
      localStorage.removeItem('baithak.pin');
      sessionStorage.removeItem('baithak.pin');
      if (pin && keep) localStorage.setItem('baithak.pin', JSON.stringify({ p: pin, t: Date.now() }));
      else if (pin) sessionStorage.setItem('baithak.pin', pin);
      if (!pin || !keep) localStorage.removeItem('baithak-pbkey'); // the signing key is kept only as long as the PIN is
    } catch (e) { /* storage blocked: kept in memory */ }
  }
  async function api(method, url, body, ms) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms || 8000);
    try {
      const pin = getPin();
      const headers = {};
      if (body) headers['Content-Type'] = 'application/json';
      if (pin) headers['X-Baithak-Pin'] = pin;
      let pass = '';
      try { pass = localStorage.getItem('baithak.device') || ''; } catch (e) { /* storage blocked */ }
      if (pin && pass) headers['X-Baithak-Device'] = pass; // spares this phone the lockouts other people's wrong PINs cause
      const res = await fetch(url, { method, cache: 'no-store', signal: ctl.signal, headers, body: body ? JSON.stringify(body) : undefined });
      const given = res.headers.get('X-Baithak-Device');
      if (given) { try { localStorage.setItem('baithak.device', given); } catch (e) { /* ignore */ } }
      let data = null;
      try { data = await res.json(); } catch (e) { /* not the Baithak API */ }
      return { status: res.status, data };
    } catch (e) {
      return null; // offline or timed out
    } finally {
      clearTimeout(timer);
    }
  }
  // Language and spoken replies are per device, so they are not sent.
  const shared = () => { const { lang: _l, speak: _s, confirm: _c, ...rest } = state; return rest; };
  function setSync(status) { syncStatus = status; paintSync(); }
  function paintSync() {
    const el = $('syncPill');
    if (!el) return;
    // Not on the server, and the phone could not keep the last change either: say so, never "saved on this device".
    const full = storageWarned && (syncStatus === 'offline' || syncStatus === 'local');
    const [ic, key] = full ? ['alert', 'sync_full']
      : { saved: ['cloud', 'sync_saved'], saving: ['cloud', 'sync_saving'], offline: ['cloudoff', 'sync_offline'], local: ['device', 'sync_local'], locked: ['lock', 'sync_locked'] }[syncStatus];
    el.className = `sync s-${full ? 'full' : syncStatus}`;
    el.title = tt(key);
    // Locked: the pill is a button that asks for the PIN again.
    el.innerHTML = syncStatus === 'locked'
      ? `<button type="button" class="sync-btn" data-unlock>${icon(ic)}<span>${esc(tt(key))}</span></button>`
      : `${icon(ic)}<span>${esc(tt(key))}</span>`;
  }
  function schedulePush(ms) {
    if (hasServer === false) return setSync('local');
    if (syncStatus !== 'offline') setSync('saving');
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushNow, ms === undefined ? 450 : ms);
    return undefined;
  }
  async function pushNow() {
    if (hasServer === false || !sync.dirty || pinPaused()) return;
    if (pushing) { pushAgain = true; return; }
    pushing = true;
    const sentNo = changeNo;
    // Closed meetings the server already has, unchanged, go as {id, stub, sig}: a save during a meeting
    // sends the group and today's meeting, not every meeting ever held.
    const known = sync.sigs || {};
    const body = shared();
    body.history = state.history.map((h) => {
      const sig = sigOf(h);
      return known[h.id] === sig ? { id: h.id, stub: true, sig } : h;
    });
    const reset = resetPending && !body.history.length;
    const res = await api('PUT', '/api/state', { baseRev: sync.rev, state: body, ...(reset ? { reset: true } : {}) }, 30000);
    pushing = false;
    if (!res) { setSync('offline'); return; }
    if (res.status === 200 && res.data && Number.isInteger(res.data.rev)) {
      hasServer = true;
      sync.rev = res.data.rev;
      if (reset) resetPending = false;
      // The server now holds exactly what was sent: remember the fingerprint of each closed meeting there.
      const got = res.data.sigs || {};
      const sigs = {};
      for (const h of body.history) { const sig = h.stub ? h.sig : got[h.id]; if (sig) sigs[h.id] = sig; }
      sync.sigs = sigs;
      if (changeNo === sentNo) sync.dirty = false;
      lastSaved = new Date();
      writeLocal();
      if (sync.dirty || pushAgain) { pushAgain = false; schedulePush(150); } else setSync('saved');
      return;
    }
    if (res.status === 409 && res.data) { resolveConflict(res.data); return; }
    if (res.status === 401) { askPin(() => schedulePush(0)); return; }
    if (res.status === 429 && res.data && res.data.busy) { setSync('offline'); schedulePush(30000); return; } // server busy: kept here, tried again
    if (res.status === 429) { pinLockedOut(); return; }
    if (res.status === 404 || res.status === 405) { hasServer = false; setSync('local'); return; }
    if (!res.data || res.status >= 500) { setSync('offline'); schedulePush(15000); return; } // a proxy error page or a restart: kept here, tried again
    // This phone's copy would have removed closed meetings another phone saved (two meetings closed on
    // two phones while offline). The server's ledger is taken; what only this phone had is kept aside.
    if (res.status === 400 && res.data && /closed meetings/.test(String(res.data.error))) {
      const full = await fetchLedger(30000);
      if (full && full.status === 200 && full.data && full.data.state) { adopt(full.data, true); return; }
    }
    if (res.status === 400 && !refusedShown) { refusedShown = true; toast(tt('sync_refused')); } // the server refused this ledger
    setSync('offline'); // refused or failed: everything is still safe on this device
  }
  let refusedShown = false;
  // Set by Start over: the next save may remove the closed meetings. The server refuses any other save
  // that would, so an old or broken copy of the app can never wipe the group's records.
  let resetPending = false;
  // Closed meetings this device already has come back from the server as {id, stub, sig}: they are
  // filled in from here. Null if one of them changed here meanwhile (then the whole ledger is asked for).
  function filled(remote) {
    if (!remote || !remote.state || !Array.isArray(remote.state.history)) return remote;
    if (!remote.state.history.some((h) => h && h.stub)) return remote;
    const mine = new Map(state.history.map((h) => [h.id, h]));
    const history = [];
    for (const h of remote.state.history) {
      if (!h || !h.stub) { history.push(h); continue; }
      const own = mine.get(h.id);
      if (!own || sigOf(own) !== h.sig) return null;
      history.push(own);
    }
    return { ...remote, state: { ...remote.state, history } };
  }
  // The server's ledger, without the closed meetings this device already has. Falls back to the whole
  // ledger on an older server.
  // The server's key for signing passbook links: kept on this phone so links made offline are signed too.
  // It is kept exactly as long as the PIN is (on the phone if the PIN is remembered, otherwise until the
  // app is closed), and the server makes it from the PIN, so a new group PIN also means a new key.
  const PB_KEY = 'baithak-pbkey';
  const pbStore = () => (pinRemembered() ? localStorage : sessionStorage);
  let pbKey = (() => { try { return pbStore().getItem(PB_KEY) || ''; } catch (e) { return ''; } })();
  const keepKey = (r) => {
    // A ledger that answers without a key has no PIN: its links are no proof, so this phone stops signing.
    if (r && r.status === 200 && r.data && Number.isInteger(r.data.rev) && !('passbookKey' in r.data) && pbKey) {
      pbKey = '';
      try { localStorage.removeItem(PB_KEY); sessionStorage.removeItem(PB_KEY); } catch (e) { /* nothing kept */ }
      return;
    }
    const k = r && r.data && r.data.passbookKey;
    if (typeof k !== 'string' || !/^[0-9a-f]{64}$/.test(k) || k === pbKey) return;
    pbKey = k;
    try { localStorage.removeItem(PB_KEY); pbStore().setItem(PB_KEY, k); } catch (e) { /* not kept: links made offline later are not signed */ }
  };
  async function fetchLedger(ms) {
    const have = {};
    for (const h of state.history) have[h.id] = sigOf(h);
    let res = await api('POST', '/api/pull', { have }, ms);
    keepKey(res);
    if (res && res.status === 404) { res = await api('GET', '/api/state', null, ms); keepKey(res); }
    if (res && res.status === 200 && res.data && res.data.state) {
      const full = filled(res.data);
      if (full) res.data = full;
      else res = await api('GET', '/api/state', null, ms);
    }
    return res;
  }
  const hasData = (st) => Boolean(st && (st.onboarded || (st.group && st.group.members && st.group.members.length) || (st.history && st.history.length)));
  async function resolveConflict(raw) {
    let remote = filled(raw);
    if (!remote) {
      const full = await api('GET', '/api/state', null, 30000);
      if (!full || full.status !== 200 || !full.data || !Number.isInteger(full.data.rev)) { setSync('offline'); return; }
      remote = full.data;
    }
    const theirs = remote.state ? repair(clone({ ...remote.state, lang: state.lang, speak: state.speak, confirm: state.confirm })) : null;
    // The group's books were started over or restored on another phone: this copy is older, so it is
    // replaced (and kept aside), never merged in, even when the new books are still empty.
    if (theirs && L.epochNewer(theirs.epoch, state.epoch)) { adopt(remote, true); return; }
    if (!hasData(theirs)) { sync.rev = remote.rev; sync.sigs = remote.sigs || {}; schedulePush(0); return; } // an empty ledger never replaces real records
    if (!hasData(state)) { adopt(remote, true); return; }
    const merged = L.mergeLedgers(state, theirs);
    if (merged === theirs) { adopt(remote, true); return; }
    // Each phone checked only its own sentences: the merged meeting is checked as a whole.
    const warns = L.mergeChecks(merged, state, theirs);
    // A meeting was closed on one phone while the other was still recording: what was said after the
    // close is kept, in a new meeting for today. Both phones say so, so nobody thinks it went into the closed one.
    if (merged.history.length !== Math.min(state.history.length, theirs.history.length)) {
      const winner = state.history.length >= theirs.history.length ? state : theirs;
      const before = new Set(winner.meeting.batches.map((b) => b.id));
      const n = merged.meeting.batches.filter((b) => !before.has(b.id)).length;
      if (n) warns.push({ level: 'warn', code: 'carried', p: { n } });
    }
    const changed = merged !== state && (JSON.stringify(merged.meeting.batches) !== JSON.stringify(state.meeting.batches) || merged.group.members.length !== state.group.members.length);
    const upiBefore = state.group && state.group.upi;
    state = merged;
    if (warns.length) pushFeed({ role: 'app', notes: warns });
    sync.rev = remote.rev;
    sync.sigs = remote.sigs || {};
    sync.dirty = true;
    changeNo++;
    writeLocal();
    if (changed || warns.length) {
      if (!isBusy()) render();
      const carried = warns.find((w) => w.code === 'carried');
      toast(carried ? I.noteText(state.lang, carried, state.group) : tt(warns.length ? 'sync_check' : 'sync_updated'));
    }
    upiChanged(upiBefore);
    schedulePush(0);
  }
  const isBusy = () => orbMode === 'listening' || wisprBusy || $('modal').open || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
  // The group's UPI ID decides where members' payments go. A change made on another phone is said out loud
  // and kept in the activity log here, so a wrong or changed ID is never used without anyone noticing.
  function upiChanged(before) {
    const now = (state.group && state.group.upi) || '';
    if (now === (before || '')) return;
    logAct('settings', `UPI ID ${now ? 'changed to ' + now : 'cleared'} on another phone`);
    if (now) toast(tt('upi_changed', { v: now }));
  }
  function adopt(remote, announce) {
    if (isBusy()) { pendingRemote = { remote, announce }; return; }
    pendingRemote = null;
    if (sync.dirty) {
      // What only this device had is kept aside; closed meetings the server also has are not copied again.
      const theirs = new Set(((remote.state && remote.state.history) || []).map((h) => h && h.id));
      try { localStorage.setItem('baithak.backup', JSON.stringify({ ...state, history: state.history.filter((h) => !theirs.has(h.id)) })); } catch (e) { /* no room */ }
    }
    const next = repair({ ...remote.state, lang: state.lang, speak: state.speak, confirm: state.confirm });
    if (!next) return;
    const upiBefore = state.group && state.group.upi;
    // The other phone moved sentences said after a close into a new meeting: this phone says so too.
    const carriedNotes = (st) => (st.feed || []).flatMap((f) => (f.notes || []).filter((n) => n && n.code === 'carried'));
    const carried = carriedNotes(next).length > carriedNotes(state).length ? carriedNotes(next).pop() : null;
    state = next;
    sync = { rev: remote.rev, dirty: false, sigs: remote.sigs || {} };
    lastSaved = new Date();
    lastTouched = new Set();
    writeLocal();
    setSync('saved');
    render();
    if (carried) toast(I.noteText(state.lang, carried, state.group));
    else if (announce) toast(tt('sync_updated'));
    if (hasData(next)) upiChanged(upiBefore); // after the "updated" toast, so this one is what stays on screen
  }
  // The server is protected with ACCESS_PIN: a small form asks for it, hidden as it is typed. "Not now"
  // stops asking until the app is opened again, "Don't ask again" until the lock in the top bar is
  // tapped; meanwhile everything is kept on this device.
  let askingPin = false;
  let pinSnoozed = false;
  // A phone with no ledger yet that finds the group's ledger locked shows "Join your group" with the PIN
  // box in place of setup, so it can neither get stuck nor set up a second group by mistake.
  let pinJoin = false;
  let pinJoinMsg = '';
  const pinWaiting = [];
  const pinQuiet = () => { try { return localStorage.getItem('baithak.pinQuiet') === '1'; } catch (e) { return false; } };
  const pinPaused = () => syncStatus === 'locked' && (pinSnoozed || pinQuiet() || askingPin || pinJoin);
  function askPin(then, fromUser) {
    if (then && !pinWaiting.includes(then)) pinWaiting.push(then);
    const wrong = !fromUser && Boolean(getPin()); // a PIN was sent and refused: it is not sent again, so it never locks this phone out
    if (wrong) setPin('', false);
    setSync('locked');
    if (!state.onboarded && !hasData(state)) {
      const first = !pinJoin;
      pinJoin = true;
      if (wrong) pinJoinMsg = 'pin_wrong';
      if (first || wrong) renderOnboarding();
      return;
    }
    if (askingPin || (!fromUser && (pinSnoozed || pinQuiet()))) return;
    if ($('modal').open) {
      if (!fromUser) return; // another form is open: the lock in the top bar asks later
      $('modal').addEventListener('close', () => askPin(null, true), { once: true });
      closeModal();
      return;
    }
    askingPin = true;
    let done = false;
    $('modal').addEventListener('close', () => { askingPin = false; if (!done) pinSnoozed = true; }, { once: true });
    openModal(`<form id="pinForm" class="pin-form">
        <div><h3>${esc(tt('pin_title'))}</h3><p class="hint" style="margin-top:6px">${esc(tt(wrong ? 'pin_wrong' : 'pin_prompt'))}</p></div>
        <label class="field">${esc(tt('pin_label'))}<input id="pinInput" type="password" inputmode="numeric" autocomplete="current-password" maxlength="64" required></label>
        <label class="check-line"><input type="checkbox" id="pinKeep" checked aria-describedby="pinKeepHint"><span>${esc(tt('pin_remember'))}</span></label><small class="hint" id="pinKeepHint">${esc(tt('pin_shared_hint'))}</small>
        <div class="modal-actions">
          <button type="button" class="btn ghost" data-a="never">${esc(tt('pin_never'))}</button>
          <button type="button" class="btn ghost" data-a="later">${esc(tt('pin_later'))}</button>
          <button type="submit" class="btn primary">${icon('lock')}${esc(tt('pin_unlock'))}</button>
        </div>
      </form>`, (b) => {
      const input = b.querySelector('#pinInput');
      setTimeout(() => input.focus(), 50);
      b.querySelector('[data-a=later]').onclick = () => closeModal();
      b.querySelector('[data-a=never]').onclick = () => { try { localStorage.setItem('baithak.pinQuiet', '1'); } catch (e) { /* ignore */ } closeModal(); };
      b.querySelector('#pinForm').onsubmit = (e) => {
        e.preventDefault();
        const pin = input.value.trim();
        if (!pin) return;
        done = true;
        setPin(pin, b.querySelector('#pinKeep').checked);
        pinSnoozed = false;
        try { localStorage.removeItem('baithak.pinQuiet'); } catch (e2) { /* ignore */ }
        closeModal();
        setSync('saving');
        for (const f of pinWaiting.splice(0)) f();
        if (sync.dirty) schedulePush(0);
      };
    });
  }
  let lockedShown = false;
  function pinLockedOut() {
    setSync('locked');
    pinSnoozed = true;
    if (pinJoin) { pinJoinMsg = 'pin_locked_out'; renderOnboarding(); }
    if (!lockedShown) { lockedShown = true; toast(tt('pin_locked_out')); }
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('[data-unlock]')) { lockedShown = false; askPin(() => { syncStart(true); }, true); }
  });
  async function syncStart(hadLocal) {
    const res = await fetchLedger(20000);
    if (res && res.status === 401) { askPin(() => syncStart(hadLocal)); return; }
    if (res && res.status === 429 && res.data && res.data.busy) { setSync('offline'); setTimeout(() => syncStart(hadLocal), 30000); return; }
    if (res && res.status === 429) { pinLockedOut(); return; }
    if (!res) { setSync('offline'); return; }
    // No Baithak server here (a static copy answers 404/405, or {"server": false}): this phone keeps the
    // ledger. Any other failure (a proxy's 502 page, a server restarting) is tried again shortly.
    const noServer = res.status === 404 || res.status === 405 || (res.status === 200 && (!res.data || !Number.isInteger(res.data.rev)));
    if (noServer) { hasServer = false; setSync('local'); return; }
    if (res.status !== 200) { setSync('offline'); setTimeout(() => syncStart(hadLocal), 15000); return; }
    hasServer = true;
    const remote = res.data;
    if (pinJoin) { // unlocked: the group's ledger (or setup, if it has none yet)
      pinJoin = false;
      pinJoinMsg = '';
      // The join screen is going away: its PIN box, focused again by a late tap, must not count as
      // typing and hold the group's ledger back (the screen would then stay up with the right PIN in it).
      const box = document.activeElement;
      if (box && box.closest && box.closest('#joinForm')) box.blur();
      if (!remote.state) render();
    }
    if (!remote.state) { // empty database: send what this device has
      sync.rev = remote.rev;
      sync.sigs = {};
      if (hadLocal && hasData(state)) { sync.dirty = true; schedulePush(0); return; }
      sync.dirty = false;
      writeLocal();
      setSync('saved');
      return;
    }
    if (!hadLocal || !sync.dirty || !hasData(state)) {
      if (!hadLocal || remote.rev !== sync.rev || !hasData(state)) adopt(remote, hadLocal && hasData(state));
      else setSync('saved');
      return;
    }
    if (remote.rev === sync.rev) { schedulePush(0); return; } // only this device changed
    resolveConflict(remote);
  }
  // Picks up changes made on another phone or computer.
  async function poll() {
    if (hasServer === false || document.hidden || pinPaused()) return;
    if (pendingRemote && !isBusy()) { adopt(pendingRemote.remote, pendingRemote.announce); return; }
    if (sync.dirty) { pushNow(); return; }
    const res = await api('GET', '/api/rev', null, 5000);
    if (!res) { setSync('offline'); return; }
    if (res.status === 401) { askPin(poll); return; }
    if (res.status === 429) { pinLockedOut(); return; }
    if (res.status !== 200 || !res.data || !Number.isInteger(res.data.rev)) return;
    hasServer = true;
    if (res.data.rev === sync.rev) { setSync('saved'); return; }
    const full = await fetchLedger(30000);
    if (!full || full.status !== 200 || !full.data || sync.dirty) return;
    if (!full.data.state) { sync.rev = full.data.rev; sync.sigs = {}; sync.dirty = true; schedulePush(0); return; } // database was emptied: restore it
    adopt(full.data, true);
  }
  // Sends what is waiting now instead of after the usual short pause. True once the server has it all.
  async function flushPush() {
    clearTimeout(pushTimer);
    for (let i = 0; i < 20 && sync.dirty && hasServer !== false; i++) {
      if (pushing) await new Promise((r) => setTimeout(r, 150));
      else {
        await pushNow();
        if (sync.dirty && (syncStatus === 'offline' || syncStatus === 'locked')) break;
      }
    }
    return !sync.dirty;
  }

  let lastTouched = new Set();
  let memberFilter = 'all';
  let memberQuery = '';
  let feedSeen = state.feed.length;
  let pendingListen = false;
  let pendingPrefill = '';
  let keepTyping = false;
  // Examples and hints go into the text box so they can be checked or edited before adding.
  function prefill(text) {
    const input = $('composerInput');
    if (!input) return;
    input.value = text;
    input.focus();
    input.setSelectionRange(text.length, text.length);
  }
  let live = { final: '', interim: '' };
  let config = { smsConfigured: false, storage: 'sqlite' };
  // Installing on a phone: Chrome offers it once the app qualifies; the event lets Settings show a button.
  let installPrompt = null;
  const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  fetch('/api/config').then((r) => r.json()).then((c) => { config = c; if ((c.wispr || c.sarvam || c.speech) && ['meeting', 'settings'].includes(route().page)) render(); }).catch(() => {}).then(takeShared);
  // A voice note shared to Baithak from WhatsApp (Android: Share → Baithak). The service worker keeps
  // the file and opens the app with ?shared=1; it is written down once, then deleted.
  async function takeShared() {
    if (new URLSearchParams(location.search).get('shared') !== '1') return;
    history.replaceState(null, '', location.pathname + '#/meeting');
    if (!('caches' in window)) return;
    const cache = await caches.open('baithak-shared');
    const res = await cache.match('shared-audio');
    await cache.delete('shared-audio');
    if (!res) return;
    if (route().page !== 'meeting') location.hash = '#/meeting';
    importVoiceNote(await res.blob());
  }

  // ---------- theme ----------
  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('baithak.theme', t); } catch (e) { /* ignore */ }
  }
  let storedTheme = null;
  try { storedTheme = localStorage.getItem('baithak.theme'); } catch (e) { /* ignore */ }
  setTheme(storedTheme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));

  // ---------- toast / modal ----------
  let toastTimer;
  function toast(text) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }
  let modalPage = '';
  function openModal(html, bind) {
    $('modalBody').innerHTML = html;
    modalPage = location.hash.split('/')[1] || '';
    if (!$('modal').open) $('modal').showModal();
    if (bind) bind($('modalBody'));
  }
  const closeModal = () => $('modal').close();
  $('modal').addEventListener('close', () => stopListenOnce()); // a mic opened from a dialog stops with it
  $('modal').addEventListener('click', (e) => { if (e.target === $('modal')) closeModal(); });
  // The phone's Back button (or a link) moved to another page: a dialog from the page left behind closes,
  // instead of covering the new page.
  window.addEventListener('hashchange', () => { if ($('modal').open && (location.hash.split('/')[1] || '') !== modalPage) closeModal(); });

  // ---------- motion: counting numbers ----------
  const countPrev = {};
  const fmtCount = (v, fmt, total) => {
    v = Math.round(v);
    if (fmt === 'n') return String(v);
    if (fmt === 'ratio') return `${v}/${total}`;
    if (fmt === 'p') return `${v}%`;
    return R(v);
  };
  const cnt = (key, value, fmt, total) => `<span class="num" data-count="${value}" data-key="${key}" data-fmt="${fmt || 'r'}"${total !== undefined ? ` data-total="${total}"` : ''}>${fmtCount(value, fmt, total)}</span>`;
  function animateCounts(root, entering) {
    root.querySelectorAll('[data-count]').forEach((el) => {
      const key = el.dataset.key;
      const to = Number(el.dataset.count);
      // A number rolls only when it really changed: a page opens with its amounts already in place,
      // never a row of ₹0 that fills in afterwards.
      const from = countPrev[key] !== undefined ? countPrev[key] : to;
      countPrev[key] = to;
      const { fmt, total } = el.dataset;
      if (from === to || reduceMotion) { el.textContent = fmtCount(to, fmt, total); return; }
      rollDigits(el, fmtCount(from, fmt, total), fmtCount(to, fmt, total));
    });
  }
  // Odometer: every digit rolls on its own 0–9 strip, the ones place first (Skiper UI "Animated number", skiper37).
  // Only transform moves, so it stays smooth on cheap phones. A hidden copy of the digit keeps width and baseline,
  // screen readers get the final number once, and the plain text comes back when the roll ends.
  function rollDigits(el, fromStr, toStr) {
    const shift = toStr.length - fromStr.length;
    const strip = '<span>0</span><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span><span>7</span><span>8</span><span>9</span>';
    let longest = 0;
    const cols = [...toStr].map((ch, i) => {
      if (!/\d/.test(ch)) return `<span class="roll-ch">${esc(ch)}</span>`;
      const was = fromStr[i - shift];
      const delay = (toStr.length - 1 - i) * 55;
      longest = Math.max(longest, delay);
      return `<span class="roll-col"><span class="roll-ghost">${ch}</span><span class="roll-strip" data-to="${ch}" style="--d:${/\d/.test(was || '') ? was : 0};transition-delay:${delay}ms">${strip}</span></span>`;
    }).join('');
    el.innerHTML = `<span class="sr-only">${esc(toStr)}</span><span class="roll" aria-hidden="true">${cols}</span>`;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.querySelectorAll('.roll-strip').forEach((s) => s.style.setProperty('--d', s.dataset.to));
    }));
    setTimeout(() => { if (el.isConnected && el.querySelector('.roll')) el.textContent = toStr; }, 1000 + longest + 60);
  }

  // ---------- speaking ----------
  let voices = [];
  const warnedVoice = new Set();
  const loadVoices = () => { voices = 'speechSynthesis' in window ? speechSynthesis.getVoices() : []; };
  if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = () => { loadVoices(); if (route().page === 'settings') render(); }; }
  // The voice chosen in Settings, per language, kept on this phone only (each phone has its own voices).
  const VOICE_KEY = 'baithak.voice';
  const chosenVoices = () => { try { const v = JSON.parse(localStorage.getItem(VOICE_KEY)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } };
  function chooseVoice(lang, name) {
    const all = chosenVoices();
    if (name) all[lang] = name; else delete all[lang];
    try { localStorage.setItem(VOICE_KEY, JSON.stringify(all)); } catch (e) { /* kept for this visit only */ }
  }
  const voiceFor = (lang) => I.pickVoice(voices, lang, chosenVoices()[lang]);

  // ---------- speech order (Settings → Speech) ----------
  // Which engines listen and speak, in which order, kept on this phone. The first one that is ready is
  // used and the next takes over when it fails. Changing it needs no new deploy: at a demo the order is
  // switched in seconds. Opening the app with ?speech=browser uses only the phone's own, free ones.
  const SPEECH_KEY = 'baithak.speech';
  // Gnani after Sarvam (as accurate on our 256 recordings, and fast); Gemini Live last, after the phone's own
  // recogniser, because it records the whole sentence before sending it and was the slowest when it came first.
  const LISTENERS = ['wispr', 'sarvam', 'gnani', 'google', 'browser', 'live'];
  const SPEAKERS = ['sarvam', 'google', 'clips', 'phone'];
  // Understanding what was said: Baithak's own parser, and Gemini for what the parser could not read.
  const THINKERS = ['parser', 'gemini'];
  // An order kept on this phone: an engine added since it was saved goes in right after the one it follows in
  // the usual order (Gnani after Sarvam), not at the end, behind the phone's own recogniser, which is always
  // there and would stop it from ever being tried.
  const keptOrder = (a, all) => {
    if (!(Array.isArray(a) && a.length && a.every((x) => all.includes(x)) && new Set(a).size === a.length)) return null;
    const out = [...a];
    all.forEach((x, i) => {
      if (out.includes(x)) return;
      const before = all.slice(0, i).reverse().find((y) => out.includes(y));
      out.splice(before ? out.indexOf(before) + 1 : 0, 0, x);
    });
    return out;
  };
  function loadSpeech() {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(SPEECH_KEY)); } catch (e) { /* the usual order */ }
    v = v && typeof v === 'object' ? v : {};
    return {
      // null: this phone follows the server's order (SPEECH_ORDER / VOICE_ORDER / THINK_ORDER), or the usual one
      listen: keptOrder(v.listen, LISTENERS),
      speak: keptOrder(v.speak, SPEAKERS),
      think: keptOrder(v.think, THINKERS),
      off: v.off && typeof v.off === 'object' ? v.off : {},
      box: v.box !== false,
    };
  }
  let speech = loadSpeech();
  function saveSpeech() { try { localStorage.setItem(SPEECH_KEY, JSON.stringify(speech)); } catch (e) { /* kept for this visit */ } }
  // What whoever runs the server set in .env: engines removed for every phone, and the usual order.
  const hostOff = (e) => Boolean(config.speech && Array.isArray(config.speech.off) && config.speech.off.includes(e));
  const withRest = (first, all) => [...(Array.isArray(first) ? first.filter((e) => all.includes(e)) : []), ...all].filter((e, i, a) => a.indexOf(e) === i);
  const listenOrder = () => speech.listen || withRest(config.speech && config.speech.order, LISTENERS);
  const voiceOrder = () => speech.speak || withRest(config.speech && config.speech.voiceOrder, SPEAKERS);
  const thinkOrder = () => speech.think || withRest(config.speech && config.speech.thinkOrder, THINKERS);
  const wisprBox = () => speech.box && !freeOnly() && !hostOff('wisprbox') && Boolean(config.wispr);
  const freeOnly = () => /(^|[?&])speech=browser(&|$)/.test(location.search);
  // The Speech card is not shown to bookkeepers: it opens only with ?speech=settings (for a demo, when the
  // organisers say which services may be used). The order works the same either way.
  const speechAdmin = () => /(^|[?&])speech=settings(&|$)/.test(location.search);
  // Engines that failed (no key, credit used up, three failures in a row) rest for the rest of this visit.
  const resting = new Set();
  const canRecord = () => Boolean(navigator.mediaDevices && window.MediaRecorder);
  const ENGINE_NAMES = { wispr: 'Wispr Flow', sarvam: 'Sarvam', gnani: 'Gnani', google: 'Google Chirp 3', live: 'Gemini Live' };
  const engineName = (e) => ENGINE_NAMES[e] || tt('eng_browser');
  const voiceName = (e) => tt(e === 'sarvam' ? 'voice_sarvam' : e === 'google' ? 'voice_google' : e === 'clips' ? 'voice_clips' : 'voice_phone');
  const thinkName = (e) => tt(e === 'gemini' ? 'think_gemini' : 'think_parser');
  // Why an engine cannot be used right now ('' when it can).
  function listenerState(e) {
    if (freeOnly() && e !== 'browser') return 'st_off';
    if (hostOff(e)) return 'st_host_off';
    if (speech.off[`l_${e}`]) return 'st_off';
    if (e === 'browser') return SR ? '' : 'st_unsupported';
    // A host with no ledger can still run speech (Vercel's small functions, which send config.speech):
    // then only its key counts. A plain static copy has neither.
    if (hasServer === false && !config.speech) return 'st_noserver';
    if (!config[e]) return 'st_nokey';
    if (!canRecord() || (e === 'live' && !(window.WebSocket && window.BaithakLive))) return 'st_unsupported';
    return resting.has(`l_${e}`) ? 'st_paused' : '';
  }
  function speakerState(e) {
    if (freeOnly() && e !== 'phone') return 'st_off';
    if (hostOff(e)) return 'st_host_off';
    if (speech.off[`s_${e}`]) return 'st_off';
    if (e === 'phone') return 'speechSynthesis' in window ? '' : 'st_unsupported';
    if (!(window.AudioContext || window.webkitAudioContext)) return 'st_unsupported';
    if (e === 'clips') return clipsFor(state.lang) ? '' : 'st_noclips';
    if (hasServer === false && !config.speech) return 'st_noserver';
    if (!(e === 'google' ? config.googleVoice : config.sarvam)) return 'st_nokey';
    return resting.has(`s_${e}`) ? 'st_paused' : '';
  }
  // The parser is always there (it is what records); Gemini needs its key on the server.
  function thinkerState(e) {
    if (e === 'parser') return '';
    if (freeOnly()) return 'st_off';
    if (hostOff(e)) return 'st_host_off';
    if (speech.off[`t_${e}`]) return 'st_off';
    if (hasServer === false && !config.speech) return 'st_noserver';
    if (!config.gemini) return 'st_nokey';
    return resting.has(`t_${e}`) ? 'st_paused' : '';
  }
  const useGemini = () => !thinkerState('gemini');
  const geminiFirst = () => thinkOrder()[0] === 'gemini';
  const pickListener = () => listenOrder().find((e) => !listenerState(e)) || null;
  // A recording engine (Wispr Flow, Sarvam, Google or Gemini Live) for voice notes, in the chosen order.
  const pickRecorder = () => listenOrder().find((e) => e !== 'browser' && !listenerState(e)) || null;
  // An online service listens or speaks (named only on the hidden Speech card, never to bookkeepers).
  const onlineSpeech = () => (pickListener() || 'browser') !== 'browser' || ['sarvam', 'google'].some((e) => !speakerState(e));
  const canListen = () => Boolean(pickListener());
  // The members' names in every spelling, sent with each recording so Wispr Flow and Sarvam spell them the
  // ledger's way. A server with the ledger already has them; a speech-only host (Vercel) has only these.
  const speechNames = () => [...new Set(((state.group && state.group.members) || [])
    .flatMap((m) => [m.name, ...Object.values(m.names || {}), ...(m.aliases || [])])
    .filter((w) => typeof w === 'string' && w.trim() && w.length <= 64))].slice(0, 100);

  // ---------- speaking ----------
  // Replies go through the speaking order: Sarvam's natural voice (kept on the phone after the first
  // time, so a sentence is paid for once), recordings of the fixed lines that ship with the app, then
  // the phone's own voice. Each one that cannot say this sentence hands it to the next.
  let audioCtx = null;
  let playing = null; // the Sarvam or recorded sentence being played
  let speakSeq = 0; // a newer sentence, or the mic opening, cancels one still being fetched
  let voiceWaiting = 0; // the speakSeq of a reply still being fetched (Sarvam, a clip): hands-free waits for it
  let thinkBusy = false; // Gemini is reading the last sentence: hands-free waits for its reply too
  const isSpeaking = () => thinkBusy || Boolean(voiceWaiting) || Boolean(playing) || ('speechSynthesis' in window && (speechSynthesis.speaking || speechSynthesis.pending));
  function stopVoice() {
    speakSeq++;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (playing) { const p = playing; playing = null; try { p.stop(); } catch (e) { /* already ended */ } }
  }
  function spoke() { if (orbMode === 'speaking') setOrb('idle'); if (wantRelisten) { wantRelisten = false; relisten(); } }
  async function playAudio(bytes, seq) {
    const AC = window.AudioContext || window.webkitAudioContext;
    try {
      if (!audioCtx) audioCtx = new AC();
      // A browser that has not had a tap yet can leave resume() waiting for ever: give up after 1.5 s so
      // the next voice (the phone's own) says it instead of nothing being said.
      if (audioCtx.state === 'suspended') await Promise.race([audioCtx.resume(), new Promise((ok) => setTimeout(ok, 1500))]);
      if (audioCtx.state !== 'running') return false;
      const buf = await audioCtx.decodeAudioData(bytes.slice(0));
      if (seq !== speakSeq) return true; // something newer took over: nothing more to say
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(audioCtx.destination);
      src.onended = () => { if (playing === src) { playing = null; spoke(); } };
      playing = src;
      setOrb('speaking');
      src.start();
      return true;
    } catch (e) { return false; }
  }
  // Make the audio player on the first tap (browsers allow sound only after one), so a reply after a
  // network wait can still play.
  const unlockAudio = () => {
    const AC = window.AudioContext || window.webkitAudioContext;
    try { if (!audioCtx && AC) audioCtx = new AC(); if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {}); } catch (e) { /* no Web Audio */ }
    if (audioCtx && audioCtx.state === 'running') { document.removeEventListener('pointerdown', unlockAudio, true); document.removeEventListener('keydown', unlockAudio, true); }
  };
  document.addEventListener('pointerdown', unlockAudio, true);
  // Someone using a keyboard (not touch): after "Start meeting" the cursor goes straight to the box to type in,
  // and "Skip to content" jumps past the menu. On a phone the box is not focused, so no keyboard pops up.
  let keyboardUser = false;
  document.addEventListener('keydown', (e) => { if (e.key === 'Tab' || e.key === 'Enter') keyboardUser = true; }, true);
  document.addEventListener('pointerdown', () => { keyboardUser = false; }, true);
  $('skipLink').onclick = () => { const v = $('view'); v.focus(); v.scrollIntoView({ block: 'start' }); };
  document.addEventListener('keydown', unlockAudio, true);
  const b64bytes = (b64) => { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
  // The phone's copy of what Sarvam said. Names and amounts are in it, so it stays on this phone only.
  const VOICE_CACHE = 'baithak-voice';
  // Keyed by the whole sentence (not a short hash), so two sentences can never share audio and read out a wrong amount.
  const voiceUrl = (lang, text) => `${location.origin}/__voice/v2/${lang}/${encodeURIComponent(text)}`;
  async function sarvamVoice(text, lang, engine) {
    const name = engine || 'sarvam';
    // Each voice has its own copy (Sarvam's keeps the old address, so what was kept before still plays).
    const url = name === 'sarvam' ? voiceUrl(lang, text) : voiceUrl(`${name}-${lang}`, text);
    try {
      const hit = 'caches' in window && await (await caches.open(VOICE_CACHE)).match(url);
      if (hit) return await hit.arrayBuffer();
    } catch (e) { /* no phone cache here: ask the server */ }
    let res = null;
    try { res = await api('POST', '/api/tts', name === 'sarvam' ? { text, lang } : { text, lang, engine: name }, 15000); } catch (e) { res = null; }
    if (res && res.status === 200 && res.data && typeof res.data.audio === 'string') {
      const bytes = b64bytes(res.data.audio);
      try { if ('caches' in window) await (await caches.open(VOICE_CACHE)).put(url, new Response(bytes.slice(0), { headers: { 'Content-Type': 'audio/mpeg' } })); } catch (e) { /* plays without being kept */ }
      return bytes;
    }
    // No key, credit used up, today's limit reached or the PIN missing: this voice rests for this visit.
    const st = res ? res.status : 0;
    if (st === 503 || st === 401 || (st === 429 && res.data && res.data.daily)) { resting.add(`s_${name}`); if (route().page === 'settings') render(); }
    return null;
  }
  // Recordings of the fixed lines (scripts/make-clips.js), listed in clips/manifest.json by their exact words.
  let clipList = null;
  const clipsFor = (lang) => Boolean(clipList && clipList[lang] && Object.keys(clipList[lang]).length);
  fetch('clips/manifest.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((m) => { clipList = m && typeof m === 'object' ? m : {}; });
  async function clipVoice(text, lang) {
    const file = clipList && clipList[lang] && clipList[lang][text];
    if (!file || !/^[\w-]+\.mp3$/.test(file)) return null;
    try { const r = await fetch(`clips/${lang}/${file}`); return r.ok ? await r.arrayBuffer() : null; } catch (e) { return null; }
  }
  function phoneVoice(text) {
    const v = voiceFor(state.lang);
    if (!v && voices.length) {
      if (!warnedVoice.has(state.lang)) toast(tt('voice_missing', { lang: I.langInfo(state.lang).native }));
      warnedVoice.add(state.lang);
      return false;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = v ? v.lang : I.langInfo(state.lang).tts[0];
    if (v) u.voice = v;
    u.rate = I.voiceTone.rate;
    u.pitch = I.voiceTone.pitch;
    u.onstart = () => setOrb('speaking');
    u.onend = u.onerror = spoke;
    speechSynthesis.speak(u);
    return true;
  }
  let lastVoice = '';
  async function speak(text, always) { // always: the voice sample in Settings plays even with replies switched off
    if (!text || (!state.speak && !always)) return;
    if (liveTalk) return; // Gemini Live is talking with her: Baithak's own voice waits
    stopVoice();
    const seq = speakSeq;
    const lang = state.lang;
    voiceWaiting = seq; // until a voice starts: hands-free must not open the mic over a reply still on its way
    let started = false;
    try {
      for (const e of voiceOrder()) {
        if (seq !== speakSeq) return;
        if (speakerState(e)) continue;
        if (e === 'phone') { if (phoneVoice(text)) { lastVoice = e; started = true; return; } continue; }
        const bytes = e === 'sarvam' || e === 'google' ? await sarvamVoice(text, lang, e) : await clipVoice(text, lang);
        if (seq !== speakSeq) return;
        if (bytes && await playAudio(bytes, seq)) { lastVoice = e; started = true; return; }
      }
    } finally {
      if (voiceWaiting === seq) voiceWaiting = 0;
      if (!started && seq === speakSeq) spoke(); // nothing could say it: carry on (listen again) as if it was said
    }
  }

  // ---------- Gemini Live conversation ----------
  // "Talk with Gemini Live" on the meeting page: a spoken conversation about the group's money. Gemini Live
  // gets a summary of the books (names, savings, loans, today's entries) and answers aloud; she can cut in.
  // It cannot change the ledger: entries are still said to Baithak's own mic. The same switch as Gemini
  // Live in the listening order turns it off.
  let liveTalk = null; // { stop } while the conversation is open (or a placeholder while it connects)
  const liveTalkView = { state: '', user: '', model: '' };
  const canLiveTalk = () => !freeOnly() && !['st_off', 'st_host_off', 'st_nokey', 'st_noserver', 'st_unsupported'].includes(listenerState('live'));
  function ledgerBrief() {
    const g = state.group;
    const cs = L.computeState(g, state.meeting);
    const lines = g.members.map((m) => {
      const r = cs.rows[m.id];
      const today = L.TYPES.filter((t) => r[t] > 0).map((t) => `${t} ${r[t]}`).join(', ');
      const att = r.attendance === true ? 'present' : r.attendance === false ? 'absent' : 'not marked';
      return `- ${nm(m)}: savings ${r.savingsAfter}, loan outstanding ${r.loanAfter}, interest due this meeting ${r.loanBefore > 0 && r.interest === 0 ? r.expectedInterest : 0}; today: ${today || 'nothing yet'}; ${att}`;
    });
    const t = cs.totals;
    return `You are Baithak, the voice helper of a women's self-help group (SHG) in India. Speak ${I.langInfo(state.lang).english}, in short, simple, warm sentences, the way a helpful didi would; say amounts in rupees.
Answer questions about the group's money from the ledger below. You cannot change the ledger: if she wants to record something, tell her to tap Baithak's mic and say it there. If something is not in the ledger, say you do not know. Never guess an amount.
Group: ${g.name || 'the group'}${g.village ? `, ${g.village}` : ''}. Monthly saving per member: ${g.monthlySaving || 0}. Interest: ${g.interestRatePct || 0}% a month.
Meeting date: ${state.meeting.date || L.localDate()}${state.meeting.started ? '' : ' (not started yet)'}.
Today so far: savings ${t.saving}, instalments ${t.repay}, interest ${t.interest}, new loans ${t.loan}, fines ${t.fine}, withdrawals ${t.withdraw}; present ${t.present} of ${g.members.length}.
Cash in the box now: ${cs.box}. All members' savings: ${cs.savingsTotal}. All loans outstanding: ${cs.loansTotal}.
Members:
${lines.join('\n') || '(no members yet)'}`;
  }
  function paintLiveTalk() {
    const btn = $('liveTalk');
    if (btn) {
      btn.setAttribute('aria-pressed', String(Boolean(liveTalk)));
      btn.querySelector('span').textContent = tt(liveTalk ? 'live_stop' : 'live_talk');
    }
    const box = $('liveLines');
    if (!box) return;
    const v = liveTalkView;
    box.hidden = !liveTalk && !v.model;
    box.innerHTML = liveTalk || v.model
      ? (liveTalk ? `<div class="live-st">${esc(tt(v.state === 'connecting' ? 'live_connecting' : v.state === 'speaking' ? 'live_speaking' : 'live_listening'))}</div>` : '')
        + (v.user ? `<div class="live-you">${esc(v.user)}</div>` : '') + (v.model ? `<div class="live-ai">${esc(v.model)}</div>` : '')
      : '';
  }
  function stopLiveTalk() {
    if (!liveTalk) return;
    const t = liveTalk;
    liveTalk = null;
    if (t.stop) t.stop();
    liveTalkView.state = '';
    paintLiveTalk();
  }
  async function startLiveTalk() {
    if (liveTalk) { stopLiveTalk(); return; }
    // Baithak's own mic and voice stop: two voices at once would talk over each other.
    stopHands();
    if (wisprRec) wisprRec.stop();
    if (recognizer) { try { recognizer.abort(); } catch (e) { /* ignore */ } }
    stopVoice();
    const me = { stop: null };
    liveTalk = me;
    Object.assign(liveTalkView, { state: 'connecting', user: '', model: '' });
    paintLiveTalk();
    const tok = await api('POST', '/api/live', {}, 10000);
    if (liveTalk !== me) return; // stopped while waiting
    if (!tok || tok.status !== 200 || !tok.data || typeof tok.data.token !== 'string') {
      liveTalk = null;
      const st = tok ? tok.status : 0;
      if (st === 503 || (st === 429 && tok.data && tok.data.daily)) resting.add('l_live');
      if (st === 401) askPin(null);
      toast(tt('live_failed'));
      render();
      return;
    }
    try {
      const session = await window.BaithakLive.talk({
        token: tok.data.token, model: tok.data.model, voice: tok.data.voice, system: ledgerBrief(), cancelled: () => liveTalk !== me,
        onState: (st) => { if (liveTalk !== me) return; if (st === 'closed') { liveTalk = null; liveTalkView.state = ''; } else liveTalkView.state = st; paintLiveTalk(); },
        onUser: (text) => { if (liveTalk === me) { liveTalkView.user = text; paintLiveTalk(); } },
        onModel: (text) => { if (liveTalk === me) { liveTalkView.model = text; paintLiveTalk(); } },
      });
      if (liveTalk !== me) { session.stop(); return; }
      me.stop = session.stop;
    } catch (e) {
      if (liveTalk === me) liveTalk = null;
      if (e && e.refused) resting.add('l_live');
      toast(tt(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'mic_blocked' : 'live_failed'));
      paintLiveTalk();
    }
  }
  // Leaving the meeting page or the app ends the conversation (and lets the mic go).
  window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/meeting')) stopLiveTalk(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') stopLiveTalk(); });

  // ---------- hands-free ----------
  // The loop runs from the tap that opened the mic until she taps it again, nothing is heard twice in a
  // row, the meeting is left or closed, or the app goes to the background.
  let handsLoop = false;
  let handsMisses = 0;
  let wantRelisten = false;
  function stopHands() { handsLoop = false; wantRelisten = false; handsMisses = 0; }
  function relisten() {
    if (!handsLoop) return;
    const ok = () => handsLoop && orbMode === 'idle' && !askingPin && !document.querySelector('.modal-back.open, dialog[open]')
      && document.visibilityState === 'visible' && location.hash.startsWith('#/meeting') && state.meeting.started;
    if (!ok()) { stopHands(); return; }
    setTimeout(() => { if (ok()) startMic(); else stopHands(); }, 450);
  }
  // Called once a sentence has been dealt with: listens again when the reply has been read out.
  function afterTurn(heard) {
    if (!handsLoop) return;
    if (heard) handsMisses = 0;
    else if (++handsMisses >= 2) { stopHands(); return; }
    if (isSpeaking()) wantRelisten = true;
    else relisten();
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') stopHands(); });
  window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/meeting')) stopHands(); });

  // ---------- listening ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognizer = null;
  let orbMode = 'idle';
  let wisprBusy = false; // Wispr Flow is still writing the last sentence down: no new recording meanwhile
  function setOrb(mode) {
    if (mode === 'idle' && wisprBusy) mode = 'busy';
    orbMode = mode;
    document.documentElement.classList.toggle('is-speaking', mode === 'speaking');
    const orb = $('orb');
    if (orb) {
      orb.classList.toggle('listening', mode === 'listening');
      orb.classList.toggle('speaking', mode === 'speaking');
      orb.classList.toggle('busy', mode === 'busy');
      orb.setAttribute('aria-pressed', String(mode === 'listening'));
      orb.setAttribute('aria-busy', String(mode === 'busy'));
      $('studio').classList.toggle('is-listening', mode === 'listening');
      $('orbStatus').textContent = tt(mode === 'listening' ? 'listening' : mode === 'speaking' ? 'speaking' : mode === 'busy' ? 'transcribing' : 'tap_speak');
    }
  }
  // The bars in the mic follow what it hears: low and still in silence, up while someone speaks, so the
  // bookkeeper can see at a glance that her voice is reaching the phone. 0 = nothing heard, 1 = loud.
  let level = 0;
  let levelBase = 0;
  let levelTick = null;
  function setLevel(v) {
    level = Math.max(0, Math.min(1, v));
    const orb = $('orb');
    if (orb) orb.style.setProperty('--lvl', level.toFixed(2));
  }
  // For the phone's own recogniser, which gives no loudness: its "sound" and "speech" events and each new
  // word lift the bars, which then settle back.
  function levelFromEvents(on) {
    clearInterval(levelTick);
    levelBase = 0;
    setLevel(0);
    if (on) levelTick = setInterval(() => setLevel(levelBase + (level - levelBase) * 0.7), 120);
  }
  // The words of a piece of speech, for telling a repeat from new words: no case, punctuation, "₹" or extra spaces.
  const sameWords = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
  const HALF_SAID = new Set(['no_amount', 'no_type', 'no_name', 'name_unused', 'ask_alone']);
  function wholeEntry(text) {
    try {
      const p = P.parse(text, state.group.members);
      const any = p.entries.length || p.attendance.length || (p.funds && p.funds.length);
      return Boolean(any) && !p.issues.some((i) => HALF_SAID.has(i.kind));
    } catch (e) { return true; }
  }
  function startListening() {
    if (!SR) return toast(tt('mic_unsupported'));
    stopVoice();
    const rec = new SR();
    recognizer = rec;
    rec.lang = I.langInfo(state.lang).speech;
    rec.interimResults = true;
    rec.continuous = true; // a sentence with pauses ("Sunita 100 bachat ... Rekha 500 kist") stays one entry
    rec.maxAlternatives = 3; // other readings of the same speech, tried if the first is not understood
    live = { final: '', interim: '', alts: [] };
    let silence = null;
    const stop = () => { try { rec.stop(); } catch (e) { /* already stopped */ } };
    const waitForSilence = (ms) => { clearTimeout(silence); silence = setTimeout(stop, ms); };
    const maxTimer = setTimeout(stop, 25000);
    waitForSilence(9000); // nothing said at all
    levelFromEvents(true);
    rec.onsoundstart = () => { levelBase = Math.max(levelBase, 0.2); setLevel(0.4); };
    rec.onspeechstart = () => { levelBase = 0.35; setLevel(0.7); };
    rec.onspeechend = () => { levelBase = 0.05; };
    rec.onresult = (ev) => {
      setLevel(0.75 + Math.random() * 0.25);
      const finals = [];
      const kept = [];
      let interim = '';
      for (let i = 0; i < ev.results.length; i++) {
        const t = ev.results[i][0].transcript.trim();
        if (!t) continue;
        if (!ev.results[i].isFinal) { interim += (interim ? ' ' : '') + t; continue; }
        const last = finals[finals.length - 1];
        // Android Chrome repeats earlier words inside later results: keep the longest version only. Compared
        // without case, punctuation or "₹" ("Sunita 500 bachat." then "sunita ₹500 bachat"), so a repeat
        // that differs only in those is never recorded twice.
        const a = last ? sameWords(last) : '', b = sameWords(t);
        if (last && b.startsWith(a)) { finals[finals.length - 1] = t; kept[kept.length - 1] = i; }
        else if (!last || !a.startsWith(b)) { finals.push(t); kept.push(i); }
      }
      live.final = finals.join(' ');
      live.alts = [1, 2].map((k) => kept.map((i) => (ev.results[i][k] || ev.results[i][0]).transcript.trim()).join(' '));
      live.interim = interim;
      paintCaptions();
      // A phone finishes a piece of speech at the end of the sentence; a laptop's Chrome finishes one at every
      // short pause ("Sunita" … "100 bachat"). So a short wait is kept for speech that already makes a whole
      // entry; a name with no amount yet, or an amount with no name, gets time for the rest of the sentence.
      waitForSilence(interim ? 2600 : wholeEntry(live.final) ? 1700 : 4000);
    };
    rec.onerror = (ev) => { if (ev.error !== 'no-speech') stopHands(); micError(ev.error, true); };
    rec.onend = () => {
      levelFromEvents(false);
      clearTimeout(silence);
      clearTimeout(maxTimer);
      if (recognizer === rec) recognizer = null;
      setOrb('idle');
      const text = (live.final || live.interim).trim();
      const alts = live.alts || [];
      live.interim = '';
      if (text) { heardBy = 'browser'; handleText(text, alts); }
      afterTurn(Boolean(text));
    };
    try { rec.start(); } catch (e) {
      levelFromEvents(false);
      clearTimeout(silence);
      clearTimeout(maxTimer);
      if (recognizer === rec) recognizer = null;
      setOrb('idle');
      micError('audio-capture', true);
      return;
    }
    setOrb('listening');
  }
  // ---------- Wispr Flow speech-to-text ----------
  // When Wispr Flow or Sarvam is first in the listening order (and its key is on the server), the mic
  // records the sentence and that service writes it down, with the members' names as dictionary words.
  // If it fails the next one in the order takes over, down to the phone's own recogniser.
  const fails = {}; // failures in a row, per engine
  let wisprRec = null;

  // Any recorded audio -> base64 16 kHz mono 16-bit WAV, the format Wispr Flow takes.
  async function decode16k(blob) {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    let decoded;
    try { decoded = await ctx.decodeAudioData(await blob.arrayBuffer()); } finally { ctx.close().catch(() => {}); }
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * 16000)), 16000);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start(0);
    return (await off.startRendering()).getChannelData(0);
  }
  const toWav16k = async (blob) => wavBase64(await decode16k(blob));
  function wavBase64(all) {
    const rate = 16000;
    // The quiet before and after the sentence is cut off, so less is sent on a slow network:
    // a quarter of a second is kept around the speech, and at least half a second in all.
    const win = rate / 50; // 20 ms
    let first = -1, last = -1;
    for (let i = 0; i < all.length; i += win) {
      const end = Math.min(all.length, i + win);
      let sum = 0;
      for (let j = i; j < end; j++) sum += all[j] * all[j];
      if (Math.sqrt(sum / (end - i)) > 0.01) { if (first < 0) first = i; last = end; }
    }
    let from = 0, to = all.length;
    if (first >= 0) {
      from = Math.max(0, first - rate / 4);
      to = Math.min(all.length, last + rate / 4);
      if (to - from < rate / 2) { from = Math.max(0, Math.min(from, all.length - rate / 2)); to = Math.min(all.length, from + rate / 2); }
    }
    const pcm = all.subarray(from, to);
    const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    const str = (o, t) => { for (let i = 0; i < t.length; i++) view.setUint8(o + i, t.charCodeAt(i)); };
    str(0, 'RIFF'); view.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    str(36, 'data'); view.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) { const v = Math.max(-1, Math.min(1, pcm[i])); view.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
    const bytes = new Uint8Array(view.buffer);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  // A long recording (a forwarded WhatsApp voice note) is cut into pieces of at most 50 s, each at the
  // quietest moment between 30 and 50 s, so no word is cut in two. Pieces with no speech are left out.
  // Sarvam's quick API takes under 30 seconds, so its pieces are cut between 15 and 28 seconds.
  function splitAtPauses(all, engine) {
    const short = engine === 'sarvam' || engine === 'gnani'; // both take at most 30 seconds a piece
    const rate = 16000, win = rate / 50, max = (short ? 28 : 50) * rate, min = (short ? 15 : 30) * rate;
    const loud = (a, b) => { let sum = 0; for (let j = a; j < b; j++) sum += all[j] * all[j]; return Math.sqrt(sum / Math.max(1, b - a)); };
    const parts = [];
    let at = 0;
    while (all.length - at > max) {
      let cut = at + max, quiet = Infinity;
      for (let i = at + min; i + win <= at + max; i += win) { const v = loud(i, i + win); if (v < quiet) { quiet = v; cut = i + win / 2; } }
      parts.push(all.subarray(at, cut));
      at = cut;
    }
    parts.push(all.subarray(at));
    return parts.filter((part) => { for (let i = 0; i + win <= part.length; i += win) if (loud(i, i + win) > 0.01) return true; return false; });
  }

  // A voice note from WhatsApp or the phone's recorder: Wispr Flow writes it down piece by piece and
  // each piece is recorded as if it had been said into the mic.
  async function importVoiceNote(blob) {
    const engine = pickRecorder();
    if (!engine) { toast(tt('note_needs_online')); return; }
    if (wisprBusy || orbMode === 'listening') { toast(tt('transcribing')); return; }
    wisprBusy = true;
    setOrb('busy');
    live = { final: '', interim: tt('note_reading') };
    paintCaptions();
    const done = () => { wisprBusy = false; if (orbMode === 'busy') setOrb('idle'); live.interim = ''; paintCaptions(); };
    let parts;
    try { parts = splitAtPauses(await decode16k(blob), engine); } catch (e) { done(); toast(tt('note_bad')); return; }
    if (parts.length > (engine === 'sarvam' || engine === 'gnani' ? 18 : 10)) { done(); toast(tt('note_long')); return; }
    const texts = [];
    for (let i = 0; i < parts.length; i++) {
      live.interim = tt('note_part', { n: i + 1, of: parts.length });
      paintCaptions();
      let res = null;
      try { res = await transcribe(engine, wavBase64(parts[i]), 30000); } catch (e) { res = null; }
      const text = res && res.status === 200 && res.data && typeof res.data.text === 'string' ? res.data.text.trim() : null;
      if (text === null) {
        if (res && res.status === 401) askPin(null);
        toast(tt('note_failed', { n: i + 1 }));
        break;
      }
      if (text) texts.push(text);
    }
    done();
    if (!texts.length) return micError('no-speech', true);
    for (const t of texts) handleText(t, [], true);
  }

  // A recorded sentence (base64 16 kHz WAV) -> {status, data: {text}}, like the server's /api/stt answer.
  // Gemini Live is reached from the phone itself, with a one-session token from the server; the others
  // go through /api/stt so their keys stay on the server.
  // While she is still speaking, the speech function is woken with a request that costs nothing (it is
  // refused before any service is called), so a cold start on the host is not added to the wait.
  let warmedAt = 0;
  function warmStt(engine) {
    if (engine === 'live' || Date.now() - warmedAt < 60000) return;
    warmedAt = Date.now();
    fetch('/api/stt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ engine }) }).catch(() => {});
  }
  async function transcribe(engine, audio, ms) {
    if (engine !== 'live') return api('POST', '/api/stt', { audio, lang: state.lang, engine, words: speechNames() }, ms);
    const tok = await api('POST', '/api/live', {}, 10000);
    if (!tok || tok.status !== 200 || !tok.data || typeof tok.data.token !== 'string') return tok;
    try {
      const text = await window.BaithakLive.transcribe({ token: tok.data.token, model: tok.data.model, wavBase64: audio, timeoutMs: ms });
      return { status: 200, data: { text } };
    } catch (e) {
      return { status: e && e.refused ? 503 : 502, data: { error: String((e && e.message) || e) } };
    }
  }

  // True while the mic is being opened (the permission prompt may be up): a second tap must not open a second one.
  let micStarting = false;
  async function startRecorded(engine) {
    if (micStarting || wisprRec) return;
    micStarting = true;
    let stream;
    try {
      warmStt(engine);
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      return micError(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'not-allowed' : 'audio-capture', true);
    } finally {
      micStarting = false;
    }
    stopVoice();
    let recorder;
    let ctx;
    let analyser;
    try {
      recorder = new MediaRecorder(stream);
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
    } catch (e) { // this browser cannot record: the mic is let go, not left open
      stream.getTracks().forEach((tr) => tr.stop());
      if (ctx) ctx.close().catch(() => {});
      return micError('audio-capture', true);
    }
    const chunks = [];
    const buf = new Float32Array(analyser.fftSize);
    const begun = Date.now();
    let spoke = false;
    let quietSince = begun;
    // The room's own noise (fans, a crowd, traffic) is measured, and speech must be clearly louder than it,
    // so a noisy hall does not keep the mic open forever and a quiet voice in a quiet room still counts.
    let floor = null;
    const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
    // Stops by itself after a pause, like the browser's recogniser: 1.8 s of quiet after speech, 9 s of nothing, 25 s at most.
    const watch = setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      const t = Date.now();
      const rms = Math.sqrt(sum / buf.length);
      if (floor === null) floor = Math.min(rms, 0.03);
      const loud = Math.min(0.08, Math.max(0.015, floor * 3));
      if (rms > loud) { spoke = true; quietSince = t; }
      else floor = floor * 0.9 + Math.min(rms, 0.03) * 0.1; // only quiet moments teach it the room's noise
      setLevel((rms - floor) / (loud * 3));
      if ((spoke && t - quietSince > 1800) || (!spoke && t - begun > 9000) || t - begun > 25000) stop();
    }, 100);
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    recorder.onstop = async () => {
      clearInterval(watch);
      setLevel(0);
      stream.getTracks().forEach((tr) => tr.stop());
      ctx.close().catch(() => {});
      wisprRec = null;
      if (!spoke || !chunks.length) { setOrb('idle'); micError('no-speech', true); return afterTurn(false); }
      wisprBusy = true;
      setOrb('busy');
      live = { final: '', interim: tt('transcribing') };
      paintCaptions();
      let res = null;
      try {
        const audio = await toWav16k(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
        res = await transcribe(engine, audio, 25000);
      } catch (e) { res = null; }
      wisprBusy = false;
      if (orbMode === 'busy') setOrb('idle');
      live.interim = '';
      const text = res && res.status === 200 && res.data && typeof res.data.text === 'string' ? res.data.text.trim() : null;
      if (text) { fails[engine] = 0; heardBy = engine; handleText(text, []); return afterTurn(true); }
      paintCaptions();
      stopHands(); // a failed transcription ends the loop: she decides when to try again
      if (text === '') { fails[engine] = 0; return micError('no-speech', true); }
      const status = res ? res.status : 0;
      if (status === 401) {
        askPin(null);
        if (askingPin) return; // the PIN form is open; after it the sentence is said again
      }
      // A failure now and then (a slow network, a busy server) only asks to say it again. The next engine
      // in the order takes over for the rest of this visit when this one has no key or credit, its daily
      // limit is used, the PIN is not given, or it failed three times in a row.
      fails[engine] = (fails[engine] || 0) + 1;
      if (status === 503 || status === 401 || (status === 429 && res.data && res.data.daily) || fails[engine] >= 3) {
        resting.add(`l_${engine}`);
        const next = pickListener();
        if (next) toast(tt('listen_switched', { from: engineName(engine), to: engineName(next) }));
        else toast(tt('listen_none'));
        render();
        return;
      }
      toast(tt('stt_retry', { name: engineName(engine) }));
    };
    try { recorder.start(250); } catch (e) {
      clearInterval(watch);
      stream.getTracks().forEach((tr) => tr.stop());
      ctx.close().catch(() => {});
      return micError('audio-capture', true);
    }
    wisprRec = { stop };
    live = { final: '', interim: '' };
    paintCaptions();
    setOrb('listening');
  }
  let micAt = 0; // when the mic opened for the sentence being said: the field-test numbers time each spoken entry
  let heardBy = ''; // the engine that wrote down the last sentence, shown under the mic
  const startMic = () => {
    if (wisprBusy) return undefined;
    const engine = pickListener();
    if (!engine) { toast(tt('listen_none')); return undefined; }
    micAt = Date.now();
    return engine === 'browser' ? startListening() : startRecorded(engine);
  };

  // Tap to talk (it stops after a pause), or hold and let go when finished. A key press works as a tap.
  function bindHold(btn) {
    if (!btn) return;
    let downAt = 0;
    let startedHere = false;
    btn.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      downAt = Date.now();
      startedHere = orbMode !== 'listening';
      toggleMic();
    });
    const up = () => {
      if (!downAt) return;
      const held = Date.now() - downAt;
      downAt = 0;
      if (startedHere && held > 700 && orbMode === 'listening') toggleMic();
    };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.onclick = (e) => { if (e.detail === 0) toggleMic(); }; // keyboard: Enter or Space
  }

  // The big mic: starts today's meeting if it has not started, then listens.
  function toggleMic() {
    stopLiveTalk(); // Baithak's mic and Gemini Live never listen at the same time
    if (wisprBusy) { toast(tt('transcribing')); return; } // the last sentence is still being written down
    if (micStarting) return; // the mic is still opening
    if (orbMode === 'listening' && wisprRec) { stopHands(); wisprRec.stop(); return; }
    if (orbMode === 'listening' && recognizer) { stopHands(); try { recognizer.stop(); } catch (e) { /* ignore */ } return; }
    if (orbMode === 'speaking' && handsLoop) { stopHands(); stopVoice(); setOrb('idle'); return; }
    handsLoop = handsFree;
    handsMisses = 0;
    if (!state.group.members.length) { location.hash = '#/meeting'; return; }
    const wasStarted = state.meeting.started;
    ensureStarted();
    if (route().page !== 'meeting') { pendingListen = true; location.hash = '#/meeting'; return; }
    if (!wasStarted) { pendingListen = true; render(); return; }
    startMic();
  }

  // On a laptop "heard nothing" is nearly always the wrong input device or a muted mic, not distance.
  const noSpeechKey = () => (window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches ? 'mic_nospeech_pc' : 'mic_nospeech');
  // Clear, actionable messages when the microphone cannot be used.
  function micError(code, inMeeting) {
    if (code === 'aborted') return;
    // 'network' means the browser could not reach its speech service. When the device is online that
    // is the browser (Brave, Arc and other Chromium builds without Google's voice service), not the internet.
    // Google's own Chrome has the service, so there it is the connection (Wi-Fi, a VPN or a firewall).
    const realChrome = Boolean(navigator.userAgentData && navigator.userAgentData.brands.some((x) => x.brand === 'Google Chrome')) && !navigator.brave;
    const network = navigator.onLine === false ? 'mic_network' : realChrome ? 'mic_service_chrome' : 'mic_service';
    const key = { 'not-allowed': 'mic_blocked', 'service-not-allowed': 'mic_blocked', 'audio-capture': 'mic_nomic', network,
      'language-not-supported': 'lang_unsupported' }[code] || noSpeechKey();
    if (key === 'mic_blocked') {
      openModal(`<div><h3>${esc(tt('mic_help_title'))}</h3><p class="hint" style="margin-top:8px;font-size:14px;line-height:1.6">${esc(tt('mic_help'))}</p></div>
        <div class="modal-actions"><button class="btn primary" data-a="ok">${esc(tt('done'))}</button></div>`, (b) => { b.querySelector('[data-a=ok]').onclick = closeModal; });
    }
    if (inMeeting) {
      pushFeed({ role: 'app', notes: [{ level: 'ask', code: 'mic', p: { key, lang: I.langInfo(state.lang).native } }] });
      render();
    } else if (key !== 'mic_blocked') {
      toast(tt(key, { lang: I.langInfo(state.lang).native }));
    }
  }
  // One short utterance, e.g. a member's name during setup. The listening order is used here too:
  // Sarvam (or Wispr Flow) when it has a key, the browser's recogniser otherwise or once it rests.
  let onceRec = null; // { abort } of the short listen in progress
  function stopListenOnce() {
    if (!onceRec) return;
    const r = onceRec;
    onceRec = null;
    r.abort();
  }
  function listenOnce(onText, onState) {
    if (onceRec || orbMode === 'listening' || wisprBusy) return; // already listening
    const engine = pickRecorder();
    if (engine) return recordOnce(engine, onText, onState);
    return listenOnceBrowser(onText, onState);
  }
  async function recordOnce(engine, onText, onState) {
    let cancelled = false;
    let stopRec = () => {};
    const handle = { abort: () => { cancelled = true; stopRec(); } };
    onceRec = handle;
    const finish = () => { if (onceRec === handle) onceRec = null; if (onState) onState(false); };
    let stream;
    try {
      warmStt(engine);
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      finish();
      return micError(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'not-allowed' : 'audio-capture', false);
    }
    if (cancelled) { stream.getTracks().forEach((tr) => tr.stop()); return finish(); }
    stopVoice();
    let recorder, ctx, analyser;
    try {
      recorder = new MediaRecorder(stream);
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
    } catch (e) { // this browser cannot record: the browser's recogniser listens instead
      stream.getTracks().forEach((tr) => tr.stop());
      if (ctx) ctx.close().catch(() => {});
      if (onceRec === handle) onceRec = null;
      return listenOnceBrowser(onText, onState);
    }
    const chunks = [];
    const buf = new Float32Array(analyser.fftSize);
    const begun = Date.now();
    let spoke = false, quietSince = begun, floor = null;
    stopRec = () => { if (recorder.state !== 'inactive') recorder.stop(); };
    // A name is short: it stops 0.9 s after the voice ends, after 7 s of nothing, or at 10 s.
    const watch = setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      const t = Date.now();
      const rms = Math.sqrt(sum / buf.length);
      if (floor === null) floor = Math.min(rms, 0.03);
      const loud = Math.min(0.08, Math.max(0.015, floor * 3));
      if (rms > loud) { spoke = true; quietSince = t; } else floor = floor * 0.9 + Math.min(rms, 0.03) * 0.1;
      if ((spoke && t - quietSince > 900) || (!spoke && t - begun > 7000) || t - begun > 10000) stopRec();
    }, 100);
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    recorder.onstop = async () => {
      clearInterval(watch);
      stream.getTracks().forEach((tr) => tr.stop());
      ctx.close().catch(() => {});
      if (cancelled) return finish();
      if (!spoke || !chunks.length) { finish(); return toast(tt(noSpeechKey())); }
      if (onState) onState('busy'); // the mic has stopped: say that it is being written down
      let res = null;
      try {
        const audio = await toWav16k(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
        // A name waits at most 10 s: past that the phone's own recogniser is quicker to try again with.
        res = await transcribe(engine, audio, 10000);
      } catch (e) { res = null; }
      const still = onceRec === handle && !cancelled;
      finish();
      if (!still) return;
      const text = res && res.status === 200 && res.data && typeof res.data.text === 'string' ? res.data.text.trim() : null;
      if (text && /\p{L}/u.test(text)) { fails[engine] = 0; heardBy = engine; return onText(text, [text]); }
      if (text !== null) { fails[engine] = 0; return toast(tt('heard_unclear')); }
      // Same rule as the big mic: no key, no credit or three failures in a row rest it for this visit.
      const status = res ? res.status : 0;
      fails[engine] = (fails[engine] || 0) + 1;
      if (status === 503 || status === 401 || (status === 429 && res.data && res.data.daily) || fails[engine] >= 3) {
        resting.add(`l_${engine}`);
        const next = pickListener();
        toast(next ? tt('listen_switched', { from: engineName(engine), to: engineName(next) }) : tt('listen_none'));
        return;
      }
      toast(tt('stt_retry', { name: engineName(engine) }));
    };
    try { recorder.start(250); } catch (e) {
      clearInterval(watch);
      stream.getTracks().forEach((tr) => tr.stop());
      ctx.close().catch(() => {});
      if (onceRec === handle) onceRec = null;
      return listenOnceBrowser(onText, onState);
    }
    if (onState) onState(true);
  }
  function listenOnceBrowser(onText, onState) {
    if (!SR) return toast(tt('mic_unsupported'));
    stopVoice();
    const rec = new SR();
    onceRec = { abort: () => { rec.onresult = null; rec.onerror = null; try { rec.abort(); } catch (e) { /* ignore */ } } };
    const handle = onceRec;
    rec.lang = I.langInfo(state.lang).speech;
    rec.interimResults = false;
    rec.continuous = false;
    rec.maxAlternatives = 3;
    let got = false;
    let sound = false; // the mic picked up a voice: an empty answer then means the words were unclear, not that the mic is wrong
    rec.onsoundstart = () => { sound = true; };
    rec.onspeechstart = () => { sound = true; };
    rec.onnomatch = () => { got = true; toast(tt('heard_unclear')); };
    rec.onresult = (ev) => {
      const r = ev.results[ev.results.length - 1];
      const options = Array.from(r).map((a) => a.transcript.trim()).filter((t) => /\p{L}/u.test(t));
      got = true;
      if (options.length) onText(options[0], options);
      else toast(tt('not_a_name'));
    };
    rec.onerror = (ev) => { got = true; micError(ev.error, false); };
    rec.onend = () => {
      const current = onceRec === handle;
      if (current) onceRec = null;
      if (!got && current) toast(tt(sound ? 'heard_unclear' : noSpeechKey()));
      if (onState) onState(false);
    };
    try { rec.start(); } catch (e) { onceRec = null; return; }
    if (onState) onState(true);
  }

  function paintCaptions() {
    const el = $('captions');
    if (!el) return;
    el.innerHTML = live.final || live.interim
      ? `<span>${esc(live.final)}</span><span class="interim">${esc(live.interim)}</span>`
      : `<span class="ph">${esc(tt('your_words'))}</span>`;
  }

  // ---------- actions ----------
  const now = () => new Date().toLocaleTimeString(I.locale(state.lang), { hour: '2-digit', minute: '2-digit' });
  let srPending = false;
  function pushFeed(item) {
    state.feed.push({ ...item, time: now() });
    // A screen reader hears each reply of the app (a question about a name, a refused loan) once, as it comes;
    // the feed is redrawn often, so it cannot be the live region itself. Read after the next draw.
    if (item.role === 'app') srPending = true;
  }

  // Starts the meeting on a date (today unless another is chosen). Every entry is kept under it.
  function startMeeting(date) {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : L.localDate();
    state.meeting = { ...L.newMeeting(d), id: state.meeting.id || uid('mt'), notes: state.meeting.notes || '' };
    state.feed = [];
    feedSeen = 0;
    lastTouched = new Set();
    pushFeed({ role: 'app', notes: [{ level: 'ok', code: 'started', p: { date: d } }] });
    save();
  }
  const ensureStarted = () => { if (!state.meeting.started) startMeeting(L.localDate()); };
  function markRemoved(batchId) { for (const f of state.feed) if (f.batchId === batchId) f.removed = true; }

  // With "Is this right?" on, a spoken or typed sentence is read back and waits for the member's
  // yes (it stays) or no (it is removed). Saying the next entry instead counts as a yes.
  let pendingConfirm = null; // id of the sentence waiting for a yes or no
  let pendingBig = null; // the same, when it holds a large amount: going on without a yes takes it out
  let pendingWhy = 'big_dropped'; // what is said when it goes: a large amount, or Gemini's reading of the sentence
  if (bigWaiting && state.meeting.batches.some((b) => b.id === bigWaiting.id)) {
    const f = state.feed.find((x) => x.batchId === bigWaiting.id);
    if (f) { f.notes = [...(f.notes || []), bigWaiting.note]; pendingConfirm = bigWaiting.id; pendingBig = bigWaiting.id; pendingWhy = 'big_dropped'; }
  }
  let pendingNick = null; // { id, nick }: a nickname said aloud, waiting for a yes
  let entryMs = null; // how long the sentence took from the mic opening, for the field-test numbers
  // force: always ask "is this right?" (Gemini's reading of a sentence, which is never kept unasked).
  function record(text, parsed, ask, force) {
    ensureStarted();
    const batch = L.applyParsed(state.group, state.meeting, text, parsed);
    const stored = batch.entries.length > 0 || batch.attendance.length > 0 || (batch.funds || []).length > 0;
    lastTouched = new Set([...batch.entries.map((e) => e.memberId), ...batch.attendance.map((a) => a.memberId)]);
    const notes = batch.notes.slice();
    const limit = bigLimit(state.group);
    // a large amount, a member's or a bank deposit or withdrawal (the passbook balance only checks, so it never needs one)
    const bigOne = limit > 0 ? [...batch.entries, ...(batch.funds || []).filter((f) => f.source === L.ACCOUNT && f.kind !== 'balance')]
      .filter((e) => e.amount >= limit).sort((a, b) => b.amount - a.amount)[0] : null;
    // A voice note's sentences skip the everyday "is this right?", but never the yes a large amount needs:
    // unanswered, it is taken out when the next sentence comes (Aditya's #5: ₹20,000 booked from a voice note).
    const asking = Boolean(stored && (ask ? (state.confirm || bigOne || force) : (bigOne || force)));
    pendingConfirm = asking ? batch.id : null;
    pendingBig = asking && (bigOne || force) ? batch.id : null; // Gemini's reading also goes if it is not answered
    pendingWhy = bigOne ? 'big_dropped' : 'guess_dropped';
    if (batch.mode === 'upi') notes.push({ level: 'info', code: 'upi_paid', p: {} });
    if (stored && !asking && !notes.some((n) => n.level !== 'info')) notes.push({ level: 'ok', code: 'ok', p: {} });
    if (asking && bigOne) notes.push({ level: 'ask', code: 'big_q', p: { v: bigOne.amount } });
    else if (asking) notes.push({ level: 'ask', code: 'confirm_q', p: {}, ...(force ? { hold: true } : {}) });
    const ms = entryMs;
    entryMs = null;
    if (stored) pilot('entry', ms);
    if (notes.some((n) => n.level === 'ask' && n.code !== 'confirm_q' && n.code !== 'big_q')) pilot('asked');
    pendingPick = pickFor(text, parsed);
    pushFeed({ role: 'app', batchId: stored ? batch.id : null, entries: batch.entries, attendance: batch.attendance, ...(batch.funds ? { funds: batch.funds } : {}), notes, ...(pendingPick ? { pick: pendingPick.id } : {}) });
    speak(I.readBack(state.lang, state.group, batch) + (asking && bigOne ? ' ' + tt('n_big_q', { v: bigOne.amount + ' ' + I.rupeeWord(state.lang) }) : asking ? ' ' + tt('n_confirm_q') : ''));
    buzz(notes.some((n) => n.level === 'warn' || n.level === 'ask' && n.code !== 'confirm_q') ? 'check' : stored ? 'ok' : 'check');
    save();
    render();
  }
  // A phone in the bookkeeper's hand says what happened without her looking: one short tick when an entry
  // is written, two when something needs checking. Phones and browsers without vibration just skip it.
  function buzz(kind) {
    if (reduceMotion || typeof navigator.vibrate !== 'function') return;
    try { navigator.vibrate(kind === 'ok' ? 25 : [30, 70, 30]); } catch (e) { /* not allowed here */ }
  }
  // Baithak asked whose entry it was ("Swami" matched no one; "Saumya" sounds like two members): the
  // members it could be are shown as buttons under the question, and the entry waits for a tap.
  // The waiting question is kept in the feed on this phone, so a reload (an app update, or Android
  // closing the tab while WhatsApp is open) still shows the buttons and keeps the amount waiting.
  const PICK_KEY = 'baithak.pick';
  const savedPick = (st) => {
    let pk = null;
    try { pk = JSON.parse(localStorage.getItem(PICK_KEY)); } catch (e) { /* none */ }
    const shown = pk && (st.feed || []).some((x) => x.pick === pk.id); // still the question on screen
    return shown && Array.isArray(pk.options) && Array.isArray(pk.entries) ? pk : null;
  };
  let pendingPick = savedPick(state);
  function clearPick() {
    pendingPick = null;
    for (const f of state.feed) if (f.pick) delete f.pick;
    try { localStorage.removeItem(PICK_KEY); } catch (e) { /* ignore */ }
  }
  function pickFor(text, parsed) {
    const pk = buildPick(text, parsed);
    try { if (pk) localStorage.setItem(PICK_KEY, JSON.stringify(pk)); else localStorage.removeItem(PICK_KEY); } catch (e) { /* kept in memory */ }
    return pk;
  }
  function buildPick(text, parsed) {
    const amb = parsed.issues.filter((x) => x.kind === 'ambiguous' && x.pending && x.pending.length);
    const lost = parsed.issues.filter((x) => x.kind === 'no_name' && x.type && x.type !== 'attendance' && x.amount > 0);
    if (amb.length === 1 && !lost.length) return { id: uid('pk'), text, options: amb[0].ids, entries: amb[0].pending, heard: '' };
    if (amb.length || !lost.length) return null;
    const words = (parsed.unknown || []).filter((w) => /^\D{3,}$/.test(w));
    if (lost.length > 1 && words.length !== 1) return null; // amounts with no name at all: asked about, not guessed
    return { id: uid('pk'), text, options: state.group.members.map((m) => m.id), entries: lost.map((x) => ({ type: x.type, amount: x.amount })), heard: words.length === 1 ? words[0] : '' };
  }
  function pickMember(id, said) {
    const pk = pendingPick;
    clearPick();
    const m = memberOf(id);
    if (!pk || !m || !pk.options.includes(id)) return;
    pushFeed({ role: 'user', text: said || nm(m) });
    // A name speech got wrong ("Swami" for Soumy) is kept as another way of saying hers, unless it already
    // means someone. Her page lists these and can forget one.
    if (pk.heard && !P.findMember(pk.heard, state.group.members) && !(m.aliases || []).includes(pk.heard) && (m.aliases || []).length < 20) {
      m.aliases = [...(m.aliases || []), pk.heard];
      pushFeed({ role: 'app', notes: [{ level: 'info', code: 'learned', p: { heard: pk.heard, m: id } }] });
    }
    record(`${pk.text} → ${nm(m)}`, { command: null, entries: pk.entries.map((e) => ({ memberId: id, type: e.type, amount: e.amount })),
      attendance: [], issues: [], fuzzy: [], unknown: [], exclude: [], paise: false }, true);
  }

  function answerConfirm(yes) {
    const id = pendingConfirm;
    pendingConfirm = null;
    pendingBig = null;
    if (!id) return;
    for (const f of state.feed) if (f.batchId === id) f.notes = (f.notes || []).filter((n) => n.code !== 'confirm_q' && n.code !== 'big_q');
    if (!yes) {
      pilot('corrected');
      if (removeBatchById(id)) speak(tt('sp_undo'));
      else { save(); render(); } // kept (removing it would break later entries): the question is gone, the entry stays
      return;
    }
    pushFeed({ role: 'app', notes: [{ level: 'ok', code: 'confirmed', p: {} }] });
    speak(tt('n_confirmed'));
    save();
    render();
  }

  // "Is this right?" answered with a correction: "nahi, byaaj 40 tha", "galat, 400", "nahi, Rekha 600 kist".
  // The sentence being asked about is taken out and recorded again with the corrected amount or type,
  // read back, and asked about once more. Anything it cannot match to one entry is left alone (false).
  function correctedEntries(batch, rest) {
    const r = P.parse(rest, state.group.members);
    const entries = batch.entries.map((e) => ({ memberId: e.memberId, type: e.type, amount: e.amount }));
    if (!entries.length) return null;
    let changed = false;
    const fix = (pick, change) => {
      const hits = entries.filter(pick);
      if (hits.length !== 1) return false;
      Object.assign(hits[0], change);
      changed = true;
      return true;
    };
    const only = () => entries.length === 1;
    for (const e of r.entries) {
      if (fix((x) => x.memberId === e.memberId && x.type === e.type, { amount: e.amount })) continue;
      if (fix((x) => x.memberId === e.memberId, { type: e.type, amount: e.amount })) continue;
      if (only() && fix(() => true, { memberId: e.memberId, type: e.type, amount: e.amount })) continue;
      return null;
    }
    for (const i of r.issues) {
      if (!(i.amount > 0)) continue;
      if (i.kind === 'no_name' && i.type && i.type !== 'attendance') {
        if (fix((x) => x.type === i.type, { amount: i.amount }) || (only() && fix(() => true, { type: i.type, amount: i.amount }))) continue;
        return null;
      }
      if (i.kind === 'no_type') {
        if (i.memberId ? fix((x) => x.memberId === i.memberId, { amount: i.amount }) : only() && fix(() => true, { amount: i.amount })) continue;
        return null;
      }
    }
    return changed ? entries : null;
  }
  function correctConfirm(input, alts) {
    const id = pendingConfirm;
    const batch = state.meeting.batches.find((b) => b.id === id);
    if (!batch || (batch.funds || []).length) return false; // group-fund sentences are corrected by removing them
    for (const t of [input, ...(alts || [])]) {
      const rest = P.correction(t);
      const entries = rest && correctedEntries(batch, rest);
      if (!entries) continue;
      pushFeed({ role: 'user', text: String(input).trim() });
      for (const f of state.feed) if (f.batchId === id) f.notes = (f.notes || []).filter((n) => n.code !== 'confirm_q' && n.code !== 'big_q');
      pendingConfirm = null;
      pendingBig = null;
      pilot('corrected');
      if (!removeBatchById(id)) return true; // it could not be taken out (later entries depend on it): nothing changes
      record(`${batch.text} → ${String(input).trim()}`, { command: null, entries, attendance: batch.attendance || [], issues: [], fuzzy: [], unknown: [], exclude: [], paise: false }, true);
      return true;
    }
    return false;
  }

  // Speech recognition offers a few readings of what was said. The first one the ledger fully
  // understands wins; if none is clear, the first reading is used and the app asks again.
  function bestReading(text, alts) {
    const options = [...new Set([text, ...(alts || [])].map((t) => String(t || '').trim()).filter(Boolean))];
    const read = options.map((t) => ({ t, r: P.parse(t, state.group.members) }));
    const understood = (x) => x.r.command || x.r.entries.length || x.r.attendance.length || (x.r.funds || []).length;
    return read.find((x) => understood(x) && !x.r.issues.length) || read.find(understood) || read[0];
  }

  // "Sunita ko Sunu bhi kehte hain": a nickname said aloud. Baithak asks before keeping it, and a nickname
  // that already means another member is refused. Returns true if the sentence was a nickname.
  function askNickname(input) {
    const nk = T.nicknameSentence(input);
    if (!nk || P.parse(input, state.group.members).entries.length) return false;
    pushFeed({ role: 'user', text: String(input).trim() });
    const who = P.findMember(nk.name, state.group.members);
    const m = who && memberOf(who.id);
    let note;
    if (!m) note = { level: 'ask', code: 'nick_unknown', p: { name: nk.name } };
    else {
      // Each other member is checked on her own, so a nickname that only sounds like her ("Savita" for
      // Savitri) is refused too: kept, a later "Savitri" heard as "Savita" would go to the wrong member unasked.
      const near = P.findMember(nk.nickname, state.group.members); // the closest member, named in the reply
      let other = near && near.id !== m.id ? { id: near.id, fuzzy: near.fuzzy } : null;
      for (const x of state.group.members) {
        if (x.id === m.id) continue;
        const hit = P.findMember(nk.nickname, [x]);
        if (hit && (!other || (other.fuzzy && !hit.fuzzy))) other = { id: x.id, fuzzy: hit.fuzzy };
      }
      if (other) note = { level: 'warn', code: other.fuzzy ? 'nick_close' : 'nick_taken', p: { nick: nk.nickname, other: nm(memberOf(other.id)) } };
      else {
        pendingNick = { id: m.id, nick: P.cleanName(nk.nickname) || nk.nickname };
        note = { level: 'ask', code: 'nick_q', p: { nick: pendingNick.nick, m: m.id } };
      }
    }
    pushFeed({ role: 'app', notes: [note] });
    speak(I.noteText(state.lang, note, state.group, true));
    save();
    render();
    return true;
  }

  // fromNote: a piece of a voice note. "Is this right?" is for people answering live: in a recording, a
  // lone "nahi" is part of the conversation, never an answer, so pieces are not asked about.
  function handleText(input, alts, fromNote) {
    if (thinkBusy) { thinkQueue.push([input, alts, fromNote]); return; } // Gemini is still reading the last one: this waits its turn
    entryMs = micAt && !fromNote ? Date.now() - micAt : null;
    micAt = 0;
    if (pendingNick) {
      const nk = pendingNick;
      pendingNick = null;
      const answer = [input, ...(alts || [])].map((t) => P.yesNo(t)).find(Boolean);
      if (answer) {
        pushFeed({ role: 'user', text: String(input).trim() });
        const m = memberOf(nk.id);
        if (answer === 'yes' && m) {
          m.aliases = [...(m.aliases || []).filter((a) => a !== nk.nick), nk.nick].slice(-20);
          pushFeed({ role: 'app', notes: [{ level: 'ok', code: 'nick_saved', p: { nick: nk.nick, m: m.id } }] });
          speak(I.noteText(state.lang, { code: 'nick_saved', p: { nick: nk.nick, m: m.id } }, state.group, true));
          logAct('nickname', `${nm(m)}: +${nk.nick}`);
        } else {
          pushFeed({ role: 'app', notes: [{ level: 'info', code: 'nick_cancel', p: {} }] });
          speak(tt('n_nick_cancel'));
        }
        save();
        render();
        return;
      }
    }
    if (!fromNote && askNickname(input)) return;
    if (pendingPick) {
      // "Soumy" said on its own answers "whose was it?"; anything else is a new entry
      for (const t of [input, ...(alts || [])]) {
        const words = String(t || '').trim().split(/\s+/).filter(Boolean);
        const who = words.length && words.length <= 3 ? P.findMember(t, state.group.members) : null;
        if (who && !who.fuzzy && pendingPick.options.includes(who.id) && !P.parse(t, state.group.members).entries.length) { pickMember(who.id, String(input).trim()); return; }
      }
      clearPick();
    }
    if (pendingConfirm) {
      const answer = fromNote ? null : [input, ...(alts || [])].map((t) => P.yesNo(t)).find(Boolean);
      if (answer) { pushFeed({ role: 'user', text: String(input).trim() }); answerConfirm(answer === 'yes'); return; }
      if (!fromNote && correctConfirm(input, alts)) return;
      const big = pendingBig === pendingConfirm ? pendingConfirm : null;
      pendingConfirm = null; // the next entry was said instead: the last one stands, unless it held a large amount
      pendingBig = null;
      for (const f of state.feed) if (f.notes) f.notes = f.notes.filter((n) => n.code !== 'confirm_q' && n.code !== 'big_q');
      if (big && removeBatchById(big, true)) {
        pushFeed({ role: 'app', notes: [{ level: 'warn', code: pendingWhy, p: {} }] });
        pilot('corrected');
      }
    }
    const best = bestReading(input, alts);
    // Gemini reads it first (when it is first in the order), or reads what the parser could not. Not for
    // the pieces of a voice note: those are never asked about, and Gemini's readings always are.
    if (!fromNote && useGemini() && /[\p{L}\p{N}]/u.test(best.t) && (geminiFirst() || !fullyRead(best.r))) {
      thinkThen(input, alts, best);
      return;
    }
    finishText(best, fromNote);
  }
  const readingKey = (r) => JSON.stringify([r.command || '', r.memberId || '', r.amount || 0,
    r.entries.map((e) => `${e.memberId}:${e.type}:${e.amount}`).sort(), r.attendance.map((a) => `${a.memberId}:${a.present}`).sort(),
    (r.funds || []).map((f) => JSON.stringify(f)).sort(), r.mode || '']);
  const sameReading = (a, b) => readingKey(a) === readingKey(b);
  const readAny = (r) => Boolean(r.command || r.entries.length || r.attendance.length || (r.funds || []).length);
  const fullyRead = (r) => readAny(r) && !r.issues.length;
  function finishText(best, fromNote, via) {
    const text = best.t;
    const parsed = best.r;
    live = { final: text, interim: '' };
    if (!parsed.command) ensureStarted();
    // Gemini's reading is shown next to what was said, and asked about before it counts.
    const shown = via ? `${text} → ${via}` : text;
    pushFeed({ role: 'user', text: shown });
    if (parsed.command) return command(parsed.command, true, parsed);
    record(shown, parsed, !fromNote, Boolean(via));
  }
  // Gemini may answer questions and read entries, but never undo or close the meeting: a misheard
  // sentence must not remove anything. Those two are said plainly (or tapped) instead.
  const GEMINI_COMMANDS = new Set(['summary', 'dues', 'balance', 'loanq']);
  // The members' names for Gemini (on a speech-only host the server has no ledger to take them from).
  const thinkMembers = () => ((state.group && state.group.members) || []).slice(0, 200).map((m) => ({
    name: (m.names && m.names.en) || m.name,
    other: [...new Set([m.name, ...Object.values(m.names || {}), ...(m.aliases || [])])].filter((w) => typeof w === 'string' && w.trim() && w.length <= 64).slice(0, 12),
  }));
  const thinkQueue = []; // sentences given while Gemini was reading one: handled after it, in order
  async function thinkThen(input, alts, best) {
    thinkBusy = true;
    // No new recording while Gemini reads this one; a recording already running (she typed meanwhile) is left alone.
    const holdMic = orbMode === 'idle' && !wisprBusy;
    if (holdMic) { wisprBusy = true; setOrb('busy'); }
    const was = { state, meeting: state.meeting.id };
    live = { final: best.t, interim: tt('thinking') };
    paintCaptions();
    const readings = [...new Set([input, ...(alts || [])].map((t) => String(t || '').trim()).filter((t) => t && t !== best.t))].slice(0, 4);
    let res = null;
    try { res = await api('POST', '/api/think', { text: best.t, alts: readings, lang: state.lang, members: thinkMembers() }, 15000); } catch (e) { res = null; }
    thinkBusy = false;
    if (holdMic) { wisprBusy = false; if (orbMode === 'busy') setOrb('idle'); }
    live.interim = '';
    // She left the meeting, or another phone's ledger replaced this one, while Gemini was reading:
    // nothing is recorded into a meeting she is no longer at.
    if (state !== was.state || state.meeting.id !== was.meeting || !location.hash.startsWith('#/meeting')) {
      thinkQueue.length = 0;
      paintCaptions();
      if (wantRelisten && !isSpeaking()) { wantRelisten = false; relisten(); }
      return;
    }
    const st = res ? res.status : 0;
    // No key, quota or today's limit used, or the PIN missing: Gemini rests for this visit; the parser carries on.
    if (st === 503 || st === 401 || (st === 429 && res.data && res.data.daily)) resting.add('t_gemini');
    if (st === 401) askPin(null);
    const sentence = st === 200 && res.data && res.data.understood === true && typeof res.data.sentence === 'string' ? res.data.sentence.trim() : '';
    let used = false;
    if (sentence && sentence.length <= 300) {
      const r = P.parse(sentence, state.group.members);
      // Used only if it reads at least as well as the parser's own reading did.
      if (readAny(r) && (!r.command || GEMINI_COMMANDS.has(r.command)) && (!fullyRead(best.r) || fullyRead(r))) {
        used = true;
        // Gemini read it the same way the parser did: nothing new to ask about.
        if (fullyRead(best.r) && sameReading(best.r, r)) finishText(best, false);
        else finishText({ t: best.t, r }, false, r.command ? '' : sentence);
      }
    }
    if (!used) finishText(best, false);
    while (thinkQueue.length && !thinkBusy) handleText(...thinkQueue.shift());
    // The reply may not be said aloud (replies switched off): hands-free still listens again.
    if (wantRelisten && !isSpeaking()) { wantRelisten = false; relisten(); }
  }

  // Quick entries from a member's page or the register, without speaking.
  function quick(memberId, kind, amount) {
    const m = memberOf(memberId);
    if (!m) return;
    if (kind !== 'present' && kind !== 'absent' && !(amount > 0)) return; // a ₹0 entry records nothing
    ensureStarted();
    const parsed = { command: null, entries: [], attendance: [], issues: [], fuzzy: [], unknown: [] };
    let label;
    if (kind === 'present' || kind === 'absent') {
      parsed.attendance.push({ memberId, present: kind === 'present' });
      label = `${nm(m)} · ${tt(kind)}`;
    } else {
      parsed.entries.push({ memberId, type: kind, amount });
      label = `${nm(m)} · ${I.typeWord(state.lang, kind)} ${R(amount)}`;
    }
    pushFeed({ role: 'user', text: label });
    record(label, parsed);
  }

  // Removes one sentence, with everything it recorded, from the open meeting.
  function removeBatchById(batchId) {
    if (L.removalBreaks(state.group, state.meeting, (mt) => L.removeBatch(mt, batchId))) { toast(tt('undo_blocked')); return false; }
    const b = L.removeBatch(state.meeting, batchId);
    if (!b) return false;
    if (pendingConfirm === batchId) pendingConfirm = null;
    remember('batches', batchId);
    markRemoved(batchId);
    pushFeed({ role: 'app', notes: [{ level: 'ok', code: 'undo_done', p: { text: b.text } }] });
    lastTouched = new Set();
    save();
    render();
    toast(tt('entry_removed'));
    return true;
  }
  // Removes a member's latest entry of one type, e.g. a saving tapped by mistake.
  function removeOne(memberId, type) {
    if (L.removalBreaks(state.group, state.meeting, (mt) => L.removeEntry(mt, memberId, type))) { toast(tt('undo_blocked')); return; }
    const sizes = new Map(state.meeting.batches.map((b) => [b, b.entries.length]));
    const e = L.removeEntry(state.meeting, memberId, type);
    if (!e) return;
    const notAbout = (x) => !(x.p && x.p.m === memberId);
    for (const [b, n] of sizes) {
      for (const f of state.feed) if (f.batchId === b.id) f.notes = (f.notes || []).filter(notAbout);
      if (!state.meeting.batches.includes(b)) remember('batches', b.id);
      else if (b.entries.length !== n) { b.notes = b.notes.filter(notAbout); renewBatch(b); }
    }
    pushFeed({ role: 'app', notes: [{ level: 'ok', code: 'undo_done', p: { text: `${nm(memberOf(memberId))} · ${I.typeWord(state.lang, type)} ${R(e.amount)}` } }] });
    lastTouched = new Set([memberId]);
    save();
    render();
    toast(tt('entry_removed'));
  }
  // A tap in the register records the fixed saving, or opens the member if it is already recorded.
  function tapTick(id) {
    const r = L.computeState(state.group, state.meeting).rows[id];
    if (!r) return;
    if ((state.meeting.started && (r.saving > 0 || r.attendance === false)) || !(state.group.monthlySaving > 0)) { location.hash = '#/members/' + id; return; }
    quick(id, 'saving', state.group.monthlySaving);
  }

  // "Rekha ka hisaab batao": says Rekha's savings, loan, and the interest due at this meeting. Nothing is recorded.
  function answerBalance(id) {
    const m = memberOf(id);
    if (!m) return;
    const r = L.computeState(state.group, state.meeting).rows[id];
    const interestDue = r.loanBefore > 0 && r.interest === 0 ? r.expectedInterest : 0;
    const notes = [{ level: 'ok', code: interestDue ? 'balance_int' : 'balance', p: { m: id, saved: r.savingsAfter, due: r.loanAfter, int: interestDue } }];
    // and her instalment still to pay today, from the repayment schedule
    const plan = L.repaySchedule(state.group, state.meeting, state.history).rows[id];
    const inst = plan && plan.left ? { level: plan.overdue > plan.paid ? 'warn' : 'info', code: 'due_member', p: { m: id, v: plan.left } } : null;
    if (inst) notes.push(inst);
    pushFeed({ role: 'app', notes });
    lastTouched = new Set([id]);
    speak(I.balanceSpeech(state.lang, m, r, interestDue) + (inst ? ' ' + I.noteText(state.lang, inst, state.group, true) : ''));
    save();
    render();
  }

  // "Aaj kiski kist baaki hai?": everyone's instalment and interest still due at this meeting, said aloud. Nothing is recorded.
  function answerDues(fromVoice) {
    if (!fromVoice) pushFeed({ role: 'user', text: tt('read_dues') });
    const sched = L.repaySchedule(state.group, state.meeting, state.history);
    pushFeed({ role: 'app', notes: [{ level: 'ok', code: 'dues', p: {} }] });
    speak(I.duesSpeech(state.lang, state.group, sched));
    save();
    render();
    const card = $('dueCard');
    if (card) card.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  // "Meena ko kitna loan de sakte hain?": the limit and the reasons, said and shown. Nothing is recorded.
  function answerLoan(id, asked) {
    const a = L.loanAdvice(state.group, state.meeting, state.history, id, asked);
    if (!a) return;
    const notes = [];
    if (a.asked) notes.push(a.ok ? { level: 'ok', code: 'adv_yes', p: { m: id, asked: a.asked, limit: a.limit } } : { level: 'warn', code: 'adv_no', p: { m: id, asked: a.asked, limit: a.limit } });
    else notes.push(a.limit > 0 ? { level: 'ok', code: 'adv_limit', p: { m: id, v: a.limit } } : { level: 'warn', code: 'adv_none', p: { m: id } });
    if (a.x) {
      notes.push({ level: 'info', code: 'adv_rule', p: { x: a.x, saved: a.saved, full: Math.round(a.saved * a.x) } });
      if (a.due) notes.push({ level: 'info', code: 'adv_due', p: { due: a.due } });
      notes.push({ level: 'info', code: a.bound === 'cash' ? 'adv_cash_bound' : 'adv_cash', p: { cash: a.cash } });
    } else notes.push({ level: 'info', code: 'adv_norule', p: { cash: a.cash } });
    if (a.owed) notes.push({ level: a.paid === a.owed ? 'ok' : 'warn', code: 'adv_paid', p: { n: a.paid, t: a.owed } });
    pushFeed({ role: 'app', notes });
    lastTouched = new Set([id]);
    speak(notes.map((n) => I.noteText(state.lang, n, state.group, true)).join(' '));
    save();
    render();
  }

  function command(cmd, fromVoice, parsed) {
    if (cmd === 'balance') return answerBalance(parsed && parsed.memberId);
    if (cmd === 'loanq') return answerLoan(parsed && parsed.memberId, parsed && parsed.amount);
    if (cmd === 'dues') return answerDues(fromVoice);
    if (cmd === 'undo') {
      if (!fromVoice) pushFeed({ role: 'user', text: tt('undo') });
      if (state.meeting.batches.length && L.removalBreaks(state.group, state.meeting, (mt) => mt.batches.pop())) { toast(tt('undo_blocked')); save(); render(); return; }
      const removed = state.meeting.batches.pop();
      if (removed) { remember('batches', removed.id); markRemoved(removed.id); if (pendingConfirm === removed.id) pendingConfirm = null; pilot('undone'); }
      pushFeed({ role: 'app', notes: [removed ? { level: 'ok', code: 'undo_done', p: { text: removed.text } } : { level: 'ask', code: 'undo_none', p: {} }] });
      speak(removed ? tt('sp_undo') : tt('n_undo_none'));
      lastTouched = new Set();
      save();
      render();
    } else if (cmd === 'summary') {
      if (!fromVoice) pushFeed({ role: 'user', text: tt('read_summary') });
      const snap = L.computeState(state.group, state.meeting);
      pushFeed({ role: 'app', notes: [{ level: 'ok', code: 'summary', p: { ...snap.totals, cash: Math.round(snap.box), ...(snap.bank && snap.bank.known ? { bank: snap.bank.after } : {}) } }] });
      save();
      render();
      openSummary();
    } else if (cmd === 'close') {
      save();
      render();
      confirmClose();
    }
  }

  function openSummary() {
    const s = L.computeState(state.group, state.meeting);
    const x = s.totals;
    const text = I.summaryText(state.lang, s);
    openModal(`
      <div><div class="eyebrow">${esc(fmtDate(liveDate()))}</div><h3>${esc(tt('summary_title'))}</h3></div>
      <div class="sum">
        <div><div class="l">${esc(tt('attendance'))}</div><div class="v num">${x.present}/${state.group.members.length}</div></div>
        <div><div class="l">${esc(tt('savings_today'))}</div><div class="v num">${R(x.saving)}</div></div>
        <div><div class="l">${esc(tt('repaid_today'))}</div><div class="v num">${R(x.repay + x.interest)}</div></div>
        <div><div class="l">${esc(tt('loans_today'))}</div><div class="v num">${R(x.loan)}</div></div>
        ${x.withdraw ? `<div><div class="l">${esc(I.typeWord(state.lang, 'withdraw'))}</div><div class="v num">${R(x.withdraw)}</div></div>` : ''}
        <div class="wide"><div class="l" style="color:#a1a1aa">${esc(tt('cash_in_hand'))}</div><div class="v num">${R(s.box)}</div></div>
      </div>
      <div class="modal-actions">
        <button class="btn ghost" data-a="again">${icon('sound')}${esc(tt('listen_again'))}</button>
        <a class="btn whatsapp" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`${state.group.name} · ${fmtDate(liveDate())}\n${text}`)}">${icon('sms')}${esc(tt('share_whatsapp'))}</a>
        <button class="btn dark" data-a="ok">${esc(tt('done'))}</button>
      </div>`, (b) => {
      b.querySelector('[data-a=again]').onclick = () => speak(text);
      b.querySelector('[data-a=ok]').onclick = closeModal;
    });
    speak(text);
  }

  // A meeting started by mistake (or with nothing said yet) can be left: it goes back to "not started".
  function cancelMeeting() {
    for (const b of state.meeting.batches) remember('batches', b.id); // so another phone's copy does not bring them back
    state.meeting = { ...L.nextMeeting(), id: state.meeting.id };
    state.feed = [];
    feedSeen = 0;
    lastTouched = new Set();
    save();
    render();
    toast(tt('meeting_cancelled'));
  }
  // Only an empty meeting can be cancelled: once money is recorded, it is never deleted in one tap.
  // Mistakes are fixed one sentence at a time (Undo, or the x on a sentence), which stays visible.
  function confirmCancel() {
    if (state.meeting.batches.length) return undefined;
    if (!state.meeting.notes.trim()) return cancelMeeting(); // nothing to lose: no question
    openModal(`
      <div><h3>${esc(tt('cancel_meeting_q'))}</h3><p class="hint" style="margin-top:6px">${esc(tt('cancel_meeting_desc'))}</p></div>
      <div class="modal-actions">
        <button class="btn ghost" data-a="no">${esc(tt('keep_meeting'))}</button>
        <button class="btn primary" data-a="yes">${icon('x')}${esc(tt('cancel_meeting'))}</button>
      </div>`, (b) => {
      b.querySelector('[data-a=no]').onclick = closeModal;
      b.querySelector('[data-a=yes]').onclick = () => { closeModal(); cancelMeeting(); };
    });
    return undefined;
  }
  // Closing starts with counting the cash box: the count is checked against the books, and a
  // difference comes with the entries most likely to explain it. The count goes into the notes.
  function confirmClose() {
    // A large amount or Gemini's reading still waiting for its yes is not closed into the books unasked.
    if (pendingConfirm && pendingBig === pendingConfirm) {
      const id = pendingConfirm;
      pendingConfirm = null;
      pendingBig = null;
      for (const f of state.feed) if (f.notes) f.notes = f.notes.filter((n) => n.code !== 'confirm_q' && n.code !== 'big_q');
      if (removeBatchById(id, true)) pushFeed({ role: 'app', notes: [{ level: 'warn', code: pendingWhy, p: {} }] });
    }
    if (!state.meeting.batches.length) return confirmCancel(); // nothing to close: offer to cancel instead
    pendingConfirm = null;
    clearPick();
    const s = L.computeState(state.group, state.meeting);
    if (L.FUND_SOURCES.some((src) => s.funds[src].over)) { toast(tt('fund_over_close')); return; } // the books would show a repayment of nothing
    // More cash went out than the box ever held: closed books would show a minus box (Aditya's #8)
    if (s.box < -0.5) { toast(tt('close_negative', { v: R(-s.box) })); return; }
    const day = fmtDate(state.meeting.date, { day: 'numeric', month: 'long' });
    openModal(`
      <div><div class="eyebrow">${esc(tt('close_q', { d: day }))}</div><h3>${esc(tt('count_title'))}</h3><p class="hint" style="margin-top:6px">${esc(s.box - (state.group.openingCash || 0) > 0
        ? tt('count_sub_meeting', { v: R(s.box - (state.group.openingCash || 0)), open: R(state.group.openingCash || 0), box: R(s.box) }) // this meeting's cash
        : tt('count_sub', { v: R(s.box) }))}</p>
        ${s.upiNet ? `<p class="hint" style="margin-top:6px">${esc(tt('cash_upi', { v: R(Math.abs(s.upiNet)) }))}</p>` : ''}</div>
      <form id="countForm" class="pin-form">
        <div class="count-in">
          <label class="field">${esc(tt('count_label'))}<input id="countIn" type="number" inputmode="numeric" min="0" step="1" autocomplete="off"></label>
          <button type="button" class="btn ghost" id="countMic" ${SR ? '' : 'disabled'}>${icon('mic')}${esc(tt('count_say'))}</button>
        </div>
        <div id="countOut" class="count-out" aria-live="polite"></div>
        <div class="modal-actions" id="countActs">
          <button type="button" class="btn ghost" data-a="skip">${esc(tt('count_skip'))}</button>
          <button type="button" class="btn ghost" data-a="no">${esc(tt('cancel'))}</button>
          <button type="submit" class="btn primary">${icon('check')}${esc(tt('count_check'))}</button>
        </div>
      </form>`, (b) => {
      const input = b.querySelector('#countIn');
      const out = b.querySelector('#countOut');
      const acts = b.querySelector('#countActs');
      const note = (code, p) => ({ level: 'info', code, p });
      setTimeout(() => input.focus(), 50);
      const wire = () => {
        const on = (a, f) => { const el = acts.querySelector(`[data-a=${a}]`); if (el) el.onclick = f; };
        on('no', closeModal);
        on('skip', () => finish(''));
        on('again', () => { out.innerHTML = ''; input.value = ''; restore(); input.focus(); });
        on('fix', () => { closeModal(); location.hash = '#/meeting'; });
      };
      const first = acts.innerHTML;
      const restore = () => { acts.innerHTML = first; wire(); };
      const check = () => {
        const counted = Number(input.value);
        if (input.value === '' || !Number.isFinite(counted) || counted < 0) { input.focus(); return; }
        const res = L.cashCheck(state.group, state.meeting, counted);
        const gap = Math.abs(res.diff);
        const head = note(res.diff === 0 ? 'count_match' : res.diff < 0 ? 'count_short' : 'count_extra', { v: res.expected, gap });
        const said = (n) => I.noteText(state.lang, n, state.group, true);
        if (res.diff === 0) {
          out.innerHTML = noteHtml({ ...head, level: 'ok' });
          acts.innerHTML = `<button type="button" class="btn ghost" data-a="no">${esc(tt('cancel'))}</button><button type="button" class="btn primary" data-a="close">${icon('lock')}${esc(tt('close_meeting'))}</button>`;
          speak(said(head));
        } else {
          out.innerHTML = noteHtml({ ...head, level: 'warn' })
            + (res.causes.length ? `<p class="count-causes">${esc(tt('count_causes'))}</p>${res.causes.map(noteHtml).join('')}` : `<p class="count-causes">${esc(tt('count_no_cause'))}</p>`);
          acts.innerHTML = `<button type="button" class="btn ghost" data-a="again">${esc(tt('count_again'))}</button><button type="button" class="btn ghost" data-a="fix">${esc(tt('count_fix'))}</button><button type="button" class="btn primary" data-a="close">${icon('lock')}${esc(tt('count_close_diff'))}</button>`;
          speak([said(head), ...res.causes.map(said)].join(' '));
        }
        wire();
        acts.querySelector('[data-a=close]').onclick = () => {
          // The note records the count against the books at the moment of closing: another phone may have added a sentence since the check.
          const now = L.cashCheck(state.group, state.meeting, counted);
          const code = now.diff === 0 ? 'count_note_match' : now.diff < 0 ? 'count_note_short' : 'count_note_extra';
          finish(I.noteText(state.lang, note(code, { v: now.counted, gap: Math.abs(now.diff) }), state.group));
        };
      };
      b.querySelector('#countForm').onsubmit = (e) => { e.preventDefault(); check(); };
      const mic = b.querySelector('#countMic');
      mic.onclick = () => listenOnce((text, options) => {
        const v = [text, ...(options || [])].map((t) => P.amountOf(t)).find((x) => x !== null && x !== undefined);
        if (v === undefined) { toast(tt('count_say')); return; }
        input.value = v;
        check();
      }, (listening) => mic.classList.toggle('on', listening));
      wire();
      const finish = (countLine) => {
        if (countLine) state.meeting.notes = [state.meeting.notes, countLine].filter(Boolean).join('\n');
        const text = I.summaryText(state.lang, L.computeState(state.group, state.meeting)); // fresh, in case a sync arrived
        const rec = L.closeMeeting(state.group, state.meeting, state.history);
        state.meeting = L.nextMeeting(); // its date is set when the next meeting starts
        // Sentences undone in this meeting stay listed: a phone that was offline may still have one, and it
        // must not come back into the next meeting when that phone reconnects.
        state.removed.batches = state.removed.batches.slice(-2000);
        state.feed = [];
        feedSeen = 0;
        lastTouched = new Set();
        pushFeed({ role: 'app', notes: [{ level: 'ok', code: 'closed', p: { v: rec.closingCash } }] });
        closeModal();
        speak(text);
        toast(tt('meeting_closed'));
        save();
        location.hash = '#/meetings/' + encodeURIComponent(rec.id);
      };
    });
  }

  function setLang(code) {
    if (recognizer && orbMode === 'listening') recognizer.stop();
    state.lang = code;
    loadFonts(code);
    save();
    render();
  }

  // ---------- small renderers ----------
  // Notes and tags can come from another phone through the server, so only known levels and
  // entry types are put into a class name; everything else is escaped text.
  function noteHtml(n) {
    const level = Object.prototype.hasOwnProperty.call(NOTE_ICON, n.level) ? n.level : 'info';
    const p = n.p && typeof n.p === 'object' ? n.p : {};
    let text;
    if (n.code === 'mic') text = tt(/^mic_[a-z_]+$/.test(String(p.key)) ? String(p.key) : 'mic_nospeech', p); // a synced note can only pick a mic message
    else if (n.code === 'summary') text = p.cash !== undefined ? I.summaryText(state.lang, { totals: p, cash: p.cash, bank: Number.isFinite(p.bank) ? { known: true, after: p.bank } : null }) : I.summaryText(state.lang, L.computeState(state.group, state.meeting));
    else text = I.noteText(state.lang, { ...n, p }, state.group);
    return `<div class="note ${level}">${icon(NOTE_ICON[level])}<div>${esc(text)}</div></div>`;
  }
  const TAG_TYPES = new Set(L.TYPES);
  // The group's own money in a sentence: "Bank loan · repayment ₹5,000"
  const fundTag = (f) => `<span class="tag fund ${esc(f.kind)}">${esc(I.fundName(state.lang, f.source))} · ${esc(tt('fund_kind_' + f.kind))} ${R(Number(f.amount) || 0)}</span>`;
  function tagsHtml(entries, attendance, max, funds) {
    const all = [
      ...(funds || []).filter((f) => f && (f.source === L.ACCOUNT ? L.ACCOUNT_KINDS.includes(f.kind) : L.FUND_SOURCES.includes(f.source) && L.FUND_KINDS.includes(f.kind))).map(fundTag),
      ...(entries || []).filter((e) => e && TAG_TYPES.has(e.type)).map((e) => `<span class="tag ${e.type}">${esc(nm(memberOf(e.memberId)))} · ${esc(I.typeWord(state.lang, e.type))} ${R(Number(e.amount) || 0)}</span>`),
      ...(attendance || []).filter(Boolean).map((a) => `<span class="tag ${a.present ? 'present' : 'absent'}">${esc(nm(memberOf(a.memberId)))} · ${esc(tt(a.present ? 'present' : 'absent'))}</span>`),
    ];
    if (!all.length) return '';
    const limit = max || 8;
    const shown = all.length > limit ? [...all.slice(0, limit - 1), `<span class="tag more">+${all.length - limit + 1}</span>`] : all;
    return `<div class="tags">${shown.join('')}</div>`;
  }
  function feedHtml(items) {
    if (!items.length) return `<div class="empty"><div class="big">${icon('mic')}</div>${esc(tt('feed_empty'))}</div>`;
    const start = state.feed.length - items.length;
    const alive = new Set(state.meeting.batches.map((b) => b.id));
    return items.map((f, i) => {
      const isNew = start + i >= feedSeen ? ' new' : '';
      if (f.role === 'user') return `<div class="msg user${isNew}"><div class="bubble">${esc(f.text)}</div><div class="meta">${esc(tt('you'))} · ${esc(f.time)}</div></div>`;
      const body = tagsHtml(f.entries || [], f.attendance || [], 8, f.funds) + (f.notes || []).map(noteHtml).join('');
      const rm = f.batchId && alive.has(f.batchId) ? `<button class="rm" data-rm-batch="${esc(f.batchId)}" title="${esc(tt('remove_entry'))}" aria-label="${esc(tt('remove_entry'))}">${icon('x')}</button>` : '';
      const ask = f.batchId && f.batchId === pendingConfirm && alive.has(f.batchId)
        ? `<div class="confirm-row"><button class="btn primary sm" data-confirm="yes">${icon('check')}${esc(tt('confirm_yes'))}</button><button class="btn ghost sm" data-confirm="no">${icon('x')}${esc(tt('confirm_no'))}</button></div>` : '';
      const nickAsk = pendingNick && (f.notes || []).some((n) => n.code === 'nick_q' && n.p && n.p.m === pendingNick.id) && f === state.feed[state.feed.length - 1]
        ? `<div class="confirm-row"><button class="btn primary sm" data-nick="yes">${icon('check')}${esc(tt('confirm_yes'))}</button><button class="btn ghost sm" data-nick="no">${icon('x')}${esc(tt('confirm_no'))}</button></div>` : '';
      const pick = pendingPick && f.pick === pendingPick.id
        ? `<div class="pick-row"><small>${esc(tt('pick_who'))}</small><div class="pick-btns">${pendingPick.options.map(memberOf).filter(Boolean).map((m) => `<button class="btn ghost sm" data-pick="${esc(m.id)}">${esc(nm(m))}</button>`).join('')}</div></div>` : '';
      return `<div class="msg app${isNew}${f.removed ? ' removed' : ''}"><div class="bubble">${body}${ask}${nickAsk}${pick}</div><div class="meta"><span class="who">बै</span>Baithak · ${esc(f.time)}${rm}</div></div>`;
    }).join('');
  }
  // On a narrow phone one long word ("அறிக்கைகள்", Reports) must not be split across two lines: the title shrinks until it fits.
  let fitCanvas;
  function fitTitle() {
    const h = $('pageTitle');
    h.style.fontSize = '';
    if (innerWidth > 420 || !h.textContent) return;
    const room = h.clientWidth; // the title's width as laid out, with words allowed to break
    const words = h.textContent.split(/\s+/).filter(Boolean);
    const cs = getComputedStyle(h);
    const ctx = (fitCanvas = fitCanvas || document.createElement('canvas')).getContext('2d');
    let size = parseFloat(cs.fontSize);
    const wide = () => { ctx.font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`; return Math.max(...words.map((w) => ctx.measureText(w).width)) > room - 2; };
    while (size > 12 && wide()) size -= 1;
    if (size < parseFloat(cs.fontSize)) h.style.fontSize = size + 'px';
    // a title that needs a third line is cut with "…": shrink a little so it fits in two
    while (size > 14 && h.scrollHeight > h.clientHeight + 2) { size -= 1; h.style.fontSize = size + 'px'; }
  }
  function statHtml(tone, ico, label, valueHtml, sub, dark) {
    const len = String(valueHtml).replace(/<[^>]*>/g, '').length; // a crore-sized total must shrink to fit a phone tile, not be cut off
    const fit = len >= 13 ? ' fit-xl' : len >= 10 ? ' fit-l' : len >= 6 ? ' fit-m' : '';
    return `<div class="card stat tone-${tone}${dark ? ' dark' : ''}${fit}"><div class="ico">${icon(ico)}</div><div class="label">${esc(label)}</div><div class="value">${valueHtml}</div><div class="sub">${sub || ''}</div></div>`;
  }
  const statusPill = (att) => att === true ? `<span class="pill yes">${esc(tt('present'))}</span>` : att === false ? `<span class="pill no">${esc(tt('absent'))}</span>` : `<span class="pill">${esc(tt('not_marked'))}</span>`;

  // ---------- charts ----------
  // A chart is drawn at the width it gets on screen (one unit is one pixel), so its labels stay
  // 12px on a phone instead of shrinking with the drawing. The page leaves a slot; after the page
  // is on screen the chart is drawn into it, and drawn again when the width changes.
  let chartId = 0;
  const chartSlots = [];
  function chartSlot(kind, data) {
    if (kind === 'line' && data.length < 2) return lineChart(data);
    chartSlots.push({ kind, data });
    return `<div class="chart-slot" data-chart="${chartSlots.length - 1}"></div>`;
  }
  function drawCharts(root) {
    (root || document).querySelectorAll('.chart-slot[data-chart]').forEach((el) => {
      const c = chartSlots[Number(el.dataset.chart)];
      const w = Math.round(el.clientWidth);
      if (!c || !w || Number(el.dataset.w) === w) return;
      el.dataset.w = String(w);
      el.innerHTML = c.kind === 'line' ? lineChart(c.data, w) : barChart(c.data, w);
    });
  }
  // A round top for the money axis, which always starts at ₹0, with a round middle line too.
  const niceTop = (v) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * p >= v) * p; };
  // Every step-th label from the newest one back, so labels never run into each other.
  const labelStep = (count, room) => Math.max(1, Math.ceil(64 / Math.max(1, room / Math.max(1, count))));
  function lineChart(points, width) {
    if (points.length < 2) return `<div class="empty"><div class="big">${icon('chart')}</div>${esc(tt('chart_empty'))}</div>`;
    const W = Math.max(260, Math.min(760, Math.round(width || 600)));
    const H = W < 420 ? 200 : 230, PL = 64, PR = 16, PT = 28, PB = 30;
    const id = 'g' + chartId++;
    const max = niceTop(Math.max(100, ...points.map((p) => p.value)) * 1.06);
    const x = (i) => PL + (i * (W - PL - PR)) / Math.max(1, points.length - 1);
    const y = (v) => PT + (1 - v / max) * (H - PT - PB);
    const pts = points.map((p, i) => [x(i), y(p.value)]);
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      const cx = (x0 + x1) / 2;
      d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
    }
    const area = `${d} L${pts[pts.length - 1][0]},${H - PB} L${pts[0][0]},${H - PB} Z`;
    const ticks = [0, max / 2, max];
    const last = pts[pts.length - 1];
    const step = labelStep(points.length - 1, W - PL - PR);
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(tt('savings_growth'))}: ${esc(points.map((p) => `${p.label} ${R(p.value)}`).join(', '))}">
      <defs>
        <linearGradient id="${id}l" x1="0" x2="1"><stop offset="0" stop-color="#0f9d8a"/><stop offset=".55" stop-color="#6c4cf1"/><stop offset="1" stop-color="#ff4f8b"/></linearGradient>
        <linearGradient id="${id}a" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#0f9d8a" stop-opacity=".22"/><stop offset="1" stop-color="#0f9d8a" stop-opacity="0"/></linearGradient>
      </defs>
      ${ticks.map((v) => `<line class="grid-line" x1="${PL}" x2="${W - PR}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${PL - 8}" y="${y(v) + 4}" text-anchor="end">${k(v)}</text>`).join('')}
      <path d="${area}" fill="url(#${id}a)"/>
      <path class="draw" d="${d}" fill="none" stroke="url(#${id}l)" stroke-width="4" stroke-linecap="round" pathLength="1"/>
      ${pts.map((p, i) => `<circle class="dot${i === pts.length - 1 ? ' now' : ''}" cx="${p[0]}" cy="${p[1]}" r="${i === pts.length - 1 ? 6.5 : 4.5}"/>${(pts.length - 1 - i) % step === 0 ? `<text class="axis" x="${p[0]}" y="${H - 8}" text-anchor="middle">${esc(points[i].label)}</text>` : ''}`).join('')}
      <text class="tip" x="${last[0]}" y="${last[1] - 14}" text-anchor="end">${R(points[points.length - 1].value)}</text>
    </svg>`;
  }
  function barChart(groups, width) {
    const W = Math.max(260, Math.min(760, Math.round(width || 600)));
    const H = W < 420 ? 200 : 230, PL = 64, PR = 10, PT = 16, PB = 30;
    const max = niceTop(Math.max(100, ...groups.flatMap((g) => [g.a, g.b])) * 1.05);
    const slot = (W - PL - PR) / groups.length;
    const bw = Math.max(4, Math.min(22, slot / 3.2));
    const y = (v) => PT + (1 - v / max) * (H - PT - PB);
    const ticks = [0, max / 2, max];
    const step = labelStep(groups.length, W - PL - PR);
    return `<svg class="chart bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(tt('money_in_out'))}">
      ${ticks.map((v) => `<line class="grid-line" x1="${PL}" x2="${W - PR}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${PL - 8}" y="${y(v) + 4}" text-anchor="end">${k(v)}</text>`).join('')}
      ${groups.map((g, i) => {
        const cx = PL + slot * i + slot / 2;
        return `<rect class="bar-in" style="animation-delay:${i * 0.05}s" x="${cx - bw - 2}" y="${y(g.a)}" width="${bw}" height="${Math.max(0, H - PB - y(g.a))}" rx="5"><title>${esc(tt('money_in'))} ${R(g.a)}</title></rect>
          <rect class="bar-out" style="animation-delay:${i * 0.05 + 0.03}s" x="${cx + 2}" y="${y(g.b)}" width="${bw}" height="${Math.max(0, H - PB - y(g.b))}" rx="5"><title>${esc(tt('money_out'))} ${R(g.b)}</title></rect>
          ${(groups.length - 1 - i) % step === 0 ? `<text class="axis" x="${cx}" y="${H - 8}" text-anchor="middle">${esc(g.label)}</text>` : ''}`;
      }).join('')}
    </svg>`;
  }
  const monthLabel = (date) => fmtDate(date, { day: 'numeric', month: 'short' });
  function savingsSeries(s) {
    const series = state.history.slice(0, 7).reverse().map((h) => ({ label: monthLabel(h.date), value: h.savingsTotal }));
    if (state.meeting.started) series.push({ label: monthLabel(liveDate()), value: s.savingsTotal });
    return series;
  }

  // ---------- pages ----------
  function homePage() {
    const s = L.computeState(state.group, state.meeting);
    const g = state.group;
    const x = s.totals;
    const started = state.meeting.started;
    // today's meeting is already closed: "Start today's meeting" would read as if it had not happened
    const startKey = state.history[0] && state.history[0].date === L.localDate() ? 'start_new_meeting' : 'start_meeting';
    const delta = s.box - g.openingCash;
    const loans = g.members.filter((m) => s.rows[m.id].loanAfter > 0).sort((a, b) => s.rows[b.id].loanAfter - s.rows[a.id].loanAfter);
    const maxLoan = Math.max(1, ...loans.map((m) => s.rows[m.id].loanAfter));
    return {
      title: tt('greeting'),
      sub: tt('home_sub'),
      html: `${(() => {
        const { changed } = witnessCheck(true);
        if (!changed.size) return '';
        const first = state.history.find((h) => changed.has(h.id));
        return `<a class="card seal-card bad seal-home" href="#/meetings/${encodeURIComponent(first.id)}">${icon('alert')}<div class="grow"><b>${esc(tt('seal_changed_title'))}</b><p>${esc(tt('seal_home', { n: changed.size, d: fmtDate(first.date) }))}</p></div>${icon('arrow')}</a>`;
      })()}
      <section class="hero">
        <div class="grain"></div>
        <div class="hero-copy">
          <div class="eyebrow">${esc(fmtDate(liveDate(), { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
          <h2>${esc(g.name)}</h2>
          <p>${esc(g.village)} · ${g.members.length} ${esc(tt('nav_members'))}</p>
          <div class="actions">
            <a class="btn primary lg" href="#/meeting">${icon('mic')}${esc(tt(started ? 'continue_meeting' : startKey))}</a>
            <a class="btn glass" href="#/members">${icon('users')}${esc(tt('nav_members'))}</a>
          </div>
        </div>
        <div class="hero-cash">
          <div class="hc-label">${icon('wallet')}${esc(tt('cash_in_hand'))}</div>
          <div class="hc-value">${cnt('h-cash', s.box)}</div>
          <div class="hc-sub"><span class="delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : '−'}${R(Math.abs(delta))}</span>${esc(tt('opened_at', { v: R(g.openingCash) }))}</div>
          ${s.bank.known ? `<div class="hc-bank">${icon('org')}<span>${esc(tt('bank_in_hand', { v: R(s.bank.after) }))}</span></div>` : ''}
          <a class="hc-mic" href="#/meeting" aria-label="${esc(tt(started ? 'continue_meeting' : startKey))}">${icon('mic')}</a>
        </div>
      </section>
      <section class="g4 mt">
        ${statHtml('money', 'piggy', tt('group_savings'), cnt('h-sav', s.savingsTotal), x.saving ? `<span class="delta up">+${R(x.saving)}</span>` : esc(tt('per_member', { n: g.monthlySaving })))}
        ${statHtml('loan', 'coin', tt('loans_out'), cnt('h-loan', s.loansTotal), esc(tt('with_loans', { n: loans.length })))}
        ${statHtml('sky', 'users', tt('attendance'), cnt('h-att', x.present, 'ratio', g.members.length), esc(started ? tt('absent_count', { n: x.absent }) : tt('att_at_meeting')))}
        ${statHtml('accent', 'calendar', tt('meetings_held'), cnt('h-meet', state.history.length, 'n'), state.history[0] ? esc(tt('last_on', { d: fmtDate(state.history[0].date, { day: 'numeric', month: 'short' }) })) : '')}
      </section>
      ${healthHtml()}
      ${fundsHtml(s.funds, null, s.bank)}
      <section class="g3 mt">
        <div class="card">
          <div class="card-head"><h3>${esc(tt('savings_growth'))}</h3><a class="link" href="#/reports">${esc(tt('nav_reports'))} ${icon('arrow')}</a></div>
          ${chartSlot('line', savingsSeries(s))}
        </div>
        <div class="card">
          <div class="card-head"><h3>${esc(tt('active_loans'))}</h3><a class="link" href="#/members" data-loans>${esc(tt('view_all'))} ${icon('arrow')}</a></div>
          <div class="rows">${loans.length ? loans.slice(0, 5).map((m) => `
            <a class="row" href="#/members/${esc(m.id)}"><span class="avatar" style="background:${avatarColor(m.id)}">${esc(nm(m)[0])}</span>
              <div class="grow"><div class="title">${esc(nm(m))}</div><div class="bar"><span style="width:${Math.round((s.rows[m.id].loanAfter / maxLoan) * 100)}%"></span></div></div>
              <div class="end num">${R(s.rows[m.id].loanAfter)}</div></a>`).join('') + (loans.length > 5 ? `<a class="link more-link" href="#/members" data-loans>${esc(tt('and_more', { n: loans.length - 5 }))} ${icon('arrow')}</a>` : '') : `<div class="empty">${esc(tt('no_loans'))}</div>`}
          </div>
        </div>
      </section>`,
      bind(v) {
        v.querySelectorAll('[data-loans]').forEach((a) => { a.onclick = () => { memberFilter = 'loans'; }; });
      },
    };
  }

  // The group's own loans and funds: what it owes the bank and the village organisation (CIF), and the
  // revolving fund it has received. Shown only once the group has any, so groups without stay uncluttered.
  function fundsHtml(funds, tf, bank) {
    const tr = tf || tt;
    const live = L.FUND_SOURCES.filter((src) => { const f = funds[src]; return f && (f.before || f.in || f.repay || f.interest || f.after); });
    // The group's bank account: this meeting's (bank) or a closed meeting's (funds.sb)
    const acct = bank || funds[L.ACCOUNT];
    const acctKnown = acct && acct.after !== null && acct.after !== undefined;
    const acctRow = acct && (acctKnown || acct.deposit || acct.withdraw) ? (() => {
      const last = (acct.checks || []).slice(-1)[0];
      const moved = [acct.deposit ? `${tr('fund_kind_deposit')} ${R(acct.deposit)}` : '', acct.withdraw ? `${tr('fund_kind_withdraw')} ${R(acct.withdraw)}` : '',
        acct.upi ? `UPI ${acct.upi > 0 ? '+' : '−'}${R(Math.abs(acct.upi))}` : '',
        last ? `${tr('fund_kind_balance')} ${R(last.said)}${last.diff === null ? '' : last.diff === 0 ? ' ✓' : ` (${last.diff > 0 ? '+' : '−'}${R(Math.abs(last.diff))})`}` : ''].filter(Boolean).join(' · ');
      return `<div class="fund-row"><span class="avatar" style="background:var(--money-soft, var(--leaf-soft));color:var(--ink)">${icon('wallet')}</span>
        <div class="grow"><b>${esc(tr('fund_sb'))}</b>${moved ? `<small>${esc(moved)}</small>` : ''}${acctKnown ? '' : `<small>${esc(tr('bank_not_set'))}</small>`}</div>
        <div class="num">${acctKnown ? esc(tr('bank_balance_is', { v: R(acct.after) })) : '—'}</div></div>`;
    })() : '';
    if (!live.length && !acctRow) return '';
    const moved = (f) => [f.in ? `${tr('fund_kind_in')} ${R(f.in)}` : '', f.repay ? `${tr('fund_kind_repay')} ${R(f.repay)}` : '', f.interest ? `${tr('fund_kind_interest')} ${R(f.interest)}` : ''].filter(Boolean).join(' · ');
    const rows = live.map((src) => {
      const f = funds[src];
      const now = moved(f);
      return `<div class="fund-row"><span class="avatar" style="background:var(--${src === 'rf' ? 'leaf' : 'sky'}-soft);color:var(--ink)">${icon(src === 'rf' ? 'piggy' : 'org')}</span>
        <div class="grow"><b>${esc(tr(src === 'rf' ? 'fund_rf_name' : 'fund_' + src))}</b>${now ? `<small>${esc(now)}</small>` : ''}${f.over ? `<small class="fund-over" role="alert">${esc(tr('fund_over_warn', { v: R(f.over) }))}</small>` : ''}</div>
        <div class="num">${esc(tr(src === 'rf' ? 'fund_rf_got' : 'fund_owed', { v: R(f.after) }))}</div></div>`;
    }).join('');
    return `<section class="card mt"><div class="card-head"><div><h3>${esc(tr('fund_title'))}</h3><p class="hint">${esc(tr('fund_sub'))}</p></div>${icon('org')}</div>
      <div class="fund-list">${acctRow}${rows}</div></section>`;
  }

  // The five Panchasutra rules, checked from the group's own records.
  function healthHtml() {
    const h = L.groupHealth(state.group, state.meeting, state.history, L.localDate());
    const label = h.score === h.total ? 'health_ready' : h.score >= 3 ? 'health_almost' : 'health_start';
    const day = (d) => fmtDate(d, { day: 'numeric', month: 'short' });
    const detail = (x) => {
      const p = x.p;
      if (x.key === 'meetings') return x.state === 'wait' ? tt('h_meetings_wait') : tt('h_meetings_on', p);
      if (x.key === 'savings') return x.state === 'wait' ? tt('first_close_wait') : tt('h_savings_on', p);
      if (x.key === 'lending') return x.state === 'ok' ? tt('h_lending_on', { v: R(p.v), n: p.n }) : x.state === 'warn' ? tt('h_lending_idle', { v: R(p.v) }) : tt('h_lending_wait');
      if (x.key === 'repay') return x.state === 'wait' ? tt('h_repay_wait') : tt('h_repay_on', p);
      return x.state === 'warn' ? tt('h_books_open', { d: day(p.date) }) : x.state === 'ok' ? tt('h_books_ok', { d: day(p.date) }) : tt('first_close_wait');
    };
    const mark = { ok: icon('check'), warn: '!', wait: '…' };
    return `<section class="card health mt">
      <div class="card-head"><div><h3>${esc(tt('health_title'))}</h3><p class="hint">${esc(tt('health_sub'))}</p></div>
        <span class="score s${h.score}"><b>${h.score}</b>/${h.total}<small>${esc(tt(label))}</small></span></div>
      <div class="hgrid">${h.items.map((x) => `<div class="hitem ${x.state}"><span class="hk">${mark[x.state]}</span><div><b>${esc(tt('h_' + x.key))}</b><small>${esc(detail(x))}</small></div></div>`).join('')}</div>
      ${state.history.length ? `<a class="btn ghost sm mt" href="#/bankfile">${icon('shield')}${esc(tt('bf_btn'))}</a>` : ''}
    </section>`;
  }

  // Guided meeting flow: each step ticks itself off as entries come in.
  function stepsHtml(s) {
    const ms = state.group.members;
    const rows = s.rows;
    const marked = ms.filter((m) => rows[m.id].attendance !== null).length;
    const present = ms.filter((m) => rows[m.id].attendance === true);
    const saved = present.filter((m) => rows[m.id].saving > 0).length;
    const borrowers = ms.filter((m) => rows[m.id].loanBefore > 0 && rows[m.id].attendance !== false);
    const paid = borrowers.filter((m) => rows[m.id].repay > 0 || rows[m.id].interest > 0).length;
    const given = ms.filter((m) => rows[m.id].loan > 0).length;
    const say = I.samples(state.lang, state.group, s);
    const word = (type) => I.typeWord(state.lang, type);
    // Hints name the next member who still needs that step, in the current language.
    const unmarked = ms.find((m) => rows[m.id].attendance === null);
    const unsaved = present.find((m) => rows[m.id].saving === 0);
    const unpaid = borrowers.find((m) => rows[m.id].repay === 0 && rows[m.id].interest === 0);
    const sayAttend = unmarked ? `${nm(unmarked)} ${tt('present')}` : say[0];
    const saySave = saved === 0 ? say[1] : unsaved ? `${nm(unsaved)} ${state.group.monthlySaving} ${word('saving')}` : say[1];
    const sayRepay = unpaid ? `${nm(unpaid)} ${Math.min(500, rows[unpaid.id].loanBefore)} ${word('repay')} ${rows[unpaid.id].expectedInterest} ${word('interest')}` : say[3];
    const steps = [
      { key: 'step_attendance', done: marked === ms.length, prog: tt('prog_of', { n: marked, t: ms.length }), say: sayAttend },
      { key: 'step_savings', done: present.length > 0 && saved === present.length, prog: tt('prog_of', { n: saved, t: present.length }), say: saySave },
      { key: 'step_repay', done: borrowers.length === 0 || paid === borrowers.length, prog: borrowers.length ? tt('prog_of', { n: paid, t: borrowers.length }) : tt('no_loans'), say: sayRepay },
      { key: 'step_loans', done: given > 0, optional: true, prog: given ? tt('prog_given', { n: given }) : tt('optional'), say: say[2] },
    ];
    const required = steps.filter((x) => !x.optional);
    const doneCount = required.filter((x) => x.done).length;
    const current = steps.findIndex((x) => !x.done && !x.optional);
    return `<div class="card steps">
      <div class="card-head"><h3>${esc(tt('meeting_steps'))}</h3><span class="pill${doneCount === required.length ? ' yes' : ''}">${doneCount}/${required.length}</span></div>
      <div class="progress"><span style="width:${Math.round((doneCount / required.length) * 100)}%"></span></div>
      <ol class="steplist">
        ${steps.map((x, i) => `<li class="step${x.done ? ' done' : ''}${i === current ? ' current' : ''}">
          <span class="sn">${x.done ? icon('check') : i + 1}</span>
          <div class="grow"><b>${esc(tt(x.key))}</b><small>${esc(x.prog)}</small></div>
          ${x.done || !x.say ? '' : `<button class="step-hint" data-say="${esc(x.say)}" title="${esc(tt('try_it'))}">${icon('mic')}<span>${esc(x.say)}</span></button>`}
        </li>`).join('')}
        <li class="step${current === -1 ? ' current' : ''}">
          <span class="sn">5</span>
          <div class="grow"><b>${esc(tt('close_meeting'))}</b>${current === -1 ? `<small>${esc(tt('all_done'))}</small>` : ''}</div>
          <button class="btn primary sm" data-cmd="close" aria-label="${esc(tt('close_meeting'))}">${icon('lock')}</button>
        </li>
      </ol>
    </div>`;
  }

  // Today's register: one tap records a member's fixed saving and puts a tick on them.
  // Today's instalments: who still has to pay, the most overdue first. Hidden while nobody has a loan.
  function dueTodayHtml() {
    const sched = L.repaySchedule(state.group, state.meeting, state.history);
    if (!Object.keys(sched.rows).length) return '';
    const items = sched.due.map((d) => {
      const m = memberOf(d.id);
      const r = sched.rows[d.id];
      const bits = [d.left ? tt('due_inst', { v: R(d.left) }) : '', d.interestLeft ? tt('due_int', { v: R(d.interestLeft) }) : ''].filter(Boolean).join(' · ');
      return `<a class="row due-row${d.overdue ? ' late' : ''}" href="#/members/${esc(d.id)}"><span class="avatar" style="background:${avatarColor(d.id)}">${esc(nm(m)[0])}</span>
        <div class="grow"><div class="title">${esc(nm(m))}${r.missed ? ` <span class="pill no">${esc(tt('due_missed', { n: r.missed }))}</span>` : ''}${r.estimated ? ` <span class="pill" title="${esc(tt('due_estimate_hint'))}">${esc(tt('due_estimate'))}</span>` : ''}</div><small>${esc(bits)}</small></div>
        <div class="end num">${R(d.left + d.interestLeft)}</div></a>`;
    }).join('');
    return `<div class="card" id="dueCard">
      <div class="card-head"><div><h3>${esc(tt('due_title'))}</h3><p class="hint">${esc(tt('due_sub', { n: sched.term }))}</p></div>
        ${sched.due.length ? `<button class="btn ghost sm" data-cmd="dues">${icon('sound')}${esc(tt('due_read'))}</button>` : ''}</div>
      ${items ? `<div class="rows">${items}</div>` : `<div class="empty" style="padding:14px">${esc(tt('due_none'))}</div>`}
    </div>`;
  }

  function todayRegisterHtml(s) {
    const ms = state.group.members;
    const saved = ms.filter((m) => s.rows[m.id].saving > 0).length;
    return `<div class="card">
      <div class="card-head"><div><h3>${esc(tt('todays_register'))}</h3><p class="hint">${esc(tt('tap_to_tick', { v: R(state.group.monthlySaving) }))}</p></div>
        <span class="pill${saved === ms.length ? ' yes' : ''}">${esc(tt('saved_of', { n: saved, t: ms.length }))}</span></div>
      <div class="ticks">${ms.map((m) => {
        const r = s.rows[m.id];
        const st = r.saving > 0 ? 'saved' : r.attendance === false ? 'absent' : r.attendance === true ? 'came' : 'open';
        const mark = st === 'saved' ? icon('check') : st === 'absent' ? icon('x') : esc(nm(m)[0]);
        const away = st === 'saved' && r.attendance === false; // the saving came with someone else
        const sub = st === 'saved' ? R(r.saving) + (away ? ' · ' + tt('absent') : '') : st === 'absent' ? tt('absent') : st === 'came' ? tt('present') : '';
        return `<button class="tick ${st}${away ? ' away' : ''}${lastTouched.has(m.id) ? ' pop' : ''}" data-tick="${esc(m.id)}" title="${esc(nm(m))}${away ? ' · ' + esc(tt('saved_absent')) : ''}">
          <span class="tk"${st === 'open' || st === 'came' ? ` style="background:${avatarColor(m.id)}"` : ''}>${mark}</span>
          <span class="tn">${esc(nm(m))}</span><small>${esc(sub)}</small></button>`;
      }).join('')}</div>
    </div>`;
  }

  function notesHtml(notes, headExtra) {
    return `<div class="card notes-card">
      <div class="card-head"><h3>${esc(tt('meeting_notes'))}</h3>${headExtra || icon('note')}</div>
      <textarea id="notesInput" class="notes" rows="4" placeholder="${esc(tt('notes_placeholder'))}" aria-label="${esc(tt('meeting_notes'))}">${esc(notes)}</textarea>
      <div class="notes-bar"><button type="button" class="btn ghost sm" id="notesMic" ${SR ? '' : 'disabled'}>${icon('mic')}${esc(tt('dictate'))}</button><span class="hint" id="notesState" aria-live="polite"></span></div>
    </div>`;
  }
  // Notes save themselves while typing; the mic adds a spoken sentence.
  // Typing is saved after a short pause, when the box is left, and before the page changes or the app is
  // hidden (notesFlush), so a long note is not written to the phone and the server on every word.
  let notesFlush = null;
  function bindNotes(shown) {
    const box = $('notesInput');
    let timer;
    const keep = () => {
      clearTimeout(timer);
      if (notesFlush === keep) notesFlush = null;
      // Found again by id: the other phone's changes may have replaced the ledger while this was typed.
      const target = (state.meeting.id === shown.id ? state.meeting : state.history.find((h) => h.id === shown.id)) || shown;
      if (target.notes === box.value) return;
      target.notes = box.value;
      save();
      const st = $('notesState');
      if (st) st.textContent = tt('notes_saved');
    };
    box.oninput = () => { clearTimeout(timer); $('notesState').textContent = ''; notesFlush = keep; timer = setTimeout(keep, 2500); };
    box.onblur = keep;
    const mic = $('notesMic');
    mic.onclick = () => listenOnce((text) => {
      box.value = (box.value.trim() ? box.value.trim() + '\n' : '') + text;
      keep();
    }, (on) => { mic.classList.toggle('on', on); });
  }

  function openDatePicker() {
    const today = L.localDate();
    openModal(`<div><h3>${esc(tt('change_date'))}</h3><p class="hint" style="margin-top:6px">${esc(tt('change_date_sub'))}</p></div>
      <form id="dateForm" class="date-form">
        <label class="field">${esc(tt('meeting_date'))}<input type="date" id="dateInput" value="${esc(state.meeting.date)}" max="${today}" min="${state.history[0] ? esc(state.history[0].date) : ''}" required></label>
        <div class="modal-actions"><button type="button" class="btn ghost" data-a="no">${esc(tt('cancel'))}</button><button class="btn primary">${icon('check')}${esc(tt('save'))}</button></div>
      </form>`, (b) => {
      b.querySelector('[data-a=no]').onclick = closeModal;
      b.querySelector('#dateForm').onsubmit = (e) => {
        e.preventDefault();
        const v = b.querySelector('#dateInput').value;
        if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { state.meeting.date = v; save(); }
        closeModal();
        render();
        toast(tt('saved_toast'));
      };
    });
  }

  function startCardHtml() {
    const last = state.history[0];
    const today = L.localDate();
    const count = last && last.members && last.members.length ? last.members.length : state.group.members.length;
    return `<section class="card start-card" data-crowd-host>
      <div class="blank-icon">${icon('calendar')}</div>
      <h2>${esc(tt('start_new_meeting'))}</h2>
      <p class="hint">${esc(tt('start_meeting_sub'))}</p>
      ${last && last.date === today ? `<p class="hint warn-hint" role="note">${icon('alert')}${esc(tt('second_today'))}</p>` : ''}
      <form class="start-form" id="startForm">
        <label class="field">${esc(tt('meeting_date'))}<input type="date" id="startDate" value="${today}" max="${today}" min="${last ? esc(last.date) : ''}" required></label>
        <button class="btn primary lg">${icon('mic')}${esc(tt('start_meeting_btn'))}</button>
      </form>
      ${last ? `<a class="row last-meeting" href="#/meetings/${encodeURIComponent(last.id)}"><span class="avatar" style="background:var(--teal-soft);color:var(--teal)">${icon('calendar')}</span>
        <div class="grow"><div class="title">${esc(tt('last_meeting'))}: ${esc(fmtDate(last.date))}</div>
        <div class="sub">${esc(tt('last_meeting_sub', { c: last.totals.present, t: count, s: R(last.totals.saving) }))}</div></div>${icon('arrow')}</a>` : ''}
      <canvas class="crowd" data-crowd="hover" aria-hidden="true"></canvas>
    </section>`;
  }

  // Under the mic: which engine is listening and which voice answers, so what is running is never a guess.
  // Only on the hidden Speech card's page view (?speech=settings): bookkeepers never see which services run.
  function engineBadge() {
    if (!speechAdmin()) return '';
    const l = pickListener();
    if (!l) return '';
    const v = voiceOrder().find((e) => e !== 'clips' && !speakerState(e)) || '';
    const title = [tt('heard_by', { name: engineName(heardBy || l) }), v ? voiceName(v) : ''].filter(Boolean).join(' · ');
    return `<div class="engine-badge" title="${esc(title)}">${icon(l === 'browser' ? 'mic' : 'spark')}${esc(engineName(l))}${v ? ` · ${esc(voiceName(v))}` : ''}</div>`;
  }
  function meetingPage() {
    if (!state.group.members.length) {
      return {
        title: tt('meeting_title'),
        sub: '',
        html: `<section class="card blank">
          <div class="blank-icon">${icon('users')}</div>
          <h2>${esc(tt('no_members_yet'))}</h2>
          <p class="hint">${esc(tt('members_needed'))}</p>
          <button class="btn primary lg" id="addFirst">${icon('users')}${esc(tt('add_member'))}</button>
        </section>`,
        bind() { pendingListen = false; pendingPrefill = ''; $('addFirst').onclick = openAddMember; },
      };
    }
    if (!state.meeting.started) {
      return {
        title: tt('nav_meeting'),
        sub: fmtDate(L.localDate(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
        html: startCardHtml(),
        bind() {
          $('startForm').onsubmit = (e) => {
            e.preventDefault();
            startMeeting($('startDate').value);
            render();
            if (keyboardUser && $('composerInput')) $('composerInput').focus();
            toast(tt('n_started', { d: fmtDate(state.meeting.date) }));
          };
        },
      };
    }
    const s = L.computeState(state.group, state.meeting);
    const x = s.totals;
    const info = I.langInfo(state.lang);
    const isToday = state.meeting.date === L.localDate();
    return {
      title: isToday ? tt('meeting_title') : tt('meeting_of', { d: fmtDate(state.meeting.date, { day: 'numeric', month: 'short' }) }),
      sub: fmtDate(state.meeting.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      html: `
      <section class="meet">
        <div class="studio" id="studio">
          <div class="stage-top">
            <div class="gpills">
              <span class="gpill" title="${esc(tt('cash_in_hand'))}">${icon('wallet')}${cnt('m-cash', s.box)}</span>
              <span class="gpill" title="${esc(tt('attendance'))}">${icon('users')}${cnt('m-att', x.present, 'ratio', state.group.members.length)}</span>
            </div>
            <button class="gpill" id="studioLang">${icon('globe')}${esc(info.native)}</button>
          </div>
          <button class="mic" id="orb" aria-label="${esc(tt('tap_speak'))}" ${canListen() ? '' : 'disabled'}>
            <span class="mic-ring"></span><span class="mic-ring r2"></span><span class="mic-ring r3"></span>
            <span class="mic-core"><span class="ic-mic">${icon('mic')}</span><span class="mic-bars"><i></i><i></i><i></i><i></i><i></i></span></span>
          </button>
          <div class="orb-status" id="orbStatus">${esc(tt('tap_speak'))}</div>
          <div class="orb-hint" title="${esc(tt('hold_hint'))}">${canListen() ? esc(tt('speak_prompt')) + (matchMedia('(pointer: fine)').matches ? ' · Ctrl + Space' : '') : esc(tt(SR ? 'listen_none' : 'mic_unsupported'))}</div>
          ${engineBadge()}
          ${canLiveTalk() ? `<button type="button" class="btn ghost sm live-talk-btn" id="liveTalk" aria-pressed="${Boolean(liveTalk)}">${icon('spark')}<span>${esc(tt(liveTalk ? 'live_stop' : 'live_talk'))}</span></button>
          <div class="live-lines" id="liveLines" aria-live="polite" hidden></div>` : ''}
          ${handsFree && canListen() ? `<div class="engine-badge">${icon('mic')}${esc(tt('hands_free_badge'))}</div>` : ''}
          <div class="captions" id="captions"></div>
          ${wisprBox() ? `<label class="wispr-label" for="composerInput">${icon('spark')}<span>${esc(tt('wispr_box_hint'))}</span></label>` : ''}
          <form class="composer${wisprBox() ? ' wispr-box' : ''}" id="composer"><input id="composerInput" autocomplete="off" placeholder="${esc(tt('type_placeholder'))}" aria-label="${esc(tt('type_placeholder'))}"><button aria-label="${esc(tt('add'))}">${icon('send')}</button></form>
          <div class="say-label">${esc(tt('try_saying'))}</div>
          <div class="says">${I.samples(state.lang, state.group, s).filter(Boolean).map((p) => `<button class="say" data-say="${esc(p)}">${esc(p)}</button>`).join('')}</div>
          <div class="studio-actions">
            <button class="btn glass" data-cmd="summary">${icon('sound')}<span>${esc(tt('read_summary'))}</span></button>
            ${state.meeting.batches.length
    ? `<button class="btn glass" data-cmd="undo">${icon('undo')}<span>${esc(tt('undo'))}</span></button>`
    : `<button class="btn glass" id="cancelMeeting">${icon('x')}<span>${esc(tt('cancel_meeting'))}</span></button>`}
            ${pickRecorder() ? `<label class="btn glass note-btn" title="${esc(tt('note_hint_plain'))}">${icon('wave')}<span>${esc(tt('note_btn'))}</span><input type="file" id="noteFile" accept="audio/*,.opus,.ogg,.oga,.m4a,.mp3,.wav,.aac,.amr,.webm" hidden></label>` : ''}
          </div>
        </div>
        <div class="side-col">
          ${L.FUND_SOURCES.some((src) => s.funds[src].over) ? fundsHtml(s.funds).replace('<section class="card mt">', '<section class="card">') : ''}
          ${dueTodayHtml()}
          ${todayRegisterHtml(s)}
          ${stepsHtml(s)}
          <div class="card">
            <div class="card-head"><h3>${esc(tt('activity'))}</h3><span class="pill">${esc((n => tt(n === 1 ? 'entries_1' : 'entries_n', { n }))(state.meeting.batches.reduce((n, b) => n + b.entries.length, 0)))}</span></div>
            <div class="feed" id="feed">${feedHtml(state.feed)}</div>
          </div>
          ${notesHtml(state.meeting.notes, `<button class="date-chip" id="dateBtn" title="${esc(tt('change_date'))}">${icon('calendar')}<span>${esc(fmtDate(state.meeting.date))}</span>${icon('edit')}</button>`)}
        </div>
      </section>`,
      bind(v) {
        bindHold($('orb'));
        if ($('liveTalk')) { $('liveTalk').onclick = startLiveTalk; paintLiveTalk(); }
        $('studioLang').onclick = openLangPicker;
        $('composer').onsubmit = (e) => {
          e.preventDefault();
          const val = $('composerInput').value.trim();
          keepTyping = true; // the page redraws after an entry; the cursor goes back into the box
          if (val) handleText(val);
        };
        v.querySelectorAll('[data-say]').forEach((b) => { b.onclick = () => prefill(b.dataset.say); });
        v.querySelectorAll('[data-cmd]').forEach((b) => { b.onclick = () => command(b.dataset.cmd, false); });
        v.querySelectorAll('[data-tick]').forEach((b) => { b.onclick = () => tapTick(b.dataset.tick); });
        v.querySelectorAll('[data-rm-batch]').forEach((b) => { b.onclick = () => removeBatchById(b.dataset.rmBatch); });
        v.querySelectorAll('[data-confirm]').forEach((b) => { b.onclick = () => answerConfirm(b.dataset.confirm === 'yes'); });
        v.querySelectorAll('[data-nick]').forEach((b) => { b.onclick = () => handleText(b.dataset.nick === 'yes' ? 'haan' : 'nahi'); });
        v.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => pickMember(b.dataset.pick); });
        $('dateBtn').onclick = openDatePicker;
        if ($('noteFile')) $('noteFile').onchange = (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) importVoiceNote(f); };
        if ($('cancelMeeting')) $('cancelMeeting').onclick = confirmCancel;
        bindNotes(state.meeting);
        const feed = $('feed');
        feed.scrollTop = feed.scrollHeight;
        paintCaptions();
        setOrb(orbMode);
        if (pendingPrefill) { prefill(pendingPrefill); pendingPrefill = ''; }
        else if (keepTyping) { keepTyping = false; $('composerInput').focus({ preventScroll: true }); }
        if (pendingListen) { pendingListen = false; startMic(); }
      },
    };
  }

  function memberCard(m, s, flagged, maxLoan) {
    const r = s.rows[m.id];
    const today = L.TYPES.filter((t) => r[t]).map((t) => `<span class="tag ${t}">${esc(I.typeWord(state.lang, t))} ${R(r[t])}</span>`).join('');
    const others = m.name !== nm(m) ? m.name : m.names.hi;
    return `<a class="mcard${lastTouched.has(m.id) ? ' flash' : ''}${r.attendance === false ? ' absent' : ''}" href="#/members/${esc(m.id)}">
      ${flagged.has(m.id) ? `<span class="flagb">${esc(tt('check_badge'))}</span>` : ''}
      <div class="head"><span class="avatar" style="background:${avatarColor(m.id)}">${esc(nm(m)[0])}</span>
        <div class="who"><b>${esc(nm(m))}</b><small>${esc(others)}</small></div>${statusPill(r.attendance)}</div>
      <div class="tags">${today || `<span class="muted" style="font-size:12.5px">${esc(tt('no_entries_today'))}</span>`}</div>
      <div class="stats">
        <div><div class="l">${esc(tt('total_saved'))}</div><div class="v num">${R(r.savingsAfter)}</div></div>
        <div><div class="l">${esc(tt('loan_due'))}</div><div class="v num">${r.loanAfter ? R(r.loanAfter) : '—'}</div></div>
        ${r.loanAfter ? `<div class="bar"><span style="width:${Math.round((r.loanAfter / maxLoan) * 100)}%"></span></div>` : ''}
      </div></a>`;
  }
  function memberGridHtml() {
    const s = L.computeState(state.group, state.meeting);
    const flagged = L.flaggedMembers(state.meeting);
    const maxLoan = Math.max(1, ...Object.values(s.rows).map((r) => Math.max(r.loanAfter, r.loanBefore)));
    const q = memberQuery.trim().toLowerCase();
    const list = state.group.members.filter((m) => {
      const r = s.rows[m.id];
      if (q && !Object.values(m.names).concat(m.name).some((n) => n.toLowerCase().includes(q))) return false;
      if (memberFilter === 'present') return r.attendance === true;
      if (memberFilter === 'loans') return r.loanAfter > 0;
      if (memberFilter === 'flagged') return flagged.has(m.id);
      return true;
    });
    return list.length ? list.map((m) => memberCard(m, s, flagged, maxLoan)).join('') : `<div class="empty">${esc(tt('nobody'))}</div>`;
  }
  function membersPage() {
    const s = L.computeState(state.group, state.meeting);
    const flagged = L.flaggedMembers(state.meeting);
    const counts = {
      all: state.group.members.length,
      present: state.group.members.filter((m) => s.rows[m.id].attendance === true).length,
      loans: state.group.members.filter((m) => s.rows[m.id].loanAfter > 0).length,
      flagged: flagged.size,
    };
    const tabs = [['all', 'f_all'], ['present', 'f_present'], ['loans', 'f_loans'], ['flagged', 'f_check']];
    return {
      title: tt('nav_members'),
      sub: tt('members_sub', { group: state.group.name }),
      html: `
      <div class="toolbar">
        <label class="search">${icon('search')}<input id="memberSearch" type="search" value="${esc(memberQuery)}" placeholder="${esc(tt('search_member'))}" aria-label="${esc(tt('search_member'))}" autocomplete="off"></label>
        <div class="seg" id="memberTabs">${tabs.map(([key, label]) => `<button data-f="${key}" class="${memberFilter === key ? 'on' : ''}">${esc(tt(label))}<span class="count">${counts[key]}</span></button>`).join('')}</div>
        ${counts.loans ? `<a class="btn ghost" href="#/collect">${icon('coin')}${esc(tt('collect_title'))}</a>` : ''}
        <button class="btn primary" id="addMemberBtn">${icon('users')}${esc(tt('add_member'))}</button>
      </div>
      <div class="mgrid" id="mgrid">${state.group.members.length ? memberGridHtml() : `<div class="empty"><div class="big">${icon('users')}</div>${esc(tt('no_members_yet'))}</div>`}</div>`,
      bind() {
        $('addMemberBtn').onclick = openAddMember;
        $('memberSearch').oninput = (e) => { memberQuery = e.target.value; $('mgrid').innerHTML = memberGridHtml(); };
        document.querySelectorAll('#memberTabs [data-f]').forEach((b) => { b.onclick = () => { memberFilter = b.dataset.f; render(); }; });
      },
    };
  }

  // A member's ticks across meetings, like the savings column of a passbook.
  function savingsRecordHtml(id) {
    const reg = L.registerData(state.group, state.meeting, state.history, 24);
    const row = reg.rows.find((x) => x.id === id);
    if (!row) return '';
    const cells = row.cells.map((c, i) => ({ c, col: reg.columns[i] })).filter(({ c, col }) => c.state !== 'none' && (!col.live || col.started));
    return `<div class="card">
      <div class="card-head"><div><h3>${esc(tt('savings_record'))}</h3><p class="hint">${esc(tt(state.history.length + (state.meeting.started ? 1 : 0) > reg.columns.length ? 'saved_in_last' : 'saved_in', { n: row.saved, t: row.of }))}</p></div><a class="link" href="#/register">${esc(tt('nav_register'))} ${icon('arrow')}</a></div>
      ${cells.length ? `<div class="trail">${cells.map(({ c, col }) => `<a class="trail-cell ${c.state}${c.absent ? ' away' : ''}" href="${col.live ? '#/meeting' : '#/meetings/' + encodeURIComponent(col.id)}"${c.absent ? ` title="${esc(tt('saved_absent'))}"` : ''}>
          <span class="tk">${c.state === 'saved' ? icon('check') : c.state === 'absent' ? icon('x') : c.state === 'came' ? '•' : ''}</span>
          <small>${esc(fmtDate(col.date, reg.columns.length > 12 && String(reg.columns[0].date).slice(0, 4) !== String(reg.columns[reg.columns.length - 1].date).slice(0, 4) ? { day: 'numeric', month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' }))}</small><b>${c.saving ? R(c.saving) : '—'}</b>${c.absent ? `<small class="away-tag">${esc(tt('absent'))}</small>` : ''}</a>`).join('')}</div>`
        : `<div class="empty" style="padding:14px">${esc(tt('register_empty'))}</div>`}
    </div>`;
  }

  // "₹400 a meeting · 3 meetings left", and what is overdue, from the repayment schedule.
  function planLine(id) {
    const r = L.repaySchedule(state.group, state.meeting, state.history).rows[id];
    if (!r || !r.installment) return '';
    return tt('due_plan', { v: R(r.installment), n: r.meetingsLeft }) + (r.overdue > r.paid ? ' · ' + tt('due_overdue', { v: R(r.overdue - r.paid) }) : '')
      + (r.estimated ? ` (${tt('due_estimate')})` : '');
  }

  function memberPage(id) {
    const m = memberOf(id);
    if (!m) { location.hash = '#/members'; return membersPage(); }
    const s = L.computeState(state.group, state.meeting);
    const r = s.rows[id];
    const slip = I.slipSms(state.lang, state.group, fmtDate(liveDate()), m, r) + '\n' + tt('pb_listen_line', {
      link: passbookUrl(PB.make({ lang: state.lang, groupName: state.group.name, date: liveDate(), member: m, row: r })) });
    const today = L.TYPES.filter((t) => r[t]).map((t) => `<span class="tag ${t}">${esc(I.typeWord(state.lang, t))} ${R(r[t])}<button class="tag-x" data-rm="${t}" title="${esc(tt('remove_entry'))}" aria-label="${esc(tt('remove_entry'))}">${icon('x')}</button></span>`).join('');
    const otherNames = [...new Set([m.name, ...Object.values(m.names)])].filter((n) => n !== nm(m)).join(' · ');
    const canInterest = r.loanBefore > 0 && r.interest === 0 && r.expectedInterest > 0;
    return {
      title: nm(m),
      sub: state.group.name,
      html: `
      <a class="back" href="#/members">${icon('left')}${esc(tt('back'))}</a>
      <section class="card profile-card">
        <div class="profile">
          <span class="avatar lg" style="background:${avatarColor(id)}">${esc(nm(m)[0])}</span>
          <div><h2>${esc(nm(m))}</h2><div class="names">${esc(otherNames)}</div><div style="margin-top:8px">${statusPill(r.attendance)}</div>
            <form class="nick-add" id="nickForm"><input id="nickIn" maxlength="40" autocomplete="off" placeholder="${esc(tt('nick_placeholder'))}" aria-label="${esc(tt('nick_add'))}"><button class="btn ghost sm">${icon('check')}${esc(tt('nick_add'))}</button></form>
            ${(m.aliases || []).length ? `<div class="aka"><small>${esc(tt('also_heard'))}</small>${m.aliases.map((a) => `<span class="tag">${esc(a)}<button type="button" class="aka-x" data-rm-alias="${esc(a)}" title="${esc(tt('forget_alias'))}" aria-label="${esc(tt('forget_alias'))}: ${esc(a)}">${icon('x')}</button></span>`).join('')}</div>` : ''}</div>
          <div class="acts"><button class="btn dark" id="listenBtn">${icon('sound')}${esc(tt('listen_balance'))}</button></div>
        </div>
      </section>
      <section class="g4 mt">
        ${statHtml('money', 'piggy', tt('total_saved'), cnt('p-sav-' + id, r.savingsAfter), r.saving ? `<span class="delta up">+${R(r.saving)}</span>` : '')}
        ${statHtml('loan', 'coin', tt('loan_due'), r.loanAfter ? cnt('p-loan-' + id, r.loanAfter) : '—', r.loanAfter ? esc(planLine(id) || tt('rate_month', { n: state.group.interestRatePct })) : '')}
        ${statHtml('accent', 'repay', tt('repaid_today'), cnt('p-rep-' + id, r.repay + r.interest), r.expectedInterest ? esc(tt('interest_of', { v: R(r.expectedInterest) })) : '')}
        ${statHtml('ask', 'list', tt('today_entries'), cnt('p-n-' + id, L.TYPES.filter((t) => r[t]).length, 'n'), '')}
      </section>
      <section class="mt">${savingsRecordHtml(id)}</section>
      <section class="g2 mt">
        <div class="card">
          <div class="card-head"><h3>${esc(tt('today_entries'))}</h3></div>
          ${today ? `<div class="tags">${today}</div>` : `<div class="empty" style="padding:14px">${esc(tt('no_entries_today'))}</div>`}
          <div class="card-head mt"><h3>${esc(tt('quick_entry'))}</h3></div>
          <div class="quick">
            ${state.group.monthlySaving > 0 ? `<button class="btn ghost sm" data-q="saving" data-v="${state.group.monthlySaving}">${icon('piggy')}${esc(tt('add_saving', { v: R(state.group.monthlySaving) }))}</button>` : ''}
            ${canInterest ? `<button class="btn ghost sm" data-q="interest" data-v="${r.expectedInterest}">${icon('coin')}${esc(tt('add_interest', { v: R(r.expectedInterest) }))}</button>` : ''}
            ${r.attendance === true ? '' : `<button class="btn ghost sm" data-q="present">${icon('check')}${esc(tt('mark_present'))}</button>`}
            ${r.attendance === false ? '' : `<button class="btn ghost sm" data-q="absent">${icon('alert')}${esc(tt('mark_absent'))}</button>`}
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>${esc(tt('sms_slip'))}</h3>${icon('sms')}</div>
          <div class="receipt">${slip.split('\n').map((line) => { const [a, b] = line.split(': '); return /^https?:\/\//.test(b || '') // the passbook link: one tap, not lines of code (the message sent keeps the whole link)
              ? `<div class="line"><span>${esc(a)}</span><a class="slip-link" href="${esc(b)}" target="_blank" rel="noopener">${esc(tt('pb_open'))} ${icon('arrow')}</a></div>`
              : `<div class="line"><span>${esc(a)}</span><b>${esc(b || '')}</b></div>`; }).join('')}</div>
          <label class="field mt">${esc(tt('phone'))}<input id="phone" type="tel" inputmode="numeric" placeholder="98XXXXXXXX" value="${esc(m.phone || '')}"></label>
          <label class="consent mt"><input type="checkbox" id="phoneOk"${m.phone ? ' checked' : ''}><span>${esc(tt('phone_consent', { m: nm(m) }))}</span></label>
          <div class="btn-row mt">
            <button class="btn whatsapp" id="waBtn">${icon('sms')}${esc(tt('share_whatsapp'))}</button>
            <button class="btn ghost" id="smsBtn">${icon('send')}${esc(tt('send_sms'))}</button>
          </div>
          <p class="hint mt" id="smsStatus">${esc(tt(config.smsConfigured ? 'sms_ready' : 'sms_app_hint'))}</p>
        </div>
      </section>
      <section class="card mt statement-card" id="statement">
        <div class="card-head"><div><h3>${esc(tt('statement'))} · ${esc(nm(m))}</h3><p class="hint">${esc(tt('statement_sub'))}</p></div>
          <button class="btn ghost sm no-print" id="upiBtn">${icon('coin')}${esc(tt('upi_ask'))}</button></div>
        <div class="st-dates no-print"><label class="field">${esc(tt('from_date'))}<input type="date" id="stFrom" value="${esc(state.history.length ? state.history[state.history.length - 1].date : '')}"></label>
          <label class="field">${esc(tt('to_date'))}<input type="date" id="stTo" value="${esc(L.localDate())}"></label></div>
        <div id="stBody" class="mt">${statementHtml(id, state.history.length ? state.history[state.history.length - 1].date : '', L.localDate())}</div>
        <div class="btn-row mt no-print"><button class="btn ghost sm" id="stPrint">${icon('list')}${esc(tt('statement_print'))}</button><button class="btn ghost sm" id="stCsv">${icon('down')}${esc(tt('statement_csv'))}</button></div>
      </section>
      <section class="g2 mt">
        <div class="card">
          <div class="card-head"><div><h3>${esc(tt('details_title'))}</h3><p class="hint">${esc(tt('opening_title'))}: ${esc(tt('opening_sub'))}</p></div>${icon('wallet')}</div>
          <form class="form" id="openForm">
            <label class="field full">${esc(tt('member_name'))}<input name="name" value="${esc(m.name)}" required autocomplete="off"></label>
            <label class="field">${esc(tt('total_saved'))} (₹)<input name="savings" type="number" min="0" step="1" value="${m.savings}"></label>
            <label class="field">${esc(tt('loan_due'))} (₹)<input name="loan" type="number" min="0" step="1" value="${m.loan}"></label>
            ${state.history.length ? `<p class="hint full">${esc(tt('balances_locked'))}</p>` : ''}
            <div class="full"><button class="btn dark">${icon('check')}${esc(tt('save'))}</button></div>
          </form>
        </div>
        <div class="card">
          <div class="card-head"><div><h3>${esc(tt('remove_member'))}</h3><p class="hint">${esc(tt('remove_sub'))}</p></div></div>
          <button class="btn danger" id="removeBtn">${icon('trash')}${esc(tt('remove_member'))}</button>
        </div>
      </section>`,
      bind(v) {
        $('openForm').onsubmit = (e) => {
          e.preventDefault();
          const f = new FormData(e.target);
          const name = P.cleanName(f.get('name'));
          if (!name) { toast(tt('not_a_name')); return; }
          const savings = Math.min(1e9, Math.max(0, Math.round(Number(f.get('savings')) || 0)));
          const loan = Math.min(1e9, Math.max(0, Math.round(Number(f.get('loan')) || 0)));
          const changed = savings !== m.savings || loan !== m.loan;
          const cashMove = (savings - m.savings) - (loan - m.loan); // more savings: cash came in; more loan: cash went out
          const apply = (moveCash) => {
            m.name = name;
            // After a meeting is closed, a corrected balance is written into this meeting's notes,
            // so the books show who changed what instead of the money silently moving.
            if (state.history.length && changed) {
              const parts = [];
              if (savings !== m.savings) parts.push(`${tt('total_saved')} ${R(m.savings)} → ${R(savings)}`);
              if (loan !== m.loan) parts.push(`${tt('loan_due')} ${R(m.loan)} → ${R(loan)}`);
              if (moveCash) parts.push(tt(cashMove > 0 ? 'correction_cash_in' : 'correction_cash_out', { v: R(Math.abs(cashMove)) }));
              const line = tt('correction_note', { m: nm(m), what: parts.join(', '), date: L.localDate() });
              state.meeting.notes = (state.meeting.notes ? state.meeting.notes + String.fromCharCode(10) : '') + line;
            }
            if (moveCash) state.group.openingCash += cashMove;
            m.savings = savings;
            m.loan = loan;
            save();
            render();
            toast(tt('saved_toast'));
          };
          if (!state.history.length || !changed || cashMove === 0) { apply(false); return; }
          // Once meetings are closed, a corrected balance is either money that really came in or went out
          // (the cash in hand moves with it), or only a number written wrong (the cash stays).
          const cash = L.computeState(state.group, state.meeting).box;
          const canMove = cash + cashMove >= 0;
          const v = R(Math.abs(cashMove));
          openModal(`<div><h3>${esc(tt('fix_q'))}</h3><p class="hint" style="margin-top:6px">${esc(tt('fix_sub', { m: nm(m), v }))}</p>
              ${canMove ? '' : `<p class="hint" style="margin-top:6px">${esc(tt('fix_no_cash', { cash: R(cash), v }))}</p>`}</div>
            <div class="modal-actions">
              <button class="btn ghost" data-a="number">${esc(tt('fix_number'))}</button>
              <button class="btn primary" data-a="cash" ${canMove ? '' : 'disabled'}>${icon('wallet')}${esc(tt(cashMove > 0 ? 'fix_cash_in' : 'fix_cash_out', { v }))}</button>
            </div>`, (b) => {
            b.querySelector('[data-a=number]').onclick = () => { closeModal(); apply(false); };
            b.querySelector('[data-a=cash]').onclick = () => { closeModal(); apply(true); };
          });
        };
        $('removeBtn').onclick = () => (r.savingsAfter > 0 || r.loanAfter > 0 || L.TYPES.some((t) => r[t])) ? openModal(`
          <div><h3>${esc(tt('remove_member'))}</h3><p class="hint" style="margin-top:6px">${esc(tt('remove_blocked', { m: nm(m), s: R(r.savingsAfter), l: R(r.loanAfter) }))}</p></div>
          <div class="modal-actions"><button class="btn primary" data-a="ok">${esc(tt('done'))}</button></div>`, (b) => { b.querySelector('[data-a=ok]').onclick = closeModal; }) : openModal(`
          <div><h3>${esc(tt('remove_q', { m: nm(m) }))}</h3><p class="hint" style="margin-top:6px">${esc(tt('remove_sub'))}</p></div>
          <div class="modal-actions"><button class="btn ghost" data-a="no">${esc(tt('cancel'))}</button><button class="btn primary" data-a="yes">${icon('trash')}${esc(tt('remove_member'))}</button></div>`, (b) => {
          b.querySelector('[data-a=no]').onclick = closeModal;
          b.querySelector('[data-a=yes]').onclick = () => { closeModal(); removeMember(id); location.hash = '#/members'; };
        });
        $('listenBtn').onclick = () => speak(I.slipSpeech(state.lang, m, r));
        v.querySelectorAll('[data-rm-alias]').forEach((b) => { b.onclick = () => { m.aliases = (m.aliases || []).filter((a) => a !== b.dataset.rmAlias); logAct('nickname', `${nm(m)}: -${b.dataset.rmAlias}`); save(); render(); }; });
        $('nickForm').onsubmit = (e) => {
          e.preventDefault();
          const nick = P.cleanName($('nickIn').value);
          if (!nick) return;
          const other = P.findMember(nick, state.group.members);
          if (other && !other.fuzzy && other.id !== id) { toast(I.noteText(state.lang, { code: 'nick_taken', p: { nick, other: nm(memberOf(other.id)) } }, state.group)); return; }
          m.aliases = [...(m.aliases || []).filter((a) => a !== nick), nick].slice(-20);
          logAct('nickname', `${nm(m)}: +${nick}`);
          save();
          render();
          toast(I.noteText(state.lang, { code: 'nick_saved', p: { nick, m: id } }, state.group));
        };
        $('upiBtn').onclick = () => {
          const sched = L.repaySchedule(state.group, state.meeting, state.history).rows[id];
          upiDialog(m, sched ? Math.max(0, (sched.left || 0) + Math.max(0, (sched.interest || 0) - (sched.interestPaid || 0))) : 0);
        };
        const stDates = () => [$('stFrom').value, $('stTo').value];
        $('stFrom').onchange = $('stTo').onchange = () => { $('stBody').innerHTML = statementHtml(id, ...stDates()); };
        $('stPrint').onclick = () => needLock(() => { logAct('export', `${nm(m)} statement (print)`); document.body.classList.add('print-statement'); window.print(); setTimeout(() => document.body.classList.remove('print-statement'), 500); });
        $('stCsv').onclick = () => needLock(() => { statementCsv(m, ...stDates()); logAct('export', `${nm(m)} statement (CSV)`); });
        v.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => quick(id, b.dataset.q, Number(b.dataset.v || 0)); });
        v.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => removeOne(id, b.dataset.rm); });
        // Her number is kept only with her agreement (ticked), and is forgotten when the box is cleared
        // or the number is wiped. WhatsApp can still be opened without keeping it.
        const phoneNow = () => {
          const digits = $('phone').value.replace(/\D/g, '').slice(-10);
          if (/^[6-9]\d{9}$/.test(digits) && $('phoneOk').checked && m.phone !== digits) { m.phone = digits; save(); }
          return digits;
        };
        const forgetPhone = () => { if (m.phone) { m.phone = ''; save(); toast(tt('phone_forgotten', { m: nm(m) })); } };
        $('phoneOk').onchange = () => { if ($('phoneOk').checked) phoneNow(); else forgetPhone(); };
        $('phone').onchange = () => { if (!$('phone').value.trim()) { $('phoneOk').checked = false; forgetPhone(); } else phoneNow(); };
        $('waBtn').onclick = () => {
          const digits = phoneNow();
          const to = /^[6-9]\d{9}$/.test(digits) ? '91' + digits : '';
          logAct('share', `${nm(m)} slip`);
          window.open(`https://wa.me/${to}?text=${encodeURIComponent(slip)}`, '_blank', 'noopener');
        };
        $('smsBtn').onclick = async () => {
          const status = $('smsStatus');
          if (!/^[6-9]\d{9}$/.test(phoneNow())) { status.textContent = tt('sms_need_phone'); return; }
          if (!$('phoneOk').checked) { status.textContent = tt('phone_consent_need'); return; }
          // No SMS gateway on this server (one needs DLT registration in India): the phone's own SMS app opens
          // with her number and the same slip a gateway would send. The bookkeeper taps Send; nothing is kept.
          if (!config.smsConfigured) {
            const row = L.computeState(state.group, state.meeting).rows[id];
            const day = (state.meeting.started && state.meeting.date) || L.localDate();
            const date = new Date(day + 'T00:00:00').toLocaleDateString(I.locale(state.lang), { day: 'numeric', month: 'short', year: 'numeric' });
            const text = I.slipSms(state.lang, state.group, date, m, row);
            logAct('share', `${nm(m)} slip (SMS app)`);
            status.textContent = tt('sms_app_opened');
            location.href = `sms:+91${phoneNow()}?body=${encodeURIComponent(text)}`;
            return;
          }
          status.textContent = tt('sending');
          // The server writes the slip from its own copy of the ledger, so today's entries go first.
          if (!(await flushPush())) { status.textContent = tt('sms_not_synced'); return; }
          const res = await api('POST', '/api/sms', { memberId: id, lang: state.lang }, 15000);
          if (!res) { status.textContent = tt('cant_reach'); return; }
          if (res.status === 401) { status.textContent = ''; askPin(null); return; }
          status.textContent = res.status === 503 ? tt('sms_not_set') : res.status === 200 ? tt('sms_sent') : (res.data && res.data.message) || tt('cant_reach');
        };
      },
    };
  }

  let reportRows = 12; // past meetings shown on the reports page; "show more" adds 24
  function reportsPage() {
    const s = L.computeState(state.group, state.meeting);
    const hist = state.history;
    const started = state.meeting.started;
    const all = [...hist.map((h) => h.totals), ...(started ? [s.totals] : [])];
    const sum = (f) => all.reduce((n, t) => n + (t[f] || 0), 0);
    const avgAtt = hist.length && state.group.members.length
      ? Math.round((hist.reduce((n, h) => n + h.totals.present / ((h.members && h.members.length) || state.group.members.length), 0) / hist.length) * 100)
      : null;
    const moneyIn = (t) => t.saving + t.repay + t.interest + t.fine;
    const bars = hist.slice(0, 7).reverse().map((h) => ({ label: monthLabel(h.date), a: moneyIn(h.totals), b: h.totals.loan + (h.totals.withdraw || 0) }));
    if (started) bars.push({ label: monthLabel(state.meeting.date), a: moneyIn(s.totals), b: s.totals.loan + s.totals.withdraw });
    const count = (h) => (h.members && h.members.length) || state.group.members.length;
    const row = (h, t, open, close, live) => {
      const d = close - open;
      const href = live ? '#/meeting' : `#/meetings/${encodeURIComponent(h.id)}`;
      return `<a class="row" href="${href}"><span class="avatar" style="background:${live ? 'var(--pink)' : 'var(--bg-2)'};color:${live ? '#fff' : 'var(--ink-2)'}">${icon(live ? 'mic' : 'calendar')}</span>
        <div class="grow"><div class="title">${esc(fmtDate(h.date, { day: 'numeric', month: 'long', year: 'numeric' }))} ${live ? `<span class="pill live">${esc(tt('in_progress'))}</span>` : ''}${h.notes ? `<span class="note-dot" title="${esc(tt('meeting_notes'))}">${icon('note')}</span>` : ''}</div>
        <div class="sub">${esc(tt('attendance'))} ${t.present}/${live ? state.group.members.length : count(h)} · ${esc(I.typeWord(state.lang, 'saving'))} ${R(t.saving)} · ${esc(I.typeWord(state.lang, 'repay'))} ${R(t.repay)} · ${esc(I.typeWord(state.lang, 'loan'))} ${R(t.loan)}</div></div>
        <div class="end"><div class="num">${R(close)}</div><span class="delta ${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '+' : '−'}${R(Math.abs(d))}</span></div></a>`;
    };
    return {
      title: tt('nav_reports'),
      sub: tt('reports_sub'),
      html: `
      <section class="g4">
        ${statHtml('money', 'piggy', tt('group_savings'), cnt('r-sav', s.savingsTotal), esc(tt('per_member', { n: state.group.monthlySaving })))}
        ${statHtml('loan', 'coin', tt('loans_given'), cnt('r-loans', sum('loan')), esc(tt('rate_month', { n: state.group.interestRatePct })))}
        ${statHtml('accent', 'spark', tt('interest_earned'), cnt('r-int', sum('interest')), '')}
        ${statHtml('ask', 'users', tt('avg_attendance'), avgAtt === null ? '—' : cnt('r-att', avgAtt, 'p'), esc(tt('meetings_held')) + ': ' + hist.length)}
      </section>
      <section class="g2 mt">
        <div class="card"><div class="card-head"><h3>${esc(tt('savings_growth'))}</h3></div>${chartSlot('line', savingsSeries(s))}</div>
        <div class="card"><div class="card-head"><h3>${esc(tt('money_in_out'))}</h3>
          <div class="legend"><span><i style="background:var(--money)"></i>${esc(tt('money_in'))}</span><span><i style="background:var(--loan)"></i>${esc(tt('money_out'))}</span></div></div>
          ${bars.length ? chartSlot('bar', bars) : `<div class="empty"><div class="big">${icon('chart')}</div>${esc(tt('chart_empty'))}</div>`}</div>
      </section>
      <section class="card mt">
        <div class="card-head"><h3>${esc(tt('past_meetings'))}</h3><div class="head-acts"><a class="btn ghost sm" href="#/bankfile">${icon('shield')}${esc(tt('bf_btn'))}</a><a class="btn ghost sm" href="#/register">${icon('register')}${esc(tt('nav_register'))}</a><button class="btn ghost sm" id="csvBtn">${icon('list')}${esc(tt('download_csv'))}</button></div></div>
        <div class="rows">
          ${started ? row(state.meeting, s.totals, state.group.openingCash, s.box, true) : ''}
          ${hist.length ? hist.slice(0, reportRows).map((h) => row(h, h.totals, h.openingCash, h.closingCash, false)).join('') : `<div class="empty">${esc(tt('no_history'))}</div>`}
          ${hist.length > reportRows ? `<button class="btn ghost more-rows" id="moreRows">${icon('list')}${esc(tt('show_more', { n: Math.min(24, hist.length - reportRows) }))}</button>` : ''}
        </div>
      </section>`,
      bind() {
        $('csvBtn').onclick = downloadCsv;
        const more = $('moreRows');
        if (more) more.onclick = () => { reportRows += 24; render(); };
      },
    };
  }

  // The savings register: members down the side, meeting dates across, a tick for each saving.
  function registerPage() {
    const g = state.group;
    if (!g.members.length) {
      return {
        title: tt('nav_register'),
        sub: tt('register_sub'),
        html: `<section class="card blank"><div class="blank-icon">${icon('register')}</div><h2>${esc(tt('no_members_yet'))}</h2>
          <p class="hint">${esc(tt('members_needed'))}</p><button class="btn primary lg" id="addFirst">${icon('users')}${esc(tt('add_member'))}</button></section>`,
        bind() { $('addFirst').onclick = openAddMember; },
      };
    }
    const reg = L.registerData(g, state.meeting, state.history, 24);
    const cols = reg.columns;
    // columns that cover more than a year carry the year, so two "15 Jul" columns can be told apart
    const yearly = cols.length > 1 && String(cols[0].date).slice(0, 4) !== String(cols[cols.length - 1].date).slice(0, 4) && cols.length > 12;
    const monthOpt = yearly ? { month: 'short', year: '2-digit' } : { month: 'short' };
    const head = cols.map((c) => `<th scope="col" class="${c.live ? 'live' : ''}"><a href="${c.live ? '#/meeting' : '#/meetings/' + encodeURIComponent(c.id)}" title="${esc(fmtDate(c.date))}">
        ${c.live ? `<em>${esc(tt('now_col'))}</em>` : ''}<b>${esc(fmtDate(c.date, { day: 'numeric' }))}</b><small>${esc(fmtDate(c.date, monthOpt))}</small>${c.notes ? icon('note') : ''}</a></th>`).join('');
    const mark = (c) => (c.state === 'saved' ? `<span class="tk">${icon('check')}</span><small>${esc(k(c.saving))}</small>`
      : c.state === 'absent' ? `<span class="tk">${icon('x')}</span>` : c.state === 'came' ? '<span class="tk">•</span>' : c.state === 'none' ? '' : '<span class="tk"></span>');
    const body = reg.rows.map((r) => {
      const m = memberOf(r.id);
      const cells = r.cells.map((c, i) => {
        if (cols[i].live && c.state !== 'saved' && c.state !== 'absent') {
          return `<td class="live ${c.state}"><button class="cell-btn" data-tick="${esc(r.id)}" aria-label="${esc(nm(m))}: ${esc(tt('add_saving', { v: R(g.monthlySaving) }))}"><span class="tk"></span><i>+</i></button></td>`;
        }
        return `<td class="${c.state}${c.absent ? ' away' : ''}${cols[i].live ? ' live' : ''}"${c.absent ? ` title="${esc(tt('saved_absent'))}"` : ''}>${mark(c)}</td>`;
      }).join('');
      return `<tr><th scope="row" class="who"><a href="#/members/${esc(r.id)}"><span class="avatar xs" style="background:${avatarColor(r.id)}">${esc(nm(m)[0])}</span><span class="nm">${esc(nm(m))}</span></a></th>${cells}<td class="reg-sum"><b>${r.saved}</b>/${r.of}</td></tr>`;
    }).join('');
    const foot = `<tr><th scope="row" class="who">${esc(tt('legend_saved'))}</th>${reg.footer.map((f, i) => `<td class="${cols[i].live ? 'live' : ''}"><b>${f.saved}</b><small>${esc(k(f.amount))}</small></td>`).join('')}<td class="reg-sum"></td></tr>`;
    return {
      title: tt('nav_register'),
      sub: tt('register_sub'),
      html: `
      <section class="card reg-card">
        <div class="card-head"><div><h3>${esc(g.name)}</h3><p class="hint">${esc(tt('tap_to_tick', { v: R(g.monthlySaving) }))}</p></div>
          <div class="legend reg-legend"><span><i class="lg saved">${icon('check')}</i>${esc(tt('legend_saved'))}</span><span><i class="lg came">•</i>${esc(tt('legend_came'))}</span><span><i class="lg absent">${icon('x')}</i>${esc(tt('absent'))}</span>${reg.rows.some((r) => r.cells.some((c) => c.absent)) ? `<span><i class="lg saved away">${icon('check')}</i>${esc(tt('legend_saved_away'))}</span>` : ''}</div></div>
        <div class="reg-scroll" id="regScroll"><table class="reg">
          <thead><tr><th scope="col" class="who">${esc(tt('member'))}</th>${head}<th scope="col" class="reg-sum">${icon('check')}</th></tr></thead>
          <tbody>${body}</tbody><tfoot>${foot}</tfoot>
        </table></div>
      </section>`,
      bind(v) {
        v.querySelectorAll('[data-tick]').forEach((b) => { b.onclick = () => tapTick(b.dataset.tick); });
        const sc = $('regScroll');
        sc.scrollLeft = sc.scrollWidth;
      },
    };
  }

  // Voice passbook links (passbook.js): the member's balance travels inside the link, read aloud on her phone.
  // passbook.html#<data>.<signature>: the signature lets the passbook page ask the server if the link is genuine.
  const passbookUrl = (data) => {
    const u = new URL('passbook.html', location.href);
    const payload = PB.encode(data);
    u.hash = pbKey ? payload + '.' + L.hmacHex(pbKey, payload).slice(0, 32) : payload;
    return u.href;
  };
  const waLink = (phone, text) => `https://wa.me/${/^[6-9]\d{9}$/.test(phone || '') ? '91' + phone : ''}?text=${encodeURIComponent(text)}`;
  function passbooksHtml(h, rows, ids, sealText) {
    if (!ids.some((rid) => rows[rid] && rows[rid].savingsAfter !== undefined)) return ''; // meetings saved by older versions have no balances
    const day = fmtDate(h.date, { day: 'numeric', month: 'long' });
    const items = ids.map((rid) => {
      const r = rows[rid];
      const m = memberOf(rid) || (r && { id: rid, name: r.name || '?', names: {} });
      if (!r || !m || r.savingsAfter === undefined) return '';
      const url = passbookUrl(PB.make({ lang: state.lang, groupName: state.group.name, date: h.date, member: m, row: r, seal: sealText }));
      const msg = tt('pb_message', { m: nm(m), d: day, link: url });
      return `<div class="row pb-row"><span class="avatar" style="background:${avatarColor(rid)}">${esc(nm(m)[0])}</span><div class="grow"><div class="title">${esc(nm(m))}</div></div>
        <a class="btn ghost sm" href="${esc(url)}" target="_blank" rel="noopener" data-pb-open="${esc(rid)}">${icon('sound')}${esc(tt('pb_open'))}</a>
        <a class="btn whatsapp sm" href="${esc(waLink(m.phone, msg))}" target="_blank" rel="noopener">${icon('sms')}${esc(tt('pb_send'))}</a></div>`;
    }).join('');
    return `<section class="card mt"><div class="card-head"><div><h3>${esc(tt('pb_cards'))}</h3><p class="hint">${esc(tt('pb_sub'))}</p></div>${icon('sound')}</div><div class="rows">${items}</div></section>`;
  }

  // A closed meeting: its date, notes, each member's line and what was said.
  function meetingRecordPage(id) {
    if (id === state.meeting.id) { location.replace('#/meeting'); return meetingPage(); }
    const h = state.history.find((x) => x.id === id);
    if (!h) {
      return { title: tt('meeting_record'), sub: '', html: `<a class="back" href="#/reports">${icon('left')}${esc(tt('back'))}</a><section class="card"><div class="empty">${esc(tt('no_meeting_record'))}</div></section>` };
    }
    const g = state.group;
    const t = h.totals;
    const rows = L.recordRows(h);
    const ids = h.members && h.members.length ? h.members.map((r) => r.id) : [...new Set([...g.members.map((m) => m.id), ...Object.keys(rows)])];
    const nameFor = (rid) => { const m = memberOf(rid); return m ? nm(m) : (rows[rid] && rows[rid].name) || '?'; };
    const count = ids.length;
    const delta = h.closingCash - h.openingCash;
    const lines = [`${g.name} · ${fmtDate(h.date)}`, `${tt('attendance')}: ${t.present}/${count}`];
    for (const ty of L.TYPES) if (t[ty]) lines.push(`${I.typeWord(state.lang, ty)}: ${R(t[ty])}`);
    lines.push(`${tt('cash_after')}: ${R(h.closingCash)}`);
    if (h.notes) lines.push('', `${tt('meeting_notes')}: ${h.notes}`);
    const { seals, changed } = witnessCheck();
    const seal = seals.get(h.id);
    const change = changed.get(h.id);
    lines.push('', `${tt('seal_label')}: ${L.sealCode(seal.seal)}`);
    const sealCard = change
      ? `<section class="card seal-card bad mt">${icon('alert')}<div class="grow"><b>${esc(tt('seal_changed_title'))}</b><p>${esc(tt('seal_changed', { d: fmtDate(change.was.at), was: L.sealCode(change.was.s), now: L.sealCode(seal.seal) }))}</p></div><button class="btn" id="sealAccept">${esc(tt('seal_accept'))}</button></section>`
      : `<section class="card seal-card mt">${icon('shield')}<div class="grow"><b>${esc(tt('seal_label'))} <span class="seal-code">${esc(L.sealCode(seal.seal))}</span></b><p>${esc(tt('seal_sub'))}</p></div></section>`;
    const memberRows = ids.map((rid) => {
      const r = rows[rid];
      const st = !r ? 'none' : r.saving > 0 ? 'saved' : r.present === false ? 'absent' : '';
      const tags = r ? L.TYPES.filter((ty) => r[ty]).map((ty) => `<span class="tag ${ty}">${esc(I.typeWord(state.lang, ty))} ${R(r[ty])}</span>`).join('') : '';
      return `<div class="row rec-row ${st}"><span class="avatar" style="background:${avatarColor(rid)}">${esc(nameFor(rid)[0])}${st === 'saved' ? `<i class="ok">${icon('check')}</i>` : ''}</span>
        <div class="grow"><div class="title">${esc(nameFor(rid))} ${r ? statusPill(r.present) : ''}</div>${tags ? `<div class="tags">${tags}</div>` : ''}</div>
        ${r && r.savingsAfter !== undefined ? `<div class="end"><small>${esc(tt('total_saved'))}</small><div class="num">${R(r.savingsAfter)}</div>${r.loanAfter ? `<small>${esc(tt('loan_due'))} ${R(r.loanAfter)}</small>` : ''}</div>` : ''}</div>`;
    }).join('');
    const said = (h.batches || []).map((b) => `<div class="said"><div class="q">“${esc(b.text)}”</div>${tagsHtml(b.entries, b.attendance, 12, b.funds)}</div>`).join('')
      || (h.entries && h.entries.length ? `<div class="said">${tagsHtml(h.entries, [], 30)}</div>` : '');
    return {
      title: fmtDate(h.date, { day: 'numeric', month: 'long', year: 'numeric' }),
      sub: `${tt('meeting_record')} · ${g.name}`,
      html: `
      <a class="back" href="#/reports">${icon('left')}${esc(tt('back'))}</a>
      <section class="card profile-card record-head">
        <div class="profile">
          <span class="avatar lg" style="background:var(--teal)">${icon('calendar')}</span>
          <div><div class="eyebrow">${esc(tt('meeting_record'))}</div><h2>${esc(fmtDate(h.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</h2><div class="names">${esc(g.name)}${g.village ? ' · ' + esc(g.village) : ''}</div></div>
          <div class="acts"><a class="btn whatsapp" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}">${icon('sms')}${esc(tt('share_whatsapp'))}</a><a class="btn ghost" href="#/lokos/${encodeURIComponent(h.id)}">${icon('list')}${esc(tt('lk_btn'))}</a></div>
        </div>
      </section>
      ${sealCard}
      <section class="g4 mt">
        ${statHtml('sky', 'users', tt('attendance'), `<span class="num">${t.present}/${count}</span>`, esc(tt('absent_count', { n: Math.max(0, count - t.present) })))}
        ${statHtml('money', 'piggy', tt('savings_collected'), `<span class="num">${R(t.saving)}</span>`, '')}
        ${statHtml('accent', 'repay', tt('repaid_today'), `<span class="num">${R(t.repay + t.interest)}</span>`, t.loan ? esc(tt('loans_today')) + ' ' + R(t.loan) : '')}
        ${statHtml('loan', 'wallet', tt('cash_after'), `<span class="num">${R(h.closingCash)}</span>`, `<span class="delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : '−'}${R(Math.abs(delta))}</span>`)}
      </section>
      <section class="g2 mt">
        <div class="card"><div class="card-head"><h3>${esc(tt('nav_members'))}</h3><span class="pill">${esc(tt('saved_of', { n: ids.filter((rid) => rows[rid] && rows[rid].saving > 0).length, t: count }))}</span></div><div class="rows">${memberRows}</div></div>
        <div class="side-col">
          ${h.funds ? fundsHtml(h.funds).replace('<section class="card mt">', '<section class="card">') : ''}
          ${notesHtml(h.notes)}
          <div class="card"><div class="card-head"><h3>${esc(tt('what_was_said'))}</h3>${icon('mic')}</div>${said || `<div class="empty">${esc(tt('no_entries_yet'))}</div>`}</div>
        </div>
      </section>
      ${passbooksHtml(h, rows, ids, L.sealCode(seal.seal))}`,
      bind() { bindNotes(h); if ($('sealAccept')) $('sealAccept').onclick = () => acceptChange(h.id); },
    };
  }

  // The LokOS entry sheet: one closed meeting, member by member, in the order the LokOS app asks for it,
  // so the CRP can copy it in. Ticks for lines already typed stay on this device only.
  let sheetLang = { id: null, lang: null }; // English switched on for one sheet only, not the next one opened
  const TYPED_KEY = 'baithak-lokos-typed';
  // Stored without a prototype, so a meeting id like "__proto__" is an ordinary key.
  const typedAll = () => Object.assign(Object.create(null), JSON.parse(localStorage.getItem(TYPED_KEY) || '{}'));
  const typedFor = (id) => { try { const v = typedAll()[id]; return new Set(Array.isArray(v) ? v : []); } catch (e) { return new Set(); } };
  function saveTyped(id, set) {
    try {
      const all = typedAll();
      const kept = new Set(state.history.map((h) => h.id)); // forget ticks of meetings no longer in the books
      for (const k of Object.keys(all)) if (!kept.has(k)) delete all[k];
      if (set.size) all[id] = [...set]; else delete all[id];
      localStorage.setItem(TYPED_KEY, JSON.stringify(all));
    } catch (e) { /* storage full or blocked: ticks just do not stay */ }
  }
  function lokosPage(id) {
    const lang = (sheetLang.id === id && sheetLang.lang) || state.lang;
    const tf = (k, p) => I.t(lang, k, p);
    const fmtL = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString(I.locale(lang), { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
    const g = state.group;
    const h = state.history.find((x) => x.id === id);
    const back = `<a class="back bf-noprint" href="${h ? '#/meetings/' + encodeURIComponent(h.id) : '#/reports'}">${icon('left')}${esc(tt('back'))}</a>`;
    if (!h) return { title: tf('lk_title'), sub: g.name, html: `${back}<section class="card"><div class="empty">${esc(tt('no_meeting_record'))}</div></section>` };
    const sh = L.lokosSheet(g, h, state.history);
    const typed = typedFor(h.id);
    const nameL = (r) => { const m = memberOf(r.id); return m ? I.nameOf(m, lang) : r.name; };
    const bal = (v) => (v === null ? '—' : R(v));
    const amt = (v) => (v ? R(v) : '<span class="lk-zero">0</span>');
    const att = (p) => (p === true ? tf('lk_present') : p === false ? tf('lk_absent') : '—');
    const old = sh.rows.some((r) => r.savingsAfter === null);
    const rows = sh.rows.map((r, i) => `<tr class="${typed.has(r.id) ? 'done' : ''}" data-row="${esc(r.id)}">
      <td class="lk-tick bf-noprint"><input type="checkbox" data-typed="${esc(r.id)}" ${typed.has(r.id) ? 'checked' : ''} aria-label="${esc(nameL(r))}"></td>
      <th scope="row" class="lk-name"><span class="lk-no">${i + 1}</span>${esc(nameL(r))}</th>
      <td class="n lk-att ${r.present === false ? 'away' : ''}">${esc(att(r.present))}</td>
      <td class="n">${amt(r.saving)}</td><td class="n">${amt(r.principal)}</td><td class="n">${amt(r.interest)}</td><td class="n">${amt(r.penalty)}</td>
      <td class="n">${amt(r.newLoan)}</td><td class="n">${amt(r.withdrawal)}</td>
      <td class="n lk-bal">${bal(r.savingsAfter)}</td><td class="n lk-bal">${bal(r.loanAfter)}</td></tr>`).join('');
    const t = sh.totals;
    const other = lang !== state.lang ? state.lang : 'en';
    const kv = (k, v) => `<div class="bf-kv"><span>${esc(k)}</span><b>${v}</b></div>`;
    return {
      title: tf('lk_title'),
      sub: g.name,
      html: `${back}
      <article class="bankfile lokos" lang="${esc(lang)}">
        <section class="card">
          <div class="bf-top">
            <div><div class="eyebrow">${esc(tf('lk_title'))}${sh.number ? ' · ' + esc(tf('lk_meeting_no', { n: sh.number })) : ''}</div><h2>${esc(g.name)}</h2><div class="names">${esc(g.village)}</div>
              <p class="hint">${esc(tf('lk_sub', { d: fmtL(sh.date) }))}</p></div>
            <div class="acts bf-noprint"><button class="btn primary" id="bfPrint">${icon('list')}${esc(tf('bf_print'))}</button>
              ${lang === other ? '' : `<button class="btn ghost" id="lkLang">${icon('globe')}${esc(other === 'en' ? tf('bf_english') : tf('bf_back_lang', { lang: I.langInfo(other).native }))}</button>`}</div>
          </div>
          <p class="lk-how bf-noprint">${esc(tf('lk_how'))}</p>
          ${old ? `<p class="hint">${esc(tf('lk_old'))}</p>` : ''}
          <div class="lk-scroll" tabindex="0" role="region" aria-label="${esc(tf('lk_title'))}">
          <table class="bf-table lk-table">
            <thead><tr><th class="bf-noprint"><span class="sr-only">✓</span></th><th scope="col">${esc(tf('lk_col_member'))}</th><th scope="col" class="n">${esc(tf('lk_col_present'))}</th>
              <th scope="col" class="n">${esc(tf('lk_col_saving'))}</th><th scope="col" class="n">${esc(tf('lk_col_principal'))}</th><th scope="col" class="n">${esc(tf('lk_col_interest'))}</th>
              <th scope="col" class="n">${esc(tf('lk_col_penalty'))}</th><th scope="col" class="n">${esc(tf('lk_col_loan'))}</th><th scope="col" class="n">${esc(tf('lk_col_withdraw'))}</th>
              <th scope="col" class="n">${esc(tf('lk_col_sav_bal'))}</th><th scope="col" class="n">${esc(tf('lk_col_loan_bal'))}</th></tr></thead>
            <tbody>${rows}</tbody>
            <tfoot><tr><td class="bf-noprint"></td><th scope="row" class="lk-name">${esc(tf('lk_total'))}</th><td class="n">${t.present}/${sh.rows.length}</td>
              <td class="n">${R(t.saving)}</td><td class="n">${R(t.principal)}</td><td class="n">${R(t.interest)}</td><td class="n">${R(t.penalty)}</td>
              <td class="n">${R(t.newLoan)}</td><td class="n">${R(t.withdrawal)}</td><td></td><td></td></tr></tfoot>
          </table></div>
          <p class="hint bf-noprint lk-count" id="lkCount" aria-live="polite">${esc(tf('lk_typed', { n: sh.rows.filter((r) => typed.has(r.id)).length, t: sh.rows.length }))}</p>
        </section>
        <section class="card mt">
          <h3>${esc(tf('lk_cash'))}</h3>
          <div class="bf-grid">
            ${kv(tf('lk_opening'), R(sh.cash.opening))}
            ${kv(tf('lk_receipts'), '+ ' + R(sh.cash.receipts))}
            ${kv(tf('lk_payments'), '− ' + R(sh.cash.payments))}
            ${kv(tf('lk_closing'), R(sh.cash.closing))}
          </div>
          ${sh.bank.in || sh.bank.out ? `<p class="hint">${esc(tf('lk_upi_bank', { i: R(sh.bank.in), o: R(sh.bank.out) }))}</p>` : ''}
          ${sh.bank.deposit || sh.bank.withdraw ? `<p class="hint">${esc(tf('lk_bank_moves', { d: R(sh.bank.deposit || 0), w: R(sh.bank.withdraw || 0) }))}</p>` : ''}
          ${sh.funds.length ? `<h3>${esc(tf('fund_title'))}</h3><div class="lk-scroll" tabindex="0" role="region" aria-label="${esc(tf('fund_title'))}"><table class="bf-table lk-funds"><thead><tr><th></th><th class="n">${esc(tf('fund_before'))}</th><th class="n">${esc(tf('fund_kind_in'))}</th><th class="n">${esc(tf('fund_kind_repay'))}</th><th class="n">${esc(tf('fund_kind_interest'))}</th><th class="n">${esc(tf('fund_after'))}</th></tr></thead><tbody>${sh.funds.map((f) => `<tr><th scope="row">${esc(I.fundName(lang, f.source))}</th><td class="n">${R(f.before)}</td><td class="n">${R(f.in)}</td><td class="n">${R(f.repay)}</td><td class="n">${R(f.interest)}</td><td class="n"><b>${R(f.after)}</b></td></tr>`).join('')}</tbody></table></div>` : ''}
          <p class="lk-check ${sh.cash.balanced ? 'ok' : 'bad'}">${icon(sh.cash.balanced ? 'check' : 'alert')}<span>${esc(sh.cash.balanced ? tf('lk_balanced') : tf('lk_gap', { v: R(Math.abs(sh.cash.gap)) }))}</span></p>
        </section>
      </article>`,
      bind(v) {
        $('bfPrint').onclick = () => window.print();
        if ($('lkLang')) $('lkLang').onclick = () => { sheetLang = { id, lang: other === state.lang ? null : other }; render(); };
        v.querySelectorAll('[data-typed]').forEach((box) => {
          box.onchange = () => {
            const set = typedFor(h.id);
            if (box.checked) set.add(box.dataset.typed); else set.delete(box.dataset.typed);
            saveTyped(h.id, set);
            box.closest('tr').classList.toggle('done', box.checked);
            $('lkCount').textContent = tf('lk_typed', { n: sh.rows.filter((r) => set.has(r.id)).length, t: sh.rows.length });
          };
        });
      },
    };
  }

  // The loan file for the bank: one printable page from the group's own records, in the app's language
  // or in English for the bank officer. It shows the five checks banks use, money today, each member's
  // record, the last six meetings with their seals, and lines for signatures.
  let fileLang = null;
  function bankFilePage() {
    const lang = fileLang || state.lang;
    const tf = (k, p) => I.t(lang, k, p);
    const nmL = (m) => I.nameOf(m, lang);
    const fmtL = (d, o) => (d ? new Date(d + 'T00:00:00').toLocaleDateString(I.locale(lang), o || { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
    const g = state.group;
    const hist = state.history;
    const head = `<a class="back bf-noprint" href="#/reports">${icon('left')}${esc(tt('back'))}</a>`;
    if (!hist.length) return { title: tf('bf_title'), sub: g.name, html: `${head}<section class="card"><div class="empty">${esc(tf('bf_none'))}</div></section>` };
    const s = L.computeState(g, state.meeting);
    const health = L.groupHealth(g, state.meeting, hist, L.localDate());
    const { seals } = witnessCheck();
    const recent = hist.slice(0, 6);
    const sum = (f) => hist.reduce((n, h) => n + (h.totals[f] || 0), 0);
    const yearAgo = new Date(Date.parse(L.localDate() + 'T00:00:00Z') - 365 * 86400000).toISOString().slice(0, 10);
    const lent = hist.filter((h) => h.date >= yearAgo).reduce((n, h) => n + (h.totals.loan || 0), 0);
    const short = (d) => fmtL(d, { day: 'numeric', month: 'short' });
    const detail = (x) => {
      const q = x.p;
      if (x.key === 'meetings') return x.state === 'wait' ? tf('h_meetings_wait') : tf('h_meetings_on', q);
      if (x.key === 'savings') return x.state === 'wait' ? tf('first_close_wait') : tf('h_savings_on', q);
      if (x.key === 'lending') return x.state === 'ok' ? tf('h_lending_on', { v: R(q.v), n: q.n }) : x.state === 'warn' ? tf('h_lending_idle', { v: R(q.v) }) : tf('h_lending_wait');
      if (x.key === 'repay') return x.state === 'wait' ? tf('h_repay_wait') : tf('h_repay_on', q);
      return x.state === 'warn' ? tf('h_books_open', { d: short(q.date) }) : x.state === 'ok' ? tf('h_books_ok', { d: short(q.date) }) : tf('first_close_wait');
    };
    const mark = { ok: '✓', warn: '!', wait: '…' };
    const per = g.members.map((m) => {
      let came = 0; let counted = 0; let owed = 0; let paid = 0;
      for (const h of recent) {
        const r = (h.members || []).find((x) => x.id === m.id);
        if (!r) continue;
        counted++;
        if (r.present === true) came++;
        if ((r.loanAfter || 0) - (r.loan || 0) + (r.repay || 0) > 0) { owed++; if (r.repay > 0 || r.interest > 0) paid++; }
      }
      return `<tr><td>${esc(nmL(m))}</td><td class="n">${R(s.rows[m.id].savingsAfter)}</td><td class="n">${R(s.rows[m.id].loanAfter)}</td><td class="n">${counted ? `${came}/${counted}` : '—'}</td><td class="n">${owed ? `${paid}/${owed}` : '—'}</td></tr>`;
    }).join('');
    const meetings = recent.map((h) => {
      const t = h.totals;
      const count = (h.members && h.members.length) || g.members.length;
      return `<tr><td>${esc(fmtL(h.date, { day: 'numeric', month: 'short', year: 'numeric' }))}</td><td class="n">${t.present}/${count}</td><td class="n">${R(t.saving)}</td><td class="n">${R(t.repay + t.interest)}</td><td class="n">${R(t.loan)}</td><td class="n">${R(h.closingCash)}</td><td class="seal-code">${esc(L.sealCode(seals.get(h.id).seal))}</td></tr>`;
    }).join('');
    const kv = (k, v) => `<div class="bf-kv"><span>${esc(k)}</span><b>${v}</b></div>`;
    const other = fileLang ? state.lang : 'en';
    return {
      title: tf('bf_title'),
      sub: g.name,
      html: `${head}
      <article class="bankfile" lang="${esc(lang)}">
        <section class="card">
          <div class="bf-top">
            <div><div class="eyebrow">${esc(tf('bf_title'))}</div><h2>${esc(g.name)}</h2><div class="names">${esc(g.village)}</div>
              <p class="hint">${esc(tf('bf_sub', { d: fmtL(L.localDate()) }))}</p></div>
            <div class="acts bf-noprint"><button class="btn primary" id="bfPrint">${icon('list')}${esc(tf('bf_print'))}</button>
              ${lang === other ? '' : `<button class="btn ghost" id="bfLang">${icon('globe')}${esc(other === 'en' ? tf('bf_english') : tf('bf_back_lang', { lang: I.langInfo(other).native }))}</button>`}</div>
          </div>
          <h3>${esc(tf('bf_group'))}</h3>
          <div class="bf-grid">
            ${kv(tf('nav_members'), g.members.length)}
            ${kv(tf('meets_every'), esc(tf('freq_' + (g.meetingFrequency || 'monthly'))))}
            ${kv(tf('meetings_held'), hist.length)}
            ${kv(tf('bf_first'), esc(fmtL(hist[hist.length - 1].date)))}
            ${kv(tf('fixed_saving'), R(g.monthlySaving))}
            ${kv(tf('interest_rate'), esc(String(g.interestRatePct)) + '%')}
            ${kv(tf('bf_rule'), esc(Number(g.loanMultiple) > 0 ? tf('bf_rule_val', { x: g.loanMultiple }) : tf('bf_rule_none')))}
          </div>
        </section>
        <section class="card mt">
          <div class="card-head"><div><h3>${esc(tf('health_title'))}: ${health.score}/${health.total}</h3><p class="hint">${esc(tf('health_sub'))}</p></div></div>
          <table class="bf-table bf-health"><tbody>${health.items.map((x) => `<tr class="${x.state}"><td class="bf-mark">${mark[x.state]}</td><td><b>${esc(tf('h_' + x.key))}</b></td><td>${esc(detail(x))}</td></tr>`).join('')}</tbody></table>
        </section>
        <section class="card mt">
          <h3>${esc(tf('bf_money'))}</h3>
          <div class="bf-grid">
            ${kv(tf('bf_savings'), R(s.savingsTotal))}
            ${kv(tf('loans_out'), R(s.loansTotal))}
            ${kv(tf('cash_in_hand'), R(s.box))}
            ${L.FUND_SOURCES.filter((src) => s.funds[src].after).map((src) => kv(I.fundName(lang, src), R(s.funds[src].after))).join('')}
            ${kv(tf('interest_earned'), R(sum('interest')))}
            ${kv(tf('bf_fines'), R(sum('fine')))}
            ${kv(tf('bf_lent_year'), R(lent))}
          </div>
        </section>
        <section class="card mt">
          <h3>${esc(tf('nav_members'))}</h3>
          <div class="lk-scroll" tabindex="0" role="region" aria-label="${esc(tf('nav_members'))}"><table class="bf-table"><thead><tr><th></th><th class="n">${esc(tf('total_saved'))}</th><th class="n">${esc(tf('loan_due'))}</th><th class="n">${esc(tf('bf_col_att', { t: recent.length }))}</th><th class="n">${esc(tf('bf_col_paid', { t: recent.length }))}</th></tr></thead><tbody>${per}</tbody></table></div>
        </section>
        <section class="card mt">
          <h3>${esc(tf('bf_meetings', { n: recent.length }))}</h3>
          <div class="lk-scroll" tabindex="0" role="region" aria-label="${esc(tf('bf_meetings', { n: recent.length }))}"><table class="bf-table bf-meetings"><thead><tr><th>${esc(tf('bf_date'))}</th><th class="n">${esc(tf('attendance'))}</th><th class="n">${esc(tf('savings_collected'))}</th><th class="n">${esc(tf('repaid_today'))}</th><th class="n">${esc(tf('loans_today'))}</th><th class="n">${esc(tf('cash_after'))}</th><th>${esc(tf('seal_label'))}</th></tr></thead><tbody>${meetings}</tbody></table></div>
          <p class="hint bf-seal">${esc(tf('bf_seal_line', { code: L.sealCode(seals.get(hist[0].id).seal) }))}</p>
        </section>
        <section class="card mt bf-sign">
          <h3>${esc(tf('bf_sign'))}</h3>
          <div class="bf-lines">${['bf_president', 'bf_secretary', 'bf_treasurer'].map((k) => `<div><span></span><small>${esc(tf(k))}</small></div>`).join('')}</div>
          <div class="bf-lines two"><div><span></span><small>${esc(tf('bf_date_place'))}</small></div><div><span></span><small>${esc(tf('bf_bank'))}</small></div></div>
        </section>
      </article>`,
      bind() {
        $('bfPrint').onclick = () => window.print();
        if ($('bfLang')) $('bfLang').onclick = () => { fileLang = fileLang ? null : 'en'; render(); };
      },
    };
  }

  // Records for the bank or LokOS: this meeting per member, the savings register, then every meeting.
  function downloadCsv() { needLock(() => { downloadCsvNow(); logAct('export', 'meeting and register (CSV)'); }); }
  function downloadCsvNow() {
    const g = state.group;
    const s = L.computeState(g, state.meeting);
    const q = csvCell;
    const row = (cells) => cells.map(q).join(',');
    const lines = [row([g.name, g.village, liveDate()]), ''];
    lines.push(row(['Member', 'Present', 'Saving', 'Repayment', 'Interest', 'New loan', 'Fine', 'Savings withdrawn', 'Total saved', 'Loan due', 'Phone']));
    for (const m of g.members) {
      const r = s.rows[m.id];
      lines.push(row([m.name, r.attendance === true ? 'yes' : r.attendance === false ? 'no' : '', r.saving, r.repay, r.interest, r.loan, r.fine, r.withdraw, r.savingsAfter, r.loanAfter, m.phone || '']));
    }
    const reg = L.registerData(g, state.meeting, state.history, 100000);
    const shown = reg.columns.map((c, i) => ({ c, i })).filter(({ c }) => !c.live || c.started);
    lines.push('', row(['Savings register', ...shown.map(({ c }) => c.date), 'Meetings saved']));
    for (const r of reg.rows) {
      const cells = shown.map(({ i }) => {
        const c = r.cells[i];
        return c.state === 'saved' ? (c.absent ? `${c.saving} (absent)` : c.saving) : c.state === 'absent' ? 'absent' : c.state === 'came' ? 'present, no saving' : '';
      });
      lines.push(row([memberOf(r.id).name, ...cells, `${r.saved}/${r.of}`]));
    }
    lines.push('', row(['Meeting date', 'Present', 'Savings', 'Repaid', 'Interest', 'New loans', 'Fines', 'Savings withdrawn', 'Cash before', 'Cash after', 'Notes']));
    const meetings = [...(state.meeting.started ? [{ date: state.meeting.date, totals: s.totals, openingCash: g.openingCash, closingCash: s.box, notes: state.meeting.notes }] : []), ...state.history];
    for (const h of meetings) {
      const t = h.totals;
      lines.push(row([h.date, t.present, t.saving, t.repay, t.interest, t.loan, t.fine, t.withdraw || 0, Math.round(h.openingCash), Math.round(h.closingCash), h.notes || '']));
    }
    const live = L.FUND_SOURCES.filter((src) => { const f = s.funds[src]; return f.before || f.in || f.repay || f.interest || f.after; });
    if (live.length) {
      lines.push('', row(['Group loans and funds', 'Before this meeting', 'Received', 'Repaid', 'Interest paid', 'Owed now (revolving fund: received so far)']));
      for (const src of live) { const f = s.funds[src]; lines.push(row([I.fundName('en', src), f.before, f.in, f.repay, f.interest, f.after])); }
    }
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `baithak-${liveDate()}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // Settings → Speech: the listening, speaking and understanding orders, each engine on or off, and the
  // Wispr Flow box. Wispr Flow is left out of the lists when the server has no Wispr key.
  const shownEngine = (e) => e !== 'wispr' || Boolean(config.wispr);
  function speechCardHtml() {
    const rows = (kind, all, name, why) => all.filter(shownEngine).map((e, i, list) => {
      const off = Boolean(speech.off[`${kind}_${e}`]);
      const st = why(e);
      const fixed = kind === 't' && e === 'parser'; // the parser always runs: it is what records
      return `<li class="order-row${st ? ' dim' : ''}">
        <span class="order-n" aria-hidden="true">${i + 1}</span>
        <b class="order-name">${esc(name(e))}</b>
        <small class="order-st${st ? '' : ' ok'}"><span class="dotc"></span>${esc(tt(st || 'st_ready'))}</small>
        <span class="order-act">
          <button type="button" class="icon-btn sm" data-move="${kind}:${e}:-1" aria-label="${esc(tt('move_up', { name: name(e) }))}"${i === 0 ? ' disabled' : ''}>${icon('up')}</button>
          <button type="button" class="icon-btn sm" data-move="${kind}:${e}:1" aria-label="${esc(tt('move_down', { name: name(e) }))}"${i === list.length - 1 ? ' disabled' : ''}>${icon('dn')}</button>
          <button type="button" class="switch" role="switch" data-eng="${kind}_${e}" aria-checked="${!off && !hostOff(e)}" aria-label="${esc(tt('use_engine', { name: name(e) }))}"${hostOff(e) || fixed ? ' disabled' : ''}></button>
        </span>
      </li>`;
    }).join('');
    return `<section class="card mt" id="speechCard">
      <div class="card-head"><div><h3>${esc(tt('speech_title'))}</h3><p class="hint">${esc(tt('speech_sub'))}</p></div>${icon('wave')}</div>
      ${freeOnly() ? `<div class="status-line off"><span class="dotc"></span>${esc(tt('speech_forced'))}</div>` : ''}
      <div class="speech-cols">
        <div><h4 class="order-h">${icon('mic')}${esc(tt('listen_head'))}</h4><ol class="order">${rows('l', listenOrder(), engineName, listenerState)}</ol></div>
        <div><h4 class="order-h">${icon('sound')}${esc(tt('speak_head'))}</h4><ol class="order">${rows('s', voiceOrder(), voiceName, speakerState)}</ol></div>
        <div><h4 class="order-h">${icon('spark')}${esc(tt('think_head'))}</h4><ol class="order">${rows('t', thinkOrder(), thinkName, thinkerState)}</ol></div>
      </div>
      ${hostOff('wisprbox') || !config.wispr ? '' : `<div class="switch-row mt"><span><span style="font-weight:600">${esc(tt('wispr_box'))}</span><small class="hint" style="display:block">${esc(tt('wispr_box_sub'))}</small></span><button class="switch" id="speechBox" role="switch" aria-checked="${speech.box}" aria-label="${esc(tt('wispr_box'))}"></button></div>`}
      <div class="btn-row mt"><button type="button" class="btn ghost sm" id="speechReset">${icon('undo')}${esc(tt('speech_reset'))}</button></div>
    </section>`;
  }
  function bindSpeechCard(v) {
    const changed = (focusSel) => {
      saveSpeech();
      render();
      const el = focusSel && document.querySelector(focusSel);
      if (el) el.focus({ preventScroll: true }); // the keyboard stays on the control that was used
    };
    v.querySelectorAll('[data-move]').forEach((b) => {
      b.onclick = () => {
        const [kind, e, step] = b.dataset.move.split(':');
        if (kind === 'l' && !speech.listen) speech.listen = [...listenOrder()]; // this phone now keeps its own order
        if (kind === 's' && !speech.speak) speech.speak = [...voiceOrder()];
        if (kind === 't' && !speech.think) speech.think = [...thinkOrder()];
        const list = kind === 'l' ? speech.listen : kind === 's' ? speech.speak : speech.think;
        // Moved past its neighbour in the list as shown (a hidden engine, like Wispr Flow without a key, is skipped).
        const shown = list.filter(shownEngine);
        const near = shown[shown.indexOf(e) + Number(step)];
        const at = list.indexOf(e), to = list.indexOf(near);
        if (at < 0 || !near || to < 0) return;
        list[at] = near;
        list[to] = e;
        changed(`[data-move="${kind}:${e}:${step}"]:not([disabled])`);
      };
    });
    v.querySelectorAll('[data-eng]').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.eng;
        if (speech.off[k]) delete speech.off[k]; else speech.off[k] = true;
        resting.delete(k); // turned back on: try it again
        if (k.startsWith('l_')) fails[k.slice(2)] = 0;
        changed(`[data-eng="${k}"]`);
      };
    });
    if ($('speechBox')) $('speechBox').onclick = () => { speech.box = !speech.box; changed('#speechBox'); };
    $('speechReset').onclick = () => { speech = { listen: null, speak: null, think: null, off: {}, box: true }; resting.clear(); changed('#speechReset'); };
  }
  function settingsPage() {
    const info = I.langInfo(state.lang);
    const voice = voiceFor(state.lang);
    const voiceKnown = voices.length > 0;
    const g = state.group;
    const theme = document.documentElement.dataset.theme;
    return {
      title: tt('nav_settings'),
      sub: I.LANGS.map((l) => l.native).join(' · '),
      html: `
      <section class="card ngo-entry">
        <div class="grow"><h3>${esc(tt('ngo_settings_title'))}</h3><p class="hint">${esc(tt('ngo_settings_sub'))}</p></div>
        <a class="btn dark sm" href="#/ngo">${icon('org')}${esc(tt('ngo_open'))}</a>
      </section>
      <section class="card mt">
        <div class="card-head"><div><h3>${esc(tt('language'))}</h3><p class="hint">${esc(tt('language_sub'))}</p></div>${icon('globe')}</div>
        <div class="tiles">${I.LANGS.map((l) => `<button class="tile${l.code === state.lang ? ' on' : ''}" data-lang="${l.code}"><span class="tick">${icon('check')}</span><b>${esc(l.native)}</b><small>${esc(l.english)} · ${esc(l.speech)}</small></button>`).join('')}</div>
      </section>
      <section class="g2 mt">
        <div class="card">
          <div class="card-head"><h3>${esc(tt('voice'))}</h3>${icon('sound')}</div>
          <div class="switch-row"><span style="font-weight:600">${esc(tt('speak_replies'))}</span><button class="switch" id="speakSwitch" role="switch" aria-checked="${state.speak}" aria-label="${esc(tt('speak_replies'))}"></button></div>
          <div class="switch-row"><span><span style="font-weight:600">${esc(tt('confirm_each'))}</span><small class="hint" style="display:block">${esc(tt('confirm_each_sub'))}</small></span><button class="switch" id="confirmSwitch" role="switch" aria-checked="${state.confirm}" aria-label="${esc(tt('confirm_each'))}"></button></div>
          <div class="switch-row"><span><span style="font-weight:600">${esc(tt('hands_free'))}</span><small class="hint" style="display:block">${esc(tt('hands_free_sub'))}</small></span><button class="switch" id="handsSwitch" role="switch" aria-checked="${handsFree}" aria-label="${esc(tt('hands_free'))}"></button></div>
          <div class="status-line${voice || !voiceKnown ? '' : ' off'}"><span class="dotc"></span>${esc(tt(voice || !voiceKnown ? 'voice_ok' : 'voice_missing', { lang: info.native }))}</div>
          ${voice ? `<div class="voice-pick">
            <label class="field">${esc(tt('voice_choose'))}<select id="voiceSelect">
              <option value="">${esc(tt('voice_auto'))}</option>
              ${I.voicesFor(voices, state.lang).map((v) => `<option value="${esc(v.name)}"${chosenVoices()[state.lang] === v.name ? ' selected' : ''}>${esc(v.name)} · ${esc(v.lang)}</option>`).join('')}
            </select></label>
            <button type="button" class="btn ghost sm" id="voiceListen">${icon('sound')}${esc(tt('voice_listen'))}</button>
          </div>` : ''}
          <div class="status-line${SR ? '' : ' off'}"><span class="dotc"></span>${esc(tt(SR ? 'mic_ready' : 'mic_unsupported'))}</div>
          ${canListen() ? `<p class="hint privacy-note">${esc(tt(onlineSpeech() ? 'privacy_online' : 'privacy_browser'))}</p>` : ''}
          ${useGemini() || canLiveTalk() ? `<p class="hint privacy-note">${esc(tt('privacy_think'))}</p>` : ''}
          <div class="mic-test">
            <button class="btn ghost sm" id="testMic" ${SR ? '' : 'disabled'}>${icon('mic')}${esc(tt('test_mic'))}</button>
            <p class="hint">${esc(tt('test_mic_sub'))}</p>
            <div id="testOut" class="test-out" aria-live="polite"></div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>${esc(tt('appearance'))}</h3>${icon(theme === 'dark' ? 'moon' : 'sun')}</div>
          <div class="seg" id="themeSeg"><button data-t="light" class="${theme === 'light' ? 'on' : ''}">${icon('sun')} ${esc(tt('light'))}</button><button data-t="dark" class="${theme === 'dark' ? 'on' : ''}">${icon('moon')} ${esc(tt('dark'))}</button></div>
        </div>
      </section>
      ${speechAdmin() ? speechCardHtml() : ''}
      <section class="card mt">
        <div class="card-head"><h3>${esc(tt('group_settings'))}</h3>${icon('users')}</div>
        <form class="form" id="groupForm">
          <label class="field full">${esc(tt('group_name'))}<input name="name" value="${esc(g.name)}" maxlength="80" required></label>
          <label class="field full">${esc(tt('village'))}<input name="village" value="${esc(g.village)}" maxlength="80"></label>
          <label class="field">${esc(tt('fixed_saving'))}<input name="monthlySaving" type="number" min="1" max="100000" inputmode="numeric" value="${g.monthlySaving}" required></label>
          <label class="field">${esc(tt('interest_rate'))}<input name="interestRatePct" type="number" min="0" max="10" step="0.5" inputmode="decimal" value="${g.interestRatePct}" required></label>
          <label class="field full">${esc(tt('meets_every'))}<select name="meetingFrequency">${freqOptions(g)}</select><small class="hint">${esc(tt('freq_hint'))}</small></label>
          <label class="field full">${esc(tt('loan_limit'))}<input name="loanMultiple" type="number" min="0" max="20" step="0.5" value="${Number(g.loanMultiple) || 0}"><small class="hint">${esc(tt('loan_limit_hint'))}</small></label>
          <label class="field full">${esc(tt('loan_term'))}<input name="loanTerm" type="number" min="1" max="60" step="1" inputmode="numeric" value="${L.loanTerm(g)}"><small class="hint">${esc(tt('loan_term_hint'))}</small></label>
          <label class="field full">${esc(tt('cash_now'))}<input name="cashNow" type="number" min="0" max="999999999" inputmode="numeric" value="${Math.round(L.computeState(g, state.meeting).box)}"></label>
          <label class="field">${esc(tt('upi_id'))}<input name="upi" value="${esc(g.upi || '')}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="name@bank"><small class="hint">${esc(tt('upi_id_hint'))}</small></label>
          <label class="field">${esc(tt('big_amount'))}<input name="bigAmount" type="number" min="0" step="100" inputmode="numeric" value="${bigLimit(g)}"><small class="hint">${esc(tt('big_amount_hint'))}</small></label>
          <label class="field">${esc(tt('bank_field'))}<input name="bankNow" type="number" min="0" max="999999999" inputmode="numeric" value="${L.computeState(g, state.meeting).bank.known ? Math.round(L.computeState(g, state.meeting).bank.after) : ''}" data-orig="${L.computeState(g, state.meeting).bank.known ? Math.round(L.computeState(g, state.meeting).bank.after) : ''}"><small class="hint">${esc(tt('bank_field_hint'))}</small></label>
          <fieldset class="full fund-fields"><legend>${esc(tt('fund_settings'))}</legend><small class="hint">${esc(tt('fund_settings_sub'))}</small>
            ${L.FUND_SOURCES.map((src) => `<label class="field">${esc(tt(src === 'rf' ? 'fund_rf_total' : 'fund_' + src + '_owed'))}<input name="fund_${src}" type="number" min="0" max="999999999" inputmode="numeric" value="${Math.round(L.computeState(g, state.meeting).funds[src].after)}" data-orig="${Math.round(L.computeState(g, state.meeting).funds[src].after)}"></label>`).join('')}
          </fieldset>
          <div class="full"><button class="btn dark">${icon('check')}${esc(tt('save'))}</button></div>
        </form>
      </section>
      <section class="card mt">
        <div class="card-head"><div><h3>${esc(tt('data_title'))}</h3><p class="hint">${esc(hasServer === false ? tt('data_device') : tt('data_server', { db: config.storage === 'json' ? 'JSON' : 'SQLite' }))}</p></div>${icon(hasServer === false ? 'device' : 'cloud')}</div>
        <div class="status-line${syncStatus === 'offline' ? ' off' : ''}"><span class="dotc"></span>${esc(tt('sync_' + syncStatus))}${lastSaved ? ' · ' + esc(lastSaved.toLocaleTimeString(I.locale(state.lang), { hour: '2-digit', minute: '2-digit' })) : ''}</div>
        <div class="btn-row mt"><button class="btn ghost sm" id="csvBtn2">${icon('list')}${esc(tt('download_csv'))}</button><a class="btn ghost sm" href="#/register">${icon('register')}${esc(tt('nav_register'))}</a></div>
      </section>
      <section class="card mt">
        <div class="card-head"><div><h3>${esc(tt('privacy_title'))}</h3></div>${icon('lock')}</div>
        <ul class="privacy">${['privacy_what', 'privacy_where', 'privacy_phone', 'privacy_delete'].map((k) => `<li>${esc(tt(k, { where: tt(hasServer === false ? 'privacy_where_device' : 'privacy_where_server') }))}</li>`).join('')}</ul>
      </section>
      <section class="card mt">
        <div class="card-head"><div><h3>${esc(tt('install_title'))}</h3><p class="hint">${esc(tt('install_sub'))}</p></div>${icon('device')}</div>
        ${isInstalled() ? `<div class="status-line"><span class="dotc"></span>${esc(tt('installed'))}</div>`
          : installPrompt ? `<button class="btn primary" id="installBtn">${icon('device')}${esc(tt('install_btn'))}</button>`
            : `<p class="hint install-how">${esc(tt('install_how'))}</p>`}
      </section>
      <section class="card mt">
        <div class="card-head"><h3>${esc(tt('how_to_speak'))} · ${esc(info.native)}</h3>${icon('mic')}</div>
        <div class="rows">${state.group.members.length ? '' : `<div class="empty">${esc(tt('members_needed'))}</div>`}${I.samples(state.lang, state.group, L.computeState(state.group, state.meeting)).filter(Boolean).map((p) => `<div class="row"><span class="avatar" style="background:var(--accent-soft);color:var(--accent)">${icon('mic')}</span><div class="grow title">${esc(p)}</div><button class="btn ghost sm" data-try="${esc(p)}">${icon('play')}${esc(tt('try_it'))}</button></div>`).join('')}</div>
      </section>
      ${toolsHtml()}
      <section class="card mt">
        <div class="card-head"><div><h3>${esc(tt('start_over'))}</h3><p class="hint">${esc(tt('start_over_sub'))}</p></div><button class="btn danger" id="resetBtn">${icon('trash')}${esc(tt('start_over'))}</button></div>
      </section>`,
      bind(v) {
        v.querySelectorAll('[data-lang]').forEach((b) => { b.onclick = () => { setLang(b.dataset.lang); toast(I.langInfo(b.dataset.lang).native); }; });
        if ($('voiceSelect')) {
          $('voiceSelect').onchange = () => { chooseVoice(state.lang, $('voiceSelect').value); speak(tt('voice_sample'), true); };
          $('voiceListen').onclick = () => speak(tt('voice_sample'), true);
        }
        $('speakSwitch').onclick = () => { state.speak = !state.speak; if (!state.speak) stopVoice(); save(); render(); toast(tt(state.speak ? 'replies_on' : 'replies_off')); };
        $('handsSwitch').onclick = () => {
          handsFree = !handsFree;
          try { localStorage.setItem(HANDS_KEY, handsFree ? 'on' : 'off'); } catch (e) { /* kept for this visit */ }
          if (!handsFree) stopHands();
          render();
        };
        $('confirmSwitch').onclick = () => {
          state.confirm = !state.confirm;
          try { localStorage.setItem(CONFIRM_KEY, state.confirm ? 'on' : 'off'); } catch (e) { /* storage blocked: kept for this visit */ }
          if (!state.confirm && pendingConfirm !== pendingBig) pendingConfirm = null; // a large amount still waits for its yes
          save();
          render();
        };
        if ($('speechCard')) bindSpeechCard(v);
        v.querySelectorAll('#themeSeg [data-t]').forEach((b) => { b.onclick = () => { setTheme(b.dataset.t); render(); }; });
        $('csvBtn2').onclick = downloadCsv;
        if ($('installBtn')) {
          $('installBtn').onclick = async () => {
            const offer = installPrompt;
            installPrompt = null;
            offer.prompt();
            try { await offer.userChoice; } catch (e) { /* closed */ }
            render();
          };
        }
        const testBtn = $('testMic');
        testBtn.onclick = () => listenOnce((text) => {
          const hit = P.findMember(text, state.group.members);
          const m = hit && memberOf(hit.id);
          $('testOut').innerHTML = `<div class="note info">${icon('mic')}<div>${esc(tt('heard', { text }))}</div></div>` +
            (m ? `<div class="note ok">${icon('checkc')}<div>${esc(tt('matched', { m: nm(m) }))}</div></div>`
              : `<div class="note ask">${icon('help')}<div>${esc(tt('no_match'))}</div></div>`);
        }, (on) => { testBtn.classList.toggle('on', on); testBtn.querySelector('svg').style.color = on ? 'var(--money)' : ''; });
        $('groupForm').onsubmit = (e) => {
          e.preventDefault();
          const f = new FormData(e.target);
          // Checked before anything is changed, so a refused save changes nothing at all.
          const today = L.computeState(g, state.meeting).funds;
          const tooLow = L.FUND_SOURCES.find((src) => {
            const raw = f.get('fund_' + src);
            if (src === 'rf' || raw === null || raw === '' || raw === e.target.elements['fund_' + src].dataset.orig) return false;
            return Math.round(Number(raw)) - today[src].in + today[src].repay < 0;
          });
          if (tooLow) { toast(tt('fund_below_today', { src: I.fundName(state.lang, tooLow) })); return; }
          const upi = String(f.get('upi') || '').trim();
          if (upi && !T.validVpa(upi)) { toast(tt('upi_bad')); return; }
          const big = f.get('bigAmount') === '' ? bigLimit(g) : Math.min(10000000, Math.max(0, Math.round(Number(f.get('bigAmount')) || 0)));
          const sensitive = upi !== (g.upi || '') || big !== bigLimit(g);
          if (sensitive && lockRec() && lockRec().hash && Date.now() >= unlockedUntil) { needLock(() => e.target.requestSubmit()); return; }
          if (sensitive) logAct('settings', `UPI ID ${upi ? 'set' : 'cleared'}, large amount ${big}`);
          g.upi = upi;
          g.bigAmount = big;
          g.name = String(f.get('name')).trim() || g.name;
          g.village = String(f.get('village')).trim();
          g.monthlySaving = Math.min(100000, Math.max(1, Math.round(Number(f.get('monthlySaving')) || g.monthlySaving)));
          g.interestRatePct = Math.min(10, Math.max(0, Number(f.get('interestRatePct')) || 0));
          if (FREQS.includes(f.get('meetingFrequency'))) g.meetingFrequency = f.get('meetingFrequency');
          g.loanMultiple = Math.min(20, Math.max(0, Number(f.get('loanMultiple')) || 0));
          if (f.get('loanTerm') !== '') g.loanTerm = L.loanTerm({ loanTerm: f.get('loanTerm') }); // blank keeps the term already set
          // "cash now" includes today's entries, so keep today's movement and correct the opening amount
          const todayNet = L.computeState(g, state.meeting).box - g.openingCash;
          if (f.get('cashNow') !== '') g.openingCash = Math.round(Number(f.get('cashNow')) || 0) - todayNet;
          // Like the cash, what is owed now includes today's payments: keep them and correct what was owed before.
          const bankBefore = g.funds ? g.funds[L.ACCOUNT] : undefined;
          g.funds = Object.fromEntries(L.FUND_SOURCES.map((src) => {
            const raw = f.get('fund_' + src);
            const t = today[src];
            // left as it was shown: keep what was owed, so saving the name never changes a loan
            if (raw === null || raw === '' || raw === e.target.elements['fund_' + src].dataset.orig) return [src, t.before];
            const now = Math.max(0, Math.round(Number(raw) || 0));
            return [src, Math.max(0, src === 'rf' ? now - t.in : now - t.in + t.repay)];
          }));
          // The bank balance, like the cash, includes today's moves: keep them and correct the balance before.
          const bankRaw = f.get('bankNow');
          if (bankRaw === null || bankRaw === e.target.elements.bankNow.dataset.orig) { if (Number.isFinite(bankBefore)) g.funds[L.ACCOUNT] = bankBefore; }
          else if (bankRaw !== '') {
            const b = L.bankState({ funds: {} }, state.meeting.batches); // today's moves alone
            g.funds[L.ACCOUNT] = Math.max(0, Math.round(Number(bankRaw) || 0) - (b.deposit - b.withdraw + b.upi));
          }
          save();
          render();
          toast(tt('saved_toast'));
        };
        v.querySelectorAll('[data-try]').forEach((b) => { b.onclick = () => { pendingPrefill = b.dataset.try; location.hash = '#/meeting'; }; });
        bindTools();
        $('resetBtn').onclick = () => needLock(() => openModal(`
          <div><h3>${esc(tt('start_over_q'))}</h3><p class="hint" style="margin-top:6px">${esc(tt('start_over_sub'))}</p></div>
          <div class="modal-actions"><button class="btn ghost" data-a="no">${esc(tt('cancel'))}</button><button class="btn primary" data-a="yes">${icon('trash')}${esc(tt('start_over'))}</button></div>`, (b) => {
          b.querySelector('[data-a=no]').onclick = closeModal;
          b.querySelector('[data-a=yes]').onclick = () => {
            // A new generation: an old phone's copy can never merge back into it (only Start over and a
            // restore begin one; a new phone's empty ledger keeps none, so it always takes the group's books).
            state = { ...fresh(state.lang), epoch: L.newEpoch() };
            resetPending = true;
            location.hash = '#/home';
            lastTouched = new Set();
            feedSeen = 0;
            closeModal();
            logAct('reset');
            save();
            render();
            toast(tt('start_over_done'));
          };
        }));
      },
    };
  }

  function openLangPicker() {
    openModal(`
      <div><h3>${esc(tt('language'))}</h3><p class="hint" style="margin-top:6px">${esc(tt('language_sub'))}</p></div>
      <div class="tiles two">${I.LANGS.map((l) => `<button class="tile${l.code === state.lang ? ' on' : ''}" data-lang="${l.code}"><span class="tick">${icon('check')}</span><b>${esc(l.native)}</b><small>${esc(l.english)}</small></button>`).join('')}</div>`, (b) => {
      b.querySelectorAll('[data-lang]').forEach((t) => { t.onclick = () => { closeModal(); setLang(t.dataset.lang); toast(I.langInfo(t.dataset.lang).native); }; });
    });
  }

  // Add a member from anywhere: type a name (or several with commas) or say it.
  function openAddMember() {
    openModal(`
      <div><h3>${esc(tt('add_member'))}</h3><p class="hint" style="margin-top:6px">${esc(tt('add_many_hint'))}</p></div>
      <form class="name-row" id="nameForm">
        <input id="nameInput" autocomplete="off" placeholder="${esc(tt('member_name'))}" aria-label="${esc(tt('member_name'))}">
        <button type="button" class="icon-btn mic-mini" id="nameMic" aria-label="${esc(tt('say_name'))}">${icon('mic')}</button>
        <button class="btn primary">${esc(tt('add'))}</button>
      </form>
      <div id="nameHeard" aria-live="polite"></div>`, (b) => {
      const input = b.querySelector('#nameInput');
      input.focus();
      const voice = nameByVoice(input, b.querySelector('#nameMic'), b.querySelector('#nameHeard'));
      b.querySelector('#nameForm').onsubmit = (e) => {
        e.preventDefault();
        if (addMembers(input.value, voice.heard())) { closeModal(); render(); toast(tt('saved_toast')); }
      };
    });
  }

  // ---------- first-run setup: language, group, members ----------
  // A made-up group with six past meetings (sample.js), for trying Baithak in a few seconds.
  // Settings → Start over removes it like any other group.
  function useSample() {
    const { group, history } = window.BaithakSample.buildSample(P, L, { name: tt('sample_name'), today: L.localDate() });
    state.group = group;
    state.history = history;
    state.meeting = L.nextMeeting();
    state.feed = [];
    state.removed = { batches: [], members: [] };
    state.onboarded = true;
    state.setupStep = 0;
    save();
    location.hash = '#/home';
    renderOnboarding();
    render();
    toast(tt('sample_ready'));
  }

  let obDrawn = '';
  let obStepShown = null; // the card rises in when a step opens, not again on every name added
  function renderOnboarding() {
    const ob = $('onboard');
    const shell = $('shell');
    if (state.onboarded || route().page === 'ngo') { ob.hidden = true; ob.innerHTML = ''; obDrawn = ''; obStepShown = null; if (shell) shell.inert = false; return; } // the NGO view needs no group of its own
    ob.hidden = false;
    if (shell) shell.inert = true; // the app behind setup is out of reach of Tab and screen readers until setup ends
    if (pinJoin) { obDrawn = ''; obStepShown = null; renderJoin(ob); return; }
    const step = state.setupStep || 0;
    const g = state.group;
    const dots = `<div class="ob-steps">${[0, 1, 2].map((i) => `<i class="${i === step ? 'on' : i < step ? 'done' : ''}"></i>`).join('')}<span>${esc(tt('step_n', { n: step + 1, t: 3 }))}</span></div>`;
    let body;
    if (step === 0) {
      body = `
        <div class="ob-logo"><span>बै</span></div>
        <h1>${esc(tt('welcome_title'))}</h1>
        <p>${esc(tt('welcome_sub'))}</p>
        <div class="ob-langs">${I.LANGS.map((l) => `<button class="ob-lang${l.code === state.lang ? ' on' : ''}" data-lang="${l.code}"><b>${esc(l.native)}</b><small>${esc(l.english)}</small></button>`).join('')}</div>
        <div class="ob-feats"><span>${icon('mic')}${esc(tt('feat_1'))}</span><span>${icon('shield')}${esc(tt('feat_2'))}</span><span>${icon('sound')}${esc(tt('feat_3'))}</span></div>
        <div class="ob-foot">${dots}
        <div class="ob-actions"><button class="btn primary lg" id="obNext">${esc(tt('next'))} ${icon('arrow')}</button></div></div>
        <div class="ob-sample"><button class="btn glass" id="obSample">${icon('spark')}${esc(tt('try_sample'))}</button><small>${esc(tt('try_sample_sub'))}</small></div>
        <a class="ob-ngo" href="#/ngo">${icon('org')}<span>${esc(tt('ngo_settings_title'))} ${esc(tt('ngo_open'))}</span></a>
        <canvas class="crowd ob-crowd" data-crowd="walk" aria-hidden="true"></canvas>`;
    } else if (step === 1) {
      body = `
        <h1>${esc(tt('setup_group_title'))}</h1>
        <p>${esc(tt('setup_group_sub'))}</p>
        <form class="ob-panel ob-form" id="obGroup">
          <label class="ob-field full">${esc(tt('group_name'))}<input name="name" value="${esc(g.name)}" maxlength="80" required autocomplete="off"></label>
          <label class="ob-field full">${esc(tt('village'))}<input name="village" value="${esc(g.village)}" maxlength="80" autocomplete="off"></label>
          <label class="ob-field">${esc(tt('fixed_saving'))}<input name="monthlySaving" type="number" min="1" max="100000" inputmode="numeric" value="${g.monthlySaving}" required></label>
          <label class="ob-field">${esc(tt('interest_rate'))}<input name="interestRatePct" type="number" min="0" max="10" step="0.5" inputmode="decimal" value="${g.interestRatePct}" required></label>
          <label class="ob-field full">${esc(tt('meets_every'))}<select name="meetingFrequency">${freqOptions(g)}</select></label>
          <label class="ob-field full">${esc(tt('cash_now'))}<input name="openingCash" type="number" min="0" max="999999999" inputmode="numeric" value="${g.openingCash}"></label>
        </form>
        <div class="ob-foot">${dots}
        <div class="ob-actions"><button class="btn glass lg" id="obBack">${icon('left')}<span class="bk">${esc(tt('back'))}</span></button><button class="btn primary lg" id="obNext">${esc(tt('next'))} ${icon('arrow')}</button></div></div>`;
    } else {
      body = `
        <h1>${esc(tt('setup_members_title'))}</h1>
        <p>${esc(tt('setup_members_sub'))}</p>
        <div class="ob-panel">
          <form class="name-row" id="obName">
            <input id="obNameInput" autocomplete="off" placeholder="${esc(tt('member_name'))}" aria-label="${esc(tt('member_name'))}">
            <button type="button" class="icon-btn mic-mini" id="obMic" aria-label="${esc(tt('say_name'))}">${icon('mic')}</button>
            <button class="btn primary">${esc(tt('add'))}</button>
          </form>
          <div id="obHeard" aria-live="polite"></div>
          <p class="ob-tip">${esc(tt('add_many_hint'))}</p>
          <div class="ob-names">${g.members.length ? g.members.map((m) => `<span class="ob-name"><i style="background:${avatarColor(m.id)}">${esc(nm(m)[0])}</i>${esc(nm(m))}<button data-del="${esc(m.id)}" aria-label="${esc(tt('remove_member'))}">×</button></span>`).join('') : `<span class="ob-tip">${esc(tt('no_members_yet'))}</span>`}</div>
        </div>
        <div class="ob-foot">${dots}
        <div class="ob-actions"><button class="btn glass lg" id="obBack">${icon('left')}<span class="bk">${esc(tt('back'))}</span></button><button class="btn primary lg" id="obNext" ${g.members.length ? '' : 'disabled'}>${esc(tt('finish'))} ${icon('arrow')}</button></div></div>`;
    }
    // Drawn again only if something on it changed: a second draw right after opening would replace the
    // button a finger is already on, and would empty a box being typed in.
    const stepKey = step + '/' + state.lang;
    if (body === obDrawn && ob.firstElementChild) return;
    obDrawn = body;
    ob.innerHTML = `<div class="ob-card${stepKey === obStepShown ? ' still' : ''}">${body}</div>`;
    obStepShown = stepKey;
    const go = (n) => { state.setupStep = n; save(); renderOnboarding(); if (window.BaithakCrowd) window.BaithakCrowd.scan(); };
    ob.querySelectorAll('[data-lang]').forEach((b) => { b.onclick = () => { state.lang = b.dataset.lang; loadFonts(state.lang); save(); renderOnboarding(); render(); }; });
    const keepGroup = (form) => {
      const f = new FormData(form);
      g.name = String(f.get('name')).trim();
      g.village = String(f.get('village')).trim();
      g.monthlySaving = Math.min(100000, Math.max(1, Math.round(Number(f.get('monthlySaving')) || 100)));
      g.interestRatePct = Math.min(10, Math.max(0, Number(f.get('interestRatePct')) || 0));
      g.meetingFrequency = FREQS.includes(f.get('meetingFrequency')) ? f.get('meetingFrequency') : 'monthly';
      g.openingCash = Math.min(999999999, Math.max(0, Math.round(Number(f.get('openingCash')) || 0)));
    };
    const back = $('obBack');
    if (back) back.onclick = () => { if (step === 1) keepGroup($('obGroup')); go(step - 1); };
    if (step === 0) {
      $('obNext').onclick = () => go(1);
      $('obSample').onclick = useSample;
    }
    if (step === 1) {
      const form = $('obGroup');
      const next = () => { if (!form.reportValidity()) return; keepGroup(form); go(2); };
      form.onsubmit = (e) => { e.preventDefault(); next(); };
      $('obNext').onclick = next;
    }
    if (step === 2) {
      const input = $('obNameInput');
      input.focus();
      const voice = nameByVoice(input, $('obMic'), $('obHeard'));
      $('obName').onsubmit = (e) => { e.preventDefault(); if (addMembers(input.value, voice.heard())) renderOnboarding(); else input.select(); };
      ob.querySelectorAll('[data-del]').forEach((b) => { b.onclick = () => { removeMember(b.dataset.del); renderOnboarding(); }; });
      $('obNext').onclick = () => { state.onboarded = true; state.setupStep = 0; save(); location.hash = '#/meeting'; render(); };
    }
  }


  function renderJoin(ob) {
    ob.innerHTML = `<div class="ob-card">
        <div class="ob-logo"><span>बै</span></div>
        <h1>${esc(tt('join_title'))}</h1>
        <p>${esc(tt('join_sub'))}</p>
        <div class="ob-langs">${I.LANGS.map((l) => `<button class="ob-lang${l.code === state.lang ? ' on' : ''}" data-lang="${l.code}"><b>${esc(l.native)}</b><small>${esc(l.english)}</small></button>`).join('')}</div>
        <form class="ob-panel pin-form join-form" id="joinForm">
          ${pinJoinMsg ? `<p class="join-msg" role="alert">${esc(tt(pinJoinMsg))}</p>` : ''}
          <label class="ob-field full">${esc(tt('pin_label'))}<input id="joinPin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="64" required></label>
          <label class="check-line"><input type="checkbox" id="joinKeep" checked aria-describedby="joinKeepHint"><span>${esc(tt('pin_remember'))}</span></label><small class="hint" id="joinKeepHint">${esc(tt('pin_shared_hint'))}</small>
          <button type="submit" class="btn primary lg">${icon('lock')}${esc(tt('pin_unlock'))}</button>
        </form>
      </div>`;
    ob.querySelectorAll('[data-lang]').forEach((b) => { b.onclick = () => { state.lang = b.dataset.lang; loadFonts(state.lang); renderJoin(ob); render(); }; });
    const input = $('joinPin');
    const focusSoon = setTimeout(() => input.focus(), 50);
    $('joinForm').onsubmit = (e) => {
      e.preventDefault();
      const pin = input.value.trim();
      if (!pin) return;
      clearTimeout(focusSoon); // a PIN sent within 50 ms of this form appearing must not get its box focused again
      input.blur(); // a focused box counts as typing, and would hold back the ledger that arrives
      setPin(pin, $('joinKeep').checked);
      pinSnoozed = false;
      pinJoinMsg = '';
      try { localStorage.removeItem('baithak.pinQuiet'); } catch (e2) { /* ignore */ }
      setSync('saving');
      const waiting = pinWaiting.splice(0);
      if (waiting.length) waiting.forEach((f) => f()); else syncStart(false);
    };
  }

  // ---------- NGO view: many groups, graded the LokOS way ----------
  // Sample groups (BaithakNgo.demoGroups), this phone's own group, and groups the NGO added.
  // Kept on this device: groups added here and visit notes. Linking group phones to the list is not built yet.
  const NG = window.BaithakNgo;
  const NGO_KEY = 'baithak.ngo';
  // The NGO list is rebuilt field by field, so a damaged or hand-made copy (from storage or a restored
  // backup) cannot break the NGO page: anything of the wrong shape is left out.
  function ngoClean(v) {
    if (!v || typeof v !== 'object') return null;
    const txt = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
    const added = (Array.isArray(v.added) ? v.added : [])
      .filter((a) => a && typeof a === 'object' && /^g[a-z0-9]{1,32}$/.test(a.id) && txt(a.name, 80).trim() && txt(a.village, 80).trim())
      .slice(0, 500)
      .map((a) => ({ id: a.id, name: txt(a.name, 80), village: txt(a.village, 80), leader: txt(a.leader, 80), phone: /^[6-9]\d{9}$/.test(a.phone) ? a.phone : '', createdAt: txt(a.createdAt, 30) }));
    const notes = {};
    const src = v.notes && typeof v.notes === 'object' && !Array.isArray(v.notes) ? v.notes : {};
    for (const id of Object.keys(src).slice(0, 1000)) {
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || !Array.isArray(src[id])) continue;
      const list = src[id].filter((n) => n && typeof n.at === 'string' && typeof n.text === 'string').slice(0, 100).map((n) => ({ at: n.at.slice(0, 30), text: n.text.slice(0, 2000) }));
      if (list.length) notes[id] = list;
    }
    return { added, notes };
  }
  function ngoLoad() {
    try {
      const v = ngoClean(JSON.parse(localStorage.getItem(NGO_KEY)));
      if (v) return v;
    } catch (e) { /* ignore */ }
    return { added: [], notes: {} };
  }
  let ngoStore = ngoLoad();
  function ngoSave() {
    try { localStorage.setItem(NGO_KEY, JSON.stringify(ngoStore)); return true; } catch (e) { return false; }
  }
  let ngoDemo = null;
  const ngoShort = (d) => fmtDate(d, { day: 'numeric', month: 'short' });
  const ngoName = (g) => (g.state.group.names && g.state.group.names[state.lang]) || g.name;
  const ngoBand = (g) => (g.grade.state === 'new' ? 'new' : g.grade.grade.startsWith('A') ? 'A' : g.grade.grade.startsWith('B') ? 'B' : 'C');
  const GRADE_CLS = { 'A+': 'ap', A: 'a', 'B+': 'bp', B: 'b', C: 'c' };
  const ngoGrade = (g, big) => (g.grade.state === 'new'
    ? `<span class="grade g-new${big ? ' big' : ''}">${esc(tt('ngo_new'))}</span>`
    : `<span class="grade g-${GRADE_CLS[g.grade.grade]}${big ? ' big' : ''}" title="${esc(g.grade.pct + '%')}">${esc(g.grade.grade)}</span>`);

  function ngoEnrich(g, today) {
    const { group, meeting, history } = g.state;
    const s = L.computeState(group, meeting.started ? meeting : L.newMeeting(today));
    const last = [meeting.started ? meeting.date : '', history[0] ? history[0].date : ''].filter(Boolean).sort().pop() || '';
    return {
      ...g,
      grade: NG.grade(L, group, meeting, history, today),
      alerts: NG.alerts(L, group, meeting, history, today),
      last,
      fig: { members: group.members.length, savings: Math.round(s.savingsTotal), loans: Math.round(s.loansTotal || 0), cash: Math.round(Math.max(0, s.box)) },
    };
  }
  function ngoList() {
    const today = L.localDate();
    if (!ngoDemo || ngoDemo.day !== today) ngoDemo = { day: today, list: NG.demoGroups(P, L, today) };
    const out = [];
    if (state.group.name && state.group.members.length) {
      out.push({ id: 'mine', name: state.group.name, village: state.group.village, kind: 'mine', state: { group: state.group, meeting: state.meeting, history: state.history } });
    }
    for (const a of ngoStore.added) {
      out.push({ id: a.id, name: a.name, village: a.village, kind: 'added', added: a, state: {
        group: { name: a.name, village: a.village, monthlySaving: 100, interestRatePct: 1, meetingFrequency: 'monthly', openingCash: 0, loanMultiple: 3, members: [] },
        meeting: L.nextMeeting(), history: [] } });
    }
    for (const d of ngoDemo.list) out.push({ ...d, kind: 'sample' });
    return out.map((g) => ngoEnrich(g, today));
  }
  function ngoAlertText(a) {
    const p = a.p;
    switch (a.code) {
      case 'no_meeting': return tt('ngo_a_no_meeting', { d: p.d });
      case 'open_meeting': return tt('ngo_a_open_meeting', { date: ngoShort(p.date) });
      case 'overdue': return tt('ngo_a_overdue', { n: p.n, v: R(p.v) });
      case 'attendance': return tt('ngo_a_attendance', { p: p.p, date: ngoShort(p.date) });
      case 'savings': return tt('ngo_a_savings', { n: p.n, date: ngoShort(p.date) });
      case 'idle': return tt('ngo_a_idle', { v: R(p.v), p: p.p });
      case 'new': return tt('ngo_a_new');
      default: return tt('ngo_a_no_data');
    }
  }
  function ngoLast(g) {
    if (!g.last) return tt('ngo_no_meeting_yet');
    const d = Math.round((Date.parse(L.localDate() + 'T00:00:00Z') - Date.parse(g.last + 'T00:00:00Z')) / 86400000);
    return d <= 0 ? tt('ngo_today') : tt('ngo_days_ago', { n: d });
  }
  const ngoTag = (g) => `<span class="ngo-tag">${esc(tt({ sample: 'ngo_tag_sample', mine: 'ngo_tag_mine', added: 'ngo_tag_added' }[g.kind]))}</span>`;
  // Worst first: urgent alerts, then the lowest score.
  const ngoUrgency = (g) => (g.alerts.some((a) => a.level === 'urgent') ? 0 : g.alerts.some((a) => a.level === 'watch') ? 1 : 2) * 1000 + (g.grade.pct === null ? 500 : g.grade.pct);

  function ngoPage() {
    const list = ngoList();
    const visit = list.filter((g) => g.alerts.some((a) => a.level !== 'info')).sort((a, b) => ngoUrgency(a) - ngoUrgency(b));
    const sum = (f) => list.reduce((n, g) => n + g.fig[f], 0);
    const mix = ['A+', 'A', 'B+', 'B', 'C'].map((k) => ({ k, n: list.filter((g) => g.grade.grade === k).length, cls: GRADE_CLS[k] }));
    mix.push({ k: tt('ngo_new'), n: list.filter((g) => g.grade.state === 'new').length, cls: 'new' });
    const graded = mix.reduce((n, m) => n + m.n, 0) || 1;
    const visitRow = (g) => {
      const shown = g.alerts.filter((a) => a.level !== 'info');
      const top = shown[0];
      return `<a class="ngo-visit-row" href="#/ngo/${encodeURIComponent(g.id)}">
        ${ngoGrade(g)}
        <span class="grow"><span class="title">${esc(ngoName(g))}</span><span class="sub">${esc(g.village)}</span>
          <span class="ngo-alert ${top.level}"><b>${esc(tt(top.level === 'urgent' ? 'ngo_urgent' : 'ngo_watch'))}</b> ${esc(ngoAlertText(top))}${shown.length > 1 ? ` <i>${esc(tt('ngo_more', { n: shown.length - 1 }))}</i>` : ''}</span></span>
        ${icon('arrow')}</a>`;
    };
    const row = (g) => `<a class="ngo-row" href="#/ngo/${encodeURIComponent(g.id)}" data-q="${esc((ngoName(g) + ' ' + g.name + ' ' + g.village).toLowerCase())}" data-band="${ngoBand(g)}">
      <span class="c-name"><span class="title">${esc(ngoName(g))} ${ngoTag(g)}</span><span class="sub">${esc(g.village)}</span></span>
      <span class="c-n" data-l="${esc(tt('ngo_members'))}">${g.fig.members}</span>
      <span class="c-n" data-l="${esc(tt('ngo_savings'))}">${R(g.fig.savings)}</span>
      <span class="c-n" data-l="${esc(tt('ngo_loans_out'))}">${R(g.fig.loans)}</span>
      <span class="c-last" data-l="${esc(tt('ngo_col_last'))}">${esc(ngoLast(g))}</span>
      <span class="c-grade">${ngoGrade(g)}<small>${g.grade.pct === null ? '—' : g.grade.pct + '%'}</small></span>
      <span class="c-meta">${esc(`${g.fig.members} ${tt('ngo_members')} · ${R(g.fig.savings)} · ${ngoLast(g)}`)}</span></a>`;
    const chips = [['all', tt('ngo_filter_all')], ['A', 'A+ · A'], ['B', 'B+ · B'], ['C', 'C'], ['new', tt('ngo_new')]];
    return {
      title: tt('nav_ngo'),
      sub: tt('ngo_sub', { n: list.length }),
      html: `
      <div class="ngo-actions"><button class="btn primary" id="ngoAddBtn">${icon('users')}${esc(tt('ngo_add'))}</button><a class="btn ghost" href="#/ngo/report">${icon('list')}${esc(tt('ngo_report'))}</a></div>
      ${list.some((g) => g.kind === 'sample') ? `<p class="ngo-note">${icon('info')}<span>${esc(tt('ngo_demo_note'))}</span></p>` : ''}
      <section class="card ngo-strip">
        <div><span>${esc(tt('ngo_groups'))}</span><b>${list.length}</b></div>
        <div><span>${esc(tt('ngo_members'))}</span><b>${sum('members')}</b></div>
        <div><span>${esc(tt('ngo_savings'))}</span>${stripB(R(sum('savings')))}</div>
        <div><span>${esc(tt('ngo_loans_out'))}</span>${stripB(R(sum('loans')))}</div>
        <div class="${visit.length ? 'is-bad' : ''}"><span>${esc(tt('ngo_need_visit'))}</span><b>${visit.length}</b></div>
      </section>
      <section class="ngo-cols mt">
        <div class="card ngo-visit">
          <div class="card-head"><h3>${esc(tt('ngo_visit_title'))}</h3><span class="pill">${visit.length}</span></div>
          ${visit.length ? `<div class="ngo-visit-list">${visit.map(visitRow).join('')}</div>` : `<div class="ngo-empty">${icon('checkc')}<span>${esc(tt('ngo_visit_none'))}</span></div>`}
        </div>
        <div class="card ngo-mix">
          <div class="card-head"><h3>${esc(tt('ngo_rep_mix'))}</h3></div>
          <div class="mix-bar" role="img" aria-label="${esc(mix.filter((m) => m.n).map((m) => `${m.k}: ${m.n}`).join(', '))}">${mix.filter((m) => m.n).map((m) => `<i class="g-${m.cls}" style="flex:${m.n / graded}"></i>`).join('')}</div>
          <ul class="mix-list">${mix.map((m) => `<li><span class="grade g-${m.cls}">${esc(m.k)}</span><b>${m.n}</b></li>`).join('')}</ul>
          <p class="hint">${esc(tt('ngo_grade_sub', { from: ngoShort(list[0] ? list[0].grade.from : L.localDate()), to: ngoShort(L.localDate()) }))}</p>
        </div>
      </section>
      <section class="card mt ngo-all">
        <div class="card-head"><h3>${esc(tt('ngo_all'))}</h3><span class="hint" id="ngoCount" aria-live="polite">${esc(tt('ngo_showing', { n: list.length, t: list.length }))}</span></div>
        <div class="ngo-tools">
          <label class="ngo-search">${icon('search')}<input id="ngoQ" type="search" placeholder="${esc(tt('ngo_search'))}" aria-label="${esc(tt('ngo_search'))}" autocomplete="off"></label>
          <div class="ngo-chips" role="group" aria-label="${esc(tt('ngo_col_grade'))}">${chips.map(([k, l], i) => `<button class="chip-btn${i ? '' : ' on'}" data-f="${k}" aria-pressed="${i ? 'false' : 'true'}">${esc(l)}</button>`).join('')}</div>
        </div>
        <div class="ngo-table" role="table">
          <div class="ngo-row head" role="row"><span>${esc(tt('ngo_col_group'))}</span><span class="c-n">${esc(tt('tab_members'))}</span><span class="c-n">${esc(tt('ngo_savings'))}</span><span class="c-n">${esc(tt('ngo_loans_out'))}</span><span class="c-last">${esc(tt('ngo_col_last'))}</span><span class="c-grade">${esc(tt('ngo_col_grade'))}</span></div>
          ${list.slice().sort((a, b) => ngoUrgency(a) - ngoUrgency(b)).map(row).join('')}
        </div>
        <div class="ngo-empty" id="ngoNone" hidden>${icon('search')}<span>${esc(tt('ngo_none_match'))}</span></div>
      </section>`,
      bind() {
        let f = 'all';
        const apply = () => {
          const q = $('ngoQ').value.trim().toLowerCase();
          let n = 0;
          document.querySelectorAll('.ngo-row[data-band]').forEach((r) => {
            const ok = (f === 'all' || r.dataset.band === f) && (!q || r.dataset.q.includes(q));
            r.hidden = !ok;
            if (ok) n++;
          });
          $('ngoCount').textContent = tt('ngo_showing', { n, t: list.length });
          $('ngoNone').hidden = n > 0;
        };
        $('ngoQ').oninput = apply;
        document.querySelectorAll('.ngo-chips [data-f]').forEach((b) => {
          b.onclick = () => {
            f = b.dataset.f;
            document.querySelectorAll('.ngo-chips [data-f]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
            apply();
          };
        });
        $('ngoAddBtn').onclick = ngoAddGroup;
      },
    };
  }

  function ngoGroupPage(id) {
    const back = `<a class="back" href="#/ngo">${icon('left')}${esc(tt('back'))}</a>`;
    const g = ngoList().find((x) => x.id === id);
    if (!g) return { title: tt('nav_ngo'), sub: '', html: `${back}<section class="card"><div class="ngo-empty">${icon('alert')}<span>${esc(tt('ngo_not_found'))}</span></div></section>` };
    const { group, meeting, history } = g.state;
    const gr = g.grade;
    // The same balances as the figures at the top (a meeting not yet closed included), so the rows add up to them.
    const now = L.computeState(group, meeting && meeting.started ? meeting : L.newMeeting(L.localDate()));
    const seen = (x) => {
      const p = x.p;
      if (x.marks === null) return tt('ngo_s_na');
      if (x.key === 'meetings') return tt('ngo_s_meetings', { n: p.n, t: p.t });
      if (x.key === 'attendance') return tt('ngo_s_attendance', { n: p.n, t: p.t });
      if (x.key === 'savings' || x.key === 'interest') return tt('ngo_s_money', { v: R(p.v), t: R(p.t) });
      if (x.key === 'books') return p.open ? tt('ngo_s_books_open', { date: ngoShort(p.date) }) : x.value ? tt('ngo_s_books_ok', { date: ngoShort(p.date) }) : tt('ngo_s_books_late', { date: ngoShort(p.date) });
      if (x.key === 'principal') return tt('ngo_s_principal', { n: p.n, t: p.t });
      return tt('ngo_s_idle', { p: p.pct });
    };
    const measure = (x) => `<div class="m-row${x.marks === null ? ' na' : x.value < 60 ? ' low' : ''}">
      <span class="m-name">${esc(tt('ngo_m_' + x.key))}<small>${esc(seen(x))}</small></span>
      <span class="m-bar" aria-hidden="true"><i style="width:${x.marks === null ? 0 : x.value}%"></i></span>
      <span class="m-marks">${x.marks === null ? '—' : `${x.marks}<small> / ${x.max}</small>`}</span></div>`;
    const recent = history.slice(0, 3);
    const memberRow = (m) => {
      const s = now.rows[m.id];
      const came = recent.filter((h) => { const r = (h.members || []).find((x) => x.id === m.id); return r && r.present; }).length;
      return `<div class="ngo-mrow"><span class="title">${esc(nm(m))}</span><span class="c-n" data-l="${esc(tt('ngo_col_saved'))}">${R(s.savingsAfter)}</span><span class="c-n${s.loanAfter > 0 ? '' : ' dim'}" data-l="${esc(tt('ngo_col_loan'))}">${s.loanAfter > 0 ? R(s.loanAfter) : '—'}</span><span class="c-n" data-l="${esc(tt('ngo_col_came'))}">${recent.length ? `${came}<small> / ${recent.length}</small>` : '—'}</span></div>`;
    };
    const meetingRow = (h) => {
      const n = (h.members && h.members.length) || group.members.length;
      return `<div class="row"><span class="avatar" style="background:var(--bg-2);color:var(--ink-2)">${icon('calendar')}</span><div class="grow"><div class="title">${esc(fmtDate(h.date, { day: 'numeric', month: 'long', year: 'numeric' }))}</div>
        <div class="sub">${esc(tt('ngo_meeting_line', { p: h.totals.present, n, s: R(h.totals.saving), r: R(h.totals.repay), l: R(h.totals.loan) }))}</div></div></div>`;
    };
    const notes = ngoStore.notes[id] || [];
    const added = g.added;
    return {
      title: ngoName(g),
      sub: g.village,
      html: `${back}
      <section class="card ngo-head">
        <div class="ngo-head-main">${ngoGrade(g, true)}<div><h2>${esc(ngoName(g))} ${ngoTag(g)}</h2><p class="hint">${esc(g.village)}</p>
          <p class="ngo-score">${gr.state === 'new' ? esc(tt('ngo_new_note', { n: history.length })) : esc(tt('ngo_score', { p: gr.pct, m: gr.marks, t: gr.max }))}</p></div></div>
        ${g.kind === 'mine' ? `<a class="btn ghost sm" href="#/home">${icon('home')}${esc(tt('ngo_open_app'))}</a>` : ''}
      </section>
      ${g.alerts.length ? `<section class="ngo-alerts mt">${g.alerts.map((a) => `<div class="ngo-alert-card ${a.level}">${icon(a.level === 'info' ? 'info' : 'alert')}<span>${a.level === 'info' ? '' : `<b>${esc(tt(a.level === 'urgent' ? 'ngo_urgent' : 'ngo_watch'))}</b> `}${esc(ngoAlertText(a))}</span></div>`).join('')}</section>` : ''}
      ${added ? `<section class="card mt ngo-join"><div class="card-head"><h3>${esc(tt('ngo_join_title'))}</h3></div>
        <p class="hint">${esc(tt('ngo_join_sub'))}</p></section>` : ''}
      <section class="card ngo-strip mt">
        <div><span>${esc(tt('ngo_members'))}</span><b>${g.fig.members}</b></div>
        <div><span>${esc(tt('ngo_savings'))}</span>${stripB(R(g.fig.savings))}</div>
        <div><span>${esc(tt('ngo_loans_out'))}</span>${stripB(R(g.fig.loans))}</div>
        <div><span>${esc(tt('ngo_cash'))}</span>${stripB(R(g.fig.cash))}</div>
        <div><span>${esc(tt('ngo_col_last'))}</span><b class="sm">${esc(g.last ? ngoShort(g.last) : '—')}</b></div>
      </section>
      ${gr.state === 'graded' ? `<section class="card mt"><div class="card-head"><div><h3>${esc(tt('ngo_grade_title'))}</h3><p class="hint">${esc(tt('ngo_grade_sub', { from: ngoShort(gr.from), to: ngoShort(gr.to) }))}</p></div></div>
        <div class="m-list">${gr.items.map(measure).join('')}</div>
        <p class="ngo-missing">${icon('info')}<span>${esc(tt('ngo_missing', { t: gr.max }))}</span></p></section>` : ''}
      ${group.members.length ? `<section class="ngo-cols mt">
        <div class="card"><div class="card-head"><h3>${esc(tt('ngo_members'))}</h3><span class="pill">${group.members.length}</span></div>
          <div class="ngo-mtable"><div class="ngo-mrow head"><span>${esc(tt('ngo_members'))}</span><span class="c-n">${esc(tt('ngo_col_saved'))}</span><span class="c-n">${esc(tt('ngo_col_loan'))}</span><span class="c-n">${esc(tt('ngo_col_came'))}</span></div>${group.members.map(memberRow).join('')}</div></div>
        <div class="card"><div class="card-head"><h3>${esc(tt('ngo_meetings_title'))}</h3></div>
          ${history.length ? `<div class="rows">${history.slice(0, 6).map(meetingRow).join('')}</div>` : `<div class="ngo-empty">${icon('calendar')}<span>${esc(tt('ngo_a_no_data'))}</span></div>`}</div>
      </section>` : ''}
      <section class="card mt ngo-notes">
        <div class="card-head"><h3>${esc(tt('ngo_notes_title'))}</h3>${icon('note')}</div>
        <form id="ngoNoteForm" novalidate><label class="sr-only" for="ngoNote">${esc(tt('ngo_notes_title'))}</label>
          <textarea id="ngoNote" rows="3" maxlength="2000" placeholder="${esc(tt('ngo_notes_ph'))}"></textarea>
          <p class="field-err" id="ngoNoteErr" role="alert" hidden></p>
          <div class="btn-row"><button class="btn dark sm" type="submit">${icon('check')}${esc(tt('ngo_notes_save'))}</button></div></form>
        ${notes.length ? `<ul class="ngo-note-list">${notes.map((n) => `<li><time>${esc(fmtDate(n.at.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' }))}</time><p>${esc(n.text)}</p></li>`).join('')}</ul>` : `<p class="hint">${esc(tt('ngo_notes_none'))}</p>`}
      </section>`,
      bind() {
        $('ngoNoteForm').onsubmit = (e) => {
          e.preventDefault();
          const text = $('ngoNote').value.trim();
          if (!text) { $('ngoNoteErr').textContent = tt('ngo_notes_empty'); $('ngoNoteErr').hidden = false; $('ngoNote').focus(); return; }
          ngoStore.notes[id] = [{ at: new Date().toISOString(), text }, ...(ngoStore.notes[id] || [])].slice(0, 100);
          if (!ngoSave()) { $('ngoNoteErr').textContent = tt('ngo_save_failed'); $('ngoNoteErr').hidden = false; return; }
          toast(tt('ngo_notes_saved'));
          render();
        };
      },
    };
  }

  function ngoReportRows(list) {
    return list.slice().sort((a, b) => ngoUrgency(a) - ngoUrgency(b)).map((g) => {
      const it = (k) => g.grade.items.find((x) => x.key === k);
      const v = (k) => { const x = it(k); return x && x.value !== null ? x.value : null; };
      const top = g.alerts[0];
      return { g, name: ngoName(g), village: String(g.village || '').split(',')[0], members: g.fig.members, meet: it('meetings') ? `${it('meetings').p.n}/${it('meetings').p.t}` : '—',
        att: v('attendance'), sav: v('savings'), rep: v('principal'), score: g.grade.pct, grade: g.grade.grade || tt('ngo_new'), issue: top ? ngoAlertText(top) : tt('ngo_nothing') };
    });
  }
  function ngoReportPage() {
    const list = ngoList();
    const rows = ngoReportRows(list);
    const pc = (n) => (n === null || n === undefined ? '—' : n + '%');
    const from = list[0] ? list[0].grade.from : L.localDate();
    const mix = ['A+', 'A', 'B+', 'B', 'C'].map((k) => `<li><span class="grade g-${GRADE_CLS[k]}">${k}</span><b>${list.filter((g) => g.grade.grade === k).length}</b></li>`).join('')
      + `<li><span class="grade g-new">${esc(tt('ngo_new'))}</span><b>${list.filter((g) => g.grade.state === 'new').length}</b></li>`;
    return {
      title: tt('ngo_report'),
      sub: tt('ngo_rep_sub', { n: list.length, from: ngoShort(from), to: ngoShort(L.localDate()) }),
      html: `<a class="back bf-noprint" href="#/ngo">${icon('left')}${esc(tt('back'))}</a>
      <div class="ngo-actions bf-noprint"><button class="btn dark" id="ngoPrint">${icon('shield')}${esc(tt('bf_print'))}</button><button class="btn ghost" id="ngoCsv">${icon('list')}${esc(tt('ngo_csv'))}</button></div>
      <section class="card ngo-report">
        <div class="card-head"><div><h2>${esc(tt('ngo_report'))}</h2><p class="hint">${esc(tt('ngo_rep_sub', { n: list.length, from: fmtDate(from, { day: 'numeric', month: 'long', year: 'numeric' }), to: fmtDate(L.localDate(), { day: 'numeric', month: 'long', year: 'numeric' }) }))}</p></div></div>
        <ul class="mix-list">${mix}</ul>
        <div class="rep-scroll"><table class="rep-table">
          <thead><tr><th>${esc(tt('ngo_col_group'))}</th><th class="n">${esc(tt('ngo_members'))}</th><th class="n">${esc(tt('ngo_col_meet3'))}</th><th class="n">${esc(tt('ngo_m_attendance'))}</th><th class="n">${esc(tt('ngo_savings'))}</th><th class="n">${esc(tt('ngo_col_rep'))}</th><th class="n">${esc(tt('ngo_col_score'))}</th><th>${esc(tt('ngo_col_grade'))}</th><th>${esc(tt('ngo_col_issue'))}</th></tr></thead>
          <tbody>${rows.map((r) => `<tr><td><b>${esc(r.name)}</b><small>${esc(r.village)}</small></td><td class="n">${r.members}</td><td class="n">${esc(r.meet)}</td><td class="n">${pc(r.att)}</td><td class="n">${pc(r.sav)}</td><td class="n">${pc(r.rep)}</td><td class="n">${pc(r.score)}</td><td>${ngoGrade(r.g)}</td><td class="issue">${esc(r.issue)}</td></tr>`).join('')}</tbody>
        </table></div>
        <p class="hint rep-foot">${esc(tt('ngo_rep_foot'))}</p>
      </section>`,
      bind() {
        $('ngoPrint').onclick = () => window.print();
        $('ngoCsv').onclick = () => {
          const q = csvCell;
          const head = [tt('ngo_col_group'), tt('ngo_col_village'), tt('ngo_members'), tt('ngo_col_meet3'), tt('ngo_m_attendance') + ' %', tt('ngo_savings') + ' %', tt('ngo_col_rep') + ' %', tt('ngo_col_score') + ' %', tt('ngo_col_grade'), tt('ngo_col_issue')];
          const lines = [head, ...rows.map((r) => [r.name, r.village, r.members, r.meet, r.att, r.sav, r.rep, r.score, r.grade, r.issue])].map((l) => l.map(q).join(','));
          const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `baithak-grading-${L.localDate()}.csv`;
          document.body.append(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        };
      },
    };
  }

  // Adding a group: a name and village, and a code and PIN for its bookkeeper.
  function ngoAddGroup() {
    openModal(`
      <form id="ngoAddForm" novalidate>
        <h3>${esc(tt('ngo_add_title'))}</h3>
        <label class="field">${esc(tt('ngo_f_name'))}<input id="ngoFName" maxlength="80" autocomplete="off" required></label>
        <label class="field">${esc(tt('ngo_f_village'))}<input id="ngoFVillage" maxlength="80" autocomplete="off" required></label>
        <label class="field">${esc(tt('ngo_f_leader'))}<input id="ngoFLeader" maxlength="60" autocomplete="off"></label>
        <label class="field">${esc(tt('ngo_f_phone'))}<input id="ngoFPhone" type="tel" inputmode="numeric" maxlength="14" autocomplete="off"></label>
        <p class="field-err" id="ngoFErr" role="alert" hidden></p>
        <div class="modal-actions"><button type="button" class="btn ghost" data-a="no">${esc(tt('cancel'))}</button><button type="submit" class="btn primary">${esc(tt('ngo_add'))}</button></div>
      </form>`, (b) => {
      b.querySelector('[data-a=no]').onclick = closeModal;
      $('ngoFName').focus();
      $('ngoAddForm').onsubmit = (e) => {
        e.preventDefault();
        const name = $('ngoFName').value.trim().replace(/\s+/g, ' ');
        const village = $('ngoFVillage').value.trim().replace(/\s+/g, ' ');
        const phone = $('ngoFPhone').value.replace(/[\s-]/g, '').replace(/^\+?91/, '');
        const fail = (key, el) => { $('ngoFErr').textContent = tt(key); $('ngoFErr').hidden = false; el.setAttribute('aria-invalid', 'true'); el.focus(); };
        b.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'));
        if (!name) return fail('ngo_err_name', $('ngoFName'));
        if (!village) return fail('ngo_err_village', $('ngoFVillage'));
        if (phone && !/^[6-9]\d{9}$/.test(phone)) return fail('ngo_err_phone', $('ngoFPhone'));
        const same = (a, c) => a.toLowerCase() === c.toLowerCase();
        if (ngoStore.added.some((g) => same(g.name, name) && same(g.village, village))) return fail('ngo_err_dup', $('ngoFName'));
        const pick = (n, set) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => set[x % set.length]).join('');
        // No join code or PIN until linking a group's phone is built: a code that links nothing would mislead.
        const added = { id: 'g' + pick(8, 'abcdefghijkmnpqrstuvwxyz23456789'), name, village, leader: $('ngoFLeader').value.trim(), phone,
          createdAt: new Date().toISOString() };
        ngoStore.added.unshift(added);
        if (!ngoSave()) { ngoStore.added.shift(); $('ngoFErr').textContent = tt('ngo_save_failed'); $('ngoFErr').hidden = false; return; }
        closeModal();
        toast(tt('ngo_added'));
        location.hash = '#/ngo/' + added.id;
      };
    });
  }

  // ---------- safety and records: phone lock, backups, activity log, field-test numbers, voice check ----------
  const saveFile = (name, text, type) => {
    const blob = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const lockRec = () => readJson(LOCK_KEY, null);
  let lockTries = (() => { const r = lockRec(); return r && Number.isInteger(r.tries) ? r.tries : 0; })();
  let lockLastWrong = (() => { const r = lockRec(); return r && Number(r.lastWrong) || 0; })();
  let unlockedUntil = 0; // after a right PIN, sensitive actions need no PIN again for 2 minutes
  const fpSupported = () => Boolean(window.PublicKeyCredential && navigator.credentials && window.isSecureContext);
  async function fingerprintCheck() {
    const rec = lockRec();
    if (!rec || !rec.fp) return false;
    try {
      const got = await navigator.credentials.get({ publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)), timeout: 60000, userVerification: 'required',
        allowCredentials: [{ type: 'public-key', id: Uint8Array.from(atob(rec.fp), (c) => c.charCodeAt(0)) }],
      } });
      return Boolean(got);
    } catch (e) { return false; }
  }
  async function fingerprintAdd() {
    try {
      const cred = await navigator.credentials.create({ publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'Baithak' },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'baithak-phone', displayName: 'Baithak' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }, timeout: 60000,
      } });
      if (!cred) return false;
      let s = '';
      for (const b of new Uint8Array(cred.rawId)) s += String.fromCharCode(b);
      writeJson(LOCK_KEY, { ...lockRec(), fp: btoa(s) });
      return true;
    } catch (e) { return false; }
  }
  // Runs then() once this phone's PIN is given (or at once when no PIN is set, or it was given a moment ago).
  function needLock(then, title) {
    const rec = lockRec();
    if (!rec || !rec.hash || Date.now() < unlockedUntil) { then(); return; }
    pinDialog(title || tt('lock_enter'), then, false);
  }
  function pinDialog(title, then, gate) {
    const rec = lockRec();
    const html = `<form id="lockForm" class="form lock-form"><div class="full"><h3>${esc(title)}</h3></div>
      <label class="field full">${esc(tt('lock_enter'))}<input id="lockPin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" required></label>
      <p class="hint full" id="lockMsg" aria-live="polite"></p>
      <div class="modal-actions full">${gate ? '' : `<button type="button" class="btn ghost" data-a="no">${esc(tt('cancel'))}</button>`}
        ${rec && rec.fp && fpSupported() ? `<button type="button" class="btn ghost" data-a="fp">${icon('lock')}${esc(tt('lock_fp'))}</button>` : ''}
        <button class="btn primary">${icon('check')}${esc(tt('unlock'))}</button></div></form>`;
    const done = () => {
      lockTries = 0;
      writeJson(LOCK_KEY, { ...lockRec(), tries: 0 });
      unlockedUntil = Date.now() + 120000;
      closeModal();
      then();
    };
    openModal(html, (b) => {
      const msg = b.querySelector('#lockMsg');
      if (b.querySelector('[data-a=no]')) b.querySelector('[data-a=no]').onclick = closeModal;
      if (b.querySelector('[data-a=fp]')) b.querySelector('[data-a=fp]').onclick = async () => { if (await fingerprintCheck()) { logAct('unlock', 'fingerprint'); done(); } };
      b.querySelector('#lockForm').onsubmit = async (e) => {
        e.preventDefault();
        const wait = T.lockWait(lockTries, lockLastWrong, Date.now());
        if (wait) { msg.textContent = tt('lock_wait', { s: Math.ceil(wait / 1000) }); return; }
        if (await T.checkPin(b.querySelector('#lockPin').value, lockRec())) { if (gate) logAct('unlock'); done(); return; }
        lockTries += 1;
        lockLastWrong = Date.now();
        writeJson(LOCK_KEY, { ...lockRec(), tries: lockTries, lastWrong: lockLastWrong });
        logAct('pin_wrong');
        const w = T.lockWait(lockTries, lockLastWrong, Date.now());
        msg.textContent = w ? tt('lock_wait', { s: Math.ceil(w / 1000) }) : tt('lock_wrong');
        b.querySelector('#lockPin').value = '';
      };
      setTimeout(() => b.querySelector('#lockPin').focus(), 50);
    });
    if (gate) $('modal').addEventListener('cancel', (e) => e.preventDefault(), { once: true });
  }
  // "Ask for the PIN when the app opens": nothing of the ledger shows until it is given, and the app locks
  // again after five minutes in the background.
  let lockedNow = false;
  let hiddenAt = 0;
  function gateOpen() {
    const rec = lockRec();
    if (!rec || !rec.hash || !rec.onOpen || lockedNow) return;
    lockedNow = true;
    document.body.classList.add('app-locked');
    pinDialog(tt('locked_title'), () => { lockedNow = false; document.body.classList.remove('app-locked'); }, true);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > 300000) { hiddenAt = 0; unlockedUntil = 0; gateOpen(); }
  });
  function setLockPin() {
    openModal(`<form id="newPin" class="form"><div class="full"><h3>${esc(tt(lockRec() && lockRec().hash ? 'lock_change' : 'lock_set'))}</h3></div>
      <label class="field full">${esc(tt('lock_new'))}<input id="pin1" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8" required></label>
      <label class="field full">${esc(tt('lock_again'))}<input id="pin2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8" required></label>
      <p class="hint full" id="pinMsg" aria-live="polite"></p>
      <div class="modal-actions full"><button type="button" class="btn ghost" data-a="no">${esc(tt('cancel'))}</button><button class="btn primary">${icon('check')}${esc(tt('save'))}</button></div></form>`, (b) => {
      b.querySelector('[data-a=no]').onclick = closeModal;
      b.querySelector('#newPin').onsubmit = async (e) => {
        e.preventDefault();
        const p1 = b.querySelector('#pin1').value;
        if (!T.validLockPin(p1)) { b.querySelector('#pinMsg').textContent = tt('lock_new'); return; }
        if (p1 !== b.querySelector('#pin2').value) { b.querySelector('#pinMsg').textContent = tt('lock_mismatch'); return; }
        const h = await T.hashPin(p1);
        const old = lockRec() || {};
        writeJson(LOCK_KEY, { ...h, onOpen: Boolean(old.onOpen), fp: old.fp, tries: 0 });
        logAct('pin_set');
        unlockedUntil = Date.now() + 120000;
        closeModal();
        render();
        toast(tt('saved_toast'));
      };
    });
  }

  // Backups: the whole ledger, sealed with a password if one is given.
  function makeBackup() {
    openModal(`<form id="bkForm" class="form"><div class="full"><h3>${esc(tt('backup_make'))}</h3><p class="hint">${esc(tt('backup_sub'))}</p></div>
      <label class="field full">${esc(tt('backup_pw'))}<input id="bkPw" type="password" autocomplete="new-password"><small class="hint">${esc(tt('backup_pw_hint'))}</small></label>
      <div class="modal-actions full"><button type="button" class="btn ghost" data-a="no">${esc(tt('cancel'))}</button><button class="btn primary">${icon('down')}${esc(tt('backup_make'))}</button></div></form>`, (b) => {
      b.querySelector('[data-a=no]').onclick = closeModal;
      b.querySelector('#bkForm').onsubmit = async (e) => {
        e.preventDefault();
        const pw = b.querySelector('#bkPw').value;
        const { feed: _f, ...book } = clone(state);
        // Groups added to the NGO list and visit notes live only on this phone: the backup carries them too.
        if (ngoStore.added.length || Object.keys(ngoStore.notes).length) book.ngo = clone(ngoStore);
        const file = await T.sealBackup(book, pw || '');
        saveFile(`baithak-backup-${L.localDate()}.json`, file, 'application/json');
        logAct('backup', pw ? 'with password' : 'no password');
        closeModal();
        toast(tt('backup_done'));
      };
    });
  }
  function restoreBackup(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      const text = String(reader.result || '');
      const tryOpen = async (pw) => {
        try { return await T.openBackup(text, pw); } catch (e) { return e.message; }
      };
      let got = await tryOpen('');
      const ask = (msgKey) => openModal(`<form id="rpw" class="form"><div class="full"><h3>${esc(tt('restore_pw'))}</h3></div>
        <label class="field full">${esc(tt('backup_pw'))}<input id="rpwIn" type="password" autocomplete="off" required></label>
        <p class="hint full">${msgKey ? esc(tt(msgKey)) : ''}</p>
        <div class="modal-actions full"><button type="button" class="btn ghost" data-a="no">${esc(tt('cancel'))}</button><button class="btn primary">${esc(tt('unlock'))}</button></div></form>`, (b) => {
        b.querySelector('[data-a=no]').onclick = closeModal;
        b.querySelector('#rpw').onsubmit = async (e) => {
          e.preventDefault();
          const r = await tryOpen(b.querySelector('#rpwIn').value);
          if (typeof r === 'string') { ask(r === 'wrong_password' ? 'restore_wrong' : 'restore_bad'); return; }
          confirmRestore(r);
        };
      });
      if (got === 'needs_password') { ask(''); return; }
      if (typeof got === 'string') { toast(tt('restore_bad')); return; }
      confirmRestore(got);
    };
    reader.readAsText(file);
  }
  function confirmRestore(got) {
    const { ngo, ...book } = clone(got.data) || {};
    const ngoOk = ngoClean(ngo);
    const fixed = repair(book);
    if (!fixed) { closeModal(); toast(tt('restore_bad')); return; }
    openModal(`<div><h3>${esc(tt('restore_q', { date: fmtDate(String(got.made || '').slice(0, 10) || L.localDate()) }))}</h3></div>
      <div class="modal-actions"><button class="btn ghost" data-a="no">${esc(tt('cancel'))}</button><button class="btn primary" data-a="yes">${esc(tt('backup_restore'))}</button></div>`, (b) => {
      b.querySelector('[data-a=no]').onclick = closeModal;
      b.querySelector('[data-a=yes]').onclick = () => {
        // The phone's copy before the restore is kept aside, like any copy that is replaced.
        try { localStorage.setItem('baithak.before-restore', JSON.stringify(state)); } catch (e) { /* no room */ }
        state = { ...fixed, feed: [], lang: state.lang, epoch: L.newEpoch() }; // a new generation: sync cannot bring back what the backup did not have
        if (ngoOk) { ngoStore = ngoOk; ngoSave(); ngoDemo = null; }
        lastTouched = new Set();
        feedSeen = 0;
        logAct('restore', got.sealed ? 'sealed' : 'plain');
        closeModal();
        save();
        render();
        toast(tt('restore_done'));
      };
    });
  }

  // A QR code as an SVG drawing (qrcode-generator, MIT licence). Dark modules on white, with a quiet zone.
  function qrSvg(text) {
    if (!window.qrcode) return '';
    const q = window.qrcode(0, 'M');
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return `<svg class="qr" viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="QR"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#111"/></svg>`;
  }
  function upiDialog(m, amount) {
    const g = state.group;
    if (!T.validVpa(g.upi)) { toast(tt('upi_none')); location.hash = '#/settings'; return; }
    const draw = (v) => {
      const link = T.upiLink({ vpa: g.upi, name: g.name, amount: v, note: `${nm(m)} · ${g.name}` });
      return { link, html: `${qrSvg(link)}<p class="hint upi-id">${esc(g.upi)}${v > 0 ? ' · ' + esc(R(v)) : ''}</p>` };
    };
    let cur = draw(amount);
    openModal(`<div><h3>${esc(tt('upi_title', { m: nm(m) }))}</h3><p class="hint" style="margin-top:6px">${esc(tt('upi_sub'))}</p></div>
      <label class="field">${esc(tt('upi_amount'))}<input id="upiAmt" type="number" min="0" step="1" inputmode="numeric" value="${amount > 0 ? Math.round(amount) : ''}"></label>
      <div class="upi-box" id="upiBox">${cur.html}</div>
      <div class="modal-actions"><a class="btn ghost" id="upiOpen" href="${esc(cur.link)}">${icon('coin')}${esc(tt('upi_open'))}</a>
        <button class="btn whatsapp" id="upiWa">${icon('sms')}${esc(tt('upi_share'))}</button><button class="btn primary" data-a="ok">${esc(tt('done'))}</button></div>`, (b) => {
      b.querySelector('[data-a=ok]').onclick = closeModal;
      b.querySelector('#upiAmt').oninput = () => {
        cur = draw(Math.max(0, Number(b.querySelector('#upiAmt').value) || 0));
        b.querySelector('#upiBox').innerHTML = cur.html;
        b.querySelector('#upiOpen').href = cur.link;
      };
      b.querySelector('#upiWa').onclick = () => {
        const v = Math.max(0, Number(b.querySelector('#upiAmt').value) || 0);
        const msg = tt('upi_msg', { m: nm(m), v: v ? R(v) : '', g: g.name, link: cur.link });
        logAct('upi', `${nm(m)} ${v ? R(v) : ''}`);
        window.open(`https://wa.me/${T.waNumber(m.phone)}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
      };
    });
  }

  // Her statement between two dates: every closed meeting in the range, and today's if it falls in it.
  function statementOf(id, from, to) {
    const s = L.computeState(state.group, state.meeting);
    return T.statement(state.history, id, from, to, L.recordRows, state.meeting.started ? { date: state.meeting.date, row: s.rows[id] } : null);
  }
  function statementHtml(id, from, to) {
    const st = statementOf(id, from, to);
    if (!st.lines.length) return `<div class="empty" style="padding:14px">${esc(tt('statement_empty'))}</div>`;
    const cols = ['saving', 'repay', 'interest', 'loan', 'fine', 'withdraw'].filter((t) => st.totals[t] > 0 || t === 'saving');
    return `<div class="table-wrap"><table class="st-table"><thead><tr><th>${esc(tt('meeting_date'))}</th>${cols.map((t) => `<th>${esc(I.typeWord(state.lang, t))}</th>`).join('')}</tr></thead>
      <tbody>${st.lines.map((l) => `<tr><td>${esc(fmtDate(l.date))}${l.present ? '' : ' ✕'}</td>${cols.map((t) => `<td>${l[t] ? esc(R(l[t])) : '—'}</td>`).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr><th>${esc(tt('st_total'))}</th>${cols.map((t) => `<th>${esc(R(st.totals[t]))}</th>`).join('')}</tr></tfoot></table></div>`;
  }
  function statementCsv(m, from, to) {
    const st = statementOf(m.id, from, to);
    const row = (cells) => cells.map(csvCell).join(',');
    const lines = [row([state.group.name, m.name, from || '', to || '']), row(['Date', 'Present', 'Saving', 'Repayment', 'Interest', 'New loan', 'Fine', 'Savings withdrawn'])];
    for (const l of st.lines) lines.push(row([l.date, l.present ? 'yes' : 'no', l.saving, l.repay, l.interest, l.loan, l.fine, l.withdraw]));
    lines.push(row(['Total', '', st.totals.saving, st.totals.repay, st.totals.interest, st.totals.loan, st.totals.fine, st.totals.withdraw]));
    saveFile(`baithak-${m.name.replace(/[^\w-]+/g, '_')}-${from || 'start'}-${to || L.localDate()}.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  }

  // Who owes: everyone with a loan, the most overdue first, with a WhatsApp reminder shown before it is sent.
  function collectPage() {
    const sched = L.repaySchedule(state.group, state.meeting, state.history);
    const list = T.collectionList(state.group, sched);
    return {
      title: tt('collect_title'),
      sub: tt('collect_sub'),
      html: `<section class="card">${list.length ? `<div class="rows">${list.map((x) => {
        const m = memberOf(x.id);
        return `<div class="row collect-row"><span class="avatar" style="background:${avatarColor(x.id)}">${esc(nm(m)[0])}</span>
          <div class="grow"><a href="#/members/${esc(x.id)}"><b>${esc(nm(m))}</b></a><small class="hint" style="display:block">${esc(tt('collect_owed', { v: R(x.owed) }))}${x.dueNow ? ' · ' + esc(tt('collect_due', { v: R(x.dueNow + x.interestLeft) })) : ''}${x.missed ? ' · ' + esc(tt('collect_missed', { n: x.missed })) : ''}</small></div>
          <div class="btn-row">${T.validVpa(state.group.upi) ? `<button class="btn ghost sm" data-upi="${esc(x.id)}" data-v="${Math.round(x.dueNow + x.interestLeft)}" aria-label="${esc(tt('upi_ask'))}">${icon('coin')}UPI</button>` : ''}
            <button class="btn whatsapp sm" data-remind="${esc(x.id)}">${icon('sms')}${esc(tt('collect_remind'))}</button></div></div>`;
      }).join('')}</div>` : `<div class="empty">${esc(tt('collect_none'))}</div>`}</section>`,
      bind(v) {
        v.querySelectorAll('[data-upi]').forEach((b) => { b.onclick = () => upiDialog(memberOf(b.dataset.upi), Number(b.dataset.v) || 0); });
        v.querySelectorAll('[data-remind]').forEach((b) => {
          b.onclick = () => {
            const x = list.find((y) => y.id === b.dataset.remind);
            const m = memberOf(x.id);
            const msg = tt('collect_msg', { m: nm(m), g: state.group.name, v: R(x.dueNow + x.interestLeft || x.owed), left: R(x.owed) });
            const to = T.waNumber(m.phone);
            openModal(`<div><h3>${esc(tt('collect_preview'))}</h3><p class="hint" style="margin-top:6px">${to ? esc('+' + to) : esc(tt('collect_nophone'))}</p></div>
              <div class="receipt"><div class="line"><span>${esc(msg)}</span></div></div>
              <div class="modal-actions"><button class="btn ghost" data-a="no">${esc(tt('cancel'))}</button><button class="btn whatsapp" data-a="yes">${icon('sms')}${esc(tt('send'))}</button></div>`, (bb) => {
              bb.querySelector('[data-a=no]').onclick = closeModal;
              bb.querySelector('[data-a=yes]').onclick = () => {
                logAct('reminder', nm(m));
                closeModal();
                window.open(`https://wa.me/${to}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
              };
            });
          };
        });
      },
    };
  }

  // Voice check: sentences from this group's own members are read aloud one by one. Each is scored on what the
  // phone heard (words heard wrong) and on what the ledger would have done. Nothing is recorded.
  let vc = null; // { cards, i, results, label }
  function voiceCards() {
    const live = L.computeState(state.group, state.meeting);
    const cards = I.samples(state.lang, state.group, live).filter(Boolean).filter((t) => P.parse(t, state.group.members).entries.length || P.parse(t, state.group.members).attendance.length);
    const ms = state.group.members.slice(0, 6);
    const more = ms.map((m, k) => `${nm(m)} ${[100, 250, 500, 1500, 2000, 60][k]} ${I.typeWord(state.lang, ['saving', 'repay', 'saving', 'loan', 'repay', 'interest'][k])}`);
    return [...new Set([...cards, ...more])].slice(0, 10);
  }
  function voiceCheckPage() {
    const parse = (t) => P.parse(t, state.group.members);
    const norm = T.soundWords(P);
    const past = readJson(VC_KEY, []);
    let body;
    if (!state.group.members.length) body = `<div class="empty">${esc(tt('members_needed'))}</div>`;
    else if (!vc) {
      body = `<p class="hint">${esc(tt('vc_sub'))}</p>
        <label class="field mt">${esc(tt('vc_label'))}<input id="vcLabel" maxlength="60" autocomplete="off"></label>
        <div class="btn-row mt"><button class="btn primary" id="vcStart" ${SR ? '' : 'disabled'}>${icon('mic')}${esc(tt('vc_start'))}</button></div>
        ${SR ? '' : `<p class="hint mt">${esc(tt('mic_unsupported'))}</p>`}`;
    } else if (vc.i < vc.cards.length) {
      const last = vc.results[vc.results.length - 1];
      body = `<p class="hint">${esc(tt('vc_card', { n: vc.i + 1, total: vc.cards.length }))}</p>
        <p class="vc-read">${esc(tt('vc_read'))}</p><div class="vc-card" lang="${esc(state.lang)}">${esc(vc.cards[vc.i])}</div>
        <div class="btn-row mt"><button class="btn primary" id="vcMic">${icon('mic')}${esc(tt('tap_speak'))}</button><button class="btn ghost" id="vcSkip">${esc(tt('vc_next'))}</button></div>
        <div id="vcOut" class="test-out mt" aria-live="polite">${last && last.i === vc.i - 1 ? '' : ''}</div>`;
    } else {
      const sum = T.voiceSummary(vc.results);
      body = `<h3>${esc(tt('vc_done'))}</h3><p class="vc-sum">${esc(tt('vc_result', { right: sum.right, cards: sum.cards, wer: sum.wer === null ? '—' : sum.wer }))}</p>
        <div class="rows mt">${vc.results.map((r) => `<div class="row"><div class="grow"><b>${esc(r.card)}</b><small class="hint" style="display:block">${esc(r.silent ? tt('vc_silent') : tt('heard', { text: r.heard }))}</small></div><span class="pill ${r.right ? 'yes' : 'no'}">${esc(tt(r.right ? 'vc_right' : 'vc_wrong'))}</span></div>`).join('')}</div>
        <div class="btn-row mt"><button class="btn primary" id="vcAgain">${icon('mic')}${esc(tt('vc_again'))}</button></div>`;
    }
    const hist = past.slice(-20).reverse();
    return {
      title: tt('vc_title'),
      sub: I.langInfo(state.lang).native,
      html: `<section class="card">${body}</section>
        ${hist.length ? `<section class="card mt"><div class="card-head"><h3>${esc(tt('vc_history'))}</h3><button class="btn ghost sm" id="vcCsv">${icon('down')}${esc(tt('statement_csv'))}</button></div>
          <div class="rows">${hist.map((h) => `<div class="row"><div class="grow"><b>${esc(fmtDate(h.date))} · ${esc(h.lang)}${h.label ? ' · ' + esc(h.label) : ''}</b><small class="hint" style="display:block">${esc(tt('vc_result', { right: h.right, cards: h.cards, wer: h.wer === null ? '—' : h.wer }))}</small></div></div>`).join('')}</div></section>` : ''}`,
      bind() {
        if ($('vcStart')) $('vcStart').onclick = () => { vc = { cards: voiceCards(), i: 0, results: [], label: $('vcLabel').value.trim().slice(0, 60) }; render(); };
        if ($('vcAgain')) $('vcAgain').onclick = () => { vc = null; render(); };
        const next = (heard) => {
          const r = T.scoreCard(vc.cards[vc.i], heard, parse, norm);
          vc.results.push(r);
          vc.i += 1;
          if (vc.i >= vc.cards.length) {
            const sum = T.voiceSummary(vc.results);
            writeJson(VC_KEY, [...past, { date: L.localDate(), lang: state.lang, label: vc.label, ...sum,
              cardsDetail: vc.results.map((x) => ({ card: x.card, heard: x.heard, errors: x.errors, words: x.words, right: x.right })) }].slice(-200));
          }
          render();
        };
        if ($('vcSkip')) $('vcSkip').onclick = () => next('');
        if ($('vcMic')) {
          const btn = $('vcMic');
          btn.onclick = () => listenOnce((text) => next(text), (on) => btn.classList.toggle('on', on));
        }
        if ($('vcCsv')) {
          $('vcCsv').onclick = () => {
            const rows = [['date', 'language', 'speaker', 'card', 'heard', 'word_errors', 'words', 'ledger_right']];
            for (const h of past) for (const c of h.cardsDetail || []) rows.push([h.date, h.lang, h.label || '', c.card, c.heard, c.errors, c.words, c.right ? 'yes' : 'no']);
            saveFile(`baithak-voice-check-${L.localDate()}.csv`, '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
            logAct('export', 'voice check');
          };
        }
      },
    };
  }

  // Settings: the phone lock, backups, the activity log, field-test numbers and what is kept on this phone.
  function toolsHtml() {
    const rec = lockRec();
    const has = Boolean(rec && rec.hash);
    const log = readJson(LOG_KEY, []);
    const pil = T.pilotSummary(readJson(PILOT_KEY, []));
    const checks = readJson(VC_KEY, []).reduce((n, h) => n + (h.cards || 0), 0);
    const pct = (v) => (v === null ? '—' : v + '%');
    return `
      <section class="g2 mt">
        <div class="card">
          <div class="card-head"><div><h3>${esc(tt('lock_title'))}</h3><p class="hint">${esc(tt('lock_sub'))}</p></div></div>
          <div class="btn-row"><button class="btn ghost sm" id="lockSet">${esc(tt(has ? 'lock_change' : 'lock_set'))}</button>
            ${has ? `<button class="btn ghost sm" id="lockOff">${esc(tt('lock_remove'))}</button>` : ''}
            ${has && fpSupported() ? `<button class="btn ghost sm" id="lockFp">${esc(tt('lock_fp_add'))}</button>` : ''}</div>
          ${has ? `<div class="switch-row mt"><span><span style="font-weight:600">${esc(tt('lock_on_open'))}</span><small class="hint" style="display:block">${esc(tt('lock_on_open_sub'))}</small></span><button class="switch" id="lockOpenSwitch" role="switch" aria-checked="${Boolean(rec.onOpen)}" aria-label="${esc(tt('lock_on_open'))}"></button></div>` : ''}
        </div>
        <div class="card">
          <div class="card-head"><div><h3>${esc(tt('backup_title'))}</h3><p class="hint">${esc(tt('backup_sub'))}</p></div></div>
          <div class="btn-row"><button class="btn ghost sm" id="bkMake">${icon('down')}${esc(tt('backup_make'))}</button>
            <label class="btn ghost sm file-btn">${esc(tt('backup_restore'))}<input type="file" id="bkFile" accept=".json,application/json" hidden></label></div>
        </div>
      </section>
      <section class="g2 mt">
        <div class="card">
          <div class="card-head"><div><h3>${esc(tt('pilot_title'))}</h3><p class="hint">${esc(tt('pilot_sub'))}</p></div></div>
          <div class="kv"><span>${esc(tt('pilot_entries'))}</span><b>${pil.entries}</b></div>
          <div class="kv"><span>${esc(tt('pilot_time'))}</span><b>${pil.medianMs === null ? '—' : esc(tt('seconds', { n: (pil.medianMs / 1000).toFixed(1) }))}</b></div>
          <div class="kv"><span>${esc(tt('pilot_asked'))}</span><b>${pct(pil.askedPct)}</b></div>
          <div class="kv"><span>${esc(tt('pilot_corrected'))}</span><b>${pct(pil.correctedPct)}</b></div>
          <div class="btn-row mt"><a class="btn primary sm" href="#/voicecheck">${icon('mic')}${esc(tt('vc_title'))}</a><button class="btn ghost sm" id="pilotCsv">${icon('down')}${esc(tt('statement_csv'))}</button><button class="btn ghost sm" id="pilotClear">${esc(tt('pilot_clear'))}</button></div>
        </div>
        <div class="card">
          <div class="card-head"><div><h3>${esc(tt('activity_title'))}</h3><p class="hint">${esc(tt('activity_sub'))}</p></div></div>
          ${log.length ? `<div class="rows act-list">${log.slice(-12).reverse().map((a) => `<div class="kv"><span>${esc(tt('act_' + a.kind) === 'act_' + a.kind ? a.kind : tt('act_' + a.kind))}${a.detail ? ' · ' + esc(a.detail) : ''}</span><small>${esc(new Date(a.at).toLocaleString(I.locale(state.lang), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</small></div>`).join('')}</div>
            <div class="btn-row mt"><button class="btn ghost sm" id="actCsv">${icon('down')}${esc(tt('statement_csv'))}</button></div>` : `<div class="empty" style="padding:14px">${esc(tt('activity_none'))}</div>`}
        </div>
      </section>
      <p class="hint mt data-counts">${esc(tt('data_counts', { members: state.group.members.length, meetings: state.history.length, log: log.length, pilot: readJson(PILOT_KEY, []).length, checks }))}</p>`;
  }
  function bindTools() {
    $('lockSet').onclick = () => needLock(setLockPin);
    if ($('lockOff')) $('lockOff').onclick = () => needLock(() => { writeJson(LOCK_KEY, null); try { localStorage.removeItem(LOCK_KEY); } catch (e) { /* ignore */ } logAct('pin_removed'); render(); });
    if ($('lockFp')) $('lockFp').onclick = () => needLock(async () => { const ok = await fingerprintAdd(); toast(tt(ok ? 'lock_fp_added' : 'lock_fp_failed')); if (ok) logAct('settings', 'fingerprint'); });
    if ($('lockOpenSwitch')) {
      $('lockOpenSwitch').onclick = () => needLock(() => {
        const r = lockRec();
        writeJson(LOCK_KEY, { ...r, onOpen: !r.onOpen });
        logAct('settings', `lock on open: ${!r.onOpen ? 'on' : 'off'}`);
        render();
      });
    }
    $('bkMake').onclick = () => needLock(makeBackup);
    $('bkFile').onchange = (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (f) needLock(() => restoreBackup(f));
    };
    $('pilotCsv').onclick = () => { saveFile(`baithak-field-numbers-${L.localDate()}.csv`, T.pilotCsv(readJson(PILOT_KEY, [])), 'text/csv;charset=utf-8'); logAct('export', 'field numbers'); };
    $('pilotClear').onclick = () => { writeJson(PILOT_KEY, []); render(); };
    if ($('actCsv')) {
      $('actCsv').onclick = () => {
        const rows = [['time', 'what', 'detail'], ...readJson(LOG_KEY, []).map((a) => [a.at, a.kind, a.detail || ''])];
        saveFile(`baithak-activity-${L.localDate()}.csv`, '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
      };
    }
  }

  // ---------- shell and router ----------
  const NAV = [['home', 'home', 'nav_home'], ['meeting', 'mic', 'nav_meeting'], ['register', 'register', 'nav_register'],
    ['members', 'users', 'nav_members'], ['reports', 'chart', 'nav_reports'], ['ngo', 'org', 'nav_ngo'], ['settings', 'settings', 'nav_settings']];
  const TABS = ['home', 'register', 'meeting', 'members', 'reports']; // phone tab bar; settings sits in the top bar
  function route() {
    const [page, id] = location.hash.replace(/^#\/?/, '').split('/');
    return { page: page || 'home', id };
  }
  let lastRouteKey = '';
  let lastNav = '';
  function renderShell(page) {
    const nav = page === 'meetings' || page === 'bankfile' || page === 'lokos' ? 'reports' : page === 'collect' ? 'members' : page === 'voicecheck' ? 'settings' : page;
    document.documentElement.lang = state.lang;
    $('brandTag').textContent = tt('tagline');
    $('skipLink').textContent = tt('skip_main');
    const liveCount = state.meeting.batches.length;
    // The icon of the page just opened draws itself in once; later re-renders of the same page leave it still.
    const on = (key) => (nav === key ? (nav !== lastNav ? ' active pop' : ' active') : '');
    // Desktop labels roll up to a second copy on hover (Skiper UI "Text roll navigation", skiper58). The whole word
    // rolls, not letter by letter, so Indic letters that join stay joined.
    const roll = (text) => `<span class="roll-txt"><span>${text}</span><span aria-hidden="true">${text}</span></span>`;
    $('sideNav').innerHTML = NAV.map(([key, ic, label]) => `<a class="nav-item${on(key)}" href="#/${key}">${drawIcon(ic)}${roll(esc(tt(label)))}${key === 'meeting' && liveCount ? `<span class="badge">${liveCount}</span>` : ''}</a>`).join('');
    $('tabBar').innerHTML = TABS.map((t) => NAV.find((n) => n[0] === t)).map(([key, ic, label]) => key === 'meeting'
      ? `<a class="tab center${on(key)}" href="#/meeting" data-center="1"><span class="bubble-mic">${drawIcon('mic')}</span><span>${esc(tt(label))}</span></a>`
      : `<a class="tab${on(key)}" href="#/${key}" aria-label="${esc(tt(label))}">${drawIcon(ic)}<span>${esc(tt(I.STRINGS['tab_' + key] ? 'tab_' + key : label))}</span></a>`).join('');
    lastNav = nav;
    $('tabBar').querySelector('[data-center]').onclick = (e) => { if (route().page === 'meeting') { e.preventDefault(); toggleMic(); } };
    const g = state.group;
    $('sideGroup').hidden = !g.name;
    $('sideGroup').innerHTML = `<b>${esc(g.name)}</b><span>${esc(g.village)}</span><div class="avatars">${g.members.slice(0, 6).map((m) => `<i style="background:${avatarColor(m.id)}">${esc(nm(m)[0])}</i>`).join('')}${g.members.length > 6 ? `<i style="background:var(--ink);color:var(--bg)">+${g.members.length - 6}</i>` : ''}</div>`;
    $('langBtn').innerHTML = `${icon('globe')}<span class="lbl">${esc(I.langInfo(state.lang).native)}</span>`;
    $('speakBtn').innerHTML = speakerIcon();
    $('speakBtn').setAttribute('aria-pressed', String(state.speak));
    $('speakBtn').setAttribute('aria-label', tt('speak_replies'));
    $('langBtn').setAttribute('aria-label', tt('language'));
    $('fab').setAttribute('aria-label', tt('tap_speak'));
    $('speakBtn').dataset.tip = tt(state.speak ? 'replies_on' : 'replies_off');
    const dark = document.documentElement.dataset.theme === 'dark';
    $('themeBtn').innerHTML = icon(dark ? 'sun' : 'moon');
    $('themeBtn').setAttribute('aria-label', tt(dark ? 'theme_light' : 'theme_dark'));
    $('themeBtn').dataset.tip = tt(dark ? 'theme_light' : 'theme_dark');
    $('settingsBtn').innerHTML = icon('settings');
    $('settingsBtn').setAttribute('aria-label', tt('nav_settings'));
    $('settingsBtn').dataset.tip = tt('nav_settings');
    $('settingsBtn').classList.toggle('on', nav === 'settings');
    // Field workers use phones too: the NGO view gets its own button there, not only a way in through Settings.
    $('ngoBtn').innerHTML = icon('org');
    $('ngoBtn').setAttribute('aria-label', tt('nav_ngo'));
    $('ngoBtn').dataset.tip = tt('nav_ngo');
    $('ngoBtn').classList.toggle('on', nav === 'ngo');
    paintSync();
    $('fab').innerHTML = icon('mic');
    $('fab').hidden = page === 'meeting';
  }

  function render() {
    if (notesFlush) notesFlush();
    // A button with focus that is drawn again (after a dialog's Save, a tap that redraws the page) gets
    // the focus back, so a keyboard or screen-reader user is not thrown to the top of the page.
    const had = document.activeElement;
    const keyOf = (el) => {
      if (!el || el === document.body || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return '';
      if (el.id) return '#' + CSS.escape(el.id);
      const k = ['tick', 'a', 'cmd', 'pick', 'member'].find((x) => el.dataset && el.dataset[x]); // a register cell has no id
      return k ? `[data-${k}="${CSS.escape(el.dataset[k])}"]` : '';
    };
    const hadKey = keyOf(had);
    // a register cell that becomes a tick is no longer a button: focus goes on down the list to the next one
    const ticks = had && had.matches && had.matches('.cell-btn') ? [...document.querySelectorAll('.cell-btn')] : [];
    const nextKey = ticks.length ? keyOf(ticks[ticks.indexOf(had) + 1]) : '';
    const { page, id } = route();
    renderShell(page);
    const view = $('view');
    const dec = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
    const builder = { home: homePage, meeting: meetingPage, register: registerPage, members: id ? () => memberPage(id) : membersPage,
      meetings: id ? () => meetingRecordPage(dec(id)) : reportsPage, reports: reportsPage, settings: settingsPage, bankfile: bankFilePage, lokos: () => lokosPage(dec(id || '')),
      ngo: id === 'report' ? ngoReportPage : id ? () => ngoGroupPage(dec(id)) : ngoPage, collect: collectPage, voicecheck: voiceCheckPage }[page] || homePage;
    chartId = 0;
    chartSlots.length = 0;
    const pageData = builder();
    const key = page + '/' + (id || '');
    const entering = key !== lastRouteKey;
    view.classList.remove('enter');
    view.innerHTML = pageData.html;
    if (entering) {
      // The first page after the app opens is shown at once; moving between pages gets a short rise.
      if (lastRouteKey) {
        void view.offsetWidth;
        view.classList.add('enter');
      }
      window.scrollTo(0, 0);
      lastRouteKey = key;
    }
    const boot = $('boot');
    if (boot) boot.remove();
    $('pageTitle').textContent = pageData.title;
    fitTitle();
    $('pageSub').textContent = pageData.sub || '';
    document.title = `${pageData.title} · Baithak`;
    if (pageData.bind) pageData.bind(view);
    view.querySelectorAll('.trail').forEach((t) => { t.scrollLeft = t.scrollWidth; }); // a member's savings strip opens at the latest meeting, like the register
    drawCharts(view);
    animateCounts(view, entering);
    if (srPending && $('srSay')) {
      srPending = false;
      const last = [...document.querySelectorAll('#feed .msg.app .bubble')].pop();
      if (last) {
        const copy = last.cloneNode(true);
        copy.querySelectorAll('button, .sr-skip').forEach((b) => b.remove());
        copy.querySelectorAll('*').forEach((el) => el.after(' ')); // "₹100" and "Heard …" are separate lines on screen
        const said = copy.textContent.replace(/\s+/g, ' ').trim();
        $('srSay').textContent = '';
        if (said) setTimeout(() => { $('srSay').textContent = said; }, 60);
      }
    }
    if (hadKey && !entering && (document.activeElement === document.body || !document.activeElement) && !$('modal').open) {
      const back = document.querySelector('.main ' + hadKey) || (nextKey && document.querySelector('.main ' + nextKey)) || document.querySelector(hadKey);
      if (back) back.focus({ preventScroll: true });
    }
    feedSeen = state.feed.length;
    renderOnboarding();
    if (window.BaithakCrowd) window.BaithakCrowd.scan();
  }

  // Fonts: the Latin and Devanagari faces, and the faces of the chosen language's script, asked for
  // without holding up the first paint (until they arrive the phone's own fonts are used). The
  // service worker keeps them, so later visits have them at once.
  // The fonts are served by Baithak itself (public/fonts), so no visitor's address goes to Google.
  // Anek and Hind (Latin, Devanagari), plus each script's own Anek and Hind for the other languages.
  const FONT_FAMILIES = { base: ['base'], hi: ['deva'], mr: ['deva'], bn: ['bn'], ta: ['ta'], te: ['te'], kn: ['kn'] };
  // index.html already links some of them, so they are not asked for twice.
  const fontsAsked = new Set([...document.querySelectorAll('link[href^="fonts/"]')].map((l) => l.getAttribute('href').slice(6, -4)));
  function loadFonts(lang) {
    if (typeof warmFonts === 'function') setTimeout(() => warmFonts(lang), 2000);
    const families = [...FONT_FAMILIES.base, ...(FONT_FAMILIES[lang] || [])].filter((f) => !fontsAsked.has(f));
    if (!families.length) return;
    for (const f of families) {
      fontsAsked.add(f);
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `fonts/${f}.css`;
      document.head.append(link);
    }
  }
  loadFonts(state.lang);
  // The service worker keeps a font file only once a page has used it, so a heavier weight first needed
  // with no internet would fall back to the phone's own font. While online and idle, the language's few
  // font files (about 250 KB) are fetched once, and the service worker keeps them.
  const fontsWarmed = new Set();
  function warmFonts(lang) {
    if (!navigator.onLine || !navigator.serviceWorker || !navigator.serviceWorker.controller) return;
    for (const f of [...FONT_FAMILIES.base, ...(FONT_FAMILIES[lang] || [])]) {
      if (fontsWarmed.has(f)) continue;
      fontsWarmed.add(f);
      fetch(`fonts/${f}.css`).then((r) => r.text()).then(async (css) => {
        for (const m of css.matchAll(/url\(([^)]+\.woff2)\)/g)) await fetch('fonts/' + m[1].replace(/^['"]|['"]$/g, '')).catch(() => {});
      }).catch(() => { fontsWarmed.delete(f); });
    }
  }
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 3000));
  setTimeout(() => idle(() => warmFonts(state.lang)), 4000);

  // A new version of the app was saved by the service worker in the background: it is opened when
  // nothing is being said, typed or read out, at most once a minute.
  let updateReady = false;
  function applyUpdate() {
    if (!updateReady || isBusy() || notesFlush || orbMode === 'speaking') return;
    // A sentence or a cash count typed but not yet sent is not thrown away by the reload: it waits.
    if (['composerInput', 'countIn'].some((id) => $(id) && String($(id).value || '').trim())) return;
    let last = 0;
    try { last = Number(sessionStorage.getItem('baithak.updatedAt')) || 0; } catch (e) { /* ignore */ }
    if (Date.now() - last < 60000) return; // stays ready: the 10-second timer tries again after the minute
    updateReady = false;
    try { sessionStorage.setItem('baithak.updatedAt', String(Date.now())); } catch (e) { /* ignore */ }
    location.reload();
  }

  // ---------- global controls ----------
  $('langBtn').onclick = openLangPicker;
  $('speakBtn').onclick = () => { state.speak = !state.speak; if (!state.speak) stopVoice(); save(); render(); toast(tt(state.speak ? 'replies_on' : 'replies_off')); };
  // Theme switch spreads out as a circle from the button (Skiper UI "Theme toggle btn", skiper26), using the
  // browser's View Transitions. Browsers without them, and reduced motion, just switch.
  $('themeBtn').onclick = () => {
    const apply = () => { setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); render(); };
    if (!document.startViewTransition || reduceMotion) return apply();
    const r = $('themeBtn').getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.startViewTransition(apply).ready.then(() => {
      document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
        { duration: 560, easing: 'cubic-bezier(.2, .8, .2, 1)', pseudoElement: '::view-transition-new(root)' });
    }).catch(() => {});
  };
  $('fab').onclick = toggleMic;
  window.addEventListener('hashchange', () => { if (route().page !== 'members') lastTouched = new Set(); render(); });
  // Chrome leaves a focused box's caret where the box was when an animation moved it (a card rising in), so the
  // caret sits below the text until a key is pressed. When an animation ends around the focused box, the caret
  // is drawn again in place; nothing else about the box changes.
  let composing = false; // a word half-typed on an Indic keyboard must not be touched
  document.addEventListener('compositionstart', () => { composing = true; }, true);
  document.addEventListener('compositionend', () => { composing = false; }, true);
  document.addEventListener('animationend', (e) => {
    if (composing) return;
    const a = document.activeElement;
    const typed = a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(text|search|tel|email|url|password)$/.test(a.type)));
    if (!typed || !(e.target instanceof Element) || !e.target.contains(a)) return;
    const { value, selectionStart: from, selectionEnd: to, selectionDirection: dir } = a;
    a.value = value + ' ';
    a.value = value;
    try { a.setSelectionRange(from, to, dir); } catch (err) { /* nothing to restore */ }
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && e.ctrlKey && state.onboarded) {
      e.preventDefault();
      if (e.repeat || $('modal').open) return; // held down, or a dialog is open
      toggleMic();
    }
  });

  if (!location.hash) location.replace('#/home');
  gateOpen(); // a phone set to ask for its PIN shows nothing of the ledger until it is given
  if (loaded) {
    render();
    syncStart(true);
  } else {
    // A new phone: wait a moment for the server, so a group set up on another device opens straight away.
    Promise.race([syncStart(false), new Promise((r) => setTimeout(r, 1500))]).then(() => render());
  }
  setInterval(() => { poll(); applyUpdate(); }, 10000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (notesFlush) notesFlush(); } else poll(); });
  window.addEventListener('pagehide', () => { if (notesFlush) notesFlush(); });
  let chartTimer;
  window.addEventListener('resize', () => { clearTimeout(chartTimer); chartTimer = setTimeout(() => { drawCharts($('view')); fitTitle(); }, 150); });
  window.addEventListener('online', poll);
  if (document.fonts) document.fonts.addEventListener('loadingdone', fitTitle); // a script's font arrives after the first fit
  window.addEventListener('storage', (e) => { if (e.key === STORE_KEY) setTimeout(poll, 100); });
  $('modal').addEventListener('close', () => { if (pendingRemote) setTimeout(poll, 200); });

  // Installable app: a service worker keeps a copy of the app so it opens without internet.
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => { /* still works as a web page */ }); });
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'baithak-updated') { updateReady = true; setTimeout(applyUpdate, 1500); }
    });
  }
  window.addEventListener('beforeinstallprompt', (e) => { installPrompt = e; if (route().page === 'settings') render(); });
  window.addEventListener('appinstalled', () => { installPrompt = null; toast(tt('installed')); if (route().page === 'settings') render(); });
})();
