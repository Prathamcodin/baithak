// The phone's own speech recognition (no Wispr Flow), as on the live site: Android Chrome repeats what it has
// already finalised, and changes its mind about a name. A repeat is heard once, and two names never both get paid.
const { test, expect } = require('@playwright/test');
const { reset, useLanguage, startMeeting, say, expectCash } = require('./helpers.js');

// A stand-in for the browser's SpeechRecognition. Each time the mic starts it says the next utterance:
// a list of final results, each a string or a list of guesses (the phone's alternatives, best first).
async function fakeSpeech(page, ...utterances) {
  await page.addInitScript((queue) => {
    class FakeRec {
      start() {
        const finals = queue.shift() || [];
        if (!finals.length) { setTimeout(() => this.onend && this.onend(), 300); return; }
        setTimeout(() => {
          const results = [];
          finals.forEach((f, n) => setTimeout(() => {
            const r = (Array.isArray(f) ? f : [f]).map((t) => ({ transcript: t }));
            r.isFinal = true;
            results.push(r);
            this.onresult && this.onresult({ results: results.slice() });
            if (n === finals.length - 1) setTimeout(() => this.onend && this.onend(), 50);
          }, n * 30));
        }, 20);
      }
      stop() {}
    }
    window.SpeechRecognition = FakeRec;
    window.webkitSpeechRecognition = FakeRec;
  }, utterances);
  await page.route('**/api/config', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), wispr: false } });
  });
}

test.beforeEach(async ({ request }, info) => { if (!info.title.includes('during setup')) await reset(request); });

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

test('a name said during setup is checked before it is added, and the mishearing is learned', async ({ page, request }) => {
  await reset(request, { empty: true });
  // 1. "Soumy" heard as "Swami." with "Soumy" and "Somi" as other guesses; 2. "Sunita. Devi" (the phone's full stop)
  await fakeSpeech(page, [['Swami.', 'Soumy', 'Somi']], [['Sunita. Devi']]);
  await page.goto('/');
  await page.locator('.ob-lang[data-lang="en"]').click();
  await page.locator('#obNext').click();
  await page.locator('#obGroup input[name="name"]').fill('Voice names SHG');
  await page.locator('#obNext').click();

  await page.locator('#obMic').click();
  await expect(page.locator('#obNameInput')).toHaveValue('Swami');
  await expect(page.locator('#obHeard [data-heard]')).toHaveCount(3);
  await expect(page.locator('.ob-name')).toHaveCount(0); // nothing added until Add is tapped
  // the card fits a phone screen, nothing cut off at the right
  expect(await page.evaluate(() => document.querySelector('.ob-card').getBoundingClientRect().right <= innerWidth)).toBe(true);
  await page.locator('#obHeard [data-heard]', { hasText: /^Soumy$/ }).click();
  await expect(page.locator('#obNameInput')).toHaveValue('Soumy');
  await page.locator('#obName button.primary').click();
  await expect(page.locator('.ob-name')).toHaveCount(1);
  await expect(page.locator('.ob-names')).toContainText('Soumy');

  await page.locator('#obMic').click();
  await expect(page.locator('#obNameInput')).toHaveValue('Sunita Devi');
  await page.locator('#obName button.primary').click();
  await expect(page.locator('.ob-name')).toHaveCount(2); // one member, not "Sunita" and "Devi"
  await expect(page.locator('.ob-names')).toContainText('Sunita Devi');

  await page.locator('#obNext').click();
  await startMeeting(page);
  // the phone writes "Swami" again in the meeting: it is Soumy
  await say(page, 'Swami 100 bachat');
  await expect(page.locator('#feed')).toContainText('Soumy · saving ₹100');
});

test('a name the mic heard but could not make out during setup says so, instead of blaming the microphone', async ({ page, request }) => {
  await reset(request, { empty: true });
  // 1. a voice was heard but no words came back ("Pratham" on laptop Chrome); 2. nothing reached the mic at all
  await page.addInitScript(() => {
    let n = 0;
    class Rec {
      start() {
        const voice = n++ === 0;
        setTimeout(() => { if (voice) { this.onsoundstart && this.onsoundstart(); this.onspeechstart && this.onspeechstart(); } }, 20);
        setTimeout(() => this.onend && this.onend(), 200);
      }
      stop() {}
    }
    window.SpeechRecognition = Rec;
    window.webkitSpeechRecognition = Rec;
  });
  // The phone's own recogniser only: with a Wispr Flow or Sarvam key the name would be recorded instead.
  await page.route('**/api/config', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), wispr: false, sarvam: false } });
  });
  await page.goto('/');
  await page.locator('.ob-lang[data-lang="en"]').click();
  await page.locator('#obNext').click();
  await page.locator('#obGroup input[name="name"]').fill('Voice names SHG');
  await page.locator('#obNext').click();
  await page.locator('#obMic').click();
  await expect(page.locator('#toast')).toContainText('could not make out the words');
  await expect(page.locator('#toast')).not.toContainText('Heard nothing');
  await page.waitForTimeout(400);
  await page.locator('#obMic').click();
  await expect(page.locator('#toast')).toContainText('Heard nothing');
});

