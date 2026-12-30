import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  HelpCircle,
  Scale,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Link } from '../lib/router';
import { useAuth } from '../lib/context/AuthContext';
import { checkEligibility, type SchemeEligibilityResult } from '../lib/api';
import {
  INDIAN_STATES,
  createNotification,
  fetchSavedSchemes,
  fetchSchemeById,
  loadCompareIds,
  saveAssessment,
  toggleCompareId,
  toggleSavedScheme,
  type CatalogScheme,
} from '../lib/saasApi';
import { PageHeader } from '../components/layout/AppShell';
import { cx } from '../components/ui';

const DRAFT_KEY = 'schemeguide_eligibility_draft';
const INPUT_CLS =
  'mt-1 h-10 w-full rounded-lg border border-border/70 bg-background px-3 text-sm text-foreground focus:border-emerald-600 focus:outline-none';

interface ProfileDraft {
  age: string;
  gender: string;
  state: string;
  rural_or_urban: string;
  annual_income: string;
  category: string;
  occupation: string;
  education_level: string;
  bpl_status: '' | 'yes' | 'no';
  disability_status: '' | 'yes' | 'no';
  farmer_status: '' | 'yes' | 'no';
  widow_status: '' | 'yes' | 'no';
  minority_status: '' | 'yes' | 'no';
}

const DEFAULT_DRAFT: ProfileDraft = {
  age: '',
  gender: '',
  state: '',
  rural_or_urban: '',
  annual_income: '',
  category: '',
  occupation: '',
  education_level: '',
  bpl_status: '',
  disability_status: '',
  farmer_status: '',
  widow_status: '',
  minority_status: '',
};

const STEPS = ['Basic Profile', 'Socio-Economic', 'Additional Criteria', 'Review & Evaluate'];

