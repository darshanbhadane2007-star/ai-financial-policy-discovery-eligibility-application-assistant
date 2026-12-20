import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useCase } from '../lib/context/CaseContext';
import { Link, useNavigate } from '../lib/router';
import { Button, Card, Icon, Skeleton, cx } from '../components/ui';
import { DecisionBadge, DOC_META } from '../components/domain/decision';
import { AiDiscoveryAssistant } from '../components/domain/AiDiscoveryAssistant';
import type { Decision } from '../lib/types';

export function Dashboard() {

  const navigate = useNavigate();
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [topic,setTopic] = useState({ query: "", version: 0 });
  const [isPaused, setIsPaused] = useState(false);

  const heroSlides = [
    {
      image: 'https://images.unsplash.com/photo-1528693404014-b13ebe6e723e?fit=crop&w=1600&q=80&auto=format',
      category: 'Agriculture & Rural',
      tag: 'Farmers & Cultivation',
    },
    {
      image: 'https://images.unsplash.com/photo-1756885375569-f04400d99cee?fit=crop&w=1600&q=80&auto=format',
      category: 'Education & Learning',
      tag: 'Students & Scholarships',
    },
    {
      image: 'https://images.unsplash.com/photo-1497486751825-1233686d5d80?fit=crop&w=1600&q=80&auto=format',
      category: 'Housing & Welfare',
      tag: 'Family & Social Security',
    },
    {
      image: 'https://images.unsplash.com/photo-1785223933821-4490bc40d0b6?fit=crop&w=1600&q=80&auto=format',
      category: 'Business & MSME',
      tag: 'Entrepreneurs & Startups',
    },
    {
      image: 'https://images.unsplash.com/photo-1524497440-4da55062cb4a?fit=crop&w=1600&q=80&auto=format',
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

  const categories = [
    { label: 'Business & Entrepreneurship', icon: 'scale' },
    { label: 'Banking, Financial Services', icon: 'layers' },
    { label: 'Skills & Employment', icon: 'route' },
    { label: 'Women & Child', icon: 'shield' },
    { label: 'Agriculture & Rural', icon: 'home' },
    { label: 'Education & Learning', icon: 'doc' },
  ];

  return (
    <div className="fp-fade-in min-w-0">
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
              alt={heroSlides[currentImageIndex].tag} referrerPolicy="no-referrer"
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
        <div className="relative z-10 w-full px-6 pt-9 pb-16 sm:px-10 lg:w-7/12">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-black">
              <Icon name="shield" size={13} /> Scheme discovery
            </span>
            <span className="inline-flex items-center rounded-full bg-brand-050 px-2.5 py-0.5 text-[11px] font-semibold text-brand">
              {heroSlides[currentImageIndex].category}
            </span>
          </div>
          <h1 className="mt-4 max-w-2xl text-black">Find government schemes you're eligible for</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-black/80">
            Check your details against scheme rules, review required documents and see how to apply.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              onClick={() => navigate('/assessment/new')}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-black px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-black/80"
            >
              <Icon name="upload" size={16} /> Start new assessment
            </button>
            <Link
              to="/schemes"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-black/30 bg-white/50 px-5 text-sm font-semibold text-black backdrop-blur-sm transition hover:bg-white/80"
            >
              Browse schemes <Icon name="arrow" size={15} />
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
            <button
              key={c.label}
              onClick={() => {
                const terms=['entrepreneur business loan','bank insurance pension','skills employment','women girl','farmer','student education scholarship']
                setTopic({ query: terms[categories.indexOf(c)], version: topic.version+1 })
                document.getElementById('discovery')?.scrollIntoView({behavior:'smooth'})
              }}
              className="group flex flex-col items-start gap-3 rounded-[var(--radius)] border border-line bg-surface p-4 shadow-[var(--shadow-card)] transition-all hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-[var(--shadow-lift)]"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-050 text-brand transition-colors group-hover:bg-brand group-hover:text-white">
                <Icon name={c.icon} size={19} />
              </span>
              <span className="text-[13px] font-medium leading-snug text-ink-700">{c.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div id="discovery" className="scroll-mt-20"><AiDiscoveryAssistant topic={topic}/></div>
    </div>
  );
}
