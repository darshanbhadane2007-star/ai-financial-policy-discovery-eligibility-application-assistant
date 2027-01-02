import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  ExternalLink,
  Info,
  ShieldCheck,
} from 'lucide-react';
import { Link } from '../lib/router';
import { PageHeader } from '../components/layout/AppShell';
import { Badge, Card, Skeleton, cx } from '../components/ui';
import { validateOfficialUrl } from '../lib/saasApi';
import {
  fetchPortalDetails,
  type GovernmentDepartment,
  type GovernmentPortal,
  type PortalSchemeLink,
} from '../lib/locationApi';

export function PortalPage() {
  const [loading, setLoading] = useState(true);
  const [portal, setPortal] = useState<GovernmentPortal | null>(null);
  const [departments, setDepartments] = useState<GovernmentDepartment[]>([]);
  const [links, setLinks] = useState<PortalSchemeLink[]>([]);
  const [selectedDept, setSelectedDept] = useState<string>('ALL');

  useEffect(() => {
    let active = true;
    fetchPortalDetails('mahadbt-2')
      .then((res) => {
        if (!active) return;
        setPortal(res.portal);
        setDepartments(res.departments);
        setLinks(res.schemes);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredLinks = useMemo(
    () =>
      selectedDept === 'ALL'
        ? links
        : links.filter((l) => l.dept_id === selectedDept),
    [links, selectedDept]
  );

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={portal?.name || 'MahaDBT 2.0 Portal'}
        subtitle="Government Portal → Department → Individual Scheme architecture for Academic Year 2026-27."
        breadcrumbs={[
          { label: 'Overview', to: '/dashboard' },
          { label: 'Portals' },
          { label: 'MahaDBT 2.0' },
        ]}
        actions={
          validateOfficialUrl(portal?.official_url) ? (
            <a
              href={validateOfficialUrl(portal?.official_url)!}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white transition hover:bg-emerald-800"
            >
              Open MahaDBT 2.0 <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : undefined
        }
      />

      {/* Portal Architecture & AY 2026-27 Routing Notice */}
      <Card className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <h2 className="text-base font-semibold text-zinc-950">
              Active Route: AY {portal?.academic_year || '2026-27'}
            </h2>
          </div>
          <Badge tone="pass">Active · Fresh &amp; Renewal</Badge>
        </div>
        <p className="text-sm leading-relaxed text-zinc-700">
          {portal?.description}
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 text-xs">
            <p className="font-semibold text-emerald-900">MahaDBT 2.0 (2026–27 Fresh &amp; Renewal)</p>
            <a
              href={validateOfficialUrl(portal?.official_url) || 'https://mahadbt2.maharashtra.gov.in/'}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1 font-mono text-emerald-700 underline"
            >
              mahadbt2.maharashtra.gov.in <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs">
            <p className="font-semibold text-zinc-800">Legacy MahaDBT 1.0 (2025–26 Deadline: Dec 31, 2026)</p>
            <p className="mt-1 text-[11px] text-zinc-600">
              As of January 1, 2027, the stated 2025–26 submission deadline has passed — verify any official extension directly on the portal.
            </p>
            <a
              href={validateOfficialUrl(portal?.legacy_url) || 'https://mahadbt.maharashtra.gov.in/'}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1 font-mono text-zinc-600 underline"
            >
              mahadbt.maharashtra.gov.in <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <p className="flex items-start gap-2 text-xs text-zinc-600">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
          <span>
            MahaDBT is a <strong>portal hosting multiple schemes</strong> — select an individual scheme below to check your exact eligibility and verified document checklist. Last verified: <span className="font-mono">{portal?.last_verified || '2027-01-01'}</span>.
          </span>
        </p>
      </Card>

      {/* Department Filter */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-zinc-950">Participating Departments</h3>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedDept('ALL')}
            className={cx(
              'rounded-full border px-3 py-1 text-xs font-medium transition',
              selectedDept === 'ALL'
                ? 'border-emerald-700 bg-emerald-700 text-white'
                : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100'
            )}
          >
            All Schemes ({links.length})
          </button>
          {departments.map((d) => {
            const count = links.filter((l) => l.dept_id === d.dept_id).length;
            return (
              <button
                key={d.dept_id}
                type="button"
                onClick={() => setSelectedDept(d.dept_id)}
                className={cx(
                  'rounded-full border px-3 py-1 text-xs font-medium transition',
                  selectedDept === d.dept_id
                    ? 'border-emerald-700 bg-emerald-700 text-white'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100'
                )}
              >
                {d.short_name} {count > 0 ? `(${count})` : ''}
              </button>
            );
          })}
        </div>
      </div>

      {/* Individual Scheme Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {filteredLinks.length === 0 ? (
          <Card className="col-span-full p-8 text-center text-sm text-zinc-600">
            No indexed schemes linked to this department yet. Check official portal{' '}
            <a
              href={validateOfficialUrl(portal?.official_url) || 'https://mahadbt2.maharashtra.gov.in/'}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-emerald-700 underline"
            >
              mahadbt2.maharashtra.gov.in
            </a>
            .
          </Card>
        ) : (
          filteredLinks.map((item) => {
            const s = item.schemes;
            const dept = departments.find((d) => d.dept_id === item.dept_id);
            if (!s) return null;
            return (
              <Card key={item.scheme_id} interactive className="flex flex-col p-5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="brand">{dept?.short_name || 'Maharashtra'}</Badge>
                  <Badge tone="neutral">AY {item.academic_year}</Badge>
                </div>
                <h3 className="mt-3 text-base font-semibold text-zinc-950">{s.name}</h3>
                <p className="mt-1.5 line-clamp-2 flex-1 text-xs leading-relaxed text-zinc-600">
                  {s.benefit_summary || s.purpose || 'Open scheme details to review eligibility and official document checklist.'}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Eligibility &amp; Checklist
                  </span>
                  <Link
                    to={`/schemes/${encodeURIComponent(s.scheme_id)}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-950 hover:text-emerald-700"
                  >
                    Open Scheme <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
