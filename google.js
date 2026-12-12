// Google Cloud and Gemini for Baithak: Chirp 3 speech-to-text, Chirp 3 HD voices, Gemini to understand a
// sentence the parser could not, and short-lived Gemini Live tokens. Every key stays on the server: the
// phone only ever gets text, audio, or a Live token that works once, for one session, for a few minutes.
//
// Keys and settings (all optional; with none set, Baithak works exactly as before):
//   GOOGLE_API_KEY            a Google Cloud API key, used for Text-to-Speech, and Speech-to-Text when allowed
//   GOOGLE_SERVICE_ACCOUNT    a service account's JSON (the file's text, or that text in base64). Preferred for
//                             Speech-to-Text v2 (Chirp 3); it also covers Text-to-Speech.
//   GOOGLE_PROJECT_ID         the Cloud project (taken from the service account when not set)
//   GOOGLE_STT_LOCATION       where Chirp 3 runs: us (default), eu, or a region that offers it, like asia-southeast1
//                             (not global: Chirp 3 needs a regional address)
//   GOOGLE_STT_MODEL          chirp_3 (default)
//   GOOGLE_TTS_VOICE          a Chirp 3 HD voice name, e.g. Kore (default), Aoede, Leda, Puck, Charon
//   GOOGLE_DAILY_LIMIT        sentences heard a day (300);  GOOGLE_DAILY_CHARS  characters spoken a day (20000)
//   GEMINI_API_KEY            a Gemini API key from Google AI Studio (GOOGLE_API_KEY is used when not set)
//   GEMINI_MODEL              the model that understands sentences: gemini-3.5-flash-lite (default; fast and cheap),
//                             or gemini-3.8-flash for harder sentences
//   GEMINI_THINKING_LEVEL     low, medium or high (unset: the model's default). Older models: GEMINI_THINKING_BUDGET (tokens)
//   GEMINI_DAILY_LIMIT        sentences understood a day (500)
//   GEMINI_LIVE_MODEL         the Live model: gemini-4-live (default)
//   GEMINI_LIVE_VOICE         its voice: Kore (default)
//   GEMINI_LIVE_DAILY         Live sessions a day (500; each sentence heard by Gemini Live is one session)
'use strict';
const crypto = require('crypto');

const posInt = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : d; };
const env = process.env;

// The service account, from its JSON text or that text in base64. Anything else is ignored with a warning.
function readServiceAccount(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  let text = s;
  if (!s.startsWith('{')) {
    try { text = Buffer.from(s, 'base64').toString('utf8'); } catch (e) { text = ''; }
  }
  try {
    const j = JSON.parse(text);
    if (j && typeof j.client_email === 'string' && typeof j.private_key === 'string') {
      return { email: j.client_email, key: j.private_key, project: j.project_id || '', tokenUri: j.token_uri || 'https://oauth2.googleapis.com/token' };
    }
  } catch (e) { /* not JSON */ }
  console.warn('GOOGLE_SERVICE_ACCOUNT is set but is not a service account JSON: it is ignored.');
  return null;
}

