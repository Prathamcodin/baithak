// public/live.js against a stand-in for Gemini Live's WebSocket: the setup, the hand-marked turn, the
// audio sent as 16 kHz PCM, the transcription gathered, and a refused token reported as "will not work".
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { wav } = require('./helpers.js');

// A fake WebSocket: answers the setup, and when the turn ends sends what it "heard" in two pieces.
function fakeSocket(opts) {
  const o = opts || {};
  const made = [];
  class FakeWS {
    constructor(url) {
      this.url = url;
      this.sent = [];
      this.readyState = 0;
      made.push(this);
      setTimeout(() => {
        if (o.refuse) { this.readyState = 3; this.onclose && this.onclose({ code: 1008, reason: 'token refused' }); return; }
        this.readyState = 1;
        this.onopen && this.onopen();
      }, 1);
    }
    send(raw) {
      const m = JSON.parse(raw);
      this.sent.push(m);
      const reply = (x, late) => setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify(x) }), late || 1);
      if (m.setup) reply({ setupComplete: {} });
      if (m.realtimeInput && m.realtimeInput.activityEnd) {
        reply({ serverContent: { inputTranscription: { text: 'Sunita 100 ' } } });
        reply({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }] } } }, 3);
        reply({ serverContent: { inputTranscription: { text: 'bachat' } } }, 5); // a late piece still counts
        reply({ serverContent: { turnComplete: true } }, 900);
      }
    }
    close() { this.readyState = 3; }
  }
  return { FakeWS, made };
}

function loadLive(ws) {
  globalThis.WebSocket = ws;
  delete require.cache[require.resolve('../public/live.js')];
  require('../public/live.js');
  return globalThis.BaithakLive;
}

test('live: a recorded sentence goes to Gemini Live in one marked turn, and what it heard comes back', async () => {
  const { FakeWS, made } = fakeSocket();
  const Live = loadLive(FakeWS);
  const text = await Live.transcribe({ token: 'auth_tokens/abc', model: 'gemini-4-live', wavBase64: wav(1.2), timeoutMs: 5000 });
  assert.equal(text, 'Sunita 100 bachat');
  const ws = made[0];
  assert.match(ws.url, /v1beta\.GenerativeService\.BidiGenerateContentConstrained\?access_token=auth_tokens%2Fabc$/);
  const [setup, start, ...rest] = ws.sent;
  assert.equal(setup.setup.model, 'models/gemini-4-live');
  assert.deepEqual(setup.setup.inputAudioTranscription, {});
  assert.equal(setup.setup.realtimeInputConfig.automaticActivityDetection.disabled, true);
  assert.ok(start.realtimeInput.activityStart);
  assert.ok(rest[rest.length - 1].realtimeInput.activityEnd);
  const audio = rest.filter((m) => m.realtimeInput.audio);
  assert.equal(audio[0].realtimeInput.audio.mimeType, 'audio/pcm;rate=16000');
  const bytes = audio.reduce((n, m) => n + Buffer.from(m.realtimeInput.audio.data, 'base64').length, 0);
  assert.equal(bytes, Math.round(1.2 * 16000) * 2, 'all of the sound, without the WAV header');
});

test('live: a refused token is reported as "will not work today", so the app moves to the next engine', async () => {
  const { FakeWS } = fakeSocket({ refuse: true });
  const Live = loadLive(FakeWS);
  await assert.rejects(() => Live.transcribe({ token: 'auth_tokens/x', model: 'm', wavBase64: wav(0.5) }), (e) => e.refused === true);
});

test('live: audio helpers bring any rate down to 16 kHz and read the PCM out of a WAV', () => {
  const Live = loadLive(fakeSocket().FakeWS);
  assert.equal(Live.downsample(new Float32Array(48000), 48000).length, 16000);
  const same = new Float32Array([0.5, -0.5]);
  assert.equal(Live.downsample(same, 16000), same);
  const pcm = Live.floatToPcm(new Float32Array([1, -1, 0]));
  assert.deepEqual([...new Int16Array(pcm.buffer)], [32767, -32768, 0]);
  assert.equal(Live.wavPcm(Buffer.from(wav(0.25), 'base64')).length, 4000 * 2);
  assert.throws(() => Live.wavPcm(Buffer.from('not a wav at all')));
});
