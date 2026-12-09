// The install manifest: what Android shows when Baithak is added to the home screen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const PUB = path.join(__dirname, '..', 'public');
const man = JSON.parse(fs.readFileSync(path.join(PUB, 'manifest.webmanifest'), 'utf8'));
const pngSize = (f) => { const b = fs.readFileSync(path.join(PUB, f)); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };

test('it opens full screen at the home page, inside the app', () => {
  assert.equal(man.display, 'standalone');
  assert.ok(man.start_url.startsWith('./'));
  assert.equal(man.scope, './');
  assert.ok(man.name && man.short_name.length <= 12, 'the short name fits under an icon');
});

test('each icon exists, is a real PNG, and is the size it claims; one can be masked', () => {
  for (const icon of man.icons) {
    const b = fs.readFileSync(path.join(PUB, icon.src));
    assert.equal(b.toString('hex', 0, 8), '89504e470d0a1a0a', `${icon.src} is a PNG`);
    assert.equal(pngSize(icon.src), icon.sizes, icon.src);
  }
  assert.ok(man.icons.some((i) => i.purpose === 'maskable'));
  assert.ok(man.icons.some((i) => i.sizes === '512x512') && man.icons.some((i) => i.sizes === '192x192'));
});

test('shortcuts go to pages the app has, and voice notes can be shared into it', () => {
  const app = fs.readFileSync(path.join(PUB, 'app.js'), 'utf8');
  for (const s of man.shortcuts) {
    const route = s.url.replace('./#/', '');
    assert.ok(app.includes(`${route}:`) || app.includes(`'${route}'`), `#/${route} is a page`);
  }
  assert.equal(man.share_target.method, 'POST');
  assert.ok(man.share_target.params.files[0].accept.includes('audio/*'));
});

test('the colours are ones the app uses', () => {
  const css = fs.readFileSync(path.join(PUB, 'styles.css'), 'utf8').toLowerCase();
  for (const c of [man.theme_color, man.background_color]) assert.ok(css.includes(c.toLowerCase()), c);
});
