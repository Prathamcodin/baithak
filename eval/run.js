// Scores Baithak on eval/sentences.json: each sentence goes through the same parser and ledger
// the app uses, on a fresh meeting of the test group. Run with: npm run eval
// A sentence counts as right only if every entry (member, type, amount) and every absence is
// right, with nothing extra. Sentences marked ask:true are right if Baithak records nothing and asks.
'use strict';
const { parse } = require('../public/parser.js');
const L = require('../public/ledger.js');
const DEMO = require('../test/fixtures.js');
const file = process.argv.find((a) => a.endsWith('.json')) || 'sentences.json';
const { sentences } = require(require('path').resolve(__dirname, require('path').basename(file)));
console.log('Set: ' + file);

const key = (e) => e.join('|');
const byLang = {};
let right = 0, fieldsWant = 0, fieldsGot = 0, fieldsRight = 0, wrongMoney = 0;
const misses = [];
for (const s of sentences) {
  const group = JSON.parse(JSON.stringify(DEMO.group));
  const meeting = L.newMeeting('2026-12-13');
  const batch = L.applyParsed(group, meeting, s.text, parse(s.text, group.members));
  const got = (batch ? batch.entries : []).map((e) => [e.memberId, e.type, e.amount]);
  const absent = (batch ? batch.attendance : []).filter((a) => !a.present).map((a) => a.memberId).sort();
  const asked = !got.length && batch ? batch.notes.some((n) => n.level === 'ask' || n.level === 'warn') : !got.length;
  const want = s.entries.map(key).sort(), have = got.map(key).sort();
  const wantAbsent = (s.absent || []).slice().sort();
  const ok = JSON.stringify(want) === JSON.stringify(have) && JSON.stringify(wantAbsent) === JSON.stringify(absent) && (!s.ask || asked);
  const left = [...want];
  for (const h of have) { const i = left.indexOf(h); if (i >= 0) { left.splice(i, 1); fieldsRight++; } else if (s.entries.some((w) => w[0] === h.split('|')[0] && w[1] === h.split('|')[1])) wrongMoney++; }
  fieldsWant += want.length; fieldsGot += have.length;
  const l = (byLang[s.lang] = byLang[s.lang] || { n: 0, right: 0 });
  l.n++;
  if (ok) { l.right++; right++; } else misses.push({ lang: s.lang, text: s.text, want: s.entries, got, wantAbsent, absent, ask: s.ask, asked });
}
const pct = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : 100) + '%';
console.log(`Sentences fully right: ${right}/${sentences.length} (${pct(right, sentences.length)})`);
console.log(`Entries: ${fieldsRight} of ${fieldsWant} expected found (${pct(fieldsRight, fieldsWant)}), ${fieldsGot - fieldsRight} extra or wrong, ${wrongMoney} with the right member and type but a wrong amount`);
for (const [lang, l] of Object.entries(byLang)) console.log(`  ${lang}: ${l.right}/${l.n}`);
if (process.argv.includes('--misses') || misses.length) for (const m of misses) console.log(JSON.stringify(m));
if (misses.length) process.exitCode = 1;
