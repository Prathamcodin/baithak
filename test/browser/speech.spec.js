// The phone's own speech recognition (no Wispr Flow), as on the live site: Android Chrome repeats what it has
// already finalised, and changes its mind about a name. A repeat is heard once, and two names never both get paid.
const { test, expect } = require('@playwright/test');
const { reset, useLanguage, startMeeting, say, expectCash } = require('./helpers.js');

// A stand-in for the browser's SpeechRecognition that sends the final results it is given, one by one.
async function fakeSpeech(page, finals) {
  await page.addInitScript((list) => {
    class FakeRec {
      start() {
        setTimeout(() => {
          const results = [];
          list.forEach((t, n) => setTimeout(() => {
            const r = [{ transcript: t }];
            r.isFinal = true;
            results.push(r);
            this.onresult && this.onresult({ results: results.slice() });
            if (n === list.length - 1) setTimeout(() => this.onend && this.onend(), 50);
          }, n * 30));
        }, 20);
      }
      stop() {}
    }
    window.SpeechRecognition = FakeRec;
    window.webkitSpeechRecognition = FakeRec;
  }, finals);
  await page.route('**/api/config', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), wispr: false } });
  });
}

test.beforeEach(async ({ request }) => { await reset(request); });

test('a repeat that differs only in case, "₹" or a full stop is heard once', async ({ page }) => {
  await fakeSpeech(page, ['Sunita 500 bachat.', 'sunita ₹500 bachat']);
  await useLanguage(page, 'en');
  await startMeeting(page);
  await page.locator('#orb').click();
  await expect(page.locator('#feed')).toContainText('Sunita · saving ₹500');
  await expectCash(page, 4700);
  // what was heard is shown once, not "Sunita 500 bachat. sunita ₹500 bachat" with a "said twice" note
  await expect(page.locator('#feed')).not.toContainText('said twice');
  await expect(page.locator('#feed')).not.toContainText('Sunita 500 bachat. sunita');
});

test('two names back to back are asked about with buttons; the tap records it for one member', async ({ page }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Anita Sunita 500 bachat');
  await expect(page.locator('#feed')).toContainText('Two names were heard together: Anita / Sunita.');
  const pick = page.locator('.pick-row').last();
  await expect(pick.locator('[data-pick]')).toHaveCount(2);
  await expectCash(page, 4200);
  await pick.locator('[data-pick]', { hasText: /^Sunita$/ }).click();
  await expect(page.locator('#feed')).toContainText('Sunita · saving ₹500');
  await expect(page.locator('#feed')).not.toContainText('Anita · saving');
  await expectCash(page, 4700);
  // said on purpose, both are recorded
  await say(page, 'Anita aur Rekha 100 bachat');
  await expect(page.locator('#feed')).toContainText('Anita · saving ₹100');
  await expect(page.locator('#feed')).toContainText('Rekha · saving ₹100');
});
