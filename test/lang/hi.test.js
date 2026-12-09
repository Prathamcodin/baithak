// Hindi and Hinglish, in Devanagari as Chrome's hi-IN recogniser writes it.
require('./common.js').languageSuite('hi', {
  numbers: [['सौ', 100], ['दो सौ', 200], ['पांच सौ', 500], ['हज़ार', 1000], ['डेढ़ हज़ार', 1500], ['ढाई हज़ार', 2500], ['पचास', 50], ['साठ', 60]],
  attendance: [['रेखा नहीं आई', false], ['रेखा गैरहाज़िर', false], ['रेखा हाज़िर', true], ['रेखा आई', true]],
  yesNo: [['हाँ', 'yes'], ['हां', 'yes'], ['सही है', 'yes'], ['नहीं', 'no']],
});
