import { useEffect, useState } from 'react';
import { ExternalLink, Trash2 } from 'lucide-react';
import { Link } from '../lib/router';
import {
  clearCompareIds,
  fetchSchemesByIds,
  getSchemeStates,
  loadCompareIds,
  toggleCompareId,
  validateOfficialUrl,
  type CatalogScheme,
} from '../lib/saasApi';
import { PageHeader } from '../components/layout/AppShell';
import { Skeleton } from '../components/ui';

export function SchemeCompare() {
  const [ids, setIds] = useState<string[]>(loadCompareIds);
  const [schemes, setSchemes] = useState<CatalogScheme[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const onChange = () => setIds(loadCompareIds());
    window.addEventListener('schemeguide_compare_change', onChange);
    return () => window.removeEventListener('schemeguide_compare_change', onChange);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchSchemesByIds(ids)
      .then((rows) => { if (active) setSchemes(rows); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [ids]);

  const rows: Array<{ label: string; render: (s: CatalogScheme) => string }> = [
    { label: 'Ministry / Authority', render: (s) => s.ministry || 'Not stated in source' },
    { label: 'Category', render: (s) => s.category || 'Not stated' },
    { label: 'Applicable states', render: (s) => { const st = getSchemeStates(s.criteria); return st.length ? st.join(', ') : 'All India (National)'; } },
    { label: 'Benefits', render: (s) => s.benefit_summary || s.purpose || 'See official portal' },
    { label: 'Age limits', render: (s) => {
      const min = s.criteria?.min_age;
      const max = s.criteria?.max_age;
      if (min === undefined && max === undefined) return 'Not specified';
      return `${min ?? 'Any'} – ${max ?? 'Any'} years`;
    }},
    { label: 'Income ceiling', render: (s) => {
      const max = s.criteria?.max_annual_income;
      return typeof max === 'number' ? `₹${max.toLocaleString('en-IN')} / year` : 'Not specified';
    }},
    { label: 'Required documents', render: (s) => s.required_documents_text || 'See Application Guide / official portal' },
    { label: 'Application method', render: (s) => s.application_steps_text || 'Official portal submission' },
    { label: 'Last verified', render: (s) => s.last_verified || 'Not stated' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compare Schemes"
        subtitle="Compare up to three government schemes side by side using verified criteria, benefits, and documentation."
        breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Compare Schemes' }]}
        actions={
          schemes.length > 0 ? (
            <button
              type="button"
              onClick={clearCompareIds}
              className="rounded-lg border border-border/70 bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary"
            >
              Clear comparison
            </button>
          ) : undefined
        }
      />

      {loading ? (
        <Skeleton className="h-72 w-full" />
      ) : schemes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card py-16 text-center">
          <p className="text-sm font-medium text-foreground">No schemes selected for comparison.</p>
          <p className="mt-1 text-xs text-muted-foreground">Select up to 3 schemes from Scheme Discovery or Eligibility Assessment.</p>
          <Link to="/discover" className="mt-4 inline-flex rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800">
            Browse schemes
          </Link>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-[var(--shadow-card)]">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border/70 bg-secondary/40">
                <th className="w-44 p-4 font-semibold text-muted-foreground">Criteria</th>
                {schemes.map((s) => (
                  <th key={s.scheme_id} className="p-4 align-top">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground">{s.name}</span>
                      <button
                        type="button"
                        onClick={() => toggleCompareId(s.scheme_id)}
                        aria-label={`Remove ${s.name}`}
                        className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {rows.map((r) => (
                <tr key={r.label}>
                  <td className="bg-secondary/20 p-4 font-medium text-muted-foreground">{r.label}</td>
                  {schemes.map((s) => (
                    <td key={s.scheme_id} className="whitespace-pre-line p-4 align-top text-foreground">
                      {r.render(s)}
                    </td>
                  ))}
                </tr>
              ))}
              <tr>
                <td className="bg-secondary/20 p-4 font-medium text-muted-foreground">Official portal</td>
                {schemes.map((s) => {
                  const safeUrl = validateOfficialUrl(s.application_url);
                  return (
                    <td key={s.scheme_id} className="p-4">
                      {safeUrl ? (
                        <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-300">
                          Visit portal <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="text-muted-foreground">Not stated</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
