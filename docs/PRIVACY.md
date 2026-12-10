# Privacy and what is kept where

Baithak is for women's savings groups. Their money and their names are sensitive, so it keeps as little as possible and keeps it close.

## Never kept

- **Voice recordings.** Speech is turned into text and the sound is dropped. The voice check keeps what the phone heard as text, never the sound.
- **Anything in the field-test numbers that identifies anyone.** They are kinds of event (entry, asked, corrected, undone), a time in milliseconds and the language. No names, amounts or words.
- **Phone numbers without consent.** A member's number is saved only after the bookkeeper ticks that she agreed; clearing the tick deletes it.

## On the phone

| What | Where | How to remove it |
|---|---|---|
| A copy of the ledger | localStorage | Settings → Start over |
| The phone PIN | localStorage, as a PBKDF2 hash (200,000 rounds, random salt), never the PIN | Settings → Phone lock → Remove |
| The group PIN, only if "Remember on this phone" is ticked (leave it off on a shared phone) | localStorage, forgotten after 30 days; otherwise only until the tab closes | untick it, or clear the phone's site data |
| Device pass (spares this phone lockouts caused by other people's wrong PINs; opens nothing without the PIN) | localStorage, 30 days; a new group PIN retires it | cleared with the phone's site data |
| Fingerprint unlock | the phone's own secure hardware (WebAuthn); Baithak keeps only the key's id | Remove the PIN, or the phone's settings |
| Activity log (last 500: exports, backups, restores, settings, wrong PINs) | localStorage | cleared with the phone's site data |
| Field-test numbers | localStorage | Settings → Field-test numbers → Clear |
| Voice check results | localStorage | cleared with the phone's site data |

## On the server

The ledger only: group, members, meetings, notes and seals, in SQLite (or a JSON file). Copies made before a Start over go to `data/backups/` (the very first copy, the ten newest and every copy from the last 30 days, up to 100, are kept).

## Backups

Settings → Backup downloads the whole ledger as one file. With a password it is sealed with AES-GCM using a key made from the password by PBKDF2 (200,000 rounds, random salt and IV), so the file shows nothing without the password. A wrong password is refused, never half-read.

## Sensitive actions need the phone PIN

When a phone PIN is set: downloads, backups, restores, changing the UPI ID or the large-amount limit, and Start over all ask for it. Five wrong tries lock it for 30 seconds, then 30 seconds more for each further wrong try. "Ask when the app opens" hides everything until the PIN is given, and locks again after five minutes in the background.

## Sharing

WhatsApp reminders and UPI requests are shown in full before they are sent, and open WhatsApp for the bookkeeper to send herself. Baithak sends nothing on its own.
