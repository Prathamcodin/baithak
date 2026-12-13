// The group's bank account in the app: said aloud in the meeting, shown on the home page, checked at closing.
const { test, expect } = require('@playwright/test');
const { reset, serverState, open, useLanguage, startMeeting, say, expectCash } = require('./helpers.js');

test.beforeEach(async ({ request }) => { await reset(request); });

const lastApp = (page) => page.locator('.msg.app').last();

test('cash taken to the bank leaves the box, the passbook is checked, and home shows the bank balance', async ({ page, request }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'bank balance 10000'); // the bank sakhi reads the passbook
  await expect(lastApp(page)).toContainText('Bank balance noted: ₹10,000');
  await say(page, 'Sunita 100 bachat');
  await say(page, 'haan');
  await say(page, '3000 bank mein jama kiya');
  await expect(lastApp(page)).toContainText('₹3,000 taken from the cash box to the bank. Bank balance now ₹13,000.');
  await say(page, 'haan');
  await expectCash(page, 4200 + 100 - 3000);
  await say(page, 'bank balance 13000');
  await expect(lastApp(page)).toContainText('The passbook matches the books: ₹13,000.');
  await expect.poll(async () => (await serverState(request)).meeting.batches.filter((b) => b.funds).length).toBe(3);
  await open(page, '#/home');
  await expect(page.locator('.hc-bank')).toContainText('Bank ₹13,000');
  await expect(page.locator('.fund-list')).toContainText('Group bank account');
});

test('a large bank withdrawal waits for a clear yes, like a large saving', async ({ page }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'bank balance 20000');
  await say(page, 'bank se 8000 nikale');
  await expect(lastApp(page)).toContainText('large amount');
  await say(page, 'Meena 100 bachat'); // went on without a yes
  await expect(page.locator('.msg.app').filter({ hasText: 'The large amount was not confirmed' })).toHaveCount(1);
  await expectCash(page, 4200 + 100);
});

test('on a 375px phone the bank row keeps its balance beside the name, and the card icon stays beside its title', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await useLanguage(page, 'hi');
  await startMeeting(page);
  await say(page, 'bank balance 15000');
  await open(page, '#/home');
  const row = page.locator('.fund-row').filter({ hasText: 'समूह का बैंक खाता' });
  await expect(row).toContainText('₹15,000');
  const pos = await row.evaluate((r) => {
    const name = r.querySelector('b').getBoundingClientRect();
    const num = r.querySelector('.num').getBoundingClientRect();
    const head = r.closest('.card').querySelector('.card-head');
    const title = head.querySelector(':scope > div').getBoundingClientRect();
    const icon = head.querySelector(':scope > svg').getBoundingClientRect();
    return { sameLine: Math.abs(num.top - name.top) < 20, iconBeside: icon.top < title.bottom };
  });
  expect(pos).toEqual({ sameLine: true, iconBeside: true });
});
