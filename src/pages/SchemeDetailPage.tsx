import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileText,
  HelpCircle,
  MapPin,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Link, useParams } from '../lib/router';
import { useAuth } from '../lib/context/AuthContext';
import { fetchSchemeById, validateOfficialUrl, type CatalogScheme } from '../lib/saasApi';
import {
  evaluateSchemeAgainstProfile,
  fetchCitizenProfile,
  fetchSchemeDocuments,
  fetchSchemePortalLink,
  fetchUserChecklist,
  fetchUserLocation,
  saveChecklistStatus,
  type ChecklistStatus,
  type CitizenProfileRecord,
  type GovernmentDepartment,
  type GovernmentPortal,
  type SchemeDocumentItem,
  type UserChecklistEntry,
  type UserLocationRecord,
} from '../lib/locationApi';
import { PageHeader } from '../components/layout/AppShell';
import { Badge, Button, Card, Skeleton, cx, useToast } from '../components/ui';

const STATUS_OPTIONS: { value: ChecklistStatus; label: string }[] = [
  { value: 'not_started', label: 'Not Started' },
  { value: 'need_to_obtain', label: 'Need to Obtain' },
  { value: 'ready', label: 'Ready' },
  { value: 'uploaded', label: 'Uploaded' },
];

export function SchemeDetailPage() {
  const { schemeId } = useParams();
  const { user } = useAuth();
  const pushToast = useToast();

  const [loading, setLoading] = useState(true);
  const [scheme, setScheme] = useState<CatalogScheme | null>(null);
  const [docs, setDocs] = useState<SchemeDocumentItem[]>([]);
  const [portalLink, setPortalLink] = useState<{
    portal: GovernmentPortal | null;
    department: GovernmentDepartment | null;
    applicationStatus: string;
  } | null>(null);
  const [profile, setProfile] = useState<CitizenProfileRecord | null>(null);
  const [location, setLocation] = useState<UserLocationRecord | null>(null);
  const [checklist, setChecklist] = useState<Record<string, UserChecklistEntry>>({});
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);

  useEffect(() => {
    if (!schemeId) return;
    let active = true;
    setLoading(true);
    Promise.all([
      fetchSchemeById(schemeId),
      fetchSchemeDocuments(schemeId),
      fetchSchemePortalLink(schemeId),
      fetchCitizenProfile(user),
      fetchUserLocation(user),
      fetchUserChecklist(user, schemeId),
    ])
      .then(([sc, docList, pl, prof, loc, chk]) => {
        if (!active) return;
        setScheme(sc);
        setDocs(docList);
        setPortalLink(pl);
        setProfile(prof);
        setLocation(loc);
        setChecklist(chk);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [schemeId, user]);

  const evalResult = useMemo(
    () =>
      evaluateSchemeAgainstProfile(
        scheme?.criteria,
        profile,
        location?.state_name,
        scheme?.eligibility_conditions
      ),
    [scheme, profile, location]
  );

  const readyCount = useMemo(
    () =>
      docs.filter((d) => {
        const s = checklist[d.id]?.status;
        return s === 'ready' || s === 'uploaded';
      }).length,
    [docs, checklist]
  );

  const progressPct = docs.length > 0 ? Math.round((readyCount / docs.length) * 100) : 0;

  const visibleDocs = useMemo(
    () =>
      onlyIncomplete
        ? docs.filter((d) => {
            const s = checklist[d.id]?.status;
            return s !== 'ready' && s !== 'uploaded';
          })
        : docs,
    [docs, checklist, onlyIncomplete]
  );

  const handleStatusChange = async (docId: string, nextStatus: ChecklistStatus) => {
    if (!user || !schemeId) return;
    try {
      const updated = await saveChecklistStatus(user, schemeId, docId, nextStatus);
      setChecklist((prev) => ({ ...prev, [docId]: updated }));
      pushToast({ msg: 'Document checklist saved.', tone: 'success' });
    } catch (err) {
      pushToast({
        msg: (err as Error).message || 'Could not save checklist status.',
        tone: 'error',
      });
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (!scheme) {
    return (
      <Card className="p-10 text-center">
        <h2 className="text-base font-semibold text-zinc-950">Scheme not found</h2>
        <p className="mt-1 text-sm text-zinc-600">
          We could not find scheme ID <span className="font-mono">{schemeId}</span>.
        </p>
        <Link to="/discover" className="mt-4 inline-block text-sm font-medium text-emerald-700 underline">
          Return to Scheme Discovery
        </Link>
      </Card>
    );
  }

  const officialUrl =
    validateOfficialUrl(portalLink?.portal?.official_url) ||
    validateOfficialUrl(scheme.application_url);

  const badgeTone =
    evalResult.label === 'ELIGIBLE'
      ? 'pass'
      : evalResult.label === 'NOT ELIGIBLE'
      ? 'fail'
      : 'review';

  return (
    <div className="space-y-6">
      <PageHeader
        title={scheme.name}
        subtitle={portalLink?.department?.name || scheme.ministry || 'Government Scheme'}
        breadcrumbs={[
          { label: 'Overview', to: '/dashboard' },
          ...(portalLink?.portal
            ? [{ label: portalLink.portal.name, to: '/portals/mahadbt' }]
            : [{ label: 'Discovery', to: '/discover' }]),
          { label: scheme.name },
        ]}
        actions={
          officialUrl ? (
            <a
              href={officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white transition hover:bg-emerald-800"
            >
              OPEN OFFICIAL APPLICATION PORTAL
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : undefined
        }
      />

      {/* Section A: Scheme Overview */}
      <Card className="space-y-4 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={badgeTone}>{evalResult.label}</Badge>
          <Badge tone="neutral">{scheme.category}</Badge>
          {portalLink?.portal && (
            <Badge tone="brand">
              {portalLink.portal.name} · AY {portalLink.portal.academic_year}
            </Badge>
          )}
          {location?.state_name && (
            <span className="inline-flex items-center gap-1 text-xs text-zinc-600">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              {location.district_name ? `${location.district_name}, ` : ''}
              {location.state_name}
            </span>
          )}
        </div>
        <p className="text-sm leading-relaxed text-zinc-700">
          {scheme.overview || scheme.purpose || scheme.benefit_summary || 'See official guidelines for full scheme details.'}
        </p>
        {scheme.benefit_summary && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 text-xs text-emerald-950">
            <strong className="block font-semibold">Main Benefit Summary</strong>
            <span className="mt-1 block leading-relaxed">{scheme.benefit_summary}</span>
          </div>
        )}
        <p className="text-[11px] text-zinc-500">
          Source: <span className="font-mono">{scheme.official_source || 'myScheme / Government Portal'}</span>
          {scheme.last_verified ? ` · Verified ${scheme.last_verified}` : ''}
        </p>
      </Card>

      {/* Section B: Eligibility Assessment */}
      <Card className="space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <h2 className="text-base font-semibold text-zinc-950">Eligibility Assessment</h2>
          </div>
          <Link to="/onboarding" className="text-xs font-medium text-emerald-700 hover:underline">
            Update location / profile
          </Link>
        </div>

        <ul className="divide-y divide-zinc-100">
          {evalResult.checks.map((c) => (
            <li key={c.key} className="flex items-start gap-3 py-3 text-xs sm:text-sm">
              {c.status === 'pass' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              ) : c.status === 'fail' ? (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              ) : (
                <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              )}
              <div>
                <p className="font-medium text-zinc-950">{c.label}</p>
                <p className="text-xs text-zinc-600">{c.detail}</p>
              </div>
            </li>
          ))}
        </ul>

        {evalResult.unverifiedConditions.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4 text-xs text-amber-950">
            <p className="font-semibold">
              Conditions Requiring Official Portal Verification ({evalResult.unverifiedConditions.length})
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-amber-900">
              {evalResult.unverifiedConditions.map((cond, idx) => (
                <li key={idx}>{cond}</li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      {/* Section C: Intelligent Document Requirement Engine */}
      <Card className="space-y-5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <h2 className="text-base font-semibold text-zinc-950">
                Required Documents Checklist
              </h2>
            </div>
            <p className="mt-1 text-xs text-zinc-600">
              Verified against official scheme guidelines — mark each document as you prepare it.
            </p>
          </div>
          {docs.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setOnlyIncomplete((v) => !v)}
            >
              {onlyIncomplete ? `Show All (${docs.length})` : `Show Incomplete (${docs.length - readyCount})`}
            </Button>
          )}
        </div>

        {docs.length === 0 ? (
          <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Document requirements require official verification.</p>
              <p className="mt-1">
                We do not fabricate generic document lists. Verify the exact checklist directly on the official portal before submitting your application.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Live Progress Bar */}
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-zinc-900">Your Document Readiness</span>
                <span className="tabular-nums font-mono font-semibold text-emerald-800">
                  {readyCount} of {docs.length} ready ({progressPct}%)
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-200">
                <div
                  className="h-full rounded-full bg-emerald-700 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-zinc-600">
                {docs.length - readyCount === 0
                  ? 'All documents marked ready. You can now proceed to the official portal.'
                  : `${docs.length - readyCount} document${docs.length - readyCount === 1 ? '' : 's'} remaining.`}
              </p>
            </div>

            {/* Individual Document Cards */}
            <div className="space-y-3">
              {visibleDocs.map((doc) => {
                const currentStatus: ChecklistStatus = checklist[doc.id]?.status || 'not_started';
                const isDone = currentStatus === 'ready' || currentStatus === 'uploaded';
                return (
                  <article
                    key={doc.id}
                    className={cx(
                      'rounded-xl border p-4 transition-colors',
                      isDone
                        ? 'border-emerald-200 bg-emerald-50/30'
                        : 'border-zinc-200 bg-white'
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <FileText
                            className={cx('h-4 w-4 shrink-0', isDone ? 'text-emerald-700' : 'text-zinc-400')}
                            aria-hidden="true"
                          />
                          <h3 className="text-sm font-semibold text-zinc-950">{doc.doc_name}</h3>
                          <Badge tone={doc.is_mandatory ? 'fail' : 'neutral'}>
                            {doc.is_mandatory ? 'Mandatory' : 'Conditional'}
                          </Badge>
                        </div>
                        {doc.condition_note && (
                          <p className="mt-1 text-xs font-medium text-amber-800">
                            Condition: {doc.condition_note}
                          </p>
                        )}
                        <p className="mt-1.5 text-xs text-zinc-700">{doc.why_required}</p>
                        <dl className="mt-3 grid gap-x-4 gap-y-1.5 text-[11px] text-zinc-600 sm:grid-cols-2">
                          <div><dt className="inline font-semibold text-zinc-800">Who provides:</dt> <dd className="inline">{doc.who_provides}</dd></div>
                          <div><dt className="inline font-semibold text-zinc-800">Issuing authority:</dt> <dd className="inline">{doc.issuing_authority}</dd></div>
                          <div><dt className="inline font-semibold text-zinc-800">How to obtain:</dt> <dd className="inline">{doc.how_to_obtain}</dd></div>
                          <div><dt className="inline font-semibold text-zinc-800">Format / Size:</dt> <dd className="inline">{doc.accepted_format} · {doc.max_size_label}</dd></div>
                          {doc.validity_note && (
                            <div><dt className="inline font-semibold text-zinc-800">Validity:</dt> <dd className="inline">{doc.validity_note}</dd></div>
                          )}
                          <div><dt className="inline font-semibold text-zinc-800">Academic year:</dt> <dd className="inline">{doc.academic_year}</dd></div>
                        </dl>
                        {validateOfficialUrl(doc.document_sources?.official_url) && (
                          <a
                            href={validateOfficialUrl(doc.document_sources?.official_url)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline"
                          >
                            Source: {doc.document_sources!.title} (verified {doc.document_sources!.verified_at})
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>

                      <div className="shrink-0">
                        <label htmlFor={`status-${doc.id}`} className="sr-only">
                          Status for {doc.doc_name}
                        </label>
                        <select
                          id={`status-${doc.id}`}
                          value={currentStatus}
                          onChange={(e) =>
                            handleStatusChange(doc.id, e.target.value as ChecklistStatus)
                          }
                          className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-900 focus:border-emerald-600 focus:outline-none"
                        >
                          {STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </Card>

      {/* Section D: Step-by-Step Application Guidance */}
      <Card className="space-y-4 p-6">
        <h2 className="text-base font-semibold text-zinc-950">Step-by-Step Application Guidance</h2>
        {scheme.application_steps_text &&
          scheme.application_steps_text.trim() !== '' &&
          scheme.application_steps_text.toLowerCase() !== 'not stated in source' && (
            <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-4 text-xs leading-relaxed text-zinc-800 whitespace-pre-line">
              <p className="mb-1 font-semibold text-zinc-950">Source Application Process</p>
              {scheme.application_steps_text}
            </div>
          )}
        <ol className="list-decimal space-y-2 pl-5 text-sm text-zinc-700">
          <li>Complete official portal registration{portalLink?.portal ? ` on ${portalLink.portal.name}` : ''}.</li>
          <li>Complete your personal, academic, and bank-seeding profile on the official portal.</li>
          <li>Select <strong>{scheme.name}</strong> from the department scheme list.</li>
          <li>Prepare and verify all mandatory and applicable conditional documents above.</li>
          <li>Fill in the official application form and carefully double-check all entries.</li>
          <li>Submit the application strictly on the official government portal and save your acknowledgement number.</li>
          <li>Track disbursement status on the official portal — SchemeGuide never collects Aadhaar OTPs or government portal passwords.</li>
        </ol>

        {officialUrl && (
          <div className="pt-2">
            <a
              href={officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-emerald-700 px-5 text-sm font-semibold text-white transition hover:bg-emerald-800"
            >
              OPEN OFFICIAL APPLICATION PORTAL
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        )}
      </Card>
    </div>
  );
}
