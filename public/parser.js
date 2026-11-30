// Baithak speech parser.
// Turns one spoken sentence from an SHG meeting into structured ledger entries.
// Understands Hindi, Marathi, Bengali, Tamil, Telugu and English, in their own
// scripts or typed in Latin letters (Hinglish), and any mix of them.
// Works in the browser (window.BaithakParser) and in Node (require).
(function (root) {
  'use strict';

  // ---------- vocabulary ----------
  const KEYWORDS = {
    saving: [
      'bachat', 'bachaat', 'saving', 'savings', 'save', 'saved', 'jama', 'jamaa', 'sanchay', 'semippu', 'podupu',
      'बचत', 'जमा', 'সঞ্চয়', 'জমা', 'சேமிப்பு', 'పొదుపు',
    ],
    repay: [
      'kist', 'kisht', 'qist', 'kishth', 'installment', 'instalment', 'repayment', 'repaid', 'repay', 'wapas', 'vapas',
      'hapta', 'hafta', 'thavanai', 'vayida', 'vaayida', 'chukaya', 'chukaye', 'chukayi', 'chukai', 'chukana', 'lautaya',
      'lautaye', 'lautayi', 'lautana', 'returned', 'चुकाया', 'चुकाए', 'चुकाई', 'चुकाना', 'लौटाया', 'लौटाए', 'लौटाई', 'लौटाना',
      'किस्त', 'किश्त', 'वापस', 'हप्ता', 'हफ्ता', 'परतफेड', 'কিস্তি', 'ফেরত', 'தவணை', 'திருப்பி', 'వాయిదా', 'కిస్తీ',
    ],
    interest: [
      'byaj', 'byaaj', 'biyaj', 'biyaaj', 'interest', 'sood', 'sud', 'vyaj', 'vyaaj', 'vatti', 'vaddi',
      'ब्याज', 'सूद', 'बियाज', 'व्याज', 'সুদ', 'வட்டி', 'వడ్డీ',
    ],
    loan: [
      'loan', 'loans', 'lon', 'karz', 'karj', 'karza', 'karja', 'rin', 'udhaar', 'udhar', 'kadan', 'appu', 'runam',
      'लोन', 'कर्ज', 'कर्जा', 'ऋण', 'उधार', 'ঋণ', 'লোন', 'ধার', 'கடன்', 'லோன்', 'అప్పు', 'రుణం', 'లోన్',
    ],
    fine: [
      'jurmana', 'jurmaana', 'fine', 'penalty', 'dand', 'jarimana', 'abaradham',
      'जुर्माना', 'दंड', 'दण्ड', 'জরিমানা', 'அபராதம்', 'జరిమానా',
    ],
  };
  const PRESENT = ['haazir', 'hazir', 'haajir', 'hajir', 'hajar', 'present', 'हाजिर', 'हाज़िर', 'हजर', 'উপস্থিত', 'এসেছে',
    'வந்தார்', 'வந்தாங்க', 'வந்தாள்', 'வருகை', 'వచ్చింది', 'వచ్చారు', 'హాజరు'];
  const ABSENT = ['absent', 'gairhaazir', 'gairhazir', 'chutti', 'chhutti', 'leave', 'छुट्टी', 'छुट्टीवर', 'रजेवर', 'रजा', 'ছুটি', 'லீவு', 'విరామం', 'సెలవు',
    'गैरहाजिर', 'ग़ैरहाज़िर', 'गैरहजर', 'अनुपस्थित', 'অনুপস্থিত', 'আসেনি',
    'வரவில்லை', 'வரலை', 'రాలేదు', 'గైర్హాజరు'];
  const NOT = ['nahi', 'nahin', 'nai', 'not', 'didn', 'didnt', 'don', 'dont', 'mat', 'नहीं', 'नही', 'नाही', 'मत'];
  // "sab haazir siway Sunita", "Sunita ke alawa sab": everyone except these members
  const EXCEPT = ['siway', 'siwaay', 'sivay', 'sivaay', 'siwa', 'alawa', 'alava', 'chhodkar', 'chodkar', 'except',
    'सिवाय', 'सिवा', 'अलावा', 'छोड़कर', 'छोडकर', 'सोडून', 'ছাড়া', 'தவிர', 'తప్ప'];
  // "Sunita 100 bachat, Rekha bhi": the same entry for another member
  const TOO = ['bhi', 'too', 'also', 'भी'];
  const CAME = ['aayi', 'aai', 'ayi', 'aayin', 'aaye', 'aaya', 'aali', 'came', 'come', 'आई', 'आयी', 'आईं', 'आए', 'आया', 'आली', 'आले'];
  const GAIR = ['gair', 'ghair', 'गैर', 'ग़ैर'];
  const AA = ['aa', 'a', 'आ']; // "आ गई" = has come
  const GAYI = ['gayi', 'gai', 'gaye', 'gaya', 'गई', 'गयी', 'गए', 'गया'];
  const AND = ['aur', 'or', 'and', 'और', 'आणि', 'আর', 'এবং', 'மற்றும்', 'మరియు'];
  const ALL = ['sab', 'sabhi', 'sabne', 'sabki', 'har', 'everyone', 'everybody', 'all', 'सब', 'सभी', 'सबने', 'सबकी', 'हर',
    'सगळ्यांनी', 'सर्वांनी', 'सगळे', 'सर्व', 'সবাই', 'সকলে', 'সবার', 'எல்லோரும்', 'எல்லாரும்', 'அனைவரும்',
    'எல்லோருக்கும்', 'அனைவருக்கும்', 'అందరూ', 'అందరు', 'అందరికీ'];

  // "bhara" (paid) is a repayment only when nothing else says what the amount was: "Sunita 500 bhara"
  const WEAK_REPAY = ['bhara', 'bhari', 'bhare', 'bhar', 'भरा', 'भरी', 'भरे'];
  // "560 kist byaaj milake": one amount that includes the interest
  const MIX = ['milake', 'milakar', 'milaake', 'including', 'sahit', 'samet', 'मिलाके', 'मिलाकर', 'सहित', 'समेत'];
  const MINUS = ['minus', 'माइनस'];
  const DATE_WORDS = ['tarikh', 'tareekh', 'tarik', 'date', 'saal', 'year', 'san', 'तारीख', 'तारिख', 'साल', 'सन'];

  // Asking about one member: "रेखा का हिसाब बताओ", "Rekha's balance", "ரேகாவின் கணக்கு".
  const QUERY = ['hisaab', 'hisab', 'hisaabkitaab', 'balance', 'baaki', 'baki', 'kitna', 'kitni', 'kitne', 'account', 'owe', 'owes',
    'हिसाब', 'बैलेंस', 'बाकी', 'कितना', 'कितनी', 'कितने', 'हिशोब', 'हिशेब', 'शिल्लक', 'किती',
    'হিসাব', 'হিসেব', 'ব্যালেন্স', 'বাকি', 'কত', 'கணக்கு', 'கணக்கை', 'இருப்பு', 'பாக்கி', 'எவ்வளவு', 'பேலன்ஸ்',
    'లెక్క', 'లెక్కలు', 'నిల్వ', 'బాకీ', 'ఎంత', 'బ్యాలెన్స్',
    'batao', 'bolo', 'sunao', 'tell', 'बताओ', 'बोलो', 'सुनाओ', 'सांगा', 'বলো', 'சொல்லு', 'చెప్పు'];

  const COMMANDS = [
    { cmd: 'undo', phrases: ['pichla hatao', 'pichhla hatao', 'pichli entry hatao', 'galti', 'undo', 'remove last', 'पिछला हटाओ', 'पिछली एंट्री हटा',
      'पिछली हटाओ', 'आखिरी एंट्री हटा', 'गलती', 'ग़लती',
      'मागचे काढा', 'मागची नोंद काढा', 'चूक', 'আগেরটা মুছে', 'ভুল হয়েছে', 'கடைசியை நீக்கு', 'தவறு', 'చివరిది తీసేయి', 'తప్పు'] },
    { cmd: 'summary', phrases: ['hisaab sunao', 'hisab sunao', 'hisaab batao', 'hisab batao', 'saaransh', 'summary', 'हिसाब सुनाओ',
      'हिसाब बताओ', 'हिसाब बोलो', 'सारांश', 'हिशोब सांगा',
      'हिशेब सांगा', 'হিসাব শোনাও', 'হিসাব বলো', 'கணக்கு சொல்', 'లెక్క చెప్పు'] },
    { cmd: 'close', phrases: ['baithak band', 'baithak khatam', 'meeting band', 'close meeting', 'end meeting', 'बैठक बंद',
      'बैठक खत्म', 'बैठक ख़त्म', 'সভা শেষ', 'মিটিং শেষ', 'கூட்டம் முடி', 'సమావేశం ముగి', 'మీటింగ్ ముగి'] },
  ];

  // Number words. UNITS add up, MULTIPLIERS scale, FRACTIONS stand alone, MODIFIERS change the next number.
  const UNITS = {
    // Hindi and Hinglish
    ek: 1, एक: 1, do: 2, दो: 2, teen: 3, tin: 3, तीन: 3, char: 4, chaar: 4, चार: 4, paanch: 5, panch: 5, पांच: 5,
    chhah: 6, chhe: 6, chah: 6, छह: 6, छः: 6, saat: 7, सात: 7, aath: 8, आठ: 8, nau: 9, नौ: 9, das: 10, दस: 10,
    gyarah: 11, ग्यारह: 11, barah: 12, baarah: 12, बारह: 12, pandrah: 15, पंद्रह: 15, bees: 20, bis: 20, बीस: 20,
    pachchees: 25, pachis: 25, पच्चीस: 25, tees: 30, तीस: 30, chalees: 40, chalis: 40, चालीस: 40,
    pachaas: 50, pachas: 50, पचास: 50, sath: 60, साठ: 60, sattar: 70, सत्तर: 70, assi: 80, अस्सी: 80, nabbe: 90, नब्बे: 90,
    // English
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, thirty: 30,
    forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
    // Marathi
    दोन: 2, पाच: 5, सहा: 6, नऊ: 9, दहा: 10, वीस: 20, चाळीस: 40, पन्नास: 50, ऐंशी: 80, नव्वद: 90, शंभर: 100,
    दोनशे: 200, तीनशे: 300, चारशे: 400, पाचशे: 500, सहाशे: 600, सातशे: 700, आठशे: 800, नऊशे: 900,
    // Bengali
    এক: 1, দুই: 2, তিন: 3, চার: 4, পাঁচ: 5, ছয়: 6, সাত: 7, আট: 8, দশ: 10, বিশ: 20, ত্রিশ: 30, চল্লিশ: 40, পঞ্চাশ: 50,
    ষাট: 60, সত্তর: 70, আশি: 80, নব্বই: 90, একশো: 100, একশ: 100, দুশো: 200, তিনশো: 300, চারশো: 400, পাঁচশো: 500,
    ছশো: 600, সাতশো: 700, আটশো: 800, নশো: 900,
    // Tamil
    ஒன்று: 1, இரண்டு: 2, மூன்று: 3, நான்கு: 4, ஐந்து: 5, ஆறு: 6, ஏழு: 7, எட்டு: 8, ஒன்பது: 9, பத்து: 10, இருபது: 20,
    முப்பது: 30, நாற்பது: 40, ஐம்பது: 50, அறுபது: 60, எழுபது: 70, எண்பது: 80, தொண்ணூறு: 90, நூறு: 100, இருநூறு: 200,
    முந்நூறு: 300, நானூறு: 400, ஐநூறு: 500, ஐந்நூறு: 500, அறுநூறு: 600, எழுநூறு: 700, எண்ணூறு: 800, தொள்ளாயிரம்: 900,
    இரண்டாயிரம்: 2000, மூவாயிரம்: 3000, நாலாயிரம்: 4000, ஐயாயிரம்: 5000,
    // Telugu
    ఒకటి: 1, రెండు: 2, మూడు: 3, నాలుగు: 4, ఐదు: 5, ఆరు: 6, ఏడు: 7, ఎనిమిది: 8, తొమ్మిది: 9, పది: 10, ఇరవై: 20,
    ముప్పై: 30, నలభై: 40, యాభై: 50, అరవై: 60, డెబ్బై: 70, ఎనభై: 80, తొంభై: 90,
  };
  const MULTIPLIERS = {
    sau: 100, सौ: 100, hundred: 100, শো: 100, শ: 100, వంద: 100, వందలు: 100, వందల: 100,
    hazaar: 1000, hazar: 1000, hajar: 1000, thousand: 1000, हजार: 1000, হাজার: 1000, ஆயிரம்: 1000, ஆயிரத்து: 1000,
    వెయ్యి: 1000, వేలు: 1000, వేల: 1000,
    lakh: 100000, लाख: 100000, লাখ: 100000, লক্ষ: 100000, லட்சம்: 100000, లక్ష: 100000, లక్షలు: 100000,
    crore: 10000000, karod: 10000000, करोड़: 10000000, करोड: 10000000, कोटी: 10000000, কোটি: 10000000, கோடி: 10000000, కోటి: 10000000,
  };
  const FRACTIONS = { dedh: 1.5, डेढ: 1.5, dhai: 2.5, dhaai: 2.5, ढाई: 2.5, दीड: 1.5, अडीच: 2.5, দেড়: 1.5, আড়াই: 2.5 };
  const MODIFIERS = { saade: 0.5, sade: 0.5, साढे: 0.5, साडे: 0.5, সাড়ে: 0.5, sawa: 0.25, sava: 0.25, सवा: 0.25, सव्वा: 0.25,
    সোয়া: 0.25, paune: -0.25, पौने: -0.25, पावणे: -0.25, পৌনে: -0.25 };

  const FILLERS = [
    'aaj', 'abhi', 'par', 'today', 'now', 'आज', 'अभी', 'पर', 'तो', 'रुपया', 'हुआ', 'हुई',
    'ko', 'ka', 'ki', 'ke', 'ne', 'ji', 'diya', 'diye', 'di', 'li', 'liya', 'liye', 'kiya', 'kiye',
    'rupaye', 'rupay', 'rupees', 'rupee', 'rs', 'inr', 'hai', 'hain', 'the', 'tha', 'thi', 'se', 'me', 'mein',
    'a', 'an', 'and', 'for', 'to', 'of', 'from', 'did', 'gave', 'paid', 'took', 'has', 'is', 'was', 'her', 'his',
    'को', 'का', 'की', 'के', 'ने', 'जी', 'और', 'दिया', 'दिए', 'दी', 'ली', 'लिया', 'लिए', 'किया', 'किए', 'रुपये', 'रुपए',
    'रूपये', 'रूपए', 'है', 'हैं', 'से', 'में', 'था', 'थी', 'थे',
    'नी', 'ला', 'चा', 'ची', 'चे', 'आणि', 'दिले', 'दिला', 'घेतले', 'घेतला', 'भरले', 'भरला', 'आहे', 'होते', 'ताई',
    'টাকা', 'দিল', 'দিয়েছে', 'নিল', 'নিয়েছে', 'আর', 'এবং', 'কে', 'হয়েছে',
    'ரூபாய்', 'கொடுத்தார்', 'கொடுத்தாங்க', 'கட்டினார்', 'கட்டினாங்க', 'வாங்கினார்', 'வாங்கினாங்க', 'மற்றும்',
    'రూపాయలు', 'రూపాయి', 'ఇచ్చింది', 'ఇచ్చారు', 'కట్టింది', 'కట్టారు', 'తీసుకుంది', 'తీసుకున్నారు', 'మరియు', 'గారు',
    'కు', 'కి', 'க்கு', 'ku', 'devi', 'देवी', 'দেবী', 'தேவி', 'దేవి', 'bai', 'बाई', 'didi', 'दीदी',
  ];

  // ---------- normalisation ----------
  const NUKTAS = /[़়਼઼଼఼಼]/g;
  const VIRAMA_END = /[्্੍્୍்్್്]$/;
  const INDIC_DIGITS = /[०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯]/g;

  function normalizeWord(word) {
    return String(word)
      .normalize('NFD')
      .toLowerCase()
      .replace(NUKTAS, '') // ज़ -> ज, ড় -> ড, য় -> য
      .replace(/ँ/g, 'ं') // Devanagari chandrabindu -> anusvara
      .replace(/ঁ/g, 'ং') // Bengali chandrabindu -> anusvara
      .normalize('NFC')
      .trim();
  }

  function normalizeText(text) {
    let t = String(text || '').replace(/[​-‍﻿]/g, '');
    t = t.replace(INDIC_DIGITS, (d) => String((d.charCodeAt(0) & 0x7f) - 0x66));
    t = t.replace(/(\d),(?=\d)/g, '$1'); // 1,200 -> 1200
    t = t.replace(/\b(\d+)\s*-\s*\1\b/g, '$1'); // "100-100" (100 each) -> 100
    t = t.replace(/₹\s*/g, ' ').replace(/(\d)(rs|रु)\b/gi, '$1 ');
    t = t.replace(/(^|\s)[-−]\s*(?=\d)/g, '$1 minus '); // "-100" is a negative amount, not 100
    t = t.replace(/(\d)\.(\d)/g, '$1\u0001$2'); // keep decimal points
    t = t.replace(/[.,!?।॥;:"'“”‘’()\-–—/]/g, ' ');
    t = t.replace(/\u0001/g, '.');
    t = t.replace(/(\d)([^\d\s.])/g, '$1 $2').replace(/([^\d\s.])(\d)/g, '$1 $2'); // 100बचत -> 100 बचत
    return normalizeWord(t).split(/\s+/).filter(Boolean).join(' ');
  }

  const isLatin = (s) => /^[a-z0-9]+$/.test(s);

  // A member's name as typed or heard: speech often adds "." or "।", so keep only
  // letters (any script), spaces, hyphens and apostrophes. Returns '' if nothing usable is left.
  function cleanName(raw) {
    let s = String(raw || '').normalize('NFC').replace(/[^\p{L}\p{M}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim();
    s = s.replace(/^['-]+|['-]+$/g, '').trim().slice(0, 40);
    if (!/\p{L}/u.test(s)) return '';
    return s.replace(/(^|\s)([a-z])/g, (m, sp, ch) => sp + ch.toUpperCase()); // mohan devi -> Mohan Devi
  }
  const LATIN_SUFFIXES = new Set(['ji', 'ko', 'ne', 'ka', 'ki', 'ke', 'la', 'tai', 'bai', 'di', 'didi']);
  const stem = (s) => s.replace(VIRAMA_END, ''); // கடன் -> கடன so "கடனாக" still matches

  // ---------- lookup tables ----------
  const KEYWORD_LOOKUP = new Map();
  const KEYWORD_STEMS = [];
  for (const [type, words] of Object.entries(KEYWORDS)) {
    for (const w of words) {
      const n = normalizeWord(w);
      KEYWORD_LOOKUP.set(n, type);
      if (!isLatin(n) && stem(n).length >= 2) KEYWORD_STEMS.push({ s: stem(n), type });
    }
  }
  KEYWORD_STEMS.sort((a, b) => b.s.length - a.s.length);
  const toSet = (list) => new Set(list.map(normalizeWord));
  const PRESENT_SET = toSet(PRESENT);
  const ABSENT_SET = toSet(ABSENT);
  const NOT_SET = toSet(NOT);
  const CAME_SET = toSet(CAME);
  const GAIR_SET = toSet(GAIR);
  const AA_SET = toSet(AA);
  const GAYI_SET = toSet(GAYI);
  const AND_SET = toSet(AND);
  const ALL_SET = toSet(ALL);
  const FILLER_SET = toSet(FILLERS);
  const QUERY_SET = toSet(QUERY);
  const EXCEPT_SET = toSet(EXCEPT);
  const WEAK_SET = toSet(WEAK_REPAY);
  const MIX_SET = toSet(MIX);
  const MINUS_SET = toSet(MINUS);
  const DATE_SET = toSet(DATE_WORDS);
  const TOO_SET = toSet(TOO);
  const normMap = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [normalizeWord(k), v]));
  const UNITS_N = normMap(UNITS);
  const MULT_N = normMap(MULTIPLIERS);
  const FRAC_N = normMap(FRACTIONS);
  const MOD_N = normMap(MODIFIERS);
  const COMMANDS_N = COMMANDS.map((c) => ({ cmd: c.cmd, phrases: c.phrases.map(normalizeText) }));

  function matchKeyword(tok) {
    if (KEYWORD_LOOKUP.has(tok)) return KEYWORD_LOOKUP.get(tok);
    if (isLatin(tok)) return null;
    // Tamil, Telugu, Bengali and Marathi add endings to words: கடனாக, అప్పుగా, ঋণের.
    for (const { s, type } of KEYWORD_STEMS) {
      if (s.length >= 3 && tok.startsWith(s) && tok.length - s.length <= 5) return type;
    }
    return null;
  }

  // ---------- names across scripts ----------
  // Indic scripts share one layout, so a single table (by offset inside each script's
  // Unicode block) turns Devanagari, Bengali, Tamil, Telugu and others into Latin sounds.
  // That lets a name typed once as "Sunita" match सुनीता, সুনীতা, சுனிதா or సునీత.
  const CONS = { 0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'n', 0x1a: 'ch', 0x1b: 'chh', 0x1c: 'j', 0x1d: 'jh',
    0x1e: 'n', 0x1f: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n', 0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh',
    0x28: 'n', 0x29: 'n', 0x2a: 'p', 0x2b: 'ph', 0x2c: 'b', 0x2d: 'bh', 0x2e: 'm', 0x2f: 'y', 0x30: 'r', 0x31: 'r',
    0x32: 'l', 0x33: 'l', 0x34: 'l', 0x35: 'v', 0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h', 0x58: 'q', 0x59: 'kh',
    0x5a: 'g', 0x5b: 'z', 0x5c: 'r', 0x5d: 'rh', 0x5e: 'f', 0x5f: 'y' };
  const VOWELS = { 0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ii', 0x09: 'u', 0x0a: 'uu', 0x0b: 'ri', 0x0d: 'e', 0x0e: 'e',
    0x0f: 'e', 0x10: 'ai', 0x11: 'o', 0x12: 'o', 0x13: 'o', 0x14: 'au' };
  const MATRAS = { 0x3e: 'aa', 0x3f: 'i', 0x40: 'ii', 0x41: 'u', 0x42: 'uu', 0x43: 'ri', 0x44: 'rii', 0x45: 'e', 0x46: 'e',
    0x47: 'e', 0x48: 'ai', 0x49: 'o', 0x4a: 'o', 0x4b: 'o', 0x4c: 'au', 0x57: 'au' };
  const isIndic = (code) => code >= 0x0900 && code <= 0x0d7f;

  function romanize(word) {
    const chars = [...String(word).normalize('NFD')];
    const syl = [];
    for (let i = 0; i < chars.length; i++) {
      const code = chars[i].codePointAt(0);
      if (!isIndic(code)) { syl.push({ c: chars[i], v: '', inh: false }); continue; }
      const off = code & 0x7f;
      if (off >= 0x15 && CONS[off]) {
        const nc = chars[i + 1] ? chars[i + 1].codePointAt(0) : 0;
        const next = isIndic(nc) ? nc & 0x7f : -1;
        if (MATRAS[next]) { syl.push({ c: CONS[off], v: MATRAS[next], inh: false }); i++; }
        else if (next === 0x4d) { syl.push({ c: CONS[off], v: '', inh: false }); i++; }
        else syl.push({ c: CONS[off], v: 'a', inh: true });
      } else if (off < 0x15 && VOWELS[off]) {
        syl.push({ c: '', v: VOWELS[off], inh: false });
      } else if (off >= 0x01 && off <= 0x03) {
        syl.push({ c: off === 0x03 ? 'h' : 'n', v: '', inh: false });
      }
    }
    // Hindi-style dropped vowel: कमला -> kamlaa, ममता -> mamtaa
    for (let i = 1; i < syl.length - 1; i++) {
      if (syl[i].inh && syl[i - 1].v && syl[i + 1].c && !syl[i + 1].inh && syl[i + 1].v) syl[i].v = '';
    }
    return syl.map((s) => s.c + s.v).join('');
  }

  // A rough sound key: spelling and script differences collapse to the same string.
  function phoneticKey(word) {
    return romanize(normalizeWord(word)).toLowerCase().replace(/[^a-z]/g, '')
      .replace(/ph/g, 'f').replace(/chh/g, 'c').replace(/ch/g, 'c').replace(/sh/g, 's').replace(/zh/g, 'l')
      .replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/x/g, 'ks')
      .replace(/([bcdgjklmnprstv])h/g, '$1')
      .replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u').replace(/aa/g, 'a').replace(/y$/, 'i')
      .replace(/c/g, 's').replace(/g/g, 'k').replace(/d/g, 't').replace(/b/g, 'p')
      .replace(/(.)\1+/g, '$1');
  }

  // ---------- names ----------
  function levenshtein(a, b) {
    if (a === b) return 0;
    const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = dp[0];
      dp[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const tmp = dp[j];
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return dp[b.length];
  }

  function buildNameIndex(members) {
    const exact = new Map();
    const all = [];
    const full = new Map(); // "sunita devi" -> id, so "Sunita Devi" and "Sab Devi" are read whole
    const ambiguous = new Map(); // "sunita" -> [ids] when two members share it
    for (const m of members) {
      // "Kamla Devi" is also reachable as "Kamla": speech arrives one word at a time.
      const names = [m.name, ...Object.values(m.names || {}), ...(m.aliases || [])].filter(Boolean).map((n) => cleanName(n) || n);
      for (const n of names) { const k = normalizeText(n); if (k.includes(' ')) full.set(k, m.id); }
      const words = names.flatMap((n) => normalizeWord(n).split(/\s+/)).filter((w) => w.length >= 2 && !FILLER_SET.has(w));
      const spellings = [...names, ...words];
      for (const alias of spellings) {
        const key = normalizeWord(alias || '');
        if (key && exact.has(key) && exact.get(key) !== m.id) {
          ambiguous.set(key, [...new Set([...(ambiguous.get(key) || [exact.get(key)]), m.id])]);
          all.push({ key, stem: stem(key), pkey: phoneticKey(key), id: m.id });
          continue;
        }
        if (!key || exact.has(key)) continue;
        exact.set(key, m.id);
        all.push({ key, stem: stem(key), pkey: phoneticKey(key), id: m.id });
      }
    }
    return { exact, all, full, ambiguous };
  }

  function matchName(token, index) {
    if (index.ambiguous.has(token)) return { ambiguous: index.ambiguous.get(token) };
    if (index.exact.has(token)) return { id: index.exact.get(token), fuzzy: false };
    // Name with an ending attached: मीनाला, মীনাকে, மீனாவுக்கு, మీనాకు, Meenaji.
    let best = null;
    for (const { stem: s, id } of index.all) {
      if (!token.startsWith(s) || (best && s.length <= best.len)) continue;
      const rest = token.slice(s.length);
      const ok = isLatin(s) ? s.length >= 4 && LATIN_SUFFIXES.has(rest) : s.length >= 3 && rest.length <= 6;
      if (ok) best = { id, len: s.length };
    }
    if (best) return { id: best.id, fuzzy: false };
    // Same name in another script, or with an ending: compare sounds.
    const pk = phoneticKey(token);
    if (pk.length >= 2) {
      let pbest = null;
      const same = [...new Set(index.all.filter((x) => x.pkey && x.pkey === pk).map((x) => x.id))];
      if (same.length > 1) return { ambiguous: same };
      if (same.length === 1) return { id: same[0], fuzzy: false };
      for (const { pkey, id } of index.all) {
        if (!pkey) continue;
        if (pkey.length >= 3 && pk.startsWith(pkey) && pk.length - pkey.length <= 5 && (!pbest || pkey.length > pbest.len)) pbest = { id, len: pkey.length };
      }
      if (pbest) return { id: pbest.id, fuzzy: false };
    }
    let near = null;
    // A near miss must at least start with the same sound: "Rekla" is Rekha, but "Sita" is not Geeta.
    for (const { key, pkey, id } of index.all) {
      if (key[0] !== token[0] && (!pkey || pkey[0] !== pk[0])) continue;
      if (token.length >= 4 && Math.abs(key.length - token.length) <= 1) {
        const d = levenshtein(token, key);
        if (d <= 1 && (!near || d < near.d)) near = { id, d };
      }
      if (pk.length >= 4 && pkey) {
        const d = levenshtein(pk, pkey);
        if (d <= (pk.length >= 6 ? 2 : 1) && (!near || d < near.d)) near = { id, d };
      }
    }
    return near ? { id: near.id, fuzzy: true } : null;
  }

  // ---------- numbers ----------
  function isNumberToken(tok) {
    return /^\d+(\.\d+)?$/.test(tok) || tok in UNITS_N || tok in MULT_N || tok in FRAC_N || tok in MOD_N;
  }

  // Reads a run of number tokens starting at i. Returns { value, next }.
  function readNumber(tokens, i) {
    let total = 0;
    let current = 0;
    let modifier = 0;
    let j = i;
    let consumed = false;
    let lastMult = 0;
    while (j < tokens.length && isNumberToken(tokens[j])) {
      const tok = tokens[j];
      if (tok in MOD_N) {
        modifier = MOD_N[tok];
      } else if (tok in MULT_N) {
        const m = MULT_N[tok];
        if (lastMult && m <= lastMult && current === 0 && total === 0) break;
        if (lastMult && m <= lastMult && consumed && /^\D/.test(tokens[j - 1]) && (tokens[j - 1] in MULT_N)) break;
        if (current === 0) { current = 1 + modifier; modifier = 0; } // "sava sau" = 125
        lastMult = m;
        if (m >= 1000) {
          total += current * m;
          current = 0;
        } else {
          current *= m;
        }
      } else {
        let v = /^\d/.test(tok) ? parseFloat(tok) : tok in FRAC_N ? FRAC_N[tok] : UNITS_N[tok];
        // "500 20" or "bees bees" are two separate amounts: a digit string never joins
        // the previous number, and a word joins only after a round hundred ("paanch sau pachaas").
        // ...but "2 hazaar 5 sau" is one amount: a smaller number right after "hazaar" or "sau" joins it.
        if (consumed && !(lastMult && v < lastMult) && (/^\d/.test(tok) || current % 100 !== 0)) break;
        lastMult = 0;
        if (modifier) {
          v += modifier;
          modifier = 0;
        }
        current += v;
      }
      consumed = true;
      j++;
    }
    const exact = total + current;
    return { value: Math.floor(exact + 1e-9), paise: Math.abs(exact - Math.round(exact)) > 1e-9, next: j }; // whole rupees: "2500.50" is 2500
  }

  // ---------- tokens ----------
  function classify(text, index) {
    const tokens = normalizeText(text).split(' ').filter(Boolean);
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const nextTok = tokens[i + 1];
      if (isNumberToken(tok)) {
        const { value, next } = readNumber(tokens, i);
        out.push({ kind: 'num', value, paise: readNumber(tokens, i).paise, raw: tokens.slice(i, next).join(' ') });
        i = next - 1;
        continue;
      }
      if (nextTok && index.full.has(tok + ' ' + nextTok)) {
        out.push({ kind: 'name', id: index.full.get(tok + ' ' + nextTok), fuzzy: false, raw: tok + ' ' + nextTok });
        i++;
        continue;
      }
      if (NOT_SET.has(tok) && nextTok && PRESENT_SET.has(nextTok)) { out.push({ kind: 'att', present: false, raw: tok + ' ' + nextTok }); i++; continue; }
      if (PRESENT_SET.has(tok) && nextTok && NOT_SET.has(nextTok)) { out.push({ kind: 'att', present: false, raw: tok + ' ' + nextTok }); i++; continue; }
      const kw = QUERY_SET.has(tok) ? null : matchKeyword(tok);
      if (WEAK_SET.has(tok)) out.push({ kind: 'weak', raw: tok });
      else if (MIX_SET.has(tok)) out.push({ kind: 'mix', raw: tok });
      else if (MINUS_SET.has(tok)) out.push({ kind: 'minus', raw: tok });
      else if (DATE_SET.has(tok)) out.push({ kind: 'date', raw: tok });
      else if (QUERY_SET.has(tok)) out.push({ kind: 'query', raw: tok });
      else if (EXCEPT_SET.has(tok)) out.push({ kind: 'except', raw: tok });
      else if (TOO_SET.has(tok)) out.push({ kind: 'too', raw: tok });
      else if (kw) out.push({ kind: 'kw', type: kw, raw: tok });
      else if (GAIR_SET.has(tok) && nextTok && PRESENT_SET.has(nextTok)) {
        out.push({ kind: 'att', present: false, raw: tok + ' ' + nextTok });
        i++;
      } else if (NOT_SET.has(tok) && nextTok && CAME_SET.has(nextTok)) {
        out.push({ kind: 'att', present: false, raw: tok + ' ' + nextTok }); // nahi aayi, didn't come
        i++;
      } else if (CAME_SET.has(tok) && nextTok && NOT_SET.has(nextTok)) {
        out.push({ kind: 'att', present: false, raw: tok + ' ' + nextTok }); // आली नाही (Marathi)
        i++;
      } else if (AA_SET.has(tok) && nextTok && GAYI_SET.has(nextTok)) {
        out.push({ kind: 'att', present: true, raw: tok + ' ' + nextTok }); // आ गई
        i++;
      } else if (AND_SET.has(tok)) {
        out.push({ kind: 'and', raw: tok });
      } else if (ABSENT_SET.has(tok)) {
        out.push({ kind: 'att', present: false, raw: tok });
      } else if (PRESENT_SET.has(tok) || CAME_SET.has(tok)) {
        out.push({ kind: 'att', present: true, raw: tok });
      } else if (ALL_SET.has(tok)) {
        out.push({ kind: 'all', raw: tok });
      } else if (NOT_SET.has(tok)) {
        out.push({ kind: 'not', raw: tok });
      } else if (!FILLER_SET.has(tok)) {
        const name = matchName(tok, index);
        if (name && name.ambiguous) out.push({ kind: 'ambiguous', ids: name.ambiguous, raw: tok });
        else if (name) out.push({ kind: 'name', id: name.id, fuzzy: name.fuzzy, raw: tok });
        else out.push({ kind: 'unknown', raw: tok });
      }
    }
    return out;
  }

  function detectCommand(text) {
    const t = normalizeText(text);
    if (t.split(' ').some((w) => NOT_SET.has(w))) return null; // "baithak band mat karo" is not a command
    for (const { cmd, phrases } of COMMANDS_N) {
      if (phrases.some((p) => p && t.includes(p))) return cmd;
    }
    return null;
  }

  // ---------- main ----------
  // members: [{ id, name, names, aliases }]
  // Returns { command, memberId (for 'balance'), entries, attendance, issues, fuzzy, unknown }
  function parse(text, members) {
    const result = { command: null, entries: [], attendance: [], issues: [], fuzzy: [], unknown: [], exclude: [] };
    if (!text || !String(text).trim()) {
      result.issues.push({ kind: 'empty' });
      return result;
    }
    const items = classify(text, buildNameIndex(members));
    // A question about one member, with no amount in it, is answered and nothing is recorded.
    // Checked before the commands, so "रेखा का हिसाब बताओ" is Rekha's balance, not the group summary.
    const named = items.find((x) => x.kind === 'name');
    if (named && items.some((x) => x.kind === 'query') && !items.some((x) => x.kind === 'num' || x.kind === 'att' || x.kind === 'all')) {
      result.command = 'balance';
      result.memberId = named.id;
      return result;
    }
    const hasAmount = items.some((x) => x.kind === 'num');
    const command = hasAmount ? null : detectCommand(text); // commands never carry an amount
    if (command) {
      result.command = command;
      return result;
    }
    // "aaj 30 tarikh", "san 2026": numbers next to date words are not amounts
    items.forEach((x, i) => { if (x.kind === 'date') for (const k of [i - 1, i + 1]) if (items[k] && items[k].kind === 'num') items[k].kind = 'skip'; });
    // "560 kist byaaj milake": one amount that includes the interest due
    const mixed = items.some((x) => x.kind === 'mix');
    if (mixed) items.forEach((x) => { if (x.kind === 'kw' && x.type === 'interest') x.kind = 'skip'; });
    if (items.some((x) => x.kind === 'minus')) { result.issues.push({ kind: 'negative' }); return result; }
    result.paise = items.some((x) => x.kind === 'num' && x.paise);
    // "loan 500 wapas", "loan chukaya": the loan is what is being repaid, not a new loan
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind !== 'kw' || items[i].type !== 'loan') continue;
      for (let j = i + 1; j < items.length && !['name', 'all', 'ambiguous'].includes(items[j].kind); j++) {
        if (items[j].kind === 'kw' && items[j].type === 'repay') { items[i].kind = 'skip'; break; }
        if (items[j].kind === 'kw') break;
      }
    }

    // Who the next amount belongs to: one member, several ("सुनीता और रेखा"), or 'ALL'.
    let targets = [];
    let used = false;
    let prevKind = null;
    let pendingNum = null;
    let pendingKw = null;
    let deferred = []; // "Sunita ka 100 aur Rekha ka 200 bachat": Sunita's 100 waits for the word "bachat"
    let curEmits = [];
    let prevEmits = [];
    let excluding = false;
    let sawAmbiguous = false;
    let asked = null;
    const one = () => (targets.length === 1 ? targets[0] : null);
    const setTargets = (list) => { if (curEmits.length) prevEmits = curEmits; curEmits = []; targets = list; };

    let correcting = false;
    const emit = (type, amount, raw) => {
      if (!(amount > 0)) { result.issues.push({ kind: 'no_amount', memberId: one(), type }); used = true; return; } // "Sunita 0 bachat"
      if (!targets.length) { if (!sawAmbiguous) result.issues.push({ kind: 'no_name', type, amount, raw }); }
      else for (const t of targets) result.entries.push(mixed && type === 'repay' ? { memberId: t, type, amount, withInterest: true } : { memberId: t, type, amount });
      for (const d of deferred.splice(0)) for (const t of d.targets) result.entries.push({ memberId: t, type, amount: d.num.value });
      curEmits.push({ type, amount });
      used = true;
    };
    const flushNumber = () => {
      if (pendingNum) {
        result.issues.push({ kind: 'no_type', memberId: one(), amount: pendingNum.value, raw: pendingNum.raw });
        pendingNum = null;
      }
    };

    for (const item of items) {
      switch (item.kind) {
        case 'name': {
          if (excluding) { result.exclude.push(item.id); break; }
          let waiting = false;
          if (pendingNum && pendingNum.beforeAnd && targets.length && !used) { deferred.push({ targets: targets.slice(), num: pendingNum }); pendingNum = null; waiting = true; }
          else flushNumber();
          pendingKw = null;
          if (!waiting && prevKind === 'and' && targets.length && !used && targets[0] !== 'ALL' && !targets.includes(item.id)) targets.push(item.id);
          else setTargets([item.id]);
          used = false;
          if (item.fuzzy) result.fuzzy.push({ memberId: item.id, heard: item.raw });
          break;
        }
        case 'ambiguous':
          flushNumber();
          pendingKw = null;
          setTargets([]);
          sawAmbiguous = true;
          result.issues.push({ kind: 'ambiguous', ids: item.ids, raw: item.raw });
          used = false;
          break;
        case 'all':
          flushNumber();
          pendingKw = null;
          excluding = false;
          setTargets(['ALL']);
          used = false;
          break;
        case 'except':
          // "Sunita ke alawa sab": the names said so far are the exceptions; "sab ... siway Sunita": the names after
          if (targets.length && targets[0] !== 'ALL' && !used) { result.exclude.push(...targets); setTargets([]); }
          else excluding = true;
          break;
        case 'too':
          if (targets.length && !used && prevEmits.length) for (const e of prevEmits) emit(e.type, e.amount);
          break;
        case 'query':
          if (targets.length && targets[0] !== 'ALL' && !asked) asked = targets[0];
          if (targets.length) used = true;
          break;
        case 'not':
          result.negated = true;
          if (curEmits.length) correcting = true; // a number after "nahi" may correct the entry
          break;
        case 'weak':
          if (pendingNum && !pendingKw && !pendingNum.beforeAnd) { emit('repay', pendingNum.value, pendingNum.raw); pendingNum = null; }
          break;
        case 'mix':
        case 'date':
        case 'minus':
          break;
        case 'skip':
          break;
        case 'num':
          if (correcting) { // "Sunita 100 bachat, nahi nahi 200": the last amount is replaced
            const last = curEmits[curEmits.length - 1];
            for (const e of result.entries) if (targets.includes(e.memberId) && e.type === last.type) e.amount = item.value;
            last.amount = item.value;
            correcting = false;
            result.negated = false;
            break;
          }
          if (pendingKw) {
            emit(pendingKw, item.value, item.raw);
            pendingKw = null;
          } else {
            flushNumber();
            pendingNum = item;
          }
          break;
        case 'and':
          // "500 और ब्याज 40": the 500 does not belong to ब्याज, so ask about it instead of guessing.
          if (pendingNum) pendingNum.beforeAnd = true;
          break;
        case 'kw':
          if (pendingNum && pendingNum.beforeAnd) {
            flushNumber();
            pendingKw = item.type;
          } else if (pendingNum) {
            emit(item.type, pendingNum.value, pendingNum.raw);
            pendingNum = null;
          } else {
            pendingKw = item.type;
          }
          break;
        case 'att':
          if (targets.length) for (const t of targets) result.attendance.push({ memberId: t, present: item.present });
          else result.issues.push({ kind: 'no_name', type: 'attendance', raw: item.raw });
          used = true;
          break;
        default:
          result.unknown.push(item.raw);
      }
      prevKind = item.kind;
    }
    flushNumber();
    for (const d of deferred) result.issues.push({ kind: 'no_type', memberId: d.targets.length === 1 ? d.targets[0] : null, amount: d.num.value, raw: d.num.raw });
    if (pendingKw) result.issues.push({ kind: 'no_amount', memberId: one(), type: pendingKw });
    // a member named last with nothing for them ("Sunita 100 bachat, Rekha") is asked about, not dropped
    if (targets.length === 1 && targets[0] !== 'ALL' && !used && !pendingKw && (result.entries.length || result.attendance.length)) {
      result.issues.push({ kind: 'name_unused', memberId: targets[0] });
    }
    if (asked && (result.entries.length || result.attendance.length)) result.issues.push({ kind: 'ask_alone', memberId: asked });
    // "Sunita 100 bachat nahi": a "not" the parser cannot place cancels the sentence instead of guessing
    if (result.negated && (result.entries.length || result.attendance.length)) {
      result.entries = [];
      result.attendance = [];
      result.issues.push({ kind: 'negated' });
    }
    return result;
  }

  // The first member named in a piece of speech (used by the microphone test).
  function findMember(text, members) {
    const hit = classify(text, buildNameIndex(members)).find((x) => x.kind === 'name');
    return hit ? { id: hit.id, fuzzy: hit.fuzzy } : null;
  }

  const api = { parse, findMember, normalizeText, normalizeWord, readNumber, levenshtein, romanize, phoneticKey, cleanName, KEYWORDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BaithakParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
