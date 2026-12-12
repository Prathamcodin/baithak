// Records Baithak's fixed spoken lines in every language with Sarvam's voice, once, so the app can say
// them in a natural voice with no key and no credit: on the Vercel link, offline, and on phones that
// have no Tamil, Bengali or Kannada voice of their own. Lines with names or amounts are not recorded.
//
//   SARVAM_API_KEY=... node scripts/make-clips.js
//
// Writes public/clips/<lang>/<id>.mp3 and public/clips/manifest.json ({ lang: { exact words: file } }).
// About 40 lines in all: a few rupees of Sarvam credit. Run it again after changing any of these lines.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const I = require('../public/i18n.js');

// The lines the app speaks exactly as written (see speak(tt(...)) in public/app.js).
const KEYS = ['voice_sample', 'sp_undo', 'n_confirmed', 'n_undo_none', 'n_nick_cancel'];
const KEY = process.env.SARVAM_API_KEY || '';
const URL = (process.env.SARVAM_URL || 'https://api.sarvam.ai') + '/text-to-speech';
const MODEL = process.env.SARVAM_TTS_MODEL || 'bulbul:v3';
const SPEAKER = process.env.SARVAM_SPEAKER || 'priya';
const OUT = path.join(__dirname, '..', 'public', 'clips');

async function say(text, lang) {
  const r = await fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api-subscription-key': KEY },
    body: JSON.stringify({ text, language_code: `${lang}-IN`, model: MODEL, speaker: SPEAKER, pace: 0.95, output_audio_codec: 'mp3' }),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data || !Array.isArray(data.audios)) throw new Error(`Sarvam answered ${r.status}${r.status === 402 ? ' (credit used up)' : ''}`);
  return Buffer.from(data.audios.join(''), 'base64');
}

async function main() {
  if (!KEY) { console.error('Set SARVAM_API_KEY first.'); process.exit(1); }
  const manifest = {};
  let chars = 0;
  for (const { code } of I.LANGS) {
    manifest[code] = {};
    fs.mkdirSync(path.join(OUT, code), { recursive: true });
    for (const key of KEYS) {
      const text = I.t(code, key);
      const file = crypto.createHash('sha256').update(text).digest('hex').slice(0, 16) + '.mp3';
      const at = path.join(OUT, code, file);
      if (!fs.existsSync(at)) { fs.writeFileSync(at, await say(text, code)); chars += text.length; }
      manifest[code][text] = file;
      process.stdout.write('.');
    }
  }
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
  console.log(`\nDone: ${Object.values(manifest).reduce((n, m) => n + Object.keys(m).length, 0)} lines, ${chars} new characters sent to Sarvam.`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
