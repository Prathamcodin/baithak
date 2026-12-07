// Small steps shared by the browser tests.
const { expect } = require('@playwright/test');
const { PORTS } = require('./config.js');

const control = `http://127.0.0.1:${PORTS.control}`;
const reset = (request, opts) => request.post(`${control}/reset`, { data: opts || {} });
const serverState = async (request) => (await (await request.get(`${control}/state`)).json()).state;
const setWispr = (request, replies) => request.post(`${control}/wispr`, { data: { replies } });
const wisprLog = async (request) => (await request.get(`${control}/wispr`)).json();

// Waits until the phone and the server agree (the top bar says "Saved").
const saved = (page) => expect(page.locator('#syncPill')).toHaveClass(/s-saved/, { timeout: 15000 });

async function open(page, hash) {
  await page.goto('/' + (hash || '#/home'));
  await saved(page);
}

async function useLanguage(page, code) {
  await open(page, '#/settings');
  await page.locator(`.tile[data-lang="${code}"]`).first().click();
  await expect(page.locator('html')).toHaveAttribute('lang', code);
}

async function startMeeting(page) {
  await page.goto('/#/meeting');
  const start = page.locator('#startForm');
  if (await start.isVisible()) await start.locator('button').click();
  await expect(page.locator('#composerInput')).toBeVisible();
}

async function say(page, text) {
  const box = page.locator('#composerInput');
  await box.fill(text);
  await box.press('Enter');
}

const cash = (page) => page.locator('[data-key="m-cash"]');
const expectCash = (page, value) => expect(cash(page)).toHaveAttribute('data-count', String(value));

// A recording with speech-like bursts and pauses, as a 16-bit WAV file (what a voice note becomes).
function wavNote(seconds, rate, channels) {
  const n = Math.round(seconds * rate);
  const data = Buffer.alloc(n * channels * 2);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const v = (t % 7) < 5.2 ? Math.sin(2 * Math.PI * 220 * t) * 0.3 * (0.6 + 0.4 * Math.sin(2 * Math.PI * 3 * t)) : 0;
    for (let c = 0; c < channels; c++) data.writeInt16LE(Math.round(v * 32767), (i * channels + c) * 2);
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVE', 8); head.write('fmt ', 12);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(channels, 22); head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * channels * 2, 28); head.writeUInt16LE(channels * 2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

module.exports = { reset, serverState, setWispr, wisprLog, saved, open, useLanguage, startMeeting, say, cash, expectCash, wavNote };
