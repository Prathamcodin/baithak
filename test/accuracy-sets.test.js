// The two accuracy sets in eval/ (written sentences in seven languages; the held-out set was written
// after the parser was frozen) run as part of npm test, so a parser change that breaks one fails here.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const path = require('path');

for (const set of ['sentences.json', 'holdout.json']) {
  test(`every sentence of eval/${set} is fully right`, () => {
    const run = spawnSync(process.execPath, [path.join(__dirname, '..', 'eval', 'run.js'), set], { encoding: 'utf8' });
    const line = run.stdout.split('\n').find((l) => l.startsWith('Sentences fully right'));
    assert.ok(line, run.stdout + run.stderr);
    const [, got, all] = line.match(/(\d+)\/(\d+)/);
    assert.equal(run.status, 0, run.stdout.split('\n').filter((l) => l.startsWith('{')).join('\n'));
    assert.equal(got, all);
    assert.ok(Number(all) >= 40, 'the set has not shrunk');
  });
}

test('the main set covers all seven languages; the held-out set the six it was written in', () => {
  const langs = (set) => new Set(require(`../eval/${set}`).sentences.map((s) => s.lang));
  assert.deepEqual([...langs('sentences.json')].sort(), ['bn', 'en', 'hi', 'kn', 'mr', 'ta', 'te']);
  assert.deepEqual([...langs('holdout.json')].sort(), ['bn', 'en', 'hi', 'mr', 'ta', 'te']);
});
