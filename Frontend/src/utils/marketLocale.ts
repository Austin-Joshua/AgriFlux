// Authentic multilingual display glossary for verified commodities,
// states, districts, mandis, crops, and vegetation statuses across all 6 supported languages.
// Canonical English strings are ALWAYS preserved in API params, <option value>, and CSV exports.

type LangCode = 'en' | 'hi' | 'ta' | 'te' | 'kn' | 'ml';
type Entry = Record<Exclude<LangCode, 'en'>, string>;

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+(rm|apmc|market|mandi|yard|regulated)\b/gi, '')
    .trim();

const COMMODITY_GLOSSARY: Record<string, Entry> = {
  'black pepper': { hi: 'काली मिर्च', ta: 'கருமிளகு', te: 'నల్ల మిరియాలు', kn: 'ಕರಿಮೆಣಸು', ml: 'കുരുമുളക്' },
  'pepper garbled': { hi: 'काली मिर्च (गार्बल्ड)', ta: 'கருமிளகு (தரம்)', te: 'నల్ల మిరియాలు', kn: 'ಕರಿಮೆಣಸು', ml: 'കുരുമുളക്' },
  'pepper ungarbled': { hi: 'काली मिर्च (अनगार्बल्ड)', ta: 'கருமிளகு (சாதாரணம்)', te: 'నల్ల మిరియాలు', kn: 'ಕರಿಮೆಣಸು', ml: 'കുരുമുളക്' },
  'paddy': { hi: 'धान', ta: 'நெல்', te: 'వరి', kn: 'ಭತ್ತ', ml: 'നെല്ല്' },
  'paddy(dhan)(common)': { hi: 'धान (सामान्य)', ta: 'நெல் (சாதாரணம்)', te: 'వరి (సాధారణ)', kn: 'ಭತ್ತ (ಸಾಮಾನ್ಯ)', ml: 'നെല്ല് (സാധാരണ)' },
  'rice': { hi: 'चावल', ta: 'அரிசி', te: 'బియ్యం', kn: 'ಅಕ್ಕಿ', ml: 'അരി' },
  'wheat': { hi: 'गेहूँ', ta: 'கோதுமை', te: 'గోధుమ', kn: 'ಗೋಧಿ', ml: 'ഗോതമ്പ്' },
  'maize': { hi: 'मक्का', ta: 'மக்காச்சோளம்', te: 'మొక్కజొన్న', kn: 'ಮೆಕ್ಕೆಜೋಳ', ml: 'ചോളം' },
  'cotton': { hi: 'कपास', ta: 'பருத்தி', te: 'పత్తి', kn: 'ಹತ್ತಿ', ml: 'പരുത്തി' },
  'sugarcane': { hi: 'गन्ना', ta: 'கரும்பு', te: 'చెరకు', kn: 'ಕಬ್ಬು', ml: 'കരിമ്പ്' },
  'groundnut': { hi: 'मूंगफली', ta: 'நிலக்கடலை', te: 'వేరుశెనగ', kn: 'ಕಡಲೆಕಾಯಿ', ml: 'നിലക്കടല' },
  'sesamum': { hi: 'तिल', ta: 'எள்', te: 'నువ్వులు', kn: 'ಎಳ್ಳು', ml: 'എള്ള്' },
  'coconut': { hi: 'नारियल', ta: 'தேங்காய்', te: 'కొబ్బరి', kn: 'ತೆಂಗಿನಕಾಯಿ', ml: 'തേങ്ങ' },
  'copra': { hi: 'खोपरा', ta: 'கொப்பரைத் தேங்காய்', te: 'కొబ్బరి (కొప్రా)', kn: 'ಕೊಬ್ಬರಿ', ml: 'കൊപ്ര' },
  'banana': { hi: 'केला', ta: 'வாழைப்பழம்', te: 'అరటిపండు', kn: 'ಬಾಳೆಹಣ್ಣು', ml: 'വാഴപ്പഴം' },
  'banana - green': { hi: 'कच्चा केला', ta: 'வாழைக்காய்', te: 'పచ్చి అరటి', kn: 'ಬಾಳೆಕಾಯಿ', ml: 'പച്ചക്കായ' },
  'mango': { hi: 'आम', ta: 'மாம்பழம்', te: 'మామిడిపండు', kn: 'ಮಾವಿನಹಣ್ಣು', ml: 'മാങ്ങ' },
  'apple': { hi: 'सेब', ta: 'ஆப்பிள்', te: 'ఆపిల్', kn: 'ಸೇಬು', ml: 'ആപ്പിൾ' },
  'orange': { hi: 'संतरा', ta: 'ஆரஞ்சு', te: 'నారింజ', kn: 'ಕಿತ್ತಳೆ', ml: 'ഓറഞ്ച്' },
  'grapes': { hi: 'अंगूर', ta: 'திராட்சை', te: 'ద్రాక్ష', kn: 'ದ್ರಾಕ್ಷಿ', ml: 'മുന്തിരി' },
  'papaya': { hi: 'पपीता', ta: 'பப்பாளி', te: 'బొప్పాయి', kn: 'ಪಪ್ಪಾಯಿ', ml: 'പപ്പായ' },
  'guava': { hi: 'अमरूद', ta: 'கொய்யா', te: 'జామ', kn: 'ಸೀಬೆ', ml: 'പേരക്ക' },
  'pomegranate': { hi: 'अनार', ta: 'மாதுளை', te: 'దానిమ్మ', kn: 'ದಾಳಿಂಬೆ', ml: 'മാതളനാരങ്ങ' },
  'watermelon': { hi: 'तरबूज़', ta: 'தர்பூசணி', te: 'పుచ్చకాయ', kn: 'ಕಲ್ಲಂಗಡಿ', ml: 'തണ്ണിമത്തൻ' },
  'pineapple': { hi: 'अनानास', ta: 'அன்னாசி', te: 'అనాస', kn: 'ಅನಾನಸ್', ml: 'കൈതച്ചക്ക' },
  'lemon': { hi: 'नींबू', ta: 'எலுமிச்சை', te: 'నిమ్మకాయ', kn: 'ನಿಂಬೆಹಣ್ಣು', ml: 'നാരങ്ങ' },
  'lime': { hi: 'नींबू', ta: 'எலுமிச்சை', te: 'నిమ్మకాయ', kn: 'ನಿಂಬೆ', ml: 'ചെറുനാരങ്ങ' },
  'tomato': { hi: 'टमाटर', ta: 'தக்காளி', te: 'టమాటా', kn: 'ಟೊಮೆಟೊ', ml: 'തക്കാളി' },
  'onion': { hi: 'प्याज़', ta: 'வெங்காயம்', te: 'ఉల్లిపాయ', kn: 'ಈರುಳ್ಳಿ', ml: 'സവാള' },
  'onion green': { hi: 'हरा प्याज़', ta: 'பச்சை வெங்காயம்', te: 'ఉల్లికాడలు', kn: 'ಈರುಳ್ಳಿ ಹೂವು', ml: 'ഉള്ളിത്തണ്ട്' },
  'small onion': { hi: 'छोटा प्याज़', ta: 'சின்ன வெங்காயம்', te: 'చిన్న ఉల్లిపాయ', kn: 'ಸಣ್ಣ ಈರುಳ್ಳಿ', ml: 'ചെറിയ ഉള്ളി' },
  'potato': { hi: 'आलू', ta: 'உருளைக்கிழங்கு', te: 'బంగాళదుంప', kn: 'ಆಲೂಗಡ್ಡೆ', ml: 'ഉരുളക്കിഴങ്ങ്' },
  'brinjal': { hi: 'बैंगन', ta: 'கத்திரிக்காய்', te: 'వంకాయ', kn: 'ಬದನೆಕಾಯಿ', ml: 'വഴുതനങ്ങ' },
  'bhindi': { hi: 'भिंडी', ta: 'வெண்டைக்காய்', te: 'బెండకాయ', kn: 'ಬೆಂಡೆಕಾಯಿ', ml: 'വെണ്ടയ്ക്ക' },
  'lady finger': { hi: 'भिंडी', ta: 'வெண்டைக்காய்', te: 'బెండకాయ', kn: 'ಬೆಂಡೆಕಾಯಿ', ml: 'വെണ്ടയ്ക്ക' },
  'drumstick': { hi: 'सहजन', ta: 'முருங்கைக்காய்', te: 'మునగకాయ', kn: 'ನುಗ್ಗೆಕಾಯಿ', ml: 'മുരിങ്ങക്ക' },
  'cabbage': { hi: 'पत्ता गोभी', ta: 'முட்டைக்கோஸ்', te: 'క్యాబేజీ', kn: 'ಎಲೆಕೋಸು', ml: 'കാബേജ്' },
  'cauliflower': { hi: 'फूलगोभी', ta: 'காலிஃபிளவர்', te: 'కాలీఫ్లవర్', kn: 'ಹೂಕೋಸು', ml: 'കോളിഫ്ളവർ' },
  'carrot': { hi: 'गाजर', ta: 'கேரட்', te: 'క్యారెట్', kn: 'ಕ್ಯಾರೆಟ್', ml: 'കാരറ്റ്' },
  'beetroot': { hi: 'चुकंदर', ta: 'பீட்ரூட்', te: 'బీట్‌రూట్', kn: 'ಬೀಟ್‌ರೂಟ್', ml: 'ബീറ്റ്റൂട്ട്' },
  'beans': { hi: 'बीन्स', ta: 'பீன்ஸ்', te: 'బీన్స్', kn: 'ಬೀನ್ಸ್', ml: 'ബീൻസ്' },
  'bitter gourd': { hi: 'करेला', ta: 'பாகற்காய்', te: 'కాకరకాయ', kn: 'ಹಾಗಲಕಾಯಿ', ml: 'പാവയ്ക്ക' },
  'bottle gourd': { hi: 'लौकी', ta: 'சுரைக்காய்', te: 'సొరకాయ', kn: 'ಸೋರೆಕಾಯಿ', ml: 'ചുരയ്ക്ക' },
  'ridge gourd': { hi: 'तुरई', ta: 'பீர்க்கங்காய்', te: 'బీరకాయ', kn: 'ಹೀರೆಕಾಯಿ', ml: 'പീച്ചിങ്ങ' },
  'snake gourd': { hi: 'चिचिंडा', ta: 'புடலங்காய்', te: 'పొట్లకాయ', kn: 'ಪಡವಲಕಾಯಿ', ml: 'പടവലങ്ങ' },
  'pumpkin': { hi: 'कद्दू', ta: 'பூசணிக்காய்', te: 'గుమ్మడికాయ', kn: 'ಕುಂಬಳಕಾಯಿ', ml: 'മത്തങ്ങ' },
  'tapioca': { hi: 'साबूदाना कंद', ta: 'மரவள்ளிக்கிழங்கு', te: 'కర్రపెండలం', kn: 'ಮರಗೆಣಸು', ml: 'കപ്പ' },
  'chilli': { hi: 'मिर्च', ta: 'மிளகாய்', te: 'మిర్చి', kn: 'ಮೆಣಸಿನಕಾಯಿ', ml: 'മുളക്' },
  'green chilli': { hi: 'हरी मिर्च', ta: 'பச்சை மிளகாய்', te: 'పచ్చిమిర్చి', kn: 'ಹಸಿಮೆಣಸಿನಕಾಯಿ', ml: 'പച്ചമുളക്' },
  'dry chillies': { hi: 'सूखी मिर्च', ta: 'காய்ந்த மிளகாய்', te: 'ఎండు మిర్చి', kn: 'ಒಣ ಮೆಣಸಿನಕಾಯಿ', ml: 'വറ്റൽ മുളക്' },
  'turmeric': { hi: 'हल्दी', ta: 'மஞ்சள்', te: 'పసుపు', kn: 'ಅರಿಶಿನ', ml: 'മഞ്ഞൾ' },
  'ginger': { hi: 'अदरक', ta: 'இஞ்சி', te: 'అల్లం', kn: 'ಶುಂಠಿ', ml: 'ഇഞ്ചി' },
  'ginger(dry)': { hi: 'सोंठ (सूखी अदरक)', ta: 'சுக்கு (உலர் இஞ்சி)', te: 'శొంఠి', kn: 'ಒಣ ಶುಂಠಿ', ml: 'ചുക്ക്' },
  'garlic': { hi: 'लहसुन', ta: 'பூண்டு', te: 'వెల్లుల్లి', kn: 'ಬೆಳ್ಳುಳ್ಳಿ', ml: 'വെളുത്തുള്ളി' },
  'coriander': { hi: 'धनिया', ta: 'கொத்தமல்லி', te: 'కొత్తిమీర', kn: 'ಕೊತ್ತಂಬರಿ', ml: 'മല്ലി' },
  'cumin': { hi: 'जीरा', ta: 'சீரகம்', te: 'జీలకర్ర', kn: 'ಜೀರಿಗೆ', ml: 'ജീരകം' },
  'cardamom': { hi: 'इलायची', ta: 'ஏலக்காய்', te: 'యాలకులు', kn: 'ಏಲಕ್ಕಿ', ml: 'ഏലക്ക' },
  'arecanut': { hi: 'सुपारी', ta: 'பாக்கு', te: 'పోక', kn: 'ಅಡಿಕೆ', ml: 'അടയ്ക്ക' },
  'coffee': { hi: 'कॉफ़ी', ta: 'காபி', te: 'కాఫీ', kn: 'ಕಾಫಿ', ml: 'കാപ്പി' },
  'black gram': { hi: 'उड़द दाल', ta: 'உளுந்து', te: 'మినుములు', kn: 'ಉದ್ದಿನಬೇಳೆ', ml: 'ഉഴുന്ന്' },
  'green gram': { hi: 'मूंग दाल', ta: 'பாசிப்பயறு', te: 'పెసలు', kn: 'ಹೆಸರುಕಾಳು', ml: 'ചെറുപയർ' },
  'red gram': { hi: 'अरहर / तुअर', ta: 'துவரம் பருப்பு', te: 'కందులు', kn: 'ತೊಗರಿಬೇಳೆ', ml: 'തുവരപ്പരിപ്പ്' },
  'bengal gram': { hi: 'चना', ta: 'கொண்டைக்கடலை', te: 'శనగలు', kn: 'ಕಡಲೆಕಾಳು', ml: 'കടല' },
  'jaggery': { hi: 'गुड़', ta: 'வெல்லம்', te: 'బెల్లం', kn: 'ಬೆಲ್ಲ', ml: 'ശർക്കര' },
  'mustard': { hi: 'सरसों', ta: 'கடுகு', te: 'ఆవాలు', kn: 'ಸಾಸಿವೆ', ml: 'കടുക്' },
  'rubber': { hi: 'रबर', ta: 'ரப்பர்', te: 'రబ్బరు', kn: 'ರಬ್ಬರ್', ml: 'റബ്ബർ' },
  'elephant yam': { hi: 'सूरन', ta: 'சேனைக்கிழங்கு', te: 'కందగడ్డ', kn: 'ಸುವರ್ಣಗಡ್ಡೆ', ml: 'ചേന' },
  'colocasia': { hi: 'अरबी', ta: 'சேப்பங்கிழங்கு', te: 'చేమగడ్డ', kn: 'ಕೆಸುವಿನ ಗಡ್ಡೆ', ml: 'ചേമ്പ്' },
  'yam': { hi: 'रतालू / सूरन', ta: 'சேனைக்கிழங்கு', te: 'పెండలం / కంద', kn: 'ಗೆಣಸು', ml: 'ചേന' },
  'yam(ratalu)': { hi: 'रतालू', ta: 'சேனைக்கிழங்கு', te: 'పెండలం', kn: 'ಗೆಣಸು', ml: 'കാച്ചിൽ' },
  'mango(raw-ripe)': { hi: 'आम (कच्चा-पका)', ta: 'மாங்காய் / மாம்பழம்', te: 'మామిడి (పచ్చి-పండు)', kn: 'ಮಾವಿನಕಾಯಿ', ml: 'മാങ്ങ' },
  'snakeguard': { hi: 'चिचिंडा', ta: 'புடலங்காய்', te: 'పొట్లకాయ', kn: 'ಪಡವಲಕಾಯಿ', ml: 'പടവലങ്ങ' },
  'indian beans(seam)': { hi: 'सेम की फली', ta: 'அவரைக்காய்', te: 'చిక్కుడుకాయ', kn: 'ಅವರೆಕಾಯಿ', ml: 'അമരയ്ക്ക' },
  'green avare(w)': { hi: 'हरी सेम', ta: 'பச்சை அவரை', te: 'పచ్చి చిక్కుడు', kn: 'ಹಸಿ ಅವರೆ', ml: 'പച്ച അമര' },
  'cowpea(veg)': { hi: 'लोबिया (सब्जी)', ta: 'தட்டைப்பயறு / காராமணி', te: 'బొబ్బర్లు', kn: 'ಅಲಸಂದೆ', ml: 'വൻപയർ' },
  'sweet corn': { hi: 'मीठा मक्का', ta: 'இனிப்புச் சோளம்', te: 'స్వీట్ కార్న్', kn: 'ಸಿಹಿ ಜೋಳ', ml: 'സ്വീറ്റ് കോൺ' },
  'custard apple(sharifa)': { hi: 'शरीफा', ta: 'சீதாப்பழம்', te: 'సీతాఫలం', kn: 'ಸೀತಾಫಲ', ml: 'സീതപ്പഴം' },
  'cucumbar(kheera)': { hi: 'खीरा', ta: 'வெள்ளரிக்காய்', te: 'దోసకాయ', kn: 'ಸೌತೆಕಾಯಿ', ml: 'വെള്ളരിക്ക' },
  'cucumber': { hi: 'खीरा', ta: 'வெள்ளரிக்காய்', te: 'దోసకాయ', kn: 'ಸೌತೆಕಾಯಿ', ml: 'വെള്ളരിക്ക' },
  'radish': { hi: 'मूली', ta: 'முள்ளங்கி', te: 'ముల్లంగి', kn: 'ಮೂಲಂಗಿ', ml: 'മുള്ളങ്കി' },
  'spinach': { hi: 'पालक', ta: 'பசலைக்கீரை', te: 'పాలకూర', kn: 'ಪಾಲಕ್', ml: 'ചീര' },
  'capsicum': { hi: 'शिमला मिर्च', ta: 'குடைமிளகாய்', te: 'క్యాప్సికం', kn: 'ದೊಣ್ಣೆ ಮೆಣಸಿನಕಾಯಿ', ml: 'ക്യാപ്സിക്കം' },
  'soybean': { hi: 'सोयाबीन', ta: 'சோயாபீன்', te: 'సోయాబీన్', kn: 'ಸೋಯಾಬೀನ್', ml: 'സോയാബീൻ' },
  'corn': { hi: 'मक्का', ta: 'மக்காச்சோளம்', te: 'మొక్కజొన్న', kn: 'ಮೆಕ್ಕೆಜೋಳ', ml: 'ചോളം' },
  'millet': { hi: 'बाजरा / रागी', ta: 'சிறுதானியம்', te: 'చిరుధాన్యాలు', kn: 'ಸಿರಿಧಾನ್ಯ', ml: 'ചെറുധാന്യങ്ങൾ' },
  'millet (ragi / bajra)': { hi: 'बाजरा / रागी', ta: 'கேழ்வரகு / கம்பு', te: 'రాగి / సజ్జ', kn: 'ರಾಗಿ / ಸಜ್ಜೆ', ml: 'റാഗി / കമ്പം' },
  'pulses (black gram / green gram)': { hi: 'दालें (उड़द / मूंग)', ta: 'பருப்பு (உளுந்து / பாசிப்பயறு)', te: 'పప్పుధాన్యాలు (మినుములు / పెసలు)', kn: 'ಬೇಳೆಕಾಳುಗಳು (ಉದ್ದು / ಹೆಸರು)', ml: 'പയർവർഗ്ഗങ്ങൾ (ഉഴുന്ന് / ചെറുപയർ)' },
  'other': { hi: 'अन्य', ta: 'பிற', te: 'ఇతర', kn: 'ಇತರ', ml: 'മറ്റുള്ളവ' },
};

