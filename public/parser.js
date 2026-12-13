// Baithak speech parser.
// Turns one spoken sentence from an SHG meeting into structured ledger entries.
// Understands Hindi, Marathi, Bengali, Tamil, Telugu, Kannada and English, in their own
// scripts or typed in Latin letters (Hinglish), and any mix of them.
// Works in the browser (window.BaithakParser) and in Node (require).
(function (root) {
  'use strict';

  // ---------- vocabulary ----------
  const KEYWORDS = {
    saving: [
      'bachat', 'bachaat', 'saving', 'savings', 'save', 'saved', 'deposit', 'deposited', 'deposits', 'jama', 'jamaa', 'sanchay', 'semippu', 'podupu',
      'बचत', 'जमा', 'সঞ্চয়', 'জমা', 'சேமிப்பு', 'పొదుపు', 'ಉಳಿತಾಯ', 'ಜಮಾ', 'ಬಚತ್', 'ಸೇವಿಂಗ್', 'ulitaaya', 'ulitaya',
    ],
    repay: [
      'kist', 'kisht', 'qist', 'kishth', 'installment', 'instalment', 'repayment', 'repaid', 'repay', 'wapas', 'vapas',
      'hapta', 'hafta', 'thavanai', 'vayida', 'vaayida', 'chukaya', 'chukaye', 'chukayi', 'chukai', 'chukana', 'lautaya',
      'lautaye', 'lautayi', 'lautana', 'lauta', 'lautai', 'returned', 'लौटा', 'लौटाये', 'लौटाएं', 'चुकाया', 'चुकाए', 'चुकाई', 'चुकाना', 'लौटाया', 'लौटाए', 'लौटाई', 'लौटाना',
      'किस्त', 'किश्त', 'वापस', 'वापसी', 'wapsi', 'vapsi', 'परत', 'திருப்பம்', 'हप्ता', 'हफ्ता', 'परतफेड', 'কিস্তি', 'ফেরত', 'தவணை', 'திருப்பி', 'వాయిదా', 'కిస్తీ', 'ಕಂತು', 'ಮರುಪಾವತಿ', 'ವಾಪಸ್', 'kantu',
    ],
    interest: [
      'byaj', 'byaaj', 'biyaj', 'biyaaj', 'interest', 'sood', 'sud', 'vyaj', 'vyaaj', 'vatti', 'vaddi',
      'ब्याज', 'सूद', 'बियाज', 'व्याज', 'সুদ', 'வட்டி', 'వడ్డీ', 'ಬಡ್ಡಿ', 'baddi',
    ],
    loan: [
      'loan', 'loans', 'lon', 'borrowed', 'borrow', 'borrows', 'karz', 'karj', 'karza', 'karja', 'rin', 'udhaar', 'udhar', 'kadan', 'appu', 'runam',
      'लोन', 'कर्ज', 'कर्जा', 'ऋण', 'उधार', 'ঋণ', 'লোন', 'ধার', 'கடன்', 'லோன்', 'అప్పు', 'రుణం', 'లోన్', 'ಸಾಲ', 'ಲೋನ್', 'saala',
    ],
    fine: [
      'jurmana', 'jurmaana', 'fine', 'penalty', 'dand', 'jarimana', 'abaradham',
      'जुर्माना', 'दंड', 'दण्ड', 'জরিমানা', 'அபராதம்', 'జరిమానా', 'ದಂಡ', 'ಜುಲ್ಮಾನೆ',
    ],
    // A member taking her own savings back out: "Sunita ne 500 nikale", "Sunita ki bachat 500 wapas".
    withdraw: [
      'nikala', 'nikale', 'nikali', 'nikaala', 'nikaale', 'nikaali', 'nikasi', 'nikaasi', 'withdraw', 'withdrew', 'withdrawal', 'withdrawn',
      'निकाला', 'निकाले', 'निकाली', 'निकासी', 'काढले', 'काढली', 'काढला', 'তুলল', 'তুলেছে', 'ఉపసంహరణ', 'ಹಿಂಪಡೆತ', 'ಹಿಂಪಡೆದರು', 'ಹಿಂಪಡೆದಳು', 'ಹಿಂಪಡೆದ',
    ],
  };
  // Repayment words that mean "given back": after "bachat" they mean the savings were paid out.
  // The app's own label for a withdrawal in each language ("बचत वापसी", "बचत परत", "சேமிப்பு திருப்பம்") must read back as one.
  const GIVE_BACK = ['wapas', 'vapas', 'returned', 'lautaya', 'lautaye', 'lautayi', 'lauta', 'लौटा', 'लौटाया', 'लौटाए', 'लौटाई', 'वापस', 'वापसी', 'wapsi', 'vapsi', 'परत', 'ফেরত', 'திருப்பி', 'திருப்பம்', 'ವಾಪಸ್'];
  const PRESENT = ['haazir', 'hazir', 'haajir', 'hajir', 'hajar', 'present', 'हाजिर', 'हाज़िर', 'हजर', 'উপস্থিত', 'এসেছে',
    'வந்தார்', 'வந்தாங்க', 'வந்தாள்', 'வந்தனர்', 'வந்தார்கள்', 'வந்திருக்கிறார்கள்', 'வருகை', 'వచ్చింది', 'వచ్చారు', 'హాజరు', 'ஆஜர்', 'ಹಾಜರು', 'ಹಾಜರ್', 'ಬಂದರು', 'ಬಂದಿದ್ದಾರೆ', 'ಬಂದಳು', 'ಬಂದಿದ್ದಳು'];
  const ABSENT = ['absent', 'gairhaazir', 'gairhazir', 'chutti', 'chhutti', 'leave', 'छुट्टी', 'छुट्टीवर', 'रजेवर', 'रजा', 'ছুটি', 'லீவு', 'విరామం', 'సెలవు',
    'गैरहाजिर', 'ग़ैरहाज़िर', 'गैरहजर', 'अनुपस्थित', 'অনুপস্থিত', 'আসেনি',
    'வரவில்லை', 'வரலை', 'రాలేదు', 'గైర్హాజరు', 'ಗೈರು', 'ಗೈರುಹಾಜರು', 'ಗೈರುಹಾಜರ್', 'ಬಂದಿಲ್ಲ', 'ಬರಲಿಲ್ಲ', 'ರಜೆ'];
  const NOT = ['nahi', 'nahin', 'nai', 'not', 'didn', 'didnt', 'don', 'dont', 'mat', 'नहीं', 'नही', 'नाही', 'मत', 'ಇಲ್ಲ', 'ಅಲ್ಲ'];
  // "sab haazir siway Sunita", "Sunita ke alawa sab": everyone except these members
  const EXCEPT = ['siway', 'siwaay', 'sivay', 'sivaay', 'siwa', 'alawa', 'alava', 'chhodkar', 'chodkar', 'except',
    'सिवाय', 'सिवा', 'अलावा', 'छोड़कर', 'छोडकर', 'सोडून', 'ছাড়া', 'தவிர', 'తప్ప', 'ಬಿಟ್ಟು', 'ಹೊರತು', 'ಹೊರತುಪಡಿಸಿ', 'ಹೊರತಾಗಿ'];
  // "Sunita 100 bachat, Rekha bhi": the same entry for another member
  const TOO = ['bhi', 'too', 'also', 'भी'];
  const CAME = ['aayi', 'aai', 'ayi', 'aayin', 'aaye', 'aaya', 'aali', 'came', 'come', 'आई', 'आयी', 'आईं', 'आए', 'आया', 'आली', 'आले'];
  const GAIR = ['gair', 'ghair', 'गैर', 'ग़ैर'];
  const AA = ['aa', 'a', 'आ']; // "आ गई" = has come
  const GAYI = ['gayi', 'gai', 'gaye', 'gaya', 'गई', 'गयी', 'गए', 'गया'];
  const AND = ['aur', 'or', 'and', 'aani', 'mattu', 'mariyu', 'marrum', 'और', 'आणि', 'আর', 'এবং', 'மற்றும்', 'మరియు', 'ಮತ್ತು'];
  const ALL = ['sab', 'sabhi', 'sabne', 'sabki', 'har', 'everyone', 'everybody', 'all', 'सब', 'सभी', 'सबने', 'सबकी', 'हर',
    'सगळ्यांनी', 'सर्वांनी', 'सगळे', 'सर्व', 'সবাই', 'সকলে', 'সবার', 'எல்லோரும்', 'எல்லாரும்', 'அனைவரும்',
    'எல்லோருக்கும்', 'அனைவருக்கும்', 'అందరూ', 'అందరు', 'అందరికీ', 'ಎಲ್ಲರೂ', 'ಎಲ್ಲರು', 'ಎಲ್ಲರಿಗೂ', 'ಎಲ್ಲರದು'];

  // "bhara" (paid) is a repayment only when nothing else says what the amount was: "Sunita 500 bhara"
  const WEAK_REPAY = ['bhara', 'bhari', 'bhare', 'bhar', 'भरा', 'भरी', 'भरे'];
  // "560 kist byaaj milake": one amount that includes the interest
  const MIX = ['milake', 'milakar', 'milaake', 'including', 'sahit', 'samet', 'मिलाके', 'मिलाकर', 'सहित', 'समेत'];
  const MINUS = ['minus', 'माइनस'];
  const DATE_WORDS = ['tarikh', 'tareekh', 'tarik', 'date', 'saal', 'year', 'san', 'तारीख', 'तारिख', 'साल', 'सन',
    // Months: "6 दिसंबर 2026" is a date, not two amounts. ("may", "mai" and "jan" are left out: they are everyday words too.)
    'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
    'feb', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec', 'janvari', 'farvari', 'aprail', 'julai', 'agast',
    'sitambar', 'aktubar', 'navambar', 'disambar',
    'जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'सितम्बर', 'अक्टूबर', 'अक्तूबर', 'नवंबर', 'नवम्बर',
    'दिसंबर', 'दिसम्बर', 'जानेवारी', 'फेब्रुवारी', 'एप्रिल', 'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर',
    'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
    'ஜனவரி', 'பிப்ரவரி', 'மார்ச்', 'ஏப்ரல்', 'ஜூன்', 'ஜூலை', 'ஆகஸ்ட்', 'செப்டம்பர்', 'அக்டோபர்', 'நவம்பர்', 'டிசம்பர்',
    'ಜನವರಿ', 'ಫೆಬ್ರವರಿ', 'ಮಾರ್ಚ್', 'ಏಪ್ರಿಲ್', 'ಜೂನ್', 'ಜುಲೈ', 'ಆಗಸ್ಟ್', 'ಸೆಪ್ಟೆಂಬರ್', 'ಅಕ್ಟೋಬರ್', 'ನವೆಂಬರ್', 'ಡಿಸೆಂಬರ್',
    'జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'జూన్', 'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్'];

  // Asking about one member: "रेखा का हिसाब बताओ", "Rekha's balance", "ரேகாவின் கணக்கு".
  const QUERY = ['hisaab', 'hisab', 'hisaabkitaab', 'balance', 'baaki', 'baki', 'kitna', 'kitni', 'kitne', 'account', 'owe', 'owes',
    'हिसाब', 'बैलेंस', 'बाकी', 'कितना', 'कितनी', 'कितने', 'हिशोब', 'हिशेब', 'शिल्लक', 'किती',
    'হিসাব', 'হিসেব', 'ব্যালেন্স', 'বাকি', 'কত', 'கணக்கு', 'கணக்கை', 'இருப்பு', 'பாக்கி', 'எவ்வளவு', 'பேலன்ஸ்',
    'లెక్క', 'లెక్కలు', 'నిల్వ', 'బాకీ', 'ఎంత', 'బ్యాలెన్స్', 'ಲೆಕ್ಕ', 'ಬಾಕಿ', 'ಎಷ್ಟು', 'ಬ್ಯಾಲೆನ್ಸ್', 'ಹೇಳಿ', 'ಹೇಳು',
    'batao', 'bolo', 'sunao', 'tell', 'बताओ', 'बोलो', 'सुनाओ', 'सांगा', 'বলো', 'சொல்லு', 'చెప్పు'];

  // "can" in a question about a loan: "Meena ko kitna loan de sakte hain?", "मीनाला किती कर्ज देऊ शकतो?",
  // "মীনাকে কত ঋণ দেওয়া যায়?", "மீனாவுக்கு எவ்வளவு கடன் கொடுக்கலாம்?", "మీనాకు ఎంత అప్పు ఇవ్వవచ్చు?"
  const CAN = ['sakte', 'sakti', 'sakta', 'sakenge', 'sakengi', 'skte', 'can', 'could', 'सकते', 'सकती', 'सकता', 'सकेंगे', 'सकेगी',
    'शकतो', 'शकते', 'शकता', 'शकतात', 'शकू', 'शकेल', 'পারি', 'পারব', 'পারবো', 'পারে', 'যায়', 'যাবে'];
  const CAN_ENDINGS = ['லாம்', 'முடியும்', 'వచ్చు', 'గలం', 'గలము', 'గలరు', 'ಬಹುದು'];
  // Words for borrowing that are not themselves the loan keyword.
  const LEND = ['lend', 'borrow', 'udhaar', 'udhar', 'उधार'];

  const COMMANDS = [
    { cmd: 'undo', phrases: ['pichla hatao', 'pichhla hatao', 'pichli entry hatao', 'galti', 'undo', 'remove last', 'पिछला हटाओ', 'पिछली एंट्री हटा',
      'पिछली हटाओ', 'आखिरी एंट्री हटा', 'गलती', 'ग़लती',
      'मागचे काढा', 'मागची नोंद काढा', 'चूक', 'আগেরটা মুছে', 'ভুল হয়েছে', 'கடைசியை நீக்கு', 'தவறு', 'చివరిది తీసేయి', 'తప్పు',
      'last wala hatao', 'pichla wala hatao', 'aakhri hatao', 'akhri hatao', 'galat ho gaya', 'पिछला वाला हटा', 'आखिरी हटा', 'आख़िरी हटा', 'गलत हो गया',
      'मागचे काढून', 'शेवटचे काढ', 'শেষেরটা মুছ', 'শেষটা মুছ', 'ভুল হয়ে গেছে', 'கடைசி பதிவை நீக்கு', 'தப்பு ஆயிடுச்சு', 'தப்பாயிடுச்சு', 'చివరిది తీసే', 'చివరి నమోదు తీసే'] },
    { cmd: 'summary', phrases: ['hisaab sunao', 'hisab sunao', 'hisaab batao', 'hisab batao', 'saaransh', 'summary', 'हिसाब सुनाओ',
      'हिसाब बताओ', 'हिसाब बोलो', 'सारांश', 'हिशोब सांगा',
      'हिशेब सांगा', 'হিসাব শোনাও', 'হিসাব বলো', 'கணக்கு சொல்', 'లెక్క చెప్పు',
      'हिसाब सुनाइए', 'हिसाब बताइए', 'হিসাব শোনান', 'হিসাব বলুন', 'கணக்கை சொல்', 'லெக்கை சொல்', 'లెక్క చెప్పండి', 'లెక్కలు చెప్పు'] },
    // "who is due today?": everyone's instalment and interest due at this meeting, said aloud
    { cmd: 'dues', phrases: ['kist baaki', 'kist baki', 'baaki kist', 'baki kist', 'kiski kist', 'kiska kist', 'overdue', 'who is due', 'dues today',
      'installments due', 'instalments due', 'किस्त बाकी', 'बाकी किस्त', 'किसकी किस्त', 'किसका किस्त', 'हप्ता बाकी', 'बाकी हप्ता', 'कोणाचा हप्ता',
      'कोणाचे हप्ते', 'কিস্তি বাকি', 'বাকি কিস্তি', 'কার কিস্তি', 'தவணை பாக்கி', 'யாருக்கு தவணை', 'நிலுவைத் தவணை', 'వాయిదా బాకీ', 'ఎవరి వాయిదా', 'బాకీ వాయిదా'] },
    { cmd: 'close', phrases: ['baithak band', 'baithak khatam', 'meeting band', 'close meeting', 'end meeting', 'बैठक बंद',
      'बैठक खत्म', 'बैठक ख़त्म', 'সভা শেষ', 'মিটিং শেষ', 'கூட்டம் முடி', 'సమావేశం ముగి', 'మీటింగ్ ముగి',
      // other everyday ways to say it, in each language
      'meeting khatam', 'meeting close', 'meeting khatm', 'मीटिंग बंद', 'मीटिंग खत्म', 'मीटिंग ख़त्म', 'बैठक समाप्त', 'बैठक संप', 'मीटिंग संप',
      'বৈঠক বন্ধ', 'বৈঠক শেষ', 'সভা বন্ধ', 'মিটিং বন্ধ', 'மீட்டிங் முடி', 'கூட்டத்தை முடி', 'మీటింగ్ అయిపో', 'సమావేశం అయిపో', 'సభ ముగి', 'ಸಭೆ ಮುಕ್ತಾಯ'] },
  ];

  // The group's own loans and grants, said with no member's name: "bank kist 5000", "CIF 30000 mila", "RF 15000 mila".
  // bank: the bank loan (SHG-bank linkage). cif: the Community Investment Fund loan from the village organisation.
  // rf: the revolving fund, a grant that is never repaid. Scripts with endings ("बँकेचा", "ব্যাংকের", "வங்கிக்கு") match by stem.
  const FUND_SOURCES = {
    bank: ['bank', 'banks', 'baink', 'बैंक', 'बेंक', 'बँक', 'ব্যাংক', 'ব্যাঙ্ক', 'வங்கி', 'பேங்க்', 'బ్యాంకు', 'బ్యాంక', 'బ్యాంక్', 'ಬ್ಯಾಂಕ್', 'ಬ್ಯಾಂಕು', 'ಬ್ಯಾಂಕಿ', 'ಬ್ಯಾಂಕ'],
    cif: ['cif', 'सीआईएफ', 'सीआइएफ', 'सीआयएफ', 'সিআইএফ', 'சிஐஎஃப்', 'సిఐఎఫ్', 'ಸಿಐಎಫ್'],
    rf: ['rf', 'revolving', 'आरएफ', 'रिवॉल्विंग', 'रिवाल्विंग', 'चक्रीय', 'परिक्रामी', 'फिरता', 'আরএফ', 'আবর্তনশীল', 'ঘূর্ণায়মান', 'சுழல்', 'ஆர்எஃப்', 'రివాల్వింగ్', 'ఆర్ఎఫ్', 'ಆರ್ಎಫ್', 'ರಿವಾಲ್ವಿಂಗ್', 'ಆವರ್ತ', 'ಸುತ್ತು'],
  };
  // "सी आई एफ", "r f": letters said one by one
  const FUND_SPELLED = { 'c i f': 'cif', 'सी आई एफ': 'cif', 'सी आइ एफ': 'cif', 'r f': 'rf', 'आर एफ': 'rf' };
  // Money that came to the group: "mila", "aaya", "received", "मिळाले", "পেয়েছি", "கிடைத்தது", "వచ్చింది"
  const RECEIVED = ['mila', 'mile', 'mili', 'milaa', 'milaa', 'aaya', 'aaye', 'aayi', 'aya', 'aye', 'received', 'got', 'get', 'sanctioned', 'credited', 'disbursed',
    'मिला', 'मिले', 'मिली', 'आया', 'आए', 'आये', 'आई', 'मिळाले', 'मिळाला', 'मिळाली', 'आले', 'आला', 'পেয়েছি', 'পেয়েছে', 'পেল', 'এসেছে', 'পাওয়া',
    'கிடைத்தது', 'கிடைச்சது', 'வந்தது', 'వచ్చింది', 'వచ్చాయి', 'అందింది', 'ಬಂತು', 'ಬಂದಿದೆ', 'ಸಿಕ್ಕಿತು', 'ಸಿಕ್ಕಿದೆ', 'ಮಂಜೂರಾಯಿತು'];
  const PAISE_SET = new Set(['paise', 'paisa', 'paisay', 'pase', 'पैसे', 'पैसा', 'পয়সা', 'பைசா', 'పైసలు', 'పైసా']);

  // Number words. UNITS add up, MULTIPLIERS scale, FRACTIONS stand alone, MODIFIERS change the next number.
  const UNITS = {
    // Hindi and Hinglish
    ek: 1, एक: 1, do: 2, दो: 2, teen: 3, tin: 3, तीन: 3, char: 4, chaar: 4, चार: 4, paanch: 5, panch: 5, पांच: 5,
    chhah: 6, chhe: 6, chah: 6, छह: 6, छः: 6, saat: 7, सात: 7, aath: 8, आठ: 8, nau: 9, नौ: 9, das: 10, dus: 10, दस: 10,
    gyarah: 11, ग्यारह: 11, barah: 12, baarah: 12, बारह: 12, pandrah: 15, पंद्रह: 15, bees: 20, bis: 20, बीस: 20,
    pachchees: 25, pachis: 25, पच्चीस: 25, tees: 30, तीस: 30, chalees: 40, chalis: 40, चालीस: 40,
    pachaas: 50, pachas: 50, पचास: 50, sath: 60, साठ: 60, sattar: 70, सत्तर: 70, assi: 80, अस्सी: 80, nabbe: 90, नब्बे: 90,
    // Every Hindi number from 13 to 99 is its own word ("solah sau" is 1,600, "pachpan sau" 5,500): a missing one
    // left only "sau", read as ₹100. Spellings that are also everyday words are left out ("tera" is "yours").
    terah: 13, तेरह: 13, chaudah: 14, choudah: 14, चौदह: 14, pandra: 15, पन्द्रह: 15, solah: 16, सोलह: 16,
    satrah: 17, sattrah: 17, सत्रह: 17, atharah: 18, athaarah: 18, अठारह: 18, unnis: 19, unnees: 19, unees: 19, उन्नीस: 19,
    ikkees: 21, ikkis: 21, ikis: 21, इक्कीस: 21, baees: 22, bais: 22, baais: 22, बाईस: 22, teis: 23, teyis: 23, तेईस: 23,
    chaubees: 24, chaubis: 24, choubis: 24, चौबीस: 24, pachchis: 25, pachees: 25, chhabbees: 26, chhabbis: 26, chabbis: 26,
    छब्बीस: 26, sattaees: 27, sattais: 27, सत्ताईस: 27, atthaees: 28, atthais: 28, athais: 28, अट्ठाईस: 28, untees: 29,
    untis: 29, उनतीस: 29, iktees: 31, iktis: 31, इकतीस: 31, battees: 32, battis: 32, बत्तीस: 32, taintees: 33, taintis: 33,
    tetis: 33, तैंतीस: 33, chauntees: 34, chauntis: 34, chontis: 34, चौंतीस: 34, paintees: 35, paintis: 35, pentis: 35,
    पैंतीस: 35, chhattees: 36, chhattis: 36, chattis: 36, छत्तीस: 36, saintees: 37, saintis: 37, sentis: 37, सैंतीस: 37,
    adtees: 38, adtis: 38, artis: 38, अड़तीस: 38, untaalees: 39, untalis: 39, उनतालीस: 39, chaalees: 40, chaalis: 40,
    iktaalees: 41, iktalis: 41, इकतालीस: 41, bayaalees: 42, bayalis: 42, byalis: 42, बयालीस: 42, taintaalees: 43,
    taintalis: 43, tetalis: 43, तैंतालीस: 43, chavaalees: 44, chavalis: 44, chawalis: 44, chauvalis: 44, चवालीस: 44,
    paintaalees: 45, paintalis: 45, pentalis: 45, पैंतालीस: 45, chhiyaalees: 46, chhiyalis: 46, chiyalis: 46, छियालीस: 46,
    saintaalees: 47, saintalis: 47, sentalis: 47, सैंतालीस: 47, adtaalees: 48, adtalis: 48, artalis: 48, अड़तालीस: 48,
    unchaas: 49, unchas: 49, उनचास: 49, ikyaavan: 51, ikyavan: 51, ekyavan: 51, इक्यावन: 51, baavan: 52, bavan: 52,
    बावन: 52, tirpan: 53, tirepan: 53, तिरपन: 53, chauvan: 54, chouvan: 54, chauwan: 54, चौवन: 54, pachpan: 55, पचपन: 55,
    chhappan: 56, chappan: 56, छप्पन: 56, sattaavan: 57, sattavan: 57, सत्तावन: 57, atthaavan: 58, atthavan: 58,
    athavan: 58, अट्ठावन: 58, unsath: 59, unsaath: 59, उनसठ: 59, iksath: 61, ikasath: 61, इकसठ: 61, baasath: 62,
    basath: 62, बासठ: 62, tirsath: 63, tiresath: 63, तिरसठ: 63, chaunsath: 64, chausath: 64, chonsath: 64, चौंसठ: 64,
    painsath: 65, pensath: 65, पैंसठ: 65, chhiyaasath: 66, chhiyasath: 66, chiyasath: 66, छियासठ: 66, sadsath: 67,
    sarsath: 67, सड़सठ: 67, adsath: 68, arsath: 68, अड़सठ: 68, unhattar: 69, उनहत्तर: 69, ikhattar: 71, ikahattar: 71,
    इकहत्तर: 71, bahattar: 72, बहत्तर: 72, tihattar: 73, तिहत्तर: 73, chauhattar: 74, chouhattar: 74, चौहत्तर: 74,
    pachhattar: 75, pachattar: 75, pachahattar: 75, पचहत्तर: 75, chhihattar: 76, chihattar: 76, छिहत्तर: 76,
    sathattar: 77, satattar: 77, सतहत्तर: 77, athhattar: 78, athattar: 78, अठहत्तर: 78, unaasi: 79, unasi: 79, unyasi: 79,
    उनासी: 79, ikyaasi: 81, ikyasi: 81, इक्यासी: 81, bayaasi: 82, bayasi: 82, बयासी: 82, tiraasi: 83, tirasi: 83,
    तिरासी: 83, chauraasi: 84, chaurasi: 84, चौरासी: 84, pachaasi: 85, pachasi: 85, पचासी: 85, chhiyaasi: 86,
    chhiyasi: 86, chiyasi: 86, छियासी: 86, sattaasi: 87, sattasi: 87, सत्तासी: 87, atthaasi: 88, atthasi: 88, athasi: 88,
    अट्ठासी: 88, navaasi: 89, navasi: 89, नवासी: 89, ikyaanbe: 91, ikyanbe: 91, ikyanve: 91, इक्यानबे: 91, इक्यानवे: 91,
    baanbe: 92, banbe: 92, baanve: 92, banve: 92, बानबे: 92, बानवे: 92, tiraanbe: 93, tiranbe: 93, tiranve: 93, तिरानबे: 93,
    तिरानवे: 93, chauraanbe: 94, chauranbe: 94, chauranve: 94, चौरानबे: 94, चौरानवे: 94, pachaanbe: 95, pachanbe: 95,
    pachanve: 95, पचानबे: 95, पचानवे: 95, chhiyaanbe: 96, chhiyanbe: 96, chhiyanve: 96, छियानबे: 96, छियानवे: 96,
    sattaanbe: 97, sattanbe: 97, sattanve: 97, सत्तानबे: 97, सत्तानवे: 97, atthaanbe: 98, athanbe: 98, atthanve: 98,
    अट्ठानबे: 98, अट्ठानवे: 98, ninyaanbe: 99, ninyanbe: 99, ninyanve: 99, निन्यानबे: 99, निन्यानवे: 99,
    // English
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, thirty: 30,
    forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, eleven: 11, twelve: 12, thirteen: 13,
    fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
    // Marathi
    दोन: 2, पाच: 5, सहा: 6, नऊ: 9, दहा: 10, वीस: 20, चाळीस: 40, पन्नास: 50, ऐंशी: 80, नव्वद: 90, शंभर: 100,
    अकरा: 11, चौदा: 14, पंधरा: 15, सोळा: 16, सतरा: 17, अठरा: 18, एकोणीस: 19, पंचवीस: 25,
    अकराशे: 1100, बाराशे: 1200, तेराशे: 1300, चौदाशे: 1400, पंधराशे: 1500, सोळाशे: 1600, सतराशे: 1700, अठराशे: 1800, एकोणीसशे: 1900,
    दोनशे: 200, तीनशे: 300, चारशे: 400, पाचशे: 500, सहाशे: 600, सातशे: 700, आठशे: 800, नऊशे: 900,
    // Bengali
    এক: 1, দুই: 2, তিন: 3, চার: 4, পাঁচ: 5, ছয়: 6, সাত: 7, আট: 8, দশ: 10, বিশ: 20, ত্রিশ: 30, চল্লিশ: 40, পঞ্চাশ: 50,
    ষাট: 60, সত্তর: 70, আশি: 80, নব্বই: 90, একশো: 100, একশ: 100, দুশো: 200, তিনশো: 300, চারশো: 400, পাঁচশো: 500,
    ছশো: 600, সাতশো: 700, আটশো: 800, নশো: 900, এগারো: 11, বারো: 12, তেরো: 13, চোদ্দ: 14, চৌদ্দ: 14, পনেরো: 15,
    ষোলো: 16, ষোল: 16, সতেরো: 17, আঠারো: 18, উনিশ: 19, কুড়ি: 20, পঁচিশ: 25,
    // Tamil
    ஒன்று: 1, இரண்டு: 2, மூன்று: 3, நான்கு: 4, ஐந்து: 5, ஆறு: 6, ஏழு: 7, எட்டு: 8, ஒன்பது: 9, பத்து: 10, இருபது: 20,
    முப்பது: 30, நாற்பது: 40, ஐம்பது: 50, அறுபது: 60, எழுபது: 70, எண்பது: 80, தொண்ணூறு: 90, நூறு: 100, இருநூறு: 200,
    முந்நூறு: 300, முன்னூறு: 300, நானூறு: 400, ஐநூறு: 500, ஐந்நூறு: 500, அறுநூறு: 600, எழுநூறு: 700, எண்ணூறு: 800, தொள்ளாயிரம்: 900,
    பதினொன்று: 11, பதினொரு: 11, பன்னிரண்டு: 12, பன்னிரெண்டு: 12, பதிமூன்று: 13, பதின்மூன்று: 13, பதினான்கு: 14, பதினைந்து: 15,
    பதினாறு: 16, பதினேழு: 17, பதினெட்டு: 18, பத்தொன்பது: 19,
    // joining forms, followed by the rest of the number: "இருபத்தி ஐந்து" (25), "ஐநூற்று ஐம்பது" (550)
    இருபத்தி: 20, இருபத்து: 20, முப்பத்தி: 30, முப்பத்து: 30, நாற்பத்தி: 40, நாற்பத்து: 40, ஐம்பத்தி: 50, ஐம்பத்து: 50,
    அறுபத்தி: 60, அறுபத்து: 60, எழுபத்தி: 70, எழுபத்து: 70, எண்பத்தி: 80, எண்பத்து: 80, தொண்ணூற்றி: 90, தொண்ணூற்று: 90,
    நூற்று: 100, இருநூற்று: 200, முன்னூற்று: 300, முந்நூற்று: 300, நானூற்று: 400, ஐநூற்று: 500, அறுநூற்று: 600,
    எழுநூற்று: 700, எண்ணூற்று: 800, தொள்ளாயிரத்து: 900,
    இரண்டாயிரம்: 2000, மூவாயிரம்: 3000, நாலாயிரம்: 4000, நான்காயிரம்: 4000, ஐயாயிரம்: 5000, ஆறாயிரம்: 6000,
    ஏழாயிரம்: 7000, எட்டாயிரம்: 8000, ஒன்பதாயிரம்: 9000, பத்தாயிரம்: 10000,
    // "இரண்டாயிரத்து ஐநூறு" (2,500): the joining form of the thousands
    இரண்டாயிரத்து: 2000, மூவாயிரத்து: 3000, நாலாயிரத்து: 4000, நான்காயிரத்து: 4000, ஐயாயிரத்து: 5000, ஆறாயிரத்து: 6000,
    ஏழாயிரத்து: 7000, எட்டாயிரத்து: 8000, ஒன்பதாயிரத்து: 9000, பத்தாயிரத்து: 10000,
    // Telugu
    // Hundreds written as one word, as Telugu keyboards and recognisers often give them: "ఐదువందలు" = 500
    రెండువందలు: 200, మూడువందలు: 300, నాలుగువందలు: 400, ఐదువందలు: 500, ఆరువందలు: 600, ఏడువందలు: 700, ఎనిమిదివందలు: 800, తొమ్మిదివందలు: 900,
    రెండువందల: 200, మూడువందల: 300, నాలుగువందల: 400, ఐదువందల: 500, ఆరువందల: 600, ఏడువందల: 700, ఎనిమిదివందల: 800, తొమ్మిదివందల: 900,
    ఒకటి: 1, రెండు: 2, మూడు: 3, నాలుగు: 4, ఐదు: 5, ఆరు: 6, ఏడు: 7, ఎనిమిది: 8, తొమ్మిది: 9, పది: 10, ఇరవై: 20,
    ముప్పై: 30, నలభై: 40, యాభై: 50, అరవై: 60, డెబ్బై: 70, ఎనభై: 80, తొంభై: 90, పదకొండు: 11, పన్నెండు: 12, పదమూడు: 13,
    పద్నాలుగు: 14, పదిహేను: 15, పదహారు: 16, పదిహేడు: 17, పద్దెనిమిది: 18, పందొమ్మిది: 19, నూట: 100,
    // Kannada
    ಒಂದು: 1, ಎರಡು: 2, ಮೂರು: 3, ನಾಲ್ಕು: 4, ಐದು: 5, ಆರು: 6, ಏಳು: 7, ಎಂಟು: 8, ಒಂಬತ್ತು: 9, ಹತ್ತು: 10, ಹನ್ನೊಂದು: 11, ಹನ್ನೆರಡು: 12,
    ಹದಿಮೂರು: 13, ಹದಿನಾಲ್ಕು: 14, ಹದಿನೈದು: 15, ಹದಿನಾರು: 16, ಹದಿನೇಳು: 17, ಹದಿನೆಂಟು: 18, ಹತ್ತೊಂಬತ್ತು: 19, ಇಪ್ಪತ್ತು: 20, ಇಪ್ಪತ್ತೈದು: 25,
    ಮೂವತ್ತು: 30, ನಲವತ್ತು: 40, ಐವತ್ತು: 50, ಅರವತ್ತು: 60, ಎಪ್ಪತ್ತು: 70, ಎಂಬತ್ತು: 80, ಎಂಭತ್ತು: 80, ತೊಂಬತ್ತು: 90, ಇನ್ನೂರು: 200, ಮುನ್ನೂರು: 300,
    ನಾನೂರು: 400, ಐನೂರು: 500, ಆರುನೂರು: 600, ಏಳುನೂರು: 700, ಎಂಟುನೂರು: 800, ಒಂಬೈನೂರು: 900, ಒಂಬತ್ತುನೂರು: 900,
    // joining forms, followed by the rest: "ನೂರ ಐವತ್ತು" (150), "ಐನೂರ ಐವತ್ತು" (550)
    ನೂರ: 100, ಇನ್ನೂರ: 200, ಮುನ್ನೂರ: 300, ನಾನೂರ: 400, ಐನೂರ: 500, ಆರುನೂರ: 600, ಏಳುನೂರ: 700, ಎಂಟುನೂರ: 800, ಒಂಬೈನೂರ: 900,
  };
  const MULTIPLIERS = {
    sau: 100, सौ: 100, hundred: 100, शे: 100, ನೂರು: 100, ಸಾವಿರ: 1000, ಸಾವಿರದ: 1000, ಲಕ್ಷ: 100000, ಕೋಟಿ: 10000000, শো: 100, শ: 100, వంద: 100, వందలు: 100, వందల: 100,
    hazaar: 1000, hazar: 1000, hajar: 1000, thousand: 1000, हजार: 1000, হাজার: 1000, ஆயிரம்: 1000, ஆயிரத்து: 1000,
    వెయ్యి: 1000, వేలు: 1000, వేల: 1000,
    lakh: 100000, लाख: 100000, লাখ: 100000, লক্ষ: 100000, லட்சம்: 100000, లక్ష: 100000, లక్షలు: 100000,
    crore: 10000000, karod: 10000000, करोड़: 10000000, करोड: 10000000, कोटी: 10000000, কোটি: 10000000, கோடி: 10000000, కోటి: 10000000,
  };
  const FRACTIONS = { dedh: 1.5, डेढ: 1.5, dhai: 2.5, dhaai: 2.5, ढाई: 2.5, दीड: 1.5, अडीच: 2.5, দেড়: 1.5, আড়াই: 2.5, ಒಂದೂವರೆ: 1.5, ಎರಡೂವರೆ: 2.5 };
  const MODIFIERS = { saade: 0.5, sade: 0.5, साढे: 0.5, साडे: 0.5, সাড়ে: 0.5, sawa: 0.25, sava: 0.25, savaa: 0.25, sawaa: 0.25, सवा: 0.25, सव्वा: 0.25,
    সোয়া: 0.25, paune: -0.25, पौने: -0.25, पावणे: -0.25, পৌনে: -0.25 };

  const FILLERS = [
    'aaj', 'abhi', 'par', 'today', 'now', 'आज', 'अभी', 'पर', 'तो', 'रुपया', 'हुआ', 'हुई',
    'mil', 'milega', 'milegi', 'milenge', 'मिल', 'मिलेगा', 'मिलेगी', 'मिलेंगे', // "loan mil sakta": never a fuzzy guess at Meena (मीना)
    // everyday words that sound like a member's name ("रहा" ~ Radha, "कल/कम/काम" ~ Kamla, "मना" ~ Meena, "রেখে" ~ Rekha)
    'raha', 'rahi', 'rahe', 'रहा', 'रही', 'रहे', 'रहो', 'राहा', 'kal', 'kam', 'kaam', 'कल', 'कम', 'काम', 'milna', 'मिलना', 'मना', 'माना',
    'কাল', 'রেখে', 'রেখো', 'রাখো',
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
    'ರೂಪಾಯಿ', 'ರೂ', 'ಅವರು', 'ಅವರಿಗೆ', 'ಅವರ', 'ಕೊಟ್ಟರು', 'ಕೊಟ್ಟಳು', 'ಕಟ್ಟಿದರು', 'ಕಟ್ಟಿದಳು', 'ಮಾಡಿದರು', 'ಮಾಡಿದಳು', 'ಪಡೆದರು',
    'ಪಡೆದಳು', 'ತೆಗೆದುಕೊಂಡರು', 'ಗೆ', 'ಕ್ಕೆ', 'ಇದೆ', 'ಆಗಿದೆ', 'ಜಿ', 'ದೇವಿ', 'ಇಂದು',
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
    let t = String(text || '').slice(0, 2000).replace(/[​-‍﻿]/g, ''); // a spoken sentence is never this long; a pasted page is cut
    t = t.replace(INDIC_DIGITS, (d) => String((d.charCodeAt(0) & 0x7f) - 0x66));
    t = t.replace(/(\d),(?=\d)/g, '$1'); // 1,200 -> 1200
    // "5.000", "12.500", "1.50.000": some speech engines group thousands with dots. A dot followed by exactly
    // three digits, or used as an Indian group separator, is a separator here (no SHG amount has paise
    // written to three places), so it reads ₹5,000 and not ₹5.
    t = t.replace(/(^|[^\d.])(\d{1,3}(?:\.\d{2})*\.\d{3})(?![\d.])/g, (all, pre, num) => pre + num.replace(/\./g, ''));
    if (t.includes('-')) t = t.replace(/\b(\d{1,12})\s*-\s*\1\b/g, '$1'); // "100-100" (100 each) -> 100
    t = t.replace(/(\d+(?:\.\d+)?)k\b/gi, (m, n) => String(Math.round(parseFloat(n) * 1000))); // "2k" = 2000, "1.5k" = 1500
    t = t.replace(/₹\s*/g, ' ').replace(/(\d)(rs|रु)\b/gi, '$1 ');
    t = t.replace(/(^|\s)[-−]\s*(?=\d)/g, '$1 minus '); // "-100" is a negative amount, not 100
    t = t.replace(/(\d)\.(\d)/g, '$1\u0001$2'); // keep decimal points
    t = t.replace(/[.,!?।॥;:"'“”‘’()\-–—/]/g, ' ');
    t = t.replace(/\u0001/g, '.');
    t = t.replace(/(\d)([^\d\s.])/g, '$1 $2').replace(/([^\d\s.])(\d)/g, '$1 $2'); // 100बचत -> 100 बचत
    return normalizeWord(t).split(/\s+/).filter(Boolean).map((w) => misheard()[w] || w).join(' ');
  }

  // How speech-to-text commonly misspells the money words and numbers (long or short vowels, a dropped
  // nukta or conjunct). Only spellings that cannot be another everyday word; measured with eval/speech.py.
  const MISHEARD = {
    किस्ट: 'किस्त', पंदरा: 'पंद्रह', धाई: 'ढाई', डेड़: 'डेढ', जामा: 'जमा', रुपे: 'रुपये', लोटा: 'लौटा', लोटाया: 'लौटाया', लोटाए: 'लौटाए', lota: 'lauta',
    हपता: 'हप्ता', करज: 'कर्ज', पाच्छे: 'पाचशे', अडेच: 'अडीच', आनी: 'आणि', बचक: 'बचत',
    এক্শো: 'একশো', এক্ষো: 'একশো', পাচ্শো: 'পাঁচশো', পাচশো: 'পাঁচশো', সন্চয়: 'সঞ্চয়', শুদ: 'সুদ', রিন: 'ঋণ', জুডিমানা: 'জরিমানা', দোশ: 'দশ',
    ஐனோரு: 'ஐநூறு', ஐனுவுறு: 'ஐநூறு', நூரு: 'நூறு', நோறு: 'நூறு', இருனோறு: 'இருநூறு', தவனை: 'தவணை', தவனே: 'தவணை',
    இரண்டாயிருத்து: 'இரண்டாயிரத்து', கடம்: 'கடன்',
    వందా: 'వంద', వేలా: 'వేల', వడ్డి: 'వడ్డీ', వాయదా: 'వాయిదా', వాఇదా: 'వాయిదా', వాఈదా: 'వాయిదా', వియి: 'వెయ్యి', అయిదు: 'ఐదు', ఆఈదు: 'ఐదు', అరవే: 'అరవై',
    ಸಾಲಾ: 'ಸಾಲ', ಉಲಿತಾಯ: 'ಉಳಿತಾಯ', ಉಲಿತಾಯಾ: 'ಉಳಿತಾಯ', ಉಳಿತಾಯಾ: 'ಉಳಿತಾಯ', ಒಂದುವರೆ: 'ಒಂದೂವರೆ', ಆಯನೂರು: 'ಐನೂರು', ಅರ್ವತು: 'ಅರವತ್ತು',
    ಆಯವತು: 'ಐವತ್ತು', ರೂಪಾಯ: 'ರೂಪಾಯಿ', ಎರಡುಸಾವಿರ: 'ಎರಡು ಸಾವಿರ',
  };
  let misheardN = null;
  const misheard = () => misheardN || (misheardN = Object.fromEntries(Object.entries(MISHEARD).map(([k, v]) => [normalizeWord(k), normalizeWord(v)])));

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
  // Words that are never a member's name, though no member is called by them: pronouns, the way women
  // are addressed (akka, bhabhi, amma), and time words. Kept out of the "unknown name" list, so tapping a
  // member after "Akka 500 bachat" or "Maine 500 jama kiye" does not teach Baithak that "akka" is her name.
  // A member who really is called by one of them is still found: these are only used when no name matched.
  const UPI_SET = toSet(['upi', 'online', 'gpay', 'googlepay', 'phonepe', 'paytm', 'bhim', 'यूपीआई', 'यूपीआय', 'ऑनलाइन', 'ऑनलाईन',
    'ইউপিআই', 'অনলাইন', 'யுபிஐ', 'ஆன்லைன்', 'యూపీఐ', 'ఆన్‌లైన్', 'ಯುಪಿಐ', 'ಆನ್‌ಲೈನ್']);
  // "100 bachat cash", "nakad diye": paid in cash. Only used to see that a UPI sentence also has cash in it.
  const CASH_SET = toSet(['cash', 'nakad', 'nakd', 'nagad', 'nagd', 'naqad', 'नकद', 'नक़द', 'नगद', 'कैश', 'कॅश', 'रोख', 'रोकड',
    'নগদ', 'ক্যাশ', 'ரொக்கம்', 'ரொக்கமாக', 'கேஷ்', 'నగదు', 'క్యాష్', 'ನಗದು', 'ಕ್ಯಾಶ್']);
  const NOT_NAMES_SET = toSet([
    'maine', 'mainne', 'meine', 'humne', 'hamne', 'usne', 'unhone', 'unhonne', 'inhone', 'isne', 'aapne', 'apne', 'tumne',
    'main', 'mai', 'hum', 'ham', 'woh', 'wo', 'vo', 'voh', 'yeh', 'ye', 'yah', 'uska', 'uski', 'unka', 'unki', 'iska', 'iski',
    'inka', 'inki', 'mera', 'meri', 'hamara', 'hamari', 'apna', 'apni', 'khud', 'koi', 'kisi', 'kisne', 'kaun', 'log', 'logon', 'logo',
    'bhabhi', 'bhabi', 'bhabhiji', 'behen', 'bahen', 'behenji', 'bahenji', 'amma', 'ammi', 'ammaji', 'maa', 'mummy', 'mausi',
    'chachi', 'kaki', 'kaaki', 'tai', 'taiji', 'bua', 'buaji', 'nani', 'dadi', 'saas', 'sasu', 'bahu', 'beti', 'mataji',
    'madam', 'maam', 'mam', 'sister', 'aunty', 'auntie', 'aunti', 'aai', 'aaji', 'maushi', 'kaku', 'vahini', 'akka', 'akkaa',
    'boudi', 'bou', 'mashi', 'kakima', 'anni', 'athai', 'chithi', 'paati', 'vadina', 'pinni', 'atta', 'ammamma',
    'kal', 'parso', 'parson', 'phir', 'fir', 'pehle', 'pahle', 'baad', 'tab', 'ab', 'roz', 'hafte', 'mahine', 'pichhle', 'pichle',
    'agle', 'last', 'next', 'yesterday', 'tomorrow', 'again', 'member', 'members', 'sadasya', 'group', 'samuh', 'leader', 'sachiv',
    'मैंने', 'हमने', 'उसने', 'उन्होंने', 'इसने', 'आपने', 'मैं', 'हम', 'वह', 'वो', 'यह', 'ये', 'उसका', 'उसकी', 'उनका', 'उनकी',
    'मेरा', 'मेरी', 'अपना', 'अपनी', 'कोई', 'किसी', 'किसने', 'कौन', 'भाभी', 'बहन', 'बहनजी', 'अम्मा', 'अम्मी', 'माँ', 'मम्मी',
    'मौसी', 'चाची', 'काकी', 'बुआ', 'नानी', 'दादी', 'सास', 'बहू', 'बेटी', 'मैडम', 'आंटी', 'आई', 'आजी', 'मावशी', 'काकू',
    'वहिनी', 'अक्का', 'कल', 'परसों', 'फिर', 'पहले', 'बाद', 'तब', 'अब', 'पिछले', 'अगले', 'सदस्य', 'समूह',
    'আমি', 'সে', 'তিনি', 'বৌদি', 'মাসি', 'কাকিমা', 'মা', 'দিদি', 'অক্কা', 'நான்', 'அவர்', 'அவங்க', 'அக்கா', 'அம்மா', 'அண்ணி',
    'அத்தை', 'சித்தி', 'பாட்டி', 'నేను', 'ఆమె', 'ఆవిడ', 'అక్క', 'అమ్మ', 'వదిన', 'పిన్ని', 'అత్త',
    'ನಾನು', 'ಅವಳು', 'ಅಕ್ಕ', 'ಅಮ್ಮ', 'ಅತ್ತಿಗೆ', 'ಚಿಕ್ಕಮ್ಮ', 'ದೊಡ್ಡಮ್ಮ', 'ನಿನ್ನೆ', 'ನಾಳೆ', 'ಮತ್ತೆ', 'ಮೊದಲು', 'ಸದಸ್ಯರು', 'ಗುಂಪು',
  ]);
  const QUERY_SET = toSet(QUERY);
  const CAN_SET = toSet(CAN);
  const LEND_SET = toSet(LEND);
  const EXCEPT_SET = toSet(EXCEPT);
  const WEAK_SET = toSet(WEAK_REPAY);
  const MIX_SET = toSet(MIX);
  const MINUS_SET = toSet(MINUS);
  const DATE_SET = toSet(DATE_WORDS);
  const TOO_SET = toSet(TOO);
  const GIVE_BACK_SET = toSet(GIVE_BACK);
  const RECEIVED_SET = toSet(RECEIVED);
  const FUND_LOOKUP = new Map();
  const FUND_STEMS = [];
  for (const [source, words] of Object.entries(FUND_SOURCES)) {
    for (const w of words) {
      const n = normalizeWord(w);
      FUND_LOOKUP.set(n, source);
      if (!isLatin(n) && stem(n).length >= 2) FUND_STEMS.push({ s: stem(n), source });
    }
  }
  const fundSource = (tok) => {
    if (FUND_LOOKUP.has(tok)) return FUND_LOOKUP.get(tok);
    if (isLatin(tok)) return null;
    for (const { s, source } of FUND_STEMS) if (tok.startsWith(s) && tok.length - s.length <= 5) return source;
    return null;
  };
  const normMap = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [normalizeWord(k), v]));
  // More spellings, kept apart from the tables above. A missed spelling silently drops the half
  // ("saadhe teen sau" was read as ₹300), so every common Latin spelling is here.
  Object.assign(FRACTIONS, { dedth: 1.5, adhai: 2.5, adhaai: 2.5, अढ़ाई: 2.5, अढाई: 2.5,
    ஒன்றரை: 1.5, இரண்டரை: 2.5, ఒకటిన్నర: 1.5, రెండున్నర: 2.5 });
  Object.assign(MODIFIERS, { saadhe: 0.5, sadhe: 0.5, saadey: 0.5, sadhey: 0.5, saadhey: 0.5, saarhe: 0.5, sarhe: 0.5,
    savva: 0.25, sawwa: 0.25, pone: -0.25, paone: -0.25 });
  // Hundreds said as one word with the fraction inside: "दीडशे" (150), "আড়াইশো" (250), "వెయ్యిన్నర" (1500).
  Object.assign(UNITS, { दीडशे: 150, अडीचशे: 250, साडेतीनशे: 350, साडेचारशे: 450, साडेपाचशे: 550, साडेसहाशे: 650, साडेसातशे: 750, साडेआठशे: 850, साडेनऊशे: 950,
    দেড়শো: 150, দেড়শ: 150, আড়াইশো: 250, আড়াইশ: 250, వెయ్యిన్నర: 1500 });
  const UNITS_N = normMap(UNITS);
  const MULT_N = normMap(MULTIPLIERS);
  const FRAC_N = normMap(FRACTIONS);
  const MOD_N = normMap(MODIFIERS);
  const FUND_SPELLED_N = new Map(Object.entries(FUND_SPELLED).map(([k, v]) => [normalizeText(k), v]));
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

  // The consonants of a name in Latin letters ("Saumya", "Soumy", "Somi", "सौम्या" are all "sm"): used only
  // to decide when two members' names sound too alike to choose between without asking.
  const outline = (w) => romanize(String(w)).toLowerCase().replace(/[^a-z]/g, '').replace(/[aeiouyhw]/g, '').replace(/(.)\1+/g, '$1');

  function buildNameIndex(members) {
    const exact = new Map();
    const all = [];
    const full = new Map(); // "sunita devi" -> id, so "Sunita Devi" and "Sab Devi" are read whole
    const ambiguous = new Map(); // "sunita" -> [ids] when two members share it
    const fullShared = new Set(); // two members with the same full name: read word by word, so it is asked
    const first = new Set(); // "key|id": the word a member is called by (the first word of a name or spelling)
    for (const m of members) {
      // "Kamla Devi" is also reachable as "Kamla": speech arrives one word at a time.
      const names = [m.name, ...Object.values(m.names || {}), ...(m.aliases || [])].filter(Boolean).map((n) => cleanName(n) || n);
      for (const n of names) {
        const k = normalizeText(n);
        if (!k.includes(' ')) continue;
        if (full.has(k) && full.get(k) !== m.id) fullShared.add(k);
        else full.set(k, m.id);
      }
      for (const n of names) { const w = normalizeWord(n).split(/\s+/).filter(Boolean)[0]; if (w) first.add(w + '|' + m.id); }
      const words = names.flatMap((n) => normalizeWord(n).split(/\s+/)).filter((w) => w.length >= 2 && !FILLER_SET.has(w));
      const spellings = [...names, ...words];
      for (const alias of spellings) {
        const key = normalizeWord(alias || '');
        if (key && exact.has(key) && exact.get(key) !== m.id) {
          ambiguous.set(key, [...new Set([...(ambiguous.get(key) || [exact.get(key)]), m.id])]);
          all.push({ key, stem: stem(key), pkey: phoneticKey(key), skel: outline(key), rlen: romanize(key).length, id: m.id });
          continue;
        }
        if (!key || exact.has(key)) continue;
        exact.set(key, m.id);
        all.push({ key, stem: stem(key), pkey: phoneticKey(key), skel: outline(key), rlen: romanize(key).length, id: m.id });
      }
    }
    for (const k of fullShared) full.delete(k);
    return { exact, all, full, ambiguous, first };
  }

  function matchName(token, index) {
    const hit = matchNameRaw(token, index);
    if (!hit || !hit.id || !hit.key || index.first.has(hit.key + '|' + hit.id)) return hit && { ...hit, key: undefined };
    // Matched through a later word of one member's name ("Saumya" in "Somi Ka Lover Saumya"), and another
    // member is called by a name that sounds the same ("Soumy"): spoken, the two are one, and the spelling
    // speech happens to return must not decide who gets the money. Asked about instead.
    const sk = outline(token);
    const len = romanize(token).length;
    const others = sk.length >= 2 ? [...new Set(index.all.filter((x) => x.id !== hit.id && x.skel === sk && Math.abs(x.rlen - len) <= 2
      && index.first.has(x.key + '|' + x.id)).map((x) => x.id))] : [];
    return others.length ? { ambiguous: [hit.id, ...others] } : { id: hit.id, fuzzy: hit.fuzzy };
  }

  function matchNameRaw(token, index) {
    if (index.ambiguous.has(token)) return { ambiguous: index.ambiguous.get(token) };
    if (index.exact.has(token)) return { id: index.exact.get(token), fuzzy: false, key: token };
    // Name with an ending attached: मीनाला, মীনাকে, மீனாவுக்கு, మీనాకు, Meenaji.
    let best = null;
    for (const { stem: s, id, key } of index.all) {
      if (!token.startsWith(s) || (best && s.length <= best.len)) continue;
      const rest = token.slice(s.length);
      const ok = isLatin(s) ? s.length >= 4 && LATIN_SUFFIXES.has(rest) : s.length >= 3 && rest.length <= 6;
      if (ok) best = { id, len: s.length, key };
    }
    if (best) return { id: best.id, fuzzy: false, key: best.key };
    // Same name in another script, or with an ending: compare sounds.
    const pk = phoneticKey(token);
    if (pk.length >= 2) {
      let pbest = null;
      const same = index.all.filter((x) => x.pkey && x.pkey === pk);
      const ids = [...new Set(same.map((x) => x.id))];
      if (ids.length > 1) return { ambiguous: ids };
      if (ids.length === 1) return { id: ids[0], fuzzy: false, key: (same.find((x) => index.first.has(x.key + '|' + x.id)) || same[0]).key };
      for (const { pkey, id, key } of index.all) {
        if (!pkey) continue;
        if (pkey.length >= 3 && pk.startsWith(pkey) && pk.length - pkey.length <= 5 && (!pbest || pkey.length > pbest.len)) pbest = { id, len: pkey.length, key };
      }
      if (pbest) return { id: pbest.id, fuzzy: false, key: pbest.key };
    }
    // A near miss must at least start with the same sound: "Rekla" is Rekha, but "Sita" is not Geeta.
    // Each member's closest spelling is kept; how much of the start of the word it shares breaks a tie.
    const lead = (a, b) => { let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n++; return n; };
    const nearest = new Map(); // id -> { d, lead, key }
    const offer = (id, d, key, l) => {
      const cur = nearest.get(id);
      if (!cur || d < cur.d || (d === cur.d && l > cur.lead)) nearest.set(id, { d, lead: l, key });
    };
    for (const { key, pkey, id } of index.all) {
      if (key[0] !== token[0] && (!pkey || pkey[0] !== pk[0])) continue;
      const l = Math.max(lead(token, key), pkey ? lead(pk, pkey) : 0);
      if (token.length >= 4 && Math.abs(key.length - token.length) <= 1) {
        const d = levenshtein(token, key);
        if (d <= 1) offer(id, d, key, l);
      }
      if (pk.length >= 4 && pkey) {
        const d = levenshtein(pk, pkey);
        if (d <= (pk.length >= 6 ? 2 : 1)) offer(id, d, key, l);
      }
    }
    if (!nearest.size) return null;
    // "Savita" is as far from Sunita as from Savitri, but shares "savit" with Savitri: hers. When two members
    // are just as near and neither shares clearly more of the start, it is asked about, never guessed.
    const ranked = [...nearest.entries()].map(([id, x]) => ({ id, ...x })).sort((a, b) => a.d - b.d || b.lead - a.lead);
    const top = ranked[0];
    const rivals = ranked.filter((x) => x.id !== top.id && x.d === top.d && x.lead > top.lead - 2);
    if (rivals.length) return { ambiguous: [top.id, ...rivals.map((x) => x.id)] };
    return { id: top.id, fuzzy: true, key: top.key };
  }

  // ---------- numbers ----------
  function isNumberToken(tok) {
    return /^\d+(\.\d+)?$/.test(tok) || tok in UNITS_N || tok in MULT_N || tok in FRAC_N || tok in MOD_N;
  }

  // Reads a run of number tokens starting at i. Returns { value, next }.
  // Indian English says prices digit-group by digit-group: "one fifty" is 150, "two twenty five" is 225.
  // Only English words, only a lone ones word straight before a tens or teens word.
  const EN_ONES = new Set(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']);
  const EN_TENS = new Set(['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
    'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']);
  function readNumber(tokens, i) {
    let total = 0;
    let current = 0;
    let modifier = 0;
    let j = i;
    let consumed = false;
    let lastMult = 0;
    const usedMult = new Set(); // "paanch sau paanch sau" is one amount said twice, not 50,500
    // "five hundred and twenty": an English "and" after a hundred or thousand word, before a smaller
    // number word, is inside one amount (520), not between two. "do sau aur teen sau" stays two.
    // Only English "and": in a meeting "paanch sau aur bees byaaj" is a 500 kist and 20 interest far more
    // often than ₹520 interest, so "aur" and the other Indian "and" words never join; the 500 is asked about.
    const andJoins = (k) => {
      if (tokens[k] !== 'and' || !lastMult || !(tokens[k - 1] in MULT_N)) return false;
      let n = k + 1;
      if (n >= tokens.length || /^\d/.test(tokens[n]) || !isNumberToken(tokens[n])) return false;
      for (; n < tokens.length && isNumberToken(tokens[n]); n++) if (tokens[n] in MULT_N && MULT_N[tokens[n]] >= lastMult) return false;
      return true;
    };
    while (j < tokens.length && (isNumberToken(tokens[j]) || (consumed && andJoins(j)))) {
      if (!isNumberToken(tokens[j])) { j++; continue; }
      const tok = tokens[j];
      if (tok in MOD_N) {
        modifier = MOD_N[tok];
      } else if (tok in MULT_N) {
        const m = MULT_N[tok];
        if (m >= 100 && usedMult.has(m)) break;
        usedMult.add(m);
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
        if (j === i + 1 && current >= 1 && current <= 9 && total === 0 && !lastMult && EN_ONES.has(tokens[i]) && EN_TENS.has(tok)) {
          current = current * 100 + v; // "one fifty" = 150
          consumed = true;
          j++;
          continue;
        }
        // "twenty five", "ఇరవై ఐదు", "இருபத்தி ஐந்து": a ones word right after a tens word is one number (25).
        const prevTok = tokens[j - 1];
        const tensThenOnes = consumed && !/^\d/.test(tok) && !/^\d/.test(prevTok) && !(prevTok in MULT_N) && !(prevTok in FRAC_N)
          && current % 10 === 0 && current % 100 >= 20 && v >= 1 && v <= 9 && Number.isInteger(v);
        const afterAnd = AND_SET.has(prevTok); // "sau aur bees": joined by andJoins above
        // "500 20" or "bees bees" are two separate amounts: a digit string never joins
        // the previous number, and a word joins only after a round hundred ("paanch sau pachaas").
        // ...but "2 hazaar 5 sau" is one amount: a smaller number right after "hazaar" or "sau" joins it.
        if (consumed && !tensThenOnes && !afterAnd && !(lastMult && v < lastMult) && (/^\d/.test(tok) || current % 100 !== 0)) break;
        // "ek hazaar ek hazaar": the second "ek" starts the same amount again.
        const after = tokens[j + 1];
        if (consumed && after in MULT_N && MULT_N[after] >= 100 && usedMult.has(MULT_N[after])) break;
        lastMult = 0;
        if (modifier) {
          // "saade teen" is 3.5, but "সাড়ে তিনশো" (one word for 300) is 350: the half is of the word's own place.
          v += modifier * (v >= 1000 ? 1000 : v >= 100 ? 100 : 1);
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
  // A word nothing else understood, matched by its sound to a money word or a number word. Speech engines
  // often write Tamil, Telugu or Bengali in the wrong script ("तवणे" for தவணை) or a little off ("সন্চয়"
  // for সঞ্চয়). Only a match that means one thing; number words only on the exact sound, money words also
  // one sound off when long. Never a member's name: names are tried first.
  let soundN = null;
  // "आयिरम" (Tamil ஆயிரம் in Devanagari) ends in a vowel the Tamil spelling does not: a final "a" is left out.
  // Tamil ஐ at the end is often written "e" ("तवणे" for தவணை).
  const soundKey = (w) => phoneticKey(w).replace(/a$/, '').replace(/ai$/, 'e');
  function soundTables() {
    if (soundN) return soundN;
    const exact = new Map(); // sound -> [{ meaning, word, script }]
    const add = (word, meaning) => {
      const k = soundKey(word);
      if (k.length < 3) return;
      if (!exact.has(k)) exact.set(k, []);
      exact.get(k).push({ meaning, word: normalizeWord(word), script: ENGLISH_MONEY.has(word) ? 'english' : scriptOf(word) });
    };
    for (const [type, words] of Object.entries(KEYWORDS)) for (const w of words) add(w, 'kw:' + type);
    for (const [w, v] of Object.entries(UNITS)) add(w, 'n:' + v);
    for (const [w, v] of Object.entries(MULTIPLIERS)) add(w, 'm:' + v);
    for (const [w, v] of Object.entries(FRACTIONS)) add(w, 'n:' + v);
    // Rupee words are in the list too, so "ருபாய்" is not taken for the English "repay"
    for (const w of ['rupaye', 'rupees', 'रुपये', 'रुपया', 'টাকা', 'ரூபாய்', 'రూపాయలు', 'రూపాయి', 'ರೂಪಾಯಿ']) add(w, 'rupee');
    const kws = [...exact.entries()].filter(([k]) => k.length >= 4);
    return (soundN = { exact, kws });
  }
  // English money words are matched only to words in English letters: "ருபாய்" is not "repay".
  // Indian words in Latin letters ("sanchay", "vatti") stay open to every script.
  const ENGLISH_MONEY = new Set(['saving', 'savings', 'save', 'saved', 'deposit', 'deposited', 'deposits', 'installment', 'instalment', 'repayment',
    'repaid', 'repay', 'returned', 'interest', 'loan', 'loans', 'borrowed', 'borrow', 'borrows', 'fine', 'penalty', 'withdraw', 'withdrew', 'withdrawal', 'withdrawn']);
  const scriptOf = (w) => { const c = String(w).codePointAt(0) || 0; return c < 0x900 ? 'latin' : c < 0xd80 ? (c >> 7) : 'other'; };
  function soundWord(tok) {
    if (/^\d/.test(tok)) return null;
    const k = soundKey(tok);
    if (k.length < 3) return null;
    const { exact, kws } = soundTables();
    // A number word only across scripts ("नूरु" for நூறு): within one script a near word is a different
    // word ("देर", late, is not "derh", one and a half), and a wrong amount is the costliest mistake.
    // Only the wrong-script case: a word written in Latin or Devanagari that sounds like a Bengali,
    // Tamil, Telugu or Kannada number word. A cut-short word in its own script ("পন্চা" for পঞ্চাশ, 50)
    // is not matched to a Hindi number ("panch", 5).
    const sc = scriptOf(tok);
    const crossNum = (x) => (sc === 'latin' || sc === 0x900 >> 7) && x.script !== 'latin' && x.script !== 'english' && x.script !== 0x900 >> 7;
    // a money word in English letters only for a word in English letters
    const fits = (x) => (x.meaning.startsWith('kw:') && (x.script !== 'english' || sc === 'latin')) || crossNum(x) || x.meaning === 'rupee';
    const list = (exact.get(k) || []).filter(fits);
    const meanings = new Set(list.map((x) => x.meaning));
    if (meanings.size === 1) return list[0].meaning === 'rupee' ? null : list[0].word;
    // "nuru": Kannada ನೂರು (a hundred-word) and Tamil நூறು (a number) are both 100: the hundred-word wins
    if (meanings.size === 2 && list.every((x) => /^[nm]:/.test(x.meaning)) && new Set(list.map((x) => x.meaning.slice(2))).size === 1) {
      return list.find((x) => x.meaning.startsWith('m:')).word;
    }
    if (meanings.size > 1) return null;
    // Number words are never matched one sound off: "hamara" (our) is one sound from হাজার (thousand).
    if (phoneticKey(tok).length < 5) return null; // long enough before the final vowel is dropped ("व्यास" for व्याज)
    const near = new Map();
    // One sound off, but never the first sound: speech engines keep how a word starts, and "ಬಂತು" (came)
    // is not "ಕಂತು" (instalment).
    for (const [key, l] of kws) if (key[0] === k[0] && Math.abs(key.length - k.length) <= 1 && levenshtein(key, k) <= 1) {
      for (const x of l) if ((x.meaning.startsWith('kw:') && (x.script !== 'english' || sc === 'latin')) || x.meaning === 'rupee') near.set(x.meaning, x.word);
    }
    return near.size === 1 && !near.has('rupee') ? [...near.values()][0] : null;
  }
  // Right after a number, these are "hundred" or "thousand" misheard: "पांच सो किस्त" was saved as ₹5.
  const AFTER_NUMBER = { so: 'sau', sow: 'sau', saw: 'sau', sao: 'sau', sav: 'sau', soo: 'sau', सो: 'सौ', साव: 'सौ', सव: 'सौ', सौं: 'सौ', सों: 'सौ',
    hajaa: 'hazaar', हजा: 'हजार', हज़ा: 'हजार', হাজা: 'হাজার' };
  let afterNumberN = null;
  const NAME_MARKERS_N = new Set(['ne', 'ko', 'ka', 'ki', 'ke', 'la', 'ni', 'ji', 'didi', 'bai', 'ने', 'को', 'का', 'की', 'के', 'ला', 'नी', 'ने', 'जी', 'दीदी', 'बाई', 'ची', 'चा', 'चे', 'ಅವರು', 'గారు', 'அவர்கள்'].map((w) => normalizeWord(w)));
  let knownN = null;
  function knownWords() {
    if (knownN) return knownN;
    const sets = [PRESENT_SET, ABSENT_SET, NOT_SET, CAME_SET, GAIR_SET, AA_SET, GAYI_SET, AND_SET, ALL_SET, FILLER_SET, NOT_NAMES_SET, QUERY_SET,
      CAN_SET, LEND_SET, EXCEPT_SET, WEAK_SET, MIX_SET, MINUS_SET, DATE_SET, TOO_SET, GIVE_BACK_SET, ZERO_SET];
    // lists that only some versions have (UPI, money received, paise)
    /* global UPI_SET, RECEIVED_SET, PAISE_SET */
    if (typeof UPI_SET !== 'undefined') sets.push(UPI_SET);
    if (typeof RECEIVED_SET !== 'undefined') sets.push(RECEIVED_SET);
    if (typeof PAISE_SET !== 'undefined') sets.push(PAISE_SET);
    knownN = new Set();
    for (const set of sets) for (const w of set) knownN.add(w);
    return knownN;
  }
  const RUPEE_N = new Set(['rupaye', 'rupay', 'rupaiya', 'rupees', 'rupee', 'rs', 'रुपये', 'रुपए', 'रुपया', 'रुपे', 'रूपये', 'रूपए', 'টাকা', 'ரூபாய்', 'రూపాయలు', 'ರೂಪಾಯಿ'].map((w) => normalizeWord(w)));
  const BEFORE_RUPEE_N = Object.fromEntries(Object.entries({ साव: 'सौ', सो: 'सौ', sav: 'sau', so: 'sau', साथ: 'साठ', saath: 'saath60' })
    .filter(([, v]) => v !== 'saath60').map(([k, v]) => [normalizeWord(k), normalizeWord(v)]));
  // "Did not pay" is one word in several languages: দেয়নি (bn), கட்டவில்லை (ta), కట్టలేదు (te), ಕಟ್ಟಿಲ್ಲ (kn).
  // Such a word, or a lone "no" (না, இல்லை, లేదు, కాదు), is a "not": the sentence is asked about, never booked.
  const NEG_WORDS_N = new Set(['না', 'নয়', 'নেই', 'இல்லை', 'இல்ல', 'లేదు', 'కాదు'].map((w) => normalizeWord(w)));
  const negWord = (t) => NEG_WORDS_N.has(t)
    || (/নি$/.test(t) && [...t].length >= 5) || /(வில்லை|வில்ல)$/.test(t) || /లేదు$/.test(t) || /(ಿಲ್ಲ|ಲಿಲ್ಲ)$/.test(t);
  function soundFix(tokens, index) {
    for (let i = 0; i < tokens.length; i++) {
      if (!NOT_SET.has(tokens[i]) && negWord(tokens[i]) && !knownWords().has(tokens[i])) {
        const who = matchName(tokens[i], index); // an exact member name stays a name; a sound-alike does not
        if (!who || who.fuzzy) tokens[i] = 'nahi';
      }
    }
    afterNumberN = afterNumberN || Object.fromEntries(Object.entries(AFTER_NUMBER).map(([k, v]) => [normalizeWord(k), normalizeWord(v)]));
    for (let i = 1; i < tokens.length; i++) {
      if (afterNumberN[tokens[i]] && isNumberToken(tokens[i - 1]) && !(tokens[i - 1] in MULT_N) && !matchName(tokens[i], index)) tokens[i] = afterNumberN[tokens[i]];
    }
    // Before a rupee word: "साव रुपे" is सौ (100), "साथ रुपये" is साठ (60), never "with".
    for (let i = 0; i + 1 < tokens.length; i++) {
      if (!RUPEE_N.has(tokens[i + 1])) continue;
      if (BEFORE_RUPEE_N[tokens[i]] && !matchName(tokens[i], index)) tokens[i] = BEFORE_RUPEE_N[tokens[i]];
    }
    // Any word some list already understands is left alone ("परत", paid back, is not "bachat").
    const known = (t) => isNumberToken(t) || matchKeyword(t) || knownWords().has(t) || matchName(t, index);
    // A woman not yet in the group may have a name that sounds like a money word: Sudha (sood, interest),
    // Rina (rin, loan), Kanta (kantu, instalment). A word followed by a name marker ("Sudha ne", "रीना को"),
    // or said first when the sentence already has its money word ("Sudha 500 bachat"), may be her name, and is
    // left alone so she can be added.
    const sentenceHasMoney = tokens.some((t) => matchKeyword(t));
    const maybeName = (i) => NAME_MARKERS_N.has(tokens[i + 1]) || (i === 0 && sentenceHasMoney);
    for (let i = 0; i < tokens.length; i++) {
      if (known(tokens[i]) || maybeName(i)) continue;
      const w = soundWord(tokens[i]);
      if (w) tokens[i] = w;
    }
  }

  let multKeysN = null;
  function nearMultiplier(tok) {
    if (matchKeyword(tok) || knownWords().has(tok)) return false;
    multKeysN = multKeysN || [...new Set(Object.keys(MULTIPLIERS).map((w) => soundKey(w)))].filter((k) => k.length >= 3);
    const k = soundKey(tok);
    return k.length >= 3 && multKeysN.some((m) => m[0] === k[0] && Math.abs(m.length - k.length) <= 1 && levenshtein(m, k) <= 1);
  }
  let joiningN = null;
  const joining = () => joiningN || (joiningN = new Set(Object.entries(Object.assign({}, UNITS, MULTIPLIERS))
    .filter(([k, v]) => v >= 100 && /த்து$|ற்று$|ನೂರ$|^ಸಾವಿರದ$|^నూట$/.test(k)).map(([k]) => normalizeWord(k)))); // not "பத்து" (10)
  function classify(text, index) {
    const tokens = normalizeText(text).split(' ').filter(Boolean);
    const out = [];
    soundFix(tokens, index);
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const nextTok = tokens[i + 1];
      if (isNumberToken(tok)) {
        // "solah sau", "pachpan hazaar": a word Baithak does not know right before "sau" or "hazaar" is a
        // number it cannot read. The amount is asked about, never taken as ₹100 or ₹1,000.
        const before = out[out.length - 1];
        if (tok in MULT_N && before && before.kind === 'unknown' && before.at === i - 1) {
          const end = readNumber(tokens, i).next;
          out[out.length - 1] = { kind: 'unclear', raw: before.raw + ' ' + tokens.slice(i, end).join(' ') };
          i = end - 1;
          continue;
        }
        // "மூவாயிரத்து …" (three thousand and …) promises more: when no number follows, the rest was
        // misheard. Asked about, never saved as ₹3,000.
        const joinEnd = readNumber(tokens, i).next;
        if (joining().has(tokens[joinEnd - 1]) && joinEnd < tokens.length && !isNumberToken(tokens[joinEnd])) {
          out.push({ kind: 'unclear', raw: tokens.slice(i, joinEnd + 1).join(' ') });
          i = joinEnd;
          continue;
        }
        // "এক হাজাক টাকা" (হাজার misheard): a word that sounds like "hundred" or "thousand" right after a number
        // is most likely that word misheard. Asked about, never saved as ₹1.
        if (joinEnd < tokens.length && !isNumberToken(tokens[joinEnd]) && nearMultiplier(tokens[joinEnd]) && !matchName(tokens[joinEnd], index)) {
          out.push({ kind: 'unclear', raw: tokens.slice(i, joinEnd + 1).join(' ') });
          i = joinEnd;
          continue;
        }
        const { value, next } = readNumber(tokens, i);
        // "50 paise": less than a rupee, and the books are kept in whole rupees. Left out and said so,
        // never read as 50 rupees.
        if (PAISE_SET.has(tokens[next])) { out.paise = true; i = next; continue; }
        // Over ₹10 crore is no self-help group's entry (the server refuses the whole ledger past ₹100 crore):
        // a misheard run of digits is asked about, never recorded.
        if (value > 1e8) { out.push({ kind: 'unclear', raw: tokens.slice(i, next).join(' ') }); i = next - 1; continue; }
        out.push({ kind: 'num', value, paise: readNumber(tokens, i).paise, raw: tokens.slice(i, next).join(' ') });
        i = next - 1;
        continue;
      }
      const spelled3 = tokens.slice(i, i + 3).join(' ');
      const spelled2 = tokens.slice(i, i + 2).join(' ');
      if (FUND_SPELLED_N.has(spelled3)) { out.push({ kind: 'src', source: FUND_SPELLED_N.get(spelled3), raw: spelled3 }); i += 2; continue; }
      if (FUND_SPELLED_N.has(spelled2)) { out.push({ kind: 'src', source: FUND_SPELLED_N.get(spelled2), raw: spelled2 }); i += 1; continue; }
      if (fundSource(tok) && !index.full.has(tok)) { out.push({ kind: 'src', source: fundSource(tok), raw: tok }); continue; }
      // "loan mila", "मिला": received, never a fuzzy guess at a name ("mila" sounds like Meena)
      if (RECEIVED_SET.has(tok) && !CAME_SET.has(tok) && !index.full.has(tok)) { out.push({ kind: 'recv', raw: tok }); continue; }
      if (nextTok && index.full.has(tok + ' ' + nextTok)) {
        out.push({ kind: 'name', id: index.full.get(tok + ' ' + nextTok), fuzzy: false, raw: tok + ' ' + nextTok });
        i++;
        continue;
      }
      // "didn't come today", "did not come", "has not come": absent
      if (['didn', 'didnt', 'not'].includes(tok) && nextTok && ['come', 'came', 'turn', 'attend', 'here'].includes(tokens[i + (tokens[i + 1] === 't' ? 2 : 1)])) {
        out.push({ kind: 'att', present: false, raw: tok + ' ' + nextTok });
        i += tokens[i + 1] === 't' ? 2 : 1;
        continue;
      }
      if (NOT_SET.has(tok) && nextTok && PRESENT_SET.has(nextTok)) { out.push({ kind: 'att', present: false, raw: tok + ' ' + nextTok }); i++; continue; }
      if (PRESENT_SET.has(tok) && nextTok && NOT_SET.has(nextTok)) { out.push({ kind: 'att', present: false, raw: tok + ' ' + nextTok }); i++; continue; }
      // "byaaj saath rupaye": साठ (sixty) and साथ (with) are both written "saath". Right after the interest
      // word, with no "ke" before it and a rupee word, "aur" or another money word after it, it is the amount.
      if ((tok === 'saath' || tok === 'साथ') && out.length && out[out.length - 1].kind === 'kw' && out[out.length - 1].type === 'interest'
        && !['ke', 'के', 'ki', 'की'].includes(tokens[i - 1]) && nextTok
        && (['rupaye', 'rupay', 'rupees', 'rupee', 'rs', 'रुपये', 'रुपए', 'रुपया'].includes(nextTok) || AND_SET.has(nextTok) || matchKeyword(nextTok))) {
        out.push({ kind: 'num', value: 60, paise: false, raw: tok });
        continue;
      }
      // "with interest", "byaj ke saath": one amount that includes the interest
      if ((tok === 'with' && nextTok && matchKeyword(nextTok) === 'interest')
        || ((tok === 'saath' || tok === 'साथ') && out.length && out[out.length - 1].kind === 'kw' && out[out.length - 1].type === 'interest')) {
        out.push({ kind: 'mix', raw: tok });
        continue;
      }
      // "took out 200 from savings" is a withdrawal; "took out a loan" is not
      if (tok === 'out' && ['took', 'take', 'taken', 'takes', 'taking'].includes(tokens[i - 1])) {
        if (tokens.slice(i + 1, i + 5).some((x) => matchKeyword(x) === 'saving')) out.push({ kind: 'kw', type: 'withdraw', raw: 'took out' });
        continue;
      }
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
        else out.push({ kind: NOT_NAMES_SET.has(tok) ? 'skip' : 'unknown', raw: tok, at: i });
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
  // A question ("Did Rekha repay 500?", "kya Rekha ne 500 kist di?") or a plan ("Rekha will save 100 next week",
  // "agle hafte 100 bachat karegi") is not money given today: nothing is booked, and it is said so.
  const Q_START = new Set(['did', 'does', 'do', 'has', 'have', 'had', 'is', 'was', 'will', 'can', 'kya', 'क्या', 'काय']);
  const PLAN_WORDS = new Set(['will', 'shall', 'tomorrow', 'next', 'agle', 'agla', 'agli', 'अगले', 'अगला', 'अगली', 'पुढच्या', 'पुढील', 'उद्या',
    'পরের', 'আগামী', 'অடுத்த', 'அடுத்த', 'நாளை', 'వచ్చే', 'రేపు', 'ಮುಂದಿನ', 'ನಾಳೆ'].map((w) => normalizeWord(w)));
  const PLAN_ENDINGS = /(egi|ega|enge|ungi|unga|ेगी|ेगा|ेंगे|ूंगी|ूँगी|ूंगा|ूँगा|ेल|ईल|তুবে|বেন|வார்|வாள்|வேன்|తుంది|తాడు|తారు|ತ್ತಾಳೆ|ತ್ತಾರೆ|ತ್ತಾನೆ)$/;
  // The group's own bank account (not its bank loan): "5000 bank mein jama kiya" (cash box to bank),
  // "bank se 3000 nikale" (bank to box), "bank balance 42000" / "passbook mein 42000 hai" (the balance read out,
  // often by the bank sakhi). Only with no member named and no loan, repayment, interest or fine word: those
  // stay the bank loan ("bank kist 5000") or a member's own money ("Sunita ne bank se 2000 nikale" is asked about).
  const ACCOUNT_WORDS = ['passbook', 'pasbook', 'passbuk', 'khata', 'khaata', 'khate', 'khaate', 'account',
    'पासबुक', 'पासबूक', 'खाता', 'खाते', 'खात्यात', 'खात्यावर', 'পাসবুক', 'অ্যাকাউন্ট', 'பாஸ்புக்', 'கணக்கில்', 'அக்கவுண்ட்',
    'పాస్‌బుక్', 'పాస్బుక్', 'ఖాతా', 'ఖాతాలో', 'ಪಾಸ್‌ಬುಕ್', 'ಪಾಸ್ಬುಕ್', 'ಖಾತೆ', 'ಖಾತೆಗೆ', 'ಖಾತೆಯಲ್ಲಿ'];
  const DEPOSIT_WORDS = ['jama', 'jamaa', 'jma', 'deposit', 'deposited', 'deposits', 'daala', 'dala', 'daale', 'dale', 'daali', 'dali', 'daal', 'put',
    'rakha', 'rakhe', 'rakhi', 'bhara', 'bhare', 'bhari', 'bharla', 'bharle',
    'जमा', 'डाला', 'डाले', 'डाली', 'डाल', 'रखा', 'रखे', 'रखी', 'भरा', 'भरे', 'भरी', 'भरले', 'भरला', 'भरली', 'ठेवले', 'ठेवला',
    'জমা', 'রাখা', 'রেখেছি', 'রাখলাম', 'டெபாசிட்', 'போட்டோம்', 'போட்டது', 'போட்டாங்க', 'செலுத்தினோம்', 'செலுத்தியது',
    'జమ', 'జమా', 'వేశాం', 'వేసాం', 'వేశారు', 'డిపాజిట్', 'ಜಮಾ', 'ಠೇವಣಿ', 'ಹಾಕಿದೆವು', 'ಹಾಕಿದ್ದೇವೆ', 'ಹಾಕಿದರು', 'ಡೆಪಾಸಿಟ್'];
  const BANK_OUT_WORDS = ['nikal', 'nikaal', 'nikala', 'nikale', 'nikali', 'nikaala', 'nikaale', 'nikaali', 'nikle', 'withdraw', 'withdrew', 'withdrawn', 'withdrawal',
    'took', 'taken', 'drew', 'laaye', 'laye', 'laya', 'laaya', 'lae', 'laai',
    'निकाल', 'निकाला', 'निकाले', 'निकाली', 'लाए', 'लाये', 'लाया', 'लाई', 'काढले', 'काढला', 'काढली', 'आणले', 'आणला',
    'তুলেছি', 'তুলেছে', 'তুললাম', 'তোলা', 'তুলে', 'এনেছি', 'எடுத்தோம்', 'எடுத்தது', 'எடுத்தாங்க', 'எடுத்து',
    'తీశాం', 'తీసాం', 'తీశారు', 'తీసుకున్నాం', 'డ్రా', 'ತೆಗೆದೆವು', 'ತೆಗೆದಿದ್ದೇವೆ', 'ತೆಗೆದರು', 'ತಂದೆವು'];
  const BALANCE_WORDS = ['balance', 'balence', 'baalance', 'bailens', 'shesh', 'shillak',
    'बैलेंस', 'बैलेन्स', 'बेलेंस', 'बॅलन्स', 'शेष', 'शिल्लक', 'ব্যালেন্স', 'ব্যালান্স', 'இருப்பு', 'பேலன்ஸ்', 'பாலன்ஸ்',
    'బ్యాలెన్స్', 'నిల్వ', 'ಬ್ಯಾಲೆನ್ಸ್', 'ಉಳಿಕೆ', 'ಶಿಲ್ಕು'];
  const IS_WORDS = ['hai', 'hain', 'he', 'है', 'हैं', 'aahe', 'आहे', 'आहेत', 'আছে', 'உள்ளது', 'இருக்கு', 'இருக்கிறது', 'ఉంది', 'ఉన్నాయి', 'ಇದೆ', 'ಇವೆ'];
  const wordHit = (list) => {
    const latin = new Set(list.filter(isLatin).map((w) => normalizeWord(w)));
    const other = list.filter((w) => !isLatin(w)).map((w) => normalizeWord(w));
    // scripts add endings ("ಖಾತೆಯಲ್ಲಿ", "బ్యాలెన్స్‌లో"): an Indic word matches by its start
    return (w) => latin.has(w) || other.some((o) => w === o || (o.length >= 2 && w.startsWith(o) && w.length - o.length <= 5));
  };
  const isAccountWord = wordHit(ACCOUNT_WORDS);
  const isDeposit = wordHit(DEPOSIT_WORDS);
  const isBankOut = wordHit(BANK_OUT_WORDS);
  const isBalance = wordHit(BALANCE_WORDS);
  const isIs = wordHit(IS_WORDS);
  const BANK_STEMS = FUND_SOURCES.bank.filter((w) => !isLatin(w)).map((w) => normalizeWord(w)).filter((w) => w.length >= 3);
  function bankAccountMove(items, words, text) {
    // Tamil and Kannada put long endings on "bank": "வங்கியிலிருந்து" (from the bank), "ಬ್ಯಾಂಕಿನಿಂದ"
    const longBank = (w) => !isLatin(w) && BANK_STEMS.some((b) => w.startsWith(b) && w.length - b.length <= 12);
    const bankSaid = items.some((x) => x.kind === 'src' && x.source === 'bank') || words.some((w) => isAccountWord(w) || longBank(w));
    if (!bankSaid) return null;
    if (items.some((x) => ['name', 'ambiguous', 'all'].includes(x.kind) || (x.kind === 'src' && x.source !== 'bank'))) return null;
    if (items.some((x) => x.kind === 'kw' && ['loan', 'repay', 'interest', 'fine'].includes(x.type))) return null; // the bank loan
    const nums = items.filter((x) => x.kind === 'num');
    if (nums.length !== 1) return null;
    const out = items.some((x) => x.kind === 'kw' && x.type === 'withdraw') || words.some(isBankOut);
    const kind = words.some(isBalance) ? 'balance' : out ? 'withdraw' : words.some(isDeposit) ? 'deposit'
      : words.some((w) => RECEIVED_SET.has(w)) ? null : words.some(isIs) ? 'balance' : null;
    if (!kind) return null;
    const later = notToday(text);
    if (later) return { issue: later };
    if (words.some((w) => NOT_SET.has(w) || negWord(w))) return { issue: { kind: 'negated' } };
    return { move: { source: 'sb', kind, amount: nums[0].value } };
  }
  function notToday(text) {
    const raw = String(text || '');
    const toks = normalizeText(raw).split(' ').filter(Boolean);
    if (!toks.length) return null;
    // English "Sunita saved 100 not 200" means 100; Hinglish "100 nahi 200" means 200: asked, never guessed
    const pair = raw.match(/(\d[\d,]*)\s*,?\s+(?:not|no)\s+(\d[\d,]*)/i);
    if (pair) return { kind: 'unclear_amount', raw: pair[0].trim() };
    if (Q_START.has(toks[0]) || (raw.includes('?') && toks.some((t) => t === 'kya' || t === 'क्या'))) return { kind: 'not_now' };
    if (toks.some((t) => PLAN_WORDS.has(t) || (PLAN_ENDINGS.test(t) && !knownWords().has(t) && t.length >= 4))) return { kind: 'not_now' };
    return null;
  }
  function parse(text, members) {
    const result = { command: null, entries: [], attendance: [], issues: [], fuzzy: [], unknown: [], exclude: [], funds: [] };
    if (!text || !String(text).trim()) {
      result.issues.push({ kind: 'empty' });
      return result;
    }
    const index = buildNameIndex(members);
    const items = classify(text, index);
    // "Sunita, Rekha 100 bachat": a comma straight between two names makes them a list said on purpose
    const isName = (w) => { const k = normalizeText(w); const hit = k && !k.includes(' ') ? matchName(k, index) : null; return Boolean(hit && (hit.id || hit.ambiguous)); };
    const rawWords = String(text).replace(/([,،、])(?=\S)/g, '$1 ').split(/\s+/).filter(Boolean);
    const commaList = rawWords.some((w, i) => /[,،、]$/.test(w) && rawWords[i + 1] && isName(w) && isName(rawWords[i + 1]));
    // A question about one member, with no amount in it, is answered and nothing is recorded.
    // Checked before the commands, so "रेखा का हिसाब बताओ" is Rekha's balance, not the group summary.
    const named = items.find((x) => x.kind === 'name');
    // A question about a loan for one member ("can" and a loan word): answered with what the group can lend
    // her, never recorded, even when it carries an amount ("Meena ko 3000 loan de sakte hain?").
    const words = normalizeText(text).split(' ').filter(Boolean);
    const acct = bankAccountMove(items, words, text);
    if (acct) {
      if (acct.move) result.funds.push(acct.move);
      else result.issues.push(acct.issue);
      return result;
    }
    const canWord = words.some((w) => CAN_SET.has(w) || CAN_ENDINGS.some((e) => w.length > e.length && w.endsWith(e)));
    const loanWord = items.some((x) => x.kind === 'kw' && x.type === 'loan') || words.some((w) => LEND_SET.has(w));
    if (canWord && loanWord && items.filter((x) => x.kind === 'name').length === 1 && !items.some((x) => x.kind === 'att' || x.kind === 'all')) {
      result.command = 'loanq';
      result.memberId = named.id;
      const num = items.find((x) => x.kind === 'num');
      result.amount = num ? num.value : 0;
      return result;
    }
    if (named && items.some((x) => x.kind === 'query') && !items.some((x) => x.kind === 'num' || x.kind === 'att' || x.kind === 'all')) {
      result.command = 'balance';
      result.memberId = named.id;
      return result;
    }
    const hasAmount = items.some((x) => x.kind === 'num');
    const command = hasAmount ? null : detectCommand(text); // commands never carry an amount
    if (command === 'dues' && named && !items.some((x) => x.kind === 'all')) {
      // "Rekha overdue", "Rekha ki kist baaki": about Rekha alone, so her balance with what she owes today
      result.command = 'balance';
      result.memberId = named.id;
      return result;
    }
    if (command) {
      result.command = command;
      return result;
    }
    // "aaj 30 tarikh", "san 2026": numbers next to date words are not amounts
    items.forEach((x, i) => { if (x.kind === 'date') for (const k of [i - 1, i + 1]) if (items[k] && items[k].kind === 'num') items[k].kind = 'skip'; });
    // "560 kist byaaj milake": one amount that includes the interest due
    const mixed = items.some((x) => x.kind === 'mix');
    if (mixed) {
      // "560 byaj ke saath", "paid 560 with interest": no repayment word, so the interest word stands for it
      let stands = !items.some((x) => x.kind === 'kw' && x.type === 'repay');
      items.forEach((x) => {
        if (x.kind !== 'kw' || x.type !== 'interest') return;
        if (stands) { x.type = 'repay'; stands = false; } else x.kind = 'skip';
      });
    }
    if (items.some((x) => x.kind === 'minus')) { result.issues.push({ kind: 'negative' }); return result; }
    result.paise = Boolean(items.paise) || items.some((x) => x.kind === 'num' && x.paise);
    // The group's own money: a source is named and no member is. Each amount goes to the source named
    // last before it (or the first one, in "5000 kist bank ko"), never to a member.
    // "রেখা এসেছে", "రేఖ వచ్చింది": "came" is also "money came" ("RF 15000 এসেছে"). With a member named and
    // no fund, it is her attendance.
    if (!items.some((x) => x.kind === 'src') && items.some((x) => x.kind === 'name')) {
      for (const x of items) if (x.kind === 'recv' && PRESENT_SET.has(x.raw)) { x.kind = 'att'; x.present = true; }
    }
    // "Rekha bank gayi thi, 500 bachat": with a member named, a fund word with no amount or fund word next to it
    // was said in passing (where she went, where money came from) and is not the group's own money.
    if (items.some((x) => x.kind === 'name' || x.kind === 'ambiguous' || x.kind === 'all')) {
      // An amount next to a member-only word ("500 bachat", "jurmana 50") is hers, not the fund's.
      const OWN = (x) => x && x.kind === 'kw' && ['saving', 'fine', 'withdraw'].includes(x.type);
      const FUNDY = (x, k) => x && (x.kind === 'recv' || x.kind === 'mix' || (x.kind === 'kw' && ['loan', 'repay', 'interest'].includes(x.type))
        || (x.kind === 'num' && !OWN(items[k + 1]) && !OWN(items[k - 1])));
      // "Sunita ne bank se 2000 nikale": money taken out with the bank named is most likely the group's money
      // drawn from its account, not her savings. Unless her savings are named, the bank is not in passing: ask.
      const takenOut = items.some((x) => x.kind === 'kw' && x.type === 'withdraw') && !items.some((x) => x.kind === 'kw' && x.type === 'saving');
      items.forEach((x, i) => {
        if (x.kind !== 'src') return;
        let near = takenOut;
        for (const dir of [-1, 1]) {
          for (let k = i + dir, n = 0; k >= 0 && k < items.length && n < 2; k += dir, n++) {
            if (['name', 'ambiguous', 'all'].includes(items[k].kind)) break;
            if (FUNDY(items[k], k)) near = true;
          }
        }
        if (!near) x.kind = 'skip';
      });
    }
    const firstSrc = items.find((x) => x.kind === 'src');
    const fundMode = Boolean(firstSrc) && !items.some((x) => x.kind === 'name' || x.kind === 'ambiguous' || x.kind === 'all');
    if (firstSrc && !fundMode && items.some((x) => x.kind === 'num')) {
      result.issues.push({ kind: 'fund_mixed', source: firstSrc.source });
      return result;
    }
    const received = fundMode && words.some((w) => RECEIVED_SET.has(w));
    let source = firstSrc ? firstSrc.source : null;
    const FUND_KIND = { loan: 'in', repay: 'repay', interest: 'interest' };
    const fund = (type, amount) => {
      if (!(amount > 0)) { result.issues.push({ kind: 'no_amount', type }); return; }
      const kind = type === null ? (received ? 'in' : null) : mixed ? null : FUND_KIND[type];
      if (kind) result.funds.push({ source, kind, amount });
      else result.issues.push({ kind: 'fund_no_kind', source, amount });
    };
    if (fundMode) {
      // "bank kist jama ki": a saving or fine word next to a repayment word only says it was paid
      const hasOwn = items.some((x) => x.kind === 'kw' && FUND_KIND[x.type]);
      for (const x of items) if (x.kind === 'kw' && !FUND_KIND[x.type] && hasOwn) x.kind = 'skip';
      for (const x of items) if (x.kind === 'att' || x.kind === 'weak') x.kind = 'skip'; // "aaya", "bhara" say how, not who
    }
    // "loan 500 wapas", "loan chukaya": the loan is what is being repaid, not a new loan.
    // "bachat 500 wapas", "bachat nikali": the savings are being paid out.
    // Only when the word names what the next amount is for: in "2000 loan 500 kist" the loan has its own amount.
    const kwAt = (k) => (items[k] && items[k].kind === 'kw' ? items[k] : null);
    const followedBy = (i, ok) => {
      if (kwAt(i + 1) && ok(kwAt(i + 1))) return kwAt(i + 1);
      const ownAmount = items[i - 1] && items[i - 1].kind === 'num';
      if (!ownAmount && items[i + 1] && items[i + 1].kind === 'num' && kwAt(i + 2) && ok(kwAt(i + 2))) return kwAt(i + 2);
      return null;
    };
    // "100 bachat jama ki": two words for the same thing name one entry
    for (let i = items.length - 1; i > 0; i--) {
      if (kwAt(i) && kwAt(i - 1) && kwAt(i).type === kwAt(i - 1).type) items[i].kind = 'skip';
    }
    for (let i = 0; i < items.length; i++) {
      const it = kwAt(i);
      if (!it) continue;
      if (it.type === 'loan' && followedBy(i, (k) => k.type === 'repay')) it.kind = 'skip';
      if (it.type === 'saving') {
        const k = followedBy(i, (x) => x.type === 'withdraw' || (x.type === 'repay' && GIVE_BACK_SET.has(x.raw)));
        if (k) { it.kind = 'skip'; k.type = 'withdraw'; }
        // "withdrew 300 savings": the savings word only says where the money came from
        const back = kwAt(i - 1) || (items[i - 1] && items[i - 1].kind === 'num' ? kwAt(i - 2) : null);
        if (back && back.type === 'withdraw') it.kind = 'skip';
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
    // A new name ends any correction of the last name's entry ("Sunita 500 bachat nahi Rekha 600": the
    // "nahi" stays unplaced, so the sentence is asked about instead of guessed).
    const setTargets = (list) => { if (curEmits.length) prevEmits = curEmits; curEmits = []; targets = list; adjacent = false; adjAsk = null; correcting = false; };

    let correcting = false;
    let unclear = false; // an amount Baithak could not read ("solah sau"): asked about
    let adjacent = false; // "Sunita Rekha ko 500 loan": names in a row with no "aur" between them
    let adjAsk = null; // the question asked about those names, which collects their amounts
    let correctingPending = false;
    let corrected = null;
    const emit = (type, amount, raw) => {
      if (fundMode) { fund(type, amount); used = true; return; }
      if (!(amount > 0)) { result.issues.push({ kind: 'no_amount', memberId: one(), type }); used = true; return; } // "Sunita 0 bachat"
      if (!targets.length) {
        if (!sawAmbiguous) result.issues.push({ kind: 'no_name', type, amount, raw });
        else { // "Saumya 2000 jama": kept with the question about which member, so a tap can record it
          const amb = result.issues.filter((x) => x.kind === 'ambiguous').pop();
          if (amb) (amb.pending = amb.pending || []).push({ type, amount });
        }
      }
      else if (adjacent && targets.length === 2 && !commaList) {
        // "Anita Sunita 500 bachat": just two names with nothing between them is how speech changing its mind
        // about one name arrives (the phone's first guess, then the corrected one), so the money is never given
        // to both. Asked which member it was; the amounts wait for the tap. For both, "Anita aur Sunita".
        // A longer list ("Sunita Meena Geeta 100 bachat") or names with commas is said on purpose.
        if (!adjAsk) { adjAsk = { kind: 'ambiguous', adjacent: true, ids: targets.slice(), raw: '', pending: [] }; result.issues.push(adjAsk); }
        adjAsk.pending.push({ type, amount });
      }
      else if (((adjacent && targets.length > 1) || targets[0] === 'ALL') && (type === 'loan' || type === 'withdraw')) {
        // Money going out is never shared out on a guess: each name is said with its own amount.
        // "sab 500 loan" too: a misheard "sab" must not lend to the whole group.
        result.issues.push({ kind: 'multi_out', ids: targets.slice(), type, amount });
      } else for (const t of targets) result.entries.push(mixed && type === 'repay' ? { memberId: t, type, amount, withInterest: true } : { memberId: t, type, amount });
      for (const d of deferred.splice(0)) for (const t of d.targets) result.entries.push({ memberId: t, type, amount: d.num.value });
      curEmits.push({ type, amount });
      used = true;
    };
    const flushNumber = () => {
      if (pendingNum && fundMode) { fund(null, pendingNum.value); pendingNum = null; return; }
      if (pendingNum) {
        result.issues.push({ kind: 'no_type', memberId: one(), amount: pendingNum.value, raw: pendingNum.raw });
        pendingNum = null;
      }
    };

    // "kist 60 byaaj" with nothing else: the 60 is the kist's (keyword first) or the byaaj's (amount
    // first, how most Indian languages say it). With no other pair in the sentence to show the order,
    // it is asked about, never saved under a guess.
    let step = 0;
    let kwFirst = null;
    let pendingKwAt = -1;
    let pendingKwAfterUnknown = false;
    let prevItem = null;
    let emitsBefore = 0;
    for (const item of items) {
      step++;
      switch (item.kind) {
        case 'name': {
          if (excluding) { result.exclude.push(item.id); break; }
          if (correcting && targets.length === 1 && targets[0] === item.id) break; // "Sunita 100 bachat, nahi, Sunita 200": the same entry, corrected
          let waiting = false;
          if (pendingNum && pendingNum.beforeAnd && targets.length && !used) { deferred.push({ targets: targets.slice(), num: pendingNum }); pendingNum = null; waiting = true; }
          else flushNumber();
          pendingKw = null;
          if (!waiting && (prevKind === 'and' || prevKind === 'name') && targets.length && !used && targets[0] !== 'ALL' && !targets.includes(item.id)) {
            targets.push(item.id);
            if (prevKind === 'name') adjacent = true;
          } else setTargets([item.id]);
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
          if (pendingNum && !pendingKw) correctingPending = true; // "Rekha 500 nahi 600 kist": 600 replaces 500
          else if (curEmits.length) correcting = true; // a number after "nahi" may correct the entry
          else if (fundMode && result.funds.length) correcting = 'fund'; // "bank kist 5000 nahi 4000"
          break;
        case 'weak':
          if (pendingNum && !pendingKw && !pendingNum.beforeAnd) { emit('repay', pendingNum.value, pendingNum.raw); pendingNum = null; }
          break;
        case 'src':
          source = item.source;
          break;
        case 'recv':
          break;
        case 'mix':
        case 'date':
        case 'minus':
          break;
        case 'skip':
          break;
        case 'unclear': // "Sunita solah sau bachat": asked about, so the type said after it needs no amount
          flushNumber();
          result.issues.push({ kind: 'unclear_amount', memberId: one(), raw: item.raw });
          unclear = true;
          used = true;
          break;
        case 'num':
          if (correctingPending) {
            pendingNum = item;
            correctingPending = false;
            result.negated = false;
            break;
          }
          if (correcting === 'fund') { // "bank kist 5000 nahi 4000": the group's last amount is replaced
            result.funds[result.funds.length - 1].amount = item.value;
            correcting = false;
            result.negated = false;
            break;
          }
          if (correcting) { // "Sunita 100 bachat, nahi nahi 200": the last amount is replaced
            const last = curEmits[curEmits.length - 1];
            for (const e of result.entries) if (targets.includes(e.memberId) && e.type === last.type) e.amount = item.value;
            last.amount = item.value;
            correcting = false;
            result.negated = false;
            corrected = last.type; // "100 bachat, nahi 200 bachat": the repeated word adds nothing
            break;
          }
          if (pendingKw && pendingKwAfterUnknown) {
            // "ஐனூரு தவணை அறுபது வட்டு": a money word, then an amount, right after a word nothing understood.
            // Said amount-first (as in Tamil), the amount belongs to a later money word that may be misheard too.
            result.issues.push({ kind: 'no_type', memberId: one(), amount: item.value, raw: item.raw });
            result.issues.push({ kind: 'no_amount', memberId: one(), type: pendingKw });
            pendingKw = null;
            pendingKwAfterUnknown = false;
            used = true;
            break;
          }
          if (pendingKw) {
            emitsBefore = result.entries.length;
            kwFirst = { at: step, type: pendingKw, value: item.value, raw: item.raw, targets: targets.slice(), entries: -1 };
            emit(pendingKw, item.value, item.raw);
            kwFirst.entries = result.entries.length;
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
          if (corrected && corrected === item.type && !pendingNum) { corrected = null; break; }
          corrected = null;
          if (pendingNum && pendingNum.beforeAnd) {
            flushNumber();
            pendingKw = item.type;
          } else if (pendingNum) {
            emit(item.type, pendingNum.value, pendingNum.raw);
            pendingNum = null;
          } else {
            pendingKw = item.type;
            pendingKwAt = step;
            // only where the amount comes first: Bengali, Tamil, Telugu, Kannada (not "Rekha bas kist 500")
            pendingKwAfterUnknown = prevKind === 'unknown' && prevItem && /[ঀ-৿஀-೿]/.test(prevItem.raw || '');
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
      prevItem = item;
    }
    flushNumber();
    // "ढाई हज़ार का लोन गीता को", "500 loan Sunita ko": the amounts come first and the one name last.
    // Only when that is the only name and nothing else follows it, so no amount can belong to someone else.
    const said = items.filter((x) => ['name', 'ambiguous', 'all', 'num', 'kw', 'att'].includes(x.kind));
    const names = said.filter((x) => x.kind === 'name');
    if (names.length === 1 && said[said.length - 1] === names[0] && !result.entries.length && !result.attendance.length && !sawAmbiguous) {
      const orphans = result.issues.filter((x) => x.kind === 'no_name' && x.type !== 'attendance' && x.amount > 0);
      if (orphans.length) {
        result.issues = result.issues.filter((x) => !orphans.includes(x));
        for (const o of orphans) result.entries.push({ memberId: names[0].id, type: o.type, amount: o.amount });
        used = true;
      }
    }
    for (const d of deferred) result.issues.push({ kind: 'no_type', memberId: d.targets.length === 1 ? d.targets[0] : null, amount: d.num.value, raw: d.num.raw });
    if (pendingKw && kwFirst && kwFirst.type !== pendingKw && pendingKwAt === kwFirst.at + 1 && emitsBefore === 0 && kwFirst.entries === result.entries.length
      && kwFirst.targets.length === 1 && targets.length === 1 && targets[0] === kwFirst.targets[0]) {
      result.entries = result.entries.filter((e) => !(e.memberId === kwFirst.targets[0] && e.type === kwFirst.type && e.amount === kwFirst.value));
      result.issues.push({ kind: 'no_type', memberId: kwFirst.targets[0], amount: kwFirst.value, raw: kwFirst.raw });
    }
    if (pendingKw && !unclear) result.issues.push({ kind: 'no_amount', memberId: one(), type: pendingKw });
    // a member named last with nothing for them ("Sunita 100 bachat, Rekha") is asked about, not dropped
    if (targets.length === 1 && targets[0] !== 'ALL' && !used && !pendingKw && (result.entries.length || result.attendance.length)) {
      result.issues.push({ kind: 'name_unused', memberId: targets[0] });
    }
    if (asked && (result.entries.length || result.attendance.length)) result.issues.push({ kind: 'ask_alone', memberId: asked });
    // A question, a plan for later, or "100 not 200": nothing is booked, and she is told why
    const later = !result.command && (result.entries.length || result.attendance.length) ? notToday(text) : null;
    if (later) {
      result.entries = [];
      result.attendance = [];
      result.issues.push(later);
      result.negated = false;
    }
    // "Sunita 100 bachat nahi": a "not" the parser cannot place cancels the sentence instead of guessing
    // "bank kist 5000 nahi 4000" too: a bank or fund entry is cancelled and asked about, never saved at 5000
    if (result.negated && (result.entries.length || result.attendance.length || (result.funds && result.funds.length))) {
      result.entries = [];
      result.attendance = [];
      if (result.funds) result.funds = [];
      result.issues = result.issues.filter((i) => !String(i.kind).startsWith('fund_'));
      result.issues.push({ kind: 'negated' });
    }
    // "Rekha 500 kist UPI se", "online diye", "GPay kiya": paid into the group's bank account, not the cash box
    const paidUpi = result.unknown.filter((w) => UPI_SET.has(normalizeWord(w)));
    if (paidUpi.length && result.entries.length) {
      const paidCash = result.unknown.filter((w) => CASH_SET.has(normalizeWord(w)));
      result.unknown = result.unknown.filter((w) => !paidUpi.includes(w) && !paidCash.includes(w));
      // "Sunita 100 bachat, Rekha 500 kist UPI se" or "... UPI se aur 100 bachat cash": which part went by UPI is
      // not clear, and marking all of it UPI would leave the cash count wrong. Nothing is saved; it is asked.
      const people = new Set(result.entries.map((e) => e.memberId));
      if (paidCash.length || people.size > 1) {
        result.entries = [];
        result.attendance = [];
        result.issues.push({ kind: 'upi_mixed' });
      } else result.mode = 'upi';
    }
    return result;
  }

  // The first member named in a piece of speech (used by the microphone test).
  function findMember(text, members) {
    const hit = classify(text, buildNameIndex(members)).find((x) => x.kind === 'name');
    return hit ? { id: hit.id, fuzzy: hit.fuzzy } : null;
  }

  // An amount said on its own, such as the cash counted at the end ("do hazaar ek sau", "2100").
  // Returns the first amount in the speech, or null if there is none.
  // "4300 nahi 4200": the amount after "nahi" replaces the one before. "zero" is 0. A word Baithak does not
  // know right before "sau" or "hazaar" ("solah sau") makes the amount unreadable (null), never ₹100.
  const ZERO_SET = toSet(['zero', 'shunya', 'shoonya', 'sunya', 'शून्य', 'शुन्य', 'जीरो', 'শূন্য', 'জিরো', 'பூஜ்ஜியம்', 'சுழியம்', 'ஜீரோ', 'సున్నా', 'జీరో', 'ಸೊನ್ನೆ', 'ಶೂನ್ಯ', 'ಜೀರೋ']);
  const COUNT_WORDS = toSet(['total', 'kul', 'कुल', 'cash', 'nakad', 'nakd', 'नकद', 'नक़द', 'box', 'dabba', 'dabbe', 'dibba', 'dibbe',
    'डब्बा', 'डब्बे', 'डिब्बा', 'डिब्बे', 'gine', 'gina', 'ginti', 'गिने', 'गिनती', 'count', 'counted', 'paisa', 'paise', 'पैसे', 'पैसा']);
  function amountOf(text) {
    const tokens = normalizeText(text).split(' ').filter(Boolean);
    const plainWord = (t) => /^\D+$/.test(t) && !isNumberToken(t) && !FILLER_SET.has(t) && !NOT_SET.has(t) && !ZERO_SET.has(t) && !COUNT_WORDS.has(t);
    let value = null;
    let correcting = false;
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (NOT_SET.has(tok)) { if (value !== null) correcting = true; continue; }
      if (ZERO_SET.has(tok)) { if (value === null || correcting) { value = 0; correcting = false; } continue; }
      if (!isNumberToken(tok)) continue;
      if (tok in MULT_N && i > 0 && plainWord(tokens[i - 1])) return null;
      const r = readNumber(tokens, i);
      if (value === null || correcting) { value = r.value; correcting = false; }
      i = r.next - 1;
    }
    return value;
  }

  // "haan" or "nahi" on its own, in any of the six languages, as the answer to "Is this right?".
  // Returns 'yes', 'no' (if any word says no: "sahi nahi hai"), or null for anything else.
  const YES_WORDS = 'haan han haa ha haanji sahi theek thik bilkul yes yeah yep right correct ok okay हाँ हां हा सही ठीक बिल्कुल बिलकुल हो होय बरोबर হ্যাঁ হাঁ ঠিক ஆமாம் ஆம் சரி అవును సరే సరి ಹೌದು ಸರಿ ಆಯ್ತು';
  const NO_WORDS = 'nahi nahin nai na galat no nope wrong नहीं नही ना गलत ग़लत नाही चूक না ভুল இல்லை தவறு కాదు తప్పు లేదు ಇಲ್ಲ ತಪ್ಪು ಬೇಡ';
  // Kannada commands, kept apart from the command list
  const KN_COMMANDS = { undo: ['ಹಿಂದಿನದನ್ನು ತೆಗೆ', 'ಕೊನೆಯದನ್ನು ತೆಗೆ', 'ತಪ್ಪಾಯಿತು'], summary: ['ಲೆಕ್ಕ ಹೇಳಿ', 'ಲೆಕ್ಕ ಹೇಳು', 'ಸಾರಾಂಶ'],
    close: ['ಸಭೆ ಮುಗಿಸಿ', 'ಸಭೆ ಮುಗಿಯಿತು', 'ಮೀಟಿಂಗ್ ಮುಗಿಸಿ', 'ಬೈಠಕ್ ಮುಗಿಸಿ'], dues: ['ಕಂತು ಬಾಕಿ', 'ಬಾಕಿ ಕಂತು', 'ಯಾರ ಕಂತು', 'ಇಂದು ಯಾರು ಕಟ್ಟಬೇಕು'] };
  for (const c of COMMANDS_N) if (KN_COMMANDS[c.cmd]) c.phrases.push(...KN_COMMANDS[c.cmd].map(normalizeText));
  const FILLER_WORDS = 'ji hai he जी है आहे আছে hain';
  const wordSet = (list) => new Set(list.split(' ').flatMap((w) => [w, ...normalizeText(w).split(' ')]).filter(Boolean));
  let yesNoSets = null;
  function yesNo(text) {
    if (!yesNoSets) yesNoSets = { yes: wordSet(YES_WORDS), no: wordSet(NO_WORDS), filler: wordSet(FILLER_WORDS) };
    const tokens = normalizeText(text).split(' ').filter(Boolean);
    if (!tokens.length || tokens.length > 5) return null;
    const { yes, no, filler } = yesNoSets;
    if (!tokens.every((w) => yes.has(w) || no.has(w) || filler.has(w))) return null;
    if (tokens.some((w) => no.has(w))) return 'no';
    return tokens.some((w) => yes.has(w)) ? 'yes' : null;
  }

  // "nahi, byaaj 40 tha", "galat, 400": a no-word at the start, then what it should have been. Answers
  // "Is this right?" with a correction. Returns the rest of the sentence, or null.
  // "Sunita nahi aayi" (absent) does not start with the no-word, so it is not a correction.
  const SAHI = new Set(['sahi', 'सही', 'theek', 'ठीक']);
  function correction(text) {
    if (!yesNoSets) yesNoSets = { yes: wordSet(YES_WORDS), no: wordSet(NO_WORDS), filler: wordSet(FILLER_WORDS) };
    const tokens = normalizeText(text).split(' ').filter(Boolean);
    let k = 0;
    let sawNo = false;
    // "nahi", "galat hai", "sahi nahi", "nahi ji": no-words, with "sahi" or fillers around them
    while (k < tokens.length && k < 4 && (yesNoSets.no.has(tokens[k]) || yesNoSets.filler.has(tokens[k]) || SAHI.has(tokens[k]))) {
      if (yesNoSets.no.has(tokens[k])) sawNo = true;
      k++;
    }
    if (!sawNo || k >= tokens.length) return null;
    const rest = tokens.slice(k).join(' ');
    return /\d|\S/.test(rest) ? rest : null;
  }

  const api = { parse, findMember, amountOf, yesNo, correction, normalizeText, normalizeWord, readNumber, levenshtein, romanize, phoneticKey, cleanName, KEYWORDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BaithakParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
