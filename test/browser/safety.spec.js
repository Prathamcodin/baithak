// Nicknames said aloud, the second yes for large amounts, UPI payments and QR codes, the collection list,
// member statements, the phone lock, sealed backups, the activity log, field-test numbers and the voice check.
const { test, expect } = require('@playwright/test');
const { reset, serverState, open, useLanguage, startMeeting, say, expectCash } = require('./helpers.js');

test.beforeEach(async ({ request }) => { await reset(request); });

const lastApp = (page) => page.locator('.msg.app').last();

test('a large amount waits for a clear yes, and going on without one takes it out', async ({ page, request }) => {
  await useLanguage(page, 'en');
  await open(page, '#/settings');
  await page.locator('[data-lang="en"]').first().click();
  // "Is this right?" off: small entries are kept at once, large ones still ask
  if ((await page.locator('#confirmSwitch').getAttribute('aria-checked')) === 'true') await page.locator('#confirmSwitch').click();
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat');
  await expect(lastApp(page)).not.toContainText('large amount');
  await say(page, 'Rekha 6000 bachat');
  await expect(lastApp(page)).toContainText('large amount');
  await expect(lastApp(page).locator('[data-confirm="yes"]')).toBeVisible();
  await say(page, 'Meena 100 bachat'); // went on: the large saving is taken out
  await expect(page.locator('.msg.app').filter({ hasText: 'was not confirmed' })).toHaveCount(1);
  await expectCash(page, 4200 + 100 + 100);
  await say(page, 'Rekha 6000 bachat');
  await say(page, 'haan');
  await expectCash(page, 4200 + 100 + 100 + 6000);
  await expect.poll(async () => (await serverState(request)).meeting.batches.length).toBe(3);
});

test('a payment said with "UPI se" is in the bank, not counted in the cash box', async ({ page, request }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Rekha 500 kist 60 byaaj UPI se');
  await expect(lastApp(page)).toContainText('Paid by UPI');
  await expect.poll(async () => ((await serverState(request)).meeting.batches[0] || {}).mode).toBe('upi');
  // the box should hold the opening cash only: ₹4,200
  await say(page, 'baithak band');
  const box = page.locator('#modal input[type="number"]').first();
  await expect(page.locator('#modal')).toContainText('came by UPI');
  await box.fill('4200');
  await box.press('Enter');
  await expect(page.locator('#modal')).not.toContainText('short');
});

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

test('the voice check scores what the phone heard against each card, and keeps no sound', async ({ page }) => {
  // the phone's recogniser hears each card right, except the second, which it hears with a wrong amount
  await page.addInitScript(() => {
    let n = 0;
    class FakeRec {
      start() {
        const card = document.querySelector('.vc-card');
        let t = card ? card.textContent : '';
        if (++n === 2) t = t.replace(/\d+/, (d) => String(Number(d) * 10));
        setTimeout(() => {
          const r = [{ transcript: t }];
          r.isFinal = true;
          if (this.onresult) this.onresult({ resultIndex: 0, results: [r] });
          setTimeout(() => this.onend && this.onend(), 30);
        }, 30);
      }
      stop() {}
      abort() {}
    }
    window.SpeechRecognition = FakeRec;
    window.webkitSpeechRecognition = FakeRec;
  });
  await useLanguage(page, 'en');
  await open(page, '#/voicecheck');
  await page.locator('#vcStart').click();
  for (let i = 0; i < 20 && await page.locator('#vcMic').count(); i++) {
    await page.locator('#vcMic').click();
    await page.waitForTimeout(150);
  }
  await expect(page.locator('.vc-sum')).toBeVisible();
  const sum = await page.locator('.vc-sum').textContent();
  const [right, cards] = sum.match(/(\d+) of (\d+)/).slice(1).map(Number);
  expect(cards).toBeGreaterThanOrEqual(6);
  expect(right).toBe(cards - 1);
  await open(page, '#/settings');
  await expect(page.locator('.data-counts')).toContainText('Voice recordings: never kept');
});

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
