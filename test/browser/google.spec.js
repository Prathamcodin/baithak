// Google Chirp 3, Gemini and Gemini Live in the app: they appear in the Speech card's orders, Gemini reads
// only what the parser could not (and its reading is always asked about, and dropped if not answered),
// Google's voice speaks when it is first, and the Gemini Live button shows only with a key.
const { test, expect } = require('@playwright/test');
const { reset, open, useLanguage, startMeeting, say, expectCash, serverState, saved } = require('./helpers.js');
const { wav } = require('../helpers.js');

// The server answers as if it had Google and Gemini keys. think: what /api/think says.
async function withGoogle(page, opts) {
  const o = { think: { sentence: '', understood: false }, ...opts };
  const log = { think: [], tts: [], live: 0 };
  await page.route('**/api/config', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), google: true, googleVoice: true, gemini: true, live: true, ...(o.config || {}) } });
  });
  await page.route('**/api/think', async (route) => {
    log.think.push(route.request().postDataJSON());
    return route.fulfill({ json: o.think });
  });
  await page.route('**/api/tts', async (route) => {
    log.tts.push(route.request().postDataJSON());
    return route.fulfill({ json: { audio: wav(0.3), type: 'audio/wav' } });
  });
  await page.route('**/api/live', async (route) => { log.live++; return route.fulfill({ status: 503, json: { error: 'no', key: true } }); });
  await page.addInitScript(() => {
    window.phoneSaid = [];
    speechSynthesis.speak = (u) => { window.phoneSaid.push(u.text); setTimeout(() => { u.onstart && u.onstart(); u.onend && u.onend(); }, 20); };
  });
  return log;
}
const rowNames = (page, list) => page.locator('#speechCard .order').nth(list).locator('.order-name').allTextContents();

test.beforeEach(async ({ request }) => { await reset(request); });

test('the Speech card lists Google Chirp 3 and Gemini Live, Google’s voice, and the understanding order', async ({ page }) => {
  await withGoogle(page);
  await useLanguage(page, 'en');
  await open(page, '?speech=settings#/settings');
  const listen = await rowNames(page, 0);
  expect(listen).toEqual(expect.arrayContaining(['Sarvam', 'Google Chirp 3', 'Gemini Live', 'This phone’s speech recognition']));
  expect(await rowNames(page, 1)).toContain('Google voice (Chirp 3 HD)');
  expect(await rowNames(page, 2)).toEqual(['Baithak’s own rules (works offline)', 'Gemini (asks before saving)']);
  // The parser always runs; only Gemini can be switched off.
  await expect(page.getByRole('switch', { name: /Use Baithak/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Move Gemini (asks before saving) up' }).click();
  expect(await rowNames(page, 2)).toEqual(['Gemini (asks before saving)', 'Baithak’s own rules (works offline)']);
  await page.reload();
  expect(await rowNames(page, 2)).toEqual(['Gemini (asks before saving)', 'Baithak’s own rules (works offline)']);
});

test('Gemini reads what the parser could not; its reading is asked about and counts only after yes', async ({ page, request }) => {
  const log = await withGoogle(page, { think: { sentence: 'Sunita 500 bachat', understood: true } });
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat');
  await page.locator('[data-confirm="yes"]').click();
  expect(log.think).toHaveLength(0); // the parser read it: Gemini is not asked
  await say(page, 'sunita ne paanch sau rakhe hain didi');
  await expect(page.locator('#feed')).toContainText('→ Sunita 500 bachat');
  expect(log.think).toHaveLength(1);
  expect(log.think[0].members.map((m) => m.name)).toContain('Sunita');
  await page.locator('[data-confirm="yes"]').click();
  await expectCash(page, 4200 + 100 + 500);
  await saved(page);
  expect((await serverState(request)).meeting.batches).toHaveLength(2);
});

test('a Gemini reading that is not answered is taken out when the next sentence comes', async ({ page }) => {
  await withGoogle(page, { think: { sentence: 'Sunita 5000 bachat', understood: true } });
  await useLanguage(page, 'en');
  await startMeeting(page);
  // replies switched to "ask" even with the confirm switch off: Gemini's readings always ask
  await say(page, 'sunita paanch hazaar shayad');
  await expect(page.locator('[data-confirm="yes"]')).toBeVisible();
  await expectCash(page, 4200 + 5000);
  await say(page, 'Rekha 200 kist');
  await expectCash(page, 4200 + 200); // the 5000 nobody confirmed is gone
});

test('a small Gemini reading taken out says so plainly, not "the large amount"', async ({ page }) => {
  await withGoogle(page, { think: { sentence: 'Sunita 100 bachat', understood: true } });
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'umm sunita didi ne sau jama karaya');
  await expect(page.locator('[data-confirm="yes"]')).toBeVisible();
  await say(page, 'Rekha 200 kist');
  await expectCash(page, 4200 + 200);
  await expect(page.locator('#feed')).toContainText('That entry was not confirmed, so it was taken out.');
  await expect(page.locator('#feed')).not.toContainText('The large amount was not confirmed');
});

test('Gemini never undoes: a reading that is a command other than a question is not used', async ({ page }) => {
  await withGoogle(page, { think: { sentence: 'pichla hatao', understood: true } });
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat');
  await page.locator('[data-confirm="yes"]').click();
  await say(page, 'woh wala galat lag raha hai shayad');
  await expect(page.locator('#feed')).toContainText('woh wala galat');
  await expectCash(page, 4200 + 100); // still there
});

test('Google’s voice speaks when it is first in the speaking order', async ({ page }) => {
  const log = await withGoogle(page);
  await useLanguage(page, 'en');
  await open(page, '?speech=settings#/settings');
  await page.getByRole('button', { name: 'Move Google voice (Chirp 3 HD) up' }).click();
  expect((await rowNames(page, 1))[0]).toBe('Google voice (Chirp 3 HD)');
  await startMeeting(page);
  await expect(page.locator('.engine-badge')).toHaveCount(0); // bookkeepers never see which service speaks
  await page.goto('/?speech=settings#/meeting');
  await expect(page.locator('.engine-badge').first()).toHaveText(/Google voice \(Chirp 3 HD\)/);
  await page.mouse.click(5, 5); // a tap lets the page play sound
  await say(page, 'Sunita 100 bachat');
  await expect.poll(() => log.tts.length).toBeGreaterThan(0);
  expect(log.tts[0].engine).toBe('google');
});

test('the "Ask Baithak" button (Gemini Live) shows only with a key, names no service, and says so when it cannot start', async ({ page }) => {
  const log = await withGoogle(page);
  await useLanguage(page, 'en');
  await startMeeting(page);
  const btn = page.locator('#liveTalk');
  await expect(btn).toHaveText('Ask Baithak');
  await expect(page.locator('#view')).not.toContainText(/Sarvam|Wispr|Google|Gemini/);
  await btn.click();
  await expect(page.locator('.toast, #toast').first()).toContainText('Could not start');
  expect(log.live).toBe(1);
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
});

test('without Google keys nothing new appears', async ({ page }) => {
  await withGoogle(page, { config: { google: false, googleVoice: false, gemini: false, live: false } });
  await useLanguage(page, 'en');
  await startMeeting(page);
  await expect(page.locator('#liveTalk')).toHaveCount(0);
  await say(page, 'kuch bhi nahi samjha');
  await expect(page.locator('#feed')).toContainText('kuch bhi nahi samjha');
});
