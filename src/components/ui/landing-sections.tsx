import {
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  HeartPulse,
  ShieldCheck,
  Sprout,
  Users,
  Wrench,
} from 'lucide-react';

interface LandingSectionsProps {
  isSignedIn: boolean;
  onPrimaryAction: () => void;
}

const STATS = [
  { value: '4,695+', label: 'Central & state schemes' },
  { value: '36 States/UTs', label: '790 districts & 7,112 talukas/circles' },
  { value: '6.77L+ Villages', label: 'Official Government LGD directory' },
  { value: 'BM25 + Rules', label: 'Hybrid search & deterministic checks' },
];

const STEPS = [
  {
    step: '01',
    title: 'Discover schemes',
    desc: 'Search across 4,695 central and state schemes by need, occupation, or life stage.',
    icon: FileSearch,
  },
  {
    step: '02',
    title: 'Review your profile',
    desc: 'Enter basic applicant details or upload supporting documents to extract key facts.',
    icon: ClipboardCheck,
  },
  {
    step: '03',
    title: 'Check eligibility',
    desc: 'Get transparent pass, fail, or needs-review results from scheme-specific rules.',
    icon: CheckCircle2,
  },
  {
    step: '04',
    title: 'Apply officially',
    desc: 'Follow required-document checklists and step-by-step instructions to official portals.',
    icon: ArrowRight,
  },
];

// Exact counts from rules/schemes.json
const CATEGORIES = [
  { name: 'Education & Learning', count: 724, icon: BookOpen, desc: 'Scholarships, fellowships, tuition waivers, and academic aid.' },
  { name: 'Social Welfare & Empowerment', count: 684, icon: Users, desc: 'Pensions, disability support, housing, and family protection.' },
  { name: 'Agriculture, Rural & Environment', count: 663, icon: Sprout, desc: 'Income support, crop insurance, irrigation, and rural loans.' },
  { name: 'Business & Entrepreneurship', count: 416, icon: Briefcase, desc: 'MSME credit, subsidies, startup grants, and self-employment.' },
  { name: 'Skills & Employment', count: 127, icon: Wrench, desc: 'Vocational training, apprenticeships, and livelihood programs.' },
  { name: 'Health & Wellness', count: 124, icon: HeartPulse, desc: 'Health coverage, maternal care, and medical assistance.' },
];

const TRUST_PILLARS = [
  {
    title: 'Evidence-backed decisions',
    desc: 'Eligibility outcomes come from structured, auditable rule sets—never opaque AI guesses.',
    icon: ShieldCheck,
  },
  {
    title: 'Document checklists',
    desc: 'See exact papers needed before you apply so applications avoid preventable rejections.',
    icon: ClipboardCheck,
  },
  {
    title: 'Independent guidance',
    desc: 'SchemeGuide helps citizens navigate schemes. Official approvals always happen on government portals.',
    icon: CheckCircle2,
  },
];

const FAQS = [
  {
    q: 'Is SchemeGuide an official government portal?',
    a: 'No. SchemeGuide is an independent discovery and eligibility-guidance assistant. All benefit approvals and final applications are handled strictly on official government portals.',
  },
  {
    q: 'How is my eligibility evaluated?',
    a: 'We combine hybrid BM25 + TF-IDF retrieval (with state and district awareness) to surface relevant schemes, then evaluate eligibility using a deterministic rule engine against official scheme conditions.',
  },
  {
    q: 'Is discovering schemes free?',
    a: 'Yes. Discovering schemes, checking eligibility, and reading document checklists are free. Optional application-assistance fees are clearly separated from government benefits.',
  },
  {
    q: 'How do I sign in?',
    a: 'Click Sign in in the header or any section below to continue with your Google account or email.',
  },
];

