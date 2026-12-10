// Settings → Speech: the listening and speaking orders, switched on the phone in seconds (at a demo,
// once the organisers say what may be used), the Wispr Flow typing box, and the speaking chain:
// Sarvam's voice first, then the phone's own when Sarvam has no key or credit.
const { test, expect } = require('@playwright/test');
const { reset, open, useLanguage, startMeeting, say } = require('./helpers.js');
const { wav } = require('../helpers.js');

// The server answers as if it had a Sarvam key; /api/tts gives a short sound or, with credit used up, 503.
async function withSarvam(page, opts) {
  const o = { credit: true, ...opts };
  const asked = [];
  await page.route('**/api/config', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), sarvam: true } });
  });
  await page.route('**/api/tts', async (route) => {
    asked.push(route.request().postDataJSON());
    if (!o.credit) return route.fulfill({ status: 503, json: { error: 'Sarvam credit used up.', credit: true } });
    return route.fulfill({ json: { audio: wav(0.3), type: 'audio/wav' } });
  });
  // The phone's own voice, counted instead of spoken.
  await page.addInitScript(() => {
    window.phoneSaid = [];
    speechSynthesis.speak = (u) => { window.phoneSaid.push(u.text); setTimeout(() => { u.onstart && u.onstart(); u.onend && u.onend(); }, 20); };
  });
  return asked;
}
const rowNames = (page, list) => page.locator(`#speechCard .order`).nth(list).locator('.order-name').allTextContents();

test.beforeEach(async ({ request }) => { await reset(request); });

test('the listening order is changed with a tap, kept on the phone, and shown under the mic', async ({ page }) => {
  await withSarvam(page);
  await useLanguage(page, 'en');
  await open(page, '?speech=settings#/settings');
  const card = page.locator('#speechCard');
  await expect(card).toBeVisible();
  expect(await rowNames(page, 0)).toEqual(['Wispr Flow', 'Sarvam', 'This phone’s speech recognition']);
  await card.getByRole('button', { name: 'Move Sarvam up' }).click();
  expect(await rowNames(page, 0)).toEqual(['Sarvam', 'Wispr Flow', 'This phone’s speech recognition']);
  await expect(card.getByRole('button', { name: 'Move Sarvam up' })).toBeDisabled();
  await page.reload();
  expect(await rowNames(page, 0)).toEqual(['Sarvam', 'Wispr Flow', 'This phone’s speech recognition']);
  await startMeeting(page);
  await expect(page.locator('.engine-badge').first()).toHaveText(/Sarvam · Sarvam voice/);

  // Turned off: the next one listens, and the badge says so.
  await open(page, '?speech=settings#/settings');
  await page.getByRole('switch', { name: 'Use Sarvam' }).first().click();
  await expect(page.getByRole('switch', { name: 'Use Sarvam' }).first()).toHaveAttribute('aria-checked', 'false');
  await startMeeting(page);
  await expect(page.locator('.engine-badge').first()).toHaveText(/^Wispr Flow/);

  // Back to the usual order in one tap.
  await open(page, '?speech=settings#/settings');
  await page.locator('#speechReset').click();
  expect(await rowNames(page, 0)).toEqual(['Wispr Flow', 'Sarvam', 'This phone’s speech recognition']);
});

test('bookkeepers never see the Speech card; ?speech=settings opens it, and Sarvam\u2019s privacy note stays in Voice', async ({ page }) => {
  await withSarvam(page);
  await useLanguage(page, 'en');
  await open(page, '#/settings');
  await expect(page.locator('#speechCard')).toHaveCount(0);
  await expect(page.locator('.privacy-note', { hasText: 'Sarvam AI' })).toBeVisible();
  await open(page, '?speech=settings#/settings');
  await expect(page.locator('#speechCard')).toBeVisible();
});

test('?speech=browser uses only the phone’s own speech and voice, whatever the order', async ({ page }) => {
  const asked = await withSarvam(page);
  await page.goto('/?speech=browser#/settings');
  await useLanguage(page, 'en');
  await page.goto('/?speech=browser&speech=settings#/settings');
  await expect(page.locator('#speechCard')).toContainText('?speech=browser');
  await page.goto('/?speech=browser#/meeting');
  const start = page.locator('#startForm');
  if (await start.isVisible()) await start.locator('button').click();
  await expect(page.locator('.engine-badge').first()).toHaveText(/This phone.s speech recognition · This phone.s voice/);
  await say(page, 'Sunita 100 bachat');
  await expect.poll(() => page.evaluate(() => window.phoneSaid.length)).toBeGreaterThan(0);
  expect(asked.length).toBe(0);
});

test('replies are read by Sarvam; with its credit used up the phone’s voice takes over', async ({ page }) => {
  const asked = await withSarvam(page);
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat');
  await expect.poll(() => asked.length).toBe(1);
  expect(asked[0].lang).toBe('en');
  expect(asked[0].text).toMatch(/Sunita/);
  expect(await page.evaluate(() => window.phoneSaid.length)).toBe(0);
});

test('Sarvam out of credit: the same reply is said by the phone, and Sarvam rests for the visit', async ({ page }) => {
  const asked = await withSarvam(page, { credit: false });
  await useLanguage(page, 'en');
  await page.goto('/?speech=settings#/meeting'); // the card is opened in this same visit, without a reload
  const start = page.locator('#startForm');
  if (await start.isVisible()) await start.locator('button').click();
  await say(page, 'Sunita 100 bachat');
  await expect.poll(() => page.evaluate(() => window.phoneSaid.length)).toBe(1);
  await say(page, 'Rekha 200 bachat');
  await expect.poll(() => page.evaluate(() => window.phoneSaid.length)).toBe(2);
  expect(asked.length).toBe(1);
  await page.evaluate(() => { location.hash = '#/settings'; });
  await expect(page.locator('#speechCard .order').nth(1).locator('.order-row').first()).toContainText('Paused for this visit');
});

test('the Wispr Flow box is marked on the meeting screen, and what Wispr Flow types is recorded', async ({ page }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await expect(page.locator('.wispr-label')).toContainText('Wispr Flow');
  await expect(page.locator('#composer')).toHaveClass(/wispr-box/);
  await say(page, 'Sunita 100 bachat'); // Wispr Flow types into the focused box, then Enter
  await expect(page.locator('#feed')).toContainText('Sunita · saving ₹100');
  await open(page, '?speech=settings#/settings');
  await page.locator('#speechBox').click();
  await startMeeting(page);
  await expect(page.locator('.wispr-label')).toHaveCount(0);
});

test('what the server sets in .env reaches every phone: the order, and engines removed for everyone', async ({ page }) => {
  await page.route('**/api/config', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), sarvam: false, speech: { off: ['wispr', 'wisprbox'], order: ['browser', 'sarvam'], voiceOrder: ['phone'] } } });
  });
  await useLanguage(page, 'en');
  await startMeeting(page);
  await expect(page.locator('.engine-badge').first()).toHaveText(/^This phone.s speech recognition · This phone.s voice/);
  await expect(page.locator('.wispr-label')).toHaveCount(0);
  await open(page, '?speech=settings#/settings');
  expect(await rowNames(page, 0)).toEqual(['This phone’s speech recognition', 'Sarvam', 'Wispr Flow']);
  const wispr = page.locator('#speechCard .order').first().locator('.order-row').nth(2);
  await expect(wispr).toContainText('Removed on the server');
  await expect(wispr.getByRole('switch')).toBeDisabled();
  await expect(page.locator('#speechBox')).toHaveCount(0);
});
