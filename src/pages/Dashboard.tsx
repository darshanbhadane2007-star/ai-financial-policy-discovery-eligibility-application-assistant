import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useCase } from '../lib/context/CaseContext';
import { Link, useNavigate } from '../lib/router';
import { Button, Card, Icon, Skeleton, cx } from '../components/ui';
import { DecisionBadge, DOC_META } from '../components/domain/decision';
import { AiDiscoveryAssistant } from '../components/domain/AiDiscoveryAssistant';
import { PeakChart } from '../components/ui/peak-chart';
import type { Decision } from '../lib/types';

export function Dashboard() {
  const { activeCase, loading } = useCase();
  const navigate = useNavigate();
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const heroSlides = [
    {
      image: '/hero/hero-farmer.jpg',
      category: 'Agriculture & Rural',
      tag: 'Farmers & Cultivation',
    },
    {
      image: '/hero/hero-student.jpg',
      category: 'Education & Learning',
      tag: 'Students & Scholarships',
    },
    {
      image: '/hero/hero-family.jpg',
      category: 'Housing & Welfare',
      tag: 'Family & Social Security',
    },
    {
      image: '/hero/hero-entrepreneur.jpg',
      category: 'Business & MSME',
      tag: 'Entrepreneurs & Startups',
    },
    {
      image: '/hero/hero-artisan.jpg',
      category: 'Women & Artisans',
      tag: 'Self-Help Groups & Crafts',
    },
  ];

  useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(() => {
      setCurrentImageIndex((prev) => (prev + 1) % heroSlides.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [isPaused, heroSlides.length]);

  const nextSlide = () => setCurrentImageIndex((prev) => (prev + 1) % heroSlides.length);
  const prevSlide = () => setCurrentImageIndex((prev) => (prev - 1 + heroSlides.length) % heroSlides.length);

  if (loading || !activeCase) return <DashboardSkeleton />;

  const evals = activeCase.evaluations;
  const count = (d: Decision) => evals.filter((e) => e.decision === d).length;
  const eligible = count('ELIGIBLE');
  const review = count('NEEDS_REVIEW');
  const notEligible = count('NOT_ELIGIBLE');
  const missingDocs = activeCase.schemes.flatMap((s) => s.requiredDocuments).filter((d) => d.readiness === 'MISSING').length;
  const totalBenefit = evals
    .filter((e) => e.benefit.status === 'AVAILABLE' && e.benefit.amountLabel)
    .map((e) => e.benefit.amountLabel!)
    .join(' + ');

  const stats = [
    { label: 'Schemes found', value: activeCase.schemes.length, icon: 'layers', tone: 'brand' },
    { label: 'Eligible', value: eligible, icon: 'check-circle', tone: 'pass' },
    { label: 'Needs review', value: review, icon: 'alert', tone: 'review' },
    { label: 'Not eligible', value: notEligible, icon: 'x-circle', tone: 'fail' },
  ];

  const decisions = [
    { label: 'Eligible', count: eligible, tone: 'pass' as const, color: '#34d399' },
    { label: 'Needs review', count: review, tone: 'review' as const, color: '#fbbf24' },
    { label: 'Not eligible', count: notEligible, tone: 'fail' as const, color: '#f87171' },
  ];
  const decisionTotal = decisions.reduce((a, d) => a + d.count, 0);

  const categories = [
    { label: 'Business & Entrepreneurship', icon: 'scale' },
    { label: 'Banking, Financial Services', icon: 'layers' },
    { label: 'Skills & Employment', icon: 'route' },
    { label: 'Women & Child', icon: 'shield' },
    { label: 'Agriculture & Rural', icon: 'home' },
    { label: 'Education & Learning', icon: 'doc' },
  ];

  return (
    <div className="fp-fade-in">
      {/* Interactive Hero Carousel */}
      <div 
        className="group relative mb-6 flex min-h-[360px] items-center overflow-hidden rounded-[var(--radius)] shadow-[var(--shadow-lift)]"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
      >
        {/* Full Image Background Carousel */}
        <div className="absolute inset-0 z-0 bg-white">
          <AnimatePresence mode="popLayout">
            <motion.img
              key={currentImageIndex}
              src={heroSlides[currentImageIndex].image}
              initial={{ opacity: 0, scale: 1.05 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.2, ease: 'easeInOut' }}
              className="absolute inset-0 h-full w-full object-cover object-center lg:object-right"
              alt={`${heroSlides[currentImageIndex].category} - ${heroSlides[currentImageIndex].tag}`}
            />
          </AnimatePresence>
          {/* Gradient overlay for readability without washing out the photo */}
          <div className="absolute inset-0 bg-white/75 lg:hidden" />
          <div 
            className="absolute inset-0 hidden lg:block" 
            style={{ 
              background: 'linear-gradient(to right, #ffffff 0%, #ffffff 42%, rgba(255,255,255,0.85) 55%, rgba(255,255,255,0) 75%)' 
            }}
          />
        </div>

        {/* Text Content */}
        <div className="relative z-10 w-full px-6 py-10 sm:px-10 lg:w-7/12">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-black">
              <Icon name="shield" size={13} /> Verified Citizen Assistance
            </span>
            <span className="inline-flex items-center rounded-full bg-brand-050 px-2.5 py-0.5 text-[11px] font-semibold text-brand">
              {heroSlides[currentImageIndex].category}
            </span>
          </div>
          <h1 className="mt-4 max-w-2xl text-black">Find government schemes you're eligible for</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-black/80">
            Upload your documents once. We match you against verified scheme rules and explain every decision with full evidence — no guesswork.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              onClick={() => navigate('/assessment/new')}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-black px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-black/80"
            >
              <Icon name="upload" size={16} /> Start new assessment
            </button>
            <Link
              to={`/assessment/${activeCase.caseId}/schemes`}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-black/30 bg-white/50 px-5 text-sm font-semibold text-black backdrop-blur-sm transition hover:bg-white/80"
            >
              Browse matched schemes <Icon name="arrow" size={15} />
            </Link>
          </div>
        </div>

        {/* Carousel Controls: Arrows & Indicators */}
        <div className="absolute bottom-4 right-6 z-20 flex items-center gap-3">
          {/* Dot Indicators */}
          <div className="flex items-center gap-1.5 rounded-full bg-black/30 px-3 py-1.5 backdrop-blur-md">
            {heroSlides.map((s, idx) => (
              <button
                key={idx}
                onClick={() => setCurrentImageIndex(idx)}
                aria-label={`Go to slide ${idx + 1}`}
                className={cx(
                  'h-2 rounded-full transition-all duration-300',
                  currentImageIndex === idx ? 'w-6 bg-white' : 'w-2 bg-white/40 hover:bg-white/70'
                )}
              />
            ))}
          </div>

          {/* Navigation Arrows */}
          <div className="flex items-center gap-1">
            <button
              onClick={prevSlide}
              aria-label="Previous slide"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md transition hover:bg-black/70"
            >
              <span className="text-sm font-bold">‹</span>
            </button>
            <button
              onClick={nextSlide}
              aria-label="Next slide"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md transition hover:bg-black/70"
            >
              <span className="text-sm font-bold">›</span>
            </button>
          </div>
        </div>
      </div>

      {/* Category tiles */}
      <div className="mb-6">
        <h2 className="mb-3 font-display text-lg font-semibold text-ink">Find schemes based on categories</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {categories.map((c) => (
            <Link
              key={c.label}
              to={`/assessment/${activeCase.caseId}/schemes`}
              className="group flex flex-col items-start gap-3 rounded-[var(--radius)] border border-line bg-surface p-4 shadow-[var(--shadow-card)] transition-all hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-[var(--shadow-lift)]"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-050 text-brand transition-colors group-hover:bg-brand group-hover:text-white">
                <Icon name={c.icon} size={19} />
              </span>
              <span className="text-[13px] font-medium leading-snug text-ink-700">{c.label}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* Active case banner */}
      <Card className="mb-6 overflow-hidden">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <span className="flex h-11 w-11 items-center justify-center rounded-[10px] bg-brand-050 text-brand">
              <Icon name="file" size={20} />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-semibold text-ink">{activeCase.title}</h2>
                <DecisionBadge decision={activeCase.status as Decision} />
              </div>
              <p className="mt-0.5 text-sm text-muted">
                Case <span className="font-mono text-[13px] text-ink-700">#2025-0417</span> · {activeCase.documents.length} documents processed · updated 24 Sep 2025
              </p>
            </div>
          </div>
          <Link to={`/assessment/${activeCase.caseId}/schemes`}>
            <Button variant="secondary">Open results <Icon name="arrow" size={15} /></Button>
          </Link>
        </div>
      </Card>

      {/* Live AI Discovery Assistant with Semantic Search, Eligibility Rules Engine & Application Guide */}
      <AiDiscoveryAssistant />

      {/* Stats grid */}
      <div className="mb-6 grid gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="p-4 lg:col-span-1">
            <div className="flex items-center justify-between">
              <span className={cx('flex h-9 w-9 items-center justify-center rounded-[8px]',
                s.tone === 'brand' && 'bg-brand-050 text-brand',
                s.tone === 'pass' && 'bg-pass-050 text-pass',
                s.tone === 'review' && 'bg-review-050 text-review',
                s.tone === 'fail' && 'bg-fail-050 text-fail',
              )}>
                <Icon name={s.icon} size={18} />
              </span>
            </div>
            <p className="mt-3 font-display text-3xl font-bold text-ink">{s.value}</p>
            <p className="text-sm text-muted">{s.label}</p>
          </Card>
        ))}
        <DecisionDonut decisions={decisions} total={decisionTotal} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Secondary metrics */}
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5">
            <h3 className="mb-4 font-display text-base font-semibold text-ink">Scheme results</h3>
            <div className="space-y-2.5">
              {evals.map((e) => {
                const scheme = activeCase.schemes.find((s) => s.schemeId === e.schemeId)!;
                return (
                  <Link
                    key={e.schemeId}
                    to={`/assessment/${activeCase.caseId}/schemes/${e.schemeId}`}
                    className="flex items-center justify-between gap-3 rounded-[8px] border border-line px-3.5 py-3 transition-colors hover:border-line-strong hover:bg-surface-sunken"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{scheme.name}</p>
                      <p className="truncate text-xs text-muted">{scheme.ministry}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      {e.benefit.status === 'AVAILABLE' && (
                        <span className="hidden font-mono text-[13px] text-ink-700 sm:inline">{e.benefit.amountLabel}</span>
                      )}
                      <DecisionBadge decision={e.decision} />
                    </div>
                  </Link>
                );
              })}
            </div>
          </Card>
        </div>

        {/* Right rail */}
        <div className="space-y-6">
          <Card className="p-5">
            <div className="mb-1 flex items-center gap-2 text-sm font-medium text-muted">
              <Icon name="scale" size={15} className="text-accent" /> Estimated benefits
            </div>
            <p className="font-display text-2xl font-bold text-ink">{totalBenefit || '—'}</p>
            <p className="mt-1 text-xs text-muted">Estimates from verified benefit formulas. Final amounts are decided by the scheme authority.</p>
          </Card>

          <Card className="p-5">
            <h3 className="mb-3 font-display text-base font-semibold text-ink">Document readiness</h3>
            {missingDocs > 0 ? (
              <div className="flex items-start gap-2 rounded-[8px] bg-review-050 p-3">
                <Icon name="alert" size={16} className="mt-0.5 text-review" />
                <p className="text-sm text-ink-700">
                  <span className="font-semibold text-ink">{missingDocs} required documents missing</span> across your matched schemes.
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted">All required documents are present.</p>
            )}
            <ul className="mt-3 space-y-2">
              {['PRESENT', 'MISSING', 'NOT_REQUIRED'].map((k) => {
                const m = DOC_META[k as keyof typeof DOC_META];
                const n = activeCase.schemes.flatMap((s) => s.requiredDocuments).filter((d) => d.readiness === k).length;
                return (
                  <li key={k} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-ink-700">
                      <Icon name={m.icon} size={14} className={cx(m.tone === 'pass' && 'text-pass', m.tone === 'review' && 'text-review', m.tone === 'neutral' && 'text-faint')} />
                      {m.label}
                    </span>
                    <span className="font-medium text-ink">{n}</span>
                  </li>
                );
              })}
            </ul>
          </Card>

          {/* Peak chart — trend visualization */}
          <PeakChart
            data={[
              { x: 180, y: 120, label: 'Q1', period: 'Jan' },
              { x: 300, y: 250, label: 'Q2', period: 'Feb' },
              { x: 420, y: 180, label: 'Q3', period: 'Mar' },
              { x: 540, y: 320, label: 'Q4', period: 'Apr' },
              { x: 660, y: 280, label: 'Q5', period: 'May' },
              { x: 780, y: 210, label: 'Q6', period: 'Jun' },
            ]}
            width={320}
            height={200}
            onPointHover={(p) => console.log('hover', p)}
          />
        </div>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div>
      <Skeleton className="mb-6 h-9 w-72" />
      <Skeleton className="mb-6 h-24 w-full" />
      <div className="mb-6 grid gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
        <Skeleton className="h-40 lg:col-span-1" />
      </div>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function DecisionDonut({
  decisions,
  total,
}: {
  decisions: { label: string; count: number; color: string }[];
  total: number;
}) {
  const radius = 56;
  const strokeWidth = 14;
  const center = 64;
  const circumference = 2 * Math.PI * radius;

  return (
    <Card className="p-4 lg:col-span-1">
      <h4 className="mb-3 font-display text-sm font-semibold text-ink">Decision breakdown</h4>
      <div className="relative flex h-64 w-full items-center justify-center">
        <svg viewBox="0 0 128 128" className="w-64 h-64">
          {total > 0
            ? decisions
                .filter((d) => d.count > 0)
                .map((d, i) => {
                  const startAngle = decisions
                    .slice(0, i)
                    .filter((x) => x.count > 0)
                    .reduce((a, x) => a + (x.count / total) * 360, 0);
                  const endAngle = startAngle + (d.count / total) * 360;
                  const largeArc = endAngle - startAngle > 180 ? 1 : 0;

                  const startRad = (startAngle - 90) * (Math.PI / 180);
                  const endRad = (endAngle - 90) * (Math.PI / 180);

                  const x1 = center + radius * Math.cos(startRad);
                  const y1 = center + radius * Math.sin(startRad);
                  const x2 = center + radius * Math.cos(endRad);
                  const y2 = center + radius * Math.sin(endRad);

                  return (
                    <path
                      key={d.label}
                      d={`M${center} ${center - radius} A${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`}
                      stroke={d.color}
                      strokeWidth={strokeWidth}
                      fill="none"
                      strokeLinecap="round"
                    />
                  );
                })
            : (
              <circle
                cx={center}
                cy={center}
                r={radius}
                stroke="#e5e7eb"
                strokeWidth={strokeWidth}
                fill="none"
              />
            )}
        </svg>
        <div className="absolute text-center">
          <p className="font-display text-2xl font-bold text-ink">{total}</p>
          <p className="text-xs text-muted">total</p>
        </div>
      </div>
      <ul className="mt-4 grid grid-cols-3 gap-2">
        {decisions.map((d) => (
          <li key={d.label} className="flex items-center gap-1.5 text-sm">
            <span
              className="flex h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: d.color }}
            />
            <span className="text-ink-700">{d.label}</span>
            <span className="ml-auto font-semibold text-ink">{d.count}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