test('hands-free: one tap, then the mic opens again after each reply, until two silences end it', async ({ page }) => {
  await fakeSpeech(page, ['Sunita 100 bachat'], ['haan'], ['Meena 100 bachat'], [], []);
  await page.addInitScript(() => {
    localStorage.setItem('baithak.handsfree', 'on');
    window.__starts = 0;
    const Rec = window.SpeechRecognition;
    const start = Rec.prototype.start;
    Rec.prototype.start = function () {
      window.__starts++;
      start.call(this);
    };
    // the read-back "speaks" at once, so the next turn follows straight away
    speechSynthesis.speak = (u) => setTimeout(() => { u.onstart && u.onstart(); u.onend && u.onend(); }, 30);
  });
  await useLanguage(page, 'en');
  await startMeeting(page);
  await expect(page.locator('.engine-badge', { hasText: 'Hands-free' })).toContainText('Hands-free on');
  await page.locator('#orb').click();
  await expect(page.locator('#feed')).toContainText('Sunita · saving ₹100');
  await expect(page.locator('#feed')).toContainText('Confirmed by the member.');
  await expect(page.locator('#feed')).toContainText('Meena · saving ₹100');
  await expectCash(page, 4400);
  // two silent turns end the loop: the mic is idle, and stays idle
  await expect(page.locator('#orb')).toHaveAttribute('aria-pressed', 'false', { timeout: 5000 });
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => window.__starts)).toBe(5);
  await expect(page.locator('#orb')).toHaveAttribute('aria-pressed', 'false');
});

// Sarvam's voice comes back from the network after a wait. Hands-free must not open the mic while the reply
// is still on its way (it would cut the reply off, or the loop would stop after the first sentence).
test('hands-free with a natural voice that takes a while: the mic waits for the reply, and the loop goes on', async ({ page }) => {
  await fakeSpeech(page, ['Sunita 100 bachat'], ['haan'], ['Meena 100 bachat'], [], []);
  await page.route('**/api/config', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), wispr: false, sarvam: true, speech: { order: ['browser'], voiceOrder: ['sarvam', 'phone'] } } });
  });
  // 0.2 s of silence as a WAV: decodes and plays in the browser like Sarvam's audio would
  const rate = 8000; const n = rate / 5; const wav = Buffer.alloc(44 + n * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
  await page.route('**/api/tts', async (route) => {
    await new Promise((ok) => setTimeout(ok, 900));
    await route.fulfill({ json: { audio: wav.toString('base64') } });
  });
  await page.addInitScript(() => {
    localStorage.setItem('baithak.handsfree', 'on');
    window.__starts = 0; window.__overlap = 0; window.__tts = 0;
    const f = window.fetch;
    window.fetch = (...a) => { const tts = String(a[0]).includes('/api/tts'); if (tts) window.__tts++; const p = f(...a); if (tts) p.finally(() => { window.__tts--; }); return p; };
    const Rec = window.SpeechRecognition;
    const start = Rec.prototype.start;
    Rec.prototype.start = function () { window.__starts++; if (window.__tts > 0) window.__overlap++; start.call(this); };
    speechSynthesis.speak = (u) => setTimeout(() => { u.onstart && u.onstart(); u.onend && u.onend(); }, 30);
  });
  await useLanguage(page, 'en');
  await startMeeting(page);
  await page.locator('#orb').click();
  await expect(page.locator('#feed')).toContainText('Sunita · saving ₹100');
  await expect(page.locator('#feed')).toContainText('Meena · saving ₹100', { timeout: 15000 });
  await expect.poll(() => page.evaluate(() => window.__starts), { timeout: 20000 }).toBe(5); // two silences end it
  await expect(page.locator('#orb')).toHaveAttribute('aria-pressed', 'false', { timeout: 5000 });
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__starts)).toBe(5);
  expect(await page.evaluate(() => window.__overlap)).toBe(0); // the mic never opened over a reply on its way
});

// Laptop Chrome finalises a piece of speech at every short pause ("Sunita" … "100 bachat") instead of at the
// end of the sentence, and stop() ends the session at once. A pause before the amount must not cut the sentence.
test('on a laptop, a pause in the middle of a sentence does not cut it short', async ({ page }) => {
  await page.addInitScript(() => {
    class DesktopRec {
      start() {
        const results = [];
        const say = (t, at) => setTimeout(() => {
          if (this.ended) return;
          const r = [{ transcript: t }];
          r.isFinal = true;
          results.push(r);
          this.onresult && this.onresult({ results: results.slice() });
        }, at);
        say('Sunita', 100);
        say(' 100 bachat', 2600); // 2.5 seconds of thinking before the amount
      }
      stop() { if (this.ended) return; this.ended = true; setTimeout(() => this.onend && this.onend(), 20); }
    }
    window.SpeechRecognition = DesktopRec;
    window.webkitSpeechRecognition = DesktopRec;
  });
  await page.route('**/api/config', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), wispr: false } });
  });
  await useLanguage(page, 'en');
  await startMeeting(page);
  await page.locator('#orb').click();
  await expect(page.locator('#feed')).toContainText('Sunita · saving ₹100', { timeout: 10000 });
  await expectCash(page, 4300);
});
