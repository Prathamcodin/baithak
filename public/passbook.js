// The voice passbook: one member's balance after a meeting, carried inside the link itself
// (passbook.html#...), so it opens on any phone with no account and no server, and is read aloud in
// her language. The app uses encode() and make() to build the links; passbook.html shows them.
// Everything read from a link is checked and shown as text only, never as HTML.
(function (root) {
  'use strict';
  const TYPES = ['saving', 'repay', 'interest', 'loan', 'fine', 'withdraw'];
  const LANGS = ['en', 'hi', 'mr', 'bn', 'ta', 'te', 'kn'];

  function toB64url(text) {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromB64url(text) {
    const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  }

  const str = (v, max) => typeof v === 'string' && v.length <= max;
  const amount = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e9;
  function valid(d) {
    if (!d || typeof d !== 'object' || d.v !== 1 || !LANGS.includes(d.l) || !str(d.g, 120) || !/^\d{4}-\d{2}-\d{2}$/.test(d.d || '')) return false;
    if (!d.m || !str(d.m.name, 80) || (d.m.names && (typeof d.m.names !== 'object' || Object.values(d.m.names).some((n) => !str(n, 80))))) return false;
    if (!d.e || typeof d.e !== 'object' || Object.entries(d.e).some(([k, v]) => !TYPES.includes(k) || !amount(v))) return false;
    if (!amount(d.s) || !amount(d.o)) return false;
    return d.k === undefined || d.k === '' || /^[0-9A-F]{4}-[0-9A-F]{4}$/.test(d.k);
  }

  // The passbook of one member at one meeting. row: her line of that meeting (savingsAfter, loanAfter, amounts).
  function make(opts) {
    const { lang, groupName, date, member, row, seal } = opts;
    const e = {};
    for (const t of TYPES) if (row[t] > 0) e[t] = Math.round(row[t]);
    const names = {};
    for (const [k, v] of Object.entries(member.names || {})) if (LANGS.includes(k) && v) names[k] = String(v).slice(0, 80);
    return { v: 1, l: lang, g: String(groupName || '').slice(0, 120), d: date, m: { name: String(member.name).slice(0, 80), names },
      e, s: Math.max(0, Math.round(row.savingsAfter || 0)), o: Math.max(0, Math.round(row.loanAfter || 0)), k: seal || '' };
  }
  const encode = (d) => toB64url(JSON.stringify(d));
  // "#<data>" or "#<data>.<signature>"; the signature is kept as d.sig for the check with the server.
  function decode(text) {
    try {
      const [payload, sig] = String(text || '').replace(/^#/, '').split('.');
      const d = JSON.parse(fromB64url(payload));
      if (!valid(d)) return null;
      if (sig && /^[0-9a-f]{32}$/.test(sig)) Object.defineProperty(d, 'sig', { value: { payload, sig } }); // not part of the data
      return d;
    } catch (e) {
      return null;
    }
  }

  // The sentences of a passbook in one language: for the screen, or for reading aloud.
  function sentences(I, d, lang, forSpeech) {
    const group = { members: [{ id: 'x', name: d.m.name, names: d.m.names || {} }] };
    const note = (code, p) => I.noteText(lang, { code, p }, group, forSpeech);
    const money = (n) => (forSpeech ? `${n} ${I.rupeeWord(lang)}` : I.rupees(n));
    const list = TYPES.filter((t) => d.e[t]).map((t) => `${I.typeWord(lang, t)} ${money(d.e[t])}`).join(', ');
    const out = [note('pb_hello', { m: 'x', date: d.d }), list ? note('pb_today', { list }) : note('pb_nothing', {})];
    out.push(d.o ? note('pb_totals', { saved: d.s, due: d.o }) : note('pb_noloan', { saved: d.s }));
    if (d.k && !forSpeech) out.push(note('pb_seal', { code: d.k }));
    return out;
  }

  // passbook.html
  function start() {
    const I = root.BaithakI18n;
    const $ = (id) => document.getElementById(id);
    const d = decode(location.hash);
    if (!d) { $('pbBody').textContent = I.t('hi', 'pb_bad') + ' · ' + I.t('en', 'pb_bad'); $('pbListen').hidden = true; $('pbWrong').hidden = true; return; }
    let lang = d.l;
    // Checked with the group's book on the server: 'ok', 'bad' (made up or changed), or 'none' (no signature,
    // or the server cannot be reached). Never shown as genuine unless the server said so.
    let check = d.sig ? 'wait' : 'none';
    let latest = ''; // 'old': genuine, but the group has met since
    const showCheck = () => {
      const el = $('pbCheck');
      el.className = 'pb-check ' + check;
      el.textContent = check === 'old'
        ? I.noteText(lang, { code: 'pb_check_old', p: { date: latest } }, { members: [] })
        : I.t(lang, { wait: 'pb_checking', ok: 'pb_check_ok', bad: 'pb_check_bad', none: 'pb_check_none' }[check]);
      $('pbCard').classList.toggle('forged', check === 'bad');
    };
    if (d.sig) {
      fetch('api/passbook/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ p: d.sig.payload, s: d.sig.sig }) })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          check = j && j.ok === true ? 'ok' : j && j.ok === false ? 'bad' : 'none';
          if (check === 'ok' && typeof j.latest === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(j.latest) && j.latest > d.d) { check = 'old'; latest = j.latest; }
          showCheck();
        })
        .catch(() => { check = 'none'; showCheck(); });
    }
    const show = () => {
      document.documentElement.lang = lang;
      document.title = I.t(lang, 'pb_title') + ' · ' + (d.m.names && d.m.names[lang] ? d.m.names[lang] : d.m.name);
      $('pbGroup').textContent = d.g;
      $('pbName').textContent = d.m.names && d.m.names[lang] ? d.m.names[lang] : d.m.name;
      const body = $('pbBody');
      body.textContent = '';
      for (const line of sentences(I, d, lang, false)) { const p = document.createElement('p'); p.textContent = line; body.appendChild(p); }
      if (d.k) { const s = document.createElement('p'); s.className = 'pb-small'; s.textContent = I.t(lang, 'pb_seal_note'); body.appendChild(s); }
      showCheck();
      $('pbListen').textContent = '🔊 ' + I.t(lang, 'pb_listen');
      $('pbVoice').textContent = '';
      // "This is wrong": WhatsApp opens with a message in her language and this passbook's link, for the
      // chat it came from. No number is in the link, so it never goes anywhere she did not pick.
      const who = d.m.names && d.m.names[lang] ? d.m.names[lang] : d.m.name;
      const msg = I.t(lang, 'pb_wrong_msg', { name: who, date: d.d }) + '\n' + location.href;
      $('pbWrong').href = 'https://wa.me/?text=' + encodeURIComponent(msg);
      $('pbWrong').textContent = '✗ ' + I.t(lang, 'pb_wrong');
      for (const b of document.querySelectorAll('[data-pb-lang]')) b.classList.toggle('on', b.dataset.pbLang === lang);
    };
    const langs = $('pbLangs');
    for (const l of I.LANGS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.pbLang = l.code;
      b.textContent = l.native;
      b.onclick = () => { lang = l.code; if ('speechSynthesis' in window) speechSynthesis.cancel(); show(); };
      langs.appendChild(b);
    }
    $('pbListen').onclick = () => {
      if (!('speechSynthesis' in window)) { $('pbVoice').textContent = I.t(lang, 'voice_missing', { lang: I.langInfo(lang).native }); return; }
      const code = I.langInfo(lang).speech;
      let chosen = {};
      try { chosen = JSON.parse(localStorage.getItem('baithak.voice')) || {}; } catch (e) { chosen = {}; }
      const voice = I.pickVoice(speechSynthesis.getVoices(), lang, chosen[lang]); // the same voice as the app on this phone
      if (!voice && speechSynthesis.getVoices().length) $('pbVoice').textContent = I.t(lang, 'voice_missing', { lang: I.langInfo(lang).native });
      speechSynthesis.cancel();
      // A member who cannot read hears the warning first, before any of the numbers.
      const warn = check === 'bad' ? [I.t(lang, 'pb_check_bad').replace(/^✗\s*/, '')]
        : check === 'old' ? [I.noteText(lang, { code: 'pb_check_old', p: { date: latest } }, { members: [] }, true).replace(/^✓\s*/, '')]
          : check === 'none' ? [I.t(lang, 'pb_check_none')] : []; // anyone can make an unsigned link: she hears that it was not checked
      const u = new SpeechSynthesisUtterance(warn.concat(sentences(I, d, lang, true)).join(' '));
      u.lang = code;
      if (voice) u.voice = voice;
      u.rate = I.voiceTone.rate - 0.03; // a balance is read a little slower
      u.pitch = I.voiceTone.pitch;
      speechSynthesis.speak(u);
    };
    show();
    // Another passbook opened in the same tab changes only the part after #: show that one instead.
    window.addEventListener('hashchange', () => location.reload());
  }

  const api = { make, encode, decode, sentences, TYPES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.BaithakPassbook = api;
    if (typeof document !== 'undefined' && document.getElementById('pbBody')) start();
  }
})(typeof window !== 'undefined' ? window : globalThis);
