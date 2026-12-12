// Settings → Speech: the listening and speaking orders, switched on the phone in seconds (at a demo,
// once the organisers say what may be used), the Wispr Flow typing box, and the speaking chain:
// Sarvam's voice first, then the phone's own when Sarvam has no key or credit.
const { test, expect } = require('@playwright/test');
const { reset, open, useLanguage, startMeeting, say, expectCash, wavNote } = require('./helpers.js');
const { wav } = require('../helpers.js');

// The server answers as if it had a Sarvam key; /api/tts gives a short sound or, with credit used up, 503.
async function withSarvam(page, opts) {
  const o = { credit: true, ...opts };
  const asked = [];
  await page.route('**/api/config', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), sarvam: true } });
  });
  await page.route('**/api/tts', async (route) => {
    asked.push(route.request().postDataJSON());
    if (!o.credit) return route.fulfill({ status: 503, json: { error: 'Sarvam credit used up.', credit: true } });
    return route.fulfill({ json: { audio: wav(0.3), type: 'audio/wav' } });
  });
  // The phone's own voice, counted instead of spoken.
  await page.addInitScript(() => {
    window.phoneSaid = [];
    speechSynthesis.speak = (u) => { window.phoneSaid.push(u.text); setTimeout(() => { u.onstart && u.onstart(); u.onend && u.onend(); }, 20); };
  });
  return asked;
}
// The engine badge is shown only with ?speech=settings: bookkeepers never see which services run.
const adminMeeting = async (page, extra) => { await page.goto(`/?${extra ? `${extra}&` : ''}speech=settings#/meeting`); await expect(page.locator('#composerInput')).toBeVisible(); };
const rowNames = (page, list) => page.locator(`#speechCard .order`).nth(list).locator('.order-name').allTextContents();

test.beforeEach(async ({ request }) => { await reset(request); });

test('the listening order is changed with a tap, kept on the phone, and shown under the mic', async ({ page }) => {
  await withSarvam(page);
  await useLanguage(page, 'en');
  await open(page, '?speech=settings#/settings');
  const card = page.locator('#speechCard');
  await expect(card).toBeVisible();
  expect(await rowNames(page, 0)).toEqual(['Wispr Flow', 'Sarvam', 'Gnani', 'Google Chirp 3', 'This phone’s speech recognition', 'Gemini Live']);
  await card.getByRole('button', { name: 'Move Sarvam up' }).click();
  expect(await rowNames(page, 0)).toEqual(['Sarvam', 'Wispr Flow', 'Gnani', 'Google Chirp 3', 'This phone’s speech recognition', 'Gemini Live']);
  await expect(card.getByRole('button', { name: 'Move Sarvam up' })).toBeDisabled();
  await page.reload();
  expect(await rowNames(page, 0)).toEqual(['Sarvam', 'Wispr Flow', 'Gnani', 'Google Chirp 3', 'This phone’s speech recognition', 'Gemini Live']);
  await startMeeting(page);
  await expect(page.locator('.engine-badge')).toHaveCount(0);
  await adminMeeting(page);
  await expect(page.locator('.engine-badge').first()).toHaveText(/Sarvam · Sarvam voice/);

  // Turned off: the next one listens, and the badge says so.
  await open(page, '?speech=settings#/settings');
  await page.getByRole('switch', { name: 'Use Sarvam' }).first().click();
  await expect(page.getByRole('switch', { name: 'Use Sarvam' }).first()).toHaveAttribute('aria-checked', 'false');
  await startMeeting(page);
  await adminMeeting(page);
  await expect(page.locator('.engine-badge').first()).toHaveText(/^Wispr Flow/);

  // Back to the usual order in one tap.
  await open(page, '?speech=settings#/settings');
  await page.locator('#speechReset').click();
  expect(await rowNames(page, 0)).toEqual(['Wispr Flow', 'Sarvam', 'Gnani', 'Google Chirp 3', 'This phone’s speech recognition', 'Gemini Live']);
});

// A phone that saved its own listening order before Gnani was added: Gnani joins right after Sarvam, not at the
// end behind the phone's own recogniser (which is always there, so Gnani would never be tried).
test('an order saved before Gnani existed gets Gnani right after Sarvam, and keeps the rest as it was saved', async ({ page }) => {
  await useLanguage(page, 'en');
  await page.addInitScript(() => {
    localStorage.setItem('baithak.speech', JSON.stringify({ listen: ['sarvam', 'wispr', 'google', 'live', 'browser'], off: {}, box: true }));
  });
  await open(page, '?speech=settings#/settings');
  expect(await rowNames(page, 0)).toEqual(['Sarvam', 'Gnani', 'Wispr Flow', 'Google Chirp 3', 'Gemini Live', 'This phone’s speech recognition']);
});

