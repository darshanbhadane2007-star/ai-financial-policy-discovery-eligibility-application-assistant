import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type AppLang = 'en' | 'hi' | 'mr' | 'ta';

export const LANG_OPTIONS: { code: AppLang; label: string; native: string }[] = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'mr', label: 'Marathi', native: 'मराठी' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்' },
];

const STORAGE_KEY = 'schemeguide_lang';

function isAppLang(val: unknown): val is AppLang {
  return val === 'en' || val === 'hi' || val === 'mr' || val === 'ta';
}

export const TRANSLATIONS = {
  en: {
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
  },
  hi: {
    nav: {
      how: 'कैसे काम करता है',
      explore: 'योजनाएँ देखें',
      calc: 'पात्रता कैलकुलेटर',
      farmers: 'किसानों के लिए',
      scholarships: 'छात्रवृत्ति',
      faqs: 'सामान्य प्रश्न',
      signIn: 'साइन इन',
      signOut: 'साइन आउट',
      dashboard: 'डैशबोर्ड',
      checkEligibility: 'पात्रता जांचें',
    },
    hero: {
      badge: 'AI-संचालित खोज • 4,695+ योजनाएँ सूचीबद्ध',
      titleStart: 'उन सरकारी योजनाओं को खोजें ',
      titleAccent: 'जिनके लिए आप पात्र हैं',
      titleEnd: '। तुरंत।',
      sub: 'SchemeGuide भारतीय छात्रों, किसानों, महिला उद्यमियों और वरिष्ठ नागरिकों को छात्रवृत्ति, सब्सिडी, पेंशन और कल्याण योजनाओं से सटीक नियमों के साथ तुरंत जोड़ता है।',
      cta: 'मेरी पात्रता जांचें',
    },
    shell: {
      dashboard: 'डैशबोर्ड',
      schemes: 'योजनाएँ',
      reviews: 'समीक्षा आवश्यक',
      payments: 'भुगतान',
      settings: 'सेटिंग्स',
      searchPlaceholder: 'योजनाएँ खोजें…',
      evidenceTitle: 'प्रमाण-आधारित',
      evidenceBody: 'निर्णय सत्यापित नियमों से आते हैं, AI अनुमान से नहीं। हर परिणाम अपने स्रोत से जुड़ा होता है।',
    },
    dashboard: {
      badge: 'सत्यापित नागरिक सहायता',
      title: 'उन सरकारी योजनाओं को खोजें जिनके लिए आप पात्र हैं',
      sub: 'अपने दस्तावेज़ एक बार अपलोड करें। हम सत्यापित योजना नियमों से मिलान करते हैं और हर निर्णय प्रमाण सहित समझाते हैं।',
      startCta: 'नया मूल्यांकन शुरू करें',
      browseCta: 'मेल खाती योजनाएँ देखें',
      categoriesTitle: 'श्रेणी के अनुसार योजनाएँ खोजें',
    },
    settings: {
      title: 'सेटिंग्स और खाता',
      subtitle: 'अपनी प्रोफ़ाइल, सुरक्षा, अलर्ट, भाषा, गोपनीयता और YouPI सेवा शुल्क रसीदें प्रबंधित करें।',
      tabs: {
        profile: 'प्रोफ़ाइल',
        security: 'खाता और सुरक्षा',
        notifications: 'सूचनाएँ',
        preferences: 'प्राथमिकताएँ',
        privacy: 'गोपनीयता और डेटा',
        billing: 'भुगतान और बिलिंग',
        support: 'सहायता',
      },
      synced: 'Supabase RLS से सिंक किया गया',
      localMode: 'लोकल ब्राउज़र स्टोरेज मोड',
    },
  },
  mr: {
    nav: {
      how: 'कसे कार्य करते',
      explore: 'योजना पहा',
      calc: 'पात्रता कॅल्क्युलेटर',
      farmers: 'शेतकऱ्यांसाठी',
      scholarships: 'शिष्यवृत्ती',
      faqs: 'सामान्य प्रश्न',
      signIn: 'साइन इन',
      signOut: 'साइन आउट',
      dashboard: 'डॅशबोर्ड',
      checkEligibility: 'पात्रता तपासा',
    },
    hero: {
      badge: 'AI-आधारित शोध • 4,695+ योजना उपलब्ध',
      titleStart: 'तुम्ही पात्र असलेल्या सरकारी योजना ',
      titleAccent: 'तात्काळ शोधा',
      titleEnd: '.',
      sub: 'SchemeGuide भारतीय विद्यार्थी, शेतकरी, महिला उद्योजक आणि ज्येष्ठ नागरिकांना शिष्यवृत्ती, अनुदान, पेन्शन आणि कल्याणकारी योजनांशी अचूक नियमांद्वारे जोडते.',
      cta: 'माझी पात्रता तपासा',
    },
    shell: {
      dashboard: 'डॅशबोर्ड',
      schemes: 'योजना',
      reviews: 'तपासणी आवश्यक',
      payments: 'देयके',
      settings: 'सेटिंग्ज',
      searchPlaceholder: 'योजना शोधा…',
      evidenceTitle: 'पुराव्यावर आधारित',
      evidenceBody: 'निर्णय सत्यापित नियमांवर आधारित असतात, केवळ AI अंदाजावर नाही. प्रत्येक निकाल मूळ स्रोताशी जोडलेला आहे.',
    },
    dashboard: {
      badge: 'सत्यापित नागरिक सहाय्य',
      title: 'तुम्ही पात्र असलेल्या सरकारी योजना शोधा',
      sub: 'तुमची कागदपत्रे एकदाच अपलोड करा. आम्ही सत्यापित नियमांशी जुळणी करून प्रत्येक निर्णय पुराव्यासह स्पष्ट करतो.',
      startCta: 'नवीन मूल्यांकन सुरू करा',
      browseCta: 'जुळणाऱ्या योजना पहा',
      categoriesTitle: 'श्रेणीनुसार योजना शोधा',
    },
    settings: {
      title: 'सेटिंग्ज आणि खाते',
      subtitle: 'तुमचे प्रोफाइल, सुरक्षा, सूचना, भाषा, गोपनीयता आणि YouPI सेवा शुल्क पावत्या व्यवस्थापित करा.',
      tabs: {
        profile: 'प्रोफाइल',
        security: 'खाते व सुरक्षा',
        notifications: 'सूचना',
        preferences: 'प्राधान्ये',
        privacy: 'गोपनीयता व डेटा',
        billing: 'देयके व बिलिंग',
        support: 'मदत व आधार',
      },
      synced: 'Supabase RLS सह सिंक',
      localMode: 'स्थानिक ब्राउझर स्टोरेज मोड',
    },
  },
  ta: {
    nav: {
      how: 'எப்படி செயல்படுகிறது',
      explore: 'திட்டங்களை காண்க',
      calc: 'தகுதி கணிப்பான்',
      farmers: 'விவசாயிகளுக்கு',
      scholarships: 'கல்வி உதவித்தொகை',
      faqs: 'அடிக்கடி கேட்கப்படும் கேள்விகள்',
      signIn: 'உள்நுழைக',
      signOut: 'வெளியேறு',
      dashboard: 'முகப்பு',
      checkEligibility: 'தகுதியை சரிபார்க்க',
    },
    hero: {
      badge: 'AI-வழி தேடல் • 4,695+ திட்டங்கள்',
      titleStart: 'நீங்கள் தகுதியான அரசு திட்டங்களை ',
      titleAccent: 'உடனடியாக கண்டறியுங்கள்',
      titleEnd: '.',
      sub: 'SchemeGuide மாணவர்கள், விவசாயிகள், பெண் தொழில்முனைவோர் மற்றும் மூத்த குடிமக்களை உதவித்தொகை, மானியங்கள், ஓய்வூதியம் மற்றும் நலத்திட்டங்களுடன் துல்லியமாக இணைக்கிறது.',
      cta: 'என் தகுதியை சரிபார்க்க',
    },
    shell: {
      dashboard: 'முகப்பு',
      schemes: 'திட்டங்கள்',
      reviews: 'ஆய்வு தேவை',
      payments: 'கட்டணங்கள்',
      settings: 'அமைப்புகள்',
      searchPlaceholder: 'திட்டங்களை தேடுக…',
      evidenceTitle: 'ஆதார அடிப்படையிலானது',
      evidenceBody: 'முடிவுகள் சரிபார்க்கப்பட்ட விதிகளிலிருந்து வருகின்றன, AI ஊகத்திலிருந்து அல்ல. ஒவ்வொரு முடிவும் அதன் மூலத்துடன் இணைக்கப்பட்டுள்ளது.',
    },
    dashboard: {
      badge: 'சரிபார்க்கப்பட்ட குடிமக்கள் உதவி',
      title: 'நீங்கள் தகுதியான அரசு திட்டங்களை கண்டறியுங்கள்',
      sub: 'உங்கள் ஆவணங்களை ஒருமுறை பதிவேற்றுங்கள். சரிபார்க்கப்பட்ட விதிகளுடன் ஒப்பிட்டு ஒவ்வொரு முடிவையும் தெளிவாக விளக்குகிறோம்.',
      startCta: 'புதிய மதிப்பீட்டை தொடங்கு',
      browseCta: 'பொருந்தும் திட்டங்களை காண்க',
      categoriesTitle: 'வகை வாரியாக திட்டங்களை தேடுக',
    },
    settings: {
      title: 'அமைப்புகள் & கணக்கு',
      subtitle: 'உங்கள் சுயவிவரம், பாதுகாப்பு, அறிவிப்புகள், மொழி, தனியுரிமை மற்றும் YouPI கட்டண ரசீதுகளை நிர்வகிக்கவும்.',
      tabs: {
        profile: 'சுயவிவரம்',
        security: 'கணக்கு & பாதுகாப்பு',
        notifications: 'அறிவிப்புகள்',
        preferences: 'விருப்பங்கள்',
        privacy: 'தனியுரிமை & தரவு',
        billing: 'கட்டணங்கள் & பில்லிங்',
        support: 'உதவி & ஆதரவு',
      },
      synced: 'Supabase RLS உடன் ஒத்திசைக்கப்பட்டது',
      localMode: 'உள்ளூர் உலாவி சேமிப்பு முறை',
    },
  },
} as const;

type Dict = (typeof TRANSLATIONS)['en'];

interface LanguageContextValue {
  lang: AppLang;
  setLang: (next: AppLang) => void;
  t: Dict;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: () => {},
  t: TRANSLATIONS.en,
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
  }, [lang]);

  return (
    <LanguageContext.Provider value={{ lang, setLang, t: TRANSLATIONS[lang] as unknown as Dict }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