const PLACE_GLOSSARY: Record<string, Entry> = {
  // States
  'tamil nadu': { hi: 'तमिलनाडु', ta: 'தமிழ்நாடு', te: 'తమిళనాడు', kn: 'ತಮಿಳುನಾಡು', ml: 'തമിഴ്നാട്' },
  'kerala': { hi: 'केरल', ta: 'கேரளா', te: 'కేరళ', kn: 'ಕೇರಳ', ml: 'കേരളം' },
  'karnataka': { hi: 'कर्नाटक', ta: 'கர்நாடகா', te: 'కర్ణాటక', kn: 'ಕರ್ನಾಟಕ', ml: 'കർണാടക' },
  'andhra pradesh': { hi: 'आंध्र प्रदेश', ta: 'ஆந்திரப் பிரதேசம்', te: 'ఆంధ్రప్రదేశ్', kn: 'ಆಂಧ್ರಪ್ರದೇಶ', ml: 'ആന്ധ്രാപ്രദേശ്' },
  'telangana': { hi: 'तेलंगाना', ta: 'தெலுங்கானா', te: 'తెలంగాణ', kn: 'ತೆಲಂಗಾಣ', ml: 'തെലങ്കാന' },
  'maharashtra': { hi: 'महाराष्ट्र', ta: 'மகாராஷ்டிரா', te: 'మహారాష్ట్ర', kn: 'ಮಹಾರಾಷ್ಟ್ರ', ml: 'മഹാരാഷ്ട്ര' },
  'gujarat': { hi: 'गुजरात', ta: 'குஜராத்', te: 'గుజరాత్', kn: 'ಗುಜರಾತ್', ml: 'ഗുജറാത്ത്' },
  'punjab': { hi: 'पंजाब', ta: 'பஞ்சாப்', te: 'పంజాబ్', kn: 'ಪಂಜಾಬ್', ml: 'പഞ്ചാബ്' },
  'haryana': { hi: 'हरियाणा', ta: 'ஹரியானா', te: 'హర్యానా', kn: 'ಹರಿಯಾಣ', ml: 'ഹരിയാന' },
  'uttar pradesh': { hi: 'उत्तर प्रदेश', ta: 'உத்தரப் பிரதேசம்', te: 'ఉత్తరప్రదేశ్', kn: 'ಉತ್ತರ ಪ್ರದೇಶ', ml: 'ഉത്തർപ്രദേശ്' },
  'madhya pradesh': { hi: 'मध्य प्रदेश', ta: 'மத்தியப் பிரதேசம்', te: 'మధ్యప్రదేశ్', kn: 'ಮಧ್ಯಪ್ರದೇಶ', ml: 'മധ്യപ്രദേശ്' },
  'rajasthan': { hi: 'राजस्थान', ta: 'ராஜஸ்தான்', te: 'రాజస్థాన్', kn: 'ರಾಜಸ್ಥಾನ', ml: 'രാജസ്ഥാൻ' },
  'west bengal': { hi: 'पश्चिम बंगाल', ta: 'மேற்கு வங்காளம்', te: 'పశ్చిమ బెంగాల్', kn: 'ಪಶ್ಚಿಮ ಬಂಗಾಳ', ml: 'പശ്ചിമ ബംഗാൾ' },
  'bihar': { hi: 'बिहार', ta: 'பீகார்', te: 'బీహార్', kn: 'ಬಿಹಾರ', ml: 'ബീഹാർ' },
  'odisha': { hi: 'ओडिशा', ta: 'ஒடிசா', te: 'ఒడిశా', kn: 'ಒಡಿಶಾ', ml: 'ഒഡീഷ' },
  // Tamil Nadu Districts & Major Mandis
  'perambalur': { hi: 'पेरम्बलूर', ta: 'பெரம்பலூர்', te: 'పెరంబలూర్', kn: 'ಪೆರಂಬಲೂರು', ml: 'പെരമ്പല്ലൂർ' },
  'ariyalur': { hi: 'अरियालूर', ta: 'அரியலூர்', te: 'అరియాలూర్', kn: 'ಅರಿಯಲೂರು', ml: 'അരിയലൂർ' },
  'chennai': { hi: 'चेन्नई', ta: 'சென்னை', te: 'చెన్నై', kn: 'ಚೆನ್ನೈ', ml: 'ചെന്നൈ' },
  'coimbatore': { hi: 'कोयंबटूर', ta: 'கோயம்புத்தூர்', te: 'కోయంబత్తూర్', kn: 'ಕೊಯಮತ್ತೂರು', ml: 'കോയമ്പത്തൂർ' },
  'madurai': { hi: 'मदुरै', ta: 'மதுரை', te: 'మధురై', kn: 'ಮಧುರೈ', ml: 'മധുര' },
  'thanjavur': { hi: 'तंजावुर', ta: 'தஞ்சாவூர்', te: 'తంజావూరు', kn: 'ತಂಜಾವೂರು', ml: 'തഞ്ചാവൂർ' },
  'tiruchirappalli': { hi: 'तिरुचिरापल्ली', ta: 'திருச்சிராப்பள்ளி', te: 'తిరుచిరాపల్లి', kn: 'ತಿರುಚಿರಾಪಳ್ಳಿ', ml: 'തിരുച്ചിറപ്പള്ളി' },
  'trichy': { hi: 'त्रिची', ta: 'திருச்சி', te: 'త్రిచి', kn: 'ತಿರುಚಿ', ml: 'തിരുച്ചി' },
  'salem': { hi: 'सेलम', ta: 'சேலம்', te: 'సేలం', kn: 'ಸೇಲಂ', ml: 'സേലം' },
  'erode': { hi: 'इरोड', ta: 'ஈரோடு', te: 'ఈరోడ్', kn: 'ಈರೋಡ್', ml: 'ഈറോഡ്' },
  'vellore': { hi: 'वेल्लोर', ta: 'வேலூர்', te: 'వేలూరు', kn: 'ವೇಲೂರು', ml: 'വെല്ലൂർ' },
  'dindigul': { hi: 'डिंडीगुल', ta: 'திண்டுக்கல்', te: 'దిండిగల్', kn: 'ದಿಂಡಿಗಲ್', ml: 'ദിണ്ടിഗൽ' },
  'karur': { hi: 'करूर', ta: 'கரூர்', te: 'కరూర్', kn: 'ಕರೂರು', ml: 'കരൂർ' },
  'cuddalore': { hi: 'कुड्डालोर', ta: 'கடலூர்', te: 'కడలూరు', kn: 'ಕಡಲೂರು', ml: 'കടലൂർ' },
  'chengalpattu': { hi: 'चेंगलपट्टू', ta: 'செங்கல்பட்டு', te: 'చెంగల్పట్టు', kn: 'ಚೆಂಗಲ್ಪಟ್ಟು', ml: 'ചെങ്കൽപ്പട്ട്' },
  'dharmapuri': { hi: 'धर्मपुरी', ta: 'தருமபுரி', te: 'ధర్మపురి', kn: 'ಧರ್ಮಪುರಿ', ml: 'ധർമ്മപുരി' },
  'kallakurichi': { hi: 'कल्लाकुरिची', ta: 'கள்ளக்குறிச்சி', te: 'కళ్లకురిచి', kn: 'ಕಲ್ಲಕುರಿಚಿ', ml: 'കള്ളക്കുറിച്ചി' },
  'kanchipuram': { hi: 'कांचीपुरम', ta: 'காஞ்சிபுரம்', te: 'కాంచీపురం', kn: 'ಕಾಂಚೀಪುರಂ', ml: 'കാഞ്ചീപുരം' },
  'kanyakumari': { hi: 'कन्याकुमारी', ta: 'கன்னியாகுமரி', te: 'కన్యాకుమారి', kn: 'ಕನ್ಯಾಕುಮಾರಿ', ml: 'കന്യാകുമാരി' },
  'krishnagiri': { hi: 'कृष्णागिरी', ta: 'கிருஷ்ணகிரி', te: 'కృష్ణగిరి', kn: 'ಕೃಷ್ಣಗಿರಿ', ml: 'കൃഷ്ണഗിരി' },
  'mayiladuthurai': { hi: 'मयिलादुथुराई', ta: 'மயிலாடுதுறை', te: 'మైలాడుతురై', kn: 'ಮಯಿಲಾಡುತುರೈ', ml: 'മയിലാടുതുറൈ' },
  'nagapattinam': { hi: 'नागपट्टिनम', ta: 'நாகப்பட்டினம்', te: 'నాగపట్నం', kn: 'ನಾಗಪಟ್ಟಣಂ', ml: 'നാഗപട്ടണം' },
  'namakkal': { hi: 'नामक्कल', ta: 'நாமக்கல்', te: 'నామక్కల్', kn: 'ನಾಮಕ್ಕಲ್', ml: 'നാമക്കൽ' },
  'nilgiris': { hi: 'नीलगिरी', ta: 'நீலகிரி', te: 'నీలగిరి', kn: 'ನೀಲಗಿರಿ', ml: 'നീലഗിരി' },
  'pudukkottai': { hi: 'पुदुक्कोट्टई', ta: 'புதுக்கோட்டை', te: 'పుదుక్కోట్టై', kn: 'ಪುದುಕೋಟೆ', ml: 'പുതുക്കോട്ട' },
  'ramanathapuram': { hi: 'रामनाथपुरम', ta: 'ராமநாதபுரம்', te: 'రామనాథపురం', kn: 'ರಾಮನಾಥಪುರಂ', ml: 'രാമനാഥപുരം' },
  'ranipet': { hi: 'रानीपेट', ta: 'ராணிப்பேட்டை', te: 'రాణిపేట', kn: 'ರಾಣಿಪೇಟೆ', ml: 'റാണിപേട്ട്' },
  'sivaganga': { hi: 'शिवगंगा', ta: 'சிவகங்கை', te: 'శివగంగ', kn: 'ಶಿವಗಂಗಾ', ml: 'ശിവഗംഗ' },
  'tenkasi': { hi: 'तेनकासी', ta: 'தென்காசி', te: 'తెంకాశి', kn: 'ತೆಂಕಾಸಿ', ml: 'തെങ്കാശി' },
  'theni': { hi: 'थेनी', ta: 'தேனி', te: 'తేని', kn: 'ತೇನಿ', ml: 'തേനി' },
  'thoothukudi': { hi: 'तूतीकोरिन', ta: 'தூத்துக்குடி', te: 'తూత్తుకుడి', kn: 'ತೂತ್ತುಕುಡಿ', ml: 'തൂത്തുക്കുടി' },
  'tirunelveli': { hi: 'तिरुनेलवेली', ta: 'திருநெல்வேலி', te: 'తిరునెల్వేలి', kn: 'ತಿರುನೆಲ್ವೇಲಿ', ml: 'തിരുനെൽവേലി' },
  'tirupathur': { hi: 'तिरुपत्तूर', ta: 'திருப்பத்தூர்', te: 'తిరుపత్తూర్', kn: 'ತಿರುಪತ್ತೂರು', ml: 'തിരുപ്പത്തൂർ' },
  'tiruppur': { hi: 'तिरुपुर', ta: 'திருப்பூர்', te: 'తిరుప్పూర్', kn: 'ತಿರುಪ್ಪೂರು', ml: 'തിരുപ്പൂർ' },
  'tiruvallur': { hi: 'तिरुवल्लुर', ta: 'திருவள்ளூர்', te: 'తిరువళ్ళూరు', kn: 'ತಿರುವಳ್ಳೂರು', ml: 'തിരുവള്ളൂർ' },
  'tiruvannamalai': { hi: 'तिरुवन्नामलाई', ta: 'திருவண்ணாமலை', te: 'తిరువణ్ణామలై', kn: 'ತಿರುವಣ್ಣಾಮಲೈ', ml: 'തിരുവണ്ണാമലൈ' },
  'thiruvarur': { hi: 'तिरुवरूर', ta: 'திருவாரூர்', te: 'తిరువారూర్', kn: 'ತಿರುವಾರೂರು', ml: 'തിരുവാരൂർ' },
  'villupuram': { hi: 'विल्लुपुरम', ta: 'விழுப்புரம்', te: 'విలుప్పురం', kn: 'ವಿಳುಪ್ಪುರಂ', ml: 'വില്ലുപുരം' },
  'thiruvallur': { hi: 'तिरुवल्लुर', ta: 'திருவள்ளூர்', te: 'తిరువళ్ళూరు', kn: 'ತಿರುವಳ್ಳೂರು', ml: 'തിരുവള്ളൂർ' },
  'thiruchirappalli': { hi: 'तिरुचिरापल्ली', ta: 'திருச்சிராப்பள்ளி', te: 'తిరుచిరాపల్లి', kn: 'ತಿರುಚಿರಾಪಳ್ಳಿ', ml: 'തിരുച്ചിറപ്പള്ളി' },
  'thiruppur': { hi: 'तिरुपुर', ta: 'திருப்பூர்', te: 'తిరుప్పూర్', kn: 'ತಿರುಪ್ಪೂರು', ml: 'തിരുപ്പൂർ' },
  'ulundurpet': { hi: 'उलुंदुरपेट', ta: 'உளுந்தூர்பேட்டை', te: 'ఉలుందూర్‌పేట', kn: 'ಉಳುಂದೂರ್‌ಪೇಟೆ', ml: 'ഉളുന്ദൂർപേട്ട' },
  'thuraiyur': { hi: 'तुरैयुर', ta: 'துறையூர்', te: 'తురైయూర్', kn: 'ತುರೈಯೂರು', ml: 'തുറൈയൂർ' },
  'pennagaram': { hi: 'पेन्नागरम', ta: 'பென்னாகரம்', te: 'పెన్నాగరం', kn: 'ಪೆನ್ನಾಗರಂ', ml: 'പെന്നാഗരം' },
  'palacode': { hi: 'पलाकोड', ta: 'பாலக்கோடு', te: 'పాలకోడ్', kn: 'ಪಾಲಕೋಡ್', ml: 'പാലക്കോട്' },
  'perundurai': { hi: 'पेरुंदुरई', ta: 'பெருந்துறை', te: 'పెరుందురై', kn: 'ಪೆರುಂದುರೈ', ml: 'പെരുന്തുറൈ' },
  'puducherry': { hi: 'पुदुचेरी', ta: 'புதுச்சேரி', te: 'పుదుచ్చేరి', kn: 'ಪುದುಚೇರಿ', ml: 'പുതുച്ചേരി' },
  'pondicherry': { hi: 'पुदुचेरी', ta: 'புதுச்சேரி', te: 'పుదుచ్చేరి', kn: 'ಪುದುಚೇರಿ', ml: 'പുതുച്ചേരി' },
  'tuticorin': { hi: 'तूतीकोरिन', ta: 'தூத்துக்குடி', te: 'తూత్తుకుడి', kn: 'ತೂತ್ತುಕುಡಿ', ml: 'തൂത്തുക്കുടി' },
  'atru': { hi: 'अटरू', ta: 'அட்ரூ', te: 'అట్రు', kn: 'ಅಟ್ರು', ml: 'അട്രു' },
  'baran': { hi: 'बारां', ta: 'பாரன்', te: 'బారన్', kn: 'ಬಾರನ್', ml: 'ബാരൻ' },
  'batala': { hi: 'बटाला', ta: 'படாலா', te: 'బటాలా', kn: 'ಬಟಾಲಾ', ml: 'ബട്ടാല' },
  'gurdaspur': { hi: 'गुरदासपुर', ta: 'குர்தாஸ்பூர்', te: 'గుర్దాస్‌పూర్', kn: 'ಗುರ್ದಾಸ್‌ಪುರ', ml: 'ഗുർദാസ്പൂർ' },
  'india': { hi: 'भारत', ta: 'இந்தியா', te: 'భారతదేశం', kn: 'ಭಾರತ', ml: 'ഇന്ത്യ' },
  'virudhunagar': { hi: 'विरुधुनगर', ta: 'விருதுநகர்', te: 'విరుధునగర్', kn: 'ವಿರುಧುನಗರ', ml: 'വിരുദുനഗർ' },
  // Kerala Districts & Mandis
  'ernakulam': { hi: 'एर्नाकुलम', ta: 'எர்ணாகுளம்', te: 'ఎర్నాకులం', kn: 'ಎರ್ನಾಕುಲಂ', ml: 'എറണാകുളം' },
  'kochi': { hi: 'कोच्चि', ta: 'கொச்சி', te: 'కొచ్చి', kn: 'ಕೊಚ್ಚಿ', ml: 'കൊച്ചി' },
  'thrissur': { hi: 'त्रिशूर', ta: 'திருச்சூர்', te: 'త్రిస్సూర్', kn: 'ತ್ರಿಶೂರ್', ml: 'തൃശ്ശൂർ' },
  'kozhikode': { hi: 'कोझिकोड', ta: 'கோழிக்கோடு', te: 'కోజికోడ్', kn: 'ಕೋಝಿಕೋಡ್', ml: 'കോഴിക്കോട്' },
  'thiruvananthapuram': { hi: 'तिरुवनंतपुरम', ta: 'திருவனந்தபுரம்', te: 'తిరువనంతపురం', kn: 'ತಿರುವನಂತಪುರಂ', ml: 'തിരുവനന്തപുരം' },
  'palakkad': { hi: 'पलक्कड़', ta: 'பாலக்காடு', te: 'పాలక్కాడ్', kn: 'ಪಾಲಕ್ಕಾಡ್', ml: 'പാലക്കാട്' },
  'malappuram': { hi: 'मलप्पुरम', ta: 'மலப்புரம்', te: 'మలప్పురం', kn: 'ಮಲಪ್ಪುರಂ', ml: 'മലപ്പുറം' },
  'kannur': { hi: 'कन्नूर', ta: 'கண்ணூர்', te: 'కన్నూర్', kn: 'ಕಣ್ಣೂರು', ml: 'കണ്ണൂർ' },
  'kollam': { hi: 'कोल्लम', ta: 'கொல்லம்', te: 'కొల్లం', kn: 'ಕೊಲ್ಲಂ', ml: 'കൊല്ലം' },
  'kottayam': { hi: 'कोट्टायम', ta: 'கோட்டயம்', te: 'కొట్టాయం', kn: 'ಕೊಟ್ಟಾಯಂ', ml: 'കോട്ടയം' },
  'alappuzha': { hi: 'अलाप्पुझा', ta: 'ஆலப்புழா', te: 'అలప్పుజ', kn: 'ಆಲಪ್ಪುಳ', ml: 'ആലപ്പുഴ' },
  'idukki': { hi: 'इडुक्की', ta: 'இடுக்கி', te: 'ఇడుక్కి', kn: 'ಇಡುಕ್ಕಿ', ml: 'ഇടുക്കി' },
  'wayanad': { hi: 'वायनाड', ta: 'வயநாடு', te: 'వయనాడ్', kn: 'ವಯನಾಡ್', ml: 'വയനാട്' },
  'kasaragod': { hi: 'कासरगोड', ta: 'காசர்கோடு', te: 'కాసరగోడ్', kn: 'ಕಾಸರಗೋಡು', ml: 'കാസർഗോഡ്' },
  'pathanamthitta': { hi: 'पथानामथिट्टा', ta: 'பத்தனம்திட்டா', te: 'పతనంతిట్ట', kn: 'ಪತ್ತನಂತಿಟ್ಟ', ml: 'പത്തനംതിട്ട' },
  'angamaly': { hi: 'अंगमाली', ta: 'அங்கமாலி', te: 'అంగమాలి', kn: 'ಅಂಗಮಾಲಿ', ml: 'അങ്കമാലി' },
  'aluva': { hi: 'अलुवा', ta: 'ஆலுவா', te: 'ఆలువ', kn: 'ಆಳುವಾ', ml: 'ആലുവ' },
  'kalady': { hi: 'कलाडी', ta: 'காலடி', te: 'కాలడి', kn: 'ಕಾಲಡಿ', ml: 'കാലടി' },
  'perumbavoor': { hi: 'पेरुम्बवूर', ta: 'பெரும்பாவூர்', te: 'పెరుంబవూర్', kn: 'ಪೆರುಂಬಾವೂರು', ml: 'പെരുമ്പാവൂർ' },
  'muvattupuzha': { hi: 'मुवात्तुपुझा', ta: 'மூவாற்றுப்புழா', te: 'మువట్టుపుజ', kn: 'ಮುವಾಟ್ಟುಪುಳ', ml: 'മൂവാറ്റുപുഴ' },
  'bengaluru': { hi: 'बेंगलुरु', ta: 'பெங்களூரு', te: 'బెంగళూరు', kn: 'ಬೆಂಗಳೂರು', ml: 'ബെംഗളൂരു' },
  'bangalore': { hi: 'बेंगलुरु', ta: 'பெங்களூரு', te: 'బెంగళూరు', kn: 'ಬೆಂಗಳೂರು', ml: 'ബെംഗളൂരു' },
  'mysuru': { hi: 'मैसूर', ta: 'மைசூரு', te: 'మైసూరు', kn: 'ಮೈಸೂರು', ml: 'മൈസൂരു' },
  'hyderabad': { hi: 'हैदराबाद', ta: 'ஹைதராபாத்', te: 'హైదరాబాద్', kn: 'ಹೈದರಾಬಾದ್', ml: 'ഹൈദരാബാദ്' },
};