test('bookkeepers never see the Speech card; ?speech=settings opens it; the privacy note in Voice names no service', async ({ page }) => {
  await withSarvam(page);
  await useLanguage(page, 'en');
  await open(page, '#/settings');
  await expect(page.locator('#speechCard')).toHaveCount(0);
  await expect(page.locator('.privacy-note', { hasText: 'online speech service' })).toBeVisible();
  await expect(page.locator('main, #view').first()).not.toContainText(/Sarvam|Wispr|Google Chirp|Gemini/);
  await open(page, '?speech=settings#/settings');
  await expect(page.locator('#speechCard')).toBeVisible();
});

test('?speech=browser uses only the phone’s own speech and voice, whatever the order', async ({ page }) => {
  const asked = await withSarvam(page);
  await page.goto('/?speech=browser#/settings');
  await useLanguage(page, 'en');
  await page.goto('/?speech=browser&speech=settings#/settings');
  await expect(page.locator('#speechCard')).toContainText('?speech=browser');
  await page.goto('/?speech=browser#/meeting');
  const start = page.locator('#startForm');
  if (await start.isVisible()) await start.locator('button').click();
  await adminMeeting(page, 'speech=browser');
  await expect(page.locator('.engine-badge').first()).toHaveText(/This phone.s speech recognition · This phone.s voice/);
  await say(page, 'Sunita 100 bachat');
  await expect.poll(() => page.evaluate(() => window.phoneSaid.length)).toBeGreaterThan(0);
  expect(asked.length).toBe(0);
});

test('replies are read by Sarvam; with its credit used up the phone’s voice takes over', async ({ page }) => {
  const asked = await withSarvam(page);
  await useLanguage(page, 'en');
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat');
  await expect.poll(() => asked.length).toBe(1);
  expect(asked[0].lang).toBe('en');
  expect(asked[0].text).toMatch(/Sunita/);
  expect(await page.evaluate(() => window.phoneSaid.length)).toBe(0);
});

test('Sarvam out of credit: the same reply is said by the phone, and Sarvam rests for the visit', async ({ page }) => {
  const asked = await withSarvam(page, { credit: false });
  await useLanguage(page, 'en');
  await page.goto('/?speech=settings#/meeting'); // the card is opened in this same visit, without a reload
  const start = page.locator('#startForm');
  if (await start.isVisible()) await start.locator('button').click();
  await say(page, 'Sunita 100 bachat');
  await expect.poll(() => page.evaluate(() => window.phoneSaid.length)).toBe(1);
  await say(page, 'Rekha 200 bachat');
  await expect.poll(() => page.evaluate(() => window.phoneSaid.length)).toBe(2);
  expect(asked.length).toBe(1);
  await page.evaluate(() => { location.hash = '#/settings'; });
  await expect(page.locator('#speechCard .order').nth(1).locator('.order-row').first()).toContainText('Paused for this visit');
});

test('the Wispr Flow box is marked on the meeting screen, and what Wispr Flow types is recorded', async ({ page }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await expect(page.locator('.wispr-label')).toContainText('dictation keyboard');
  await expect(page.locator('.wispr-label')).not.toContainText('Wispr');
  await expect(page.locator('#composer')).toHaveClass(/wispr-box/);
  await say(page, 'Sunita 100 bachat'); // Wispr Flow types into the focused box, then Enter
  await expect(page.locator('#feed')).toContainText('Sunita · saving ₹100');
  await open(page, '?speech=settings#/settings');
  await page.locator('#speechBox').click();
  await startMeeting(page);
  await expect(page.locator('.wispr-label')).toHaveCount(0);
});

test('what the server sets in .env reaches every phone: the order, and engines removed for everyone', async ({ page }) => {
  await page.route('**/api/config', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), sarvam: false, speech: { off: ['wispr', 'wisprbox'], order: ['browser', 'sarvam'], voiceOrder: ['phone'] } } });
  });
  await useLanguage(page, 'en');
  await startMeeting(page);
  await adminMeeting(page);
  await expect(page.locator('.engine-badge').first()).toHaveText(/^This phone.s speech recognition · This phone.s voice/);
  await expect(page.locator('.wispr-label')).toHaveCount(0);
  await open(page, '?speech=settings#/settings');
  expect(await rowNames(page, 0)).toEqual(['This phone’s speech recognition', 'Sarvam', 'Wispr Flow', 'Gnani', 'Google Chirp 3', 'Gemini Live']);
  const wispr = page.locator('#speechCard .order').first().locator('.order-row').nth(2);
  await expect(wispr).toContainText('Removed on the server');
  await expect(wispr.getByRole('switch')).toBeDisabled();
  await expect(page.locator('#speechBox')).toHaveCount(0);
});

