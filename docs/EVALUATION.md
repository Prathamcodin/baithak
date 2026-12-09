# How accuracy is measured

Voice to ledger has two steps, and they fail differently:

1. **Speech to text**: the recogniser (Wispr Flow or Chrome) turns sound into words.
2. **Text to ledger**: Baithak's parser and ledger turn those words into entries.

## Step 2: text to ledger (measured)

`npm run eval` runs two sets through the same parser and ledger the app uses. A sentence counts as right only if every member, type and amount is right and nothing extra is recorded; where the right answer is to ask, it counts as right only if Baithak asks and records nothing.

| Set | Sentences | Result |
|---|---|---|
| `eval/sentences.json` (written before tuning) | 70, six languages | 70/70 |
| Kannada lines added to `eval/sentences.json` (December 2026, written after Kannada support, not blind) | 9 | 9/9 |
| `eval/holdout.json` (written after, never tuned on) | 48, six languages | 48/48 |

`test/fuzz.test.js` adds 12,500 random sentences (500 meetings of 25) with names in any script, number words, swapped word order, filler words, UPI words, undos and nonsense. It checks that nothing crashes and the books always add up: cash equals opening cash plus money in minus money out, member totals equal group totals, no loan below zero, and counting the expected cash always matches.

## Step 1: speech to text (measured in the field, not in CI)

Automated tests cannot measure this honestly. Chrome's speech recognition listens to the real microphone and ignores Chrome's fake-audio test switch (we tried: it heard the room instead of the test file), so a recorded sample cannot be fed to it in a test.

So Baithak measures it where it matters, on the group's own phone, in their own room:

- **Voice check** (Settings → Voice check): ten cards made from this group's own member names and amounts. The bookkeeper reads each aloud; Baithak scores the **word error rate** (after making scripts comparable: Devanagari and Latin spellings of the same name count as the same word) and whether the **ledger would have been right**. A card can have a word wrong and still be right in the ledger ("sau" for "100"). Results are kept as text on the phone and export as CSV; no sound is kept.
- **Field-test numbers** (Settings): during real meetings, how many entries were spoken, the median time from mic to entry, how often Baithak asked, and how often an entry was corrected or undone.

Both are what a pilot needs: run the voice check with five bookkeepers in each language, use the app for four meetings, and send the two CSV files back. See `FIELD_TEST.md`.
