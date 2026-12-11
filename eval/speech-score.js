// Scores eval/speech-results.json (made by eval/speech.py): the text a speech recogniser wrote down for
// each spoken sentence goes through the same parser and ledger as the app, on a fresh meeting of the test
// group, and is compared with the entries the sentence should give. Run with: npm run eval:speech
// Reported, as in eval/run.js: sentences fully right, entries found, and above all how often a WRONG
// entry was saved (money recorded for the wrong member, type or amount) rather than asked about.
'use strict';
const path = require('path');
const { parse } = require('../public/parser.js');
const L = require('../public/ledger.js');
const DEMO = require('../test/fixtures.js');

// --sarvam scores what Sarvam's saaras:v4 heard (eval/speech-results-sarvam.json) instead of Whisper.
const data = require(path.join(__dirname, process.argv.includes('--sarvam') ? 'speech-results-sarvam.json' : 'speech-results.json'));
// --file speech-results-noise-10db.json scores another run, e.g. a noisy one (python eval/speech.py --noise 10,5)
const fileAt = process.argv.indexOf('--file');
if (fileAt > 0) Object.assign(data, require(path.resolve(__dirname, process.argv[fileAt + 1])));
const sets = {};
for (const name of new Set(data.results.map((r) => r.set))) sets[name] = require(path.join(__dirname, name)).sentences;

const key = (e) => e.join('|');
const tally = () => ({ n: 0, right: 0, asked: 0, wrongSaved: 0, fieldsWant: 0, fieldsRight: 0 });
const all = tally(); const byLang = {}; const byVoice = {};
const wrong = [];
for (const r of data.results) {
  const s = sets[r.set][r.i];
  const group = JSON.parse(JSON.stringify(DEMO.group));
  const meeting = L.newMeeting('2026-12-13');
  const batch = L.applyParsed(group, meeting, r.heard, parse(r.heard, group.members));
  const got = (batch ? batch.entries : []).map((e) => [e.memberId, e.type, e.amount]);
  const absent = (batch ? batch.attendance : []).filter((a) => !a.present).map((a) => a.memberId).sort();
  const want = s.entries.map(key).sort(); const have = got.map(key).sort();
  const asked = batch ? batch.notes.some((n) => n.level === 'ask' || n.level === 'warn') : true;
  const ok = JSON.stringify(want) === JSON.stringify(have) && JSON.stringify((s.absent || []).slice().sort()) === JSON.stringify(absent) && (!s.ask || !got.length);
  const extra = have.filter((h) => !want.includes(h)); // money saved that this sentence did not say
  for (const t of [all, (byLang[r.lang] = byLang[r.lang] || tally()), (byVoice[r.voice] = byVoice[r.voice] || tally())]) {
    t.n++; if (ok) t.right++; if (!ok && asked) t.asked++; if (extra.length) t.wrongSaved++;
    t.fieldsWant += want.length; t.fieldsRight += want.filter((w) => have.includes(w)).length;
  }
  if (extra.length) wrong.push({ lang: r.lang, voice: r.voice, said: r.said, heard: r.heard, want: s.entries, got });
}
const pct = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : 100) + '%';
const line = (t) => `${t.right}/${t.n} fully right (${pct(t.right, t.n)}), entries found ${pct(t.fieldsRight, t.fieldsWant)}, asked again ${t.asked}, WRONG ENTRY SAVED ${t.wrongSaved}`;
console.log(`Speech: ${data.tts}${data.noise ? ' + ' + data.noise : ''} → ${data.model} (${data.made})`);
console.log('All: ' + line(all));
for (const [lang, t] of Object.entries(byLang)) console.log(`  ${lang}: ${line(t)}`);
if (process.argv.includes('--voices')) for (const [v, t] of Object.entries(byVoice)) console.log(`  ${v}: ${line(t)}`);
if (wrong.length) { console.log('Wrong entries saved:'); for (const w of wrong) console.log(' ', JSON.stringify(w)); }
if (process.argv.includes('--misses')) {
  for (const r of data.results) {
    const s = sets[r.set][r.i];
    const got = L.applyParsed(JSON.parse(JSON.stringify(DEMO.group)), L.newMeeting('2026-12-13'), r.heard, parse(r.heard, DEMO.group.members)).entries.map((e) => [e.memberId, e.type, e.amount]);
    if (JSON.stringify(s.entries.map(key).sort()) !== JSON.stringify(got.map(key).sort())) console.log(`  [${r.lang} ${r.voice}] said "${r.said}" | heard "${r.heard}" | got ${JSON.stringify(got)}`);
  }
}
