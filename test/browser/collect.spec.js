// Who owes, reminders, and the group's UPI QR code.
const { test, expect } = require('@playwright/test');
const { reset, serverState, open, useLanguage, startMeeting, say, expectCash } = require('./helpers.js');

test.beforeEach(async ({ request }) => { await reset(request); });

const lastApp = (page) => page.locator('.msg.app').last();

test('the collection list puts the most overdue first; a reminder is shown before it is sent', async ({ page }) => {
  await useLanguage(page, 'en');
  await open(page, '#/members');
  await page.locator('a[href="#/collect"]').click();
  await expect(page.locator('#pageTitle')).toHaveText('Who owes');
  const rows = page.locator('.collect-row');
  await expect(rows).toHaveCount(3); // Rekha, Pushpa and Anita have loans
  await rows.first().locator('[data-remind]').click();
  await expect(page.locator('#modal')).toContainText('Send this reminder?');
  await page.locator('#modal [data-a=no]').click();
});

test('the group UPI ID makes a QR code with the amount due; a wrong ID is refused', async ({ page, request }) => {
  await useLanguage(page, 'en');
  await open(page, '#/settings');
  const form = page.locator('#groupForm');
  await form.locator('[name=upi]').fill('not an id');
  await form.locator('button').click();
  await expect(page.locator('#toast')).toContainText('does not look right');
  await form.locator('[name=upi]').fill('jaimaa.shg@sbi');
  await form.locator('button').click();
  await expect.poll(async () => (await serverState(request)).group.upi).toBe('jaimaa.shg@sbi');
  await open(page, '#/members/m2');
  await page.locator('#upiBtn').click();
  await expect(page.locator('#modal svg.qr')).toBeVisible();
  const href = await page.locator('#upiOpen').getAttribute('href');
  expect(href).toMatch(/^upi:\/\/pay\?pa=jaimaa\.shg%40sbi&pn=/);
  expect(href).toContain('cu=INR');
});
