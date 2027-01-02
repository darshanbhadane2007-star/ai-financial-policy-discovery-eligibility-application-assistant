import { useEffect, useState } from 'react';
import { ExternalLink, FileText, FolderLock, Trash2, UploadCloud } from 'lucide-react';
import { useAuth } from '../lib/context/AuthContext';
import { isRealSupabaseUser } from '../lib/settingsApi';
import {
  VAULT_CATEGORIES,
  deleteVaultDocument,
  fetchVaultDocuments,
  getVaultSignedUrl,
  toggleVaultConsent,
  uploadVaultDocument,
  type VaultDocument,
} from '../lib/saasApi';
import { PageHeader } from '../components/layout/AppShell';
import { Skeleton } from '../components/ui';

export function DocumentVault() {
  const { user } = useAuth();
  const isAuthed = isRealSupabaseUser(user);
  const [docs, setDocs] = useState<VaultDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState(VAULT_CATEGORIES[0]);
  const [consent, setConsent] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!isAuthed) {
      setLoading(false);
      return;
    }
    fetchVaultDocuments(user)
      .then((rows) => { if (active) setDocs(rows); })
      .catch((e) => { if (active) setError((e as Error).message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user, isAuthed]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user || !isAuthed) return;
    setUploading(true);
    setError(null);
    try {
      const created = await uploadVaultDocument(user, file, category, consent);
      setDocs((prev) => [created, ...prev]);
    } catch (err) {
      setError((err as Error).message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handlePreview = async (doc: VaultDocument) => {
    setError(null);
    try {
      const url = await getVaultSignedUrl(doc.storage_path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError((err as Error).message || 'Could not create signed preview URL.');
    }
  };

  const handleConsent = async (doc: VaultDocument) => {
    if (!user) return;
    setError(null);
    try {
      await toggleVaultConsent(user, doc.id, !doc.consent_reuse);
      setDocs((prev) => prev.map((d) => (d.id === doc.id ? { ...d, consent_reuse: !d.consent_reuse } : d)));
    } catch (err) {
      setError((err as Error).message || 'Could not update document consent.');
    }
  };

  const handleDelete = async (doc: VaultDocument) => {
    if (!user) return;
    setError(null);
    try {
      await deleteVaultDocument(user, doc);
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
    } catch (err) {
      setError((err as Error).message || 'Could not delete document.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Document Vault"
        subtitle="Private, user-scoped document storage using signed URLs only. Uploaded copies are never public and are not officially government-verified."
        breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Document Vault' }]}
      />

      {!isAuthed ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-50 p-6 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          Sign in with a verified Supabase account (email or Google) to upload and access private encrypted vault documents.
        </div>
      ) : (
        <>
          <div className="rounded-xl border border-border/70 bg-card p-5 shadow-[var(--shadow-card)]">
            <div className="grid gap-4 md:grid-cols-3 md:items-end">
              <div>
                <label htmlFor="v-cat" className="text-xs font-medium text-foreground">Document category</label>
                <select id="v-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-border/70 bg-background px-3 text-xs text-foreground">
                  {VAULT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs text-foreground">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="h-4 w-4 accent-emerald-700" />
                <span>Allow reuse across my future assessments</span>
              </label>
              <label className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-xs font-medium text-white hover:bg-emerald-800 focus-within:ring-2 focus-within:ring-emerald-600 focus-within:ring-offset-2">
                <UploadCloud className="h-4 w-4" />
                <span>{uploading ? 'Uploading…' : 'Upload PDF / Image (max 10 MB)'}</span>
                <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={handleUpload} disabled={uploading} className="sr-only" />
              </label>
            </div>
            <p className="mt-3 text-[11px] text-muted-foreground">
              Stored privately in bucket <span className="font-mono">document-vault/&lt;your-id&gt;/</span> with row-level access control and 2-minute signed preview links.
            </p>
          </div>

          {error && <div className="rounded-lg border border-red-500/30 bg-red-50 p-3 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</div>}

          {loading ? (
            <Skeleton className="h-40 w-full" />
          ) : docs.length === 0 ? (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-border bg-card py-14 text-center">
              <FolderLock className="h-7 w-7 text-muted-foreground" />
              <p className="mt-2 text-sm font-medium text-foreground">Your vault is empty</p>
              <p className="mt-1 text-xs text-muted-foreground">Upload identity, income, or education certificates to keep them organized privately.</p>
            </div>
          ) : (
            <div className="divide-y divide-border/50 rounded-xl border border-border/70 bg-card shadow-[var(--shadow-card)]">
              {docs.map((doc) => (
                <div key={doc.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                      <FileText className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{doc.file_name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {doc.category} · {(doc.size_bytes / 1024).toFixed(0)} KB · Uploaded {new Date(doc.created_at).toLocaleDateString('en-IN')} · User copy (unverified)
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <input type="checkbox" checked={doc.consent_reuse} onChange={() => handleConsent(doc)} className="h-3.5 w-3.5 accent-emerald-700" />
                      Reuse consent
                    </label>
                    <button type="button" onClick={() => handlePreview(doc)} className="inline-flex items-center gap-1 rounded-md border border-border/70 px-2.5 py-1.5 text-[11px] font-medium text-foreground hover:bg-secondary">
                      Preview <ExternalLink className="h-3 w-3" />
                    </button>
                    <button type="button" onClick={() => handleDelete(doc)} aria-label="Delete document" className="rounded-md p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
