import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Globe,
} from 'lucide-react';
import { Link } from '../../lib/router';
import { LANG_OPTIONS, useLanguage, type AppLang } from '../../lib/i18n';

interface HeroSectionProps {
  isSignedIn: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onCheckEligibility: (query?: string) => void;
}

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

const SLIDE_INTERVAL_MS = 4000;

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
  const { lang, setLang, t } = useLanguage();
  const [slideIdx, setSlideIdx] = useState(0);
  const nextLang = () => {
    const idx = LANG_OPTIONS.findIndex((o) => o.code === lang);
    setLang(LANG_OPTIONS[(idx + 1) % LANG_OPTIONS.length].code);
  };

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
                onChange={(e) => setLang(e.target.value as AppLang)}
                className="appearance-none rounded-full border border-[#0B1F33]/15 bg-white/70 py-1.5 pl-8 pr-7 text-xs font-semibold text-[#0B1F33] backdrop-blur-sm transition hover:border-[#2563EB]/40 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
              >
                {LANG_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>{opt.native}</option>
                ))}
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
                  {t.nav.dashboard}
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="rounded-full px-2.5 py-2 text-xs font-semibold text-[#0B1F33] transition hover:text-[#2563EB] sm:text-sm"
                >
                  {t.nav.signOut}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="rounded-full px-3 py-2 text-xs font-semibold text-[#0B1F33] transition hover:bg-white/60 hover:text-[#2563EB] sm:text-sm"
                >
                  {t.nav.signIn}
                </button>
                <button
                  type="button"
                  onClick={() => onCheckEligibility()}
                  className="hidden rounded-full border border-[#0F766E]/25 bg-white/70 px-4 py-2 text-xs font-semibold text-[#0B1F33] shadow-[0_4px_16px_rgba(15,118,110,0.16)] backdrop-blur-md transition hover:-translate-y-0.5 hover:border-[#2563EB]/40 hover:shadow-[0_6px_22px_rgba(37,99,235,0.22)] sm:inline-flex sm:text-sm"
                >
                  {t.nav.checkEligibility}
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-x-clip overflow-y-hidden border-b border-zinc-200 bg-white">
        {/* Desktop full-bleed 4K 4-image smooth crossfade slideshow (4s interval) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 hidden lg:block">
          {HERO_SLIDES.map((slide, idx) => (
            <img
              key={slide.src}
              src={slide.src}
              alt=""
              loading={idx === 0 ? 'eager' : 'lazy'}
              fetchPriority={idx === 0 ? 'high' : 'low'}
              decoding={idx === 0 ? 'sync' : 'async'}
              className={`absolute inset-0 h-full w-full object-cover transition-[opacity,transform] duration-[1200ms] ease-in-out motion-reduce:transition-none ${slide.desktopPos} ${
                idx === slideIdx ? 'scale-100 opacity-100' : 'scale-[1.03] opacity-0'
              }`}
            />
          ))}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(255,255,255,0.98) 0%, rgba(255,255,255,0.94) 36%, rgba(255,255,255,0.52) 48%, rgba(255,255,255,0.0) 60%)',
            }}
          />
          <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-white to-transparent" />
        </div>

        {/* Mobile/Tablet top hero 4K slideshow */}
        <div className="relative h-60 w-full overflow-hidden sm:h-72 lg:hidden">
          {HERO_SLIDES.map((slide, idx) => (
            <img
              key={slide.src}
              src={slide.src}
              alt={idx === slideIdx ? slide.alt : ''}
              loading={idx === 0 ? 'eager' : 'lazy'}
              fetchPriority={idx === 0 ? 'high' : 'low'}
              decoding={idx === 0 ? 'sync' : 'async'}
              className={`absolute inset-0 h-full w-full object-cover transition-[opacity,transform] duration-[1200ms] ease-in-out motion-reduce:transition-none ${slide.mobilePos} ${
                idx === slideIdx ? 'scale-100 opacity-100' : 'scale-[1.03] opacity-0'
              }`}
            />
          ))}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#f8fafc] via-[#f8fafc]/60 to-transparent"
          />
          {/* Mobile language switcher (cycles English → हिन्दी → मराठी → தமிழ்) */}
          <button
            type="button"
            onClick={nextLang}
            aria-label="Switch language"
            className="absolute right-4 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/60 bg-white/80 px-3 py-1 text-xs font-semibold text-[#0B1F33] shadow-sm backdrop-blur-md sm:hidden"
          >
            <Globe className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
            {LANG_OPTIONS.find((o) => o.code === lang)?.native}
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

        {/* Desktop slide indicator dots (no slide number) */}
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
        </div>

        {/* Foreground Content Grid */}
        <div className="relative z-10 mx-auto flex max-w-7xl items-center px-4 pb-14 pt-4 sm:px-6 lg:min-h-[540px] lg:px-8 lg:py-24">
          <div className="w-full max-w-[540px] lg:max-w-[46%]">
            {/* Tagline Badge */}
            <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200/90 bg-white/90 px-3.5 py-1 text-xs font-medium text-zinc-800 shadow-[0_1px_2px_rgba(9,9,11,0.04)] backdrop-blur-sm">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" aria-hidden="true" />
              <span>{t.hero.badge}</span>
            </div>

            {/* Headline */}
            <h1 className="mt-5 font-display text-3xl font-semibold leading-[1.12] tracking-[-0.03em] text-zinc-950 sm:text-4xl lg:text-[46px]">
              {t.hero.titleStart}
              <span className="text-emerald-700">
                {t.hero.titleAccent}
              </span>
              {t.hero.titleEnd}
            </h1>

            {/* Subheadline */}
            <p className="mt-5 max-w-xl text-sm leading-relaxed text-zinc-700 sm:text-[15.5px]">
              {t.hero.sub}
            </p>

            {/* Primary Actions */}
            <div className="mt-7 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onCheckEligibility()}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-emerald-700 px-5 text-sm font-medium text-white shadow-[0_1px_2px_rgba(4,120,87,0.28)] transition-colors duration-150 hover:bg-emerald-800 cursor-pointer"
              >
                <span>{isSignedIn ? t.nav.dashboard : t.hero.cta}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <a
                href="#how-it-works"
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-zinc-300 bg-white/90 px-5 text-sm font-medium text-zinc-900 shadow-[0_1px_2px_rgba(9,9,11,0.04)] backdrop-blur-sm transition-colors duration-150 hover:bg-zinc-50"
              >
                <span>{t.nav.how}</span>
                <ChevronDown className="h-4 w-4 text-zinc-600" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
