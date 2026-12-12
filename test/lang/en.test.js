// English, as bookkeepers who keep the register in English say it.
require('./common.js').languageSuite('en', {
  numbers: [['hundred', 100], ['two hundred', 200], ['five hundred', 500], ['thousand', 1000], ['two thousand five hundred', 2500], ['fifty', 50], ['sixty', 60]],
  attendance: [['Rekha absent', false], ['Rekha did not come', false], ['Rekha present', true], ['Rekha came', true]],
  yesNo: [['yes', 'yes'], ['correct', 'yes'], ['no', 'no']],
});