// The live site on Vercel: no ledger server (the phone keeps the books), but small functions that hold the
// Sarvam key. Sarvam must still listen there, and get the group's names, since that host has no ledger.
test('a host with no ledger but a Sarvam key (Vercel): Sarvam listens, with the members\u2019 names sent along', async ({ page }) => {
  const heard = [];
  // The group is on this phone already (it came from a server once); from now on the host has no ledger.
  await useLanguage(page, 'en');
  await page.route('**/api/config', (route) => route.fulfill({ json: { server: false, smsConfigured: false, storage: 'device', pinRequired: false, wispr: false, sarvam: true, speech: { off: [], order: [], voiceOrder: [] } } }));
  await page.route(/\/api\/(pull|state|rev)/, (route) => route.fulfill({ status: 405, body: '' }));
  await page.route('**/api/tts', (route) => route.fulfill({ status: 503, json: { error: 'Sarvam key not set.' } }));
  await page.route('**/api/stt', (route) => {
    heard.push(route.request().postDataJSON());
    return route.fulfill({ json: { text: heard.length === 1 ? 'Sunita 100 bachat' : 'Rekha 500 kist', engine: 'sarvam' } });
  });
  await page.reload();
  await startMeeting(page);
  await expect(page.locator('#syncPill')).toHaveClass(/s-local/, { timeout: 15000 });
  await adminMeeting(page);
  await expect(page.locator('.engine-badge').first()).toHaveText(/^Sarvam/);
  await page.locator('#noteFile').setInputFiles({ name: 'note.wav', mimeType: 'audio/wav', buffer: wavNote(70, 16000, 1) });
  await expect(page.locator('#feed')).toContainText('Rekha', { timeout: 20000 });
  expect(heard.length).toBeGreaterThan(0);
  for (const sent of heard) {
    expect(sent.engine).toBe('sarvam');
    expect(sent.words).toEqual(expect.arrayContaining(['Sunita', 'Rekha']));
  }
  await expect(page.locator('#syncPill')).toHaveClass(/s-local/);
});

test('a name said during setup goes to Sarvam when it has a key, with the phone’s recogniser kept for when it cannot', async ({ page, request }) => {
  await reset(request, { empty: true });
  const sent = [];
  await page.route('**/api/config', (route) => route.fulfill({ json: { server: false, smsConfigured: false, storage: 'device', pinRequired: false, wispr: false, sarvam: true, speech: { off: [], order: [], voiceOrder: [] } } }));
  await page.route(/\/api\/(pull|state|rev)/, (route) => route.fulfill({ status: 405, body: '' }));
  await page.route('**/api/stt', (route) => { sent.push(route.request().postDataJSON()); return route.fulfill({ json: { text: 'Pratham.', engine: 'sarvam' } }); });
  // A microphone that says something for 0.6 s and is then quiet; the phone's recogniser must not be used.
  await page.addInitScript(() => {
    window.browserRecUsed = 0;
    class Rec { start() { window.browserRecUsed++; setTimeout(() => this.onend && this.onend(), 50); } stop() {} abort() {} }
    window.SpeechRecognition = Rec;
    window.webkitSpeechRecognition = Rec;
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0.5;
      osc.frequency.value = 220;
      osc.connect(gain);
      const dest = ctx.createMediaStreamDestination();
      gain.connect(dest);
      osc.start();
      setTimeout(() => { gain.gain.value = 0; }, 600);
      return dest.stream;
    };
  });
  await page.goto('/');
  await page.locator('.ob-lang[data-lang="en"]').click();
  await page.locator('#obNext').click();
  await page.locator('#obGroup input[name="name"]').fill('Sarvam names SHG');
  await page.locator('#obNext').click();
  await page.locator('#obMic').click();
  // While she speaks the box says the mic is on; after it stops, that the name is being written down.
  await expect(page.locator('#obMic')).toHaveClass(/\bon\b/);
  await expect(page.locator('#obNameInput')).toHaveValue('Pratham', { timeout: 15000 });
  await expect(page.locator('#obMic')).not.toHaveClass(/\b(on|busy)\b/);
  // First a wake-up call with no audio (refused before Sarvam is asked), so a cold start is not waited for;
  // then the name itself, once.
  expect(sent[0]).toEqual({ engine: 'sarvam' });
  const heard = sent.filter((b) => b.audio);
  expect(heard).toHaveLength(1);
  expect(heard[0].engine).toBe('sarvam');
  expect(heard[0].audio.length).toBeGreaterThan(1000);
  expect(await page.evaluate(() => window.browserRecUsed)).toBe(0);
});
