import { useState, useEffect, useRef } from 'react';
import { Card, Button, Badge, Alert, Icon, cx } from '../ui';
import {
  searchSchemes,
  checkEligibility,
  getSchemeGuide, getCatalog, type CatalogEntry,
  type SchemeSearchMatch,
  type SchemeEligibilityResult,
  type SchemeGuideResponse,
  type UserEligibilityRequest,
} from '../../lib/api';

const INDIAN_STATES = [
  'Maharashtra', 'Assam', 'Tamil Nadu', 'Gujarat', 'Haryana',
  'Madhya Pradesh', 'Rajasthan', 'Goa', 'Puducherry', 'Arunachal Pradesh',
  'Punjab', 'Bihar', 'Uttar Pradesh', 'Karnataka', 'Delhi'
];

export function AiDiscoveryAssistant({topic,guides,sid}: {guides?:boolean;sid?:string;topic?: {query:string;version:number}}) {
  const [activeTab, setActiveTab] = useState<'search' | 'eligibility' | 'guide'> (guides ? 'guide' : 'eligibility');

  // Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchWaking, setSearchWaking] = useState(false);
  const [searchResults, setSearchResults] = useState<SchemeSearchMatch[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Eligibility Form State
  const [profile, setProfile] = useState<UserEligibilityRequest>({});
  const [eligLoading, setEligLoading] = useState(false);
  const [eligWaking, setEligWaking] = useState(false);
  const [eligResults, setEligResults] = useState<SchemeEligibilityResult[]>([]);
  const [mlProb, setMlProb] = useState<number | null>(null);
  const [eligError, setEligError] = useState<string | null>(null);

  // Guide State
  const [selectedSchemeId, setSelectedSchemeId] = useState('');
  const [catalog,setCatalog] = useState<CatalogEntry[]>([]);
  const guideVersion = useRef(0);
  useEffect(() => {
    getCatalog().then(setCatalog).catch(()=>setGuideError('Scheme directory unavailable. Please reload.'));
    if(sid) void handleLoadGuide(sid);
  },[sid]);
  const [guideLoading, setGuideLoading] = useState(false);
  const [guideWaking, setGuideWaking] = useState(false);
  const [guideData, setGuideData] = useState<SchemeGuideResponse | null>(null);
  const [guideError, setGuideError] = useState<string | null>(null);

  const request = useRef(0)
  const [searched,setSearched]=useState(false)
  useEffect(()=>{
    if (!topic?.query) return
    setSearchQuery(topic.query)
    setActiveTab('search')
    void handleSearch(undefined,topic.query)
  },[topic])
  // Handlers
  const handleSearch = async (e?: React.FormEvent, term = searchQuery) => {
    if (e) e.preventDefault();
    if (!term.trim()) return;
    const seq = ++request.current;
    setSearched(false); setSearchResults([]);
    setSearchLoading(true);
    setSearchWaking(false);
    setSearchError(null);
    try {
      const res = await searchSchemes(term, () => { if(seq===request.current)setSearchWaking(true) });
      if(seq===request.current){ setSearchResults(res.matches); setSearched(true) }
    } catch (err: any) {
      if(seq===request.current) setSearchError(err.message || 'Failed to search schemes.');
    } finally {
      if(seq!==request.current) return;
      setSearchLoading(false);
      setSearchWaking(false);
    }
  };

  const handleEligibility = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setEligLoading(true);
    setEligWaking(false);
    setEligError(null);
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
    const version = ++guideVersion.current;
    setGuideData(null);
    setSelectedSchemeId(schemeId);
    setActiveTab('guide');
    setGuideLoading(true);
    setGuideWaking(false);
    setGuideError(null);
    try {
      const res = await getSchemeGuide(schemeId, () => setGuideWaking(true));
      if(version === guideVersion.current) setGuideData(res);
    } catch (err: any) {
      if(version === guideVersion.current) setGuideError(err.message || 'Failed to load scheme application guide.');
    } finally {
      if(version === guideVersion.current) setGuideLoading(false);
      setGuideWaking(false);
    }
  };

  return (
    <Card className="mb-8 overflow-hidden border-brand/20 bg-gradient-to-b from-brand-050/30 to-surface p-6 shadow-sm">
      {/* Header with official disclaimer */}
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-brand text-white shadow-sm">
              <Icon name="sparkles" size={16} />
            </span>
            <h3 className="font-display text-lg font-bold text-ink">
              Find a scheme
            </h3>
          </div>
          <p className="mt-1 text-xs text-muted">
            Search by topic, check your details or read an application guide.
          </p>
        </div>
        <div className="flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
          <Icon name="alert" size={13} className="text-amber-700" />
          <span>Indicative only. Verify with official scheme portal</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-6 flex flex-wrap gap-2 border-b border-line pb-2">
        <button
          onClick={() => setActiveTab('eligibility')}
          className={cx(
            'flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-sm font-medium transition-colors',
            activeTab === 'eligibility' ? 'bg-brand text-white' : 'text-ink-700 hover:bg-surface-sunken'
          )}
        >
          <Icon name="check" size={14} /> Check Eligibility
        </button>
        <button
          onClick={() => setActiveTab('search')}
          className={cx(
            'flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-sm font-medium transition-colors',
            activeTab === 'search' ? 'bg-brand text-white' : 'text-ink-700 hover:bg-surface-sunken'
          )}
        >
          <Icon name="search" size={14} /> Free-text Search
        </button>
        <button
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
              <label htmlFor="Age" className="block text-xs font-semibold uppercase tracking-wider text-muted">Age (years)</label>
              <input id="Age"
                type="number"
                min={0}
                max={120}
                value={profile.age ?? ''}
                onChange={(e) => setProfile({ ...profile, age: e.target.value ? parseInt(e.target.value) : null })}
                className="mt-1 w-full rounded-[8px] border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="Ann" className="block text-xs font-semibold uppercase tracking-wider text-muted">Annual Income (₹)</label>
              <input id="Ann"
                type="number"
                min={0}
                value={profile.annual_income ?? ''}
                onChange={(e) => setProfile({ ...profile, annual_income: e.target.value ? parseInt(e.target.value) : null })}
                className="mt-1 w-full rounded-[8px] border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="Sta" className="block text-xs font-semibold uppercase tracking-wider text-muted">State</label>
              <select id="Sta"
                value={profile.state ?? ''}
                onChange={(e) => setProfile({ ...profile, state: e.target.value || null })}
                className="mt-1 w-full rounded-[8px] border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              >
                <option value="">Select state...</option>
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="Gen" className="block text-xs font-semibold uppercase tracking-wider text-muted">Gender</label>
              <select id="Gen"
                value={profile.gender ?? ''}
                onChange={(e) => setProfile({ ...profile, gender: e.target.value || null })}
                className="mt-1 w-full rounded-[8px] border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              >
                <option value="">Any</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </div>
            <div>
              <label htmlFor="Soc" className="block text-xs font-semibold uppercase tracking-wider text-muted">Social Category</label>
              <select id="Soc"
                value={profile.category ?? ''}
                onChange={(e) => setProfile({ ...profile, category: e.target.value || null })}
                className="mt-1 w-full rounded-[8px] border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              >
                <option value="">Select category</option><option value="General">General</option>
                <option value="OBC">OBC</option>
                <option value="SC">SC (Scheduled Caste)</option>
                <option value="ST">ST (Scheduled Tribe)</option>
              </select>
            </div>
            <div>
              <label htmlFor="Occ" className="block text-xs font-semibold uppercase tracking-wider text-muted">Occupation</label>
              <input id="Occ"
                type="text"
                placeholder="e.g. farmer, student, agricultural labourer"
                value={profile.occupation ?? ''}
                onChange={(e) => setProfile({ ...profile, occupation: e.target.value || null })}
                className="mt-1 w-full rounded-[8px] border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <Button type="submit" disabled={eligLoading} className="w-full sm:w-auto">
                {eligLoading ? 'Evaluating rules...' : 'Check eligibility'}
              </Button>
            </div>
          </form>

          {eligWaking && (
            <Alert tone="info" className="mb-4">
              Waiting for the server. Retrying…
            </Alert>
          )}

          {eligError && (
            <Alert tone="error" className="mb-4">
              {eligError}
            </Alert>
          )}

          {mlProb !== null && (
            <div className="mb-4 flex items-center gap-2 rounded-[8px] bg-brand-050 p-3 text-xs text-brand">
              <Icon name="sparkles" size={15} />
              <span>
                ML Model Prediction: Estimated eligibility probability is <strong>{(mlProb * 100).toFixed(1)}%</strong>. (Rules engine remains the definitive authority below).
              </span>
            </div>
          )}

          {eligResults.length > 0 && (
            <div className="space-y-3">
              <h4 className="font-display text-sm font-semibold text-ink">
                Evaluated Scheme Results ({eligResults.length})
              </h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {eligResults.map((r) => (
                  <div key={r.scheme_id} className="rounded-[8px] border border-line bg-surface p-4 shadow-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-display text-sm font-bold text-ink">{r.scheme_name}</p>
                      <span
                        className={cx(
                          'rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider',
                          r.status === 'eligible' && 'bg-pass/10 text-pass',
                          r.status === 'not_eligible' && 'bg-fail/10 text-fail',
                          r.status === 'unknown' && 'bg-review/10 text-review-text'
                        )}
                      >
                        {r.status === 'unknown' ? 'Check details' : r.status.replace('_', ' ')}
                      </span>
                    </div>
                    <ul className="mt-2 space-y-1 text-xs text-muted">
                      {r.missing_info.length > 0 && <li>Check: {r.missing_info.join(", ")}</li>}
                      {r.reasons.map((rs, idx) => (
                        <li key={idx} className="flex items-start gap-1">
                          <span>•</span>
                          <span>{rs}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 flex items-center justify-between border-t border-line/50 pt-2">
                      <span className="text-[10px] text-faint">Source: {r.source}</span>
                      <button
                        onClick={() => handleLoadGuide(r.scheme_id)}
                        className="text-xs font-semibold text-brand hover:underline"
                      >
                        View Guide →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FREE-TEXT SEMANTIC SEARCH */}
      {activeTab === 'search' && (
        <div>
          <form onSubmit={handleSearch} className="mb-6 flex gap-2">
            <input
              type="text"
              placeholder="e.g. farmer with 2 acres in Maharashtra seeking crop assistance and subsidy"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-w-0 flex-1 rounded-[8px] border border-line bg-surface px-4 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            />
            <Button type="submit" disabled={searchLoading}>
              {searchLoading ? 'Searching...' : 'Search'}
            </Button>
          </form>

          {searchWaking && (
            <Alert tone="info" className="mb-4">
              Waiting for the server. Retrying…
            </Alert>
          )}

          {searchError && (
            <Alert tone="error" className="mb-4">
              {searchError}
            </Alert>
          )}

          {searched && !searchResults.length && <p>No matching schemes. Try a different keyword.</p>}
          {searchResults.length > 0 && (
            <div className="space-y-3">
              <h4 className="font-display text-sm font-semibold text-ink">
                Matching schemes
              </h4>
              <div className="space-y-2">
                {searchResults.map((m) => (
                  <div key={m.rank} className="rounded-[8px] border border-line bg-surface p-3.5 shadow-xs">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-brand">{m.name}</span>
                      <span className="rounded bg-surface-sunken px-2 py-0.5 font-mono text-[11px] text-muted">
                        #{m.rank}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-ink-700">{m.preview}</p><button className="mt-3 text-brand text-sm font-semibold" onClick={()=>handleLoadGuide(m.scheme_id)}>View guide →</button>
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
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted">Choose Scheme:</span>
            <select className="min-w-0 w-full rounded-lg border border-line p-3 text-sm" aria-label="Scheme" value={selectedSchemeId} onChange={e=>handleLoadGuide(e.target.value)}>
              <option value="" disabled>Choose a scheme</option>
              {catalog.map(s=><option key={s.schemeId} value={s.schemeId}>{s.name}</option>)}
            </select>
          </div>

          {guideWaking && (
            <Alert tone="info" className="mb-4">
              Waiting for the server. Retrying…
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
                  <p className="text-xs text-faint">Document ID: {guideData.scheme_id} • Source: {guideData.source_file}</p>
                </div>
                {guideData.official_link?.startsWith('https://') && (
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

