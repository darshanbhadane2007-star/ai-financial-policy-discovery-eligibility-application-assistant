import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ChevronDown,
  Globe,
  Sparkles,
} from 'lucide-react';
import { Link } from '../../lib/router';

interface HeroSectionProps {
  isSignedIn: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onCheckEligibility: (query?: string) => void;
}

type Lang = 'en' | 'hi';

const HERO_SLIDES = [
  {
    src: '/hero/schemeguide-hero-4k.webp',
    alt: 'Diverse Indian citizens connected to government schemes across India',
    desktopPos: 'object-[78%_48%]',
    mobilePos: 'object-[72%_52%]',
  },
  {
    src: '/hero/slide-2-agriculture-4k.webp',
    alt: 'Indian farmer family exploring PM-KISAN, Crop Insurance, Soil Health Card, and Solar Pump schemes',
    desktopPos: 'object-[80%_26%]',
    mobilePos: 'object-[70%_42%]',
  },
  {
    src: '/hero/slide-3-msme-4k.webp',
    alt: 'Indian women entrepreneurs exploring Mudra Loan, PM Vishwakarma, Skill India, and PMEGP schemes',
    desktopPos: 'object-[78%_32%]',
    mobilePos: 'object-[68%_40%]',
  },
  {
    src: '/hero/slide-4-farmer-4k.webp',
    alt: 'Indian farmer inspecting lush green crops beside drip irrigation at sunrise',
    desktopPos: 'object-[75%_14%]',
    mobilePos: 'object-[68%_22%]',
  },
] as const;

const SLIDE_INTERVAL_MS = 2000;

const COPY = {
  en: {
    badge: 'AI-Powered Discovery • 4,695+ Schemes Indexed',
    titleStart: 'Discover Government Schemes ',
    titleAccent: 'You Are Eligible For',
    titleEnd: '. Instantly.',
    sub: 'SchemeGuide pairs AI-assisted search with deterministic rules to match Indian students, farmers, women entrepreneurs, and seniors with scholarships, subsidies, pensions, and social welfare benefits.',
    cta: 'Check My Eligibility',
    checkBtn: 'Check Eligibility',
    nav: {
      how: 'How It Works',
      explore: 'Explore Schemes',
      calc: 'Eligibility Calculator',
      farmers: 'For Farmers',
      scholarships: 'Scholarships',
      faqs: 'FAQs',
    },
  },
  hi: {
    badge: 'AI-संचालित खोज • 4,695+ योजनाएँ सूचीबद्ध',
    titleStart: 'उन सरकारी योजनाओं को खोजें ',
    titleAccent: 'जिनके लिए आप पात्र हैं',
    titleEnd: '। तुरंत।',
    sub: 'SchemeGuide भारतीय छात्रों, किसानों, महिला उद्यमियों और वरिष्ठ नागरिकों को छात्रवृत्ति, सब्सिडी, पेंशन और कल्याण योजनाओं से सटीक नियमों के साथ तुरंत जोड़ता है।',
    cta: 'मेरी पात्रता जांचें',
    checkBtn: 'पात्रता जांचें',
    nav: {
      how: 'कैसे काम करता है',
      explore: 'योजनाएँ देखें',
      calc: 'पात्रता कैलकुलेटर',
      farmers: 'किसानों के लिए',
      scholarships: 'छात्रवृत्ति',
      faqs: 'सामान्य प्रश्न',
    },
  },
} as const;