export function Eligibility() {
  const { user } = useAuth();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<ProfileDraft>(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      return raw ? { ...DEFAULT_DRAFT, ...(JSON.parse(raw) as Partial<ProfileDraft>) } : DEFAULT_DRAFT;
    } catch {
      return DEFAULT_DRAFT;
    }
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<SchemeEligibilityResult[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'eligible' | 'unknown' | 'not_eligible'>('all');
  const [levelFilter, setLevelFilter] = useState<'all' | 'national' | 'state' | 'saved'>('all');
  const [queryFilter, setQueryFilter] = useState('');
  const [visible, setVisible] = useState(24);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [evidenceCache, setEvidenceCache] = useState<Record<string, CatalogScheme>>({});
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [compareIds, setCompareIds] = useState<string[]>(loadCompareIds);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // ignore
    }
  }, [draft]);

  useEffect(() => {
    let active = true;
    fetchSavedSchemes(user)
      .then((rows) => { if (active) setSavedIds(new Set(rows.map((r) => r.scheme_id))); })
      .catch(() => {});
    const onCmp = () => setCompareIds(loadCompareIds());
    window.addEventListener('schemeguide_compare_change', onCmp);
    return () => {
      active = false;
      window.removeEventListener('schemeguide_compare_change', onCmp);
    };
  }, [user]);

  const toBool = (v: '' | 'yes' | 'no') => (v === 'yes' ? true : v === 'no' ? false : undefined);

  const buildPayload = () => ({
    age: draft.age ? Number(draft.age) : null,
    annual_income: draft.annual_income ? Number(draft.annual_income) : null,
    state: draft.state || null,
    gender: draft.gender || null,
    category: draft.category || null,
    occupation: draft.occupation || null,
    education_level: draft.education_level || null,
    rural_or_urban: draft.rural_or_urban || null,
    bpl_status: toBool(draft.bpl_status),
    disability_status: toBool(draft.disability_status),
    farmer_status: toBool(draft.farmer_status),
    widow_status: toBool(draft.widow_status),
    minority_status: toBool(draft.minority_status),
  });

  const handleEvaluate = async () => {
    setLoading(true);
    setError(null);
    setVisible(24);
    try {
      const payload = buildPayload();
      const res = await checkEligibility(payload as any);
      setResults(res.results);

      const eligible_count = res.results.filter((r) => r.status === 'eligible').length;
      const review_count = res.results.filter((r) => r.status === 'unknown').length;
      const not_eligible_count = res.results.filter((r) => r.status === 'not_eligible').length;

      await saveAssessment(user, {
        profile: payload as Record<string, unknown>,
        total_evaluated: res.results.length,
        eligible_count,
        review_count,
        not_eligible_count,
        top_matches: res.results.slice(0, 25).map((r) => ({
          scheme_id: r.scheme_id,
          scheme_name: r.scheme_name,
          status: r.status,
          scheme_level: r.scheme_level,
          states: r.states,
          reasons: r.reasons,
          missing_info: r.missing_info,
          source: r.source,
        })),
      });

      await createNotification(user, {
        kind: 'assessment',
        title: 'Eligibility assessment completed',
        body: `Evaluated ${res.results.length.toLocaleString('en-IN')} schemes: ${eligible_count} eligible, ${review_count} need review, ${not_eligible_count} not eligible.`,
      });
    } catch (err) {
      setError((err as Error).message || 'Could not run eligibility engine.');
    } finally {
      setLoading(false);
    }
  };

  const toggleEvidence = async (schemeId: string) => {
    if (expandedId === schemeId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(schemeId);
    if (!evidenceCache[schemeId]) {
      try {
        const s = await fetchSchemeById(schemeId);
        if (s) setEvidenceCache((prev) => ({ ...prev, [schemeId]: s }));
      } catch {
        // non-fatal; still show rule reasons
      }
    }
  };

  const handleSave = async (r: SchemeEligibilityResult) => {
    const was = savedIds.has(r.scheme_id);
    const now = await toggleSavedScheme(user, { scheme_id: r.scheme_id, scheme_name: r.scheme_name }, was);
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (now) next.add(r.scheme_id);
      else next.delete(r.scheme_id);
      return next;
    });
  };

  const counts = useMemo(() => {
    const c = { all: results.length, eligible: 0, unknown: 0, not_eligible: 0, national: 0, state: 0, saved: 0 };
    for (const r of results) {
      if (r.status === 'eligible') c.eligible++;
      else if (r.status === 'not_eligible') c.not_eligible++;
      else c.unknown++;
      if ((r.scheme_level ?? ((r.states?.length ?? 0) === 0 ? 'national' : 'state')) === 'national') c.national++;
      else c.state++;
      if (savedIds.has(r.scheme_id)) c.saved++;
    }
    return c;
  }, [results, savedIds]);

  const filtered = useMemo(() => {
    const ql = queryFilter.trim().toLowerCase();
    return results.filter((r) => {
      const isNat = (r.scheme_level ?? ((r.states?.length ?? 0) === 0 ? 'national' : 'state')) === 'national';
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (levelFilter === 'national' && !isNat) return false;
      if (levelFilter === 'state' && isNat) return false;
      if (levelFilter === 'saved' && !savedIds.has(r.scheme_id)) return false;
      if (ql && !r.scheme_name.toLowerCase().includes(ql) && !r.scheme_id.toLowerCase().includes(ql)) return false;
      return true;
    });
  }, [results, statusFilter, levelFilter, savedIds, queryFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Eligibility Assessment"
        subtitle="Multi-step deterministic rule evaluation across all 4,699 central and state schemes. Missing fields are marked Needs Review — never silently failed."
        breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Eligibility Assessment' }]}
      />

      {/* Stepper Wizard */}
      <div className="rounded-xl border border-border/70 bg-card p-5 shadow-[var(--shadow-card)]">
        <div className="mb-6 flex flex-wrap gap-2">
          {STEPS.map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setStep(idx)}
              className={cx(
                'flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition',
                idx === step
                  ? 'border-emerald-700 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : idx < step
                    ? 'border-border/70 bg-background text-foreground'
                    : 'border-border/50 bg-background/50 text-muted-foreground'
              )}
            >
              <span className={cx(
                'flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold',
                idx <= step ? 'bg-emerald-700 text-white' : 'bg-secondary text-muted-foreground'
              )}>
                {idx + 1}
              </span>
              {label}
            </button>
          ))}
        </div>

        {step === 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="w-age" className="text-xs font-medium text-foreground">Age (years)</label>
              <input id="w-age" type="number" min={0} max={120} value={draft.age} onChange={(e) => setDraft({ ...draft, age: e.target.value })} placeholder="e.g. 28" className={INPUT_CLS} />
            </div>
            <div>
              <label htmlFor="w-gender" className="text-xs font-medium text-foreground">Gender</label>
              <select id="w-gender" value={draft.gender} onChange={(e) => setDraft({ ...draft, gender: e.target.value })} className={INPUT_CLS}>
                <option value="">Not specified</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Transgender">Transgender</option>
              </select>
            </div>
            <div>
              <label htmlFor="w-state" className="text-xs font-medium text-foreground">State / UT</label>
              <select id="w-state" value={draft.state} onChange={(e) => setDraft({ ...draft, state: e.target.value })} className={INPUT_CLS}>
                <option value="">All India / Not specified</option>
                {INDIAN_STATES.map((st) => <option key={st} value={st}>{st}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="w-area" className="text-xs font-medium text-foreground">Residence area</label>
              <select id="w-area" value={draft.rural_or_urban} onChange={(e) => setDraft({ ...draft, rural_or_urban: e.target.value })} className={INPUT_CLS}>
                <option value="">Not specified</option>
                <option value="Rural">Rural</option>
                <option value="Urban">Urban</option>
              </select>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="w-income" className="text-xs font-medium text-foreground">Annual family income (₹)</label>
              <input id="w-income" type="number" min={0} value={draft.annual_income} onChange={(e) => setDraft({ ...draft, annual_income: e.target.value })} placeholder="e.g. 250000" className={INPUT_CLS} />
            </div>
            <div>
              <label htmlFor="w-cat" className="text-xs font-medium text-foreground">Social category</label>
              <select id="w-cat" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} className={INPUT_CLS}>
                <option value="">Not specified</option>
                <option value="General">General</option>
                <option value="OBC">OBC</option>
                <option value="SC">SC</option>
                <option value="ST">ST</option>
                <option value="EWS">EWS</option>
              </select>
            </div>
            <div>
              <label htmlFor="w-occ" className="text-xs font-medium text-foreground">Occupation</label>
              <input id="w-occ" type="text" value={draft.occupation} onChange={(e) => setDraft({ ...draft, occupation: e.target.value })} placeholder="e.g. Student, Farmer, MSME" className={INPUT_CLS} />
            </div>
            <div>
              <label htmlFor="w-edu" className="text-xs font-medium text-foreground">Education level</label>
              <select id="w-edu" value={draft.education_level} onChange={(e) => setDraft({ ...draft, education_level: e.target.value })} className={INPUT_CLS}>
                <option value="">Not specified</option>
                <option value="School">School (1–12)</option>
                <option value="Undergraduate">Undergraduate</option>
                <option value="Postgraduate">Postgraduate</option>
                <option value="Diploma / ITI">Diploma / ITI</option>
              </select>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {([
              ['bpl_status', 'BPL household'],
              ['farmer_status', 'Farmer / cultivator'],
              ['disability_status', 'Person with disability'],
              ['widow_status', 'Widow status'],
              ['minority_status', 'Minority community'],
            ] as const).map(([key, label]) => (
              <div key={key}>
                <label htmlFor={`w-${key}`} className="text-xs font-medium text-foreground">{label}</label>
                <select id={`w-${key}`} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value as '' | 'yes' | 'no' })} className={INPUT_CLS}>
                  <option value="">Not specified</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </div>
            ))}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="grid gap-2 rounded-lg border border-border/60 bg-background p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(buildPayload())
                .filter(([, v]) => v !== null && v !== undefined && v !== '')
                .map(([k, v]) => (
                  <div key={k}>
                    <span className="text-muted-foreground">{k.replace(/_/g, ' ')}: </span>
                    <span className="font-medium text-foreground">{String(v)}</span>
                  </div>
                ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Eligibility assessments are indicative. Final approval is determined by the respective government department or scheme authority.
            </p>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-lg border border-red-500/30 bg-red-50 p-3 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border/50 pt-4">
          <div className="flex gap-2">
            <button
              type="button"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-border/70 bg-background px-3 text-xs font-medium text-foreground hover:bg-secondary disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Back
            </button>
            <button
              type="button"
              onClick={() => setDraft(DEFAULT_DRAFT)}
              className="h-9 rounded-lg px-3 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              Reset draft
            </button>
          </div>

          {step < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-700 px-4 text-xs font-medium text-white hover:bg-emerald-800"
            >
              Continue <ChevronRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={loading}
              onClick={handleEvaluate}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {loading ? 'Evaluating 4,699 schemes…' : 'Evaluate All Schemes'}
            </button>
          )}
        </div>
      </div>

      {/* Results + Eligibility Evidence Panel */}
      {results.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-4">
            <div className="flex flex-wrap gap-1.5">
              {([
                ['all', `All (${counts.all})`],
                ['eligible', `Eligible (${counts.eligible})`],
                ['unknown', `Needs Review (${counts.unknown})`],
                ['not_eligible', `Not Eligible (${counts.not_eligible})`],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => { setStatusFilter(key); setVisible(24); }}
                  className={cx(
                    'rounded-full border px-3 py-1 text-xs font-medium transition',
                    statusFilter === key ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-border/70 bg-background text-foreground hover:bg-secondary'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              value={queryFilter}
              onChange={(e) => setQueryFilter(e.target.value)}
              aria-label="Filter evaluated schemes"
              placeholder="Filter evaluated schemes..."
              className="h-9 w-full rounded-lg border border-border/70 bg-background px-3 text-xs text-foreground sm:w-64"
            />
            <div className="flex w-full flex-wrap gap-1.5 border-t border-border/40 pt-3">
              {([
                ['all', `National + State (${counts.all})`],
                ['national', `National (${counts.national})`],
                ['state', `State (${counts.state})`],
                ['saved', `Saved (${counts.saved})`],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => { setLevelFilter(key); setVisible(24); }}
                  className={cx(
                    'rounded-md border px-2.5 py-1 text-[11px] font-medium transition',
                    levelFilter === key ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300' : 'border-border/60 text-muted-foreground hover:bg-secondary hover:text-foreground'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {filtered.slice(0, visible).map((r) => {
              const isOpen = expandedId === r.scheme_id;
              const isNat = (r.scheme_level ?? ((r.states?.length ?? 0) === 0 ? 'national' : 'state')) === 'national';
              const isSaved = savedIds.has(r.scheme_id);
              const isCompared = compareIds.includes(r.scheme_id);
              const schemeMeta = evidenceCache[r.scheme_id];
              const StatusIcon = r.status === 'eligible' ? CheckCircle2 : r.status === 'not_eligible' ? XCircle : HelpCircle;

              return (
                <div key={r.scheme_id} className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-[var(--shadow-card)]">
                  <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="mb-1 flex flex-wrap items-center gap-1.5">
                        <span className="rounded border border-border/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                          {isNat ? 'National' : `State${r.states?.[0] ? ` · ${r.states[0]}` : ''}`}
                        </span>
                        <span className={cx(
                          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase',
                          r.status === 'eligible' && 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
                          r.status === 'unknown' && 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
                          r.status === 'not_eligible' && 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300'
                        )}>
                          <StatusIcon className="h-3 w-3" />
                          {r.status === 'unknown' ? 'Needs review' : r.status.replace('_', ' ')}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-foreground">{r.scheme_name}</h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">{r.reasons[0] || `Source: ${r.source}`}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSave(r)}
                        className={cx('inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-medium', isSaved ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'border-border/70 text-foreground hover:bg-secondary')}
                      >
                        <Bookmark className="h-3 w-3" /> {isSaved ? 'Saved' : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleCompareId(r.scheme_id)}
                        className={cx('inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-medium', isCompared ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'border-border/70 text-foreground hover:bg-secondary')}
                      >
                        <Scale className="h-3 w-3" /> {isCompared ? 'Added' : 'Compare'}
                      </button>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => toggleEvidence(r.scheme_id)}
                        className="inline-flex items-center gap-1 rounded-md bg-secondary px-2.5 py-1.5 text-[11px] font-medium text-foreground hover:bg-secondary/80"
                      >
                        Evidence {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* Eligibility Evidence Panel */}
                  {isOpen && (
                    <div className="border-t border-border/60 bg-background/60 p-4 text-xs">
                      <div className="grid gap-3 md:grid-cols-3">
                        <div className="rounded-lg border border-border/60 bg-card p-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Rule evaluations</p>
                          <ul className="mt-2 space-y-1.5">
                            {r.reasons.map((rs, idx) => (
                              <li key={idx} className="flex items-start gap-1.5 text-foreground">
                                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                                <span>{rs}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div className="rounded-lg border border-border/60 bg-card p-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Missing information</p>
                          {r.missing_info.length === 0 ? (
                            <p className="mt-2 text-emerald-700 dark:text-emerald-300">All structured inputs evaluated.</p>
                          ) : (
                            <ul className="mt-2 space-y-1">
                              {r.missing_info.map((m) => (
                                <li key={m} className="text-amber-700 dark:text-amber-300">• Needs value for <strong>{m.replace(/_/g, ' ')}</strong></li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <div className="rounded-lg border border-border/60 bg-card p-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Provenance</p>
                          <dl className="mt-2 space-y-1">
                            <div><dt className="inline text-muted-foreground">Source: </dt><dd className="inline font-medium text-foreground">{schemeMeta?.official_source || r.source}</dd></div>
                            <div><dt className="inline text-muted-foreground">Last verified: </dt><dd className="inline font-medium text-foreground">{schemeMeta?.last_verified || 'Not stated in source'}</dd></div>
                            <div><dt className="inline text-muted-foreground">Rule engine: </dt><dd className="inline font-mono text-foreground">deterministic-v2</dd></div>
                          </dl>
                          <Link to={`/guide?scheme=${encodeURIComponent(r.scheme_id)}`} className="mt-3 inline-block font-medium text-emerald-700 hover:underline dark:text-emerald-300">
                            Open full Application Guide →
                          </Link>
                        </div>
                      </div>
                      <p className="mt-3 text-[11px] text-muted-foreground">
                        Eligibility assessments are indicative. Final approval is determined by the respective government department or scheme authority.
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {filtered.length > visible && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setVisible((v) => v + 24)}
                className="rounded-lg border border-border/70 bg-card px-4 py-2 text-xs font-medium text-foreground hover:bg-secondary"
              >
                Show 24 more ({filtered.length - visible} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
