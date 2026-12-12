// Tamil, where names and money words take endings.
require('./common.js').languageSuite('ta', {
  numbers: [['நூறு', 100], ['இருநூறு', 200], ['ஐநூறு', 500], ['ஆயிரம்', 1000], ['இரண்டாயிரம்', 2000], ['இரண்டாயிரத்து ஐநூறு', 2500], ['ஐம்பது', 50], ['அறுபது', 60]],
  attendance: [['ரேகா வரவில்லை', false], ['ரேகா வந்தார்', true], ['ரேகா ஆஜர்', true]],
  yesNo: [['ஆமாம்', 'yes'], ['சரி', 'yes'], ['இல்லை', 'no']],
});