function SchemeGuideMark() {
  return (
    <svg
      width="36"
      height="36"
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className="h-9 w-9 shrink-0"
    >
      <rect x="6" y="4" width="22" height="27" rx="4" fill="#2563EB" />
      <path d="M10 11h14M10 15.5h10" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity="0.9" />
      <path d="M11 25h12M12.5 20.5v4.5M17 20.5v4.5M21.5 20.5v4.5M10.5 20.5h13L17 17.5l-6.5 3Z" fill="#0B1F33" stroke="#ffffff" strokeWidth="0.6" />
      <path d="M5 24c3 9 16 12 24 5" stroke="#0D9488" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="29" cy="27" r="7.5" fill="#0F766E" stroke="#ffffff" strokeWidth="1.8" />
      <path d="M25.6 27.1l2.3 2.3 4.5-4.7" stroke="#ffffff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function HeroSection({
  isSignedIn,
  onSignIn,
  onSignOut,
  onCheckEligibility,
}: HeroSectionProps) {
  const [lang, setLang] = useState<Lang>('en');
  const [slideIdx, setSlideIdx] = useState(0);
  const t = COPY[lang];

  useEffect(() => {
    const id = window.setTimeout(() => {
      setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearTimeout(id);
  }, [slideIdx]);

  return (
    <>
      {/* Glassmorphic Sticky Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/40 bg-white/60 shadow-[0_4px_24px_rgba(11,31,51,0.05)] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex shrink-0 items-center gap-2">
            <SchemeGuideMark />
            <span className="font-display text-lg font-bold tracking-tight text-[#0B1F33]">
              Scheme<span className="text-[#0F766E]">Guide</span>
            </span>
          </Link>

          <nav
            aria-label="Primary landing navigation"
            className="hidden items-center gap-5 text-[13px] font-medium text-[#0B1F33]/85 xl:flex"
          >
            <a href="#how-it-works" className="transition hover:text-[#2563EB]">{t.nav.how}</a>
            <a href="#categories" className="transition hover:text-[#2563EB]">{t.nav.explore}</a>
            <button
              type="button"
              onClick={() => onCheckEligibility()}
              className="transition hover:text-[#2563EB]"
            >
              {t.nav.calc}
            </button>
            <a href="#sectors" className="transition hover:text-[#2563EB]">{t.nav.farmers}</a>
            <a href="#sectors" className="transition hover:text-[#2563EB]">{t.nav.scholarships}</a>
            <a href="#faq" className="transition hover:text-[#2563EB]">{t.nav.faqs}</a>
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <label className="relative hidden items-center sm:inline-flex">
              <Globe className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
              <select
                aria-label="Select language"
                value={lang}
                onChange={(e) => setLang(e.target.value as Lang)}
                className="appearance-none rounded-full border border-[#0B1F33]/15 bg-white/70 py-1.5 pl-8 pr-7 text-xs font-semibold text-[#0B1F33] backdrop-blur-sm transition hover:border-[#2563EB]/40 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
              >
                <option value="en">English</option>
                <option value="hi">हिन्दी</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-[#0B1F33]/60" aria-hidden="true" />
            </label>

            {isSignedIn ? (
              <>
                <button
                  type="button"
                  onClick={() => onCheckEligibility()}
                  className="rounded-full border border-white/60 bg-gradient-to-r from-[#2563EB] to-[#0F766E] px-4 py-2 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(37,99,235,0.28)] transition hover:-translate-y-0.5 hover:shadow-lg sm:text-sm"
                >
                  Dashboard
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="rounded-full px-2.5 py-2 text-xs font-semibold text-[#0B1F33] transition hover:text-[#2563EB] sm:text-sm"
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="rounded-full px-3 py-2 text-xs font-semibold text-[#0B1F33] transition hover:bg-white/60 hover:text-[#2563EB] sm:text-sm"
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => onCheckEligibility()}
                  className="hidden rounded-full border border-[#0F766E]/25 bg-white/70 px-4 py-2 text-xs font-semibold text-[#0B1F33] shadow-[0_4px_16px_rgba(15,118,110,0.16)] backdrop-blur-md transition hover:-translate-y-0.5 hover:border-[#2563EB]/40 hover:shadow-[0_6px_22px_rgba(37,99,235,0.22)] sm:inline-flex sm:text-sm"
                >
                  {t.checkBtn}
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Glassmorphic Hero Section */}
      <section className="relative overflow-x-clip overflow-y-hidden border-b border-[#059669]/25 bg-[#f8fafc]">
        {/* Soft glowing decorative orbs behind left column */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-20 z-0 h-80 w-80 rounded-full bg-[#2563EB] opacity-20 blur-[100px] animate-pulse"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-[18%] top-[38%] z-0 h-72 w-72 rounded-full bg-[#0d9488] opacity-20 blur-[100px] animate-pulse"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-[8%] z-0 h-64 w-64 rounded-full bg-[#f59e0b] opacity-15 blur-[100px]"
        />

        {/* Desktop full-bleed 4K 4-image crossfade slideshow (always 2s interval) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 hidden lg:block">
          {HERO_SLIDES.map((slide, idx) => (
            <img
              key={slide.src}
              src={slide.src}
              alt=""
              fetchPriority={idx === 0 ? 'high' : 'auto'}
              decoding={idx === 0 ? 'sync' : 'async'}
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ease-in-out motion-reduce:transition-none ${slide.desktopPos} ${
                idx === slideIdx ? 'opacity-100' : 'opacity-0'
              }`}
            />
          ))}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(248,250,252,0.96) 0%, rgba(248,250,252,0.88) 32%, rgba(248,250,252,0.20) 48%, rgba(248,250,252,0.0) 58%)',
            }}
          />
          <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#f8fafc] to-transparent" />
        </div>

        {/* Mobile/Tablet top hero 4K slideshow */}
        <div className="relative h-60 w-full overflow-hidden sm:h-72 lg:hidden">
          {HERO_SLIDES.map((slide, idx) => (
            <img
              key={slide.src}
              src={slide.src}
              alt={idx === slideIdx ? slide.alt : ''}
              fetchPriority={idx === 0 ? 'high' : 'auto'}
              decoding={idx === 0 ? 'sync' : 'async'}
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ease-in-out motion-reduce:transition-none ${slide.mobilePos} ${
                idx === slideIdx ? 'opacity-100' : 'opacity-0'
              }`}
            />
          ))}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#f8fafc] via-[#f8fafc]/60 to-transparent"
          />
          {/* Mobile language toggle */}
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
            className="absolute right-4 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/60 bg-white/80 px-3 py-1 text-xs font-semibold text-[#0B1F33] shadow-sm backdrop-blur-md sm:hidden"
          >
            <Globe className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
            {lang === 'en' ? 'हिन्दी' : 'English'}
          </button>

          {/* Mobile slide dots */}
          <div
            aria-label="Mobile hero slideshow controls"
            className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/60 bg-white/75 px-2.5 py-1 shadow-sm backdrop-blur-md"
          >
            {HERO_SLIDES.map((slide, idx) => (
              <button
                key={slide.src}
                type="button"
                onClick={() => setSlideIdx(idx)}
                aria-label={`Show slide ${idx + 1} of ${HERO_SLIDES.length}`}
                aria-current={idx === slideIdx ? 'true' : undefined}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  idx === slideIdx ? 'w-5 bg-[#047857]' : 'w-1.5 bg-[#0B1F33]/35'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Desktop slide indicator dots + live counter */}
        <div
          aria-label="Hero slideshow controls"
          className="absolute bottom-4 right-6 z-20 hidden items-center gap-2 rounded-full border border-white/70 bg-white/75 px-3 py-1.5 shadow-sm backdrop-blur-md lg:flex"
        >
          {HERO_SLIDES.map((slide, idx) => (
            <button
              key={slide.src}
              type="button"
              onClick={() => setSlideIdx(idx)}
              aria-label={`Show slide ${idx + 1} of ${HERO_SLIDES.length}`}
              aria-current={idx === slideIdx ? 'true' : undefined}
              className={`h-2 rounded-full transition-all duration-300 ${
                idx === slideIdx ? 'w-6 bg-[#047857]' : 'w-2 bg-[#0B1F33]/35 hover:bg-[#0B1F33]/60'
              }`}
            />
          ))}
          <span className="ml-1 font-mono text-[11px] font-semibold text-[#0B1F33]">
            {slideIdx + 1}/{HERO_SLIDES.length}
          </span>
        </div>

        {/* Foreground Content Grid */}
        <div className="relative z-10 mx-auto flex max-w-7xl items-center px-4 pb-14 pt-4 sm:px-6 lg:min-h-[540px] lg:px-8 lg:py-24">
          <div className="w-full max-w-[540px] lg:max-w-[46%]">
            {/* Tagline Badge */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.1 }}
              className="sg-float inline-flex items-center gap-2 rounded-full border border-[#2563EB]/25 bg-white/70 px-4 py-1.5 text-xs font-semibold text-[#1e40af] shadow-[0_6px_20px_rgba(37,99,235,0.10)] backdrop-blur-md sm:text-sm"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" aria-hidden="true" />
              <span>{t.badge}</span>
            </motion.div>

            {/* Headline */}
            <motion.h1
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.2 }}
              className="mt-5 font-display text-3xl font-bold leading-[1.12] tracking-tight text-[#0B1F33] sm:text-4xl lg:text-[48px]"
            >
              {t.titleStart}
              <span className="bg-gradient-to-r from-[#2563EB] to-[#0F766E] bg-clip-text text-transparent">
                {t.titleAccent}
              </span>
              {t.titleEnd}
            </motion.h1>

            {/* Subheadline */}
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.3 }}
              className="mt-5 max-w-xl text-sm leading-relaxed text-[#334155] sm:text-base"
            >
              {t.sub}
            </motion.p>

            {/* Primary Actions */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.4 }}
              className="mt-8 flex flex-wrap items-center gap-3"
            >
              <button
                type="button"
                onClick={() => onCheckEligibility()}
                className="sg-sheen inline-flex items-center gap-2 rounded-[14px] bg-gradient-to-r from-[#2563EB] to-[#0F766E] px-6 py-3.5 text-sm font-semibold text-white shadow-[0_8px_22px_rgba(37,99,235,0.28)] transition-all duration-300 hover:-translate-y-0.5 hover:from-[#1d4ed8] hover:to-[#115e59] hover:shadow-[0_12px_28px_rgba(15,118,110,0.32)]"
              >
                <span>{isSignedIn ? 'Dashboard' : t.cta}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <a
                href="#how-it-works"
                className="inline-flex items-center gap-2 rounded-[14px] border border-white/80 bg-white/70 px-6 py-3.5 text-sm font-semibold text-[#0B1F33] shadow-[0_6px_20px_rgba(31,38,135,0.08)] backdrop-blur-md transition-all duration-300 hover:-translate-y-0.5 hover:border-[#2563EB]/30 hover:bg-white/90"
              >
                <span>{t.nav.how}</span>
                <ChevronDown className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
              </a>
            </motion.div>
          </div>
        </div>
      </section>
    </>
  );
}
