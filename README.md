# Baithak · बैठक

[![tests](https://github.com/Prathamcodin/baithak/actions/workflows/test.yml/badge.svg)](https://github.com/Prathamcodin/baithak/actions/workflows/test.yml)

A voice-first ledger for women's self-help group (SHG) meetings, in seven Indian languages.

About 10 crore women in India belong to self-help groups. At every meeting, members deposit savings, take small internal loans and repay them with interest, and a bookkeeper writes it all into paper registers that many members cannot read. Baithak lets the bookkeeper simply say what happened, in her own language:

> "Sunita 100 bachat. Rekha 500 kist, 60 byaaj. Meena ko do hazaar loan."
> "சுனிதா 100 சேமிப்பு, ரேகா 500 தவணை 60 வட்டி, மீனாவுக்கு 2000 கடன்"

The ledger fills in live, the app checks every entry (wrong interest, repayment larger than the loan, a loan bigger than the cash in hand, an amount with no name or type), reads back what it recorded, and at the end reads the whole meeting's summary aloud so every member hears her own balance.

Like the paper register it replaces, every saving gets a **tick** against the member's name for that meeting date, every meeting is kept with its **date and notes**, and everything is stored in a **database** on the server, so the records survive a lost phone and can be opened on any phone or computer.

Any member can also just **ask**: "रेखा का हिसाब बताओ" (tell me Rekha's account) and Baithak says Rekha's savings, the loan still due and the interest due at this meeting. Home shows the group's **health** against the five rules banks check before lending to an SHG, and Baithak **installs on a phone** like an app and opens without internet.

Built for **India Runs on Voice**, the Scaler × Wispr Flow hackathon, by **Team Lakshya**. The brief: products that people in India use by speaking, in their own language. Baithak is voice in (speak the meeting) and voice out (it reads every entry, check and balance back), in seven Indian languages.

**Demo video (2:49):** https://youtu.be/lWaxgJlDTLc

**Pitch deck (9 slides):** [`docs/pitch-deck.pdf`](docs/pitch-deck.pdf)

**Live demo:** https://baithak-amber.vercel.app (open in Chrome; allow the microphone). Backup copy: https://baithak-shg.vercel.app. On the live link the records stay on your own phone (no shared database there); speech goes through small server functions that keep the keys (Sarvam, then Gnani, then the phone's own). Run it with Docker or `npm start` for the shared SQLite database and two phones on one ledger.

### For the judges: try it in 60 seconds

1. Open the live demo in Chrome (or run it yourself, see "Run it" below). Choose a language, name the group, put ₹5,000 as the cash in hand, and add three members: Sunita, Rekha and Meena (say or type their names).
2. On **Meeting**, tap the mic and say *"Sunita 100 bachat. Rekha 100 bachat. Meena ko do hazaar loan."* The ledger fills in, and Baithak reads each sentence back and asks *"Is this right?"* (*"सही है?"*): the member says *haan*, or you simply go on, to keep it, or *nahi* to take it out.
3. Say something wrong on purpose: *"Meena 200 byaaj"*. Her loan was given today, so no interest is due yet; Baithak says so instead of writing it down.
4. Say *"baithak band"*: Baithak asks for the cash counted. Type ₹3,100, which is ₹100 short, and it names the savings that may not have been paid.
5. Open the closed meeting: it has a **seal**, also in its WhatsApp summary, that changes if any amount is edited later.

In a hurry? On the first screen tap **Try with a sample group**: 10 members and 6 past meetings are ready. Start a meeting and ask *"Meena ko kitna loan de sakte hain?"*, open a closed meeting to send its **voice passbooks**, or open **Reports → Bank loan file**.

How well the voice-to-ledger step works, measured: [Measured, not claimed](#measured-not-claimed).

### Screenshots

| | | |
|---|---|---|
| <img src="docs/screenshots/1-home-hindi.png" width="240" alt="Home in Hindi: the group, its cash and savings"> | <img src="docs/screenshots/2-meeting-voice-entries.png" width="240" alt="A meeting by voice: Baithak flags ₹200 interest where ₹20 is due and asks"> | <img src="docs/screenshots/3-who-owes.png" width="240" alt="Who owes: members with loans, most overdue first, with UPI and WhatsApp reminder buttons"> |
| **Home** in Hindi | **A meeting by voice**: ₹200 interest said where ₹20 is due, so Baithak asks | **Who owes**, most overdue first |
| <img src="docs/screenshots/4-member-statement.png" width="240" alt="A member's statement between two dates"> | <img src="docs/screenshots/5-upi-qr.png" width="240" alt="A UPI QR code with the amount due filled in"> | <img src="docs/screenshots/6-reports-tamil.png" width="240" alt="Reports in Tamil: savings, loans, interest, attendance and a savings chart"> |
| **Member statement** between two dates | **UPI QR** with the amount due | **Reports** in Tamil |

## Languages

हिन्दी · English · मराठी · বাংলা · தமிழ் · తెలుగు · ಕನ್ನಡ

| Language | Script | Number words, name endings and money words | Accuracy set |
|---|---|---|---|
| Hindi (and Hinglish) | Devanagari, Latin | ✓ | 20 + 8 sentences |
| Marathi | Devanagari | ✓ | 12 + 8 |
| Bengali | Bengali | ✓ | 10 + 8 |
| Tamil | Tamil | ✓ | 10 + 8 |
| Telugu | Telugu | ✓ | 10 + 8 |
| Kannada | Kannada | ✓ | 10 sentences, plus unit and browser tests |
| English | Latin | ✓ | 8 + 8 |

Choosing a language changes the whole app: every label, the speech recognition language, the spoken replies and every check message. Hinglish typed in Latin letters works in every language.

## Run it

```bash
echo "ACCESS_PIN=choose-8-or-more" > .env
docker compose up --build
```

Open http://localhost:3000. The only setting Docker needs is `ACCESS_PIN` (8 or more characters), which protects the ledger; the app asks for it once on each phone. No other key is needed. Without Docker, `npm start` runs with no PIN on this computer only. The ledger is kept in a SQLite database in the `baithak-data` Docker volume, so it survives restarts and rebuilds (`docker compose down -v` deletes it).

Without Docker:

```bash
npm start      # or: npm run dev   (restarts by itself when server code changes)
npm test   # 380 tests: every language's money words and numbers, parser, ledger, simulated meetings, the accuracy sets, LokOS sheet, group loans, UPI, backups, NGO grading, translations, database, sync and server security
npm run eval   # the accuracy sets: 128 sentences in seven languages (see "Measured, not claimed"); npm run eval:speech scores speech
npm run test:browser   # 21 browser tests on a phone-sized Chromium (first: npm ci && npx playwright install chromium)
```

Node 22.5 or newer stores the ledger in SQLite (`data/baithak.db`, built into Node, nothing to install). Older Node versions (18+) use a JSON file (`data/baithak.json`) with the same behaviour. Set `DATA_DIR` to keep the data somewhere else.

Use **Chrome** for voice input. Without a Wispr Flow key it uses the browser's built-in speech recognition; with one, Wispr Flow writes down what was said (see [Speech](#speech-wispr-flow-or-the-browser)). Voice works on `localhost` or HTTPS, not inside embedded preview windows; if the microphone is blocked, Baithak shows how to allow it. Settings → Test microphone shows exactly what was heard and which member it matched. Every feature also works by typing or tapping the sample phrases. Spoken replies use the device's voices; if a device has no voice for a language, Baithak says so and shows replies as text.

## First launch

The app starts empty. The first screen offers **Try with a sample group**: a made-up group (10 members, 6 past monthly meetings, a loan rule) built by saying ordinary sentences into the real parser and ledger, so every balance, register tick, health check and seal in it agrees. It has no phone numbers, and Settings → Start over removes it. Otherwise a three-step setup asks for:

1. **Language**: one of the six.
2. **Group**: name, village, fixed saving per meeting, interest per month, how often the group meets (every week, two weeks or month), and cash in hand now.
3. **Members**: type each name (or several separated by commas), or tap the mic and say it.

Names only need to be entered once, in any script. Baithak compares names by sound, so a member saved as "Sunita" is recognised when someone says सुनीता, সুনীতা, சுனிதா or సునీత, and "Kamla Devi" is recognised as just "Kamla". Names are cleaned as they are saved (speech often adds a full stop), and a member can be renamed on their profile page. Members who join with existing savings or a loan can have those balances set there too. If a balance is changed after meetings have been held, Baithak asks whether that money really came in or went out (then the cash in hand changes with it) or only the number was written wrong (then the cash stays), and keeps a note of the correction. Settings → Start over deletes everything, on the device and in the database.

## A meeting, start to finish

1. **Start**: the Meeting page asks for the date (today, or an earlier day if the meeting is being entered late) and starts the meeting. Tapping the mic or ticking a name also starts today's meeting. Every entry is stored under that date.
2. **Record**: speak or type entries, or tap names in **Today's register**: one tap records the fixed saving and puts a green tick on the member. Absent members show a cross; members who came without saving show a ring. Baithak reads each sentence back and asks **"Is this right?"**, so every member hears her own entry; she says *haan* to keep it or *nahi* to remove it (or taps Yes / No). Going on to the next sentence counts as a yes. It is on by default; Settings → Voice turns it off on that phone.
3. **Fix mistakes**: every recorded sentence in the activity list has an × to remove just that sentence, and every entry on a member's page has an × to remove just that entry. "Undo last" removes the most recent sentence.
4. **Notes**: write the meeting's notes (decisions, problems, things to do), or tap "Speak notes" and say them. They save as you type. The date can be corrected at any time.
5. **Count the cash**: before closing, Baithak says how much should be in the cash box and asks for the amount counted (spoken or typed). If it does not match, it says by how much and points to the entries that would explain the gap: a payment written down but perhaps not made, a loan written down but not handed over, the same entry said twice, an amount with a zero too many or too few, or a member present with no saving written. The group can count again, fix the entries, or close and keep the difference in the meeting's notes. Counting can also be skipped.
6. **Close**: balances carry forward and the meeting is kept as a record: its date, notes, every member's line and every sentence that was said. The next meeting gets its own date when it starts.

## Pages

- **Welcome**: language, group and members on first launch.
- **Home**: cash in hand, group savings, loans outstanding, attendance, savings growth chart and the five largest active loans (the rest are one tap away).
- **Meeting**: the voice studio, Today's register (one-tap ticks), the guided meeting steps, the activity list and the meeting notes.
- **Register**: the savings register. Members down the side, meeting dates across, a tick and the amount for every saving, a cross for absence, a red dot on a saving from a member marked absent (the saving was sent with someone), a running count like "5/6 meetings saved", and totals for each meeting. The "Now" column can be tapped to record savings.
- **Members**: search and filter (present, with loans, needs check); each member has a profile page with balances, their savings record across meetings, quick entries, a spoken balance, and a balance slip to send on WhatsApp (no key needed) or by SMS.
- **Reports**: savings growth, money in vs out, every meeting, newest first and 12 at a time (each opens its full record), and a CSV download with this meeting, the savings register and every meeting's totals and notes, for the bank or LokOS.
- **Bank loan file** (from Reports or the group-health card): one printable page for the bank from the group's own records: the five checks, money today, each member's savings, loan, attendance and repayments over the last six meetings, the last six meetings with their seals, and lines for the president, secretary, treasurer and the bank's remarks. It prints (or saves as PDF) without the app around it, in the app's language or as an English copy for the bank officer.
- **Meeting record**: one closed meeting with attendance, money totals, each member's line with ticks, editable notes, everything that was said, a WhatsApp share, and **voice passbooks** for every member (see below).
- **Settings**: language, spoken replies, microphone test, where the records are kept, light or dark theme, group details and a phrase guide for each language.

## What you can say (Hindi / Hinglish)

| Say | Meaning |
|---|---|
| `Sunita 100 bachat` / `सुनीता 100 बचत` | Saving |
| `Rekha 500 kist, 60 byaaj` | Loan repayment and interest |
| `Meena ko do hazaar loan` | New loan of ₹2,000 |
| `Geeta jurmana 10` | Fine |
| `Kamla nahi aayi` | Absent |
| `sab ne 100 bachat` | ₹100 saving for every member present |
| `pichla hatao` / `hisaab sunao` / `baithak band` | Undo, read summary, close meeting |
| `haan` / `nahi` (when "Is this right?" is on) | Keep or remove the sentence just recorded |
| `Rekha ka hisaab batao` / `रेखा का हिसाब बताओ` | Says Rekha's savings, loan due and interest due now (nothing is recorded) |
| `Meena ko kitna loan de sakte hain?` / `Meena ko 3000 loan de sakte hain?` | How much the group can lend Meena today, and why (nothing is recorded) |

The same phrases in every other language are in Settings → How to speak. Numbers can be digits (including Devanagari or Bengali digits) or words: `paanch sau pachaas` (550), `dedh hazaar` (1,500), `दोन हजार पाचशे` (2,500), `আড়াই হাজার` (2,500), `இரண்டாயிரம்` (2,000), `రెండు వేల ఐదు వందలు` (2,500).

## Speech engines: Sarvam, Google, Gemini, Wispr Flow or the browser

**Speech engines** (a Settings card that bookkeepers never see: it opens only when the app is opened with `?speech=settings`, e.g. `http://localhost:3000/?speech=settings#/settings`) sets, on each phone, which engines listen and which voice speaks, in order. The first one that is ready is used; when it fails, the next takes over and the bookkeeper is told. Each engine can be moved up or down or turned off with one tap, and the change applies at once, with no new deploy. Under the mic a badge always says what is running, for example "Wispr Flow · Sarvam voice".

| Listening, in the usual order | Needs | Speaking, in the usual order | Needs |
|---|---|---|---|
| 1. Wispr Flow | `WISPR_API_KEY` on the server | 1. Sarvam voice (bulbul) | `SARVAM_API_KEY` on the server |
| 2. Sarvam (saaras:v4) | `SARVAM_API_KEY` on the server | 2. Recorded voice for fixed lines | recordings in `public/clips/` (below) |
| 3. Gnani (Vachana, prisma-v3.0) | `GNANI_API_KEY` on the server | 3. The phone's own voice | a voice for the language on the phone |
| 4. Google Chirp 3 | Google keys (below) | | |
| 5. The phone's own speech recognition | Chrome or Android | | |
| 6. Gemini Live | `GEMINI_API_KEY` (last: it records the whole sentence before sending it, so it is the slowest) | | |

- **Set by whoever runs the server, for every phone.** In `.env`: `SPEECH_OFF=sarvam,wisprbox` removes engines for everyone (any of `wispr`, `sarvam`, `browser`, `clips`, `phone`, `wisprbox`; the server also refuses a removed `wispr` or `sarvam`, even with its key set), `SPEECH_ORDER=wispr,sarvam,browser` sets the listening order and `VOICE_ORDER=sarvam,clips,phone` the speaking order. Restart the server and every phone follows on its next open; bookkeepers see nothing of it. A phone whose order was changed on the hidden card keeps its own order until "Back to the usual order".
- **The Wispr Flow typing box.** Without any key, the box under the captions is where the Wispr Flow app types: tap it, speak with Wispr Flow (hold Fn on a Mac, or the Wispr Flow keyboard on a phone) and press Enter. It is marked on the meeting screen, and Settings can turn the marking off.
- **`?speech=browser`** opens the app with only the phone's own recogniser and voice, whatever the order says. Useful when nothing else may be used.
- **Keys stay on a server.** With Docker or `npm start` the Baithak server holds them; on Vercel, the small speech functions in `api/` do (the keys are set in the Vercel project, never in the app). The ledger itself is shared only with the Baithak server.
- **Sarvam's limits.** At most `SARVAM_DAILY_LIMIT` sentences heard (default 300) and `SARVAM_DAILY_CHARS` characters spoken (default 15,000) a day, about ₹12 and ₹45 at Sarvam's pay-as-you-go prices. A reply already spoken is kept on the server for the day and on the phone, so it is paid for once. When Sarvam's credit is used up (its 402 answer) or a limit is reached, the next engine takes over for the rest of the visit. `SARVAM_TTS_MODEL` (default `bulbul:v3`), `SARVAM_SPEAKER` (default `priya`), `SARVAM_STT_MODEL` (default `saaras:v4`) and `SARVAM_STT_MODE` (default `codemix`) can be changed.
- **Recorded voice.** `SARVAM_API_KEY=... node scripts/make-clips.js` records the lines Baithak says word for word (the voice sample, "Removed the last entry", "Nothing to undo" and a few more) in all seven languages with Sarvam's voice, once, for a few rupees. They then play with no key and offline, also on phones with no Tamil, Bengali or Kannada voice. Lines with names or amounts are not recorded.
- **Privacy with Sarvam.** For each sentence Sarvam receives the audio, the language and up to 50 member names and SHG words as key terms; for each reply, its words. Nothing else is sent. Leave `SARVAM_API_KEY` unset to send nothing.

### Google Chirp 3, Gemini and Gemini Live

Three more engines, all optional, each with its own switch and place in the order on the Speech card. Nothing changes until a key is set.

| Engine | What it does | Needs on the server |
|---|---|---|
| **Google Chirp 3** (listening) | Speech-to-Text v2, model `chirp_3`, with the members' names as phrase hints | `GOOGLE_SERVICE_ACCOUNT` (the service account JSON, or it in base64) **or** `GOOGLE_API_KEY`, plus `GOOGLE_PROJECT_ID` (taken from the account when not set). `GOOGLE_STT_LOCATION` is `us` by default (Chirp 3 does not run on `global`). |
| **Google voice (Chirp 3 HD)** (speaking) | Text-to-Speech, voice `<lang>-IN-Chirp3-HD-Kore` (`GOOGLE_TTS_VOICE` changes Kore) | `GOOGLE_API_KEY` or `GOOGLE_SERVICE_ACCOUNT` |
| **Gemini Live** (listening) | The recorded sentence goes to Gemini Live in one turn, and what it heard comes back | `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) |
| **Talk with Gemini Live** (meeting page button) | A spoken conversation about the group's money: it gets a summary of the books and answers aloud, and she can cut in. It cannot change the ledger. | same key. The same switch as Gemini Live turns it off. |
| **Gemini** (understanding) | When the parser cannot read a sentence, Gemini rewrites it into the parser's form ("Sunita 500 bachat, Rekha 200 kist"). The app parses that and always asks "is this right?" before it counts. It never undoes or closes a meeting. | `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) |

- **Order.** `SPEECH_ORDER=sarvam,google,live,browser`, `VOICE_ORDER=sarvam,google,clips,phone` and `THINK_ORDER=parser,gemini` (the parser first, Gemini only for what it could not read; `gemini,parser` asks Gemini first) set it for every phone. `SPEECH_OFF=google,live,gemini` turns them off. On a phone, the hidden Speech card (`?speech=settings`) reorders them in a tap. Wispr Flow is shown there only when `WISPR_API_KEY` is set.
- **Keys stay on the server.** Gemini Live is reached from the phone directly (audio both ways), with a token from `POST /api/live` that starts one session within a minute and lasts ten. The key never reaches the phone.
- **Models.** `GEMINI_MODEL` (default `gemini-3.5-flash-lite`, fast and cheap; `gemini-3.8-flash` for harder sentences), `GEMINI_THINKING_LEVEL` (`low`/`medium`/`high`), `GEMINI_LIVE_MODEL` (default `gemini-4-live`), `GEMINI_LIVE_VOICE` (default `Kore`), `GOOGLE_STT_MODEL` (default `chirp_3`).
- **Daily limits** (counted apart from Sarvam's): `GOOGLE_DAILY_LIMIT` sentences heard (300), `GOOGLE_DAILY_CHARS` characters spoken (20,000), `GEMINI_DAILY_LIMIT` sentences understood (500), `GEMINI_LIVE_DAILY` Live sessions (500; each sentence heard by Gemini Live is one session). A refused key, a disabled API or used-up quota moves the app to the next engine for the rest of the visit.
- **Setting up Google Cloud.** In the Cloud console: enable *Cloud Speech-to-Text API* and *Cloud Text-to-Speech API* on a project with billing on; create a service account with the role *Cloud Speech Client* (or an API key limited to those two APIs). The Gemini key comes from Google AI Studio.
- **Privacy with Google.** For each sentence Google receives the audio (Chirp 3, Gemini Live) or its words (Gemini), the language and the members' names; for each reply, its words; Gemini Live also hears the conversation and gets a summary of the books. Leave the keys unset to send nothing.
- **On Vercel** the same five functions run (`api/config, stt, tts, think, live`); the deploy must include `google.js` next to `server.js`: `git archive HEAD public vercel.json api server.js db.js google.js`.

### Speech on Vercel (no ledger server)

The Vercel copy has no ledger server: each phone keeps its own books. Speech still works there through three small functions (`api/config.js`, `api/stt.js`, `api/tts.js`) that keep the keys off the phone. Add `SARVAM_API_KEY` (and, if you have one, `WISPR_API_KEY`) in the Vercel project's **Settings → Environment Variables** and redeploy: the mic then uses Sarvam first and falls back to the browser's own recognition. Since there is no ledger there, the phone sends its members' names with each recording so they come back spelled right. The daily limits are kept per running function, not across all of them, so also set a spending limit in the Sarvam dashboard. To turn Sarvam off for one device, open the app with `?speech=browser`; for everyone, remove the key and redeploy.

### Wispr Flow

Without a key, Baithak uses the browser's own speech recognition (in Chrome, Google's speech service). Wispr Flow gives API keys only to organisations it approves ([quickstart](https://api-docs.wisprflow.ai/quickstart)), so Baithak works fully without one. With `WISPR_API_KEY` set on the server, the meeting mic uses [Wispr Flow](https://api-docs.wisprflow.ai/quickstart) instead:

1. The phone records the sentence, trims the silence at both ends and turns it into 16 kHz mono WAV, the format Wispr Flow's [transcribe API](https://api-docs.wisprflow.ai/rest_api_transcribe) takes.
2. The Baithak server checks the audio, adds the key (which never leaves the server) and sends it to Wispr Flow with the language and, as dictionary words, the members' names, so names come back spelled the way the ledger has them.
3. While Wispr Flow writes it down, the mic shows "Writing it down…" and cannot start another recording, so sentences are always recorded in the order they were said.

If Wispr Flow cannot write a sentence down, Baithak asks for it again. After three failures in a row, or when the server has no key or the day's limit (`WISPR_DAILY_LIMIT`, default 1,000) is reached, it switches to the browser's own speech recognition (where the browser has one) until the app is opened again.

### Voice notes from WhatsApp

Bookkeepers often get the meeting's numbers as a WhatsApp voice note. With Wispr Flow or Sarvam set up, **Voice note** on the Meeting page takes a recorded file (WhatsApp's Opus, MP3, M4A, WAV and more). On an Android phone with Baithak installed, a voice note can also be shared straight to Baithak from WhatsApp (Share → Baithak). Baithak turns the note into 16 kHz audio on the phone, cuts a long note into pieces of at most 50 seconds (28 for Sarvam), each at the quietest moment so no word is cut in two, has Wispr Flow write each piece down in order, and records every entry as if it had been said into the mic, with the same checks and read-back. Notes up to about 8 minutes are taken.

**Privacy.** For each sentence, Wispr Flow receives the audio, the language and, as dictionary words, every member's name (in each script and spelling saved) plus a few SHG words such as *bachat* and *kist*. No balances, phone numbers, notes or other records are sent. A group that does not want its members' names to leave its own server can leave `WISPR_API_KEY` unset.

## Safety and records

Built for a bookkeeper handling other women's money on a shared phone:

- **Large amounts wait for a yes.** Any amount at or above the group's limit (₹5,000 unless changed in Settings) is read back and kept only on a clear *haan*, even when "Is this right?" is off. Going on without one takes it out, and Baithak says so.
- **Nicknames by voice.** *"Sunita ko Sunu bhi kehte hain"* asks, then "Sunu" means Sunita from then on. A nickname that already means someone else is refused. Names heard wrong and corrected are learned the same way.
- **UPI.** *"Rekha 500 kist UPI se"* (or gpay, phonepe, paytm, bhim) records the payment but leaves it out of the cash box count, since it is in the bank. With the group's UPI ID set, each member's page and **Members → Who owes** make a UPI QR code and link with the amount due filled in.
- **The group's bank account.** *"5000 bank mein jama kiya"* takes cash from the box to the bank, *"bank se 3000 nikale"* brings it back, and *"bank balance 42000"* (the passbook, often read out by the bank sakhi) is checked against the books: it matches, or Baithak says how much more or less the bank holds and why that might be. UPI payments add to the same balance. Home shows cash and bank side by side, the cash count never calls money sent to the bank "short", and the LokOS sheet lists the deposits and withdrawals. Works in all seven languages.
- **Who owes.** Everyone with a loan, most overdue first, with a WhatsApp reminder shown in full before it is sent.
- **Member statement.** Her meetings between any two dates, printable and as CSV.
- **Phone lock.** A PIN for this phone (separate from the group PIN), optional fingerprint, optional lock when the app opens and after five minutes away. Downloads, backups, restore, the UPI ID and Start over ask for it. Wrong PINs back off and are logged.
- **Sealed backups.** The whole ledger as one file, sealed with a password (AES-GCM, PBKDF2 key) if one is given. Restore asks before replacing anything.
- **Activity log, field-test numbers and voice check.** See [Measured, not claimed](#measured-not-claimed).

[`docs/PRIVACY.md`](docs/PRIVACY.md) lists everything kept, where, and how to remove it.

## Measured, not claimed

`npm run eval` puts sentences written the way a bookkeeper says them through the same parser and ledger the app uses, on a fresh meeting of a test group, and counts a sentence as right only if every member, type and amount is right with nothing extra. Where the right answer is to ask (no type said, a loan bigger than the cash box), it counts as right only if Baithak records nothing and asks.

| Set | Sentences | First run | Now |
|---|---|---|---|
| [`eval/sentences.json`](eval/sentences.json): written before the first run | 70 (hi 20, mr 12, bn 10, ta 10, te 10, en 8) | 67 right (95.7%) | 70 (100%) |
| [`eval/holdout.json`](eval/holdout.json): written after those fixes, never tuned on | 48 (8 per language) | 39 right as written | 48 (100%) |
| [`eval/kannada.json`](eval/kannada.json): Kannada, written with Kannada support (not blind) | 10 | 10 right | 10 (100%) |

- **What the first runs found, and what changed.** The 70-sentence set found three parser bugs: a name said last ("ढाई हज़ार का लोन गीता को"), "लौटा दिए" (gave back) read as a loan, and the Tamil "இரண்டாயிரத்து ஐநூறு" read as ₹500 instead of ₹2,500. The unseen set found two more: "didn't come" not read as absent, and "byaaj saath rupaye", where *saath* is sixty, read as "with", which split a repayment. Each is fixed and has a test. Seven of the unseen set's nine misses were mistakes in the set itself: loans of ₹5,000 when the group had ₹4,200 in cash, and a repayment from a member with no loan. Baithak rightly asks about both, so those sentences now expect a question; [`eval/holdout.json`](eval/holdout.json) says so at the top.
- **Simulated meetings.** [`test/fuzz.test.js`](test/fuzz.test.js) runs 500 random meetings of 25 sentences (12,500 in all): names in any script, number words, swapped word order, filler, UPI words, undos and nonsense. Nothing crashes and the books always add up.
- **Real voices, on the real phone.** Automated tests cannot measure speech honestly: Chrome's recogniser listens to the real microphone and ignores Chrome's fake-audio test switch. So **Settings → Voice check** does it in the group's own room: ten cards built from the group's own member names, read aloud, each scored for **word error rate** and for whether the **ledger** came out right. **Settings → Field-test numbers** counts, during real meetings, the median time from mic to entry and how often an entry was asked about or corrected. No names, amounts or sound are kept; both export as CSV for a pilot ([`docs/FIELD_TEST.md`](docs/FIELD_TEST.md), [`docs/EVALUATION.md`](docs/EVALUATION.md)).
- **What this does not measure.** These are sentences as text, as Wispr Flow or the browser hands them over. The next section measures the step before: speech to text.

### Speech accuracy: from audio, not text

`eval/speech.py` turns the 128 sentences of the three sets into speech with Microsoft's neural Indian voices, a woman's and a man's voice per language (256 recordings), writes each one down with OpenAI's Whisper (large-v3-turbo, on a laptop CPU, told the sentence's language), and `npm run eval:speech` puts what Whisper heard through the same parser and ledger as the app.

For a ledger the question that matters is: **did a wrong amount reach the books without a question?**

| 256 recordings | Saved exactly right | Asked again | Wrong amount saved without asking |
|---|---|---|---|
| Before the speech fixes | 116 (45%) | 132 | 7 |
| Now, with Whisper | **179 (70%)** | 71 | **4 (1.6%)** |
| **The same 256 recordings through Sarvam** (saaras:v4, codemix, member names as key terms; `npm run eval:speech -- --sarvam`) | **246 (96%)** | 9 | **3 (1.2%)** |
| **The same 256 recordings through Gnani** (prisma-v3.0, codemix, member names as key terms; `python eval/speech-gnani.py`, then `npm run eval:speech -- --file speech-results-gnani.json`) | **245 (96%)** | 10 | **5 (2.0%)** |

Gnani answered in **0.37 s** per recording (median; 0.73 s at worst), so it listens next when Sarvam is missing, out of credit or down. By language Gnani is better at Telugu (36/36), Hindi (53/56) and English (31/32), Sarvam at Bengali (35/36 against 30/36). Both make the same mistake on "saath" (60) heard as "saat" (7), which is why "Is this right?" stays on.

With Sarvam, every language is at 93% or better: English 30/32, Hindi 52/56, Marathi 39/40, Tamil 36/36, Kannada 20/20, Telugu 34/36, Bengali 35/36. Its three wrong entries are again the recogniser hearing something else: *saath* (60) written as ₹7 (*saat*) twice, and Rekha for Geeta once. So a group's server with `SARVAM_API_KEY` set hears far better than Whisper, above all in Bengali, Telugu, Tamil and Kannada.

With Whisper, 98% of the time Baithak either got it right or asked. **All four wrong entries left are Whisper hearing a different number**: "20000" for *do sau* (200) twice, "85" for पन्नास (50), and "54" for fifty. No parser can know that; it is what "Is this right?" (on by default) and the cash count at closing are for.

| Language (both voices) | English | Hindi | Marathi | Tamil | Kannada | Telugu | Bengali |
|---|---|---|---|---|---|---|---|
| Saved exactly right | 31/32 | 47/56 | 32/40 | 23/36 | 11/20 | 18/36 | 17/36 |

- **What it found.** Whisper writes money words the way they sound (किस्ट for किस्त, हपता for हप्ता, রিন for ঋণ, ஐனோரு for ஐநூறு, వందా, ಸಾಲಾ), "so" or "साव" for *sau* after a number, and often writes Tamil, Telugu or Kannada in Devanagari or Latin letters ("अनिदा आयरम रूबाय तवने" for அனிதா ஆயிரம் ரூபாய் தவணை). Baithak now matches a word it does not know by its sound to a money word, and to a number word only in that wrong-script case: a near word in its own script ("देर", late, near *dedh*) or a cut-short one ("পন্চা" for পঞ্চাশ) is asked about, never taken as a number. It also found ways a mishearing became a wrong entry: "पांच सो किस्त" saved as ₹5, "लोटा दिये" (gave back) saved as a loan, "மூவாயிரத்து …" with the rest misheard saved as ₹3,000, "kist 60 byaaj" with the first amount lost saved as repayment, and "ருபாய்" (rupee) taken for the English "repay". Looking for the same kind of bug by hand found three more: "saadhe teen sau" read as ₹300, the Bengali "সাড়ে তিনশো" read as ₹300, and the Indian-English "one fifty" read as ₹50. Each is fixed and has a test.
- **Checked on recordings it was not tuned on.** The fixes were made looking at the woman's recordings and the man's first 20 Hindi ones. On the man's other 108 recordings, never looked at while fixing, sentences saved exactly right went from 50 (46%) to 69 (64%), and the wrong entries saved stayed at 2, both a misheard number.
- **Honest limits.** Computer voices are cleaner than a meeting room, and Whisper on a laptop stands in for Chrome's speech and Wispr Flow, which a phone actually uses. Bengali, Telugu and Kannada are weakest, mostly because Whisper mishears the member's name or runs two words together. Real recordings from group meetings are the next step.
- **Run it.** `pip install edge-tts transformers torch soundfile scipy`, then `python eval/speech.py` (about 1.6 GB model download; around 25 seconds a recording on a laptop CPU) and `npm run eval:speech -- --misses`.

## How it is tested

| Layer | What | Run |
|---|---|---|
| Unit tests | 341 tests: every language's money words, numbers, attendance and spoken read-back; parser, ledger, simulated meetings, all three accuracy sets, UPI, backups, phone PIN, statements, voice check scoring, LokOS sheet, group loans, repayment schedule, interest, register, cash count, seals, loan advice, passbooks, sample group, translations, rupee formatting, offline files, install manifest, database, sync, and the same security headers on the server and Vercel | `npm test` |
| Accuracy sets | 128 sentences in seven languages, scored entry by entry, and the same sentences as speech (above) | `npm run eval` |
| Browser tests | 54 tests that use the app the way a bookkeeper does, including accessibility (named controls, keyboard, reduced motion) and text contrast in light and dark, on a phone-sized Chromium, against a test server with its own throwaway data | `npm run test:browser` |
| CI | GitHub Actions runs all three on every push, and checks that `docker compose up` starts and answers on a fresh clone | [`.github/workflows/test.yml`](.github/workflows/test.yml) |

The browser tests cover: a new group set up by typing, then this README's walkthrough for judges step by step; entries in Hinglish reaching the ledger, the register, the cash and the server; a wrong amount flagged and Undo; "Is this right?" with yes and *nahi*; a balance question; the whole app in Tamil; the cash count finding a missing ₹500 and keeping the difference in the notes; the seal in the WhatsApp summary and the warning when a closed meeting is changed later; two phones on one ledger, and two phones lending the same cash at once (both loans kept, the later one flagged); entries made with no internet reaching the server later; a new phone joining with the group PIN; a WhatsApp voice note cut at its pauses and written down (by a stand-in for Wispr Flow), with a lone *nahi* in it removing nothing; the sample group; loan advice following the group's rule and recording nothing; a voice passbook link shown and read aloud in Hindi; and the bank loan file with its English copy and print.

## Interest, loans and cash

- Interest is set per month, as SHGs quote it. At each meeting the interest due is that rate on the loan a member had **before** the meeting: all of it for monthly groups, half for groups that meet every two weeks, a quarter for weekly groups. So it goes down as the loan is repaid, and a loan given today pays interest from the next meeting.
- Interest and fines are the group's income: they go into the cash, not into the member's loan or savings.
- Cash after a meeting = cash before + savings + repayments + interest + fines − new loans. At closing this is checked against the cash actually counted (see step 5 above).
- Every entry is checked and anything odd is said aloud (wrong interest, repaying more than is owed, interest from someone with no loan, a loan larger than the cash in hand). The entry is still recorded, so nothing is lost; the × removes it if it was a mistake.
- **Loan advice.** Asked *"Meena ko kitna loan de sakte hain?"* (or *"मीनाला किती कर्ज देऊ शकतो?"*, *"মীনাকে কত ঋণ দেওয়া যায়?"*, *"மீனாவுக்கு எவ்வளவு கடன் கொடுக்கலாம்?"*, *"మీనాకు ఎంత అప్పు ఇవ్వవచ్చు?"*), Baithak says the most the group can lend her today and why: the group's loan limit (Settings: up to that many times a member's savings, less any loan still due), the cash in the box, and whether she paid at her last six meetings with a loan. With an amount (*"Meena ko 3000 loan de sakte hain?"*) it says yes or no. A question is never recorded as a loan; the bookkeeper then says the entry as usual. It works from the group's own rule and records only, so it never guesses; groups with no limit set are told so.

## Group health

Home checks the group against the five rules (Panchasutra) that banks and the National Rural Livelihoods Mission look at before lending to an SHG, using the group's own records:

1. **Regular meetings**: no long gaps between the last meetings, and the next one is not overdue.
2. **Regular savings**: how many members saved at each recent meeting (80% or more passes).
3. **Loans from group savings**: the group's money goes out as loans instead of lying idle.
4. **Repayment on time**: members with a loan paid something at each meeting (80% or more passes).
5. **Books up to date**: meetings are closed into the books, none left open.

A group that meets all five shows **Bank-ready**. Rules that need more meetings to judge say so instead of failing.

## Voice passbooks

After a meeting is closed, its record lists every member with **Send** (WhatsApp, to her saved number) and **Open**. The message carries a link to her passbook: the date, what was written for her at that meeting, her total savings, the loan still due and the meeting's seal, with a large **Listen** button that reads it aloud in her language using the phone's own voice, and buttons for the other five languages. Members who cannot read the register can hear their own balance. The passbook travels inside the link (after the `#`, which browsers do not send to any server), so it opens on any phone, needs no account, and also works from the static live link. Anyone the link is forwarded to can see that balance, as with a balance slip. Everything read from a link is checked and shown as plain text. A member's profile page adds the same link, for today's balance, to her WhatsApp slip.

## Install on a phone

Baithak is an installable web app: Chrome offers "Install app" / "Add to Home screen" (or use Settings → Install on this phone). It then opens full screen from the home screen and keeps a copy of itself, so it opens even without internet. It always opens from that copy at once, even on a slow connection, and checks for a newer version in the background; a new version is put in place at a quiet moment, never while someone is recording, listening to a reply or typing notes. Fonts are loaded only for the language in use. Typing works offline and is saved on the phone until the server can be reached; voice input needs internet because it uses the browser's speech service.

## Where the records are kept

Every change is written on the device at once (so nothing is lost if the network drops) and then sent to the server database within half a second. The top bar shows the state: **Saved**, **Saving…**, or **Offline: saved on this device**. Changes made offline are sent as soon as the server can be reached again.

A save sends the group, its members and the open meeting. Closed meetings the server already has are sent as a short fingerprint instead of in full, and the server writes only what changed, so a save stays small however many years of meetings the group has: on a test ledger of 5 years of weekly meetings with 20 members, the first download was 2.5 MB and each later check about 28 KB. On the phone each closed meeting is kept on its own, so a save rewrites only what changed there too. If the phone's storage is full, Baithak says so, and while the server cannot be reached the top bar shows **Phone full: not saved** instead of claiming the change is on the phone.

Other phones and computers opened on the same server pick up changes within about 10 seconds. Each save carries the revision it started from; if another device saved first, the server refuses the stale save (HTTP 409) and the app puts the two together: every sentence from both phones is kept (minus anything removed on either), or, if one phone has closed more meetings, that ledger is kept and the other is saved on its device as a backup. Each phone checked only its own sentences, so the combined meeting is checked again: an entry recorded on both phones, or a loan, payout or repayment that the cash box, her savings or her loan cannot cover once both phones count, is flagged on every phone for the group to check. Nothing is removed on a guess. An empty ledger (for example a new phone) never replaces one with records.

The database has one table per kind of record, so it can be queried directly:

| Table | What it holds |
|---|---|
| `shg` | the group: name, village, fixed saving, interest rate, cash before the open meeting |
| `members` | each member: names in every script, phone, savings and loan balance |
| `meetings` | the open meeting and every closed one: date, notes, opening and closing cash, totals |
| `batches` | every sentence said or typed in a meeting, with its checks |
| `entries` | every saving, repayment, interest, loan and fine |
| `attendance` | every present or absent mark |
| `register` | each member's line at each closed meeting: the ticks of the savings register |

For example, everyone who saved at each meeting:

```sql
SELECT m.date, r.name, r.saving FROM register r JOIN meetings m ON m.id = r.meeting_id
WHERE r.saving > 0 ORDER BY m.date;
```

If the app is hosted as plain static files with no server, it still works fully and keeps the records on the device ("Saved on this device"); the CSV download is the backup.

## Sealed records

Every closed meeting has a **seal**: a SHA-256 hash of everything in it except the notes (which stay editable), chained to the seal of the meeting before. Change any amount, tick or attendance in any closed meeting and its seal and every later seal change, so the newest seal stands for the whole history. The seal is printed on the meeting's page and goes out in its WhatsApp summary, so every member who got the message holds a copy to compare.

Each phone also remembers the hash of every closed meeting the first time it sees it. If a meeting later arrives changed, from the server or another phone, that phone shows a red warning on Home and on the meeting's page, with the seal it saw and the seal now, until someone confirms the group agreed to the change. Every member's phone is a witness.

## Honest limits

- **Speech accuracy is measured on computer voices, not real meetings yet** (see [Speech accuracy](#speech-accuracy-from-audio-not-text)). Bengali, Telugu and Kannada speech is the weakest; a wrong number heard by the speech engine is caught only by "Is this right?" and the cash count.
- **Seven languages.** Kannada was added for the Bengaluru finale; its translations were written for this build and still need a native speaker's review. Kannada has its own 10-sentence accuracy set ([`eval/kannada.json`](eval/kannada.json)) and unit and browser tests. Malayalam, Odia and others are not there yet.
- **One group per server.** A federation or block office with many groups would run one Baithak per group for now.
- **Seals** show a change only on phones that saw the meeting before it changed; a phone that joins later trusts what it is given, which is why the seal also goes out on WhatsApp.
- **The PIN is one shared group PIN**, not an account for each member.
- **Voice notes need Wispr Flow** on the server; sharing straight from WhatsApp needs the app installed from Chrome on Android.
- **Banks and LokOS** get a CSV download and a printable loan file; there is no direct link to their systems.
- **Loan advice** follows the group's own rule, cash and repayment record; it is not a credit score and does not replace the group's decision.
- **A passbook link** shows the balance to anyone it is forwarded to, and its seal is for comparing with the group's record, not a proof by itself.

## Business model and launch plan

**Who pays.** Not the women. A savings group should never pay to keep its own books. The ones who pay today for SHG bookkeeping are the ones who would pay for Baithak:

| Payer | Why they pay | What they get |
|---|---|---|
| State rural livelihood missions (DAY-NRLM) and their federations | they pay community resource persons (CRPs) and bookkeepers to keep registers and enter them into LokOS | registers kept at the meeting itself, and the LokOS sheet ready to upload |
| NGOs that promote SHGs | they report group health to funders | the NGO view: every group graded the way LokOS grades them |
| Banks lending to SHGs | they need clean records before a linkage loan | the bank loan file, with sealed meeting records |

**Pricing (planned).** Free for every group on the phone. A federation or NGO pays per group per year for the NGO view, LokOS export and support, priced well below what one register-writing visit costs.

**What it costs to run.** The app is static files and one small server per federation with SQLite; there is no per-user cloud bill. Speech uses Wispr Flow when a key is set (capped per day with `WISPR_DAILY_LIMIT`) and the phone's free recogniser otherwise.

**Launch plan.**

1. **Pilot (4 weeks):** six groups in five languages, through CRPs who already visit them. Run the in-app voice check on day one and keep the paper register alongside ([`docs/FIELD_TEST.md`](docs/FIELD_TEST.md)).
2. **One block (3 months):** every group under one block federation, with the NGO view for the federation office and LokOS sheets for the block.
3. **One district, then a state mission:** move from NGO-paid to mission-paid once the pilot numbers hold: entries right at the meeting, cash counts matching, time saved for the CRP.

## What it depends on, and what happens if it gets costly

| Dependency | Used for | If it is unavailable or too costly |
|---|---|---|
| Wispr Flow API (optional; keys by approval from Wispr) | speech to text for the mic and voice notes | the next listening engine takes over; `WISPR_DAILY_LIMIT` caps daily use. The Wispr Flow app can still type into the meeting box with no key. |
| Sarvam AI (optional, pay as you go) | listening, a natural Indian voice for replies, and the recorded fixed lines | the next engine takes over; `SARVAM_DAILY_LIMIT` and `SARVAM_DAILY_CHARS` cap daily use; recorded lines keep playing with no key |
| Chrome's speech recognition (Google) | speech without Wispr Flow | everything works by typing and tapping |
| The phone's voices | spoken replies | replies are shown as text, and Baithak says so |
| SMS gateway (optional) | balance slips by SMS | slips go by WhatsApp instead (free) |
| Node.js 22 (`node:sqlite`, built in) | the database | Node 18+ keeps the same data in a JSON file |
| Anek and Hind fonts (SIL Open Font License, licence text in [`public/fonts/OFL.txt`](public/fonts/OFL.txt)) | the typefaces | served by Baithak itself, so no visitor's address goes to Google; saved on the phone after the first visit |

No other service, no account and no paid key is needed: `docker compose up` (with `ACCESS_PIN` set in `.env`) runs the whole thing on one machine.

## Security

The Vercel link has no server API, so records stay on each device. It sends the same security headers as the server: a strict Content-Security-Policy (scripts only from the app itself), no framing by other sites and no referrer.

For Docker or `npm start` (all settings go in `.env`; see `.env.example`). `npm start` reads `.env` itself (Node 20.12 or newer); settings already in the environment win. Keep `.env` private: `chmod 600 .env`.

**Use HTTPS for real groups.** Over plain HTTP anyone on the same Wi-Fi can read the PIN. Put the server behind a tunnel or reverse proxy that serves HTTPS and set `TRUST_PROXY=1`; the server warns at start when the ledger is open to the network without one.

- **`ACCESS_PIN`** (8 or more characters; the server will not start with a shorter one, and Docker will not start without one) protects the ledger, speech and SMS. The app asks for it in a small form, hidden as it is typed, and can remember it on the phone; "Not now" and "Don't ask again" keep everything on the phone until the PIN is given. Five wrong PINs from one address lock that address out for 10 minutes; other phones carry on. After 100 wrong PINs in 10 minutes from all phones together, only known phones get in until the 10 minutes pass. A phone that gives the right PIN gets a signed **device pass** (30 days, retired by a new PIN): with it, other people's wrong PINs never shut it out, not a flood of guesses and not someone on the same village Wi-Fi. The pass never replaces the PIN, which is still sent every time. The PIN form says to leave "Remember on this phone" off on a phone other people use. Every wrong PIN is written to the server log (`[security] wrong PIN from ...`). Use a PIN with letters and digits, 10 or more: the server warns about one that is only digits.
- **`PASSBOOK_KEY`** (optional, 64 hex characters, e.g. from `openssl rand -hex 32`): the key passbook links are signed with. Without it, a key is made once in the data folder. Set it when that folder may be wiped (some cloud hosts), so passbooks already sent keep showing as checked. Links are signed only when `ACCESS_PIN` is set.
- Without a PIN, `npm start` listens on this computer only (`http://localhost:3000`). To let phones on your own Wi-Fi in without a PIN, for a demo on a network you trust, set **`ALLOW_NO_PIN=1`**: then anyone who can reach the server on that network can read and change the ledger. So that a web page on some other site cannot reach it through a visitor's browser, the ledger then answers only at `localhost`, IP addresses and the names in **`ALLOWED_HOSTS`**. A tunnel or hosted address (ngrok, Cloudflare Tunnel, your own domain) therefore needs `ACCESS_PIN`, or its name in `ALLOWED_HOSTS`.
- Changes must be JSON and come from the app's own page (checked with the `Origin` and `Sec-Fetch-Site` headers).
- The server checks every amount: it must be a real number of rupees under ₹100 crore, and no entry can be below zero. Entries for people who are not members are dropped, and checks and the meeting feed keep only known fields with plain values, so nothing stored can turn into HTML in the app (the app also escapes everything it shows).
- SMS slips are written by the server from its own copy of the ledger and go only to the number saved for that member: at most 30 an hour, and 3 an hour to one member.
- Speech: the audio must be a real 16 kHz mono WAV between a quarter of a second and a minute long; at most 15 requests a minute from one phone, 60 a minute in all, and `WISPR_DAILY_LIMIT` a day.
- Behind one reverse proxy (nginx, a tunnel, a cloud host), set **`TRUST_PROXY=1`** so that these limits count each phone instead of the proxy. Then publish the port on this machine only (`127.0.0.1:3000:3000` in `docker-compose.yml`), so nobody can reach the server around the proxy and make up their own address.
- A PIN remembered on a phone is forgotten after 30 days. Phones sign passbook links with a key the server makes from the stored key and the PIN, and keep it only as long as they keep the PIN, so **changing `ACCESS_PIN` retires the signing key on every old phone** (links signed before then show as not matching).
- Privacy (in the spirit of India's DPDP Act): a member's mobile number is saved only after the bookkeeper ticks that she agreed, and clearing the tick deletes it. **Settings → Privacy** says, in the group's language, what is kept, where, and how to remove it. A passbook link carries no phone number; its "Something wrong?" button opens WhatsApp for the member to pick the chat herself.
- Closed meetings can be removed only by **Settings → Start over**. The server refuses any other save that would remove one, so an old or broken copy of the app, or a request made by hand, cannot wipe the group's records. Before a Start over, the whole ledger is copied to `data/backups/` (the very first copy, the ten newest and every copy from the last 30 days, up to 100, are kept, so starting over again and again cannot push the good copies out). If two phones each closed a different meeting while offline, the phone that would have removed the other's meeting takes the server's ledger and keeps what only it had aside.
- Every response also says `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy: same-origin`, so another site's window or page cannot reach into Baithak or load its files. App files are sent compressed (gzip) to browsers that accept it. The offline copy is replaced only when every new file arrived whole and the code really is code, so a Wi-Fi login page can never be kept as the app.

## How it works

```mermaid
flowchart LR
  Voice["Speech: Wispr Flow<br/>or the browser"] --> Parser["parser.js<br/>names, numbers, types"]
  Typed["Typed sentence"] --> Parser
  Parser --> Ledger["ledger.js<br/>money maths and checks"]
  Ledger --> Confirm{"Large amount or<br/>'Is this right?'"}
  Confirm -- "haan" --> Record["Meeting record"]
  Confirm -- "nahi" --> Undo["Taken out"]
  Record --> Speak["Read back aloud<br/>in her language"]
  Record --> Phone[("Phone copy<br/>works offline")]
  Phone <-- "sync with revision check" --> Server["server.js"]
  Server --> DB[("SQLite or JSON")]
  Record --> Seal["Seal: SHA-256 chain<br/>sent on WhatsApp"]
```

More detail in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

- `public/parser.js` turns a sentence into entries: member names in every script (with endings like मीनाला, মীনাকে, மீனாவுக்கு, మీనాకు), number words, keywords for saving, repayment, interest, loan, fine and attendance, and commands, in seven languages. It never guesses: an amount without a name or type becomes a question back to the user.
- `public/ledger.js` keeps the meeting state, does the money maths, runs the checks, builds the savings register and closes meetings into records. It returns check codes, not text.
- `public/i18n.js` turns those codes, labels and spoken replies into each language.
- `public/app.js` is the app: router, pages, charts, microphone, spoken replies, member slips and sync with the server.
- `db.js` stores the ledger: SQLite tables written in one transaction per save, with a revision check, or a JSON file on older Node.
- `public/sw.js` keeps a copy of the app for offline use (never the records), and `public/manifest.webmanifest` makes it installable.
- `server.js` serves the app with no dependencies:
  - `GET /api/rev` is the cheap check other devices poll. `POST /api/pull` (`{have}`: the fingerprints of the closed meetings the app already holds) returns the ledger with those meetings as stubs; `GET /api/state` returns all of it.
  - `PUT /api/state` saves the ledger (`{baseRev, state}`, with closed meetings the server has sent as stubs); if someone saved first it answers 409 with the newer ledger.
  - `POST /api/stt` (`{audio, lang, engine}`) sends a sentence's audio to Wispr Flow (`engine` `wispr`, the default) or Sarvam (`sarvam`) when that service's key is set.
  - `POST /api/tts` (`{text, lang}`) returns a reply read aloud by Sarvam's voice (base64 MP3) when `SARVAM_API_KEY` is set.
  - `POST /api/sms` (`{memberId, lang}`) sends that member's balance slip by SMS if `SMS_API_KEY` and `SMS_API_URL` are set; otherwise the app shows "SMS key not set" and offers WhatsApp.

- `public/tools.js` holds the pure helpers behind UPI links, sealed backups, the phone PIN, statements, the collection list and the voice check; [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) has the diagram.

`test/fixtures.js` holds a sample group used only by the automated tests.

## Credits

The walking crowd on the Meeting and Welcome screens (`public/crowd.js`) is adapted from [Skiper UI](https://skiper-ui.com) "Skiper 39", inspired by [Zadvorsky's CodePen](https://codepen.io/zadvorsky/pen/xxwbBQV) and [Open Peeps](https://www.openpeeps.com/). The figures are drawn in code. QR codes use [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase (MIT licence, in `public/vendor/qrcode.js`).
