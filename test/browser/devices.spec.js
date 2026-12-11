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

test('two phones lending the same cash at once: both loans are kept and the later one is flagged for checking', async ({ page, browser, request }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat');
  await saved(page); // ₹4,300 in the box

  const other = await phone(browser);
  const second = await other.newPage();
  await useLanguage(second, 'en');
  await second.goto('/#/meeting');
  await expectCash(second, 4300);
  await other.setOffline(true); // the second phone loses its connection

  await say(page, 'Meena ko 4000 loan'); // fits the cash on this phone
  await saved(page);
  await say(second, 'Geeta ko 4000 loan'); // and on that one
  await expectCash(second, 300);
  await other.setOffline(false);
  // Back online, its save meets the other phone's: the two meetings are merged and checked together.
  await expect.poll(async () => (await serverState(request)).meeting.batches.map((b) => b.text), { timeout: 30000 })
    .toEqual(['Sunita 100 bachat', 'Meena ko 4000 loan', 'Geeta ko 4000 loan']);
  const batches = (await serverState(request)).meeting.batches;
  expect(batches[2].notes.map((n) => n.code)).toContain('merge_cash'); // kept with the sentence, so every phone flags it
  await second.reload(); // the phone opened again: what it shows comes from what it saved
  await expect(second.locator('#feed')).toContainText('Two phones recorded money going out at the same time');
  await expect(second.locator('#feed')).toContainText('is more than the cash left (₹300)');
  await other.close();
});

test('a meeting closed on one phone while the other still records: the later entry goes to a new meeting and both phones say so', async ({ page, browser, request }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat');
  await saved(page);
  const other = await phone(browser);
  const second = await other.newPage();
  await useLanguage(second, 'en');
  await second.goto('/#/meeting');
  await expectCash(second, 4300);
  await other.setOffline(true); // it does not hear about the close
  await say(page, 'baithak band');
  await page.locator('#countActs [data-a="skip"]').click();
  await expect.poll(async () => (await serverState(request)).history.length, { timeout: 15000 }).toBe(1);
  await say(second, 'Geeta 100 bachat');
  await other.setOffline(false);
  await second.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(second.locator('#toast')).toContainText('kept in a new meeting for today', { timeout: 30000 });
  // the toast comes when the phone takes in the server's copy; its own save of the moved entry follows
  await expect.poll(async () => (await serverState(request)).meeting.batches.map((b) => b.text), { timeout: 15000 }).toEqual(['Geeta 100 bachat']);
  const st = await serverState(request);
  expect(st.history[0].batches.map((b) => b.text)).toEqual(['Sunita 100 bachat']);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // the first phone picked up again
  await expect(page.locator('#toast')).toContainText('kept in a new meeting for today', { timeout: 15000 });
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

test('a lone "nahi" inside a voice note is conversation, not an answer: no entry is removed', async ({ page, request }) => {
  // "Is this right?" is on, but it is for people answering live, not for pieces of a recording.
  await setWispr(request, ['Sunita 100 bachat. Rekha 500 kist 60 byaaj', 'nahi', 'Meena ko 2000 loan', 'Geeta 100 bachat']);
  await useLanguage(page, 'en');
  await startMeeting(page);
  await page.locator('#noteFile').setInputFiles({ name: 'meeting-note.wav', mimeType: 'audio/wav', buffer: wavNote(120, 22050, 2) });
  await expect(page.locator('#feed')).toContainText('Geeta · saving ₹100', { timeout: 30000 }); // the last of the 4 pieces
  await expectCash(page, 2960);
  await expect(page.locator('#feed')).not.toContainText('Removed');
  await expect(page.locator('[data-confirm]')).toHaveCount(0);
  expect((await wisprLog(request)).seen).toHaveLength(4);
});

test('review 5: a server error page while the app opens is a short outage, not "no server": the phone keeps trying and saves', async ({ page, request }) => {
  let failures = 1;
  await page.route('**/api/pull', (route) => (failures-- > 0
    ? route.fulfill({ status: 502, contentType: 'text/html', body: '<html><body>Bad gateway</body></html>' })
    : route.fallback()));
  await useLanguage(page, 'en'); // opening waits until the ledger is saved on the server: never stuck on "this phone only"
  expect(failures).toBeLessThan(1);
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat');
  await expect(page.locator('#syncPill')).toHaveClass(/s-saved/, { timeout: 40000 });
  expect((await serverState(request)).meeting.batches.map((b) => b.text)).toEqual(['Sunita 100 bachat']);
});

test('a new app version does not reload the page while a sentence is typed but not sent', async ({ page }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await page.fill('#composerInput', 'Meena 100 bachat');
  await page.locator('#view').click({ position: { x: 5, y: 5 } });
  await page.evaluate(() => { window.__same = 1; sessionStorage.removeItem('baithak.updatedAt'); });
  await page.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'baithak-updated' } })));
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => window.__same)).toBe(1);
  await expect(page.locator('#composerInput')).toHaveValue('Meena 100 bachat');
});
