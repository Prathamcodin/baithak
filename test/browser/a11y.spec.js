// Accessibility on every page of the app: every control has a name a screen reader can say, the page
// language follows the chosen language, focus is visible, and dialogs close with Escape.
const { test, expect } = require('@playwright/test');
const { reset, open, useLanguage, startMeeting, say } = require('./helpers.js');

test.beforeEach(async ({ request }) => { await reset(request); });

const PAGES = ['#/home', '#/meeting', '#/members', '#/register', '#/reports', '#/settings', '#/collect', '#/voicecheck', '#/members/m2'];

// Controls without a name: what a screen reader would only call "button" or "edit text".
const unnamed = (page) => page.evaluate(() => {
  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) && getComputedStyle(el).visibility !== 'hidden';
  const nameOf = (el) => {
    const by = el.getAttribute('aria-labelledby');
    if (by) return by.split(/\s+/).map((id) => (document.getElementById(id) || {}).textContent || '').join(' ');
    if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
    if (el.labels && el.labels.length) return [...el.labels].map((l) => l.textContent).join(' ');
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) return el.type === 'submit' || el.type === 'button' ? el.value : el.title;
    return (el.textContent || '') + [...el.querySelectorAll('img[alt]')].map((i) => i.alt).join(' ') + (el.title || '');
  };
  return [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=switch], [role=tab]')]
    .filter((el) => visible(el) && !el.closest('[aria-hidden="true"]') && !nameOf(el).trim())
    .map((el) => el.outerHTML.slice(0, 140));
});

test('every button, link and field on every page has a name a screen reader can say', async ({ page }) => {
  await open(page, '#/home');
  await startMeeting(page);
  await say(page, 'Rekha 500 kist 60 byaj');
  for (const hash of PAGES) {
    await open(page, hash);
    expect(await unnamed(page), hash).toEqual([]);
  }
});

test('pictures have text or are hidden from screen readers', async ({ page }) => {
  for (const hash of PAGES) {
    await open(page, hash);
    const bad = await page.evaluate(() => [...document.querySelectorAll('img:not([alt]), svg:not([aria-hidden="true"]):not([role="img"]):not([aria-label])')]
      .filter((el) => !el.closest('[aria-hidden="true"]') && !el.closest('button, a, [role=button]') && (el.getClientRects().length > 0))
      .map((el) => el.outerHTML.slice(0, 100)));
    expect(bad, hash).toEqual([]);
  }
});

test('the page language follows the chosen language, so screen readers use the right voice', async ({ page }) => {
  for (const code of ['hi', 'ta', 'kn', 'en']) {
    await useLanguage(page, code);
    await open(page, '#/members');
    await expect(page.locator('html')).toHaveAttribute('lang', code);
  }
});

test('focus is visible when moving with the keyboard', async ({ page }) => {
  await open(page, '#/home');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(() => {
    const el = document.activeElement;
    const s = getComputedStyle(el);
    return { tag: el.tagName, style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
  });
  expect(outline.tag).not.toBe('BODY');
  expect(outline.style).not.toBe('none');
  expect(outline.width).toBeGreaterThanOrEqual(2);
});

test('an entry can be made with the keyboard alone, and a dialog closes with Escape', async ({ page }) => {
  await startMeeting(page);
  await page.locator('#composerInput').focus();
  await page.keyboard.type('Sunita 100 bachat');
  await page.keyboard.press('Enter');
  await expect(page.locator('.msg.app').last()).toContainText('100');
  await open(page, '#/settings');
  const reset = page.locator('#resetBtn, button:has-text("Start over")').first();
  if (await reset.count()) {
    await reset.focus();
    await page.keyboard.press('Enter');
    const dialog = page.locator('#modal');
    if (await dialog.evaluate((d) => d.open)) {
      await page.keyboard.press('Escape');
      await expect.poll(() => dialog.evaluate((d) => d.open)).toBe(false);
    }
  }
});

test('with reduced motion asked for, nothing keeps animating', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await open(page, '#/home');
  const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getTiming().iterations === Infinity).length);
  expect(running).toBe(0);
  await ctx.close();
});

test('keyboard only: "Skip to content" comes first, and after starting the meeting with Enter the cursor is in the box to type in', async ({ page }) => {
  await open(page, '#/meeting');
  await page.keyboard.press('Tab');
  await expect(page.locator('#skipLink')).toBeFocused();
  await expect(page.locator('#skipLink')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#view')).toBeFocused();
  await page.locator('#startForm button').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#composerInput')).toBeFocused();
});

test("the phone's Back button with a dialog open: the dialog closes instead of covering the next page", async ({ page }) => {
  await open(page, '#/home');
  await page.goto('/#/members');
  await page.locator('main button').filter({ hasText: /add member|सदस्य जोड़ें/i }).first().click();
  await expect(page.locator('#modal')).toHaveAttribute('open', '');
  await page.goBack();
  await expect(page.locator('#modal')).not.toHaveAttribute('open', '');
});

test('keyboard: after saving a new meeting date in its dialog, the cursor is back on the date button, not thrown to the top', async ({ page }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await page.locator('#dateBtn').focus();
  await page.keyboard.press('Enter');
  await page.locator('#dateInput').fill(await page.locator('#dateInput').getAttribute('max'));
  await page.keyboard.press('Enter');
  await expect(page.locator('#modal')).not.toHaveAttribute('open', '');
  await expect(page.locator('#dateBtn')).toBeFocused();
});

test('keyboard: ticking a member\'s saving in the register with Enter moves focus to the next member, not to the top of the page', async ({ page }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await open(page, '#/register');
  const cells = page.locator('.cell-btn');
  const second = await cells.nth(1).getAttribute('data-tick');
  await cells.first().focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(`.cell-btn[data-tick="${second}"]`)).toBeFocused();
});

test('screen reader: the app\'s reply, with what it recorded and its question, is read out from a live region', async ({ page }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Sunit 100 bachat');
  const live = page.locator('#srSay');
  await expect(live).toHaveAttribute('aria-live', 'polite');
  await expect(live).toContainText('Sunita');
  await expect(live).toContainText('₹100 Heard');
  await expect(live).toContainText('Is this right?');
  await expect(live).not.toContainText('Yes, right'); // button labels are not read as part of the reply
});
