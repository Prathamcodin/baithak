// This phone's lock PIN, and the lock when the app opens.
const { test, expect } = require('@playwright/test');
const { reset, serverState, open, useLanguage, startMeeting, say, expectCash } = require('./helpers.js');

test.beforeEach(async ({ request }) => { await reset(request); });

const lastApp = (page) => page.locator('.msg.app').last();

test('the phone lock: set a PIN, wrong PINs are logged, downloads and backups need it', async ({ page }) => {
  await useLanguage(page, 'en');
  await open(page, '#/settings');
  await page.locator('#lockSet').click();
  await page.locator('#pin1').fill('4826');
  await page.locator('#pin2').fill('4826');
  await page.locator('#newPin button.primary').click();
  await expect(page.locator('#lockOff')).toBeVisible();
  // a fresh visit asks for the PIN before a backup
  await page.reload();
  await page.locator('#bkMake').click();
  await expect(page.locator('#lockPin')).toBeVisible();
  await page.locator('#lockPin').fill('1111');
  await page.locator('#lockForm button.primary').click();
  await expect(page.locator('#lockMsg')).toHaveText('Wrong PIN.');
  await page.locator('#lockPin').fill('4826');
  await page.locator('#lockForm button.primary').click();
  await expect(page.locator('#bkPw')).toBeVisible();
  await page.locator('#modal [data-a=no]').click();
  await page.reload(); // the settings page is drawn again with the log as it is now
  await expect(page.locator('.act-list')).toContainText('Wrong PIN tried');
  await expect(page.locator('.act-list')).toContainText('Phone PIN set');
});

test('"ask when the app opens" shows nothing of the ledger until the PIN is given', async ({ page }) => {
  await useLanguage(page, 'en');
  await open(page, '#/settings');
  await page.locator('#lockSet').click();
  await page.locator('#pin1').fill('2468');
  await page.locator('#pin2').fill('2468');
  await page.locator('#newPin button.primary').click();
  await page.locator('#lockOpenSwitch').click();
  await page.reload();
  await expect(page.locator('body')).toHaveClass(/app-locked/);
  await expect(page.locator('#shell')).toBeHidden();
  await page.locator('#lockPin').fill('2468');
  await page.locator('#lockForm button.primary').click();
  await expect(page.locator('body')).not.toHaveClass(/app-locked/);
  await expect(page.locator('#shell')).toBeVisible();
});
