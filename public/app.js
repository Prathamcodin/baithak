// Baithak app: router, pages, voice engine and state.
(function () {
  'use strict';
  const P = window.BaithakParser;
  const L = window.BaithakLedger;
  const I = window.BaithakI18n;
  const STORE_KEY = 'baithak.v5';
  const OLD_KEYS = ['baithak.v4'];
  const SYNC_KEY = 'baithak.sync';
  const $ = (id) => document.getElementById(id);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const R = I.rupees;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- icons ----------
  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M19 11a7 7 0 0 1-14 0M12 18v3"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/>',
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
    note: '<path d="M5 3h10l4 4v14H5Z"/><path d="M15 3v4h4M8.5 12h7M8.5 16h5"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    register: '<rect x="3" y="3.5" width="18" height="17" rx="2.5"/><path d="M3 9h18M9 9v11.5"/><path d="m12.5 15 1.8 1.8 3.4-3.6"/>',
  };
  const icon = (name) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  const AVATAR = ['#0f9d8a', '#6c4cf1', '#ff4f8b', '#e85d04', '#2f80ed', '#17a865', '#c0359b', '#d97706', '#0e7490', '#7c3aed'];
  const NOTE_ICON = { warn: 'alert', ask: 'help', info: 'info', ok: 'checkc' };

  // ---------- state ----------
  // Everything starts empty: the user creates the group and its members.
  const emptyGroup = () => ({ name: '', village: '', monthlySaving: 100, interestRatePct: 2, meetingFrequency: 'monthly', openingCash: 0, members: [] });
  const FREQS = ['weekly', 'fortnightly', 'monthly'];
  const freqOptions = (g) => FREQS.map((f) => `<option value="${f}"${(g.meetingFrequency || 'monthly') === f ? ' selected' : ''}>${esc(tt('freq_' + f))}</option>`).join('');
  const fresh = (lang) => ({ v: 5, group: emptyGroup(), meeting: L.nextMeeting(), history: [], feed: [],
    removed: { batches: [], members: [] }, lang: lang || 'hi', speak: true, onboarded: false, setupStep: 0, updatedAt: 0 });
  const newId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const uid = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // Adds names typed or spoken; several can be separated by commas. Returns how many were added.
  function addMembers(text) {
    const names = String(text).split(/[,\n;،।.]+|\s+(?:aur|and|और|आणि|আর|এবং|மற்றும்|మరియు)\s+/i).map(P.cleanName).filter(Boolean);
    if (!names.length) { toast(tt('not_a_name')); return 0; }
    let added = 0;
    for (const name of names) {
      const key = P.phoneticKey(name);
      const exists = state.group.members.some((m) => P.normalizeWord(m.name) === P.normalizeWord(name) || (key.length > 2 && P.phoneticKey(m.name) === key));
      if (exists) { toast(tt('name_exists', { m: name })); continue; }
      state.group.members.push({ id: newId(), name, names: {}, aliases: [], savings: 0, loan: 0 });
      added++;
    }
    if (added) save();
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
    state.meeting.batches = state.meeting.batches.filter((b) => b.entries.length || b.attendance.length);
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
  let changeNo = 0;
  const loaded = repair(load());
  let state = loaded || fresh();
  let sync = loadSync(Boolean(loaded));
  function load() {
    for (const key of [STORE_KEY, ...OLD_KEYS]) {
      try { const raw = localStorage.getItem(key); if (raw) return JSON.parse(raw); } catch (e) { /* unreadable: try the next */ }
    }
    return null;
  }
  function loadSync(hadLocal) {
    try {
      const v = JSON.parse(localStorage.getItem(SYNC_KEY));
      if (v && Number.isInteger(v.rev)) return { rev: v.rev, dirty: Boolean(v.dirty) };
    } catch (e) { /* none yet */ }
    return { rev: 0, dirty: hadLocal }; // data from before the database existed has never been sent
  }
  // Brings data saved by older versions up to date: cleans names ("Mohan." or "."), gives every
  // meeting and sentence an id, and no longer reuses the last closing day as the next meeting's date.
  function repair(st) {
    if (!st || typeof st !== 'object' || !st.group || !Array.isArray(st.group.members)) return null;
    if (!st.meeting || !Array.isArray(st.meeting.batches)) st.meeting = L.nextMeeting();
    const mt = st.meeting;
    const dropped = new Set();
    st.group.members = st.group.members.filter((m) => {
      const clean = P.cleanName(m.name);
      if (clean) m.name = clean;
      else if ((m.savings || 0) > 0 || (m.loan || 0) > 0) m.name = '?';
      else { dropped.add(m.id); return false; }
      if (!m.names || typeof m.names !== 'object') m.names = {};
      if (!Array.isArray(m.aliases)) m.aliases = [];
      if (typeof m.phone !== 'string') m.phone = m.phone ? String(m.phone) : '';
      return true;
    });
    if (dropped.size) {
      for (const b of mt.batches) {
        b.entries = b.entries.filter((e) => !dropped.has(e.memberId));
        b.attendance = b.attendance.filter((a) => !dropped.has(a.memberId));
      }
      mt.batches = mt.batches.filter((b) => b.entries.length || b.attendance.length);
    }
    if (!mt.id) mt.id = uid('mt');
    if (typeof mt.notes !== 'string') mt.notes = '';
    mt.started = mt.batches.length > 0 || mt.started === true;
    if (mt.started && !mt.date) mt.date = L.localDate();
    // A meeting started earlier but with nothing in it (say, only a balance was asked) moves to today.
    if (mt.started && !mt.batches.length && !mt.notes.trim() && mt.date < L.localDate()) mt.date = L.localDate();
    if (!FREQS.includes(st.group.meetingFrequency)) st.group.meetingFrequency = 'monthly';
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
    if (!st.removed || typeof st.removed !== 'object') st.removed = {};
    for (const kind of ['batches', 'members']) if (!Array.isArray(st.removed[kind])) st.removed[kind] = [];
    if (typeof st.lang !== 'string') st.lang = 'hi';
    if (typeof st.speak !== 'boolean') st.speak = true;
    st.v = 5;
    return st;
  }
  function writeLocal() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      localStorage.setItem(SYNC_KEY, JSON.stringify(sync));
      for (const key of OLD_KEYS) localStorage.removeItem(key); // upgraded copy is saved, the old one can go
    } catch (e) { /* storage blocked: keep in memory */ }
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
  const nm = (m) => I.nameOf(m, state.lang);
  const memberOf = (id) => state.group.members.find((m) => m.id === id);
  const avatarColor = (id) => AVATAR[[...String(id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATAR.length];
  const fmtDate = (d, opts) => new Date(d + 'T00:00:00').toLocaleDateString(I.locale(state.lang), opts || { day: 'numeric', month: 'short', year: 'numeric' });
  const k = (n) => (n >= 1000 ? '₹' + (n / 1000).toFixed(n % 1000 ? 1 : 0) + 'k' : '₹' + n);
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
  async function api(method, url, body, ms) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms || 8000);
    try {
      let pin = '';
      try { pin = localStorage.getItem('baithak.pin') || ''; } catch (e) { /* none */ }
      const headers = {};
      if (body) headers['Content-Type'] = 'application/json';
      if (pin) headers['X-Baithak-Pin'] = pin;
      const res = await fetch(url, { method, cache: 'no-store', signal: ctl.signal, headers, body: body ? JSON.stringify(body) : undefined });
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
  const shared = () => { const { lang: _l, speak: _s, ...rest } = state; return rest; };
  function setSync(status) { syncStatus = status; paintSync(); }
  function paintSync() {
    const el = $('syncPill');
    if (!el) return;
    const [ic, key] = { saved: ['cloud', 'sync_saved'], saving: ['cloud', 'sync_saving'], offline: ['cloudoff', 'sync_offline'], local: ['device', 'sync_local'] }[syncStatus];
    el.className = `sync s-${syncStatus}`;
    el.title = tt(key);
    el.innerHTML = `${icon(ic)}<span>${esc(tt(key))}</span>`;
  }
  function schedulePush(ms) {
    if (hasServer === false) return setSync('local');
    if (syncStatus !== 'offline') setSync('saving');
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushNow, ms === undefined ? 450 : ms);
    return undefined;
  }
  async function pushNow() {
    if (hasServer === false || !sync.dirty) return;
    if (pushing) { pushAgain = true; return; }
    pushing = true;
    const sentNo = changeNo;
    const res = await api('PUT', '/api/state', { baseRev: sync.rev, state: shared() });
    pushing = false;
    if (!res) { setSync('offline'); return; }
    if (res.status === 200 && res.data && Number.isInteger(res.data.rev)) {
      hasServer = true;
      sync.rev = res.data.rev;
      if (changeNo === sentNo) sync.dirty = false;
      lastSaved = new Date();
      writeLocal();
      if (sync.dirty || pushAgain) { pushAgain = false; schedulePush(150); } else setSync('saved');
      return;
    }
    if (res.status === 409 && res.data) { resolveConflict(res.data); return; }
    if (res.status === 401) { setSync('offline'); askPin(() => schedulePush(0)); return; }
    if (res.status === 404 || res.status === 405 || !res.data) { hasServer = false; setSync('local'); return; }
    setSync('offline'); // refused or failed: everything is still safe on this device
  }
  const hasData = (st) => Boolean(st && (st.onboarded || (st.group && st.group.members && st.group.members.length) || (st.history && st.history.length)));
  function resolveConflict(remote) {
    const theirs = remote.state ? repair(clone({ ...remote.state, lang: state.lang, speak: state.speak })) : null;
    if (!hasData(theirs)) { sync.rev = remote.rev; schedulePush(0); return; } // an empty ledger never replaces real records
    if (!hasData(state)) { adopt(remote, true); return; }
    const merged = L.mergeLedgers(state, theirs);
    if (merged === theirs) { adopt(remote, true); return; }
    const changed = merged !== state && (JSON.stringify(merged.meeting.batches) !== JSON.stringify(state.meeting.batches) || merged.group.members.length !== state.group.members.length);
    state = merged;
    sync.rev = remote.rev;
    sync.dirty = true;
    changeNo++;
    writeLocal();
    if (changed) {
      if (!isBusy()) render();
      toast(tt('sync_updated'));
    }
    schedulePush(0);
  }
  const isBusy = () => orbMode === 'listening' || $('modal').open || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
  function adopt(remote, announce) {
    if (isBusy()) { pendingRemote = { remote, announce }; return; }
    pendingRemote = null;
    if (sync.dirty) { try { localStorage.setItem('baithak.backup', JSON.stringify(state)); } catch (e) { /* ignore */ } }
    const next = repair({ ...remote.state, lang: state.lang, speak: state.speak });
    if (!next) return;
    state = next;
    sync = { rev: remote.rev, dirty: false };
    lastSaved = new Date();
    lastTouched = new Set();
    writeLocal();
    setSync('saved');
    render();
    if (announce) toast(tt('sync_updated'));
  }
  // The server is protected with ACCESS_PIN: ask once, then try again.
  let askingPin = false;
  function askPin(then) {
    if (askingPin) return;
    askingPin = true;
    const pin = window.prompt(tt('pin_prompt'));
    askingPin = false;
    if (!pin) { setSync('offline'); return; }
    try { localStorage.setItem('baithak.pin', pin.trim()); } catch (e) { /* ignore */ }
    then();
  }
  async function syncStart(hadLocal) {
    const res = await api('GET', '/api/state', null, 6000);
    if (res && res.status === 401) { askPin(() => syncStart(hadLocal)); return; }
    if (!res) { setSync('offline'); return; }
    if (res.status !== 200 || !res.data || !Number.isInteger(res.data.rev)) { hasServer = false; setSync('local'); return; }
    hasServer = true;
    const remote = res.data;
    if (!remote.state) { // empty database: send what this device has
      sync.rev = remote.rev;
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
    if (hasServer === false || document.hidden) return;
    if (pendingRemote && !isBusy()) { adopt(pendingRemote.remote, pendingRemote.announce); return; }
    if (sync.dirty) { pushNow(); return; }
    const res = await api('GET', '/api/rev', null, 5000);
    if (!res) { setSync('offline'); return; }
    if (res.status === 401) { askPin(poll); return; }
    if (res.status !== 200 || !res.data || !Number.isInteger(res.data.rev)) return;
    hasServer = true;
    if (res.data.rev === sync.rev) { setSync('saved'); return; }
    const full = await api('GET', '/api/state', null, 8000);
    if (!full || full.status !== 200 || !full.data || sync.dirty) return;
    if (!full.data.state) { sync.rev = full.data.rev; sync.dirty = true; schedulePush(0); return; } // database was emptied: restore it
    adopt(full.data, true);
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
  fetch('/api/config').then((r) => r.json()).then((c) => { config = c; }).catch(() => {});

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
  function openModal(html, bind) {
    $('modalBody').innerHTML = html;
    $('modal').showModal();
    if (bind) bind($('modalBody'));
  }
  const closeModal = () => $('modal').close();
  $('modal').addEventListener('click', (e) => { if (e.target === $('modal')) closeModal(); });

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
      const from = countPrev[key] !== undefined ? countPrev[key] : entering ? 0 : to;
      countPrev[key] = to;
      const { fmt, total } = el.dataset;
      if (from === to || reduceMotion) { el.textContent = fmtCount(to, fmt, total); return; }
      el.textContent = fmtCount(from, fmt, total);
      const start = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - start) / 900);
        el.textContent = fmtCount(from + (to - from) * (1 - Math.pow(1 - p, 3)), fmt, total);
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  // ---------- speaking ----------
  let voices = [];
  const warnedVoice = new Set();
  const loadVoices = () => { voices = 'speechSynthesis' in window ? speechSynthesis.getVoices() : []; };
  if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = () => { loadVoices(); if (route().page === 'settings') render(); }; }
  function voiceFor(lang) {
    const norm = (s) => s.replace('_', '-').toLowerCase();
    for (const loc of I.langInfo(lang).tts) {
      const exact = voices.find((v) => norm(v.lang) === loc.toLowerCase());
      if (exact) return exact;
      const near = voices.find((v) => norm(v.lang).split('-')[0] === loc.split('-')[0]);
      if (near) return near;
    }
    return null;
  }
  function speak(text) {
    if (!text || !state.speak || !('speechSynthesis' in window)) return;
    const v = voiceFor(state.lang);
    if (!v && voices.length) {
      if (!warnedVoice.has(state.lang)) toast(tt('voice_missing', { lang: I.langInfo(state.lang).native }));
      warnedVoice.add(state.lang);
      return;
    }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = v ? v.lang : I.langInfo(state.lang).tts[0];
    if (v) u.voice = v;
    u.rate = 0.95;
    u.onstart = () => setOrb('speaking');
    u.onend = u.onerror = () => { if (orbMode === 'speaking') setOrb('idle'); };
    speechSynthesis.speak(u);
  }

  // ---------- listening ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognizer = null;
  let orbMode = 'idle';
  function setOrb(mode) {
    orbMode = mode;
    const orb = $('orb');
    if (orb) {
      orb.classList.toggle('listening', mode === 'listening');
      orb.classList.toggle('speaking', mode === 'speaking');
      orb.setAttribute('aria-pressed', String(mode === 'listening'));
      $('studio').classList.toggle('is-listening', mode === 'listening');
      $('orbStatus').textContent = tt(mode === 'listening' ? 'listening' : mode === 'speaking' ? 'speaking' : 'tap_speak');
    }
  }
  function startListening() {
    if (!SR) return toast(tt('mic_unsupported'));
    if ('speechSynthesis' in window) speechSynthesis.cancel();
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
    rec.onresult = (ev) => {
      const finals = [];
      const kept = [];
      let interim = '';
      for (let i = 0; i < ev.results.length; i++) {
        const t = ev.results[i][0].transcript.trim();
        if (!t) continue;
        if (!ev.results[i].isFinal) { interim += (interim ? ' ' : '') + t; continue; }
        const last = finals[finals.length - 1];
        // Android Chrome repeats earlier words inside later results: keep the longest version only.
        if (last && t.startsWith(last)) { finals[finals.length - 1] = t; kept[kept.length - 1] = i; }
        else if (!last || !last.startsWith(t)) { finals.push(t); kept.push(i); }
      }
      live.final = finals.join(' ');
      live.alts = [1, 2].map((k) => kept.map((i) => (ev.results[i][k] || ev.results[i][0]).transcript.trim()).join(' '));
      live.interim = interim;
      paintCaptions();
      waitForSilence(interim ? 2600 : 1700);
    };
    rec.onerror = (ev) => micError(ev.error, true);
    rec.onend = () => {
      clearTimeout(silence);
      clearTimeout(maxTimer);
      if (recognizer === rec) recognizer = null;
      setOrb('idle');
      const text = (live.final || live.interim).trim();
      const alts = live.alts || [];
      live.interim = '';
      if (text) handleText(text, alts);
    };
    try { rec.start(); } catch (e) { return; }
    setOrb('listening');
  }
  // The big mic: starts today's meeting if it has not started, then listens.
  function toggleMic() {
    if (orbMode === 'listening' && recognizer) { try { recognizer.stop(); } catch (e) { /* ignore */ } return; }
    if (!state.group.members.length) { location.hash = '#/meeting'; return; }
    const wasStarted = state.meeting.started;
    ensureStarted();
    if (route().page !== 'meeting') { pendingListen = true; location.hash = '#/meeting'; return; }
    if (!wasStarted) { pendingListen = true; render(); return; }
    startListening();
  }

  // Clear, actionable messages when the microphone cannot be used.
  function micError(code, inMeeting) {
    if (code === 'aborted') return;
    const key = { 'not-allowed': 'mic_blocked', 'service-not-allowed': 'mic_blocked', 'audio-capture': 'mic_nomic', network: 'mic_network',
      'language-not-supported': 'lang_unsupported' }[code] || 'mic_nospeech';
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
  // One short utterance, e.g. a member's name during setup.
  function listenOnce(onText, onState) {
    if (!SR) return toast(tt('mic_unsupported'));
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    const rec = new SR();
    rec.lang = I.langInfo(state.lang).speech;
    rec.interimResults = false;
    rec.continuous = false;
    rec.maxAlternatives = 3;
    let got = false;
    rec.onresult = (ev) => {
      const r = ev.results[ev.results.length - 1];
      const options = Array.from(r).map((a) => a.transcript.trim()).filter((t) => /\p{L}/u.test(t));
      got = true;
      if (options.length) onText(options[0], options);
      else toast(tt('not_a_name'));
    };
    rec.onerror = (ev) => { got = true; micError(ev.error, false); };
    rec.onend = () => { if (!got) toast(tt('mic_nospeech')); if (onState) onState(false); };
    try { rec.start(); } catch (e) { return; }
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
  function pushFeed(item) { state.feed.push({ ...item, time: now() }); }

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

  function record(text, parsed) {
    ensureStarted();
    const batch = L.applyParsed(state.group, state.meeting, text, parsed);
    const stored = batch.entries.length > 0 || batch.attendance.length > 0;
    lastTouched = new Set([...batch.entries.map((e) => e.memberId), ...batch.attendance.map((a) => a.memberId)]);
    const notes = batch.notes.slice();
    if (stored && !notes.some((n) => n.level !== 'info')) notes.push({ level: 'ok', code: 'ok', p: {} });
    pushFeed({ role: 'app', batchId: stored ? batch.id : null, entries: batch.entries, attendance: batch.attendance, notes });
    speak(I.readBack(state.lang, state.group, batch));
    save();
    render();
  }

  // Speech recognition offers a few readings of what was said. The first one the ledger fully
  // understands wins; if none is clear, the first reading is used and the app asks again.
  function bestReading(text, alts) {
    const options = [...new Set([text, ...(alts || [])].map((t) => String(t || '').trim()).filter(Boolean))];
    const read = options.map((t) => ({ t, r: P.parse(t, state.group.members) }));
    const understood = (x) => x.r.command || x.r.entries.length || x.r.attendance.length;
    return read.find((x) => understood(x) && !x.r.issues.length) || read.find(understood) || read[0];
  }

  function handleText(input, alts) {
    const best = bestReading(input, alts);
    const text = best.t;
    const parsed = best.r;
    live = { final: text, interim: '' };
    if (!parsed.command) ensureStarted();
    pushFeed({ role: 'user', text });
    if (parsed.command) return command(parsed.command, true, parsed);
    record(text, parsed);
  }

  // Quick entries from a member's page or the register, without speaking.
  function quick(memberId, kind, amount) {
    const m = memberOf(memberId);
    if (!m) return;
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
    const b = L.removeBatch(state.meeting, batchId);
    if (!b) return;
    remember('batches', batchId);
    markRemoved(batchId);
    pushFeed({ role: 'app', notes: [{ level: 'ok', code: 'undo_done', p: { text: b.text } }] });
    lastTouched = new Set();
    save();
    render();
    toast(tt('entry_removed'));
  }
  // Removes a member's latest entry of one type, e.g. a saving tapped by mistake.
  function removeOne(memberId, type) {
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
    if (state.meeting.started && (r.saving > 0 || r.attendance === false)) { location.hash = '#/members/' + id; return; }
    quick(id, 'saving', state.group.monthlySaving);
  }

  // "Rekha ka hisaab batao": says Rekha's savings, loan, and the interest due at this meeting. Nothing is recorded.
  function answerBalance(id) {
    const m = memberOf(id);
    if (!m) return;
    const r = L.computeState(state.group, state.meeting).rows[id];
    const interestDue = r.loanBefore > 0 && r.interest === 0 ? r.expectedInterest : 0;
    pushFeed({ role: 'app', notes: [{ level: 'ok', code: interestDue ? 'balance_int' : 'balance', p: { m: id, saved: r.savingsAfter, due: r.loanAfter, int: interestDue } }] });
    lastTouched = new Set([id]);
    speak(I.balanceSpeech(state.lang, m, r, interestDue));
    save();
    render();
  }

  function command(cmd, fromVoice, parsed) {
    if (cmd === 'balance') return answerBalance(parsed && parsed.memberId);
    if (cmd === 'undo') {
      if (!fromVoice) pushFeed({ role: 'user', text: tt('undo') });
      const removed = state.meeting.batches.pop();
      if (removed) { remember('batches', removed.id); markRemoved(removed.id); }
      pushFeed({ role: 'app', notes: [removed ? { level: 'ok', code: 'undo_done', p: { text: removed.text } } : { level: 'ask', code: 'undo_none', p: {} }] });
      speak(removed ? tt('sp_undo') : tt('n_undo_none'));
      lastTouched = new Set();
      save();
      render();
    } else if (cmd === 'summary') {
      if (!fromVoice) pushFeed({ role: 'user', text: tt('read_summary') });
      const snap = L.computeState(state.group, state.meeting);
      pushFeed({ role: 'app', notes: [{ level: 'ok', code: 'summary', p: { ...snap.totals, cash: Math.round(snap.cash) } }] });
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
        <div class="wide"><div class="l" style="color:#a1a1aa">${esc(tt('cash_in_hand'))}</div><div class="v num">${R(s.cash)}</div></div>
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

  function confirmClose() {
    if (!state.meeting.batches.length) return toast(tt('no_entries_yet'));
    const s = L.computeState(state.group, state.meeting);
    openModal(`
      <div><h3>${esc(tt('close_q', { d: fmtDate(state.meeting.date, { day: 'numeric', month: 'long' }) }))}</h3><p class="hint" style="margin-top:6px">${esc(tt('close_desc', { v: R(s.cash) }))}</p></div>
      <div class="modal-actions">
        <button class="btn ghost" data-a="no">${esc(tt('cancel'))}</button>
        <button class="btn primary" data-a="yes">${icon('lock')}${esc(tt('close_meeting'))}</button>
      </div>`, (b) => {
      b.querySelector('[data-a=no]').onclick = closeModal;
      b.querySelector('[data-a=yes]').onclick = () => {
        const text = I.summaryText(state.lang, L.computeState(state.group, state.meeting)); // fresh, in case a sync arrived
        const rec = L.closeMeeting(state.group, state.meeting, state.history);
        state.meeting = L.nextMeeting(); // its date is set when the next meeting starts
        state.removed.batches = [];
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
    save();
    render();
  }

  // ---------- small renderers ----------
  function noteHtml(n) {
    let text;
    if (n.code === 'mic') text = tt(n.p.key, n.p);
    else if (n.code === 'summary') text = n.p && n.p.cash !== undefined ? I.summaryText(state.lang, { totals: n.p, cash: n.p.cash }) : I.summaryText(state.lang, L.computeState(state.group, state.meeting));
    else text = I.noteText(state.lang, n, state.group);
    return `<div class="note ${n.level}">${icon(NOTE_ICON[n.level])}<div>${esc(text)}</div></div>`;
  }
  function tagsHtml(entries, attendance, max) {
    const all = [
      ...entries.map((e) => `<span class="tag ${e.type}">${esc(nm(memberOf(e.memberId)))} · ${esc(I.typeWord(state.lang, e.type))} ${R(e.amount)}</span>`),
      ...attendance.map((a) => `<span class="tag ${a.present ? 'present' : 'absent'}">${esc(nm(memberOf(a.memberId)))} · ${esc(tt(a.present ? 'present' : 'absent'))}</span>`),
    ];
    if (!all.length) return '';
    const limit = max || 8;
    const shown = all.length > limit ? [...all.slice(0, limit - 1), `<span class="tag more">+${all.length - limit + 1}</span>`] : all;
    return `<div class="tags">${shown.join('')}</div>`;
  }
  function feedHtml(items) {
    if (!items.length) return `<div class="empty"><div class="big">🎙️</div>${esc(tt('feed_empty'))}</div>`;
    const start = state.feed.length - items.length;
    const alive = new Set(state.meeting.batches.map((b) => b.id));
    return items.map((f, i) => {
      const isNew = start + i >= feedSeen ? ' new' : '';
      if (f.role === 'user') return `<div class="msg user${isNew}"><div class="bubble">${esc(f.text)}</div><div class="meta">${esc(tt('you'))} · ${esc(f.time)}</div></div>`;
      const body = tagsHtml(f.entries || [], f.attendance || [], 8) + (f.notes || []).map(noteHtml).join('');
      const rm = f.batchId && alive.has(f.batchId) ? `<button class="rm" data-rm-batch="${esc(f.batchId)}" title="${esc(tt('remove_entry'))}" aria-label="${esc(tt('remove_entry'))}">${icon('x')}</button>` : '';
      return `<div class="msg app${isNew}${f.removed ? ' removed' : ''}"><div class="bubble">${body}</div><div class="meta"><span class="who">बै</span>Baithak · ${esc(f.time)}${rm}</div></div>`;
    }).join('');
  }
  function statHtml(tone, ico, label, valueHtml, sub, dark) {
    return `<div class="card stat tone-${tone}${dark ? ' dark' : ''}"><div class="ico">${icon(ico)}</div><div class="label">${esc(label)}</div><div class="value">${valueHtml}</div><div class="sub">${sub || ''}</div></div>`;
  }
  const statusPill = (att) => att === true ? `<span class="pill yes">${esc(tt('present'))}</span>` : att === false ? `<span class="pill no">${esc(tt('absent'))}</span>` : `<span class="pill">${esc(tt('not_marked'))}</span>`;

  // ---------- charts ----------
  let chartId = 0;
  function lineChart(points) {
    if (points.length < 2) return `<div class="empty"><div class="big">📈</div>${esc(tt('chart_empty'))}</div>`;
    const W = 600, H = 230, PL = 52, PR = 16, PT = 26, PB = 30;
    const id = 'g' + chartId++;
    const vals = points.map((p) => p.value);
    let min = Math.min(...vals), max = Math.max(...vals);
    const pad = Math.max(1, (max - min) * 0.18);
    min = Math.max(0, min - pad); max += pad;
    const x = (i) => PL + (i * (W - PL - PR)) / Math.max(1, points.length - 1);
    const y = (v) => PT + (1 - (v - min) / (max - min)) * (H - PT - PB);
    const pts = points.map((p, i) => [x(i), y(p.value)]);
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      const cx = (x0 + x1) / 2;
      d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
    }
    const area = `${d} L${pts[pts.length - 1][0]},${H - PB} L${pts[0][0]},${H - PB} Z`;
    const ticks = [0, 0.5, 1].map((f) => min + f * (max - min));
    const last = pts[pts.length - 1];
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">
      <defs>
        <linearGradient id="${id}l" x1="0" x2="1"><stop offset="0" stop-color="#0f9d8a"/><stop offset=".55" stop-color="#6c4cf1"/><stop offset="1" stop-color="#ff4f8b"/></linearGradient>
        <linearGradient id="${id}a" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#0f9d8a" stop-opacity=".22"/><stop offset="1" stop-color="#0f9d8a" stop-opacity="0"/></linearGradient>
      </defs>
      ${ticks.map((v) => `<line class="grid-line" x1="${PL}" x2="${W - PR}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${PL - 10}" y="${y(v) + 4}" text-anchor="end">${k(Math.round(v / 100) * 100)}</text>`).join('')}
      <path d="${area}" fill="url(#${id}a)"/>
      <path class="draw" d="${d}" fill="none" stroke="url(#${id}l)" stroke-width="4" stroke-linecap="round" pathLength="1"/>
      ${pts.map((p, i) => `<circle class="dot${i === pts.length - 1 ? ' now' : ''}" cx="${p[0]}" cy="${p[1]}" r="${i === pts.length - 1 ? 6.5 : 4.5}"/><text class="axis" x="${p[0]}" y="${H - 8}" text-anchor="middle">${esc(points[i].label)}</text>`).join('')}
      <text class="tip" x="${last[0]}" y="${last[1] - 14}" text-anchor="end">${R(points[points.length - 1].value)}</text>
    </svg>`;
  }
  function barChart(groups) {
    const W = 600, H = 230, PL = 52, PR = 10, PT = 16, PB = 30;
    const max = Math.max(1, ...groups.flatMap((g) => [g.a, g.b])) * 1.12;
    const slot = (W - PL - PR) / groups.length;
    const bw = Math.min(22, slot / 3.2);
    const y = (v) => PT + (1 - v / max) * (H - PT - PB);
    const ticks = [0, 0.5, 1].map((f) => f * max);
    return `<svg class="chart bars" viewBox="0 0 ${W} ${H}" role="img">
      ${ticks.map((v) => `<line class="grid-line" x1="${PL}" x2="${W - PR}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${PL - 10}" y="${y(v) + 4}" text-anchor="end">${k(Math.round(v / 100) * 100)}</text>`).join('')}
      ${groups.map((g, i) => {
        const cx = PL + slot * i + slot / 2;
        return `<rect class="bar-in" style="animation-delay:${i * 0.05}s" x="${cx - bw - 2}" y="${y(g.a)}" width="${bw}" height="${H - PB - y(g.a)}" rx="5"/>
          <rect class="bar-out" style="animation-delay:${i * 0.05 + 0.03}s" x="${cx + 2}" y="${y(g.b)}" width="${bw}" height="${Math.max(0, H - PB - y(g.b))}" rx="5"/>
          <text class="axis" x="${cx}" y="${H - 8}" text-anchor="middle">${esc(g.label)}</text>`;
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
    const delta = s.cash - g.openingCash;
    const loans = g.members.filter((m) => s.rows[m.id].loanAfter > 0).sort((a, b) => s.rows[b.id].loanAfter - s.rows[a.id].loanAfter);
    const maxLoan = Math.max(1, ...loans.map((m) => s.rows[m.id].loanAfter));
    return {
      title: `${tt('greeting')} 👋`,
      sub: tt('home_sub'),
      html: `
      <section class="hero">
        <div class="grain"></div>
        <div class="hero-copy">
          <div class="eyebrow">${esc(fmtDate(liveDate(), { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
          <h2>${esc(g.name)}</h2>
          <p>${esc(g.village)} · ${g.members.length} ${esc(tt('nav_members'))}</p>
          <div class="actions">
            <a class="btn primary lg" href="#/meeting">${icon('mic')}${esc(tt(started ? 'continue_meeting' : 'start_meeting'))}</a>
            <a class="btn glass" href="#/members">${icon('users')}${esc(tt('nav_members'))}</a>
          </div>
        </div>
        <div class="hero-cash">
          <div class="hc-label">${icon('wallet')}${esc(tt('cash_in_hand'))}</div>
          <div class="hc-value">${cnt('h-cash', s.cash)}</div>
          <div class="hc-sub"><span class="delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : '−'}${R(Math.abs(delta))}</span>${esc(tt('opened_at', { v: R(g.openingCash) }))}</div>
          <a class="hc-mic" href="#/meeting" aria-label="${esc(tt('start_meeting'))}">${icon('mic')}</a>
        </div>
      </section>
      <section class="g4 mt">
        ${statHtml('money', 'piggy', tt('group_savings'), cnt('h-sav', s.savingsTotal), x.saving ? `<span class="delta up">+${R(x.saving)}</span>` : esc(tt('per_member', { n: g.monthlySaving })))}
        ${statHtml('loan', 'coin', tt('loans_out'), cnt('h-loan', s.loansTotal), esc(tt('with_loans', { n: loans.length })))}
        ${statHtml('sky', 'users', tt('attendance'), cnt('h-att', x.present, 'ratio', g.members.length), esc(tt('absent_count', { n: x.absent })))}
        ${statHtml('accent', 'calendar', tt('meetings_held'), cnt('h-meet', state.history.length, 'n'), state.history[0] ? esc(tt('last_on', { d: fmtDate(state.history[0].date, { day: 'numeric', month: 'short' }) })) : '')}
      </section>
      ${healthHtml()}
      <section class="g3 mt">
        <div class="card">
          <div class="card-head"><h3>${esc(tt('savings_growth'))}</h3><a class="link" href="#/reports">${esc(tt('nav_reports'))} ${icon('arrow')}</a></div>
          ${lineChart(savingsSeries(s))}
        </div>
        <div class="card">
          <div class="card-head"><h3>${esc(tt('active_loans'))}</h3><a class="link" href="#/members">${esc(tt('view_all'))} ${icon('arrow')}</a></div>
          <div class="rows">${loans.length ? loans.map((m) => `
            <a class="row" href="#/members/${m.id}"><span class="avatar" style="background:${avatarColor(m.id)}">${esc(nm(m)[0])}</span>
              <div class="grow"><div class="title">${esc(nm(m))}</div><div class="bar"><span style="width:${Math.round((s.rows[m.id].loanAfter / maxLoan) * 100)}%"></span></div></div>
              <div class="end num">${R(s.rows[m.id].loanAfter)}</div></a>`).join('') : `<div class="empty">${esc(tt('no_loans'))}</div>`}
          </div>
        </div>
      </section>`,
    };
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
    const say = I.samples(state.lang, state.group);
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
          ${x.done ? '' : `<button class="step-hint" data-say="${esc(x.say)}" title="${esc(tt('try_it'))}">${icon('mic')}<span>${esc(x.say)}</span></button>`}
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
        const sub = st === 'saved' ? R(r.saving) : st === 'absent' ? tt('absent') : st === 'came' ? tt('present') : '';
        return `<button class="tick ${st}${lastTouched.has(m.id) ? ' pop' : ''}" data-tick="${m.id}" title="${esc(nm(m))}">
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
  function bindNotes(target) {
    const box = $('notesInput');
    let timer;
    const keep = () => {
      clearTimeout(timer);
      if (target.notes === box.value) return;
      target.notes = box.value;
      save();
      $('notesState').textContent = tt('notes_saved');
    };
    box.oninput = () => { clearTimeout(timer); $('notesState').textContent = ''; timer = setTimeout(keep, 700); };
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
    return `<section class="card start-card">
      <div class="blank-icon">${icon('calendar')}</div>
      <h2>${esc(tt('start_new_meeting'))}</h2>
      <p class="hint">${esc(tt('start_meeting_sub'))}</p>
      <form class="start-form" id="startForm">
        <label class="field">${esc(tt('meeting_date'))}<input type="date" id="startDate" value="${today}" max="${today}" min="${last ? esc(last.date) : ''}" required></label>
        <button class="btn primary lg">${icon('mic')}${esc(tt('start_meeting_btn'))}</button>
      </form>
      ${last ? `<a class="row last-meeting" href="#/meetings/${encodeURIComponent(last.id)}"><span class="avatar" style="background:var(--teal-soft);color:var(--teal)">${icon('calendar')}</span>
        <div class="grow"><div class="title">${esc(tt('last_meeting'))}: ${esc(fmtDate(last.date))}</div>
        <div class="sub">${esc(tt('last_meeting_sub', { c: last.totals.present, t: count, s: R(last.totals.saving) }))}</div></div>${icon('arrow')}</a>` : ''}
    </section>`;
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
              <span class="gpill" title="${esc(tt('cash_in_hand'))}">${icon('wallet')}${cnt('m-cash', s.cash)}</span>
              <span class="gpill" title="${esc(tt('attendance'))}">${icon('users')}${cnt('m-att', x.present, 'ratio', state.group.members.length)}</span>
            </div>
            <button class="gpill" id="studioLang">${icon('globe')}${esc(info.native)}</button>
          </div>
          <button class="mic" id="orb" aria-label="${esc(tt('tap_speak'))}" ${SR ? '' : 'disabled'}>
            <span class="mic-ring"></span><span class="mic-ring r2"></span><span class="mic-ring r3"></span>
            <span class="mic-core"><span class="ic-mic">${icon('mic')}</span><span class="mic-bars"><i></i><i></i><i></i><i></i><i></i></span></span>
          </button>
          <div class="orb-status" id="orbStatus">${esc(tt('tap_speak'))}</div>
          <div class="orb-hint">${SR ? esc(tt('speak_prompt')) + ' · Ctrl + Space' : esc(tt('mic_unsupported'))}</div>
          <div class="captions" id="captions"></div>
          <form class="composer" id="composer"><input id="composerInput" autocomplete="off" placeholder="${esc(tt('type_placeholder'))}" aria-label="${esc(tt('type_placeholder'))}"><button aria-label="Add">${icon('send')}</button></form>
          <div class="say-label">${esc(tt('try_saying'))}</div>
          <div class="says">${I.samples(state.lang, state.group).map((p) => `<button class="say" data-say="${esc(p)}">${esc(p)}</button>`).join('')}</div>
          <div class="studio-actions">
            <button class="btn glass" data-cmd="summary">${icon('sound')}<span>${esc(tt('read_summary'))}</span></button>
            <button class="btn glass" data-cmd="undo" ${state.meeting.batches.length ? '' : 'disabled'}>${icon('undo')}<span>${esc(tt('undo'))}</span></button>
          </div>
        </div>
        <div class="side-col">
          ${todayRegisterHtml(s)}
          ${stepsHtml(s)}
          <div class="card">
            <div class="card-head"><h3>${esc(tt('activity'))}</h3><span class="pill">${esc(tt('entries_n', { n: state.meeting.batches.length }))}</span></div>
            <div class="feed" id="feed">${feedHtml(state.feed)}</div>
          </div>
          ${notesHtml(state.meeting.notes, `<button class="date-chip" id="dateBtn" title="${esc(tt('change_date'))}">${icon('calendar')}<span>${esc(fmtDate(state.meeting.date))}</span>${icon('edit')}</button>`)}
        </div>
      </section>`,
      bind(v) {
        $('orb').onclick = toggleMic;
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
        $('dateBtn').onclick = openDatePicker;
        bindNotes(state.meeting);
        const feed = $('feed');
        feed.scrollTop = feed.scrollHeight;
        paintCaptions();
        setOrb(orbMode);
        if (pendingPrefill) { prefill(pendingPrefill); pendingPrefill = ''; }
        else if (keepTyping) { keepTyping = false; $('composerInput').focus({ preventScroll: true }); }
        if (pendingListen) { pendingListen = false; startListening(); }
      },
    };
  }

  function memberCard(m, s, flagged, maxLoan) {
    const r = s.rows[m.id];
    const today = L.TYPES.filter((t) => r[t]).map((t) => `<span class="tag ${t}">${esc(I.typeWord(state.lang, t))} ${R(r[t])}</span>`).join('');
    const others = m.name !== nm(m) ? m.name : m.names.hi;
    return `<a class="mcard${lastTouched.has(m.id) ? ' flash' : ''}${r.attendance === false ? ' absent' : ''}" href="#/members/${m.id}">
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
        <label class="search">${icon('search')}<input id="memberSearch" value="${esc(memberQuery)}" placeholder="${esc(tt('search_member'))}" autocomplete="off"></label>
        <div class="seg" id="memberTabs">${tabs.map(([key, label]) => `<button data-f="${key}" class="${memberFilter === key ? 'on' : ''}">${esc(tt(label))}<span class="count">${counts[key]}</span></button>`).join('')}</div>
        <button class="btn primary" id="addMemberBtn">${icon('users')}${esc(tt('add_member'))}</button>
      </div>
      <div class="mgrid" id="mgrid">${state.group.members.length ? memberGridHtml() : `<div class="empty"><div class="big">👥</div>${esc(tt('no_members_yet'))}</div>`}</div>`,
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
      <div class="card-head"><div><h3>${esc(tt('savings_record'))}</h3><p class="hint">${esc(tt('saved_in', { n: row.saved, t: row.of }))}</p></div><a class="link" href="#/register">${esc(tt('nav_register'))} ${icon('arrow')}</a></div>
      ${cells.length ? `<div class="trail">${cells.map(({ c, col }) => `<a class="trail-cell ${c.state}" href="${col.live ? '#/meeting' : '#/meetings/' + encodeURIComponent(col.id)}">
          <span class="tk">${c.state === 'saved' ? icon('check') : c.state === 'absent' ? icon('x') : c.state === 'came' ? '•' : ''}</span>
          <small>${esc(fmtDate(col.date, { day: 'numeric', month: 'short' }))}</small><b>${c.saving ? R(c.saving) : '—'}</b></a>`).join('')}</div>`
        : `<div class="empty" style="padding:14px">${esc(tt('register_empty'))}</div>`}
    </div>`;
  }

  function memberPage(id) {
    const m = memberOf(id);
    if (!m) { location.hash = '#/members'; return membersPage(); }
    const s = L.computeState(state.group, state.meeting);
    const r = s.rows[id];
    const slip = I.slipSms(state.lang, state.group, fmtDate(liveDate()), m, r);
    const today = L.TYPES.filter((t) => r[t]).map((t) => `<span class="tag ${t}">${esc(I.typeWord(state.lang, t))} ${R(r[t])}<button class="tag-x" data-rm="${t}" title="${esc(tt('remove_entry'))}" aria-label="${esc(tt('remove_entry'))}">${icon('x')}</button></span>`).join('');
    const otherNames = [...new Set([m.name, ...Object.values(m.names)])].filter((n) => n !== nm(m)).join(' · ');
    const canInterest = r.loanBefore > 0 && r.interest === 0;
    return {
      title: nm(m),
      sub: state.group.name,
      html: `
      <a class="back" href="#/members">${icon('left')}${esc(tt('back'))}</a>
      <section class="card profile-card">
        <div class="profile">
          <span class="avatar lg" style="background:${avatarColor(id)}">${esc(nm(m)[0])}</span>
          <div><h2>${esc(nm(m))}</h2><div class="names">${esc(otherNames)}</div><div style="margin-top:8px">${statusPill(r.attendance)}</div></div>
          <div class="acts"><button class="btn dark" id="listenBtn">${icon('sound')}${esc(tt('listen_balance'))}</button></div>
        </div>
      </section>
      <section class="g4 mt">
        ${statHtml('money', 'piggy', tt('total_saved'), cnt('p-sav-' + id, r.savingsAfter), r.saving ? `<span class="delta up">+${R(r.saving)}</span>` : '')}
        ${statHtml('loan', 'coin', tt('loan_due'), r.loanAfter ? cnt('p-loan-' + id, r.loanAfter) : '—', r.loanAfter ? esc(tt('rate_month', { n: state.group.interestRatePct })) : '')}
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
            <button class="btn ghost sm" data-q="saving" data-v="${state.group.monthlySaving}">${icon('piggy')}${esc(tt('add_saving', { v: R(state.group.monthlySaving) }))}</button>
            ${canInterest ? `<button class="btn ghost sm" data-q="interest" data-v="${r.expectedInterest}">${icon('coin')}${esc(tt('add_interest', { v: R(r.expectedInterest) }))}</button>` : ''}
            ${r.attendance === true ? '' : `<button class="btn ghost sm" data-q="present">${icon('check')}${esc(tt('mark_present'))}</button>`}
            ${r.attendance === false ? '' : `<button class="btn ghost sm" data-q="absent">${icon('alert')}${esc(tt('mark_absent'))}</button>`}
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>${esc(tt('sms_slip'))}</h3>${icon('sms')}</div>
          <div class="receipt">${slip.split('\n').map((line) => { const [a, b] = line.split(': '); return `<div class="line"><span>${esc(a)}</span><b>${esc(b || '')}</b></div>`; }).join('')}</div>
          <label class="field mt">${esc(tt('phone'))}<input id="phone" type="tel" inputmode="numeric" placeholder="98XXXXXXXX" value="${esc(m.phone || '')}"></label>
          <div class="btn-row mt">
            <button class="btn whatsapp" id="waBtn">${icon('sms')}${esc(tt('share_whatsapp'))}</button>
            <button class="btn ghost" id="smsBtn">${icon('send')}${esc(tt('send_sms'))}</button>
          </div>
          <p class="hint mt" id="smsStatus">${esc(tt(config.smsConfigured ? 'sms_ready' : 'sms_not_set'))}</p>
        </div>
      </section>
      <section class="g2 mt">
        <div class="card">
          <div class="card-head"><div><h3>${esc(tt('details_title'))}</h3><p class="hint">${esc(tt('opening_title'))}: ${esc(tt('opening_sub'))}</p></div>${icon('wallet')}</div>
          <form class="form" id="openForm">
            <label class="field full">${esc(tt('member_name'))}<input name="name" value="${esc(m.name)}" required autocomplete="off"></label>
            <label class="field">${esc(tt('total_saved'))} (₹)<input name="savings" type="number" min="0" step="1" value="${m.savings}"${state.history.length ? ' readonly' : ''}></label>
            <label class="field">${esc(tt('loan_due'))} (₹)<input name="loan" type="number" min="0" step="1" value="${m.loan}"${state.history.length ? ' readonly' : ''}></label>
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
          m.name = name;
          if (!state.history.length) { // opening balances only, before the first meeting is closed
            m.savings = Math.max(0, Math.round(Number(f.get('savings')) || 0));
            m.loan = Math.max(0, Math.round(Number(f.get('loan')) || 0));
          }
          save();
          render();
          toast(tt('saved_toast'));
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
        v.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => quick(id, b.dataset.q, Number(b.dataset.v || 0)); });
        v.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => removeOne(id, b.dataset.rm); });
        const phoneNow = () => {
          const digits = $('phone').value.replace(/\D/g, '').slice(-10);
          if (/^[6-9]\d{9}$/.test(digits) && m.phone !== digits) { m.phone = digits; save(); }
          return digits;
        };
        $('waBtn').onclick = () => {
          const digits = phoneNow();
          const to = /^[6-9]\d{9}$/.test(digits) ? '91' + digits : '';
          window.open(`https://wa.me/${to}?text=${encodeURIComponent(slip)}`, '_blank', 'noopener');
        };
        $('smsBtn').onclick = async () => {
          phoneNow();
          $('smsStatus').textContent = tt('sending');
          try {
            const res = await fetch('/api/sms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: $('phone').value.trim(), message: slip }) });
            const data = await res.json();
            $('smsStatus').textContent = res.status === 503 ? tt('sms_not_set') : data.message;
          } catch (e) { $('smsStatus').textContent = tt('cant_reach'); }
        };
      },
    };
  }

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
    const bars = hist.slice(0, 7).reverse().map((h) => ({ label: monthLabel(h.date), a: moneyIn(h.totals), b: h.totals.loan }));
    if (started) bars.push({ label: monthLabel(state.meeting.date), a: moneyIn(s.totals), b: s.totals.loan });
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
        <div class="card"><div class="card-head"><h3>${esc(tt('savings_growth'))}</h3></div>${lineChart(savingsSeries(s))}</div>
        <div class="card"><div class="card-head"><h3>${esc(tt('money_in_out'))}</h3>
          <div class="legend"><span><i style="background:var(--money)"></i>${esc(tt('money_in'))}</span><span><i style="background:var(--loan)"></i>${esc(tt('money_out'))}</span></div></div>
          ${bars.length ? barChart(bars) : `<div class="empty"><div class="big">📊</div>${esc(tt('chart_empty'))}</div>`}</div>
      </section>
      <section class="card mt">
        <div class="card-head"><h3>${esc(tt('past_meetings'))}</h3><div class="head-acts"><a class="btn ghost sm" href="#/register">${icon('register')}${esc(tt('nav_register'))}</a><button class="btn ghost sm" id="csvBtn">${icon('list')}${esc(tt('download_csv'))}</button></div></div>
        <div class="rows">
          ${started ? row(state.meeting, s.totals, state.group.openingCash, s.cash, true) : ''}
          ${hist.length ? hist.map((h) => row(h, h.totals, h.openingCash, h.closingCash, false)).join('') : `<div class="empty">${esc(tt('no_history'))}</div>`}
        </div>
      </section>`,
      bind() { $('csvBtn').onclick = downloadCsv; },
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
    const head = cols.map((c) => `<th scope="col" class="${c.live ? 'live' : ''}"><a href="${c.live ? '#/meeting' : '#/meetings/' + encodeURIComponent(c.id)}" title="${esc(fmtDate(c.date))}">
        ${c.live ? `<em>${esc(tt('now_col'))}</em>` : ''}<b>${esc(fmtDate(c.date, { day: 'numeric' }))}</b><small>${esc(fmtDate(c.date, { month: 'short' }))}</small>${c.notes ? icon('note') : ''}</a></th>`).join('');
    const mark = (c) => (c.state === 'saved' ? `<span class="tk">${icon('check')}</span><small>${esc(k(c.saving))}</small>`
      : c.state === 'absent' ? `<span class="tk">${icon('x')}</span>` : c.state === 'came' ? '<span class="tk">•</span>' : c.state === 'none' ? '' : '<span class="tk"></span>');
    const body = reg.rows.map((r) => {
      const m = memberOf(r.id);
      const cells = r.cells.map((c, i) => {
        if (cols[i].live && c.state !== 'saved' && c.state !== 'absent') {
          return `<td class="live ${c.state}"><button class="cell-btn" data-tick="${r.id}" aria-label="${esc(nm(m))}: ${esc(tt('add_saving', { v: R(g.monthlySaving) }))}"><span class="tk"></span><i>+</i></button></td>`;
        }
        return `<td class="${c.state}${cols[i].live ? ' live' : ''}">${mark(c)}</td>`;
      }).join('');
      return `<tr><th scope="row" class="who"><a href="#/members/${r.id}"><span class="avatar xs" style="background:${avatarColor(r.id)}">${esc(nm(m)[0])}</span><span class="nm">${esc(nm(m))}</span></a></th>${cells}<td class="reg-sum"><b>${r.saved}</b>/${r.of}</td></tr>`;
    }).join('');
    const foot = `<tr><th scope="row" class="who">${esc(tt('legend_saved'))}</th>${reg.footer.map((f, i) => `<td class="${cols[i].live ? 'live' : ''}"><b>${f.saved}</b><small>${esc(k(f.amount))}</small></td>`).join('')}<td class="reg-sum"></td></tr>`;
    return {
      title: tt('nav_register'),
      sub: tt('register_sub'),
      html: `
      <section class="card reg-card">
        <div class="card-head"><div><h3>${esc(g.name)}</h3><p class="hint">${esc(tt('tap_to_tick', { v: R(g.monthlySaving) }))}</p></div>
          <div class="legend reg-legend"><span><i class="lg saved">${icon('check')}</i>${esc(tt('legend_saved'))}</span><span><i class="lg came">•</i>${esc(tt('legend_came'))}</span><span><i class="lg absent">${icon('x')}</i>${esc(tt('absent'))}</span></div></div>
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
    const memberRows = ids.map((rid) => {
      const r = rows[rid];
      const st = !r ? 'none' : r.saving > 0 ? 'saved' : r.present === false ? 'absent' : '';
      const tags = r ? L.TYPES.filter((ty) => r[ty]).map((ty) => `<span class="tag ${ty}">${esc(I.typeWord(state.lang, ty))} ${R(r[ty])}</span>`).join('') : '';
      return `<div class="row rec-row ${st}"><span class="avatar" style="background:${avatarColor(rid)}">${esc(nameFor(rid)[0])}${st === 'saved' ? `<i class="ok">${icon('check')}</i>` : ''}</span>
        <div class="grow"><div class="title">${esc(nameFor(rid))} ${r ? statusPill(r.present) : ''}</div>${tags ? `<div class="tags">${tags}</div>` : ''}</div>
        ${r && r.savingsAfter !== undefined ? `<div class="end"><small>${esc(tt('total_saved'))}</small><div class="num">${R(r.savingsAfter)}</div>${r.loanAfter ? `<small>${esc(tt('loan_due'))} ${R(r.loanAfter)}</small>` : ''}</div>` : ''}</div>`;
    }).join('');
    const said = (h.batches || []).map((b) => `<div class="said"><div class="q">“${esc(b.text)}”</div>${tagsHtml(b.entries, b.attendance, 12)}</div>`).join('')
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
          <div class="acts"><a class="btn whatsapp" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}">${icon('sms')}${esc(tt('share_whatsapp'))}</a></div>
        </div>
      </section>
      <section class="g4 mt">
        ${statHtml('sky', 'users', tt('attendance'), `<span class="num">${t.present}/${count}</span>`, esc(tt('absent_count', { n: Math.max(0, count - t.present) })))}
        ${statHtml('money', 'piggy', tt('savings_collected'), `<span class="num">${R(t.saving)}</span>`, '')}
        ${statHtml('accent', 'repay', tt('repaid_today'), `<span class="num">${R(t.repay + t.interest)}</span>`, t.loan ? esc(tt('loans_today')) + ' ' + R(t.loan) : '')}
        ${statHtml('loan', 'wallet', tt('cash_after'), `<span class="num">${R(h.closingCash)}</span>`, `<span class="delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : '−'}${R(Math.abs(delta))}</span>`)}
      </section>
      <section class="g2 mt">
        <div class="card"><div class="card-head"><h3>${esc(tt('nav_members'))}</h3><span class="pill">${esc(tt('saved_of', { n: ids.filter((rid) => rows[rid] && rows[rid].saving > 0).length, t: count }))}</span></div><div class="rows">${memberRows}</div></div>
        <div class="side-col">
          ${notesHtml(h.notes)}
          <div class="card"><div class="card-head"><h3>${esc(tt('what_was_said'))}</h3>${icon('mic')}</div>${said || `<div class="empty">${esc(tt('no_entries_yet'))}</div>`}</div>
        </div>
      </section>`,
      bind() { bindNotes(h); },
    };
  }

  // Records for the bank or LokOS: this meeting per member, the savings register, then every meeting.
  function downloadCsv() {
    const g = state.group;
    const s = L.computeState(g, state.meeting);
    const q = (v) => {
      let t = String(v == null ? '' : v);
      if (typeof v === 'string' && /^[=+\-@]/.test(t)) t = "'" + t; // never run as a spreadsheet formula
      return `"${t.replace(/"/g, '""')}"`;
    };
    const row = (cells) => cells.map(q).join(',');
    const lines = [row([g.name, g.village, liveDate()]), ''];
    lines.push(row(['Member', 'Present', 'Saving', 'Repayment', 'Interest', 'New loan', 'Fine', 'Total saved', 'Loan due', 'Phone']));
    for (const m of g.members) {
      const r = s.rows[m.id];
      lines.push(row([m.name, r.attendance === true ? 'yes' : r.attendance === false ? 'no' : '', r.saving, r.repay, r.interest, r.loan, r.fine, r.savingsAfter, r.loanAfter, m.phone || '']));
    }
    const reg = L.registerData(g, state.meeting, state.history, 100000);
    const shown = reg.columns.map((c, i) => ({ c, i })).filter(({ c }) => !c.live || c.started);
    lines.push('', row(['Savings register', ...shown.map(({ c }) => c.date), 'Meetings saved']));
    for (const r of reg.rows) {
      const cells = shown.map(({ i }) => {
        const c = r.cells[i];
        return c.state === 'saved' ? c.saving : c.state === 'absent' ? 'absent' : c.state === 'came' ? 'present, no saving' : '';
      });
      lines.push(row([memberOf(r.id).name, ...cells, `${r.saved}/${r.of}`]));
    }
    lines.push('', row(['Meeting date', 'Present', 'Savings', 'Repaid', 'Interest', 'New loans', 'Fines', 'Cash before', 'Cash after', 'Notes']));
    const meetings = [...(state.meeting.started ? [{ date: state.meeting.date, totals: s.totals, openingCash: g.openingCash, closingCash: s.cash, notes: state.meeting.notes }] : []), ...state.history];
    for (const h of meetings) {
      const t = h.totals;
      lines.push(row([h.date, t.present, t.saving, t.repay, t.interest, t.loan, t.fine, Math.round(h.openingCash), Math.round(h.closingCash), h.notes || '']));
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
      <section class="card">
        <div class="card-head"><div><h3>${esc(tt('language'))}</h3><p class="hint">${esc(tt('language_sub'))}</p></div>${icon('globe')}</div>
        <div class="tiles">${I.LANGS.map((l) => `<button class="tile${l.code === state.lang ? ' on' : ''}" data-lang="${l.code}"><span class="tick">${icon('check')}</span><b>${esc(l.native)}</b><small>${esc(l.english)} · ${esc(l.speech)}</small></button>`).join('')}</div>
      </section>
      <section class="g2 mt">
        <div class="card">
          <div class="card-head"><h3>${esc(tt('voice'))}</h3>${icon('sound')}</div>
          <div class="switch-row"><span style="font-weight:600">${esc(tt('speak_replies'))}</span><button class="switch" id="speakSwitch" role="switch" aria-checked="${state.speak}" aria-label="${esc(tt('speak_replies'))}"></button></div>
          <div class="status-line${voice || !voiceKnown ? '' : ' off'}"><span class="dotc"></span>${esc(tt(voice || !voiceKnown ? 'voice_ok' : 'voice_missing', { lang: info.native }))}</div>
          <div class="status-line${SR ? '' : ' off'}"><span class="dotc"></span>${esc(tt(SR ? 'mic_ready' : 'mic_unsupported'))}</div>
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
      <section class="card mt">
        <div class="card-head"><h3>${esc(tt('group_settings'))}</h3>${icon('users')}</div>
        <form class="form" id="groupForm">
          <label class="field full">${esc(tt('group_name'))}<input name="name" value="${esc(g.name)}" required></label>
          <label class="field full">${esc(tt('village'))}<input name="village" value="${esc(g.village)}"></label>
          <label class="field">${esc(tt('fixed_saving'))}<input name="monthlySaving" type="number" min="1" value="${g.monthlySaving}" required></label>
          <label class="field">${esc(tt('interest_rate'))}<input name="interestRatePct" type="number" min="0" step="0.5" value="${g.interestRatePct}" required></label>
          <label class="field full">${esc(tt('meets_every'))}<select name="meetingFrequency">${freqOptions(g)}</select><small class="hint">${esc(tt('freq_hint'))}</small></label>
          <label class="field full">${esc(tt('cash_now'))}<input name="cashNow" type="number" min="0" value="${Math.round(L.computeState(g, state.meeting).cash)}"></label>
          <div class="full"><button class="btn dark">${icon('check')}${esc(tt('save'))}</button></div>
        </form>
      </section>
      <section class="card mt">
        <div class="card-head"><div><h3>${esc(tt('data_title'))}</h3><p class="hint">${esc(hasServer === false ? tt('data_device') : tt('data_server', { db: config.storage === 'json' ? 'JSON' : 'SQLite' }))}</p></div>${icon(hasServer === false ? 'device' : 'cloud')}</div>
        <div class="status-line${syncStatus === 'offline' ? ' off' : ''}"><span class="dotc"></span>${esc(tt('sync_' + syncStatus))}${lastSaved ? ' · ' + esc(lastSaved.toLocaleTimeString(I.locale(state.lang), { hour: '2-digit', minute: '2-digit' })) : ''}</div>
        <div class="btn-row mt"><button class="btn ghost sm" id="csvBtn2">${icon('list')}${esc(tt('download_csv'))}</button><a class="btn ghost sm" href="#/register">${icon('register')}${esc(tt('nav_register'))}</a></div>
      </section>
      <section class="card mt">
        <div class="card-head"><div><h3>${esc(tt('install_title'))}</h3><p class="hint">${esc(tt('install_sub'))}</p></div>${icon('device')}</div>
        ${isInstalled() ? `<div class="status-line"><span class="dotc"></span>${esc(tt('installed'))}</div>`
          : installPrompt ? `<button class="btn primary" id="installBtn">${icon('device')}${esc(tt('install_btn'))}</button>`
            : `<p class="hint install-how">${esc(tt('install_how'))}</p>`}
      </section>
      <section class="card mt">
        <div class="card-head"><h3>${esc(tt('how_to_speak'))} · ${esc(info.native)}</h3>${icon('mic')}</div>
        <div class="rows">${state.group.members.length ? '' : `<div class="empty">${esc(tt('members_needed'))}</div>`}${I.samples(state.lang, state.group).map((p) => `<div class="row"><span class="avatar" style="background:var(--accent-soft);color:var(--accent)">${icon('mic')}</span><div class="grow title">${esc(p)}</div><button class="btn ghost sm" data-try="${esc(p)}">${icon('play')}${esc(tt('try_it'))}</button></div>`).join('')}</div>
      </section>
      <section class="card mt">
        <div class="card-head"><div><h3>${esc(tt('start_over'))}</h3><p class="hint">${esc(tt('start_over_sub'))}</p></div><button class="btn danger" id="resetBtn">${icon('trash')}${esc(tt('start_over'))}</button></div>
      </section>`,
      bind(v) {
        v.querySelectorAll('[data-lang]').forEach((b) => { b.onclick = () => { setLang(b.dataset.lang); toast(I.langInfo(b.dataset.lang).native); }; });
        $('speakSwitch').onclick = () => { state.speak = !state.speak; if (!state.speak && 'speechSynthesis' in window) speechSynthesis.cancel(); save(); render(); toast(tt(state.speak ? 'replies_on' : 'replies_off')); };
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
          g.name = String(f.get('name')).trim() || g.name;
          g.village = String(f.get('village')).trim();
          g.monthlySaving = Math.max(1, Number(f.get('monthlySaving')) || g.monthlySaving);
          g.interestRatePct = Math.max(0, Number(f.get('interestRatePct')) || 0);
          if (FREQS.includes(f.get('meetingFrequency'))) g.meetingFrequency = f.get('meetingFrequency');
          // "cash now" includes today's entries, so keep today's movement and correct the opening amount
          const todayNet = L.computeState(g, state.meeting).cash - g.openingCash;
          if (f.get('cashNow') !== '') g.openingCash = Math.round(Number(f.get('cashNow')) || 0) - todayNet;
          save();
          render();
          toast(tt('saved_toast'));
        };
        v.querySelectorAll('[data-try]').forEach((b) => { b.onclick = () => { pendingPrefill = b.dataset.try; location.hash = '#/meeting'; }; });
        $('resetBtn').onclick = () => openModal(`
          <div><h3>${esc(tt('start_over_q'))}</h3><p class="hint" style="margin-top:6px">${esc(tt('start_over_sub'))}</p></div>
          <div class="modal-actions"><button class="btn ghost" data-a="no">${esc(tt('cancel'))}</button><button class="btn primary" data-a="yes">${icon('trash')}${esc(tt('start_over'))}</button></div>`, (b) => {
          b.querySelector('[data-a=no]').onclick = closeModal;
          b.querySelector('[data-a=yes]').onclick = () => {
            state = fresh(state.lang);
            location.hash = '#/home';
            lastTouched = new Set();
            feedSeen = 0;
            closeModal();
            save();
            render();
            toast(tt('start_over_done'));
          };
        });
      },
    };
  }

  function openLangPicker() {
    openModal(`
      <div><h3>${esc(tt('language'))}</h3><p class="hint" style="margin-top:6px">${esc(tt('language_sub'))}</p></div>
      <div class="tiles" style="grid-template-columns:1fr 1fr">${I.LANGS.map((l) => `<button class="tile${l.code === state.lang ? ' on' : ''}" data-lang="${l.code}"><span class="tick">${icon('check')}</span><b>${esc(l.native)}</b><small>${esc(l.english)}</small></button>`).join('')}</div>`, (b) => {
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
      </form>`, (b) => {
      const input = b.querySelector('#nameInput');
      input.focus();
      b.querySelector('#nameForm').onsubmit = (e) => {
        e.preventDefault();
        if (addMembers(input.value)) { closeModal(); render(); toast(tt('saved_toast')); }
      };
      const mic = b.querySelector('#nameMic');
      mic.onclick = () => listenOnce((text) => { input.value = P.cleanName(text) || text; }, (on) => {
        mic.classList.toggle('on', on);
        input.placeholder = on ? tt('say_name') : tt('member_name');
      });
    });
  }

  // ---------- first-run setup: language, group, members ----------
  function renderOnboarding() {
    const ob = $('onboard');
    if (state.onboarded) { ob.hidden = true; ob.innerHTML = ''; return; }
    ob.hidden = false;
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
        ${dots}
        <div class="ob-actions"><button class="btn primary lg" id="obNext">${esc(tt('next'))} ${icon('arrow')}</button></div>`;
    } else if (step === 1) {
      body = `
        <h1>${esc(tt('setup_group_title'))}</h1>
        <p>${esc(tt('setup_group_sub'))}</p>
        <form class="ob-panel ob-form" id="obGroup">
          <label class="ob-field full">${esc(tt('group_name'))}<input name="name" value="${esc(g.name)}" required autocomplete="off"></label>
          <label class="ob-field full">${esc(tt('village'))}<input name="village" value="${esc(g.village)}" autocomplete="off"></label>
          <label class="ob-field">${esc(tt('fixed_saving'))}<input name="monthlySaving" type="number" min="1" value="${g.monthlySaving}" required></label>
          <label class="ob-field">${esc(tt('interest_rate'))}<input name="interestRatePct" type="number" min="0" step="0.5" value="${g.interestRatePct}" required></label>
          <label class="ob-field full">${esc(tt('meets_every'))}<select name="meetingFrequency">${freqOptions(g)}</select></label>
          <label class="ob-field full">${esc(tt('cash_now'))}<input name="openingCash" type="number" min="0" value="${g.openingCash}"></label>
        </form>
        ${dots}
        <div class="ob-actions"><button class="btn glass lg" id="obBack">${icon('left')}${esc(tt('back'))}</button><button class="btn primary lg" id="obNext">${esc(tt('next'))} ${icon('arrow')}</button></div>`;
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
          <p class="ob-tip">${esc(tt('add_many_hint'))}</p>
          <div class="ob-names">${g.members.length ? g.members.map((m) => `<span class="ob-name"><i style="background:${avatarColor(m.id)}">${esc(nm(m)[0])}</i>${esc(nm(m))}<button data-del="${m.id}" aria-label="${esc(tt('remove_member'))}">×</button></span>`).join('') : `<span class="ob-tip">${esc(tt('no_members_yet'))}</span>`}</div>
        </div>
        ${dots}
        <div class="ob-actions"><button class="btn glass lg" id="obBack">${icon('left')}${esc(tt('back'))}</button><button class="btn primary lg" id="obNext" ${g.members.length ? '' : 'disabled'}>${esc(tt('finish'))} ${icon('arrow')}</button></div>`;
    }
    ob.innerHTML = `<div class="ob-card">${body}</div>`;
    const go = (n) => { state.setupStep = n; save(); renderOnboarding(); };
    ob.querySelectorAll('[data-lang]').forEach((b) => { b.onclick = () => { state.lang = b.dataset.lang; save(); renderOnboarding(); render(); }; });
    const keepGroup = (form) => {
      const f = new FormData(form);
      g.name = String(f.get('name')).trim();
      g.village = String(f.get('village')).trim();
      g.monthlySaving = Math.max(1, Math.round(Number(f.get('monthlySaving')) || 100));
      g.interestRatePct = Math.max(0, Number(f.get('interestRatePct')) || 0);
      g.meetingFrequency = FREQS.includes(f.get('meetingFrequency')) ? f.get('meetingFrequency') : 'monthly';
      g.openingCash = Math.max(0, Math.round(Number(f.get('openingCash')) || 0));
    };
    const back = $('obBack');
    if (back) back.onclick = () => { if (step === 1) keepGroup($('obGroup')); go(step - 1); };
    if (step === 0) $('obNext').onclick = () => go(1);
    if (step === 1) {
      const form = $('obGroup');
      const next = () => { if (!form.reportValidity()) return; keepGroup(form); go(2); };
      form.onsubmit = (e) => { e.preventDefault(); next(); };
      $('obNext').onclick = next;
    }
    if (step === 2) {
      const input = $('obNameInput');
      input.focus();
      $('obName').onsubmit = (e) => { e.preventDefault(); if (addMembers(input.value)) renderOnboarding(); else input.select(); };
      ob.querySelectorAll('[data-del]').forEach((b) => { b.onclick = () => { removeMember(b.dataset.del); renderOnboarding(); }; });
      $('obMic').onclick = () => listenOnce((text) => { if (addMembers(text)) renderOnboarding(); }, (on) => {
        const mic = $('obMic');
        if (mic) mic.classList.toggle('on', on);
        if ($('obNameInput')) $('obNameInput').placeholder = on ? tt('say_name') : tt('member_name');
      });
      $('obNext').onclick = () => { state.onboarded = true; state.setupStep = 0; save(); location.hash = '#/meeting'; render(); };
    }
  }


  // ---------- shell and router ----------
  const NAV = [['home', 'home', 'nav_home'], ['meeting', 'mic', 'nav_meeting'], ['register', 'register', 'nav_register'],
    ['members', 'users', 'nav_members'], ['reports', 'chart', 'nav_reports'], ['settings', 'settings', 'nav_settings']];
  const TABS = ['home', 'register', 'meeting', 'members', 'reports']; // phone tab bar; settings sits in the top bar
  function route() {
    const [page, id] = location.hash.replace(/^#\/?/, '').split('/');
    return { page: page || 'home', id };
  }
  let lastRouteKey = '';
  function renderShell(page) {
    const nav = page === 'meetings' ? 'reports' : page;
    document.documentElement.lang = state.lang;
    $('brandTag').textContent = tt('tagline');
    const liveCount = state.meeting.batches.length;
    $('sideNav').innerHTML = NAV.map(([key, ic, label]) => `<a class="nav-item${nav === key ? ' active' : ''}" href="#/${key}">${icon(ic)}<span>${esc(tt(label))}</span>${key === 'meeting' && liveCount ? `<span class="badge">${liveCount}</span>` : ''}</a>`).join('');
    $('tabBar').innerHTML = TABS.map((t) => NAV.find((n) => n[0] === t)).map(([key, ic, label]) => key === 'meeting'
      ? `<a class="tab center${nav === key ? ' active' : ''}" href="#/meeting" data-center="1"><span class="bubble-mic">${icon('mic')}</span><span>${esc(tt(label))}</span></a>`
      : `<a class="tab${nav === key ? ' active' : ''}" href="#/${key}">${icon(ic)}<span>${esc(tt(label))}</span></a>`).join('');
    $('tabBar').querySelector('[data-center]').onclick = (e) => { if (route().page === 'meeting') { e.preventDefault(); toggleMic(); } };
    const g = state.group;
    $('sideGroup').hidden = !g.name;
    $('sideGroup').innerHTML = `<b>${esc(g.name)}</b><span>${esc(g.village)}</span><div class="avatars">${g.members.slice(0, 6).map((m) => `<i style="background:${avatarColor(m.id)}">${esc(nm(m)[0])}</i>`).join('')}${g.members.length > 6 ? `<i style="background:var(--ink);color:var(--bg)">+${g.members.length - 6}</i>` : ''}</div>`;
    $('langBtn').innerHTML = `${icon('globe')}<span class="lbl">${esc(I.langInfo(state.lang).native)}</span>`;
    $('speakBtn').innerHTML = icon(state.speak ? 'sound' : 'mute');
    $('speakBtn').setAttribute('aria-pressed', String(state.speak));
    $('themeBtn').innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon');
    $('settingsBtn').innerHTML = icon('settings');
    $('settingsBtn').setAttribute('aria-label', tt('nav_settings'));
    $('settingsBtn').classList.toggle('on', nav === 'settings');
    paintSync();
    $('fab').innerHTML = icon('mic');
    $('fab').hidden = page === 'meeting';
  }

  function render() {
    const { page, id } = route();
    renderShell(page);
    const view = $('view');
    const builder = { home: homePage, meeting: meetingPage, register: registerPage, members: id ? () => memberPage(id) : membersPage,
      meetings: id ? () => meetingRecordPage(decodeURIComponent(id)) : reportsPage, reports: reportsPage, settings: settingsPage }[page] || homePage;
    chartId = 0;
    const pageData = builder();
    const key = page + '/' + (id || '');
    const entering = key !== lastRouteKey;
    view.classList.remove('enter');
    view.innerHTML = pageData.html;
    if (entering) {
      void view.offsetWidth;
      view.classList.add('enter');
      window.scrollTo(0, 0);
      lastRouteKey = key;
    }
    $('pageTitle').textContent = pageData.title;
    $('pageSub').textContent = pageData.sub || '';
    document.title = `${pageData.title} · Baithak`;
    if (pageData.bind) pageData.bind(view);
    animateCounts(view, entering);
    feedSeen = state.feed.length;
    renderOnboarding();
  }

  // ---------- global controls ----------
  $('langBtn').onclick = openLangPicker;
  $('speakBtn').onclick = () => { state.speak = !state.speak; if (!state.speak && 'speechSynthesis' in window) speechSynthesis.cancel(); save(); render(); toast(tt(state.speak ? 'replies_on' : 'replies_off')); };
  $('themeBtn').onclick = () => { setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); render(); };
  $('fab').onclick = toggleMic;
  window.addEventListener('hashchange', () => { if (route().page !== 'members') lastTouched = new Set(); render(); });
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && e.ctrlKey && state.onboarded) { e.preventDefault(); toggleMic(); }
  });

  if (!location.hash) location.replace('#/home');
  if (loaded) {
    render();
    syncStart(true);
  } else {
    // A new phone: wait a moment for the server, so a group set up on another device opens straight away.
    Promise.race([syncStart(false), new Promise((r) => setTimeout(r, 1500))]).then(() => render());
  }
  setInterval(poll, 10000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  window.addEventListener('online', poll);
  window.addEventListener('storage', (e) => { if (e.key === SYNC_KEY) setTimeout(poll, 100); });
  $('modal').addEventListener('close', () => { if (pendingRemote) setTimeout(poll, 200); });

  // Installable app: a service worker keeps a copy of the app so it opens without internet.
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => { /* still works as a web page */ }); });
  }
  window.addEventListener('beforeinstallprompt', (e) => { installPrompt = e; if (route().page === 'settings') render(); });
  window.addEventListener('appinstalled', () => { installPrompt = null; toast(tt('installed')); if (route().page === 'settings') render(); });
})();
