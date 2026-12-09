// A member's statement between two dates.
const { test, expect } = require('@playwright/test');
const { reset, serverState, open, useLanguage, startMeeting, say, expectCash } = require('./helpers.js');

test.beforeEach(async ({ request }) => { await reset(request); });

const lastApp = (page) => page.locator('.msg.app').last();

test('a member statement shows her meetings between two dates and downloads as CSV', async ({ page }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Rekha 500 kist 60 byaaj');
  await open(page, '#/members/m2');
  await page.locator('#stFrom').fill('2026-01-01');
  await page.locator('#stFrom').dispatchEvent('change');
  await expect(page.locator('#stBody .st-table tbody tr').first()).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#stCsv').click()]);
  expect(download.suggestedFilename()).toMatch(/^baithak-Rekha-2026-01-01-/);
});
