// Nicknames said aloud during a meeting.
const { test, expect } = require('@playwright/test');
const { reset, serverState, open, useLanguage, startMeeting, say, expectCash } = require('./helpers.js');

test.beforeEach(async ({ request }) => { await reset(request); });

const lastApp = (page) => page.locator('.msg.app').last();

test('a nickname said aloud is asked about, then means her; one that means someone else is refused', async ({ page }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Sunita ko Sunu bhi kehte hain');
  await expect(lastApp(page)).toContainText('"Sunu" also mean Sunita');
  await say(page, 'haan');
  await expect(lastApp(page)).toContainText('"Sunu" means Sunita');
  await say(page, 'Sunu 100 bachat');
  await expect(lastApp(page).locator('.tag').first()).toContainText('Sunita');
  await say(page, 'Rekha ko Sunu bhi kehte hain');
  await expect(lastApp(page)).toContainText('already means Sunita');
  await open(page, '#/members/m1');
  await expect(page.locator('.aka')).toContainText('Sunu');
});

test('a nickname that only sounds like another member is refused', async ({ page }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Rekha ko Savita bhi kehte hain');
  await expect(lastApp(page)).toContainText('sounds too much like Savitri');
  await say(page, 'Savita 100 bachat');
  await expect(lastApp(page).locator('.tag').first()).toContainText('Savitri');
});
