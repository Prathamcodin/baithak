// Baithak server: serves the web app, keeps the group's ledger in a database
// and sends optional SMS. No dependencies and no keys needed to start.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const net = require('net');
const zlib = require('zlib');
const { openStore, BadState } = require('./db');
const G = require('./google.js');
const L = require('./public/ledger.js');
const I = require('./public/i18n.js');

// `npm start` reads the settings in a .env file next to this one. Settings already in the real
// environment (Docker, a cloud host) win. Only when run directly: tests that load this file keep
// their own settings.
if (require.main === module && typeof process.loadEnvFile === 'function') {
  const envFile = path.join(__dirname, '.env');
  if (fs.existsSync(envFile)) {
    try { process.loadEnvFile(envFile); } catch (e) { console.error(`Could not read ${envFile}: ${e.message}`); process.exit(1); }
  }
} else if (require.main === module && fs.existsSync(path.join(__dirname, '.env'))) {
  // Without this, the PIN and the speech limits in .env would be quietly left out.
  console.error(`This Node.js (${process.version}) cannot read .env: use Node 20.12 or newer, or set the settings in the environment.`);
  process.exit(1);
}

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const SMS_API_KEY = process.env.SMS_API_KEY || '';
const SMS_API_URL = process.env.SMS_API_URL || '';
// Optional. When set, the ledger, speech and SMS need this PIN (sent by the app as X-Baithak-Pin).
const ACCESS_PIN = process.env.ACCESS_PIN || '';
const MIN_PIN = 8;
// Without ACCESS_PIN the ledger is open to whoever reaches it, so it then listens on this computer only,
// unless ALLOW_NO_PIN=1 says the network is trusted (a demo on your own Wi-Fi). HOST overrides both.
const ALLOW_NO_PIN = /^(1|true|yes)$/i.test(process.env.ALLOW_NO_PIN || '');
const HOST = process.env.HOST || (ACCESS_PIN || ALLOW_NO_PIN ? '0.0.0.0' : '127.0.0.1');
// Optional. With a Wispr Flow API key the app sends meeting audio to Wispr Flow for speech-to-text;
// without one it uses the browser's own speech recognition. The key never leaves the server.
const WISPR_API_KEY = process.env.WISPR_API_KEY || '';
const PASSBOOK_KEY = process.env.PASSBOOK_KEY || ''; // optional: 64 hex characters; otherwise a key is kept in the data folder
const WISPR_API_URL = process.env.WISPR_API_URL || 'https://platform-api.wisprflow.ai/api/v1/dash/api';
const dailyLimit = Number(process.env.WISPR_DAILY_LIMIT);
const WISPR_DAILY_LIMIT = Number.isFinite(dailyLimit) && dailyLimit > 0 ? Math.floor(dailyLimit) : 1000;
// Optional. With a Sarvam AI key the app can listen through Sarvam (saaras) and speak replies in a
// natural Indian voice (bulbul). Both are off without it. The key never leaves the server.
const SARVAM_API_KEY = process.env.SARVAM_API_KEY || '';
const SARVAM_URL = process.env.SARVAM_URL || 'https://api.sarvam.ai';
const posInt = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : d; };
// Each day at most this many sentences heard and this many characters spoken, so a public link
// cannot spend the group's credit: about ₹12 and ₹45 a day at Sarvam's pay-as-you-go prices.
const SARVAM_DAILY_LIMIT = posInt(process.env.SARVAM_DAILY_LIMIT, 300);
const SARVAM_DAILY_CHARS = posInt(process.env.SARVAM_DAILY_CHARS, 15000);
const SARVAM_STT_MODEL = process.env.SARVAM_STT_MODEL || 'saaras:v4';
const SARVAM_STT_MODE = process.env.SARVAM_STT_MODE || 'codemix'; // Hinglish keeps its English words in Latin letters
const SARVAM_TTS_MODEL = process.env.SARVAM_TTS_MODEL || 'bulbul:v3';
const SARVAM_SPEAKER = process.env.SARVAM_SPEAKER || 'priya';
// Optional. With a Gnani key (Vachana API, model prisma-v3.0) the app can also listen through Gnani: the next
// engine after Sarvam. On the same 256 recordings it was as accurate as Sarvam (245 vs 246 fully right) and
// answered in about 0.4 s (eval/speech-gnani.py). Its own daily limit, so it cannot spend the group's credit.
const GNANI_API_KEY = process.env.GNANI_API_KEY || '';
const GNANI_URL = process.env.GNANI_URL || 'https://api.vachana.ai/stt/v3';
const GNANI_DAILY_LIMIT = posInt(process.env.GNANI_DAILY_LIMIT, 300);
const GNANI_STT_MODEL = process.env.GNANI_STT_MODEL || 'prisma-v3.0';
// Optional, for whoever runs the server: which speech engines every phone may use, and in which order.
//   SPEECH_OFF=sarvam,wisprbox     removed for everyone (wispr, sarvam, google, live, gemini, browser, clips, phone, wisprbox)
//   SPEECH_ORDER=sarvam,google,live,browser   the listening order;  VOICE_ORDER=sarvam,google,clips,phone   the speaking order
//   THINK_ORDER=parser,gemini      parser first, Gemini only for what it could not read; gemini,parser asks Gemini first
// "wispr" and "sarvam" are also refused by the server itself. Unknown names are ignored.
const SPEECH_NAMES = ['wispr', 'sarvam', 'gnani', 'google', 'live', 'gemini', 'browser', 'clips', 'phone', 'wisprbox'];
const nameList = (v, allowed) => [...new Set(String(v || '').toLowerCase().split(/[\s,]+/).filter((n) => allowed.includes(n)))];
const SPEECH_OFF = nameList(process.env.SPEECH_OFF, SPEECH_NAMES);
// Gemini Live comes after the phone's own recogniser: it records the whole sentence before sending it, so
// it was the slowest way to listen whenever it came first.
const SPEECH_ORDER = nameList(process.env.SPEECH_ORDER, ['wispr', 'sarvam', 'gnani', 'google', 'browser', 'live']);
const VOICE_ORDER = nameList(process.env.VOICE_ORDER, ['sarvam', 'google', 'clips', 'phone']);
const THINK_ORDER = nameList(process.env.THINK_ORDER, ['parser', 'gemini']);
// Names the app may be opened at without a PIN, besides localhost and IP addresses, e.g. "baithak.example.org".
const ALLOWED_HOSTS = String(process.env.ALLOWED_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
// Behind one reverse proxy (nginx, a tunnel, a cloud host), TRUST_PROXY=1 makes the limits count each
// phone (the address the proxy saw) instead of the proxy itself.
const TRUST_PROXY = /^(1|true|yes)$/i.test(process.env.TRUST_PROXY || '');
const LANG_CODES = I.LANGS.map((l) => l.code);
// Words Wispr Flow should spell the way the parser knows them.
const SHG_WORDS = ['bachat', 'kist', 'byaaj', 'loan', 'jurmana', 'haazir', 'gairhaazir', 'baithak', 'hisaab', 'nikale', 'wapas',
  'बचत', 'किस्त', 'ब्याज', 'लोन', 'जुर्माना', 'हाज़िर', 'गैरहाज़िर', 'बैठक', 'हिसाब', 'निकाले', 'वापस'];
// The first save of a ledger with years of meetings is large; later saves send only what changed.
const MAX_BODY = 12 * 1024 * 1024;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

// Sent with every response: scripts, fonts and data only from this server,
// no framing by other sites, no guessing of file types, no address sent on to other sites.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self' wss://generativelanguage.googleapis.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=15552000', // browsers ignore it over plain http
  'Permissions-Policy': 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)',
  // Another site's window or page cannot reach into Baithak's, or load its files and data.
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

