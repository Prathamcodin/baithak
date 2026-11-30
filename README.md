# Baithak · बैठक

A voice-first ledger for women's self-help group (SHG) meetings, in six Indian languages.

About 10 crore women in India belong to self-help groups. At every meeting, members deposit savings, take small internal loans and repay them with interest, and a bookkeeper writes it all into paper registers that many members cannot read. Baithak lets the bookkeeper simply say what happened, in her own language:

> "Sunita 100 bachat. Rekha 500 kist, 60 byaaj. Meena ko do hazaar loan."
> "சுனிதா 100 சேமிப்பு, ரேகா 500 தவணை 60 வட்டி, மீனாவுக்கு 2000 கடன்"

The ledger fills in live, the app checks every entry (wrong interest, repayment larger than the loan, a loan bigger than the cash in hand, an amount with no name or type), reads back what it recorded, and at the end reads the whole meeting's summary aloud so every member hears her own balance.

Like the paper register it replaces, every saving gets a **tick** against the member's name for that meeting date, every meeting is kept with its **date and notes**, and everything is stored in a **database** on the server, so the records survive a lost phone and can be opened on any phone or computer.

Any member can also just **ask**: "रेखा का हिसाब बताओ" (tell me Rekha's account) and Baithak says Rekha's savings, the loan still due and the interest due at this meeting. Home shows the group's **health** against the five rules banks check before lending to an SHG, and Baithak **installs on a phone** like an app and opens without internet.

Built for **India Runs on Voice**, the Scaler × Wispr Flow hackathon, by **Team Lakshya**. The brief: products that people in India use by speaking, in their own language. Baithak is voice in (speak the meeting) and voice out (it reads every entry, check and balance back), in six Indian languages.

**Demo video (2:49):** https://youtu.be/lWaxgJlDTLc

**Live demo:** https://baithak-amber.vercel.app (open in Chrome; allow the microphone). The live link is static hosting, so records stay on your own device there; run it with Docker to get the shared SQLite database.

## Languages

हिन्दी · English · मराठी · বাংলা · தமிழ் · తెలుగు

Choosing a language changes the whole app: every label, the speech recognition language, the spoken replies and every check message. Hinglish typed in Latin letters works in every language.

## Run it

```bash
docker compose up --build
```

Open http://localhost:3000. No keys and no `.env` file are needed. The ledger is kept in a SQLite database in the `baithak-data` Docker volume, so it survives restarts and rebuilds (`docker compose down -v` deletes it).

Without Docker:

```bash
npm start      # or: npm run dev   (restarts by itself when server code changes)
npm test   # 68 tests: parser, ledger, register, interest, group health, translations, database and API
```

Node 22.5 or newer stores the ledger in SQLite (`data/baithak.db`, built into Node, nothing to install). Older Node versions (18+) use a JSON file (`data/baithak.json`) with the same behaviour. Set `DATA_DIR` to keep the data somewhere else.

Use **Chrome** for voice input (it uses the browser's built-in speech recognition). Voice works on `localhost` or HTTPS, not inside embedded preview windows; if the microphone is blocked, Baithak shows how to allow it. Settings → Test microphone shows exactly what was heard and which member it matched. Every feature also works by typing or tapping the sample phrases. Spoken replies use the device's voices; if a device has no voice for a language, Baithak says so and shows replies as text.

## First launch

The app starts empty, with no sample data. A three-step setup asks for:

1. **Language**: one of the six.
2. **Group**: name, village, fixed saving per meeting, interest per month, how often the group meets (every week, two weeks or month), and cash in hand now.
3. **Members**: type each name (or several separated by commas), or tap the mic and say it.

Names only need to be entered once, in any script. Baithak compares names by sound, so a member saved as "Sunita" is recognised when someone says सुनीता, সুনীতা, சுனிதா or సునీత, and "Kamla Devi" is recognised as just "Kamla". Names are cleaned as they are saved (speech often adds a full stop), and a member can be renamed on their profile page. Members who join with existing savings or a loan can have those balances set there too. Settings → Start over deletes everything, on the device and in the database.

## A meeting, start to finish

1. **Start**: the Meeting page asks for the date (today, or an earlier day if the meeting is being entered late) and starts the meeting. Tapping the mic or ticking a name also starts today's meeting. Every entry is stored under that date.
2. **Record**: speak or type entries, or tap names in **Today's register**: one tap records the fixed saving and puts a green tick on the member. Absent members show a cross; members who came without saving show a ring.
3. **Fix mistakes**: every recorded sentence in the activity list has an × to remove just that sentence, and every entry on a member's page has an × to remove just that entry. "Undo last" removes the most recent sentence.
4. **Notes**: write the meeting's notes (decisions, problems, things to do), or tap "Speak notes" and say them. They save as you type. The date can be corrected at any time.
5. **Close**: balances carry forward and the meeting is kept as a record: its date, notes, every member's line and every sentence that was said. The next meeting gets its own date when it starts.

## Pages

- **Welcome**: language, group and members on first launch.
- **Home**: cash in hand, group savings, loans outstanding, attendance, savings growth chart and active loans.
- **Meeting**: the voice studio, Today's register (one-tap ticks), the guided meeting steps, the activity list and the meeting notes.
- **Register**: the savings register. Members down the side, meeting dates across, a tick and the amount for every saving, a cross for absence, a running count like "5/6 meetings saved", and totals for each meeting. The "Now" column can be tapped to record savings.
- **Members**: search and filter (present, with loans, needs check); each member has a profile page with balances, their savings record across meetings, quick entries, a spoken balance, and a balance slip to send on WhatsApp (no key needed) or by SMS.
- **Reports**: savings growth, money in vs out, every meeting (each opens its full record), and a CSV download with this meeting, the savings register and every meeting's totals and notes, for the bank or LokOS.
- **Meeting record**: one closed meeting with attendance, money totals, each member's line with ticks, editable notes, everything that was said, and a WhatsApp share.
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
| `Rekha ka hisaab batao` / `रेखा का हिसाब बताओ` | Says Rekha's savings, loan due and interest due now (nothing is recorded) |

The same phrases in every other language are in Settings → How to speak. Numbers can be digits (including Devanagari or Bengali digits) or words: `paanch sau pachaas` (550), `dedh hazaar` (1,500), `दोन हजार पाचशे` (2,500), `আড়াই হাজার` (2,500), `இரண்டாயிரம்` (2,000), `రెండు వేల ఐదు వందలు` (2,500).

## Interest, loans and cash

- Interest is set per month, as SHGs quote it. At each meeting the interest due is that rate on the loan a member had **before** the meeting: all of it for monthly groups, half for groups that meet every two weeks, a quarter for weekly groups. So it goes down as the loan is repaid, and a loan given today pays interest from the next meeting.
- Interest and fines are the group's income: they go into the cash, not into the member's loan or savings.
- Cash after a meeting = cash before + savings + repayments + interest + fines − new loans.
- Every entry is checked and anything odd is said aloud (wrong interest, repaying more than is owed, interest from someone with no loan, a loan larger than the cash in hand). The entry is still recorded, so nothing is lost; the × removes it if it was a mistake.

## Group health

Home checks the group against the five rules (Panchasutra) that banks and the National Rural Livelihoods Mission look at before lending to an SHG, using the group's own records:

1. **Regular meetings**: no long gaps between the last meetings, and the next one is not overdue.
2. **Regular savings**: how many members saved at each recent meeting (80% or more passes).
3. **Loans from group savings**: the group's money goes out as loans instead of lying idle.
4. **Repayment on time**: members with a loan paid something at each meeting (80% or more passes).
5. **Books up to date**: meetings are closed into the books, none left open.

A group that meets all five shows **Bank-ready**. Rules that need more meetings to judge say so instead of failing.

## Install on a phone

Baithak is an installable web app: Chrome offers "Install app" / "Add to Home screen" (or use Settings → Install on this phone). It then opens full screen from the home screen and keeps a copy of itself, so it opens even without internet. Typing works offline and is saved on the phone until the server can be reached; voice input needs internet because it uses the browser's speech service.

## Where the records are kept

Every change is written on the device at once (so nothing is lost if the network drops) and then sent to the server database within half a second. The top bar shows the state: **Saved**, **Saving…**, or **Offline: saved on this device**. Changes made offline are sent as soon as the server can be reached again.

Other phones and computers opened on the same server pick up changes within about 10 seconds. Each save carries the revision it started from; if another device saved first, the server refuses the stale save (HTTP 409) and the app keeps the ledger that changed last, saving the replaced copy on that device as a backup. An empty ledger (for example a new phone) never replaces one with records.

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

## Security

The Vercel link has no server API, so records stay on each device. For Docker or `npm start`, set `ACCESS_PIN` in `.env` to require a PIN for reading or saving the ledger; without it, anyone who can reach the server on your network can read and change it. SMS slips go only to a phone number saved on a member, at most 30 an hour.

## How it works

- `public/parser.js` turns a sentence into entries: member names in every script (with endings like मीनाला, মীনাকে, மீனாவுக்கு, మీనాకు), number words, keywords for saving, repayment, interest, loan, fine and attendance, and commands, in six languages. It never guesses: an amount without a name or type becomes a question back to the user.
- `public/ledger.js` keeps the meeting state, does the money maths, runs the checks, builds the savings register and closes meetings into records. It returns check codes, not text.
- `public/i18n.js` turns those codes, labels and spoken replies into each language.
- `public/app.js` is the app: router, pages, charts, microphone, spoken replies, member slips and sync with the server.
- `db.js` stores the ledger: SQLite tables written in one transaction per save, with a revision check, or a JSON file on older Node.
- `public/sw.js` keeps a copy of the app for offline use (never the records), and `public/manifest.webmanifest` makes it installable.
- `server.js` serves the app with no dependencies:
  - `GET /api/state` returns the ledger and its revision; `PUT /api/state` saves it (`{baseRev, state}`, 409 if someone saved first); `GET /api/rev` is the cheap check other devices poll.
  - `POST /api/sms` sends a member's balance slip by SMS if `SMS_API_KEY` and `SMS_API_URL` are set; otherwise it shows "SMS key not set".

`test/fixtures.js` holds a sample group used only by the automated tests.
