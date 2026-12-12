// The in-app voice check.
const { test, expect } = require('@playwright/test');
const { reset, serverState, open, useLanguage, startMeeting, say, expectCash } = require('./helpers.js');

test.beforeEach(async ({ request }) => { await reset(request); });

const lastApp = (page) => page.locator('.msg.app').last();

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
  // The phone's own recogniser only: with a Wispr Flow or Sarvam key each card would be recorded instead.
  await page.route('**/api/config', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), wispr: false, sarvam: false } });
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