function send(res, status, headers, body) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(body);
}
function sendJson(res, status, body) {
  send(res, status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(body));
}

// Collects the raw bytes first, so a Hindi letter split across two network chunks stays whole.
function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      // Far past the limit: the 413 has long been sent, so the rest is no longer read at all.
      if (tooBig) { if (size > limit + 1048576) req.destroy(); return; }
      if (size > limit) {
        // Answer 413 at once, but keep reading (and dropping) the rest: destroying the
        // request here reset the connection, so the app never saw the 413.
        tooBig = true;
        chunks.length = 0;
        reject(Object.assign(new Error('Too large.'), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooBig) return;
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(Object.assign(new Error('Bad JSON.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

// ---------- who is asking ----------
// The address limits are counted against. One home or phone is given a whole /64 of IPv6
// addresses, so IPv6 counts per /64. With TRUST_PROXY the proxy's last X-Forwarded-For entry is used.
// The header is believed only when the connection itself comes from this machine or a private network
// (where a reverse proxy or tunnel sits): a phone reaching the port directly cannot make up an address.
const PROXY_PEER = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd][0-9a-f]{2}:)/i;
function clientKey(req, trustProxy) {
  const peer = String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/i, '');
  const fwd = trustProxy && PROXY_PEER.test(peer) && req.headers['x-forwarded-for'];
  const last = fwd ? String(fwd).split(',').pop().trim() : '';
  return ipKey(net.isIP(last) ? last : req.socket.remoteAddress); // junk falls back to the socket
}
// On Vercel the platform itself sets X-Real-IP and X-Forwarded-For (a phone cannot put its own there),
// so the speech limits count each phone, not the platform's proxy.
function platformClient(req) {
  const given = String(req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0]).trim();
  return ipKey(net.isIP(given) ? given : req.socket && req.socket.remoteAddress);
}
function ipKey(raw) {
  let ip = String(raw || '').trim().toLowerCase().replace(/%.*$/, '');
  if (/^::ffff:\d+\.\d+\.\d+\.\d+$/.test(ip)) ip = ip.slice(7); // an IPv4 address written the IPv6 way
  if (!ip.includes(':')) return ip || '?';
  const [head, tail] = ip.split('::');
  const a = head ? head.split(':') : [];
  const b = tail === undefined ? [] : tail ? tail.split(':') : [];
  const full = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

function hostName(raw) {
  const v = String(raw || '').trim().toLowerCase();
  if (v.startsWith('[')) return v.slice(0, v.indexOf(']') + 1);
  return v.replace(/:\d*$/, '');
}
// Without a PIN, the ledger answers only at this machine's own names and addresses, so a page on some
// other site cannot reach it by pointing its own name at this machine (DNS rebinding).
function hostAllowed(name, extra) {
  if (!name) return false;
  if (name === 'localhost' || name.endsWith('.localhost')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(name) || /^\[[0-9a-f:.]+\]$/.test(name)) return true; // an address, not a name
  return extra.some((h) => (h.startsWith('.') ? name === h.slice(1) || name.endsWith(h) : name === h));
}
// A change must come from the app's own page: another site cannot send one from a visitor's browser.
function sameOrigin(req, trustProxy) {
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true; // not sent: not a cross-site browser request, and only JSON is taken
  let o;
  try { o = new URL(origin); } catch (e) { return false; }
  const host = String((trustProxy && req.headers['x-forwarded-host']) || req.headers.host || '').split(',')[0].trim().toLowerCase();
  return o.host.toLowerCase() === host;
}
const isJson = (req) => /^application\/json\s*(;|$)/i.test(String(req.headers['content-type'] || ''));
const digest = (v) => crypto.createHash('sha256').update(String(v || '')).digest();
const samePin = (given, pin) => crypto.timingSafeEqual(digest(given), digest(pin));

// Times of recent events per client, kept only as long as they count.
function recent(map, key, windowMs) {
  const since = Date.now() - windowMs;
  const list = (map.get(key) || []).filter((t) => t > since);
  if (list.length) map.set(key, list); else map.delete(key);
  return list;
}
function note(map, key, windowMs) {
  const list = recent(map, key, windowMs);
  list.push(Date.now());
  map.delete(key);
  map.set(key, list); // last used goes last
  if (map.size > 5000) for (const k of map.keys()) { map.delete(k); if (map.size <= 4000) break; } // the oldest go first
}

// ---------- speech ----------
// Wispr Flow takes 16 kHz mono 16-bit PCM WAV. The whole file is checked here, so nothing else, and
// nothing long, can spend the group's Wispr Flow credits. Returns the seconds of sound, or -1.
function wavSeconds(buf) {
  if (buf.length < 44 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WAVE') return -1;
  let fmt = null;
  for (let at = 12; at + 8 <= buf.length;) {
    const id = buf.toString('latin1', at, at + 4);
    const size = buf.readUInt32LE(at + 4);
    if (id === 'fmt ' && size >= 16 && at + 24 <= buf.length) {
      fmt = { format: buf.readUInt16LE(at + 8), channels: buf.readUInt16LE(at + 10), rate: buf.readUInt32LE(at + 12), bits: buf.readUInt16LE(at + 22) };
    } else if (id === 'data') {
      if (!fmt || fmt.format !== 1 || fmt.channels !== 1 || fmt.rate !== 16000 || fmt.bits !== 16) return -1;
      return (buf.length - at - 8) / 32000; // every byte sent counts, whatever the header claims
    }
    at += 8 + size + (size % 2);
  }
  return -1;
}

// Members' names (every script and nickname) and the SHG money words: sent as dictionary words, so
// the recogniser spells them the way the ledger has them.
// Without a ledger here (speech only, on Vercel) the phone sends its members' names along instead.
function speechWords(store, max, sent) {
  const live = store.live();
  const names = [];
  for (const m of (live && live.group.members) || []) names.push(m.name, ...Object.values(m.names || {}), ...(m.aliases || []));
  const fromPhone = Array.isArray(sent) ? sent.slice(0, 300).filter((w) => typeof w === 'string').map((w) => w.trim()).filter((w) => w.length <= 64) : [];
  return [...new Set([...names, ...fromPhone, ...SHG_WORDS].filter((w) => typeof w === 'string' && w))].slice(0, max);
}
const bcp47 = (lang) => `${lang}-IN`;

// Sarvam keeps its own daily count, apart from Wispr Flow's, so one running out leaves the other.
function sarvamDay(limits) {
  const today = L.localDate();
  if (limits.sarvamDay !== today) { limits.sarvamDay = today; limits.sarvamHeard = 0; limits.sarvamChars = 0; limits.gnaniHeard = 0; }
  // Google and Gemini count apart too: sentences heard, characters spoken, sentences understood, Live sessions
  if (limits.googleDay !== today) { limits.googleDay = today; limits.googleHeard = 0; limits.googleChars = 0; limits.thinkCount = 0; limits.liveCount = 0; }
}
const speechLimits = () => ({ stt: new Map(), sttDay: '', sttCount: 0, tts: new Map(), sarvamDay: '', sarvamHeard: 0, sarvamChars: 0, gnaniHeard: 0,
  googleDay: '', googleHeard: 0, googleChars: 0, thinkCount: 0, liveCount: 0, think: new Map(), live: new Map() });

// POST /api/stt {audio: base64 16 kHz WAV, lang, engine}: speech-to-text through Wispr Flow (the
// default), Sarvam (engine "sarvam") or Google Chirp 3 (engine "google"), whichever the app's order picked.
async function handleStt(ctx, req, res) {
  const { store, wispr, sarvam, gnani, google, limits } = ctx;
  let engine = 'wispr';
  let body;
  try {
    body = await readJson(req, 4 * 1024 * 1024); // about a minute and a half of 16 kHz audio
  } catch (e) {
    return sendJson(res, e.status || 400, { error: 'Bad request.' });
  }
  if (body && (body.engine === 'sarvam' || body.engine === 'gnani' || body.engine === 'google')) engine = body.engine;
  else if (body && body.engine !== undefined && body.engine !== 'wispr') return sendJson(res, 400, { error: 'engine must be wispr, sarvam, gnani or google.' });
  if (engine === 'wispr' && !wispr.key) return sendJson(res, 503, { error: 'Wispr Flow key not set.' });
  if (engine === 'sarvam' && !sarvam.key) return sendJson(res, 503, { error: 'Sarvam key not set.' });
  if (engine === 'gnani' && !gnani.key) return sendJson(res, 503, { error: 'Gnani key not set.' });
  if (engine === 'google' && !google.stt) return sendJson(res, 503, { error: 'Google Speech-to-Text is not set up (key or service account, and project).' });
  const audio = body && typeof body.audio === 'string' ? body.audio : '';
  if (!audio || audio.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(audio)) return sendJson(res, 400, { error: 'audio must be base64 WAV.' });
  const wav = Buffer.from(audio, 'base64');
  const seconds = wavSeconds(wav);
  if (seconds < 0) return sendJson(res, 400, { error: 'audio must be 16 kHz mono 16-bit WAV.' });
  if (seconds < 0.25 || seconds > 60) return sendJson(res, 400, { error: 'audio must be between a quarter of a second and a minute long.' });
  // Sarvam's quick API is for speech under 30 seconds; a longer piece would be refused after being paid for.
  if (engine === 'sarvam' && seconds > 30) return sendJson(res, 400, { error: 'audio must be at most 30 seconds for Sarvam.' });
  if (engine === 'gnani' && seconds > 30) return sendJson(res, 400, { error: 'audio must be at most 30 seconds for Gnani.' });
  const today = L.localDate();
  if (limits.sttDay !== today) { limits.sttDay = today; limits.sttCount = 0; }
  sarvamDay(limits);
  if (engine === 'wispr' && limits.sttCount >= wispr.daily) return sendJson(res, 429, { error: 'Speech limit for today reached.', daily: true });
  if (engine === 'sarvam' && limits.sarvamHeard >= sarvam.daily) return sendJson(res, 429, { error: 'Sarvam speech limit for today reached.', daily: true });
  if (engine === 'gnani' && limits.gnaniHeard >= gnani.daily) return sendJson(res, 429, { error: 'Gnani speech limit for today reached.', daily: true });
  if (engine === 'google' && limits.googleHeard >= google.daily) return sendJson(res, 429, { error: 'Google speech limit for today reached.', daily: true });
  const who = ctx.client(req);
  if (recent(limits.stt, '*', 60000).length >= 60 || recent(limits.stt, who, 60000).length >= 15) {
    return sendJson(res, 429, { error: 'Too many requests. Try again in a minute.' });
  }
  note(limits.stt, '*', 60000);
  note(limits.stt, who, 60000);
  const lang = LANG_CODES.includes(body.lang) ? body.lang : 'hi';
  if (engine === 'sarvam') {
    limits.sarvamHeard++;
    return sarvamStt(ctx, res, wav, lang, body.words);
  }
  if (engine === 'gnani') {
    limits.gnaniHeard++;
    return gnaniStt(ctx, res, wav, lang, body.words);
  }
  if (engine === 'google') {
    limits.googleHeard++;
    return googleCall(res, 'Google Speech-to-Text', async () => {
      const out = await G.chirpStt(google, wav, lang, speechWords(store, 500, body.words));
      if (out.status !== 200) return out;
      const { said, ...rest } = out.body;
      return { status: 200, body: { ...rest, language: LANG_CODES.includes(said) ? said : lang } };
    });
  }
  limits.sttCount++;
  // People mix English into every language here ("Sunita 100 saving"), so English is always allowed.
  const language = lang === 'en' ? ['en', 'hi'] : [lang, 'en'];
  const dictionary = speechWords(store, 300, body.words);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(wispr.url, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${wispr.key}` },
      body: JSON.stringify({ audio, language, context: { app: { name: 'Baithak', type: 'other' }, dictionary_context: dictionary } }),
    });
    let data = null;
    try { data = await r.json(); } catch (e) { /* not JSON */ }
    if (r.status === 401 || r.status === 403) return keyRefused(res, 'Wispr Flow', r.status);
    if (!r.ok || !data || typeof data.text !== 'string') return sendJson(res, 502, { error: `Wispr Flow error ${r.status}.` });
    return sendJson(res, 200, { text: data.text, language: data.detected_language || lang, ms: data.total_time || null });
  } catch (e) {
    return sendJson(res, 502, { error: 'Could not reach Wispr Flow.' });
  } finally {
    clearTimeout(timer);
  }
}

// The service refused the key (wrong, revoked or expired). 503 tells the app to use the next engine for the
// rest of the visit instead of asking her to say it again; the server log tells whoever runs it, once an hour.
const keyWarned = new Map();
function keyRefused(res, service, status) {
  const now = Date.now();
  if (!keyWarned.has(service) || now - keyWarned.get(service) > 3600000) {
    keyWarned.set(service, now);
    console.error(`${service} refused the API key (HTTP ${status}). Check the key in .env and restart.`);
  }
  return sendJson(res, 503, { error: `${service} key not accepted.`, key: true });
}

// Sarvam speech-to-text: the same checked WAV, the language, and up to 50 names and money words as key
// terms (Sarvam's limit), so names come back spelled the way the ledger has them.
async function sarvamStt(ctx, res, wav, lang, sent) {
  const form = new FormData();
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'speech.wav');
  form.append('model', ctx.sarvam.sttModel);
  form.append('mode', ctx.sarvam.sttMode);
  form.append('language_code', bcp47(lang));
  const terms = speechWords(ctx.store, 50, sent).filter((w) => w.length <= 64);
  if (terms.length && /v4/.test(ctx.sarvam.sttModel)) form.append('keyterms', JSON.stringify(terms));
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(`${ctx.sarvam.url}/speech-to-text`, { method: 'POST', signal: ctl.signal, headers: { 'api-subscription-key': ctx.sarvam.key }, body: form });
    let data = null;
    try { data = await r.json(); } catch (e) { /* not JSON */ }
    // 402: the Sarvam credit is used up; the app then listens another way for the rest of the visit.
    if (r.status === 402) return sendJson(res, 503, { error: 'Sarvam credit used up.', credit: true });
    if (r.status === 401 || r.status === 403) return keyRefused(res, 'Sarvam', r.status);
    if (!r.ok || !data || typeof data.transcript !== 'string') return sendJson(res, 502, { error: `Sarvam error ${r.status}.` });
    const said = String(data.language_code || '').split('-')[0];
    return sendJson(res, 200, { text: data.transcript, language: LANG_CODES.includes(said) ? said : lang, engine: 'sarvam' });
  } catch (e) {
    return sendJson(res, 502, { error: 'Could not reach Sarvam.' });
  } finally {
    clearTimeout(timer);
  }
}

// Gnani speech-to-text (Vachana API): the same checked WAV, the language, and the members' names and money
// words as key terms (as Sarvam gets them), with English words kept in Latin letters ("codemix").
async function gnaniStt(ctx, res, wav, lang, sent) {
  const form = new FormData();
  form.append('audio_file', new Blob([wav], { type: 'audio/wav' }), 'speech.wav');
  form.append('model', ctx.gnani.model);
  form.append('language_code', bcp47(lang));
  form.append('format', 'codemix');
  const terms = speechWords(ctx.store, 100, sent).filter((w) => w.length <= 64);
  if (terms.length) form.append('keyterms', JSON.stringify(terms));
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(ctx.gnani.url, { method: 'POST', signal: ctl.signal, headers: { 'X-API-Key-ID': ctx.gnani.key }, body: form });
    let data = null;
    try { data = await r.json(); } catch (e) { /* not JSON */ }
    // 402: the credit is used up; the app then listens another way for the rest of the visit.
    if (r.status === 402) return sendJson(res, 503, { error: 'Gnani credit used up.', credit: true });
    if (r.status === 401 || r.status === 403) return keyRefused(res, 'Gnani', r.status);
    if (!r.ok || !data || data.success === false || typeof data.transcript !== 'string') return sendJson(res, 502, { error: `Gnani error ${r.status}.` });
    const said = String(data.detected_language_code || '').split('-')[0];
    return sendJson(res, 200, { text: data.transcript, language: LANG_CODES.includes(said) ? said : lang, engine: 'gnani' });
  } catch (e) {
    return sendJson(res, 502, { error: 'Could not reach Gnani.' });
  } finally {
    clearTimeout(timer);
  }
}

// POST /api/tts {text, lang}: a reply read aloud by Sarvam's bulbul voice, as base64 MP3. A sentence
// already spoken today comes from the server's memory and costs nothing; the phone keeps its own copy too.
const TTS_MAX = 600;
async function handleTts(ctx, req, res) {
  const { sarvam, google, limits } = ctx;
  let body;
  try {
    body = await readJson(req, 8000);
  } catch (e) {
    return sendJson(res, e.status || 400, { error: 'Bad request.' });
  }
  // engine "google": a Chirp 3 HD voice. Anything else (or nothing, as older apps send) is Sarvam.
  const engine = body && body.engine === 'google' ? 'google' : 'sarvam';
  if (engine === 'sarvam' && !sarvam.key) return sendJson(res, 503, { error: 'Sarvam key not set.' });
  if (engine === 'google' && !google.tts) return sendJson(res, 503, { error: 'Google Text-to-Speech key not set.' });
  const text = body && typeof body.text === 'string' ? body.text.replace(/\s+/g, ' ').trim() : '';
  if (!text || text.length > TTS_MAX) return sendJson(res, 400, { error: `text must be 1 to ${TTS_MAX} characters.` });
  const lang = LANG_CODES.includes(body.lang) ? body.lang : 'hi';
  const key = `${engine === 'google' ? 'g:' : ''}${lang}|${text}`;
  const kept = ctx.ttsCache.get(key);
  if (kept) {
    ctx.ttsCache.delete(key);
    ctx.ttsCache.set(key, kept); // last used goes last
    return sendJson(res, 200, { audio: kept, type: 'audio/mpeg', cached: true });
  }
  sarvamDay(limits);
  if (engine === 'sarvam' && limits.sarvamChars + text.length > sarvam.dailyChars) return sendJson(res, 429, { error: 'Sarvam voice limit for today reached.', daily: true });
  if (engine === 'google' && limits.googleChars + text.length > google.dailyChars) return sendJson(res, 429, { error: 'Google voice limit for today reached.', daily: true });
  const who = ctx.client(req);
  if (recent(limits.tts, '*', 60000).length >= 100 || recent(limits.tts, who, 60000).length >= 30) {
    return sendJson(res, 429, { error: 'Too many requests. Try again in a minute.' });
  }
  note(limits.tts, '*', 60000);
  note(limits.tts, who, 60000);
  if (engine === 'google') {
    limits.googleChars += text.length;
    return googleCall(res, 'Google Text-to-Speech', async () => {
      const out = await G.googleTts(google, text, lang);
      if (out.status === 200) {
        ctx.ttsCache.set(key, out.body.audio);
        if (ctx.ttsCache.size > 300) ctx.ttsCache.delete(ctx.ttsCache.keys().next().value);
      }
      return out;
    });
  }
  limits.sarvamChars += text.length;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(`${sarvam.url}/text-to-speech`, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', 'api-subscription-key': sarvam.key },
      body: JSON.stringify({ text, language_code: bcp47(lang), model: sarvam.ttsModel, speaker: sarvam.speaker, pace: 0.95, output_audio_codec: 'mp3' }),
    });
    let data = null;
    try { data = await r.json(); } catch (e) { /* not JSON */ }
    if (r.status === 402) return sendJson(res, 503, { error: 'Sarvam credit used up.', credit: true });
    if (r.status === 401 || r.status === 403) return keyRefused(res, 'Sarvam', r.status);
    const audio = r.ok && data && Array.isArray(data.audios) ? data.audios.join('') : '';
    if (!audio || !/^[A-Za-z0-9+/]+={0,2}$/.test(audio)) return sendJson(res, 502, { error: `Sarvam error ${r.status}.` });
    ctx.ttsCache.set(key, audio);
    if (ctx.ttsCache.size > 300) ctx.ttsCache.delete(ctx.ttsCache.keys().next().value);
    return sendJson(res, 200, { audio, type: 'audio/mpeg' });
  } catch (e) {
    return sendJson(res, 502, { error: 'Could not reach Sarvam.' });
  } finally {
    clearTimeout(timer);
  }
}

// A call to Google: its answer as it is, a refused key logged once an hour, and a network failure or
// timeout as 502 ("say it again") so the app does not wait or crash.
async function googleCall(res, service, run) {
  try {
    const out = await run();
    if (out.detail) {
      // A refused key is said once an hour (it will not fix itself); other failures each time, briefly.
      const now = Date.now();
      if (!(out.body && out.body.key)) console.warn(out.detail);
      else if (!keyWarned.has(service) || now - keyWarned.get(service) > 3600000) { keyWarned.set(service, now); console.error(out.detail); }
    }
    return sendJson(res, out.status, out.body);
  } catch (e) {
    if (e && e.status === 401) return keyRefused(res, service, 401); // the service account was refused
    return sendJson(res, 502, { error: `Could not reach ${service}.` });
  }
}

// POST /api/think {text, alts, lang, members}: Gemini rewrites a sentence the parser could not read into
// the form it reads. Only words go out: the sentence, its other readings, and the members' names.
async function handleThink(ctx, req, res) {
  const { google, limits } = ctx;
  if (!google.think) return sendJson(res, 503, { error: 'Gemini key not set.' });
  let body;
  try {
    body = await readJson(req, 64 * 1024);
  } catch (e) {
    return sendJson(res, e.status || 400, { error: 'Bad request.' });
  }
  const text = body && typeof body.text === 'string' ? body.text.replace(/\s+/g, ' ').trim() : '';
  if (!text || text.length > 500) return sendJson(res, 400, { error: 'text must be 1 to 500 characters.' });
  sarvamDay(limits);
  if (limits.thinkCount >= google.thinkDaily) return sendJson(res, 429, { error: 'Gemini limit for today reached.', daily: true });
  const who = ctx.client(req);
  if (recent(limits.think, '*', 60000).length >= 60 || recent(limits.think, who, 60000).length >= 20) {
    return sendJson(res, 429, { error: 'Too many requests. Try again in a minute.' });
  }
  note(limits.think, '*', 60000);
  note(limits.think, who, 60000);
  limits.thinkCount++;
  const lang = LANG_CODES.includes(body.lang) ? body.lang : 'hi';
  // Without a ledger here (Vercel) the phone sends its members; with one, the server's own list is used.
  const live = ctx.store.live();
  const members = live && live.group && Array.isArray(live.group.members)
    ? live.group.members.map((m) => ({ name: (m.names && m.names.en) || m.name, other: [m.name, ...Object.values(m.names || {}), ...(m.aliases || [])] }))
    : (Array.isArray(body.members) ? body.members : []);
  return googleCall(res, 'Gemini', () => G.geminiThink(google, { text, alts: body.alts, lang, members }));
}

// POST /api/live: a Gemini Live token for one session (see google.js). Counted per day like the rest.
async function handleLive(ctx, req, res) {
  const { google, limits } = ctx;
  if (!google.live) return sendJson(res, 503, { error: 'Gemini key not set.' });
  sarvamDay(limits);
  if (limits.liveCount >= google.liveDaily) return sendJson(res, 429, { error: 'Gemini Live limit for today reached.', daily: true });
  const who = ctx.client(req);
  if (recent(limits.live, '*', 60000).length >= 60 || recent(limits.live, who, 60000).length >= 20) {
    return sendJson(res, 429, { error: 'Too many requests. Try again in a minute.' });
  }
  note(limits.live, '*', 60000);
  note(limits.live, who, 60000);
  limits.liveCount++;
  return googleCall(res, 'Gemini Live', () => G.liveToken(google));
}

// ---------- SMS ----------
// POST /api/sms {memberId, lang}: sends a member's balance slip to the phone number saved for her.
// The server writes the slip from its own copy of the ledger, so the text is always the ledger's,
// and slips go only to members' saved numbers: at most 30 an hour, 3 an hour to one member.
async function handleSms(ctx, req, res) {
  const { store, sms, limits } = ctx;
  if (!sms.key || !sms.url) {
    return sendJson(res, 503, { sent: false, message: 'SMS key not set: preview only. Set SMS_API_KEY and SMS_API_URL in .env.' });
  }
  let body;
  try {
    body = await readJson(req, 10000);
  } catch (e) {
    return sendJson(res, e.status || 400, { sent: false, message: 'Bad request.' });
  }
  const live = store.live();
  const member = live && body && typeof body.memberId === 'string' ? live.group.members.find((m) => m.id === body.memberId) : null;
  if (!member) return sendJson(res, 404, { sent: false, message: 'No such member.' });
  const to = String(member.phone || '').replace(/\D/g, '').slice(-10);
  if (!/^[6-9]\d{9}$/.test(to)) return sendJson(res, 400, { sent: false, message: "Save the member's 10-digit mobile number first." });
  if (recent(limits.sms, '*', 3600000).length >= 30) return sendJson(res, 429, { sent: false, message: 'SMS limit reached for this hour.' });
  if (recent(limits.sms, member.id, 3600000).length >= 3) return sendJson(res, 429, { sent: false, message: 'This member already got 3 slips this hour.' });
  note(limits.sms, '*', 3600000);
  note(limits.sms, member.id, 3600000);
  const lang = LANG_CODES.includes(body.lang) ? body.lang : 'hi';
  const row = L.computeState(live.group, live.meeting).rows[member.id];
  const day = (live.meeting.started && live.meeting.date) || L.localDate();
  const date = new Date(day + 'T00:00:00').toLocaleDateString(I.locale(lang), { day: 'numeric', month: 'short', year: 'numeric' });
  const message = I.slipSms(lang, live.group, date, member, row);
  try {
    const r = await fetch(sms.url, {
      method: 'POST',
      signal: AbortSignal.timeout(15000), // a stuck gateway cannot hold the request open
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sms.key}` },
      body: JSON.stringify({ to: '+91' + to, message }),
    });
    return sendJson(res, r.ok ? 200 : 502, { sent: r.ok, message: r.ok ? 'SMS sent.' : `Gateway error ${r.status}.`, text: message });
  } catch (e) {
    return sendJson(res, 502, { sent: false, message: 'Could not reach the SMS gateway.' });
  }
}

