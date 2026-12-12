// Worst-case data on the narrowest common phone (320px), in every language: a very long group name, a member
// with a long unbroken name and crore-sized balances, a big entry in the meeting. No page may scroll sideways,
// and nothing may stick out past the screen except inside a box that scrolls on its own (tables, strips).
const { test, expect } = require('@playwright/test');
const { reset, saved, startMeeting, say } = require('./helpers.js');

const LANGS = ['hi', 'en', 'mr', 'bn', 'ta', 'te', 'kn'];
const ROUTES = ['#/home', '#/meeting', '#/register', '#/members', '#/members/s1', '#/reports', '#/settings', '#/bankfile', '#/lokos'];
const LONG_GROUP = 'Shri Mahalakshmi Swayam Sahayata Mahila Bachat Gat Sangh Uttar';
const LONG_NAME = 'Venkatalakshmammagaripallisubbalakshmi';

test.use({ viewport: { width: 320, height: 640 } });
test.setTimeout(240000);

// Elements wider than the screen that are not inside a box with its own scroll (or fixed to the screen).
const overflowing = (page) => page.evaluate(() => {
  const W = document.documentElement.clientWidth;
  const out = [];
  for (const e of document.querySelectorAll('body *')) {
    const b = e.getBoundingClientRect();
    if (!b.width || (b.right <= W + 1 && b.left >= -1)) continue;
    let p = e;
    let contained = false;
    while (p && p !== document.body) {
      const cs = getComputedStyle(p);
      if (cs.position === 'fixed' && p !== e) { contained = p.id !== 'tabBar'; if (contained) break; }
      if (p !== e && cs.overflowX !== 'visible') { contained = true; break; }
      if (cs.display === 'none' || cs.visibility === 'hidden') { contained = true; break; }
      p = p.parentElement;
    }
    if (!contained && !e.closest('dialog:not([open])')) out.push(`${e.tagName.toLowerCase()}.${[...e.classList].join('.')} ${Math.round(b.left)}..${Math.round(b.right)}`);
  }
  return { sw: document.scrollingElement.scrollWidth, W, out: out.slice(0, 4) };
});

