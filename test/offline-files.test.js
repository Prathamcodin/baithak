// The service worker's saved copy is what opens the app with no internet. A file the page loads but the
// copy leaves out works online and breaks in the village; a file named in the copy but missing stops the
// whole copy from being saved. Both are checked here.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const PUB = path.join(__dirname, '..', 'public');
const sw = fs.readFileSync(path.join(PUB, 'sw.js'), 'utf8');
const APP_FILES = JSON.parse(sw.match(/const APP_FILES = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"'));

test('every file in the offline copy exists', () => {
  for (const f of APP_FILES) {
    if (f === './') continue;
    assert.ok(fs.existsSync(path.join(PUB, f)), `${f} is in sw.js but not in public/`);
  }
  assert.equal(new Set(APP_FILES).size, APP_FILES.length, 'no file listed twice');
});

test('every script and stylesheet the app page loads is in the offline copy', () => {
  for (const page of ['index.html', 'passbook.html']) {
    const html = fs.readFileSync(path.join(PUB, page), 'utf8');
    const used = [...html.matchAll(/<(?:script[^>]*\ssrc|link[^>]*\shref)="([^"#:]+)"/g)].map((m) => m[1]);
    assert.ok(used.length >= 2, page);
    for (const f of used) assert.ok(APP_FILES.includes(f), `${page} loads ${f}, which the offline copy leaves out`);
  }
});

test('every font file a font stylesheet names exists', () => {
  for (const css of APP_FILES.filter((f) => f.startsWith('fonts/') && f.endsWith('.css'))) {
    const text = fs.readFileSync(path.join(PUB, css), 'utf8');
    for (const m of text.matchAll(/url\(([^)]+)\)/g)) {
      assert.ok(fs.existsSync(path.join(PUB, 'fonts', m[1].replace(/['"]/g, ''))), `${css} names ${m[1]}`);
    }
  }
});

test('the copy has a versioned name, and an update keeps fonts and shared voice notes', () => {
  assert.match(sw, /const CACHE = 'baithak-v\d+';/);
  const keep = sw.match(/const KEEP = new Set\(\[([^\]]+)\]\)/)[1];
  for (const k of ['CACHE', 'FONTS', "'baithak-shared'"]) assert.ok(keep.includes(k), k);
});