export function LandingSections({ isSignedIn, onPrimaryAction }: LandingSectionsProps) {
  const ctaLabel = isSignedIn ? 'Open dashboard' : 'Sign in to check eligibility';

  return (
    <div className="bg-white text-black">
      {/* Verified metrics strip */}
      <section id="stats" aria-label="Platform highlights" className="border-y border-zinc-200 bg-zinc-50/70">
        <div className="mx-auto grid max-w-6xl grid-cols-2 divide-x divide-y divide-zinc-200 sm:grid-cols-4 sm:divide-y-0">
          {STATS.map((item) => (
            <div key={item.label} className="px-5 py-7 text-center sm:py-8">
              <p className="font-display tabular-nums whitespace-nowrap text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl">
                {item.value}
              </p>
              <p className="mt-1.5 text-xs font-medium text-[#595959] sm:text-sm">{item.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Scheme Sector Spotlight (bespoke FLUX.1-schnell imagery + real indexed scheme names) */}
      <section id="sectors" aria-label="Featured scheme sectors" className="mx-auto max-w-6xl px-6 pt-16 lg:px-8 lg:pt-20">
        <div className="grid gap-6 md:grid-cols-3">
          <article className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-[var(--shadow-card)]">
            <div className="aspect-[16/10] w-full overflow-hidden border-b border-zinc-100 bg-zinc-50/80">
              <img
                src="/hero/sector-agriculture.jpg"
                alt="Indian farmer inspecting green crops beside drip irrigation at sunrise"
                className="h-full w-full object-cover object-center"
                loading="lazy"
              />
            </div>
            <div className="flex items-start justify-between gap-3 border-b border-zinc-100 bg-zinc-50/80 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-emerald-700">
                  <Sprout className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-display text-base font-bold leading-tight text-black">Agriculture &amp; Rural</h3>
                  <p className="mt-0.5 text-xs text-[#595959]">Crop insurance, income support &amp; irrigation</p>
                </div>
              </div>
              <span className="shrink-0 font-mono text-xs font-semibold text-[#065f46]">663 schemes</span>
            </div>
            <ul className="divide-y divide-[#ededed] px-5 py-2 text-sm text-[#1f2937]">
              <li className="py-2.5">Krishak Utpadak Kshati Sahayata Yojana</li>
              <li className="py-2.5">Bhausaheb Fundkar Falbag Lagvad Scheme</li>
              <li className="py-2.5">Agri-Clinics &amp; Agri-Business Centres Scheme</li>
            </ul>
          </article>

          <article className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-[var(--shadow-card)]">
            <div className="aspect-[16/10] w-full overflow-hidden border-b border-zinc-100 bg-zinc-50/80">
              <img
                src="/hero/sector-education.jpg"
                alt="Indian university students studying with notebooks and a laptop in a sunlit library"
                className="h-full w-full object-cover object-top"
                loading="lazy"
              />
            </div>
            <div className="flex items-start justify-between gap-3 border-b border-zinc-100 bg-zinc-50/80 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-emerald-700">
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-display text-base font-bold leading-tight text-black">Education &amp; Learning</h3>
                  <p className="mt-0.5 text-xs text-[#595959]">Pre/post-matric aid, fellowships &amp; freeships</p>
                </div>
              </div>
              <span className="shrink-0 font-mono text-xs font-semibold text-[#065f46]">724 schemes</span>
            </div>
            <ul className="divide-y divide-[#ededed] px-5 py-2 text-sm text-[#1f2937]">
              <li className="py-2.5">Freeship (UG Students, Income &lt; ₹1,00,000)</li>
              <li className="py-2.5">AICTE Short Term Training Programme (SFURTI)</li>
              <li className="py-2.5">Post-Graduate Student Fellowship Programs</li>
            </ul>
          </article>

          <article className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-[var(--shadow-card)]">
            <div className="aspect-[16/10] w-full overflow-hidden border-b border-zinc-100 bg-zinc-50/80">
              <img
                src="/hero/sector-business.jpg"
                alt="Indian small business entrepreneur smiling in a sunlit woodworking and craft workshop"
                className="h-full w-full object-cover object-top"
                loading="lazy"
              />
            </div>
            <div className="flex items-start justify-between gap-3 border-b border-zinc-100 bg-zinc-50/80 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-emerald-700">
                  <Briefcase className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-display text-base font-bold leading-tight text-black">Business &amp; MSME</h3>
                  <p className="mt-0.5 text-xs text-[#595959]">Micro-credit, subsidies &amp; self-employment</p>
                </div>
              </div>
              <span className="shrink-0 font-mono text-xs font-semibold text-[#065f46]">416 schemes</span>
            </div>
            <ul className="divide-y divide-[#ededed] px-5 py-2 text-sm text-[#1f2937]">
              <li className="py-2.5">Khadi Gramodyog Vikas Yojana</li>
              <li className="py-2.5">Consortia &amp; Tender Marketing Scheme</li>
              <li className="py-2.5">25% Capital Investment Subsidy Scheme</li>
            </ul>
          </article>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="mx-auto max-w-6xl px-6 py-16 lg:px-8 lg:py-24">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#047857]">How it works</p>
          <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-black sm:text-3xl">
            From search to official application in four steps
          </h2>
          <p className="mt-3 text-base text-[#595959]">
            Clear, step-by-step guidance designed so citizens know which schemes fit and why before applying.
          </p>
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(({ step, title, desc, icon: Icon }) => (
            <article key={step} className="flex flex-col rounded-xl border border-zinc-200 bg-white p-6 shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-[#047857]">STEP {step}</span>
                <Icon className="h-5 w-5 text-[#047857]" aria-hidden="true" />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-black">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#595959]">{desc}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Top scheme categories */}
      <section id="categories" className="border-y border-zinc-200 bg-zinc-50/60 py-16 lg:py-24">
        <div className="mx-auto max-w-6xl px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#047857]">Scheme categories</p>
              <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-black sm:text-3xl">
                Explore indexed welfare sectors
              </h2>
              <p className="mt-3 text-base text-[#595959]">
                Counts reflect the schemes currently indexed in SchemeGuide&apos;s verified rule dataset.
              </p>
            </div>
            <button
              type="button"
              onClick={onPrimaryAction}
              className="inline-flex shrink-0 items-center gap-2 border border-[#047857] bg-[#047857] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#065f46]"
            >
              {ctaLabel}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {CATEGORIES.map(({ name, count, icon: Icon, desc }) => (
              <button
                key={name}
                type="button"
                onClick={onPrimaryAction}
                className="group flex flex-col rounded-xl border border-zinc-200 bg-white p-6 text-left transition hover:border-emerald-300 hover:bg-emerald-50/30"
              >
                <div className="flex w-full items-center justify-between gap-3">
                  <Icon className="h-6 w-6 text-[#047857]" aria-hidden="true" />
                  <span className="font-mono text-xs font-semibold text-[#065f46]">
                    {count.toLocaleString('en-IN')} schemes
                  </span>
                </div>
                <h3 className="mt-4 font-display text-base font-semibold text-black">{name}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#595959]">{desc}</p>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#047857] group-hover:underline">
                  Check eligibility <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Trust & Transparency */}
      <section id="trust" className="mx-auto max-w-6xl px-6 py-16 lg:px-8 lg:py-24">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#047857]">Built for clarity</p>
          <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-black sm:text-3xl">
            Transparent rules, no guesswork
          </h2>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {TRUST_PILLARS.map(({ title, desc, icon: Icon }) => (
            <article key={title} className="rounded-xl border border-zinc-200 border-t-2 border-t-emerald-700 bg-white p-6">
              <Icon className="h-6 w-6 text-[#047857]" aria-hidden="true" />
              <h3 className="mt-4 font-display text-lg font-semibold text-black">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#595959]">{desc}</p>
            </article>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t border-zinc-200 bg-zinc-50/60 py-16 lg:py-20">
        <div className="mx-auto max-w-3xl px-6 lg:px-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#047857]">FAQ</p>
          <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-black sm:text-3xl">
            Common questions
          </h2>

          <div className="mt-8 divide-y divide-zinc-200 border-y border-zinc-200">
            {FAQS.map((item) => (
              <details key={item.q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-semibold text-black marker:hidden">
                  <span>{item.q}</span>
                  <span className="font-mono text-lg text-[#047857] transition-transform group-open:rotate-45" aria-hidden="true">
                    +
                  </span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-[#595959]">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="bg-[#047857] px-6 py-16 text-center text-white lg:px-8">
        <div className="mx-auto max-w-2xl">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            Ready to find schemes you qualify for?
          </h2>
          <p className="mt-3 text-base text-emerald-50">
            Start with your profile and review evidence-backed eligibility results in minutes.
          </p>
          <button
            type="button"
            onClick={onPrimaryAction}
            className="mt-7 inline-flex items-center gap-2 border-2 border-white bg-white px-6 py-3 text-sm font-semibold text-[#065f46] transition hover:bg-emerald-50"
          >
            {ctaLabel}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-zinc-200 bg-white px-6 py-10 lg:px-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <img src="/logo.svg" alt="SchemeGuide Logo" className="h-8 w-8 object-contain" />
            <div>
              <p className="text-sm font-bold text-black">SchemeGuide</p>
              <p className="text-xs text-[#595959]">AI Financial Policy Discovery &amp; Eligibility Assistant</p>
            </div>
          </div>

          <nav aria-label="Footer navigation" className="flex flex-wrap gap-5 text-sm text-[#595959]">
            <a href="#how-it-works" className="hover:text-[#047857] hover:underline">How it works</a>
            <a href="#categories" className="hover:text-[#047857] hover:underline">Categories</a>
            <a href="#trust" className="hover:text-[#047857] hover:underline">Transparency</a>
            <a href="#faq" className="hover:text-[#047857] hover:underline">FAQ</a>
          </nav>
        </div>
        <p className="mx-auto mt-6 max-w-6xl border-t border-[#ededed] pt-5 text-xs text-[#595959]">
          Disclaimer: SchemeGuide is an independent assistance platform and is not affiliated with any government authority. Verify final eligibility and submit applications on official government portals.
        </p>
      </footer>
    </div>
  );
}
