// Closing a meeting: the cash count, the note it leaves, and the seal that shows a later change.
const { test, expect } = require('@playwright/test');
const { reset, saved, open, useLanguage, startMeeting, say, expectCash, serverState } = require('./helpers.js');

test.beforeEach(async ({ request, page }) => {
  await reset(request);
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat. Rekha 500 kist, 60 byaaj');
  await expectCash(page, 4860);
});

test('₹500 short: the cash count points to Rekha\'s repayment and the difference is kept in the notes', async ({ page }) => {
  await say(page, 'baithak band');
  await page.locator('#countIn').fill('4360');
  await page.locator('#countIn').press('Enter');
  await expect(page.locator('#countOut')).toContainText('₹500 less than the books');
  await expect(page.locator('#countOut')).toContainText('Rekha: repayment ₹500 is written down');
  await page.locator('#countActs [data-a="close"]').click();
  await expect(page).toHaveURL(/#\/meetings\//);
  await expect(page.locator('#notesInput')).toHaveValue('Cash counted: ₹4,360, ₹500 short of the books.');
  const code = (await page.locator('.seal-code').innerText()).trim();
  expect(code).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
  const share = decodeURIComponent(await page.locator('a.whatsapp').first().getAttribute('href'));
  expect(share).toContain(`Seal: ${code}`);
});

test('a closed meeting changed later is caught by the phone that saw it', async ({ page }) => {
  await say(page, 'baithak band');
  await page.locator('#countIn').fill('4860');
  await page.locator('#countIn').press('Enter');
  await expect(page.locator('#countOut')).toContainText('matches the books');
  await page.locator('#countActs [data-a="close"]').click();
  await expect(page).toHaveURL(/#\/meetings\//);
  const before = (await page.locator('.seal-code').innerText()).trim();
  await saved(page);
  // Someone else changes Rekha's ₹500 repayment in that closed meeting to ₹50, straight on the server.
  const status = await page.evaluate(async () => {
    const got = await (await fetch('/api/state')).json();
    const entry = got.state.history[0].batches.flatMap((b) => b.entries).find((e) => e.type === 'repay');
    entry.amount = 50;
    const put = await fetch('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRev: got.rev, state: got.state }) });
    return put.status;
  });
  expect(status).toBe(200);
  await open(page, '#/home');
  const banner = page.locator('.seal-home');
  await expect(banner).toBeVisible({ timeout: 15000 });
  await banner.click();
  await expect(page.locator('.seal-card.bad')).toContainText(before);
  await page.locator('#sealAccept').click();
  await expect(page.locator('.seal-card.bad')).toHaveCount(0);
  await page.goto('/#/home');
  await expect(page.locator('.seal-home')).toHaveCount(0);
});

test('a sentence undone before closing stays undone: its id is kept after the meeting closes', async ({ page, request }) => {
  // So a phone that was offline with the old sentence cannot bring it back into the next meeting.
  await say(page, 'Meena 100 bachat');
  await page.locator('[data-cmd="undo"]').click();
  await expect(page.locator('#feed')).toContainText('Removed');
  await saved(page);
  const undone = (await serverState(request)).removed.batches;
  expect(undone).toHaveLength(1);
  await say(page, 'baithak band');
  await page.locator('#countIn').fill('4860');
  await page.locator('#countIn').press('Enter');
  await expect(page.locator('#countOut')).toContainText('matches');
  await page.locator('#countActs [data-a="close"]').click();
  await expect(page).toHaveURL(/#\/meetings\//);
  await saved(page);
  expect((await serverState(request)).removed.batches).toEqual(undone);
});

test('a combined payment that was not paid is named at the cash count as one sentence', async ({ page }) => {
  await say(page, 'Anita ne kist aur byaaj milake 600 diye'); // Anita owes ₹5,000: ₹100 interest and ₹500 repayment
  await say(page, 'baithak band');
  await page.locator('#countIn').fill('4860');
  await page.locator('#countIn').press('Enter');
  await expect(page.locator('#countOut')).toContainText('₹600 less than the books');
  await expect(page.locator('#countOut')).toContainText('Anita ne kist aur byaaj milake 600 diye');
});