// ---------- the ledger ----------
// PUT /api/state {baseRev, state}: saves only if nobody else saved since baseRev, otherwise answers
// 409 with the newer ledger so the app can merge or reload. Closed meetings the server already has
// come as {id, stub: true, sig}; the answer gives the fingerprints of those sent in full.
async function handleSave(store, req, res) {
  let body;
  try {
    body = await readJson(req, MAX_BODY);
  } catch (e) {
    return sendJson(res, e.status || 400, { error: e.message });
  }
  if (!body || !Number.isInteger(body.baseRev)) return sendJson(res, 400, { error: 'baseRev is required.' });
  try {
    const result = store.write(body.baseRev, body.state, { allowDrop: body.reset === true });
    if (!result.ok) return sendJson(res, 409, { rev: result.rev, updatedAt: result.updatedAt, state: result.state, sigs: result.sigs });
    return sendJson(res, 200, { rev: result.rev, updatedAt: result.updatedAt, sigs: result.sigs });
  } catch (e) {
    if (e instanceof BadState) return sendJson(res, 400, { error: e.message });
    console.error('Save failed:', e);
    return sendJson(res, 500, { error: 'Could not save.' });
  }
}

// POST /api/pull {have: {meetingId: fingerprint}}: the ledger, with the closed meetings the app
// already holds sent as stubs that it fills in from its own copy.
async function handlePull(store, req, res, signing) {
  let body;
  try {
    body = await readJson(req, 2 * 1024 * 1024);
  } catch (e) {
    return sendJson(res, e.status || 400, { error: e.message });
  }
  const have = body && body.have && typeof body.have === 'object' && !Array.isArray(body.have) ? body.have : {};
  return sendJson(res, 200, { ...store.read(have), storage: store.kind, ...signing }); // the app signs passbook links with it
}

