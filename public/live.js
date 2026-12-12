// Gemini Live in the browser: the phone talks to Gemini Live directly over a WebSocket, with a token from
// Baithak's server (POST /api/live) that starts one session only. The API key never reaches the phone.
//
// Two uses:
//   transcribe(): a sentence already recorded (16 kHz WAV) is sent in one turn, and what Gemini Live heard
//                 (its input transcription) comes back as text. This is Gemini Live as a listening engine.
//   talk():       a live conversation. The mic streams to Gemini Live and its spoken answers play at once;
//                 she can cut in while it speaks. It answers questions from a summary of the group's books;
//                 it cannot change the ledger.
(function (root) {
  'use strict';
  const WS_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';
  const IN_RATE = 16000; // what Gemini Live takes
  const OUT_RATE = 24000; // what it sends back

  const bytesToB64 = (bytes) => {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  const b64ToBytes = (b64) => { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  // Float samples (-1..1) -> 16-bit little-endian PCM bytes
  function floatToPcm(f) {
    const out = new Uint8Array(f.length * 2);
    const view = new DataView(out.buffer);
    for (let i = 0; i < f.length; i++) { const v = Math.max(-1, Math.min(1, f[i])); view.setInt16(i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
    return out;
  }
  // A whole WAV file -> its PCM data bytes (the app's WAVs are 16 kHz mono 16-bit).
  function wavPcm(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tag = (at) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
    if (bytes.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('not a WAV');
    for (let at = 12; at + 8 <= bytes.length;) {
      const size = view.getUint32(at + 4, true);
      if (tag(at) === 'data') return bytes.subarray(at + 8, Math.min(bytes.length, at + 8 + size));
      at += 8 + size + (size % 2);
    }
    throw new Error('WAV has no data');
  }
  // Downsample (simple averaging) to 16 kHz, for browsers that would not open the mic at 16 kHz.
  function downsample(f, from) {
    if (from === IN_RATE) return f;
    const ratio = from / IN_RATE;
    const out = new Float32Array(Math.floor(f.length / ratio));
    for (let i = 0; i < out.length; i++) {
      const a = Math.floor(i * ratio), b = Math.min(f.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      for (let j = a; j < b; j++) sum += f[j];
      out[i] = b > a ? sum / (b - a) : 0;
    }
    return out;
  }

  // An error that means "this engine will not work today" (bad token, refused model): the app moves on.
  function refused(msg) { const e = new Error(msg); e.refused = true; return e; }

  // Opens a session and sends its setup. Resolves with the socket once Gemini says setupComplete.
  function open(o, setup, onMessage) {
    return new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(`${WS_URL}?access_token=${encodeURIComponent(o.token)}`); } catch (e) { reject(e); return; }
      let ready = false;
      const timer = setTimeout(() => { if (!ready) { try { ws.close(); } catch (e) { /* closed */ } reject(new Error('Gemini Live did not answer')); } }, o.connectMs || 10000);
      ws.onopen = () => {
        try { ws.send(JSON.stringify({ setup: { model: `models/${o.model}`, ...setup } })); } catch (e) { reject(e); }
      };
      ws.onmessage = async (ev) => {
        let msg = null;
        try {
          const raw = typeof ev.data === 'string' ? ev.data : ev.data instanceof Blob ? await ev.data.text() : new TextDecoder().decode(ev.data);
          msg = JSON.parse(raw);
        } catch (e) { return; }
        if (!ready && msg.setupComplete) { ready = true; clearTimeout(timer); resolve(ws); return; }
        if (ready) onMessage(msg);
      };
      ws.onerror = () => { /* onclose follows with the reason */ };
      ws.onclose = (ev) => {
        clearTimeout(timer);
        if (!ready) {
          // 1007/1008: the token, the model or the setup was refused, so trying again will not help
          const why = `Gemini Live closed (${ev.code}${ev.reason ? `: ${ev.reason}` : ''})`;
          reject(ev.code === 1007 || ev.code === 1008 ? refused(why) : new Error(why));
        }
        if (o.onClose) o.onClose(ev);
      };
    });
  }

  // ---------- one recorded sentence -> text ----------
  // The turn is marked by hand (activityStart / activityEnd), so Gemini does not wait for silence.
  // Its spoken reply is not played: only what it heard is used.
  async function transcribe(o) {
    const pcm = wavPcm(b64ToBytes(o.wavBase64));
    let heard = '';
    let finish = null;
    const done = new Promise((ok) => { finish = ok; });
    const ws = await open({ ...o, onClose: () => finish() }, { // closed early: what was heard so far is the answer
      generationConfig: { responseModalities: ['AUDIO'] },
      systemInstruction: { parts: [{ text: 'Listen only. Reply with the single word "ok".' }] },
      inputAudioTranscription: {},
      realtimeInputConfig: { automaticActivityDetection: { disabled: true } },
    }, (msg) => {
      const sc = msg.serverContent;
      if (!sc) return;
      if (sc.inputTranscription && typeof sc.inputTranscription.text === 'string') heard += sc.inputTranscription.text;
      // The reply started or the turn ended: what was heard is complete (a little later for late pieces).
      // The turn ended: what was heard is complete. The reply finished or started: a little later, for late pieces.
      if (sc.turnComplete) finish();
      else if (sc.generationComplete || (sc.modelTurn && heard)) setTimeout(finish, 600);
    });
    const timer = setTimeout(finish, o.timeoutMs || 20000);
    try {
      ws.send(JSON.stringify({ realtimeInput: { activityStart: {} } }));
      const step = IN_RATE * 2 / 2; // half a second of 16-bit audio a message
      for (let at = 0; at < pcm.length; at += step) {
        ws.send(JSON.stringify({ realtimeInput: { audio: { data: bytesToB64(pcm.subarray(at, Math.min(pcm.length, at + step))), mimeType: `audio/pcm;rate=${IN_RATE}` } } }));
      }
      ws.send(JSON.stringify({ realtimeInput: { activityEnd: {} } }));
      await done;
    } finally {
      clearTimeout(timer);
      try { ws.close(); } catch (e) { /* closed */ }
    }
    return heard.replace(/\s+/g, ' ').trim();
  }

  // ---------- a live conversation ----------
  // Returns {stop}. Callbacks: onState('connecting'|'listening'|'speaking'|'closed'), onUser(text),
  // onModel(text), onError(err). Gemini decides when she has finished speaking (its own voice detection).
  async function talk(o) {
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC || !navigator.mediaDevices) throw new Error('no audio here');
    let stopped = false;
    let ws = null, mic = null, inCtx = null, outCtx = null, proc = null;
    const playing = new Set();
    let playAt = 0;
    const state = (s) => { if (o.onState) o.onState(s); };
    function stop() {
      if (stopped) return;
      stopped = true;
      for (const s of playing) { try { s.stop(); } catch (e) { /* ended */ } }
      playing.clear();
      if (proc) { proc.onaudioprocess = null; try { proc.disconnect(); } catch (e) { /* gone */ } }
      if (mic) mic.getTracks().forEach((t) => t.stop());
      if (inCtx) inCtx.close().catch(() => {});
      if (outCtx) outCtx.close().catch(() => {});
      if (ws) { try { ws.close(); } catch (e) { /* closed */ } }
      state('closed');
    }
    // She spoke over the reply: what was still to be played is dropped.
    function hush() {
      for (const s of playing) { try { s.stop(); } catch (e) { /* ended */ } }
      playing.clear();
      playAt = 0;
    }
    function play(b64) {
      if (!outCtx || stopped) return;
      const bytes = b64ToBytes(b64);
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const n = Math.floor(bytes.length / 2);
      const buf = outCtx.createBuffer(1, n, OUT_RATE);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < n; i++) ch[i] = view.getInt16(i * 2, true) / 0x8000;
      const src = outCtx.createBufferSource();
      src.buffer = buf;
      src.connect(outCtx.destination);
      const t = Math.max(outCtx.currentTime + 0.03, playAt);
      src.start(t);
      playAt = t + buf.duration;
      playing.add(src);
      state('speaking');
      src.onended = () => { playing.delete(src); if (!playing.size && !stopped) state('listening'); };
    }
    const cancelled = () => stopped || (o.cancelled && o.cancelled());
    state('connecting');
    try {
      // Both audio contexts are made now, while the tap that started this still counts (iPhones keep a
      // context made later suspended, and the mic would send nothing).
      outCtx = new AC({ sampleRate: OUT_RATE });
      try { inCtx = new AC({ sampleRate: IN_RATE }); } catch (e) { inCtx = new AC(); }
      if (outCtx.state === 'suspended') outCtx.resume().catch(() => {});
      if (inCtx.state === 'suspended') inCtx.resume().catch(() => {});
      mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      if (cancelled()) { stop(); return { stop }; }
      let userLine = '', modelLine = '';
      ws = await open({ ...o, onClose: () => { if (!stopped) { stop(); } } }, {
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: o.voice || 'Kore' } } },
        },
        systemInstruction: { parts: [{ text: o.system || '' }] },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      }, (msg) => {
        const sc = msg.serverContent;
        if (msg.goAway && o.onError) o.onError(new Error('Gemini Live is ending this session'));
        if (!sc) return;
        if (sc.interrupted) hush();
        if (sc.inputTranscription && sc.inputTranscription.text) { userLine += sc.inputTranscription.text; if (o.onUser) o.onUser(userLine.trim()); }
        if (sc.outputTranscription && sc.outputTranscription.text) { modelLine += sc.outputTranscription.text; if (o.onModel) o.onModel(modelLine.trim()); }
        const parts = (sc.modelTurn && sc.modelTurn.parts) || [];
        for (const p of parts) if (p.inlineData && typeof p.inlineData.data === 'string' && /audio\/pcm/.test(p.inlineData.mimeType || '')) play(p.inlineData.data);
        if (sc.turnComplete) { userLine = ''; modelLine = ''; }
      });
      if (cancelled()) { stop(); return { stop }; }
      if (inCtx.state === 'suspended') await inCtx.resume().catch(() => {});
      // The mic at 16 kHz when the browser allows it; otherwise at its own rate, brought down here.
      const source = inCtx.createMediaStreamSource(mic);
      proc = inCtx.createScriptProcessor(2048, 1, 1);
      proc.onaudioprocess = (ev) => {
        if (stopped || !ws || ws.readyState !== 1) return;
        const f = downsample(ev.inputBuffer.getChannelData(0), inCtx.sampleRate);
        try { ws.send(JSON.stringify({ realtimeInput: { audio: { data: bytesToB64(floatToPcm(f)), mimeType: `audio/pcm;rate=${IN_RATE}` } } })); } catch (e) { /* closing */ }
      };
      source.connect(proc);
      // A ScriptProcessor runs only when connected to the output; a silent gain keeps the mic off the speaker.
      const mute = inCtx.createGain();
      mute.gain.value = 0;
      proc.connect(mute);
      mute.connect(inCtx.destination);
      state('listening');
    } catch (e) {
      stop();
      throw e;
    }
    return { stop };
  }

  root.BaithakLive = { transcribe, talk, wavPcm, downsample, floatToPcm };
})(typeof window !== 'undefined' ? window : globalThis);