const SUFFIX_GLOSSARY: Record<string, Entry> = {
  'uzhavar sandhai': { hi: 'उलवर संथाई', ta: 'உழவர் சந்தை', te: 'ఉళవర్ సంతై', kn: 'ಉಳವರ್ ಸಂತೈ', ml: 'ഉഴവർ സന്തൈ' },
  'apmc': { hi: 'मंडी समिति', ta: 'வேளாண் சந்தை', te: 'వ్యవసాయ మార్కెట్', kn: 'ಕೃಷಿ ಮಾರುಕಟ್ಟೆ', ml: 'കാർഷിക വിപണി' },
  'rm': { hi: 'विनियमित बाज़ार', ta: 'ஒழுங்குமுறை விற்பனைக்கூடம்', te: 'నియంత్రిత మార్కెట్', kn: 'ನಿಯಂತ್ರಿತ ಮಾರುಕಟ್ಟೆ', ml: 'നിയന്ത്രിത വിപണി' },
};

const VEG_HEALTH_GLOSSARY: Record<string, Entry> = {
  'very sparse': { hi: 'बहुत विरल', ta: 'மிகக் குறைவான பசுமை', te: 'చాలా తక్కువ పచ్చదనం', kn: 'ಬಹಳ ವಿರಳ ಹಸಿರು', ml: 'വളരെ കുറഞ്ഞ പച്ചപ്പ്' },
  'sparse': { hi: 'विरल', ta: 'குறைவான பசுமை', te: 'తక్కువ పచ్చదనం', kn: 'ವಿರಳ ಹಸಿರು', ml: 'കുറഞ്ഞ പച്ചപ്പ്' },
  'sparse vegetation': { hi: 'विरल वनस्पति', ta: 'குறைவான தாவர வளர்ச்சி', te: 'తక్కువ వృక్షసంపద', kn: 'ವಿರಳ ಸಸ್ಯವರ್ಗ', ml: 'കുറഞ്ഞ സസ്യവളർച്ച' },
  'moderate': { hi: 'मध्यम', ta: 'மிதமான வளர்ச்சி', te: 'మధ్యస్థం', kn: 'ಮಧ್ಯಮ', ml: 'മിതമായത്' },
  'moderate vegetation': { hi: 'मध्यम वनस्पति', ta: 'மிதமான தாவர வளர்ச்சி', te: 'మధ్యస్థ వృక్షసంపద', kn: 'ಮಧ್ಯಮ ಸಸ್ಯವರ್ಗ', ml: 'മിതമായ സസ്യവളർച്ച' },
  'healthy': { hi: 'स्वस्थ', ta: 'ஆரோக்கியமானது', te: 'ఆరోగ్యకరమైనది', kn: 'ಆರೋಗ್ಯಕರ', ml: 'ആരോഗ്യകരമായത്' },
  'dense': { hi: 'घना', ta: 'அடர்த்தியான பசுமை', te: 'దట్టమైన పచ్చదనం', kn: 'ದಟ್ಟವಾದ ಹಸಿರು', ml: 'ഇടതൂർന്ന പച്ചപ്പ്' },
  'dense vegetation': { hi: 'घनी वनस्पति', ta: 'அடர்த்தியான தாவர வளர்ச்சி', te: 'దట్టమైన వృక్షసంపద', kn: 'ದಟ್ಟ ಸಸ್ಯವರ್ಗ', ml: 'ഇടതൂർന്ന സസ്യവളർച്ച' },
  'very healthy': { hi: 'अत्यंत स्वस्थ', ta: 'மிக ஆரோக்கியமானது', te: 'చాలా ఆరోగ్యకరమైనది', kn: 'ಅತ್ಯಂತ ಆರೋಗ್ಯಕರ', ml: 'വളരെ ആരോഗ്യകരമായത്' },
  'stressed': { hi: 'तनावग्रस्त', ta: 'அழுத்தத்திற்கு உள்ளானது', te: 'ఒత్తిడిలో ఉంది', kn: 'ಒತ್ತಡದಲ್ಲಿರುವುದು', ml: 'സമ്മർദ്ദത്തിൽ' },
  'water / bare soil': { hi: 'पानी / खाली मिट्टी', ta: 'நீர் / தரிசு நிலம்', te: 'నీరు / ఖాళీ నేల', kn: 'ನೀರು / ಬಂಜರು ಭೂಮಿ', ml: 'വെള്ളം / തരിശുഭൂമി' },
  'bare soil': { hi: 'खाली मिट्टी', ta: 'வெறும் மண் / தரிசு', te: 'ఖాళీ నేల', kn: 'ಖಾಲಿ ಮಣ್ಣು', ml: 'വെറും മണ്ണ്' },
  'non-vegetated': { hi: 'गैर-वनस्पति', ta: 'தாவரமில்லாப் பகுதி', te: 'వృక్షరహితం', kn: 'ಸಸ್ಯರಹಿತ', ml: 'സസ്യരഹിതം' },
  'low vigor': { hi: 'कम ओज', ta: 'குறைந்த வலிமை', te: 'తక్కువ శక్తి', kn: 'ಕಡಿಮೆ ಚೈತನ್ಯ', ml: 'കുറഞ്ഞ ഉന്മേഷം' },
  'moderate vigor': { hi: 'मध्यम ओज', ta: 'மிதமான வலிமை', te: 'మధ్యస్థ శక్తి', kn: 'ಮಧ್ಯಮ ಚೈತನ್ಯ', ml: 'മിതമായ ഉന്മേഷം' },
  'high vigor': { hi: 'उच्च ओज', ta: 'உயர் வலிமை', te: 'అధిక శక్తి', kn: 'ಹೆಚ್ಚಿನ ಚೈತನ್ಯ', ml: 'ഉയർന്ന ഉന്മേഷം' },
  'unknown': { hi: 'अज्ञात', ta: 'தெரியவில்லை', te: 'తెలియదు', kn: 'ತಿಳಿದಿಲ್ಲ', ml: 'അജ്ഞാതം' },
};

