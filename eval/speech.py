"""Speech accuracy: from sound to the ledger.

Every sentence of the accuracy sets (sentences.json, holdout.json, kannada.json) is spoken by two
computer voices per language (a woman's and a man's, Microsoft neural voices via edge-tts), written
down by an open speech recogniser (OpenAI Whisper large-v3-turbo, told the sentence's language, the
way the app tells Chrome or Wispr Flow), and the text is saved to eval/speech-results.json.
`node eval/speech-score.js` then runs that text through the real parser and ledger.

What this measures: whether Baithak still records the right money when the words come through a
speech engine instead of being typed. What it does not: real voices, accents, or the exact engines
the app uses (Chrome and Wispr Flow cannot be driven from a script).

A noisy meeting: --noise 10,5 mixes meeting noise into the same recordings at each signal-to-noise
ratio (dB, measured against the speaker's voice) and saves eval/speech-results-noise-<dB>db.json.
The noise is made here, nothing is downloaded: chatter (six other recordings of the set, by other
voices, at random offsets, so people talk over each other in Indian languages) plus a ceiling fan
(pink noise, 6 dB below the chatter). The same recording always gets the same noise.

Run (Python 3.9+; needs edge-tts, soundfile, scipy, torch and transformers; the model is about 1.6 GB):
    python eval/speech.py              # speak, transcribe, save
    python eval/speech.py --noise 10,5 # the same recordings in a busy room (10 dB) and a loud one (5 dB)
    python eval/speech.py --score-only # nothing new; use node eval/speech-score.js
"""
import asyncio, json, os, sys, time, zlib

HERE = os.path.dirname(os.path.abspath(__file__))
AUDIO = os.path.join(HERE, '.speech-audio')  # generated sound, not kept in git
OUT = os.path.join(HERE, 'speech-results.json')
SETS = ['sentences.json', 'holdout.json', 'kannada.json']
VOICES = {
    'hi': ['hi-IN-SwaraNeural', 'hi-IN-MadhurNeural'], 'en': ['en-IN-NeerjaNeural', 'en-IN-PrabhatNeural'],
    'mr': ['mr-IN-AarohiNeural', 'mr-IN-ManoharNeural'], 'bn': ['bn-IN-TanishaaNeural', 'bn-IN-BashkarNeural'],
    'ta': ['ta-IN-PallaviNeural', 'ta-IN-ValluvarNeural'], 'te': ['te-IN-ShrutiNeural', 'te-IN-MohanNeural'],
    'kn': ['kn-IN-SapnaNeural', 'kn-IN-GaganNeural'],
}
MODEL = os.environ.get('WHISPER_MODEL', 'openai/whisper-large-v3-turbo')
VOICES_EACH = int(os.environ.get('VOICES_EACH', '2'))  # 1: only the woman's voice (half the time)


def items():
    for name in SETS:
        with open(os.path.join(HERE, name), encoding='utf-8') as f:
            for i, s in enumerate(json.load(f)['sentences']):
                for voice in VOICES[s['lang']][:VOICES_EACH]:
                    yield name, i, s, voice


async def speak_all(todo):
    import edge_tts
    os.makedirs(AUDIO, exist_ok=True)
    for name, i, s, voice in todo:
        path = os.path.join(AUDIO, f"{name[:-5]}-{i:03d}-{voice}.mp3")
        if os.path.exists(path) and os.path.getsize(path) > 0:
            continue
        for attempt in range(3):
            try:
                await edge_tts.Communicate(s['text'], voice).save(path)
                break
            except Exception as e:  # the voice service drops a request now and then
                if attempt == 2: raise
                time.sleep(2)


def main():
    todo = list(items())
    print(f'{len(todo)} recordings ({len(set((n, i) for n, i, _, _ in todo))} sentences x 2 voices)')
    asyncio.run(speak_all(todo))
    import numpy as np, soundfile as sf, torch
    from scipy.signal import resample_poly
    from transformers import pipeline
    torch.set_num_threads(os.cpu_count() or 4)
    asr = pipeline('automatic-speech-recognition', model=MODEL, device='cpu', torch_dtype=torch.float32)
    results, t0 = [], time.time()
    done = {}
    if os.path.exists(OUT):  # a run that stopped part-way goes on from where it was
        with open(OUT, encoding='utf-8') as f:
            for r in json.load(f).get('results', []): done[(r['set'], r['i'], r['voice'])] = r
    def save():
        with open(OUT, 'w', encoding='utf-8') as f:
            json.dump({'model': MODEL, 'tts': 'Microsoft neural voices (edge-tts)', 'made': time.strftime('%Y-%m-%d'), 'results': results}, f, ensure_ascii=False, indent=1)
    for k, (name, i, s, voice) in enumerate(todo):
        if (name, i, voice) in done:
            results.append(done[(name, i, voice)]); continue
        audio, rate = sf.read(os.path.join(AUDIO, f"{name[:-5]}-{i:03d}-{voice}.mp3"), dtype='float32')
        if audio.ndim > 1: audio = audio.mean(axis=1)
        if rate != 16000: audio = resample_poly(audio, 16000, rate).astype(np.float32)
        # max_new_tokens: a clip Whisper loops on stops at 96 tokens instead of running for half an hour
        out = asr({'raw': audio, 'sampling_rate': 16000}, generate_kwargs={'language': s['lang'], 'task': 'transcribe', 'max_new_tokens': 96})
        heard = (out['text'] if isinstance(out, dict) else str(out)).strip()
        results.append({'set': name, 'i': i, 'lang': s['lang'], 'voice': voice, 'said': s['text'], 'heard': heard})
        if (k + 1) % 10 == 0:
            save()
            print(f'  {k + 1}/{len(todo)} written down, {time.time() - t0:.0f} s', flush=True)
    save()
    print('saved', OUT)


