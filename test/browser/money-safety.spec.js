// Money that needs a second look: a large amount, and a payment made by UPI rather than in cash.
const { test, expect } = require('@playwright/test');
const { reset, serverState, open, useLanguage, startMeeting, say, expectCash } = require('./helpers.js');

test.beforeEach(async ({ request }) => { await reset(request); });

const lastApp = (page) => page.locator('.msg.app').last();

test('a large amount waits for a clear yes, and going on without one takes it out', async ({ page, request }) => {
  await useLanguage(page, 'en');
  await open(page, '#/settings');
  await page.locator('[data-lang="en"]').first().click();
  // "Is this right?" off: small entries are kept at once, large ones still ask
  if ((await page.locator('#confirmSwitch').getAttribute('aria-checked')) === 'true') await page.locator('#confirmSwitch').click();
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat');
  await expect(lastApp(page)).not.toContainText('large amount');
  await say(page, 'Rekha 6000 bachat');
  await expect(lastApp(page)).toContainText('large amount');
  await expect(lastApp(page).locator('[data-confirm="yes"]')).toBeVisible();
  await say(page, 'Meena 100 bachat'); // went on: the large saving is taken out
  await expect(page.locator('.msg.app').filter({ hasText: 'was not confirmed' })).toHaveCount(1);
  await expectCash(page, 4200 + 100 + 100);
  await say(page, 'Rekha 6000 bachat');
  await say(page, 'haan');
  await expectCash(page, 4200 + 100 + 100 + 6000);
  await expect.poll(async () => (await serverState(request)).meeting.batches.length).toBe(3);
});

test('a large amount still waiting for its yes is asked again after the app is reloaded', async ({ page }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Rekha 6000 bachat');
  await expect(lastApp(page)).toContainText('large amount');
  await page.reload(); // the phone restarted the page before anyone answered
  await expect(lastApp(page)).toContainText('large amount');
  await expect(lastApp(page).locator('[data-confirm="no"]')).toBeVisible();
  await say(page, 'nahi');
  await expectCash(page, 4200);
});

test('a payment said with "UPI se" is in the bank, not counted in the cash box', async ({ page, request }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Rekha 500 kist 60 byaaj UPI se');
  await expect(lastApp(page)).toContainText('Paid by UPI');
  await expect.poll(async () => ((await serverState(request)).meeting.batches[0] || {}).mode).toBe('upi');
  // the box should hold the opening cash only: ₹4,200
  await say(page, 'baithak band');
  const box = page.locator('#modal input[type="number"]').first();
  await expect(page.locator('#modal')).toContainText('came by UPI');
  await box.fill('4200');
  await box.press('Enter');
  await expect(page.locator('#modal')).not.toContainText('short');
});