const pickLang = (lang?: string): LangCode => {
  const base = (lang || 'en').split('-')[0].toLowerCase();
  if (base === 'hi' || base === 'ta' || base === 'te' || base === 'kn' || base === 'ml') {
    return base;
  }
  return 'en';
};

const ALL_LANGS: Exclude<LangCode, 'en'>[] = ['hi', 'ta', 'te', 'kn', 'ml'];

export function localizeCommodity(name: string | null | undefined, lang?: string): string {
  if (!name) return '';
  const code = pickLang(lang);
  if (code === 'en') return name;
  const direct = COMMODITY_GLOSSARY[name.toLowerCase().trim()];
  if (direct) return direct[code];
  const norm = COMMODITY_GLOSSARY[normalize(name)];
  if (norm) return norm[code];
  const base = normalize(name);
  for (const [k, v] of Object.entries(COMMODITY_GLOSSARY)) {
    if (base === k || base.startsWith(`${k} `) || base.includes(k)) {
      return v[code];
    }
  }
  return name;
}

export function localizeCrop(name: string | null | undefined, lang?: string): string {
  return localizeCommodity(name, lang);
}

export function localizeVegetationHealth(raw: string | null | undefined, lang?: string): string {
  if (!raw) return '';
  const cleaned = raw.replace(/_/g, ' ').trim();
  const code = pickLang(lang);
  if (code === 'en') {
    return cleaned.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  const lower = cleaned.toLowerCase();
  if (VEG_HEALTH_GLOSSARY[lower]) return VEG_HEALTH_GLOSSARY[lower][code];
  for (const [k, v] of Object.entries(VEG_HEALTH_GLOSSARY)) {
    if (lower.includes(k)) return v[code];
  }
  return cleaned.replace(/\b\w/g, (c) => c.toUpperCase());
}

function localizeSinglePlace(segment: string, code: Exclude<LangCode, 'en'>): string {
  const trimmed = segment.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (PLACE_GLOSSARY[lower]) return PLACE_GLOSSARY[lower][code];
  let out = trimmed;
  let matched = false;
  const norm = normalize(trimmed);
  if (PLACE_GLOSSARY[norm]) {
    out = out.replace(new RegExp(norm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), PLACE_GLOSSARY[norm][code]);
    matched = true;
  } else {
    for (const [k, v] of Object.entries(PLACE_GLOSSARY)) {
      if (lower.startsWith(`${k} `) || lower.startsWith(`${k}(`) || lower === k) {
        out = out.replace(new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), v[code]);
        matched = true;
        break;
      }
    }
  }
  out = out.replace(/\(?\s*Uzhavar Sandhai\s*\)?/gi, ` (${SUFFIX_GLOSSARY['uzhavar sandhai'][code]})`);
  out = out.replace(/\bAPMC\b/g, SUFFIX_GLOSSARY.apmc[code]);
  out = out.replace(/\bRM\b/g, SUFFIX_GLOSSARY.rm[code]);
  if (!matched && out === trimmed) {
    for (const [k, v] of Object.entries(PLACE_GLOSSARY)) {
      if (k.length >= 4 && new RegExp(`\\b${k}\\b`, 'i').test(out)) {
        out = out.replace(new RegExp(`\\b${k}\\b`, 'gi'), v[code]);
      }
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function localizePlace(name: string | null | undefined, lang?: string): string {
  if (!name) return '';
  const code = pickLang(lang);
  if (code === 'en') return name;
  if (name.includes(',')) {
    return name
      .split(',')
      .map((part) => localizeSinglePlace(part, code))
      .filter(Boolean)
      .join(', ');
  }
  return localizeSinglePlace(name, code);
}

/** Match a query against an English canonical term and ALL 6 localized variants. */
export function matchesGlossaryQuery(
  raw: string | null | undefined,
  query: string,
  kind: 'commodity' | 'place' = 'commodity'
): boolean {
  if (!raw || !query) return false;
  const q = query.trim().toLowerCase();
  if (!q) return false;
  if (raw.toLowerCase().includes(q)) return true;
  if (kind === 'commodity') {
    return ALL_LANGS.some((l) => localizeCommodity(raw, l).toLowerCase().includes(q));
  }
  return ALL_LANGS.some((l) => localizePlace(raw, l).toLowerCase().includes(q));
}