// Everything Google, from the environment, with test overrides (o.googleKey, o.googleUrls, ...).
function googleSetup(o, off) {
  const offList = off || [];
  const account = o.googleAccount !== undefined ? o.googleAccount : readServiceAccount(env.GOOGLE_SERVICE_ACCOUNT);
  const apiKey = o.googleKey !== undefined ? o.googleKey : (env.GOOGLE_API_KEY || '');
  const geminiKey = o.geminiKey !== undefined ? o.geminiKey : (env.GEMINI_API_KEY || env.GOOGLE_API_KEY || '');
  const project = o.googleProject !== undefined ? o.googleProject : (env.GOOGLE_PROJECT_ID || (account && account.project) || '');
  const location = String(o.googleLocation || env.GOOGLE_STT_LOCATION || 'us').trim().toLowerCase();
  const urls = o.googleUrls || {};
  const sttHost = location === 'global' ? 'https://speech.googleapis.com' : `https://${location}-speech.googleapis.com`;
  const hasCloud = Boolean(account || apiKey);
  const budget = env.GEMINI_THINKING_BUDGET;
  return {
    account,
    apiKey,
    project,
    location,
    // Chirp 3 needs a project in its address; it has a key or an account as well.
    stt: !offList.includes('google') && hasCloud && Boolean(project),
    tts: !offList.includes('google') && hasCloud,
    think: !offList.includes('gemini') && Boolean(geminiKey),
    live: !offList.includes('live') && Boolean(geminiKey),
    geminiKey,
    sttModel: o.googleSttModel || env.GOOGLE_STT_MODEL || 'chirp_3',
    voice: o.googleVoice || env.GOOGLE_TTS_VOICE || 'Kore',
    geminiModel: o.geminiModel || env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    thinkingLevel: ['low', 'medium', 'high'].includes(String(env.GEMINI_THINKING_LEVEL || '').toLowerCase()) ? String(env.GEMINI_THINKING_LEVEL).toLowerCase() : null,
    thinkingBudget: budget !== undefined && budget !== '' && Number.isFinite(Number(budget)) ? Math.floor(Number(budget)) : null,
    liveModel: o.liveModel || env.GEMINI_LIVE_MODEL || 'gemini-4-live',
    liveVoice: o.liveVoice || env.GEMINI_LIVE_VOICE || 'Kore',
    daily: o.googleDailyLimit || posInt(env.GOOGLE_DAILY_LIMIT, 300),
    dailyChars: o.googleDailyChars || posInt(env.GOOGLE_DAILY_CHARS, 20000),
    thinkDaily: o.geminiDailyLimit || posInt(env.GEMINI_DAILY_LIMIT, 500),
    liveDaily: o.liveDailyLimit || posInt(env.GEMINI_LIVE_DAILY, 500),
    urls: {
      stt: urls.stt || `${sttHost}/v2/projects/${project}/locations/${location}/recognizers/_:recognize`,
      tts: urls.tts || 'https://texttospeech.googleapis.com/v1/text:synthesize',
      gemini: urls.gemini || 'https://generativelanguage.googleapis.com/v1beta',
      tokens: urls.tokens || 'https://generativelanguage.googleapis.com/v1beta/auth_tokens',
    },
    token: null, // the service account's access token, kept until a minute before it runs out
  };
}

