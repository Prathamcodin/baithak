// A meeting, typed the way it would be spoken: entries, checks, undo, "Is this right?", balance questions, Tamil.
// The test group starts with ₹4,200 in cash; Rekha owes ₹3,000 (interest ₹60 a month).
const { test, expect } = require('@playwright/test');
const { reset, serverState, saved, useLanguage, startMeeting, say, expectCash } = require('./helpers.js');

test.beforeEach(async ({ request, page }) => {
  await reset(request);
  await useLanguage(page, 'en');
});

test('entries said in Hinglish fill the ledger, the register and the cash, and reach the server', async ({ page, request }) => {
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat. Rekha 500 kist, 60 byaaj');
  await expect(page.locator('#feed')).toContainText('Sunita · saving ₹100');
  await expect(page.locator('#feed')).toContainText('Rekha · repayment ₹500');
  await expect(page.locator('#feed')).toContainText('Rekha · interest ₹60');
  await expectCash(page, 4860);
  await expect(page.locator('[data-tick="m1"]')).toHaveClass(/saved/);
  await saved(page);
  const st = await serverState(request);
  expect(st.meeting.batches.map((b) => b.text)).toEqual(['Sunita 100 bachat. Rekha 500 kist, 60 byaaj']);
});

test('a wrong amount is flagged, and Undo removes the whole sentence', async ({ page, request }) => {
  await startMeeting(page);
  await say(page, 'Rekha 200 byaaj');
  await expect(page.locator('#feed .note.warn')).toContainText('₹60');
  await expectCash(page, 4400); // still recorded, so nothing is lost
  await page.locator('[data-cmd="undo"]').click();
  await expectCash(page, 4200);
  await expect(page.locator('#feed')).toContainText('Removed: “Rekha 200 byaaj”'); // the activity list is a log: it says what was removed
  await expect(page.locator('[data-cmd="undo"]')).toHaveCount(0); // nothing left to undo: the meeting can be cancelled instead
  await expect(page.locator('#cancelMeeting')).toBeVisible();
  await saved(page);
  expect((await serverState(request)).meeting.batches).toEqual([]);
});

test('"Is this right?" answered with a correction: "nahi, byaaj 40 tha" fixes just that amount', async ({ page, request }) => {
  await startMeeting(page);
  await say(page, 'Rekha 500 kist, 60 byaaj');
  await expect(page.locator('[data-confirm="no"]')).toBeVisible();
  await say(page, 'nahi, byaaj 40 tha');
  await expect(page.locator('#feed')).toContainText('Rekha · interest ₹40');
  await expect(page.locator('[data-confirm="yes"]')).toBeVisible(); // the corrected line is asked about again
  await page.locator('[data-confirm="yes"]').click();
  await expectCash(page, 4200 + 500 + 40);
  await saved(page);
  const batches = (await serverState(request)).meeting.batches;
  expect(batches).toHaveLength(1);
  expect(batches[0].entries.map((e) => [e.type, e.amount])).toEqual([['repay', 500], ['interest', 40]]);
});

test('"Is this right?" is on from the start: yes keeps the entry, "nahi" removes it', async ({ page, request }) => {
  await expect(page.locator('#confirmSwitch')).toHaveAttribute('aria-checked', 'true'); // nobody had to turn it on
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat');
  await page.locator('[data-confirm="yes"]').click();
  await expect(page.locator('#feed')).toContainText('Confirmed by the member.');
  await say(page, 'Meena 100 bachat');
  await expect(page.locator('[data-confirm="no"]')).toBeVisible();
  await say(page, 'nahi');
  await expect(page.locator('#feed')).toContainText('Removed: “Meena 100 bachat”');
  await expectCash(page, 4300);
  await saved(page);
  expect((await serverState(request)).meeting.batches.map((b) => b.text)).toEqual(['Sunita 100 bachat']);
});

test('"Is this right?" turned off stays off on that phone, even after the app is opened again', async ({ page }) => {
  await page.locator('#confirmSwitch').click();
  await expect(page.locator('#confirmSwitch')).toHaveAttribute('aria-checked', 'false');
  await page.reload();
  await expect(page.locator('#confirmSwitch')).toHaveAttribute('aria-checked', 'false');
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat');
  await expect(page.locator('#feed')).toContainText('Sunita · saving ₹100');
  await expect(page.locator('[data-confirm]')).toHaveCount(0);
});

test('a phone that kept the old default (off) gets "Is this right?" on', async ({ page }) => {
  // What a phone saved before the switch had its own key: the whole ledger, with confirm: false in it.
  await page.evaluate(() => {
    const st = JSON.parse(localStorage.getItem('baithak.v5'));
    localStorage.setItem('baithak.v5', JSON.stringify({ ...st, confirm: false }));
    localStorage.removeItem('baithak.confirm');
  });
  await page.reload();
  await expect(page.locator('#confirmSwitch')).toHaveAttribute('aria-checked', 'true');
});

test('a member asks for her balance: Baithak answers and records nothing', async ({ page }) => {
  await startMeeting(page);
  await say(page, 'Rekha ka hisaab batao');
  await expect(page.locator('#feed')).toContainText('₹3,000');
  await expect(page.locator('#feed')).toContainText('₹2,400');
  await expectCash(page, 4200);
});

test('in Tamil, the app and the ledger are in Tamil', async ({ page }) => {
  await useLanguage(page, 'ta');
  await startMeeting(page);
  await say(page, 'சுனிதா நூறு ரூபாய் சேமிப்பு');
  await expect(page.locator('#feed .tag.saving')).toContainText('சுனிதா');
  await expectCash(page, 4300);
});

test('in Kannada, the app and the ledger are in Kannada', async ({ page }) => {
  await useLanguage(page, 'kn');
  await expect(page.locator('html')).toHaveAttribute('lang', 'kn');
  await startMeeting(page);
  await say(page, 'ಸುನೀತಾ ನೂರು ರೂಪಾಯಿ ಉಳಿತಾಯ. ರೇಖಾ ಐನೂರು ಕಂತು ಅರವತ್ತು ಬಡ್ಡಿ');
  await expect(page.locator('#feed .tag.saving')).toContainText('ಉಳಿತಾಯ');
  await expect(page.locator('#feed')).toContainText('ಸರಿಯೇ?'); // "Is this right?" in Kannada
  await expectCash(page, 4860);
  await say(page, 'ಕಮಲಾ ಬಂದಿಲ್ಲ');
  await say(page, 'ಸಭೆ ಮುಗಿಸಿ');
  await expect(page.locator('#countIn')).toBeVisible();
  await expect(page.locator('.modal, dialog').first()).toContainText('ನಗದು ಪೆಟ್ಟಿಗೆ ಎಣಿಸಿ');
});
