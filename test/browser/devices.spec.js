// More than one phone, no internet, a PIN, and a WhatsApp voice note.
const { test, expect, devices } = require('@playwright/test');
const { PORTS, TEST_PIN } = require('./config.js');
const { reset, serverState, setWispr, wisprLog, saved, open, useLanguage, startMeeting, say, expectCash, wavNote } = require('./helpers.js');

test.beforeEach(async ({ request }) => { await reset(request); });

const phone = (browser, port) => browser.newContext({ ...devices['Pixel 7'], baseURL: `http://localhost:${port || PORTS.app}`, serviceWorkers: 'block', locale: 'en-IN' });

test('two phones see the same ledger', async ({ page, browser }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat');
  await saved(page);

  const other = await phone(browser);
  const second = await other.newPage();
  await useLanguage(second, 'en');
  await second.goto('/#/meeting');
  await expectCash(second, 4300); // a new phone opens with what the first one recorded

  await say(page, 'Rekha 100 bachat');
  await saved(page);
  await second.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // as when the phone is picked up again
  await expectCash(second, 4400);
  await other.close();
});

test('with no internet, entries wait on the phone and reach the server when it is back', async ({ page, context, request }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await saved(page);
  await context.setOffline(true);
  await say(page, 'Sunita 100 bachat');
  await expectCash(page, 4300);
  await expect(page.locator('#syncPill')).toHaveClass(/s-(offline|local)/, { timeout: 15000 });
  await context.setOffline(false);
  await saved(page);
  expect((await serverState(request)).meeting.batches.map((b) => b.text)).toEqual(['Sunita 100 bachat']);
});

test('a new phone joins a group that has a PIN', async ({ browser }) => {
  const ctx = await phone(browser, PORTS.pin);
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.locator('#joinForm')).toBeVisible({ timeout: 15000 });
  await page.locator('#joinPin').fill('not-the-pin');
  await page.locator('#joinPin').press('Enter');
  await expect(page.locator('.join-msg')).not.toBeEmpty();
  await page.locator('#joinPin').fill(TEST_PIN);
  // While the ledger is on its way, the box is focused again, as a late tap (or the form's own delayed
  // focus) would do: the group must still open, not wait because someone seems to be typing.
  await page.route('**/api/pull', async (route) => { await new Promise((r) => setTimeout(r, 400)); await route.continue(); });
  await page.locator('#joinPin').press('Enter');
  await page.evaluate(() => { const box = document.getElementById('joinPin'); if (box) box.focus(); });
  await expect(page.locator('#joinForm')).toHaveCount(0, { timeout: 15000 });
  await expect(page.getByText('Jai Maa Durga Mahila SHG').filter({ visible: true }).first()).toBeVisible();
  await ctx.close();
});

test('a WhatsApp voice note is cut at pauses, written down by Wispr Flow and recorded', async ({ page, request }) => {
  await setWispr(request, ['Sunita 100 bachat. Rekha 500 kist 60 byaaj', 'Meena ko 2000 loan']);
  await useLanguage(page, 'en');
  await startMeeting(page);
  await page.locator('#noteFile').setInputFiles({ name: 'meeting-note.wav', mimeType: 'audio/wav', buffer: wavNote(80, 22050, 2) });
  await expect(page.locator('#feed')).toContainText('Meena · loan ₹2,000', { timeout: 20000 });
  await expectCash(page, 2860);
  const { seen } = await wisprLog(request);
  expect(seen).toHaveLength(2);
  for (const piece of seen) {
    expect(piece.rate).toBe(16000);
    expect(piece.seconds).toBeLessThanOrEqual(50.5);
  }
});
