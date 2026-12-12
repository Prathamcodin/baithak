"""Speech accuracy with Gnani's speech-to-text (Vachana API, model prisma-v3.0).

The same 256 recordings as eval/speech.py (128 sentences, a woman's and a man's computer voice per language)
are sent to Gnani, told the sentence's language and given the group's member names as key terms (as Sarvam
was), and what it heard is saved to eval/speech-results-gnani.json with how long each answer took.
Score it like the others:  node eval/speech-score.js --file speech-results-gnani.json

Needs GNANI_API_KEY in .env (or the environment); the key is never printed. Python 3.9+ with requests.
Gnani allows about one request at a time on a free or pay-as-you-go key, so recordings go one by one.
Run:  python eval/speech-gnani.py
"""
import json, os, sys, time

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from speech import items, AUDIO  # the same recordings, made by eval/speech.py

OUT = os.path.join(HERE, 'speech-results-gnani.json')
URL = 'https://api.vachana.ai/stt/v3'
MODEL = 'prisma-v3.0'
MEMBERS = ['Sunita', 'Rekha', 'Meena', 'Geeta', 'Kamla', 'Pushpa', 'Savitri', 'Anita', 'Lakshmi', 'Radha']


def key():
    k = os.environ.get('GNANI_API_KEY', '').strip()
    env = os.path.join(ROOT, '.env')
    if not k and os.path.exists(env):
        raw = open(env, 'rb').read()
        text = raw.decode('utf-16') if raw[:2] in (b'\xff\xfe', b'\xfe\xff') else raw.decode('utf-8-sig')
        for line in text.splitlines():
            if line.strip().startswith('GNANI_API_KEY='):
                k = line.split('=', 1)[1].strip().strip('"').strip("'")
    if not k:
        sys.exit('GNANI_API_KEY is not set (add it to .env).')
    return k


def main():
    k = key()
    todo = list(items())
    done = {}
    if os.path.exists(OUT):  # a run that stopped part-way goes on from where it was
        with open(OUT, encoding='utf-8') as f:
            for r in json.load(f).get('results', []): done[(r['set'], r['i'], r['voice'])] = r
    results, t0 = [], time.time()

    def save():
        with open(OUT, 'w', encoding='utf-8') as f:
            json.dump({'model': f'gnani {MODEL} (codemix, member key terms)', 'tts': 'Microsoft neural voices (edge-tts)',
                       'made': time.strftime('%Y-%m-%d'), 'results': results}, f, ensure_ascii=False, indent=1)

    session = requests.Session()
    for n, (name, i, s, voice) in enumerate(todo):
        if (name, i, voice) in done:
            results.append(done[(name, i, voice)]); continue
        path = os.path.join(AUDIO, f"{name[:-5]}-{i:03d}-{voice}.mp3")
        lang = s['lang'] + '-IN'
        heard, secs, err = '', None, None
        for attempt in range(6):
            start = time.time()
            with open(path, 'rb') as f:
                r = session.post(URL, headers={'X-API-Key-ID': k},
                                 files={'audio_file': (os.path.basename(path), f, 'audio/mpeg')},
                                 data={'model': MODEL, 'language_code': lang, 'format': 'codemix',
                                       'keyterms': json.dumps(MEMBERS, ensure_ascii=False)}, timeout=60)
            secs = round(time.time() - start, 2)
            if r.status_code == 429 or r.status_code >= 500:  # busy: wait and try again
                time.sleep(2 + attempt * 2); continue
            try:
                body = r.json()
            except ValueError:
                body = {}
            if r.status_code == 200 and body.get('success') is not False:
                heard = str(body.get('transcript') or '').strip()
            else:
                err = f'HTTP {r.status_code}: ' + json.dumps(body.get('error') or body.get('detail') or body, ensure_ascii=False)[:200]
            break
        if err and n < 3:
            sys.exit('Gnani refused the request: ' + err)
        results.append({'set': name, 'i': i, 'lang': s['lang'], 'voice': voice, 'said': s['text'], 'heard': heard,
                        'seconds': secs, **({'error': err} if err else {})})
        if (len(results)) % 10 == 0:
            save()
            print(f'  {len(results)}/{len(todo)} written down, {time.time() - t0:.0f} s', flush=True)
        time.sleep(1.05)  # about one request a second
    save()
    print('saved', OUT, flush=True)


if __name__ == '__main__':
    main()
