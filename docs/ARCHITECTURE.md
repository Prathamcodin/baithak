# How Baithak is built

Baithak is a web app with no build step: plain HTML, CSS and JavaScript in `public/`, a Node server with no dependencies (`server.js`), and one storage module (`db.js`). The same parser and ledger run on the phone, on the server and in the tests.

```mermaid
flowchart LR
  subgraph Phone["Phone (Chrome, installable, works offline)"]
    Mic["Mic: Wispr Flow or the browser's speech"] --> Text["Sentence as text"]
    Typed["Typed sentence"] --> Text
    Text --> Parser["parser.js<br/>names, numbers, types,<br/>nicknames, UPI words"]
    Parser --> Ledger["ledger.js<br/>money maths and checks"]
    Ledger --> Ask{"Large amount, or<br/>'Is this right?' on"}
    Ask -- "yes / went on" --> Book["Meeting record"]
    Ask -- "no" --> Drop["Taken out"]
    Book --> Speak["Read back aloud (i18n.js)"]
    Book --> Local[("localStorage:<br/>ledger copy, phone lock,<br/>activity log, field numbers")]
    Tools["tools.js<br/>UPI links and QR, sealed backups,<br/>phone PIN, statements, voice check"] --- Book
  end
  Local <-- "PUT /api/state (revision check)" --> Server["server.js"]
  Server --> DB[("db.js: SQLite<br/>or a JSON file")]
  Server -- "POST /api/stt" --> Wispr["Wispr Flow API"]
  Server -- "POST /api/sms" --> SMS["SMS gateway (optional)"]
```

## A spoken sentence, step by step

1. **Speech to text.** Wispr Flow through `POST /api/stt` when the server has a key; otherwise Chrome's own recogniser. Holding the mic button records while it is held; a tap starts and stops.
2. **Parse.** `parser.js` finds members (any script, nicknames, endings like मीनाला or மீனாவுக்கு), amounts (digits and number words in seven languages), the type of each amount, attendance, commands, nickname sentences ("Sunita ko Sunu bhi kehte hain") and the way it was paid ("UPI se").
3. **Check.** `ledger.js` applies the entries to the meeting and returns check codes: interest that does not match the loan, a repayment larger than the loan, a loan bigger than the cash box, an amount with no name.
4. **Confirm.** If the group asks "Is this right?", or any amount is at or above the group's large-amount limit (₹5,000 unless changed), Baithak reads the sentence back and waits. A large amount that gets no clear yes is taken out when the next sentence comes.
5. **Store and sync.** The phone keeps the ledger in localStorage and sends it to the server, which writes it in one SQLite transaction with a revision check. Two phones on one ledger merge; a stale phone gets the newer ledger back.
6. **Close.** The cash box is counted (UPI money left out, since it is in the bank), the meeting is sealed with a SHA-256 hash chained to the one before, and its summary goes out on WhatsApp.

## Files

| File | What it does |
|---|---|
| `public/parser.js` | sentence → entries, attendance, commands, nickname and UPI flags |
| `public/ledger.js` | meeting state, cash, loans, interest, checks, cash count, register, seals, repayment schedule |
| `public/tools.js` | pure helpers: UPI links, sealed backups (AES-GCM, PBKDF2), phone PIN hashing and lockout, activity log, field-test numbers, word error rate, voice check scoring, statements, collection list, nickname sentences |
| `public/i18n.js`, `public/i18n-more.js` | every word the app shows or says, in seven languages |
| `public/app.js` | pages, mic, spoken replies, phone lock, sync |
| `public/vendor/qrcode.js` | QR codes (qrcode-generator, MIT) |
| `db.js` | SQLite or JSON storage, validation of everything stored |
| `server.js` | the API, security headers, rate limits |
| `eval/` | accuracy sets for the parser and ledger |
| `test/` | unit tests, the simulated-meeting test, browser tests |
