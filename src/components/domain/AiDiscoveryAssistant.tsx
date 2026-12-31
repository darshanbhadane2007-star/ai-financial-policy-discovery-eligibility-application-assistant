import { useState, useMemo } from 'react';
import { Card, Button, Alert, Icon, cx } from '../ui';
import { LANG_OPTIONS, STATE_TO_LANGUAGE, useLanguage } from '../../lib/i18n';
import {
  searchSchemes,
  checkEligibility,
  getSchemeGuide,
  listSchemes,
  type SchemeSearchMatch,
  type SchemeEligibilityResult,
  type SchemeGuideResponse,
  type SchemeCatalogItem,
  type UserEligibilityRequest,
} from '../../lib/api';

const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam',
  'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir',
  'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh',
  'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha',
  'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
  'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

const PAGE_SIZE = 24;
const SHORTLIST_KEY = 'schemeguide_shortlist';

function loadShortlist(): string[] {
  try {
    const raw = localStorage.getItem(SHORTLIST_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function AiDiscoveryAssistant() {
  const { lang, setLang } = useLanguage();
  const [activeTab, setActiveTab] = useState<'search' | 'eligibility' | 'guide'>('eligibility');
  const [shortlisted, setShortlisted] = useState<string[]>(loadShortlist);
  const [levelFilter, setLevelFilter] = useState<'all' | 'national' | 'state' | 'shortlisted'>('all');

  // Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchWaking, setSearchWaking] = useState(false);
  const [searchResults, setSearchResults] = useState<SchemeSearchMatch[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Eligibility Form State
  const [profile, setProfile] = useState<UserEligibilityRequest>({
    age: 45,
    annual_income: 180000,
    state: 'Maharashtra',
    gender: 'Male',
    category: 'General',
    occupation: 'farmer',
  });
  const [eligLoading, setEligLoading] = useState(false);
  const [eligWaking, setEligWaking] = useState(false);
  const [eligResults, setEligResults] = useState<SchemeEligibilityResult[]>([]);
  const [eligFilter, setEligFilter] = useState<'all' | 'eligible' | 'unknown' | 'not_eligible'>('all');
  const [eligQuery, setEligQuery] = useState('');
  const [eligVisible, setEligVisible] = useState(PAGE_SIZE);
  const [mlProb, setMlProb] = useState<number | null>(null);
  const [eligError, setEligError] = useState<string | null>(null);

  // Guide State
  const [selectedSchemeId, setSelectedSchemeId] = useState('bhausaheb-fundkar');
  const [guideSearch, setGuideSearch] = useState('');
  const [guideCatalog, setGuideCatalog] = useState<SchemeCatalogItem[]>([]);
  const [guideLoading, setGuideLoading] = useState(false);
  const [guideWaking, setGuideWaking] = useState(false);
  const [guideData, setGuideData] = useState<SchemeGuideResponse | null>(null);
  const [guideError, setGuideError] = useState<string | null>(null);

  const toggleShortlist = (schemeId: string) => {
    setShortlisted((prev) => {
      const next = prev.includes(schemeId) ? prev.filter((id) => id !== schemeId) : [...prev, schemeId];
      try { localStorage.setItem(SHORTLIST_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const suggestedLangCode = profile.state ? STATE_TO_LANGUAGE[profile.state] : undefined;
  const suggestedLang = suggestedLangCode && suggestedLangCode !== lang
    ? LANG_OPTIONS.find((o) => o.code === suggestedLangCode)
    : undefined;

  const isNational = (r: SchemeEligibilityResult) =>
    r.scheme_level ? r.scheme_level === 'national' : !r.states || r.states.length === 0;

  const counts = useMemo(() => {
    const c = { all: eligResults.length, eligible: 0, unknown: 0, not_eligible: 0, national: 0, state: 0, shortlisted: 0 };
    for (const r of eligResults) {
      if (r.status === 'eligible') c.eligible++;
      else if (r.status === 'not_eligible') c.not_eligible++;
      else c.unknown++;
      if (isNational(r)) c.national++;
      else c.state++;
      if (shortlisted.includes(r.scheme_id)) c.shortlisted++;
    }
    return c;
  }, [eligResults, shortlisted]);

  const filteredElig = useMemo(() => {
    const ql = eligQuery.trim().toLowerCase();
    return eligResults.filter((r) => {
      if (eligFilter !== 'all' && r.status !== eligFilter) return false;
      if (levelFilter === 'national' && !isNational(r)) return false;
      if (levelFilter === 'state' && isNational(r)) return false;
      if (levelFilter === 'shortlisted' && !shortlisted.includes(r.scheme_id)) return false;
      if (ql && !r.scheme_name.toLowerCase().includes(ql) && !r.scheme_id.toLowerCase().includes(ql)) return false;
      return true;
    });
  }, [eligResults, eligFilter, levelFilter, shortlisted, eligQuery]);

  // Handlers
  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchLoading(true);
    setSearchWaking(false);
    setSearchError(null);
    try {
      const res = await searchSchemes(searchQuery, () => setSearchWaking(true));
      setSearchResults(res.matches);
    } catch (err: any) {
      setSearchError(err.message || 'Failed to search schemes.');
    } finally {
      setSearchLoading(false);
      setSearchWaking(false);
    }
  };

  const handleEligibility = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setEligLoading(true);
    setEligWaking(false);
    setEligError(null);
    setEligVisible(PAGE_SIZE);
    try {
      const res = await checkEligibility(profile, () => setEligWaking(true));
      setEligResults(res.results);
      setMlProb(res.ml_any_eligible_probability ?? null);
    } catch (err: any) {
      setEligError(err.message || 'Failed to check eligibility.');
    } finally {
      setEligLoading(false);
      setEligWaking(false);
    }
  };

  const handleLoadGuide = async (schemeId: string) => {
    setSelectedSchemeId(schemeId);
    setActiveTab('guide');
    setGuideLoading(true);
    setGuideWaking(false);
    setGuideError(null);
    try {
      const res = await getSchemeGuide(schemeId, () => setGuideWaking(true));
      setGuideData(res);
    } catch (err: any) {
      setGuideError(err.message || 'Failed to load scheme application guide.');
    } finally {
      setGuideLoading(false);
      setGuideWaking(false);
    }
  };

  const handleGuideSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuideError(null);
    try {
      const res = await listSchemes({ q: guideSearch.trim() || undefined, limit: 12 });
      setGuideCatalog(res.items);
    } catch (err: any) {
      setGuideError(err.message || 'Failed to search scheme catalog.');
    }
  };

  return (
    <Card className="mb-8 overflow-hidden border-brand/20 bg-surface p-6 shadow-sm">
      {/* Header with official disclaimer */}
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-brand text-white shadow-sm">
              <Icon name="search" size={16} />
            </span>
            <h3 className="font-display text-lg font-bold text-ink">
              Scheme Discovery, Eligibility & Official Guide
            </h3>
          </div>
          <p className="mt-1 text-xs text-muted">
            Hybrid BM25 + TF-IDF search over 4,695+ myScheme records with deterministic rules evaluation.
          </p>
        </div>
        <div className="flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900">
          <Icon name="alert" size={13} className="text-amber-800" />
          <span>Indicative only. Verify on official scheme portal</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-6 flex flex-wrap gap-2 border-b border-line pb-2" role="tablist">
        <button
          role="tab"
          aria-selected={activeTab === 'eligibility'}
          onClick={() => setActiveTab('eligibility')}
          className={cx(
            'flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-sm font-medium transition-colors',
            activeTab === 'eligibility' ? 'bg-brand text-white' : 'text-ink-700 hover:bg-surface-sunken'
          )}
        >
          <Icon name="check" size={14} /> Check Eligibility
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'search'}
          onClick={() => setActiveTab('search')}
          className={cx(
            'flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-sm font-medium transition-colors',
            activeTab === 'search' ? 'bg-brand text-white' : 'text-ink-700 hover:bg-surface-sunken'
          )}
        >
          <Icon name="search" size={14} /> Free-text Search
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'guide'}
          onClick={() => setActiveTab('guide')}
          className={cx(
            'flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-sm font-medium transition-colors',
            activeTab === 'guide' ? 'bg-brand text-white' : 'text-ink-700 hover:bg-surface-sunken'
          )}
        >
          <Icon name="file" size={14} /> Application Guide
        </button>
      </div>

      {/* TAB 1: ELIGIBILITY CHECK */}
      {activeTab === 'eligibility' && (
        <div>
          <form onSubmit={handleEligibility} className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="elig-age" className="block text-xs font-semibold uppercase tracking-wider text-muted">Age (years)</label>
              <input
                id="elig-age"
                type="number"
                min={0}
                max={120}
                value={profile.age ?? ''}
                onChange={(e) => setProfile({ ...profile, age: e.target.value ? parseInt(e.target.value, 10) : null })}
                className="mt-1 w-full rounded-[8px] border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="elig-income" className="block text-xs font-semibold uppercase tracking-wider text-muted">Annual Income (₹)</label>
              <input
                id="elig-income"
                type="number"
                min={0}
                value={profile.annual_income ?? ''}
                onChange={(e) => setProfile({ ...profile, annual_income: e.target.value ? parseInt(e.target.value, 10) : null })}
                className="mt-1 w-full rounded-[8px] border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="elig-state" className="block text-xs font-semibold uppercase tracking-wider text-muted">State / UT</label>
              <select
                id="elig-state"
                value={profile.state ?? ''}
                onChange={(e) => setProfile({ ...profile, state: e.target.value || null })}
                className="mt-1 w-full rounded-[8px] border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              >
                <option value="">All India / unspecified</option>
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              {suggestedLang && (
                <button
                  type="button"
                  onClick={() => setLang(suggestedLang.code)}
                  className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand-050 px-2.5 py-0.5 text-[11px] font-semibold text-brand hover:bg-brand/10"
                >
                  Switch UI to {suggestedLang.native} ({suggestedLang.label})
                </button>
              )}
            </div>
            <div>
              <label htmlFor="elig-gender" className="block text-xs font-semibold uppercase tracking-wider text-muted">Gender</label>
              <select
                id="elig-gender"
                value={profile.gender ?? ''}
                onChange={(e) => setProfile({ ...profile, gender: e.target.value || null })}
                className="mt-1 w-full rounded-[8px] border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              >
                <option value="">Any / unspecified</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </div>
            <div>
              <label htmlFor="elig-category" className="block text-xs font-semibold uppercase tracking-wider text-muted">Social Category</label>
              <select
                id="elig-category"
                value={profile.category ?? ''}
                onChange={(e) => setProfile({ ...profile, category: e.target.value || null })}
                className="mt-1 w-full rounded-[8px] border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              >
                <option value="General">General</option>
                <option value="EWS">EWS</option>
                <option value="OBC">OBC</option>
                <option value="SC">SC (Scheduled Caste)</option>
                <option value="ST">ST (Scheduled Tribe)</option>
              </select>
            </div>
            <div>
              <label htmlFor="elig-occupation" className="block text-xs font-semibold uppercase tracking-wider text-muted">Occupation</label>
              <input
                id="elig-occupation"
                type="text"
                placeholder="e.g. farmer, student, entrepreneur"
                value={profile.occupation ?? ''}
                onChange={(e) => setProfile({ ...profile, occupation: e.target.value || null })}
                className="mt-1 w-full rounded-[8px] border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <Button type="submit" disabled={eligLoading} className="w-full sm:w-auto">
                {eligLoading ? 'Evaluating rules...' : 'Evaluate All Schemes'}
              </Button>
            </div>
          </form>

          {eligWaking && (
            <Alert tone="info" className="mb-4">
              Server waking up, please wait (Render free tier can take ~50 s). Retrying automatically...
            </Alert>
          )}

          {eligError && (
            <Alert tone="error" className="mb-4">
              {eligError}
            </Alert>
          )}

          {mlProb !== null && (
            <div className="mb-4 flex items-center gap-2 rounded-[8px] bg-brand-050 p-3 text-xs text-brand">
              <Icon name="info" size={15} />
              <span>
                Estimated ML eligibility probability: <strong>{(mlProb * 100).toFixed(1)}%</strong>. Deterministic rules below remain authoritative.
              </span>
            </div>
          )}

          {eligResults.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['all', `All (${counts.all})`],
                      ['eligible', `Eligible (${counts.eligible})`],
                      ['unknown', `Needs Review (${counts.unknown})`],
                      ['not_eligible', `Not Eligible (${counts.not_eligible})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setEligFilter(key);
                        setEligVisible(PAGE_SIZE);
                      }}
                      className={cx(
                        'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                        eligFilter === key
                          ? 'border-brand bg-brand text-white'
                          : 'border-line bg-surface text-ink-700 hover:bg-surface-sunken'
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  aria-label="Filter evaluated schemes"
                  placeholder="Filter by scheme name..."
                  value={eligQuery}
                  onChange={(e) => {
                    setEligQuery(e.target.value);
                    setEligVisible(PAGE_SIZE);
                  }}
                  className="w-full rounded-[8px] border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:border-brand focus:outline-none sm:w-56"
                />
              </div>

              {/* National vs State vs Shortlisted filter bar */}
              <div className="flex flex-wrap items-center gap-2 border-t border-line/40 pt-3">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Scope:</span>
                {(
                  [
                    ['all', `National + State (${counts.all})`],
                    ['national', `National (${counts.national})`],
                    ['state', `State Schemes (${counts.state})`],
                    ['shortlisted', `Shortlisted (${counts.shortlisted})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setLevelFilter(key);
                      setEligVisible(PAGE_SIZE);
                    }}
                    className={cx(
                      'rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors',
                      levelFilter === key
                        ? 'border-ink bg-ink text-white'
                        : 'border-line/60 bg-canvas text-ink-700 hover:bg-surface-sunken'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {filteredElig.slice(0, eligVisible).map((r) => {
                  const isNat = isNational(r);
                  const isSaved = shortlisted.includes(r.scheme_id);
                  return (
                    <div key={r.scheme_id} className="rounded-[8px] border border-line bg-surface p-4 shadow-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="mb-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className={cx(
                                'rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                                isNat
                                  ? 'border-blue-600/30 bg-blue-50 text-blue-800'
                                  : 'border-brand/30 bg-brand-050 text-brand'
                              )}
                            >
                              {isNat ? 'National' : `State${r.states?.[0] ? ` · ${r.states[0]}` : ''}`}
                            </span>
                          </div>
                          <p className="font-display text-sm font-bold text-ink">{r.scheme_name}</p>
                        </div>
                        <span
                          className={cx(
                            'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider',
                            r.status === 'eligible' && 'bg-pass-050 text-pass',
                            r.status === 'not_eligible' && 'bg-fail-050 text-fail',
                            r.status === 'unknown' && 'bg-review-050 text-review'
                          )}
                        >
                          {r.status === 'unknown' ? 'Needs review' : r.status.replace('_', ' ')}
                        </span>
                      </div>
                      <ul className="mt-2 space-y-1 text-xs text-muted">
                        {r.reasons.map((rs, idx) => (
                          <li key={idx} className="flex items-start gap-1">
                            <span>•</span>
                            <span>{rs}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-line/50 pt-2">
                        <span className="truncate text-[11px] text-muted">Source: {r.source}</span>
                        <div className="flex shrink-0 items-center gap-3">
                          <button
                            type="button"
                            onClick={() => toggleShortlist(r.scheme_id)}
                            aria-pressed={isSaved}
                            className={cx(
                              'rounded border px-2 py-0.5 text-[11px] font-semibold transition-colors',
                              isSaved
                                ? 'border-brand bg-brand-050 text-brand'
                                : 'border-line/60 text-ink-700 hover:bg-surface-sunken'
                            )}
                          >
                            {isSaved ? 'Shortlisted' : '+ Shortlist'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLoadGuide(r.scheme_id)}
                            className="text-xs font-semibold text-brand hover:underline"
                          >
                            View Guide →
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredElig.length > eligVisible && (
                <div className="flex justify-center pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setEligVisible((v) => v + PAGE_SIZE)}
                  >
                    Show more ({filteredElig.length - eligVisible} remaining)
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FREE-TEXT TF-IDF SEARCH */}
      {activeTab === 'search' && (
        <div>
          <form onSubmit={handleSearch} className="mb-6 flex gap-2">
            <input
              type="text"
              aria-label="Search schemes by profile"
              placeholder="e.g. farmer with 2 acres in Maharashtra seeking crop assistance"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 rounded-[8px] border border-line bg-surface px-4 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            />
            <Button type="submit" disabled={searchLoading}>
              {searchLoading ? 'Searching...' : 'Search'}
            </Button>
          </form>

          {searchWaking && (
            <Alert tone="info" className="mb-4">
              Server waking up, please wait (Render free tier can take ~50 s). Retrying automatically...
            </Alert>
          )}

          {searchError && (
            <Alert tone="error" className="mb-4">
              {searchError}
            </Alert>
          )}

          {searchResults.length > 0 && (
            <div className="space-y-3">
              <h4 className="font-display text-sm font-semibold text-ink">
                Top Matches (deduplicated by source; similarity does not guarantee eligibility)
              </h4>
              <div className="space-y-2">
                {searchResults.map((m) => (
                  <div key={m.rank} className="rounded-[8px] border border-line bg-surface p-3.5 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-brand">Rank #{m.rank} • Source: {m.source}</span>
                      <div className="flex items-center gap-3">
                        <span className="rounded bg-surface-sunken px-2 py-0.5 font-mono text-[11px] text-muted">
                          Score: {m.score}
                        </span>
                        {m.scheme_id && (
                          <button
                            type="button"
                            onClick={() => handleLoadGuide(m.scheme_id!)}
                            className="font-semibold text-brand hover:underline"
                          >
                            View Guide →
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-ink-700">{m.preview}...</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: APPLICATION GUIDE */}
      {activeTab === 'guide' && (
        <div>
          <form onSubmit={handleGuideSearch} className="mb-3 flex gap-2">
            <input
              type="text"
              aria-label="Find any scheme guide"
              placeholder="Search all 4,695 myScheme guides (e.g. scholarship, tractor, housing)..."
              value={guideSearch}
              onChange={(e) => setGuideSearch(e.target.value)}
              className="flex-1 rounded-[8px] border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
            />
            <Button type="submit" variant="secondary" size="sm">
              Find
            </Button>
          </form>

          {guideCatalog.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-2">
              {guideCatalog.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleLoadGuide(s.id)}
                  className={cx(
                    'rounded-[6px] border px-2.5 py-1 text-xs font-medium transition-colors',
                    selectedSchemeId === s.id
                      ? 'border-ink bg-ink text-white'
                      : 'border-line bg-surface-sunken text-ink-700 hover:bg-surface'
                  )}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}

          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted">Quick picks:</span>
            {[
              { id: 'bhausaheb-fundkar', label: 'Bhausaheb Fundkar (MH)' },
              { id: 'faspalscf', label: 'Land Purchase Scheme (GJ)' },
              { id: 'aaby', label: 'Aam Aadmi Bima Yojana' },
              { id: 'aaas-assam', label: 'Atal Amrit Abhiyan (AS)' },
              { id: 'dr', label: 'Diggy Scheme (RJ)' },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => handleLoadGuide(s.id)}
                className={cx(
                  'rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors',
                  selectedSchemeId === s.id ? 'bg-ink text-white' : 'bg-surface-sunken text-ink-700 hover:bg-line'
                )}
              >
                {s.label}
              </button>
            ))}
          </div>

          {guideWaking && (
            <Alert tone="info" className="mb-4">
              Server waking up, please wait (Render free tier can take ~50 s). Retrying automatically...
            </Alert>
          )}

          {guideError && (
            <Alert tone="error" className="mb-4">
              {guideError}
            </Alert>
          )}

          {guideLoading && <p className="text-xs text-muted">Loading application guide...</p>}

          {!guideLoading && guideData && (
            <div className="space-y-4 rounded-[8px] border border-line bg-surface p-5">
              <div className="flex flex-col gap-1 border-b border-line pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h4 className="font-display text-base font-bold text-ink">{guideData.scheme_name}</h4>
                  <p className="text-xs text-muted">Document ID: {guideData.scheme_id} • Source: {guideData.source_file}</p>
                </div>
                {guideData.official_link && guideData.official_link !== 'not stated in source' && (
                  <a
                    href={guideData.official_link}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                  >
                    <Icon name="link" size={13} /> Official Portal
                  </a>
                )}
              </div>

              <div>
                <h5 className="mb-1 text-xs font-bold uppercase tracking-wider text-ink">Required Documents</h5>
                <p className="rounded-[6px] bg-surface-sunken p-3 text-xs leading-relaxed text-ink-700">
                  {guideData.required_documents}
                </p>
              </div>

              <div>
                <h5 className="mb-1 text-xs font-bold uppercase tracking-wider text-ink">Application Steps</h5>
                <p className="rounded-[6px] bg-surface-sunken p-3 text-xs leading-relaxed text-ink-700">
                  {guideData.application_steps}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