const COMPRESSIBLE = /^(text\/|application\/(json|manifest\+json)|image\/svg)/;
// Each file is compressed once per version (its ETag) and kept, so a busy server does not redo the work.
const gzipCache = new Map();
function gzipped(file, etag, data) {
  const hit = gzipCache.get(file);
  if (hit && hit.etag === etag) return hit.body;
  const body = zlib.gzipSync(data, { level: 9 });
  gzipCache.set(file, { etag, body });
  return body;
}

function serveStatic(req, res, pathname) {
  let urlPath;
  try { urlPath = decodeURIComponent(pathname); } catch (e) { return send(res, 400, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Bad path'); }
  if (urlPath.includes('\0')) return send(res, 400, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Bad path'); // fs throws on it
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== PUBLIC_DIR) {
    return send(res, 403, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Forbidden');
  }
  // An ETag lets the browser and the service worker check for a new version without downloading it again.
  fs.stat(filePath, (statErr, st) => {
    if (statErr || !st.isFile()) return send(res, 404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Not found');
    const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    const type = TYPES[path.extname(filePath)] || 'application/octet-stream';
    // Text files go compressed to phones that accept it: the app's code is about a quarter of the size,
    // so the first visit on a slow mobile network opens several times sooner.
    const gzip = COMPRESSIBLE.test(type) && /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
    // A font file never changes at the same address (its name carries its version), so phones keep it for a year.
    const forever = /[\\/]fonts[\\/][^\\/]+\.woff2$/.test(filePath);
    const cacheHeaders = { 'Cache-Control': forever ? 'public, max-age=31536000, immutable' : 'no-cache', ETag: etag, ...(COMPRESSIBLE.test(type) ? { Vary: 'Accept-Encoding' } : {}) };
    if (String(req.headers['if-none-match'] || '').split(/\s*,\s*/).includes(etag)) return send(res, 304, cacheHeaders);
    fs.readFile(filePath, (err, data) => {
      if (err) return send(res, 404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Not found');
      let body = data;
      const headers = { 'Content-Type': type, ...cacheHeaders };
      if (gzip) {
        body = gzipped(filePath, etag, data);
        headers['Content-Encoding'] = 'gzip';
      }
      headers['Content-Length'] = body.length;
      return send(res, 200, headers, req.method === 'HEAD' ? undefined : body);
    });
  });
}

// The key passbook links are signed with: made once, kept beside the ledger, never sent to a member.
function passbookKey(dir) {
  if (!dir) return crypto.randomBytes(32).toString('hex'); // tests and a store passed in: a key for this run
  const file = path.join(dir, 'passbook.key');
  const read = () => {
    const k = fs.readFileSync(file, 'utf8').trim();
    if (!/^[0-9a-f]{64}$/.test(k)) throw new Error(`${file} is damaged: delete it to make a new key (links already sent will then show as not matching).`);
    if (process.platform !== 'win32' && (fs.statSync(file).mode & 0o077)) fs.chmodSync(file, 0o600); // readable by the server only
    return k;
  };
  try { return read(); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  fs.mkdirSync(dir, { recursive: true });
  // Written once, all at once: a temp file renamed into place only if no key is there yet ('wx' + link),
  // so two servers starting together end up with the same key.
  const tmp = `${file}.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, crypto.randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' });
  try { fs.linkSync(tmp, file); } catch (e) { if (e.code !== 'EEXIST') throw e; } finally { fs.unlinkSync(tmp); }
  return read();
}
function envKey(k) {
  if (!k) return '';
  if (!/^[0-9a-f]{64}$/i.test(k)) throw new Error('PASSBOOK_KEY must be 64 hex characters (for example: openssl rand -hex 32).');
  return k.toLowerCase();
}
const passbookSig = (key, payload) => crypto.createHmac('sha256', Buffer.from(key, 'hex')).update(payload, 'utf8').digest('hex').slice(0, 32);

// POST /api/passbook/check {p, s}: does this passbook link match the group's book? Open to members
// (they have no PIN); answers only yes or no, and is limited per phone.
async function handlePassbookCheck(ctx, req, res) {
  const who = ctx.client(req);
  // Per phone only: a shared limit would let one busy sender stop every member's passbook from checking.
  if (recent(ctx.limits.checks, who, 60000).length >= 120) {
    return sendJson(res, 429, { error: 'Too many checks. Try again in a minute.' });
  }
  note(ctx.limits.checks, who, 60000);
  let body;
  try {
    body = await readJson(req, 16 * 1024);
  } catch (e) {
    return sendJson(res, e.status || 400, { error: e.message });
  }
  const p = body && body.p;
  const s = body && body.s;
  if (typeof p !== 'string' || p.length > 8000 || !/^[A-Za-z0-9_-]+$/.test(p) || typeof s !== 'string' || !/^[0-9a-f]{32}$/.test(s)) {
    return sendJson(res, 400, { error: 'Not a passbook.' });
  }
  const ok = crypto.timingSafeEqual(Buffer.from(passbookSig(ctx.passbookKey, p)), Buffer.from(s));
  // A genuine but old passbook: say when the group last met, so last year's balance is not taken for today's.
  return sendJson(res, 200, ok ? { ok, latest: lastMeetingDate(ctx) } : { ok });
}
function lastMeetingDate(ctx) {
  const rev = ctx.store.rev();
  if (ctx.lastMeeting && ctx.lastMeeting.rev === rev) return ctx.lastMeeting.date;
  const st = ctx.store.read().state;
  // the latest by date, not the last one closed: a back-dated meeting can be closed after a newer one
  const date = ((st && st.history) || []).reduce((m, h) => (h && typeof h.date === 'string' && h.date > m ? h.date : m), '');
  ctx.lastMeeting = { rev, date };
  return date;
}

// The speech engines and their keys, limits and order, the same for the full server and the speech-only one.
function speechSetup(o) {
  const speechOff = o.speechOff ? nameList(o.speechOff.join(','), SPEECH_NAMES) : SPEECH_OFF;
  return {
    speech: { off: speechOff, order: o.speechOrder || SPEECH_ORDER, voiceOrder: o.voiceOrder || VOICE_ORDER, thinkOrder: o.thinkOrder || THINK_ORDER },
    google: G.googleSetup(o, speechOff),
    wispr: { key: speechOff.includes('wispr') ? '' : o.wisprKey !== undefined ? o.wisprKey : WISPR_API_KEY, url: o.wisprUrl || WISPR_API_URL, daily: o.wisprDailyLimit || WISPR_DAILY_LIMIT },
    sarvam: {
      key: speechOff.includes('sarvam') ? '' : o.sarvamKey !== undefined ? o.sarvamKey : SARVAM_API_KEY,
      url: o.sarvamUrl || SARVAM_URL,
      daily: o.sarvamDailyLimit || SARVAM_DAILY_LIMIT,
      dailyChars: o.sarvamDailyChars || SARVAM_DAILY_CHARS,
      sttModel: SARVAM_STT_MODEL, sttMode: SARVAM_STT_MODE, ttsModel: SARVAM_TTS_MODEL, speaker: SARVAM_SPEAKER,
    },
    gnani: {
      key: speechOff.includes('gnani') ? '' : o.gnaniKey !== undefined ? o.gnaniKey : GNANI_API_KEY,
      url: o.gnaniUrl || GNANI_URL,
      daily: o.gnaniDailyLimit || GNANI_DAILY_LIMIT,
      model: GNANI_STT_MODEL,
    },
    ttsCache: new Map(),
  };
}

// Which engines have a key here (never the keys): what /api/config tells the app.
const engines = (ctx) => ({
  wispr: Boolean(ctx.wispr.key), sarvam: Boolean(ctx.sarvam.key), gnani: Boolean(ctx.gnani.key),
  google: ctx.google.stt, googleVoice: ctx.google.tts, gemini: ctx.google.think, live: ctx.google.live,
  speech: ctx.speech,
});

// Speech alone, with no ledger: for static hosting that runs small functions (api/*.js on Vercel). The
// phone keeps the books; only Wispr Flow and Sarvam go through here, so their keys stay off the phone.
// /api/config says "no server" for the ledger (the phone then keeps it) and which engines have a key.
function speechOnly(opts) {
  const o = opts || {};
  const ctx = {
    store: { live: () => null },
    ...speechSetup(o),
    limits: speechLimits(),
    client: o.client || ((req) => clientKey(req, false)),
  };
  async function handle(req, res, route) {
    const m = req.method;
    if (route === 'config') {
      if (m !== 'GET' && m !== 'HEAD') return sendJson(res, 405, { error: 'Use GET.' });
      return sendJson(res, 200, { server: false, smsConfigured: false, storage: 'device', pinRequired: false, ...engines(ctx) });
    }
    if (!['stt', 'tts', 'think', 'live'].includes(route)) return sendJson(res, 404, { error: 'Not found.' });
    if (m !== 'POST') return sendJson(res, 405, { error: 'Use POST.' });
    if (!isJson(req)) return sendJson(res, 415, { error: 'Send JSON.' });
    // Only the app's own page may spend the credit: another site cannot from a visitor's browser.
    if (!sameOrigin(req, false)) return sendJson(res, 403, { error: 'Speech must come from the Baithak app itself.' });
    if (route === 'think') return handleThink(ctx, req, res);
    if (route === 'live') return handleLive(ctx, req, res);
    return route === 'stt' ? handleStt(ctx, req, res) : handleTts(ctx, req, res);
  }
  return (req, res, route) => handle(req, res, route).catch((e) => {
    console.error(e);
    if (!res.headersSent) sendJson(res, 500, { error: 'Something went wrong.' });
    else res.destroy();
  });
}

function createServer(opts) {
  const o = opts || {};
  const store = o.store || openStore(DATA_DIR);
  const pin = o.pin !== undefined ? o.pin : ACCESS_PIN;
  const allowedHosts = o.allowedHosts || ALLOWED_HOSTS;
  const trustProxy = o.trustProxy !== undefined ? o.trustProxy : TRUST_PROXY;
  const ctx = {
    store,
    ...speechSetup(o),
    sms: { key: o.smsKey !== undefined ? o.smsKey : SMS_API_KEY, url: o.smsUrl !== undefined ? o.smsUrl : SMS_API_URL },
    limits: { ...speechLimits(), pinFails: new Map(), pinFailsAll: new Map(), pinGood: new Map(), sms: new Map(), saves: new Map(), checks: new Map() },
    passbookKey: o.passbookKey || envKey(PASSBOOK_KEY) || passbookKey(o.store ? o.keyDir : (o.keyDir || DATA_DIR)),
    client: (req) => clientKey(req, trustProxy),
  };
  // Phones sign links with a key made from the stored key and the group PIN: everyone who has the PIN
  // can sign (they can change the ledger anyway), and a new PIN retires the key on every old phone.
  if (pin) ctx.passbookKey = crypto.createHmac('sha256', Buffer.from(ctx.passbookKey, 'hex')).update('pin:' + pin, 'utf8').digest('hex');
  // A device pass: after the right PIN, the phone gets a signed pass (made with the PIN-bound key, so a
  // new PIN retires every pass). A phone with a valid pass is never shut out by other people's wrong
  // PINs: not by a flood of guesses, and not by someone on the same village Wi-Fi typing it wrong. It
  // still sends the PIN every time; the pass only spares it the lockouts. Good for 30 days.
  const deviceKey = pin ? crypto.createHmac('sha256', Buffer.from(ctx.passbookKey, 'hex')).update('device', 'utf8').digest() : null;
  const deviceMac = (body) => crypto.createHmac('sha256', deviceKey).update(body, 'utf8').digest('hex').slice(0, 32);
  ctx.newDevice = () => { const body = `${crypto.randomBytes(12).toString('hex')}.${Date.now() + 30 * 86400000}`; return `${body}.${deviceMac(body)}`; };
  ctx.validDevice = (raw) => {
    const m = deviceKey && typeof raw === 'string' && /^([0-9a-f]{24})\.(\d{13})\.([0-9a-f]{32})$/.exec(raw);
    if (!m || Number(m[2]) < Date.now()) return false;
    return crypto.timingSafeEqual(Buffer.from(deviceMac(`${m[1]}.${m[2]}`)), Buffer.from(m[3]));
  };
  const { limits } = ctx;
  // Without a PIN anyone on the network could read the key and make "checked" passbooks, so links are
  // signed (and shown as checked) only when the ledger has a PIN.
  const signing = pin ? { passbookKey: ctx.passbookKey } : {};
  // Nothing a request sends can stop the server: an error is logged and answered with 500.
  const fail = (res, e) => {
    console.error(e);
    if (!res.headersSent) sendJson(res, 500, { error: 'Something went wrong.' });
    else res.destroy();
  };
  const server = http.createServer((req, res) => {
    try {
      const p = handle(req, res);
      if (p && typeof p.catch === 'function') p.catch((e) => fail(res, e));
    } catch (e) {
      fail(res, e);
    }
  });
  function handle(req, res) {
    let pathname;
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch (e) { return sendJson(res, 400, { error: 'Bad request.' }); }
    const m = req.method;
    if (pathname === '/api/health') return sendJson(res, 200, { ok: true, storage: store.kind });
    if (pathname.startsWith('/api/')) {
      if (!pin && !hostAllowed(hostName(req.headers.host), allowedHosts)) {
        return sendJson(res, 403, { error: `The ledger does not answer at "${hostName(req.headers.host)}": set ACCESS_PIN, or add the name to ALLOWED_HOSTS.` });
      }
      // Asked before the PIN (the app must know whether to ask for one), but after the host check, so a
      // page on another site cannot learn which keys this server has.
      if (pathname === '/api/config') {
        return sendJson(res, 200, { smsConfigured: Boolean(ctx.sms.key && ctx.sms.url), storage: store.kind, pinRequired: Boolean(pin), ...engines(ctx) });
      }
      if (m !== 'GET' && m !== 'HEAD') {
        if (!isJson(req)) return sendJson(res, 415, { error: 'Send JSON.' });
        if (!sameOrigin(req, trustProxy)) return sendJson(res, 403, { error: 'Changes must come from the Baithak app itself.' });
      }
      if (pathname === '/api/passbook/check' && m === 'POST') return handlePassbookCheck(ctx, req, res); // members have no PIN
      if (pin) {
        const who = ctx.client(req);
        // 5 wrong PINs per phone, and 100 from everyone together, in 10 minutes: guessing from many
        // addresses (or flooding the per-phone list until it forgets a lockout) is stopped too. A phone
        // that gave the right PIN in the last 12 hours is not shut out by other people's guessing.
        const device = ctx.validDevice(req.headers['x-baithak-device']);
        // A phone with a pass has its own count of wrong PINs (10 in 10 minutes), so a pass copied off a
        // shared phone cannot be used to guess a new PIN without limit, and others' mistakes never count.
        const passKey = device ? 'pass:' + req.headers['x-baithak-device'].slice(0, 24) : '';
        const trusted = device || recent(limits.pinGood, who, 43200000).length > 0;
        const locked = device ? recent(limits.pinFails, passKey, 600000).length >= 10
          : recent(limits.pinFails, who, 600000).length >= 5 || (!trusted && recent(limits.pinFailsAll, 'all', 600000).length >= 100);
        if (locked) return sendJson(res, 429, { error: 'Too many wrong PINs. Try again in 10 minutes.' });
        if (!samePin(req.headers['x-baithak-pin'], pin)) {
          if (req.headers['x-baithak-pin']) { note(limits.pinFails, device ? passKey : who, 600000); note(limits.pinFailsAll, 'all', 600000); console.warn(`[security] wrong PIN from ${who}`); }
          return sendJson(res, 401, { error: 'PIN required.' });
        }
        limits.pinFails.delete(who);
        if (passKey) limits.pinFails.delete(passKey);
        if (!trusted) note(limits.pinGood, who, 43200000);
        if (!device) res.setHeader('X-Baithak-Device', ctx.newDevice()); // kept by the phone; see the device pass above
      }
      if (pathname === '/api/rev' && m === 'GET') return sendJson(res, 200, { rev: store.rev() });
      if (pathname === '/api/state' && m === 'GET') return sendJson(res, 200, { ...store.read(), storage: store.kind, ...signing });
      if ((pathname === '/api/state' && m === 'PUT') || (pathname === '/api/pull' && m === 'POST')) {
        // Saves and pulls carry up to 12 MB and write to disk: 60 a minute per phone, 300 from everyone,
        // is far above what a meeting needs, and keeps one device on the Wi-Fi from stalling the rest.
        const who = ctx.client(req);
        if (recent(limits.saves, who, 60000).length >= 60 || recent(limits.saves, '*', 60000).length >= 300) {
          return sendJson(res, 429, { error: 'Too many saves. Try again in a minute.', busy: true });
        }
        note(limits.saves, who, 60000);
        note(limits.saves, '*', 60000);
      }
      if (pathname === '/api/state' && m === 'PUT') return handleSave(store, req, res);
      if (pathname === '/api/pull' && m === 'POST') return handlePull(store, req, res, signing);
      if (pathname === '/api/sms' && m === 'POST') return handleSms(ctx, req, res);
      if (pathname === '/api/stt' && m === 'POST') return handleStt(ctx, req, res);
      if (pathname === '/api/tts' && m === 'POST') return handleTts(ctx, req, res);
      if (pathname === '/api/think' && m === 'POST') return handleThink(ctx, req, res);
      if (pathname === '/api/live' && m === 'POST') return handleLive(ctx, req, res);
      return sendJson(res, 404, { error: 'Not found.' });
    }
    if (m !== 'GET' && m !== 'HEAD') return send(res, 405, {}, '');
    return serveStatic(req, res, pathname);
  }
  // A slow or stuck client cannot hold the server forever.
  server.requestTimeout = 120000;
  server.headersTimeout = 20000;
  server.store = store;
  return server;
}

if (require.main === module) {
  if (ACCESS_PIN && ACCESS_PIN.length < MIN_PIN) {
    console.error(`ACCESS_PIN is too short: use ${MIN_PIN} or more characters. A short PIN can be guessed.`);
    process.exit(1);
  }
  if (ACCESS_PIN && (/^\d+$/.test(ACCESS_PIN) || /^(.)\1+$/.test(ACCESS_PIN))) {
    console.warn('ACCESS_PIN is only digits or one repeated character, which is easy to guess. Mix letters and digits, 10 or more.');
  }
  if (ACCESS_PIN && !['127.0.0.1', '::1', 'localhost'].includes(HOST) && !TRUST_PROXY) {
    console.warn('The ledger is open to the network over plain HTTP: the PIN can be read by anyone on the same Wi-Fi. For real use, put it behind HTTPS (a tunnel or reverse proxy) and set TRUST_PROXY=1.');
  }
  const server = createServer();
  server.on('error', (e) => {
    if (e.code !== 'EADDRINUSE') throw e;
    console.error(`Port ${PORT} is already in use: Baithak may already be running at http://localhost:${PORT}.`);
    console.error('Close the other copy, or pick another port, e.g. in PowerShell:  $env:PORT=3001; npm run dev');
    process.exit(1);
  });
  server.listen(PORT, HOST, () => {
    console.log(`Baithak running on http://localhost:${PORT}${HOST === '127.0.0.1' ? ' (this computer only)' : ''}`);
    console.log(`Ledger saved in ${server.store.file} (${server.store.kind === 'sqlite' ? 'SQLite' : 'JSON file: use Node 22.5+ for SQLite'})`);
    console.log(SMS_API_KEY ? 'SMS gateway: configured' : 'SMS gateway: key not set (preview only)');
    console.log(WISPR_API_KEY ? `Speech: Wispr Flow API (at most ${WISPR_DAILY_LIMIT} a day)` : "Speech: the browser's own (set WISPR_API_KEY to use Wispr Flow)");
    if (SPEECH_OFF.length || SPEECH_ORDER.length || VOICE_ORDER.length) console.log(`Speech engines set on this server: off ${SPEECH_OFF.join(', ') || 'none'}; listening order ${SPEECH_ORDER.join(', ') || 'usual'}; speaking order ${VOICE_ORDER.join(', ') || 'usual'}`);
    const g = G.googleSetup({}, SPEECH_OFF);
    console.log(`Google: Chirp 3 listening ${g.stt ? `on (${g.location})` : 'off (set GOOGLE_SERVICE_ACCOUNT or GOOGLE_API_KEY, and GOOGLE_PROJECT_ID)'}; Chirp 3 HD voice ${g.tts ? 'on' : 'off'}; Gemini ${g.think ? `on (${g.geminiModel})` : 'off (set GEMINI_API_KEY)'}; Gemini Live ${g.live ? `on (${g.liveModel})` : 'off'}`);
    if (THINK_ORDER.length) console.log(`Understanding order: ${THINK_ORDER.join(', ')}`);
    console.log(GNANI_API_KEY && !SPEECH_OFF.includes('gnani') ? `Gnani: listening on (${GNANI_STT_MODEL}, at most ${GNANI_DAILY_LIMIT} sentences a day)` : 'Gnani: key not set (set GNANI_API_KEY to listen through Gnani after Sarvam)');
    console.log(SARVAM_API_KEY && !SPEECH_OFF.includes('sarvam') ? `Sarvam: on (at most ${SARVAM_DAILY_LIMIT} sentences heard and ${SARVAM_DAILY_CHARS} characters spoken a day)` : 'Sarvam: key not set (set SARVAM_API_KEY for a natural Indian voice)');
    if (!ACCESS_PIN && HOST === '127.0.0.1') {
      console.log(`No ACCESS_PIN, so only this computer can open the ledger. For phones on your network, set ACCESS_PIN (${MIN_PIN}+ characters), or ALLOW_NO_PIN=1 on a network you trust.`);
    } else if (!ACCESS_PIN) {
      console.log('No ACCESS_PIN: anyone on this network who opens the app can read and change the ledger. Set ACCESS_PIN to protect it.');
      console.log(`Without a PIN the ledger answers only at localhost and IP addresses${ALLOWED_HOSTS.length ? ' and ' + ALLOWED_HOSTS.join(', ') : ' (add names with ALLOWED_HOSTS)'}.`);
      if (WISPR_API_KEY) console.log('Wispr Flow is on without ACCESS_PIN: anyone who can open the app can use the Wispr Flow credits.');
      if (SARVAM_API_KEY) console.log('Sarvam is on without ACCESS_PIN: anyone who can open the app can use the Sarvam credit (up to the daily limits).');
      if (g.tts || g.think) console.log('Google/Gemini are on without ACCESS_PIN: anyone who can open the app can use that credit (up to the daily limits).');
    }
  });
  const stop = () => { server.close(); server.store.close(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

module.exports = { createServer, speechOnly, platformClient, clientKey, hostAllowed, wavSeconds };