// An access token for the service account (OAuth 2 JWT bearer), or null when there is none.
async function accessToken(g) {
  if (!g.account) return null;
  const now = Math.floor(Date.now() / 1000);
  if (g.token && g.token.until > now + 60) return g.token.value;
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = b64({ alg: 'RS256', typ: 'JWT' });
  const claims = b64({ iss: g.account.email, scope: 'https://www.googleapis.com/auth/cloud-platform', aud: g.account.tokenUri, iat: now, exp: now + 3600 });
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${head}.${claims}`);
  const jwt = `${head}.${claims}.${signer.sign(g.account.key, 'base64url')}`;
  const r = await timed(g.account.tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }).toString(),
  }, 10000);
  const data = await r.json().catch(() => null);
  if (!r.ok || !data || typeof data.access_token !== 'string') {
    const e = new Error(`Google sign-in failed (${r.status})`);
    e.status = r.status === 400 || r.status === 401 ? 401 : 502;
    throw e;
  }
  g.token = { value: data.access_token, until: now + posInt(data.expires_in, 3600) };
  return g.token.value;
}

// The headers that sign a Cloud request: the service account's token, or the API key.
async function cloudHeaders(g) {
  const token = await accessToken(g);
  if (token) return { Authorization: `Bearer ${token}` };
  return { 'x-goog-api-key': g.apiKey };
}

async function timed(url, init, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}

// A Google error in a form the app acts on: {status, body}. 503 with key:true or credit:true makes the
// app use the next engine for the rest of the visit; 502 is "try again".
// Google's own message (it can name the project) goes to the server log only, as `detail`; the phone gets
// a plain one.
function googleFail(service, status, data) {
  const reason = data && data.error ? String(data.error.message || data.error.status || '').slice(0, 300) : '';
  const detail = `${service} HTTP ${status}${reason ? `: ${reason}` : ''}`;
  if (status === 401 || status === 403) {
    // 403 also comes for an API not switched on in the project, or billing off.
    return { status: 503, detail, body: { error: `${service} refused the request. Check the key, that the API is enabled, and that billing is on.`, key: true } };
  }
  if (status === 429) return { status: 503, detail, body: { error: `${service} quota used up for now.`, credit: true } };
  return { status: 502, detail, body: { error: `${service} error ${status}.` } };
}

// ---------- Chirp 3 speech-to-text ----------
// The 16 kHz WAV the app sends, in its language (en-IN for English). The members' names and the money
// words go along as phrases to listen for; if Chirp refuses them, the sentence is sent once more without.
async function chirpStt(g, wav, lang, phrases) {
  const languageCodes = [`${lang}-IN`];
  const base = { autoDecodingConfig: {}, model: g.sttModel, languageCodes, features: { enableAutomaticPunctuation: true } };
  const list = (phrases || []).filter((p) => typeof p === 'string' && p && p.length <= 100).slice(0, 500);
  const send = async (config) => {
    const headers = { 'Content-Type': 'application/json', ...(await cloudHeaders(g)) };
    const r = await timed(g.urls.stt, { method: 'POST', headers, body: JSON.stringify({ config, content: wav.toString('base64') }) }, 20000);
    const data = await r.json().catch(() => null);
    return { r, data };
  };
  let { r, data } = list.length
    ? await send({ ...base, adaptation: { phraseSets: [{ inlinePhraseSet: { phrases: list.map((value) => ({ value })) } }] } })
    : await send(base);
  if (r.status === 400 && list.length) ({ r, data } = await send(base)); // this model or region does not take phrases
  if (!r.ok || !data) return googleFail('Google Speech-to-Text', r.status, data);
  const results = Array.isArray(data.results) ? data.results : [];
  const text = results.map((x) => (x && x.alternatives && x.alternatives[0] && x.alternatives[0].transcript) || '').join(' ').replace(/\s+/g, ' ').trim();
  const said = results.map((x) => x && x.languageCode).find(Boolean);
  return { status: 200, body: { text, said: said ? String(said).toLowerCase().split('-')[0] : '', engine: 'google' } };
}

// ---------- Chirp 3 HD text-to-speech ----------
// MP3 in a Chirp 3 HD voice of the language (hi-IN-Chirp3-HD-Kore). If that voice does not exist in the
// language, the language's own default voice is asked for instead, so a reply is still said.
async function googleTts(g, text, lang) {
  const languageCode = `${lang}-IN`;
  const audioConfig = { audioEncoding: 'MP3', speakingRate: 0.95 };
  const send = async (voice) => {
    const headers = { 'Content-Type': 'application/json', ...(await cloudHeaders(g)) };
    const r = await timed(g.urls.tts, { method: 'POST', headers, body: JSON.stringify({ input: { text }, voice, audioConfig }) }, 15000);
    const data = await r.json().catch(() => null);
    return { r, data };
  };
  let { r, data } = await send({ languageCode, name: `${languageCode}-Chirp3-HD-${g.voice}` });
  if (r.status === 400) ({ r, data } = await send({ languageCode }));
  const audio = r.ok && data && typeof data.audioContent === 'string' ? data.audioContent : '';
  if (!audio) return r.ok ? { status: 502, body: { error: 'Google Text-to-Speech sent no audio.' } } : googleFail('Google Text-to-Speech', r.status, data);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(audio)) return { status: 502, body: { error: 'Google Text-to-Speech sent bad audio.' } };
  return { status: 200, body: { audio, type: 'audio/mpeg' } };
}

// ---------- Gemini: understanding a sentence ----------
// Gemini never writes to the ledger. It only rewrites what was said into the simple form Baithak's own
// parser reads ("Sunita 500 bachat, Rekha 200 kist"); the app parses that, reads it back and asks
// "is this right?" before anything is kept. So a wrong guess costs a "nahi", never money.
const THINK_RULES = `You help the bookkeeper of an Indian women's self-help group (SHG) keep the meeting ledger by voice.
You get one sentence she said (speech-to-text output, possibly in Hindi, Marathi, Bengali, Tamil, Telugu, Kannada or English,
in any script, often mixed with English, with recognition mistakes), the group's member names, and other readings of it.
Rewrite it in Baithak's simple form, using Latin letters and digits only:

  <Name> <amount> <type>        one money entry; type is one of:
                                bachat (saving), kist (loan instalment repaid), byaaj (interest), loan (new loan given),
                                jurmana (fine), nikale (she took savings out)
  <Name> haazir / <Name> gairhaazir      attendance;  sab haazir  everyone present
  <Name> ka hisaab batao        a question about one member's balance
  <Name> ko <amount> loan de sakte hain   a question whether she can get that loan
  hisaab batao   summary of the meeting;   kist baaki   who owes instalments today
  pichla hatao   undo the last entry;      baithak band   close the meeting
  bank kist <amount> / CIF <amount> mila / RF <amount> mila   the group's own bank loan, CIF loan or revolving fund

Several entries are joined with ", " (for example "Sunita 500 bachat, Rekha 200 kist, Meena gairhaazir").
Add "UPI se" after an entry paid by UPI or online.
Rules:
- Use each member's name exactly as written in the member list (the first spelling given). Never use a name that is not in the list.
- Amounts are rupees as plain digits ("paanch sau" = 500, "dedh hazaar" = 1500, "dhai sau" = 250). Never invent an amount.
- If a word for "not"/"no"/"cancel" changes the meaning, or anything is unclear, set understood to false and sentence to "".
- If the sentence is small talk or not about the ledger, set understood to false and sentence to "".
Return only JSON: {"sentence": "...", "understood": true|false}.`;

function memberLines(members) {
  const out = [];
  for (const m of (Array.isArray(members) ? members : []).slice(0, 200)) {
    if (!m || typeof m !== 'object') continue;
    const names = [m.name, ...(Array.isArray(m.other) ? m.other : [])].filter((w) => typeof w === 'string' && w.trim() && w.length <= 64).slice(0, 12);
    if (names.length) out.push(`- ${names.join(' / ')}`);
  }
  return out.join('\n');
}

async function geminiThink(g, input) {
  const text = String(input.text || '').slice(0, 500);
  const alts = (Array.isArray(input.alts) ? input.alts : []).filter((a) => typeof a === 'string' && a.trim() && a !== text).slice(0, 4).map((a) => a.slice(0, 500));
  const prompt = `Language chosen in the app: ${input.lang}\nMembers:\n${memberLines(input.members) || '(none)'}\n\nWhat she said: ${text}${alts.length ? `\nOther readings: ${alts.join(' | ')}` : ''}`;
  const generationConfig = {
    temperature: 0,
    responseMimeType: 'application/json',
    responseSchema: { type: 'OBJECT', properties: { sentence: { type: 'STRING' }, understood: { type: 'BOOLEAN' } }, required: ['sentence', 'understood'] },
  };
  if (g.thinkingLevel) generationConfig.thinkingConfig = { thinkingLevel: g.thinkingLevel };
  else if (g.thinkingBudget !== null) generationConfig.thinkingConfig = { thinkingBudget: g.thinkingBudget };
  const r = await timed(`${g.urls.gemini}/models/${encodeURIComponent(g.geminiModel)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': g.geminiKey },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: THINK_RULES }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig }),
  }, 15000);
  const data = await r.json().catch(() => null);
  if (!r.ok || !data) return googleFail('Gemini', r.status, data);
  const cand = Array.isArray(data.candidates) && data.candidates[0];
  const parts = (cand && cand.content && Array.isArray(cand.content.parts)) ? cand.content.parts : [];
  const raw = parts.filter((p) => p && !p.thought && typeof p.text === 'string').map((p) => p.text).join('').trim();
  let out = null;
  try { out = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch (e) { out = null; }
  if (!out || typeof out !== 'object') return { status: 200, body: { sentence: '', understood: false } };
  // One line of plain words and digits, as the parser reads it; anything else is not used.
  const sentence = typeof out.sentence === 'string' ? out.sentence.replace(/\s+/g, ' ').trim() : '';
  const ok = out.understood === true && sentence.length > 0 && sentence.length <= 300 && !/[<>{}\\`]/.test(sentence);
  return { status: 200, body: { sentence: ok ? sentence : '', understood: ok } };
}

// ---------- Gemini Live: a token for one session ----------
// The phone opens Gemini Live itself (audio both ways needs a direct line), with a token that can start
// one session within a minute and lasts ten. The API key never leaves the server.
async function liveToken(g) {
  const now = Date.now();
  // Locked to Baithak's Live model, so the token cannot be spent on another model.
  const body = { uses: 1, expireTime: new Date(now + 10 * 60000).toISOString(), newSessionExpireTime: new Date(now + 60000).toISOString(),
    bidiGenerateContentSetup: { model: `models/${g.liveModel}` } };
  const r = await timed(g.urls.tokens, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': g.geminiKey }, body: JSON.stringify(body) }, 10000);
  const data = await r.json().catch(() => null);
  if (!r.ok || !data || typeof data.name !== 'string' || !/^auth_tokens\/[\w.-]+$/.test(data.name)) {
    return r.ok ? { status: 502, body: { error: 'Gemini Live sent no token.' } } : googleFail('Gemini Live', r.status, data);
  }
  return { status: 200, body: { token: data.name, model: g.liveModel, voice: g.liveVoice, expires: body.expireTime } };
}

module.exports = { googleSetup, readServiceAccount, accessToken, chirpStt, googleTts, geminiThink, liveToken, THINK_RULES };
