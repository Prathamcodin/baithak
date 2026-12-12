// Money as the app writes it and says it, in every language.
const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../public/i18n.js');

const LANGS = ['hi', 'mr', 'bn', 'ta', 'te', 'kn', 'en'];

test('amounts use Indian grouping (lakh, crore) and whole rupees', () => {
  assert.equal(I.rupees(123456), '₹1,23,456');
  assert.equal(I.rupees(12345678), '₹1,23,45,678');
  assert.equal(I.rupees(999), '₹999');
  assert.equal(I.rupees(0), '₹0');
  assert.equal(I.rupees(499.6), '₹500');
});

test('a negative amount has a real minus sign before the rupee sign, never "₹-500"', () => {
  assert.equal(I.rupees(-500), '−₹500');
  assert.equal(I.rupees(-0.4), '₹0', 'nothing rounds to a minus zero');
});

test('each language has its own word for rupees when amounts are spoken', () => {
  const words = LANGS.map((l) => I.rupeeWord(l));
  assert.equal(new Set(words).size, 6, 'Hindi and Marathi share रुपये; the rest differ');
  for (const w of words) assert.ok(w && !/[{}]/.test(w));
});

test('dates and numbers are written with ordinary digits in every language', () => {
  for (const l of LANGS) {
    const loc = I.locale(l);
    assert.match(loc, /-IN-u-nu-latn$/);
    assert.equal((1234).toLocaleString(loc), '1,234', l);
    assert.match(new Date(Date.UTC(2026, 11, 10)).toLocaleDateString(loc, { timeZone: 'UTC' }), /10/, l);
  }
});
