// Nicknames said aloud.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../public/tools.js');

test('a nickname said aloud: Hinglish, Hindi, Marathi and English', () => {
  assert.deepEqual(T.nicknameSentence('Sunita ko Sunu bhi kehte hain'), { name: 'Sunita', nickname: 'Sunu' });
  assert.deepEqual(T.nicknameSentence('सुनीता को सुनु भी कहते हैं।'), { name: 'सुनीता', nickname: 'सुनु' });
  assert.deepEqual(T.nicknameSentence('Rekha ka doosra naam Rekhu hai'), { name: 'Rekha', nickname: 'Rekhu' });
  assert.deepEqual(T.nicknameSentence('Meena is also called Minu'), { name: 'Meena', nickname: 'Minu' });
  assert.deepEqual(T.nicknameSentence('call Geeta Gitu too'), { name: 'Geeta', nickname: 'Gitu' });
  assert.deepEqual(T.nicknameSentence('सुनीता ला सुनु पण म्हणतात'), { name: 'सुनीता', nickname: 'सुनु' });
  assert.equal(T.nicknameSentence('Sunita 100 bachat'), null);
  assert.equal(T.nicknameSentence('Sunita ko 500 bhi kehte hain'), null, 'a number is never a nickname');
});

test('spellings people use for the same sentence', () => {
  for (const said of ['Sunita ko Sunu bhi kahte hain', 'Sunita ko Sunu bhi bulate hain', 'Sunita ko Sunu bhi bolte', 'Sunita ki dusra naam Sunu', 'sunita IS ALSO CALLED sunu.']) {
    const r = T.nicknameSentence(said);
    assert.equal(r && r.nickname.toLowerCase(), 'sunu', said);
  }
});

test('a long phrase is not taken as a name or a nickname', () => {
  assert.equal(T.nicknameSentence('Sunita ko log gaon mein pyaar se bahut kuch bhi kehte hain'), null);
  assert.equal(T.nicknameSentence(''), null);
  assert.equal(T.nicknameSentence(null), null);
});
