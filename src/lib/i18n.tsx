import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type AppLang =
  | 'en' | 'hi' | 'bn' | 'te' | 'mr' | 'ta' | 'ur' | 'gu' | 'kn' | 'ml' | 'or' | 'pa' | 'as'
  | 'mai' | 'sat' | 'ks' | 'ne' | 'kok' | 'sd' | 'doi' | 'mni' | 'brx' | 'sa';

export interface LangOption {
  code: AppLang;
  label: string;
  native: string;
  regions: string;
}

// English + all 22 Eighth Schedule Indian languages
export const LANG_OPTIONS: LangOption[] = [
  { code: 'en', label: 'English', native: 'English', regions: 'All India' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी', regions: 'North & Central India' },
  { code: 'bn', label: 'Bengali', native: 'বাংলা', regions: 'West Bengal, Tripura' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు', regions: 'Andhra Pradesh, Telangana' },
  { code: 'mr', label: 'Marathi', native: 'मराठी', regions: 'Maharashtra' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்', regions: 'Tamil Nadu, Puducherry' },
  { code: 'ur', label: 'Urdu', native: 'اردو', regions: 'J&K, Telangana, UP, Bihar' },
  { code: 'gu', label: 'Gujarati', native: 'ગુજરાતી', regions: 'Gujarat, Dadra & Daman' },
  { code: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ', regions: 'Karnataka' },
  { code: 'ml', label: 'Malayalam', native: 'മലയാളം', regions: 'Kerala, Lakshadweep' },
  { code: 'or', label: 'Odia', native: 'ଓଡ଼ିଆ', regions: 'Odisha' },
  { code: 'pa', label: 'Punjabi', native: 'ਪੰਜਾਬੀ', regions: 'Punjab, Chandigarh' },
  { code: 'as', label: 'Assamese', native: 'অসমীয়া', regions: 'Assam' },
  { code: 'mai', label: 'Maithili', native: 'मैथिली', regions: 'Bihar, Jharkhand' },
  { code: 'sat', label: 'Santali', native: 'ᱥᱟᱱᱛᱟᱲᱤ', regions: 'Jharkhand, Odisha, WB' },
  { code: 'ks', label: 'Kashmiri', native: 'कॉशुर / کٲشُر', regions: 'Jammu & Kashmir' },
  { code: 'ne', label: 'Nepali', native: 'नेपाली', regions: 'Sikkim, West Bengal' },
  { code: 'kok', label: 'Konkani', native: 'कोंकणी', regions: 'Goa' },
  { code: 'sd', label: 'Sindhi', native: 'सिन्धी / سنڌي', regions: 'Gujarat, Rajasthan, MH' },
  { code: 'doi', label: 'Dogri', native: 'डोगरी', regions: 'Jammu & Kashmir, HP' },
  { code: 'mni', label: 'Manipuri (Meitei)', native: 'মৈতৈলোন্', regions: 'Manipur' },
  { code: 'brx', label: 'Bodo', native: 'बर’', regions: 'Assam' },
  { code: 'sa', label: 'Sanskrit', native: 'संस्कृतम्', regions: 'Uttarakhand, All India' },
];

// Primary official/regional language map for all 36 Indian States & UTs
export const STATE_TO_LANGUAGE: Record<string, AppLang> = {
  'Andhra Pradesh': 'te',
  'Arunachal Pradesh': 'en',
  'Assam': 'as',
  'Bihar': 'hi',
  'Chhattisgarh': 'hi',
  'Goa': 'kok',
  'Gujarat': 'gu',
  'Haryana': 'hi',
  'Himachal Pradesh': 'hi',
  'Jharkhand': 'hi',
  'Karnataka': 'kn',
  'Kerala': 'ml',
  'Madhya Pradesh': 'hi',
  'Maharashtra': 'mr',
  'Manipur': 'mni',
  'Meghalaya': 'en',
  'Mizoram': 'en',
  'Nagaland': 'en',
  'Odisha': 'or',
  'Punjab': 'pa',
  'Rajasthan': 'hi',
  'Sikkim': 'ne',
  'Tamil Nadu': 'ta',
  'Telangana': 'te',
  'Tripura': 'bn',
  'Uttar Pradesh': 'hi',
  'Uttarakhand': 'hi',
  'West Bengal': 'bn',
  'Andaman and Nicobar Islands': 'hi',
  'Chandigarh': 'pa',
  'Dadra and Nagar Haveli and Daman and Diu': 'gu',
  'Delhi': 'hi',
  'Jammu and Kashmir': 'ur',
  'Jammu & Kashmir': 'ur',
  'Ladakh': 'hi',
  'Lakshadweep': 'ml',
  'Puducherry': 'ta',
};

const STORAGE_KEY = 'schemeguide_lang';
const VALID_CODES = new Set<string>(LANG_OPTIONS.map((l) => l.code));

function isAppLang(val: unknown): val is AppLang {
  return typeof val === 'string' && VALID_CODES.has(val);
}

const EN = {
  nav: {
    how: 'How It Works',
    explore: 'Explore Schemes',
    calc: 'Eligibility Calculator',
    farmers: 'For Farmers',
    scholarships: 'Scholarships',
    faqs: 'FAQs',
    signIn: 'Sign in',
    signOut: 'Sign out',
    dashboard: 'Dashboard',
    checkEligibility: 'Check Eligibility',
  },
  hero: {
    badge: 'AI-Powered Discovery • 4,695+ Schemes Indexed',
    titleStart: 'Discover Government Schemes ',
    titleAccent: 'You Are Eligible For',
    titleEnd: '. Instantly.',
    sub: 'SchemeGuide pairs AI-assisted search with deterministic rules to match Indian students, farmers, women entrepreneurs, and seniors with scholarships, subsidies, pensions, and social welfare benefits.',
    cta: 'Check My Eligibility',
  },
  shell: {
    dashboard: 'Dashboard',
    schemes: 'Schemes',
    reviews: 'Needs review',
    payments: 'Payments',
    settings: 'Settings',
    searchPlaceholder: 'Search schemes…',
    evidenceTitle: 'Evidence-backed',
    evidenceBody: 'Decisions come from a verified rule set, not an AI guess. Every result links to its source.',
  },
  dashboard: {
    badge: 'Verified Citizen Assistance',
    title: "Find government schemes you're eligible for",
    sub: 'Upload your documents once. We match you against verified scheme rules and explain every decision with full evidence — no guesswork.',
    startCta: 'Start new assessment',
    browseCta: 'Browse matched schemes',
    categoriesTitle: 'Find schemes based on categories',
  },
  settings: {
    title: 'Settings & Account',
    subtitle: 'Manage your profile, security controls, alerts, accessibility preferences, privacy, and service fee receipts.',
    tabs: {
      profile: 'Profile',
      security: 'Account & Security',
      notifications: 'Notifications',
      preferences: 'Preferences',
      privacy: 'Privacy & Data',
      billing: 'Payments & Billing',
      support: 'Help & Support',
    },
    synced: 'Synced with Supabase RLS',
    localMode: 'Local browser storage mode',
  },
};

export type Dict = typeof EN;

// Native UI packs for major Indian state languages (fallback to English for untranslated keys/scripts)
const PACKS: Partial<Record<AppLang, Dict>> = {
  en: EN,
  hi: {
    nav: { how: 'कैसे काम करता है', explore: 'योजनाएँ देखें', calc: 'पात्रता कैलकुलेटर', farmers: 'किसानों के लिए', scholarships: 'छात्रवृत्ति', faqs: 'सामान्य प्रश्न', signIn: 'साइन इन', signOut: 'साइन आउट', dashboard: 'डैशबोर्ड', checkEligibility: 'पात्रता जांचें' },
    hero: { badge: 'AI-संचालित खोज • 4,695+ योजनाएँ सूचीबद्ध', titleStart: 'उन सरकारी योजनाओं को खोजें ', titleAccent: 'जिनके लिए आप पात्र हैं', titleEnd: '। तुरंत।', sub: 'SchemeGuide भारतीय छात्रों, किसानों, महिला उद्यमियों और वरिष्ठ नागरिकों को छात्रवृत्ति, सब्सिडी, पेंशन और कल्याण योजनाओं से सटीक नियमों के साथ तुरंत जोड़ता है।', cta: 'मेरी पात्रता जांचें' },
    shell: { dashboard: 'डैशबोर्ड', schemes: 'योजनाएँ', reviews: 'समीक्षा आवश्यक', payments: 'भुगतान', settings: 'सेटिंग्स', searchPlaceholder: 'योजनाएँ खोजें…', evidenceTitle: 'प्रमाण-आधारित', evidenceBody: 'निर्णय सत्यापित नियमों से आते हैं, AI अनुमान से नहीं। हर परिणाम अपने स्रोत से जुड़ा होता है।' },
    dashboard: { badge: 'सत्यापित नागरिक सहायता', title: 'उन सरकारी योजनाओं को खोजें जिनके लिए आप पात्र हैं', sub: 'अपने दस्तावेज़ एक बार अपलोड करें। हम सत्यापित योजना नियमों से मिलान करते हैं और हर निर्णय प्रमाण सहित समझाते हैं।', startCta: 'नया मूल्यांकन शुरू करें', browseCta: 'मेल खाती योजनाएँ देखें', categoriesTitle: 'श्रेणी के अनुसार योजनाएँ खोजें' },
    settings: { title: 'सेटिंग्स और खाता', subtitle: 'अपनी प्रोफ़ाइल, सुरक्षा, अलर्ट, भाषा, गोपनीयता और Razorpay सेवा शुल्क रसीदें प्रबंधित करें।', tabs: { profile: 'प्रोफ़ाइल', security: 'खाता और सुरक्षा', notifications: 'सूचनाएँ', preferences: 'प्राथमिकताएँ', privacy: 'गोपनीयता और डेटा', billing: 'भुगतान और बिलिंग', support: 'सहायता' }, synced: 'Supabase RLS से सिंक किया गया', localMode: 'लोकल ब्राउज़र स्टोरेज मोड' },
  },
  mr: {
    nav: { how: 'कसे कार्य करते', explore: 'योजना पहा', calc: 'पात्रता कॅल्क्युलेटर', farmers: 'शेतकऱ्यांसाठी', scholarships: 'शिष्यवृत्ती', faqs: 'सामान्य प्रश्न', signIn: 'साइन इन', signOut: 'साइन आउट', dashboard: 'डॅशबोर्ड', checkEligibility: 'पात्रता तपासा' },
    hero: { badge: 'AI-आधारित शोध • 4,695+ योजना उपलब्ध', titleStart: 'तुम्ही पात्र असलेल्या सरकारी योजना ', titleAccent: 'तात्काळ शोधा', titleEnd: '.', sub: 'SchemeGuide भारतीय विद्यार्थी, शेतकरी, महिला उद्योजक आणि ज्येष्ठ नागरिकांना शिष्यवृत्ती, अनुदान, पेन्शन आणि कल्याणकारी योजनांशी अचूक नियमांद्वारे जोडते.', cta: 'माझी पात्रता तपासा' },
    shell: { dashboard: 'डॅशबोर्ड', schemes: 'योजना', reviews: 'तपासणी आवश्यक', payments: 'देयके', settings: 'सेटिंग्ज', searchPlaceholder: 'योजना शोधा…', evidenceTitle: 'पुराव्यावर आधारित', evidenceBody: 'निर्णय सत्यापित नियमांवर आधारित असतात, केवळ AI अंदाजावर नाही. प्रत्येक निकाल मूळ स्रोताशी जोडलेला आहे।' },
    dashboard: { badge: 'सत्यापित नागरिक सहाय्य', title: 'तुम्ही पात्र असलेल्या सरकारी योजना शोधा', sub: 'तुमची कागदपत्रे एकदाच अपलोड करा. आम्ही सत्यापित नियमांशी जुळणी करून प्रत्येक निर्णय पुराव्यासह स्पष्ट करतो.', startCta: 'नवीन मूल्यांकन सुरू करा', browseCta: 'जुळणाऱ्या योजना पहा', categoriesTitle: 'श्रेणीनुसार योजना शोधा' },
    settings: { title: 'सेटिंग्ज आणि खाते', subtitle: 'तुमचे प्रोफाइल, सुरक्षा, सूचना, भाषा, गोपनीयता आणि Razorpay सेवा शुल्क पावत्या व्यवस्थापित करा.', tabs: { profile: 'प्रोफाइल', security: 'खाते व सुरक्षा', notifications: 'सूचना', preferences: 'प्राधान्ये', privacy: 'गोपनीयता व डेटा', billing: 'देयके व बिलिंग', support: 'मदत व आधार' }, synced: 'Supabase RLS सह सिंक', localMode: 'स्थानिक ब्राउझर स्टोरेज मोड' },
  },
  ta: {
    nav: { how: 'எப்படி செயல்படுகிறது', explore: 'திட்டங்களை காண்க', calc: 'தகுதி கணிப்பான்', farmers: 'விவசாயிகளுக்கு', scholarships: 'கல்வி உதவித்தொகை', faqs: 'கேள்விகள்', signIn: 'உள்நுழைக', signOut: 'வெளியேறு', dashboard: 'முகப்பு', checkEligibility: 'தகுதியை சரிபார்க்க' },
    hero: { badge: 'AI-வழி தேடல் • 4,695+ திட்டங்கள்', titleStart: 'நீங்கள் தகுதியான அரசு திட்டங்களை ', titleAccent: 'உடனடியாக கண்டறியுங்கள்', titleEnd: '.', sub: 'SchemeGuide மாணவர்கள், விவசாயிகள், பெண் தொழில்முனைவோர் மற்றும் மூத்த குடிமக்களை உதவித்தொகை, மானியங்கள் மற்றும் நலத்திட்டங்களுடன் துல்லியமாக இணைக்கிறது.', cta: 'என் தகுதியை சரிபார்க்க' },
    shell: { dashboard: 'முகப்பு', schemes: 'திட்டங்கள்', reviews: 'ஆய்வு தேவை', payments: 'கட்டணங்கள்', settings: 'அமைப்புகள்', searchPlaceholder: 'திட்டங்களை தேடுக…', evidenceTitle: 'ஆதார அடிப்படையிலானது', evidenceBody: 'முடிவுகள் சரிபார்க்கப்பட்ட விதிகளிலிருந்து வருகின்றன, AI ஊகத்திலிருந்து அல்ல.' },
    dashboard: { badge: 'சரிபார்க்கப்பட்ட குடிமக்கள் உதவி', title: 'நீங்கள் தகுதியான அரசு திட்டங்களை கண்டறியுங்கள்', sub: 'உங்கள் ஆவணங்களை ஒருமுறை பதிவேற்றுங்கள். சரிபார்க்கப்பட்ட விதிகளுடன் ஒப்பிட்டு ஒவ்வொரு முடிவையும் தெளிவாக விளக்குகிறோம்.', startCta: 'புதிய மதிப்பீட்டை தொடங்கு', browseCta: 'பொருந்தும் திட்டங்களை காண்க', categoriesTitle: 'வகை வாரியாக திட்டங்களை தேடுக' },
    settings: { title: 'அமைப்புகள் & கணக்கு', subtitle: 'சுயவிவரம், பாதுகாப்பு, அறிவிப்புகள், மொழி, தனியுரிமை மற்றும் Razorpay கட்டண ரசீதுகளை நிர்வகிக்கவும்.', tabs: { profile: 'சுயவிவரம்', security: 'கணக்கு & பாதுகாப்பு', notifications: 'அறிவிப்புகள்', preferences: 'விருப்பங்கள்', privacy: 'தனியுரிமை & தரவு', billing: 'கட்டணங்கள் & பில்லிங்', support: 'உதவி & ஆதரவு' }, synced: 'Supabase RLS உடன் ஒத்திசைக்கப்பட்டது', localMode: 'உள்ளூர் உலாவி சேமிப்பு' },
  },
  bn: {
    nav: { how: 'কিভাবে কাজ করে', explore: 'প্রকল্প দেখুন', calc: 'যোগ্যতা যাচাই', farmers: 'কৃষকদের জন্য', scholarships: 'বৃত্তি', faqs: 'প্রশ্নোত্তর', signIn: 'সাইন ইন', signOut: 'সাইন আউট', dashboard: 'ড্যাশবোর্ড', checkEligibility: 'যোগ্যতা যাচাই' },
    hero: { badge: 'AI-চালিত অনুসন্ধান • 4,695+ প্রকল্প তালিকাভুক্ত', titleStart: 'আপনি যে সরকারি প্রকল্পের জন্য যোগ্য ', titleAccent: 'তা সাথে সাথে খুঁজুন', titleEnd: '।', sub: 'SchemeGuide ছাত্র, কৃষক, মহিলা উদ্যোক্তা এবং প্রবীণ নাগরিকদের বৃত্তি, ভর্তুকি, পেনশন ও কল্যাণ প্রকল্পের সাথে নির্ভুল নিয়মে যুক্ত করে।', cta: 'আমার যোগ্যতা যাচাই করুন' },
    shell: { dashboard: 'ড্যাশবোর্ড', schemes: 'প্রকল্প', reviews: 'পর্যালোচনা প্রয়োজন', payments: 'পেমেন্ট', settings: 'সেটিংস', searchPlaceholder: 'প্রকল্প খুঁজুন…', evidenceTitle: 'প্রমাণ-ভিত্তিক', evidenceBody: 'সিদ্ধান্তগুলি যাচাইকৃত নিয়ম থেকে আসে, অনুমান থেকে নয়।' },
    dashboard: { badge: 'যাচাইকৃত নাগরিক সহায়তা', title: 'আপনার যোগ্য সরকারি প্রকল্প খুঁজুন', sub: 'একবার নথি আপলোড করুন। যাচাইকৃত নিয়ম অনুযায়ী প্রতিটি সিদ্ধান্ত স্পষ্টভাবে জানুন।', startCta: 'নতুন মূল্যায়ন শুরু করুন', browseCta: 'মিলে যাওয়া প্রকল্প দেখুন', categoriesTitle: 'বিভাগ অনুযায়ী প্রকল্প খুঁজুন' },
    settings: { title: 'সেটিংস ও অ্যাকাউন্ট', subtitle: 'প্রোফাইল, নিরাপত্তা, বিজ্ঞপ্তি, ভাষা, গোপনীয়তা ও Razorpay রসিদ পরিচালনা করুন।', tabs: { profile: 'প্রোফাইল', security: 'নিরাপত্তা', notifications: 'বিজ্ঞপ্তি', preferences: 'পছন্দসমূহ', privacy: 'গোপনীয়তা ও ডেটা', billing: 'পেমেন্ট ও বিলিং', support: 'সহায়তা' }, synced: 'Supabase RLS-এ সিঙ্ক করা', localMode: 'লোকাল ব্রাউজার স্টোরেজ' },
  },
  te: {
    nav: { how: 'ఎలా పనిచేస్తుంది', explore: 'పథకాలు చూడండి', calc: 'అర్హత క్యాలిక్యులేటర్', farmers: 'రైతులకు', scholarships: 'స్కాలర్‌షిప్‌లు', faqs: 'ప్రశ్నలు', signIn: 'సైన్ ఇన్', signOut: 'సైన్ అవుట్', dashboard: 'డ్యాష్‌బోర్డ్', checkEligibility: 'అర్హత తనిఖీ' },
    hero: { badge: 'AI ఆధారిత శోధన • 4,695+ పథకాలు', titleStart: 'మీరు అర్హులైన ప్రభుత్వ పథకాలను ', titleAccent: 'వెంటనే కనుగొనండి', titleEnd: '.', sub: 'SchemeGuide విద్యార్థులు, రైతులు, మహిళా పారిశ్రామికవేత్తలు మరియు వృద్ధులను స్కాలర్‌షిప్‌లు, సబ్సిడీలు, పెన్షన్లతో కచ్చితమైన నియమాలతో జతచేస్తుంది.', cta: 'నా అర్హత తనిఖీ చేయండి' },
    shell: { dashboard: 'డ్యాష్‌బోర్డ్', schemes: 'పథకాలు', reviews: 'సమీక్ష అవసరం', payments: 'చెల్లింపులు', settings: 'సెట్టింగ్‌లు', searchPlaceholder: 'పథకాలు శోధించండి…', evidenceTitle: 'ఆధార-ఆధారిత', evidenceBody: 'నిర్ణయాలు ధృవీకరించబడిన నియమాలపై ఆధారపడి ఉంటాయి.' },
    dashboard: { badge: 'ధృవీకరించబడిన పౌర సహాయం', title: 'మీరు అర్హులైన ప్రభుత్వ పథకాలను కనుగొనండి', sub: 'పత్రాలను ఒకసారి అప్‌లోడ్ చేయండి. ప్రతి నిర్ణయాన్ని ఆధారాలతో వివరిస్తాము.', startCta: 'కొత్త మూల్యాంకనం ప్రారంభించండి', browseCta: 'సరిపోయే పథకాలు చూడండి', categoriesTitle: 'వర్గం వారీగా పథకాలు' },
    settings: { title: 'సెట్టింగ్‌లు & ఖాతా', subtitle: 'ప్రొఫైల్, భద్రత, హెచ్చరికలు, భాష, గోప్యత మరియు Razorpay రసీదులను నిర్వహించండి.', tabs: { profile: 'ప్రొఫైల్', security: 'ఖాతా & భద్రత', notifications: 'నోటిఫికేషన్‌లు', preferences: 'ప్రాధాన్యతలు', privacy: 'గోప్యత & డేటా', billing: 'చెల్లింపులు', support: 'సహాయం' }, synced: 'Supabase RLS సింక్ చేయబడింది', localMode: 'లోకల్ బ్రౌజర్ స్టోరేజ్' },
  },
  gu: {
    nav: { how: 'કેવી રીતે કામ કરે છે', explore: 'યોજનાઓ જુઓ', calc: 'પાત્રતા કેલ્ક્યુલેટર', farmers: 'ખેડૂતો માટે', scholarships: 'શિષ્યવૃત્તિ', faqs: 'પ્રશ્નો', signIn: 'સાઇન ઇન', signOut: 'સાઇન આઉટ', dashboard: 'ડેશબોર્ડ', checkEligibility: 'પાત્રતા તપાસો' },
    hero: { badge: 'AI શોધ • 4,695+ યોજનાઓ', titleStart: 'તમે પાત્ર છો તે સરકારી યોજનાઓ ', titleAccent: 'તરત જ શોધો', titleEnd: '.', sub: 'SchemeGuide વિદ્યાર્થીઓ, ખેડૂતો, મહિલા ઉદ્યોગસાહસિકો અને વરિષ્ઠ નાગરિકોને શિષ્યવૃત્તિ, સબસિડી અને પેન્શન યોજનાઓ સાથે સચોટ નિયમોથી જોડે છે.', cta: 'મારી પાત્રતા તપાસો' },
    shell: { dashboard: 'ડેશબોર્ડ', schemes: 'યોજનાઓ', reviews: 'સમીક્ષા જરૂરી', payments: 'ચુકવણીઓ', settings: 'સેટિંગ્સ', searchPlaceholder: 'યોજનાઓ શોધો…', evidenceTitle: 'પુરાવા-આધારિત', evidenceBody: 'નિર્ણયો ચકાસાયેલા નિયમો પરથી લેવામાં આવે છે.' },
    dashboard: { badge: 'ચકાસાયેલ નાગરિક સહાય', title: 'તમે પાત્ર છો તે સરકારી યોજનાઓ શોધો', sub: 'તમારા દસ્તાવેજો એકવાર અપલોડ કરો. દરેક નિર્ણય પુરાવા સાથે સમજાવવામાં આવે છે.', startCta: 'નવું મૂલ્યાંકન શરૂ કરો', browseCta: 'મેળ ખાતી યોજનાઓ જુઓ', categoriesTitle: 'શ્રેણી મુજબ યોજનાઓ શોધો' },
    settings: { title: 'સેટિંગ્સ અને ખાતું', subtitle: 'પ્રોફાઇલ, સુરક્ષા, સૂચનાઓ, ભાષા, ગોપનીયતા અને Razorpay રસીદો મેનેજ કરો.', tabs: { profile: 'પ્રોફાઇલ', security: 'ખાતું અને સુરક્ષા', notifications: 'સૂચનાઓ', preferences: 'પસંદગીઓ', privacy: 'ગોપનીયતા અને ડેટા', billing: 'ચુકવણીઓ', support: 'મદદ' }, synced: 'Supabase RLS સાથે સિંક', localMode: 'લોકલ બ્રાઉઝર સ્ટોરેજ' },
  },
  kn: {
    nav: { how: 'ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ', explore: 'ಯೋಜನೆಗಳು', calc: 'ಅರ್ಹತೆ ಲೆಕ್ಕ', farmers: 'ರೈತರಿಗೆ', scholarships: 'ವಿದ್ಯಾರ್ಥಿವೇತನ', faqs: 'ಪ್ರಶ್ನೆಗಳು', signIn: 'ಸೈನ್ ಇನ್', signOut: 'ಸೈನ್ ಔಟ್', dashboard: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್', checkEligibility: 'ಅರ್ಹತೆ ಪರಿಶೀಲಿಸಿ' },
    hero: { badge: 'AI ಹುಡುಕಾಟ • 4,695+ ಯೋಜನೆಗಳು', titleStart: 'ನೀವು ಅರ್ಹರಿರುವ ಸರ್ಕಾರಿ ಯೋಜನೆಗಳನ್ನು ', titleAccent: 'ತಕ್ಷಣ ಹುಡುಕಿ', titleEnd: '.', sub: 'SchemeGuide ವಿದ್ಯಾರ್ಥಿಗಳು, ರೈತರು, ಮಹಿಳಾ ಉದ್ಯಮಿಗಳು ಮತ್ತು ಹಿರಿಯ ನಾಗರಿಕರನ್ನು ವಿದ್ಯಾರ್ಥಿವೇತನ, ಸಬ್ಸಿಡಿ ಮತ್ತು ಪಿಂಚಣಿ ಯೋಜನೆಗಳಿಗೆ ನಿಖರ ನಿಯಮಗಳೊಂದಿಗೆ ಜೋಡಿಸುತ್ತದೆ.', cta: 'ನನ್ನ ಅರ್ಹತೆ ಪರಿಶೀಲಿಸಿ' },
    shell: { dashboard: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್', schemes: 'ಯೋಜನೆಗಳು', reviews: 'ಪರಿಶೀಲನೆ ಅಗತ್ಯ', payments: 'ಪಾವತಿಗಳು', settings: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು', searchPlaceholder: 'ಯೋಜನೆಗಳನ್ನು ಹುಡುಕಿ…', evidenceTitle: 'ಪುರಾವೆ-ಆಧಾರಿತ', evidenceBody: 'ನಿರ್ಧಾರಗಳು ಪರಿಶೀಲಿಸಿದ ನಿಯಮಗಳ ಮೇಲೆ ಆಧಾರಿತವಾಗಿರುತ್ತವೆ.' },
    dashboard: { badge: 'ಪರಿಶೀಲಿಸಿದ ನಾಗರಿಕ ನೆರವು', title: 'ನೀವು ಅರ್ಹರಿರುವ ಸರ್ಕಾರಿ ಯೋಜನೆಗಳನ್ನು ಹುಡುಕಿ', sub: 'ದಾಖಲೆಗಳನ್ನು ಒಮ್ಮೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ. ಪ್ರತಿ ನಿರ್ಧಾರವನ್ನು ಪುರಾವೆಯೊಂದಿಗೆ ವಿವರಿಸಲಾಗುತ್ತದೆ.', startCta: 'ಹೊಸ ಮೌಲ್ಯಮಾಪನ ಪ್ರಾರಂಭಿಸಿ', browseCta: 'ಹೊಂದಾಣಿಕೆಯ ಯೋಜನೆಗಳು', categoriesTitle: 'ವರ್ಗದ ಪ್ರಕಾರ ಯೋಜನೆಗಳು' },
    settings: { title: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು ಮತ್ತು ಖಾತೆ', subtitle: 'ಪ್ರೊಫೈಲ್, ಭದ್ರತೆ, ಎಚ್ಚರಿಕೆಗಳು, ಭಾಷೆ, ಗೌಪ್ಯತೆ ಮತ್ತು Razorpay ರಸೀದಿಗಳನ್ನು ನಿರ್ವಹಿಸಿ.', tabs: { profile: 'ಪ್ರೊಫೈಲ್', security: 'ಖಾತೆ & ಭದ್ರತೆ', notifications: 'ಅಧಿಸೂಚನೆಗಳು', preferences: 'ಆದ್ಯತೆಗಳು', privacy: 'ಗೌಪ್ಯತೆ & ಡೇಟಾ', billing: 'ಪಾವತಿಗಳು', support: 'ಸಹಾಯ' }, synced: 'Supabase RLS ಸಿಂಕ್ ಆಗಿದೆ', localMode: 'ಸ್ಥಳೀಯ ಬ್ರೌಸರ್ ಸಂಗ್ರಹಣೆ' },
  },
  ml: {
    nav: { how: 'എങ്ങനെ പ്രവർത്തിക്കുന്നു', explore: 'പദ്ധതികൾ', calc: 'യോഗ്യതാ പരിശോധന', farmers: 'കർഷകർക്ക്', scholarships: 'സ്കോളർഷിപ്പ്', faqs: 'ചോദ്യങ്ങൾ', signIn: 'സൈൻ ഇൻ', signOut: 'സൈൻ ഔട്ട്', dashboard: 'ഡാഷ്‌ബോർഡ്', checkEligibility: 'യോഗ്യത പരിശോധിക്കുക' },
    hero: { badge: 'AI തിരയൽ • 4,695+ പദ്ധതികൾ', titleStart: 'നിങ്ങൾക്ക് അർഹതയുള്ള സർക്കാർ പദ്ധതികൾ ', titleAccent: 'ഉടൻ കണ്ടെത്തൂ', titleEnd: '.', sub: 'SchemeGuide വിദ്യാർത്ഥികൾ, കർഷകർ, വനിതാ സംരംഭകർ, മുതിർന്ന പൗരന്മാർ എന്നിവരെ സ്കോളർഷിപ്പ്, സബ്സിഡി, പെൻഷൻ പദ്ധതികളുമായി കൃത്യമായി ബന്ധിപ്പിക്കുന്നു.', cta: 'എന്റെ യോഗ്യത പരിശോധിക്കുക' },
    shell: { dashboard: 'ഡാഷ്‌ബോർഡ്', schemes: 'പദ്ധതികൾ', reviews: 'അവലോകനം വേണം', payments: 'പേയ്‌മെന്റുകൾ', settings: 'ക്രമീകരണങ്ങൾ', searchPlaceholder: 'പദ്ധതികൾ തിരയുക…', evidenceTitle: 'തെളിവ്-അടിസ്ഥാനം', evidenceBody: 'തീരുമാനങ്ങൾ പരിശോധിച്ച നിയമങ്ങളെ അടിസ്ഥാനമാക്കിയുള്ളതാണ്.' },
    dashboard: { badge: 'പരിശോധിച്ച പൗര സഹായം', title: 'നിങ്ങൾക്ക് അർഹതയുള്ള സർക്കാർ പദ്ധതികൾ കണ്ടെത്തൂ', sub: 'രേഖകൾ ഒരിക്കൽ അപ്‌ലോഡ് ചെയ്യൂ. എല്ലാ തീരുമാനങ്ങളും തെളിവോടെ വിശദീകരിക്കും.', startCta: 'പുതിയ വിലയിരുത്തൽ തുടങ്ങുക', browseCta: 'ചേരുന്ന പദ്ധതികൾ കാണുക', categoriesTitle: 'വിഭാഗം അനുസരിച്ച് പദ്ധതികൾ' },
    settings: { title: 'ക്രമീകരണങ്ങളും അക്കൗണ്ടും', subtitle: 'പ്രൊഫൈൽ, സുരക്ഷ, അറിയിപ്പുകൾ, ഭാഷ, സ്വകാര്യത, Razorpay രസീതുകൾ എന്നിവ നിയന്ത്രിക്കുക.', tabs: { profile: 'പ്രൊഫൈൽ', security: 'സുരക്ഷ', notifications: 'അറിയിപ്പുകൾ', preferences: 'മുൻഗണനകൾ', privacy: 'സ്വകാര്യത', billing: 'പേയ്‌മെന്റുകൾ', support: 'സഹായം' }, synced: 'Supabase RLS സിങ്ക് ചെയ്തു', localMode: 'ലോക്കൽ ബ്രൗസർ സ്റ്റോറേജ്' },
  },
  pa: {
    nav: { how: 'ਕਿਵੇਂ ਕੰਮ ਕਰਦਾ ਹੈ', explore: 'ਯੋਜਨਾਵਾਂ ਦੇਖੋ', calc: 'ਯੋਗਤਾ ਜਾਂਚ', farmers: 'ਕਿਸਾਨਾਂ ਲਈ', scholarships: 'ਵਜ਼ੀਫ਼ੇ', faqs: 'ਸਵਾਲ', signIn: 'ਸਾਈਨ ਇਨ', signOut: 'ਸਾਈਨ ਆਊਟ', dashboard: 'ਡੈਸ਼ਬੋਰਡ', checkEligibility: 'ਯੋਗਤਾ ਜਾਂਚੋ' },
    hero: { badge: 'AI ਖੋਜ • 4,695+ ਯੋਜਨਾਵਾਂ', titleStart: 'ਜਿਹੜੀਆਂ ਸਰਕਾਰੀ ਯੋਜਨਾਵਾਂ ਲਈ ਤੁਸੀਂ ਯੋਗ ਹੋ ', titleAccent: 'ਤੁਰੰਤ ਲੱਭੋ', titleEnd: '।', sub: 'SchemeGuide ਵਿਦਿਆਰਥੀਆਂ, ਕਿਸਾਨਾਂ, ਮਹਿਲਾ ਉੱਦਮੀਆਂ ਅਤੇ ਬਜ਼ੁਰਗਾਂ ਨੂੰ ਵਜ਼ੀਫ਼ੇ, ਸਬਸਿਡੀ ਅਤੇ ਪੈਨਸ਼ਨ ਯੋਜਨਾਵਾਂ ਨਾਲ ਸਟੀਕ ਨਿਯਮਾਂ ਰਾਹੀਂ ਜੋੜਦਾ ਹੈ।', cta: 'ਮੇਰੀ ਯੋਗਤਾ ਜਾਂਚੋ' },
    shell: { dashboard: 'ਡੈਸ਼ਬੋਰਡ', schemes: 'ਯੋਜਨਾਵਾਂ', reviews: 'ਸਮੀਖਿਆ ਲੋੜੀਂਦੀ', payments: 'ਭੁਗਤਾਨ', settings: 'ਸੈਟਿੰਗਜ਼', searchPlaceholder: 'ਯੋਜਨਾਵਾਂ ਲੱਭੋ…', evidenceTitle: 'ਸਬੂਤ-ਅਧਾਰਿਤ', evidenceBody: 'ਫ਼ੈਸਲੇ ਪ੍ਰਮਾਣਿਤ ਨਿਯਮਾਂ ’ਤੇ ਅਧਾਰਿਤ ਹਨ।' },
    dashboard: { badge: 'ਪ੍ਰਮਾਣਿਤ ਨਾਗਰਿਕ ਸਹਾਇਤਾ', title: 'ਆਪਣੇ ਯੋਗ ਸਰਕਾਰੀ ਯੋਜਨਾਵਾਂ ਲੱਭੋ', sub: 'ਦਸਤਾਵੇਜ਼ ਇੱਕ ਵਾਰ ਅੱਪਲੋਡ ਕਰੋ। ਹਰ ਫ਼ੈਸਲੇ ਦੀ ਸਬੂਤ ਸਮੇਤ ਵਿਆਖਿਆ ਪ੍ਰਾਪਤ ਕਰੋ।', startCta: 'ਨਵਾਂ ਮੁਲਾਂਕਣ ਸ਼ੁਰੂ ਕਰੋ', browseCta: 'ਮੇਲ ਖਾਂਦੀਆਂ ਯੋਜਨਾਵਾਂ', categoriesTitle: 'ਸ਼੍ਰੇਣੀ ਅਨੁਸਾਰ ਯੋਜਨਾਵਾਂ' },
    settings: { title: 'ਸੈਟਿੰਗਜ਼ ਅਤੇ ਖਾਤਾ', subtitle: 'ਪ੍ਰੋਫਾਈਲ, ਸੁਰੱਖਿਆ, ਅਲਰਟ, ਭਾਸ਼ਾ, ਨਿੱਜਤਾ ਅਤੇ Razorpay ਰਸੀਦਾਂ ਪ੍ਰਬੰਧਿਤ ਕਰੋ।', tabs: { profile: 'ਪ੍ਰੋਫਾਈਲ', security: 'ਖਾਤਾ ਤੇ ਸੁਰੱਖਿਆ', notifications: 'ਸੂਚਨਾਵਾਂ', preferences: 'ਤਰਜੀਹਾਂ', privacy: 'ਨਿੱਜਤਾ ਤੇ ਡੇਟਾ', billing: 'ਭੁਗਤਾਨ', support: 'ਮਦਦ' }, synced: 'Supabase RLS ਨਾਲ ਸਿੰਕ', localMode: 'ਲੋਕਲ ਬ੍ਰਾਊਜ਼ਰ ਸਟੋਰੇਜ' },
  },
  or: {
    nav: { how: 'କିପରି କାମ କରେ', explore: 'ଯୋଜନା ଦେଖନ୍ତୁ', calc: 'ଯୋଗ୍ୟତା ଯାଞ୍ଚ', farmers: 'ଚାଷୀଙ୍କ ପାଇଁ', scholarships: 'ବୃତ୍ତି', faqs: 'ପ୍ରଶ୍ନ', signIn: 'ସାଇନ୍ ଇନ୍', signOut: 'ସାଇନ୍ ଆଉଟ୍', dashboard: 'ଡ୍ୟାସବୋର୍ଡ', checkEligibility: 'ଯୋଗ୍ୟତା ଯାଞ୍ଚ' },
    hero: { badge: 'AI ସନ୍ଧାନ • 4,695+ ଯୋଜନା', titleStart: 'ଆପଣ ଯୋଗ୍ୟ ଥିବା ସରକାରୀ ଯୋଜନା ', titleAccent: 'ତୁରନ୍ତ ଖୋଜନ୍ତୁ', titleEnd: '।', sub: 'SchemeGuide ଛାତ୍ର, ଚାଷୀ, ମହିଳା ଉଦ୍ୟୋଗୀ ଏବଂ ବରିଷ୍ଠ ନାଗରିକଙ୍କୁ ବୃତ୍ତି, ସବସିଡି ଏବଂ ପେନସନ୍ ଯୋଜନା ସହିତ ସଠିକ ନିୟମରେ ଯୋଡେ।', cta: 'ମୋର ଯୋଗ୍ୟତା ଯାଞ୍ଚ କରନ୍ତୁ' },
    shell: { dashboard: 'ଡ୍ୟାସବୋର୍ଡ', schemes: 'ଯୋଜନା', reviews: 'ସମୀକ୍ଷା ଆବଶ୍ୟକ', payments: 'ପେମେଣ୍ଟ', settings: 'ସେଟିଂସ', searchPlaceholder: 'ଯୋଜନା ଖୋଜନ୍ତୁ…', evidenceTitle: 'ପ୍ରମାଣ-ଆଧାରିତ', evidenceBody: 'ନିଷ୍ପତ୍ତିଗୁଡିକ ଯାଞ୍ଚ ହୋଇଥିବା ନିୟମ ଉପରେ ଆଧାରିତ।' },
    dashboard: { badge: 'ଯାଞ୍ଚ ନାଗରିକ ସହାୟତା', title: 'ଆପଣଙ୍କ ଯୋଗ୍ୟ ସରକାରୀ ଯୋଜନା ଖୋଜନ୍ତୁ', sub: 'ଥରେ କାଗଜପତ୍ର ଅପଲୋଡ୍ କରନ୍ତୁ। ପ୍ରତି ନିଷ୍ପତ୍ତି ପ୍ରମାଣ ସହ ଜାଣନ୍ତୁ।', startCta: 'ନୂଆ ମୂଲ୍ୟାୟନ ଆରମ୍ଭ କରନ୍ତୁ', browseCta: 'ମେଳ ଖାଉଥିବା ଯୋଜନା', categoriesTitle: 'ବର୍ଗ ଅନୁଯାୟୀ ଯୋଜନା' },
    settings: { title: 'ସେଟିଂସ ଓ ଖାତା', subtitle: 'ପ୍ରୋଫାଇଲ, ସୁରକ୍ଷା, ସୂଚନା, ଭାଷା, ଗୋପନୀୟତା ଏବଂ Razorpay ରସିଦ ପରିଚାଳନା କରନ୍ତୁ।', tabs: { profile: 'ପ୍ରୋଫାଇଲ', security: 'ସୁରକ୍ଷା', notifications: 'ସୂଚନା', preferences: 'ପସନ୍ଦ', privacy: 'ଗୋପନୀୟତା', billing: 'ପେମେଣ୍ଟ', support: 'ସହାୟତା' }, synced: 'Supabase RLS ସହ ସିଙ୍କ', localMode: 'ଲୋକାଲ୍ ବ୍ରାଉଜର୍ ଷ୍ଟୋରେଜ୍' },
  },
  as: {
    nav: { how: 'কেনেকৈ কাম কৰে', explore: 'আঁচনিসমূহ চাওক', calc: 'যোগ্যতা পৰীক্ষা', farmers: 'কৃষকৰ বাবে', scholarships: 'বৃত্তি', faqs: 'প্ৰশ্ন', signIn: 'ছাইন ইন', signOut: 'ছাইন আউট', dashboard: 'ডেছব’ৰ্ড', checkEligibility: 'যোগ্যতা চাওক' },
    hero: { badge: 'AI সন্ধান • 4,695+ আঁচনি', titleStart: 'আপুনি যোগ্য চৰকাৰী আঁচনিসমূহ ', titleAccent: 'তৎক্ষণাৎ বিচাৰি উলিয়াওক', titleEnd: '।', sub: 'SchemeGuide-এ ছাত্ৰ, কৃষক, মহিলা উদ্যোগী আৰু জ্যেষ্ঠ নাগৰিকক বৃত্তি, ৰাজসাহায্য আৰু পেঞ্চন আঁচনিৰ সৈতে সঠিক নিয়মৰ জৰিয়তে সংযোগ কৰে।', cta: 'মোৰ যোগ্যতা পৰীক্ষা কৰক' },
    shell: { dashboard: 'ডেছব’ৰ্ড', schemes: 'আঁচনিসমূহ', reviews: 'পৰ্যালোচনা প্ৰয়োজন', payments: 'পেমেণ্ট', settings: 'ছেটিংছ', searchPlaceholder: 'আঁচনি বিচাৰক…', evidenceTitle: 'প্ৰমাণ-ভিত্তিক', evidenceBody: 'সিদ্ধান্তসমূহ পৰীক্ষিত নিয়মৰ ওপৰত আধাৰিত।' },
    dashboard: { badge: 'পৰীক্ষিত নাগৰিক সহায়তা', title: 'আপুনি যোগ্য চৰকাৰী আঁচনি বিচাৰক', sub: 'এবাৰ নথিপত্ৰ আপল’ড কৰক। প্ৰতিটো সিদ্ধান্ত প্ৰমাণসহ জানক।', startCta: 'নতুন মূল্যায়ন আৰম্ভ কৰক', browseCta: 'মিলা আঁচনিসমূহ চাওক', categoriesTitle: 'শ্ৰেণী অনুসৰি আঁচনি' },
    settings: { title: 'ছেটিংছ আৰু একাউণ্ট', subtitle: 'প্ৰ’ফাইল, সুৰক্ষা, জাননী, ভাষা, গোপনীয়তা আৰু Razorpay ৰচিদ পৰিচালনা কৰক।', tabs: { profile: 'প্ৰ’ফাইল', security: 'সুৰক্ষা', notifications: 'জাননী', preferences: 'পছন্দ', privacy: 'গোপনীয়তা', billing: 'পেমেণ্ট', support: 'সহায়' }, synced: 'Supabase RLS-ত ছিংক কৰা', localMode: 'লোকেল ব্ৰাউজাৰ ষ্ট’ৰেজ' },
  },
  ur: {
    nav: { how: 'یہ کیسے کام کرتا ہے', explore: 'اسکیمیں دیکھیں', calc: 'اہلیت چیکر', farmers: 'کسانوں کے لیے', scholarships: 'وظائف', faqs: 'سوالات', signIn: 'سائن ان', signOut: 'سائن آؤٹ', dashboard: 'ڈیش بورڈ', checkEligibility: 'اہلیت چیک کریں' },
    hero: { badge: 'AI تلاش • 4,695+ اسکیمیں دستیاب', titleStart: 'جن سرکاری اسکیموں کے لیے آپ اہل ہیں ', titleAccent: 'انہیں فوراً دریافت کریں', titleEnd: '۔', sub: 'SchemeGuide طلبہ، کسانوں، خواتین کاروباریوں اور بزرگ شہریوں کو وظائف، سبسڈی اور پینشن اسکیموں سے درست قواعد کے ذریعے جوڑتا ہے۔', cta: 'میری اہلیت چیک کریں' },
    shell: { dashboard: 'ڈیش بورڈ', schemes: 'اسکیمیں', reviews: 'جائزہ ضروری', payments: 'ادائیگیاں', settings: 'ترتیبات', searchPlaceholder: 'اسکیمیں تلاش کریں…', evidenceTitle: 'ثبوت پر مبنی', evidenceBody: 'فیصلے تصدیق شدہ قواعد سے آتے ہیں، AI قیاس سے نہیں۔' },
    dashboard: { badge: 'تصدیق شدہ شہری معاونت', title: 'اہل سرکاری اسکیمیں دریافت کریں', sub: 'اپنے دستاویزات ایک بار اپ لوڈ کریں اور ہر فیصلہ ثبوت کے ساتھ دیکھیں۔', startCta: 'نیا جائزہ شروع کریں', browseCta: 'مناسب اسکیمیں دیکھیں', categoriesTitle: 'زمرے کے لحاظ سے اسکیمیں' },
    settings: { title: 'ترتیبات اور اکاؤنٹ', subtitle: 'پروفائل، سیکیورٹی، الرٹس، زبان، پرائیویسی اور Razorpay رسیدیں منظم کریں۔', tabs: { profile: 'پروفائل', security: 'سیکیورٹی', notifications: 'اطلاعات', preferences: 'ترجیحات', privacy: 'پرائیویسی اور ڈیٹا', billing: 'ادائیگیاں', support: 'مدد' }, synced: 'Supabase RLS سے منسلک', localMode: 'لوکل براؤزر اسٹوریج' },
  },
};

export function hasFullTranslationPack(code: AppLang): boolean {
  return Boolean(PACKS[code]);
}

interface LanguageContextValue {
  lang: AppLang;
  setLang: (next: AppLang) => void;
  t: Dict;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: () => {},
  t: EN,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLang>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return isAppLang(saved) ? saved : 'en';
    } catch {
      return 'en';
    }
  });

  const setLang = (next: AppLang) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  };

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' || lang === 'sd' ? 'rtl' : 'ltr';
  }, [lang]);

  return (
    <LanguageContext.Provider value={{ lang, setLang, t: PACKS[lang] ?? EN }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