def load16k(path):
    import numpy as np, soundfile as sf
    from scipy.signal import resample_poly
    audio, rate = sf.read(path, dtype='float32')
    if audio.ndim > 1: audio = audio.mean(axis=1)
    if rate != 16000: audio = resample_poly(audio, 16000, rate).astype(np.float32)
    return audio


def voice_level(audio):
    """Loudness of the speech itself: the RMS of 20 ms frames that carry sound, so silence at the ends
    does not make the voice look quieter than it is (which would make the noise too soft)."""
    import numpy as np
    n = len(audio) // 320 * 320
    if n == 0: return float(np.sqrt(np.mean(audio ** 2)) + 1e-9)
    e = (audio[:n].reshape(-1, 320) ** 2).mean(axis=1)
    return float(np.sqrt(e[e > 0.01 * e.max()].mean()) + 1e-9)


def meeting_noise(length, rng, others):
    """Chatter from six other recordings plus a ceiling fan, scaled to RMS 1."""
    import numpy as np
    babble = np.zeros(length, dtype=np.float32)
    for k in rng.choice(len(others), size=6, replace=False):
        o = others[k]
        start = int(rng.integers(0, len(o)))
        loop = np.tile(np.roll(o, -start), length // len(o) + 2)[:length]  # keeps talking for the whole clip
        babble += loop / voice_level(o) * float(rng.uniform(0.5, 1.0))
    babble /= np.sqrt(np.mean(babble ** 2)) + 1e-9
    spec = np.fft.rfft(rng.standard_normal(length))
    f = np.arange(len(spec)); f[0] = 1
    fan = np.fft.irfft(spec / np.sqrt(f), n=length).astype(np.float32)  # pink noise: a fan's even hum
    fan /= np.sqrt(np.mean(fan ** 2)) + 1e-9
    mix = babble + 0.5 * fan  # the fan 6 dB below the chatter
    return (mix / (np.sqrt(np.mean(mix ** 2)) + 1e-9)).astype(np.float32)


def main_noise(snrs):
    import numpy as np, soundfile as sf, torch
    from transformers import pipeline
    todo = list(items())
    asyncio.run(speak_all(todo))
    clean = {(n, i, v): load16k(os.path.join(AUDIO, f"{n[:-5]}-{i:03d}-{v}.mp3")) for n, i, _, v in todo}
    torch.set_num_threads(os.cpu_count() or 4)
    asr = pipeline('automatic-speech-recognition', model=MODEL, device='cpu', torch_dtype=torch.float32)
    samples = os.path.join(AUDIO, 'noisy-samples')  # a few mixes to listen to
    os.makedirs(samples, exist_ok=True)
    for snr in snrs:
        out_path = os.path.join(HERE, f'speech-results-noise-{snr:g}db.json')
        print(f'{len(todo)} recordings with meeting noise at {snr:g} dB', flush=True)
        done = {}
        if os.path.exists(out_path):
            with open(out_path, encoding='utf-8') as f:
                for r in json.load(f).get('results', []): done[(r['set'], r['i'], r['voice'])] = r
        results, t0 = [], time.time()
        def save():
            with open(out_path, 'w', encoding='utf-8') as f:
                json.dump({'model': MODEL, 'tts': 'Microsoft neural voices (edge-tts)', 'made': time.strftime('%Y-%m-%d'),
                           'noise': f'meeting chatter (6 other recordings) + ceiling fan (pink noise, 6 dB lower), {snr:g} dB below the voice',
                           'snr_db': snr, 'results': results}, f, ensure_ascii=False, indent=1)
        for k, (name, i, s, voice) in enumerate(todo):
            if (name, i, voice) in done:
                results.append(done[(name, i, voice)]); continue
            rng = np.random.default_rng(zlib.crc32(f'{name}|{i}|{voice}|{snr:g}'.encode()))
            speech = clean[(name, i, voice)]
            others = [a for (n2, i2, v2), a in clean.items() if v2 != voice and not (n2 == name and i2 == i)]
            noise = meeting_noise(len(speech), rng, others) * (voice_level(speech) / 10 ** (snr / 20))
            mix = speech + noise
            peak = float(np.abs(mix).max())
            if peak > 0.99: mix = mix * (0.99 / peak)  # no clipping; the ratio stays the same
            if k < 2 or (name == 'sentences.json' and i in (0, 40)):
                sf.write(os.path.join(samples, f'{snr:g}db-{name[:-5]}-{i:03d}-{voice}.wav'), mix, 16000)
            out = asr({'raw': mix.astype(np.float32), 'sampling_rate': 16000},
                      generate_kwargs={'language': s['lang'], 'task': 'transcribe', 'max_new_tokens': 96})
            heard = (out['text'] if isinstance(out, dict) else str(out)).strip()
            results.append({'set': name, 'i': i, 'lang': s['lang'], 'voice': voice, 'said': s['text'], 'heard': heard})
            if (k + 1) % 10 == 0:
                save()
                print(f'  {snr:g} dB: {k + 1}/{len(todo)} written down, {time.time() - t0:.0f} s', flush=True)
        save()
        print('saved', out_path, flush=True)


if __name__ == '__main__' and '--score-only' not in sys.argv:
    if '--noise' in sys.argv:
        main_noise([float(x) for x in sys.argv[sys.argv.index('--noise') + 1].split(',')])
    else:
        main()
