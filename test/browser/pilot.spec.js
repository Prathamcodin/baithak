// Field-test numbers counted on the phone.
const { test, expect } = require('@playwright/test');
const { reset, serverState, open, useLanguage, startMeeting, say, expectCash } = require('./helpers.js');

test.beforeEach(async ({ request }) => { await reset(request); });

const lastApp = (page) => page.locator('.msg.app').last();

test('field-test numbers count spoken entries and corrections, with no names or amounts', async ({ page }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat');
  await say(page, 'nahi');
  await say(page, 'Meena 100 bachat');
  await open(page, '#/settings');
  const csv = await page.evaluate(() => localStorage.getItem('baithak.pilot'));
  expect(csv).not.toContain('Sunita');
  expect(csv).not.toContain('100');
  const card = page.locator('.card').filter({ hasText: 'Field-test numbers' });
  await expect(card.locator('.kv').first()).toContainText('2');
});
