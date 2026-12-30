import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  ChevronDown,
  Globe,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import { Link } from '../../lib/router';

interface HeroSectionProps {
  isSignedIn: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onCheckEligibility: (query?: string) => void;
}

type Lang = 'en' | 'hi';
type WidgetTab = 'search' | 'eligibility';

const AGE_GROUPS = ['18–25', '26–40', '41–59', '60+'] as const;
const STATES = [
  'All India',
  'Maharashtra',
  'Uttar Pradesh',
  'Karnataka',
  'Tamil Nadu',
  'Gujarat',
  'Rajasthan',
  'Bihar',
  'West Bengal',
] as const;

const COPY = {
  en: {
    badge: 'AI-Powered Discovery • 4,695+ Schemes Indexed',
    titleStart: 'Discover Government Schemes ',
    titleAccent: 'You Are Eligible For',
    titleEnd: '. Instantly.',
    sub: 'SchemeGuide pairs AI-assisted search with deterministic rules to match Indian students, farmers, women entrepreneurs, and seniors with scholarships, subsidies, pensions, and social welfare benefits.',
    tabSearch: 'Search Scheme',
    tabEligibility: 'Check My Eligibility',
    placeholder: 'Occupation or need (student, farmer...)',
    ageLabel: 'Age group',
    stateLabel: 'State',
    cta: 'Check My Eligibility',
    trust: 'Free Discovery • Official Portal Checklists • English & हिन्दी',
    checkBtn: 'Check Eligibility',
    nav: {
      how: 'How It Works',
      explore: 'Explore Schemes',
      calc: 'Eligibility Calculator',
      farmers: 'For Farmers',
      scholarships: 'Scholarships',
      faqs: 'FAQs',
    },
    stats: [
      { value: '4,695+', label: 'Central & State Schemes' },
      { value: 'Rule-Verified', label: 'Deterministic Engine' },
      { value: 'Free & Open', label: 'English & हिन्दी Support' },
    ],
  },
  hi: {
    badge: 'AI-संचालित खोज • 4,695+ योजनाएँ सूचीबद्ध',
    titleStart: 'उन सरकारी योजनाओं को खोजें ',
    titleAccent: 'जिनके लिए आप पात्र हैं',
    titleEnd: '। तुरंत।',
    sub: 'SchemeGuide भारतीय छात्रों, किसानों, महिला उद्यमियों और वरिष्ठ नागरिकों को छात्रवृत्ति, सब्सिडी, पेंशन और कल्याण योजनाओं से सटीक नियमों के साथ तुरंत जोड़ता है।',
    tabSearch: 'योजना खोजें',
    tabEligibility: 'पात्रता जांचें',
    placeholder: 'व्यवसाय या ज़रूरत लिखें (जैसे: छात्र, किसान, व्यवसाय...)',
    ageLabel: 'आयु वर्ग',
    stateLabel: 'राज्य',
    cta: 'मेरी पात्रता जांचें',
    trust: 'निःशुल्क खोज • आधिकारिक दस्तावेज़ सूची • हिंदी व अंग्रेज़ी',
    checkBtn: 'पात्रता जांचें',
    nav: {
      how: 'कैसे काम करता है',
      explore: 'योजनाएँ देखें',
      calc: 'पात्रता कैलकुलेटर',
      farmers: 'किसानों के लिए',
      scholarships: 'छात्रवृत्ति',
      faqs: 'सामान्य प्रश्न',
    },
    stats: [
      { value: '4,695+', label: 'केंद्र व राज्य योजनाएँ' },
      { value: 'नियम-सत्यापित', label: 'सटीक पात्रता इंजन' },
      { value: 'निःशुल्क', label: 'हिंदी व अंग्रेज़ी सहायता' },
    ],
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
  const [tab, setTab] = useState<WidgetTab>('eligibility');
  const [query, setQuery] = useState('');
  const [age, setAge] = useState<string>('26–40');
  const [stateName, setStateName] = useState<string>('All India');
  const t = COPY[lang];

  const handleWidgetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parts = [query.trim()];
    if (stateName !== 'All India') parts.push(stateName);
    if (tab === 'eligibility') parts.push(`age ${age}`);
    onCheckEligibility(parts.filter(Boolean).join(' '));
  };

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

        {/* Desktop full-bleed right-focused hero image (zero seams, clean sky) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 hidden lg:block">
          <img
            src="/hero/schemeguide-hero.jpg"
            alt=""
            className="h-full w-full object-cover object-[78%_48%]"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(248,250,252,0.90) 0%, rgba(248,250,252,0.74) 30%, rgba(248,250,252,0.22) 48%, rgba(248,250,252,0.0) 64%)',
            }}
          />
          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#f8fafc] to-transparent" />
        </div>

        {/* Mobile/Tablet top hero visual */}
        <div className="relative h-56 w-full overflow-hidden sm:h-72 lg:hidden">
          <img
            src="/hero/schemeguide-hero.jpg"
            alt="Diverse Indian citizens — student, farmer, entrepreneur, senior, and schoolgirl — connected to government schemes"
            className="h-full w-full object-cover object-[72%_52%]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#f8fafc] via-[#f8fafc]/70 to-transparent"
          />
          {/* Mobile language toggle */}
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
            className="absolute right-4 top-3 inline-flex items-center gap-1.5 rounded-full border border-white/60 bg-white/80 px-3 py-1 text-xs font-semibold text-[#0B1F33] shadow-sm backdrop-blur-md sm:hidden"
          >
            <Globe className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
            {lang === 'en' ? 'हिन्दी' : 'English'}
          </button>
        </div>

        {/* Foreground Content Grid */}
        <div className="relative z-10 mx-auto max-w-7xl px-4 pb-12 pt-2 sm:px-6 lg:px-8 lg:py-16">
          <div className="w-full max-w-[540px] lg:max-w-[49%]">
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
              className="mt-5 font-display text-3xl font-bold leading-[1.12] tracking-tight text-[#0B1F33] sm:text-4xl lg:text-[46px]"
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
              className="mt-4 max-w-xl text-sm leading-relaxed text-[#334155] sm:text-base"
            >
              {t.sub}
            </motion.p>

            {/* Frosted Glass Interactive Discovery Widget */}
            <motion.form
              onSubmit={handleWidgetSubmit}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.4 }}
              className="sg-sheen relative mt-6 rounded-[20px] border border-white/75 bg-white/60 p-4 shadow-[0_12px_40px_rgba(31,38,135,0.12)] backdrop-blur-2xl transition-all duration-300 hover:shadow-[0_18px_48px_rgba(37,99,235,0.16)] sm:p-5"
            >
              {/* 2-Tab Selector */}
              <div
                role="tablist"
                aria-label="Discovery mode"
                className="grid grid-cols-2 gap-1 rounded-[14px] border border-white/70 bg-slate-100/75 p-1 backdrop-blur-sm"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'search'}
                  onClick={() => setTab('search')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-[10px] px-3 py-2 text-xs font-semibold transition sm:text-[13px] ${
                    tab === 'search'
                      ? 'bg-white text-[#0B1F33] shadow-sm'
                      : 'text-[#475569] hover:text-[#0B1F33]'
                  }`}
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.tabSearch}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'eligibility'}
                  onClick={() => setTab('eligibility')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-[10px] px-3 py-2 text-xs font-semibold transition sm:text-[13px] ${
                    tab === 'eligibility'
                      ? 'bg-white text-[#0B1F33] shadow-sm'
                      : 'text-[#475569] hover:text-[#0B1F33]'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
                  <span>{t.tabEligibility}</span>
                </button>
              </div>

              {/* Search / Need Input */}
              <div className="relative mt-3.5">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#475569]" aria-hidden="true" />
                <input
                  type="text"
                  aria-label="Occupation or scheme need"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.placeholder}
                  className="w-full rounded-[12px] border border-slate-200/90 bg-white/85 py-3 pl-10 pr-4 text-sm text-[#0B1F33] placeholder:text-[#64748b] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                />
              </div>

              {/* Quick Age Pills + State Selector */}
              <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t.ageLabel}>
                  {AGE_GROUPS.map((grp) => (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => setAge(grp)}
                      className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                        age === grp
                          ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-sm'
                          : 'border-slate-200/90 bg-white/75 text-[#334155] hover:border-[#2563EB]/40'
                      }`}
                    >
                      {grp}
                    </button>
                  ))}
                </div>

                <label className="relative shrink-0">
                  <select
                    aria-label={t.stateLabel}
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="w-full appearance-none rounded-[12px] border border-slate-200/90 bg-white/85 py-1.5 pl-3 pr-8 text-xs font-medium text-[#0B1F33] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 sm:w-auto"
                  >
                    {STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#475569]" aria-hidden="true" />
                </label>
              </div>

              {/* Gradient CTA Button */}
              <button
                type="submit"
                className="sg-sheen mt-4 flex w-full items-center justify-center gap-2 rounded-[14px] bg-gradient-to-r from-[#2563EB] to-[#0F766E] px-6 py-3.5 text-sm font-semibold text-white shadow-[0_8px_22px_rgba(37,99,235,0.28)] transition-all duration-300 hover:-translate-y-0.5 hover:from-[#1d4ed8] hover:to-[#115e59] hover:shadow-[0_12px_28px_rgba(15,118,110,0.32)]"
              >
                <span>{t.cta}</span>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </button>

              <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-[11px] font-medium text-[#334155]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#0F766E]" aria-hidden="true" />
                <span>{t.trust}</span>
              </p>
            </motion.form>

            {/* 3 Glassmorphic Quick Stat Mini-Cards (honest, verified metrics) */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.5 }}
              className="mt-5 grid grid-cols-3 gap-2.5 sm:gap-3"
            >
              {t.stats.map((item) => (
                <div
                  key={item.value}
                  className="rounded-[14px] border border-white/75 bg-white/60 px-2.5 py-3 text-center shadow-[0_8px_24px_rgba(31,38,135,0.08)] backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-[#2563EB]/30 hover:shadow-[0_12px_30px_rgba(37,99,235,0.16)] sm:px-3"
                >
                  <p className="font-display text-sm font-bold tracking-tight text-[#0B1F33] sm:text-base">
                    {item.value}
                  </p>
                  <p className="mt-0.5 text-[10px] font-medium leading-snug text-[#334155] sm:text-[11px]">
                    {item.label}
                  </p>
                </div>
              ))}
            </motion.div>
          </div>
        </div>
      </section>
    </>
  );
}
