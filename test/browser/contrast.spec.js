// Text contrast in the light and the dark theme: body text at least 4.5:1 against what is behind it,
// large text at least 3:1 (WCAG AA). Meetings happen outdoors and on old phones with dim screens.
const { test, expect } = require('@playwright/test');
const { reset, open, startMeeting, say } = require('./helpers.js');

test.beforeEach(async ({ request }) => { await reset(request); });

const PAGES = ['#/home', '#/meeting', '#/members', '#/register', '#/reports', '#/settings', '#/collect'];

const lowContrast = (page) => page.evaluate(() => {
  const rgba = (s) => { const m = s.match(/[\d.]+/g); return m ? m.map(Number).concat(m.length === 3 ? [1] : []) : [0, 0, 0, 0]; };
  const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const over = (top, under) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat([1]); };
  // The solid colour behind an element: its own background over its parents'. Gradients and pictures
  // behind text are skipped (null), as their colour changes across the text.
  const behind = (el) => {
    const stack = [];
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.backgroundImage !== 'none') return null;
      const c = rgba(s.backgroundColor);
      if (c[3] > 0) { stack.push(c); if (c[3] === 1) break; }
    }
    return stack.reverse().reduce((acc, c) => over(c, acc), [255, 255, 255, 1]);
  };
  const out = [];
  const walker = document.createTreeWalker(document.getElementById('view') || document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!n.textContent.trim() || !el || !el.getClientRects().length) continue;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || Number(s.opacity) < 0.99 || el.closest('[aria-hidden="true"], [disabled], .disabled')) continue;
    const bg = behind(el);
    if (!bg) continue;
    const fg = over(rgba(s.color), bg);
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05);
    const size = parseFloat(s.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) out.push(`${ratio.toFixed(2)} "${n.textContent.trim().slice(0, 30)}" ${s.color} on rgb(${bg.slice(0, 3).map(Math.round)})`);
  }
  return [...new Set(out)];
});

for (const theme of ['light', 'dark']) {
  test(`${theme} theme: text is readable on every main page`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('baithak.theme', t), theme);
    await startMeeting(page);
    await say(page, 'Rekha 500 kist 200 byaj');
    for (const hash of PAGES) {
      await open(page, hash);
      await page.waitForTimeout(400); // numbers that count up settle
      expect(await lowContrast(page), `${theme} ${hash}`).toEqual([]);
    }
  });
}