test('no page scrolls sideways at 320px, in any language, with worst-case names and amounts', async ({ page, request }) => {
  await reset(request, { empty: true });
  await page.addInitScript(() => { try { localStorage.setItem('baithak.handsfree', 'on'); } catch (e) { /* ignore */ } });
  await page.goto('/');
  await page.locator('.ob-lang[data-lang="en"]').click();
  await page.locator('#obSample').click();
  await expect(page).toHaveURL(/#\/home/);
  await saved(page);

  // a long group name and village
  await page.goto('/#/settings');
  const g = page.locator('#groupForm');
  await g.locator('[name="name"]').fill(LONG_GROUP);
  await g.locator('[name="village"]').fill('Gangapur Khurd, Tehsil Ramnagar, District Chhindwara');
  await g.locator('button').last().click();
  // a long unbroken name with crore-sized opening balances
  await page.goto('/#/members/s1');
  const f = page.locator('#openForm');
  await f.locator('[name="name"]').fill(LONG_NAME);
  if (await f.locator('[name="savings"]').isEditable()) await f.locator('[name="savings"]').fill('987654321');
  await f.locator('button').last().click();
  // "Did this money really come in?": it was a number written down earlier, not cash
  const fix = page.locator('#modal[open] [data-a="number"]');
  if (await fix.isVisible().catch(() => false)) await fix.click();
  await expect(page.locator('#modal[open]')).toHaveCount(0);
  // a big entry in today's meeting
  await startMeeting(page);
  await say(page, `${LONG_NAME} 9999999 bachat`);
  await saved(page);

  const problems = {};
  for (const lang of LANGS) {
    await page.goto('/#/settings');
    await page.locator(`.tile[data-lang="${lang}"]`).first().click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    for (const r of ROUTES) {
      await page.goto('/' + r);
      await page.waitForTimeout(450); // views fade in; measure the settled page
      const res = await overflowing(page);
      if (res.sw > res.W || res.out.length) problems[`${lang} ${r}`] = res;
    }
  }
  expect(problems).toEqual({});
});

// Inside an overlay (setup screens, dialogs): nothing wider than the screen, and the overlay itself does
// not scroll sideways. Boxes inside it that scroll on their own are allowed.
// A phone that has never opened Baithak: the server is empty and nothing is kept on the phone.
// The phone is cleared first, on a page that does not run the app, so the old group is not sent back to
// the server after it was emptied.
async function freshPhone(page, request) {
  await page.goto('/passbook.html');
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await reset(request, { empty: true });
  await page.goto('/');
}

const overflowIn = (page, sel) => page.evaluate((sel) => {
  const root = document.querySelector(sel);
  if (!root) return { missing: sel };
  const W = document.documentElement.clientWidth;
  const out = [];
  for (const e of root.querySelectorAll('*')) {
    const b = e.getBoundingClientRect();
    if (!b.width || (b.right <= W + 1 && b.left >= -1)) continue;
    let p = e.parentElement;
    let contained = false;
    while (p && p !== root) { if (getComputedStyle(p).overflowX !== 'visible') { contained = true; break; } p = p.parentElement; }
    if (!contained) out.push(`${e.tagName.toLowerCase()}.${[...e.classList].join('.')} ${Math.round(b.left)}..${Math.round(b.right)}`);
  }
  const wide = root.scrollWidth > root.clientWidth + 1 ? [`${sel} scrolls sideways ${root.scrollWidth}/${root.clientWidth}`] : [];
  return [...wide, ...out].slice(0, 4);
}, sel);

test('setup screens, dialogs and the passbook fit 320px in every language, with long names', async ({ page, request }) => {
  const problems = {};
  const note = (key, list) => { if (list.missing || list.length) problems[key] = list; };
  for (const lang of LANGS) {
    await freshPhone(page, request);
    await page.locator(`.ob-lang[data-lang="${lang}"]`).click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    note(`${lang} setup 1`, await overflowIn(page, '#onboard'));
    await page.locator('#obNext').click();
    await page.locator('#obGroup [name="name"]').fill(LONG_GROUP);
    await page.locator('#obGroup [name="village"]').fill('Gangapur Khurd, Tehsil Ramnagar, District Chhindwara');
    note(`${lang} setup 2`, await overflowIn(page, '#onboard'));
    await page.locator('#obNext').click();
    await page.locator('#obNameInput').fill(`${LONG_NAME}, Sunita, ${LONG_NAME}a`);
    await page.locator('#obName button[type="submit"], #obName button').first().click();
    await page.waitForTimeout(300);
    note(`${lang} setup 3`, await overflowIn(page, '#onboard'));
  }

  // dialogs: Start over, in the longest-worded languages
  for (const lang of ['ta', 'kn', 'te']) {
    await freshPhone(page, request);
    await page.locator(`.ob-lang[data-lang="${lang}"]`).click();
    await page.locator('#obSample').click();
    await expect(page).toHaveURL(/#\/home/);
    await page.goto('/#/settings');
    await page.locator('#resetBtn').click();
    await expect(page.locator('#modal[open]')).toHaveCount(1);
    note(`${lang} start-over dialog`, await overflowIn(page, '#modal'));
    await page.keyboard.press('Escape');
  }

  // the passbook a member opens, with a long name, in every language
  await freshPhone(page, request);
  await page.locator('.ob-lang[data-lang="en"]').click();
  await page.locator('#obSample').click();
  await expect(page).toHaveURL(/#\/home/);
  await page.goto('/#/members/s3');
  await page.locator('#openForm [name="name"]').fill(LONG_NAME);
  await page.locator('#openForm button').last().click();
  await saved(page);
  await page.goto('/#/reports');
  const meeting = page.locator('a.row[href^="#/meetings/"]').first();
  await meeting.click();
  const href = await page.locator('[data-pb-open="s3"]').getAttribute('href');
  await page.goto(href);
  for (const lang of LANGS) {
    await page.locator(`[data-pb-lang="${lang}"]`).click();
    await page.waitForTimeout(150);
    note(`${lang} passbook`, await overflowIn(page, 'body'));
  }
  expect(problems).toEqual({});
});

test('a one-word page title in Tamil shrinks to fit on a 320px phone instead of breaking mid-word; ₹10,000 on a tile stays on one line', async ({ page, request }) => {
  await reset(request);
  await page.goto('/#/settings');
  await page.locator('.tile[data-lang="ta"]').first().click();
  for (const r of ['#/reports', '#/members', '#/settings']) {
    await page.goto('/' + r);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    const lines = await page.locator('#pageTitle').evaluate((h) => { const g = document.createRange(); g.selectNodeContents(h); return new Set([...g.getClientRects()].map((x) => Math.round(x.top))).size; });
    expect(lines, r).toBe(1);
  }
  await page.goto('/#/reports');
  const tops = await page.locator('.stat .value').evaluateAll((els) => els.map((v) => { const g = document.createRange(); g.selectNodeContents(v); return new Set([...g.getClientRects()].map((x) => Math.round(x.top))).size; }));
  expect(Math.max(...tops)).toBe(1);
});

test('the tick on the chosen language sits in the middle of its circle', async ({ page }) => {
  await page.goto('/#/settings');
  await page.locator('.tile[data-lang="en"]').click();
  const off = await page.locator('.tile.on .tick').evaluate((t) => {
    const a = t.getBoundingClientRect();
    const s = t.querySelector('svg').getBoundingClientRect();
    return { x: Math.abs((s.left + s.width / 2) - (a.left + a.width / 2)), y: Math.abs((s.top + s.height / 2) - (a.top + a.height / 2)), border: getComputedStyle(t).borderTopWidth };
  });
  expect(off.x).toBeLessThan(1);
  expect(off.y).toBeLessThan(1);
  expect(off.border).toBe('0px');
});
