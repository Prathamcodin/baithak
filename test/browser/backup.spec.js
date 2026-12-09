// Password-sealed backups.
const { test, expect } = require('@playwright/test');
const { reset, serverState, open, useLanguage, startMeeting, say, expectCash } = require('./helpers.js');

test.beforeEach(async ({ request }) => { await reset(request); });

const lastApp = (page) => page.locator('.msg.app').last();

test('a backup sealed with a password restores only with that password', async ({ page }) => {
  await useLanguage(page, 'en');
  await open(page, '#/settings');
  await page.locator('#bkMake').click();
  await page.locator('#bkPw').fill('neem-42');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#bkForm button.primary').click()]);
  const file = await download.path();
  const text = require('fs').readFileSync(file, 'utf8');
  expect(text).not.toContain('Sunita');
  expect(JSON.parse(text).enc).toBe('AES-GCM');
  await page.locator('#bkFile').setInputFiles(file);
  await page.locator('#rpwIn').fill('wrong');
  await page.locator('#rpw button.primary').click();
  await expect(page.locator('#modal')).toContainText('Wrong password');
  await page.locator('#rpwIn').fill('neem-42');
  await page.locator('#rpw button.primary').click();
  await expect(page.locator('#modal')).toContainText('Replace everything on this phone');
  await page.locator('#modal [data-a=yes]').click();
  await expect(page.locator('#toast')).toContainText('Backup restored');
});
