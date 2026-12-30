import { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  Download,
  ExternalLink,
  FileText,
  LifeBuoy,
  Lock,
  QrCode,
  Receipt,
  Search,
  Shield,
  X,
} from 'lucide-react';
import { Badge, Button, Card, Skeleton } from '../ui';
import { ServicePaymentModal } from '../payment/ServicePaymentModal';
import { formatPaiseToInr, getPaymentHistory } from '../../lib/paymentApi';
import {
  createSupportTicket,
  exportUserDataJson,
  fetchSupportTickets,
  validateUpiVpa,
  type SupportTicketRecord,
  type TicketType,
  type UserPreferencesRecord,
} from '../../lib/settingsApi';
import type { CustomerApplication, PaymentRecord, ServiceQuote } from '../../lib/types';

const INPUT_CLS =
  'w-full rounded-[6px] border border-line/60 bg-canvas px-3 py-2 text-sm text-ink placeholder:text-faint transition focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20';

function PolicyModal({
  doc,
  onClose,
}: {
  doc: 'privacy' | 'terms' | null;
  onClose: () => void;
}) {
  if (!doc) return null;
  const isPrivacy = doc === 'privacy';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
      <Card className="max-h-[82vh] w-full max-w-xl overflow-y-auto border border-line bg-canvas p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-line/30 pb-3">
          <h3 className="font-display text-base font-semibold text-ink">
            {isPrivacy ? 'Privacy Policy — SchemeGuide' : 'Terms & Conditions — SchemeGuide'}
          </h3>
          <button type="button" onClick={onClose} aria-label="Close document" className="rounded p-1 text-muted hover:bg-surface-sunken">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-4 space-y-3 text-sm leading-relaxed text-ink-700">
          {isPrivacy ? (
            <>
              <p><strong>Independent Assistance Platform:</strong> SchemeGuide is not a government portal or benefit-granting authority. Final applications are submitted through official government portals.</p>
              <p><strong>Data We Store:</strong> Account profile fields, notification and accessibility preferences, support requests, and payment records tied to your authenticated user ID with strict PostgreSQL Row Level Security.</p>
              <p><strong>Uploaded Documents:</strong> Files selected during eligibility assessments are used only to extract facts for deterministic rule matching and are never sold or shared with third-party advertisers.</p>
              <p><strong>Your Controls:</strong> Export your account data as JSON anytime or delete your profile, preferences, and support history from Settings.</p>
            </>
          ) : (
            <>
              <p><strong>Service Scope:</strong> SchemeGuide provides government scheme discovery, deterministic eligibility evaluation, document checklists, and optional application preparation assistance.</p>
              <p><strong>Service-Based Fees Only:</strong> SchemeGuide does not offer monthly subscriptions or membership tiers. Any fee applies strictly to a specific application assistance request you approve before payment.</p>
              <p><strong>No Approval Guarantee:</strong> Eligibility results reflect indexed scheme rules and your provided facts. Final approval and benefit disbursement are determined solely by the relevant government department.</p>
            </>
          )}
        </div>
        <div className="mt-5 flex justify-end">
          <Button onClick={onClose}>Close</Button>
        </div>
      </Card>
    </div>
  );
}

// ─── E. Privacy & Data Management ──────────────────────────────────────────
export function PrivacyPanel({
  user,
  onToast,
  onOpenSecurity,
}: {
  user: User;
  onToast: (msg: string, tone?: 'pass' | 'fail') => void;
  onOpenSecurity: () => void;
}) {
  const [exporting, setExporting] = useState(false);
  const [modalDoc, setModalDoc] = useState<'privacy' | 'terms' | null>(null);

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportUserDataJson(user);
      onToast('Account data exported as JSON.', 'pass');
    } catch (err) {
      onToast((err as Error).message || 'Could not export account data.', 'fail');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-ink">Privacy &amp; Data Management</h2>
        <p className="mt-1 text-sm text-muted">Review how your personal details and uploaded documents are handled, or export your data.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-[8px] border border-line/40 bg-surface p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Shield className="h-4 w-4 text-brand" aria-hidden="true" /> Personal Data Usage
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Profile and preference records are protected by Supabase PostgreSQL Row Level Security, ensuring only your account can read or update them.
          </p>
        </div>

        <div className="rounded-[8px] border border-line/40 bg-surface p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Lock className="h-4 w-4 text-brand" aria-hidden="true" /> Uploaded Documents
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Assessment documents are used solely to verify eligibility facts against structured rules. Sensitive document contents are never exposed in public logs or API responses.
          </p>
        </div>
      </div>

      <div className="rounded-[8px] border border-line/40 bg-surface p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-ink">Export Your Account Data</h3>
        <p className="mt-1 text-xs text-muted">
          Download a portable JSON copy of your account profile, preferences, support tickets, and linked service payment records.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={handleExport} disabled={exporting}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> {exporting ? 'Preparing export…' : 'Export data (JSON)'}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setModalDoc('privacy')}>
            <FileText className="h-3.5 w-3.5" aria-hidden="true" /> Privacy Policy
          </Button>
          <Button variant="secondary" size="sm" onClick={onOpenSecurity}>
            Manage account deletion
          </Button>
        </div>
      </div>

      <PolicyModal doc={modalDoc} onClose={() => setModalDoc(null)} />
    </div>
  );
}

// ─── F. Payment & Billing Preferences (YouPI / UPI Service Fees Only) ─────
export function BillingPanel({
  prefs,
  onSaveUpiVpa,
  onToast,
}: {
  prefs: UserPreferencesRecord;
  onSaveUpiVpa: (vpa: string) => Promise<void>;
  onToast: (msg: string, tone?: 'pass' | 'fail') => void;
}) {
  const [loading, setLoading] = useState(true);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [applications, setApplications] = useState<CustomerApplication[]>([]);
  const [quotes, setQuotes] = useState<ServiceQuote[]>([]);
  const [upiDraft, setUpiDraft] = useState(prefs.preferredUpiVpa || '');
  const [upiError, setUpiError] = useState<string | null>(null);
  const [savingVpa, setSavingVpa] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);

  useEffect(() => {
    setUpiDraft(prefs.preferredUpiVpa || '');
  }, [prefs.preferredUpiVpa]);

  const loadHistory = () => {
    setLoading(true);
    return getPaymentHistory()
      .then((res) => {
        setPayments(res.payments);
        setApplications(res.applications);
        setQuotes(res.quotes);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleSaveVpa = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateUpiVpa(upiDraft);
    setUpiError(err);
    if (err) return;
    setSavingVpa(true);
    try {
      await onSaveUpiVpa(upiDraft.trim());
    } finally {
      setSavingVpa(false);
    }
  };

  const downloadReceipt = (p: PaymentRecord) => {
    const app = applications.find((a) => a.id === p.applicationId);
    const quote = quotes.find((q) => q.id === p.quoteId);
    const lines = [
      'SchemeGuide — YouPI (UPI) Service Fee Receipt',
      '=============================================',
      `Payment ID:       ${p.id}`,
      `Order Reference:  ${p.razorpayOrderId || p.id}`,
      `YouPI Payment ID: ${p.youpiPaymentId || p.razorpayPaymentId || 'Pending'}`,
      `UPI UTR:          ${p.utr || 'Pending'}`,
      `Payment Gateway:  YouPI (UPI)`,
      `Scheme ID:        ${app?.schemeId || 'N/A'}`,
      `Status:           ${p.status}`,
      `Amount Paid:      ${formatPaiseToInr(p.amountPaise)}`,
      `Paid At:          ${p.capturedAt ? new Date(p.capturedAt).toLocaleString() : 'Pending'}`,
      '',
      ...(quote?.items.map((it) => `- ${it.description}: ${formatPaiseToInr(it.amountPaise)}`) || []),
      '',
      'Note: Service fee paid to SchemeGuide via YouPI (UPI) for application assistance.',
      'Government scheme approval is decided solely by the official authority.',
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `schemeguide-youpi-receipt-${p.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-ink">Payment &amp; Billing (YouPI / UPI)</h2>
        <p className="mt-1 text-sm text-muted">
          SchemeGuide uses a transparent <strong>per-application service fee</strong> model powered by <strong>YouPI (UPI)</strong> — no subscriptions, memberships, or recurring charges.
        </p>
      </div>

      {/* YouPI Gateway Preferences Card */}
      <form onSubmit={handleSaveVpa} className="space-y-4 rounded-[8px] border border-brand/30 bg-brand-050/40 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-brand" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-ink">YouPI (UPI) Payment Gateway</h3>
          </div>
          <Badge tone="pass">Active · UPI Only</Badge>
        </div>
        <p className="text-xs leading-relaxed text-ink-700">
          Payments use instant UPI intent on mobile, QR code on desktop, and server-side UTR verification. Scheme discovery, eligibility checks, and checklists are always free.
        </p>

        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="space-y-1">
            <label htmlFor="billing-upi-vpa" className="block text-xs font-semibold text-ink-700">
              Preferred UPI ID (VPA)
            </label>
            <input
              id="billing-upi-vpa"
              type="text"
              value={upiDraft}
              onChange={(e) => {
                setUpiDraft(e.target.value);
                if (upiError) setUpiError(null);
              }}
              placeholder="yourname@okaxis or 9876543210@ybl"
              className={INPUT_CLS}
            />
            {upiError && <p className="text-xs text-fail">{upiError}</p>}
          </div>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={savingVpa || upiDraft.trim() === (prefs.preferredUpiVpa || '')}>
              {savingVpa ? 'Saving…' : 'Save UPI ID'}
            </Button>
            {prefs.preferredUpiVpa && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={savingVpa}
                onClick={async () => {
                  setSavingVpa(true);
                  try {
                    setUpiDraft('');
                    await onSaveUpiVpa('');
                  } finally {
                    setSavingVpa(false);
                  }
                }}
              >
                Remove
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-brand/20 pt-3">
          <p className="text-[11px] text-muted">Need paid filing or verification assistance for a scheme?</p>
          <Button type="button" variant="secondary" size="sm" onClick={() => setShowCheckout(true)}>
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" /> Pay via YouPI (UPI)
          </Button>
        </div>
      </form>

      {/* Transaction history */}
      <div>
        <h3 className="mb-3 text-sm font-semibold text-ink">Service Payment History</h3>
        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : payments.length === 0 ? (
          <div className="rounded-[8px] border border-line/40 bg-surface p-8 text-center">
            <Receipt className="mx-auto h-8 w-8 text-faint" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-ink">No YouPI payments yet</p>
            <p className="mt-1 text-xs text-muted">When you approve an application assistance quote and pay via YouPI (UPI), transaction references and receipts will appear here.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {payments.map((p) => {
              const app = applications.find((a) => a.id === p.applicationId);
              return (
                <div key={p.id} className="rounded-[8px] border border-line/40 bg-surface p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-ink">{app?.schemeId || 'Application Assistance'}</span>
                        <Badge tone={p.status === 'CAPTURED' ? 'pass' : p.status === 'FAILED' ? 'fail' : 'neutral'}>
                          {p.status}
                        </Badge>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-muted">
                        Order: {p.razorpayOrderId || p.id} · YouPI Ref: {p.youpiPaymentId || p.razorpayPaymentId || 'Pending'}
                        {p.utr ? ` · UTR: ${p.utr}` : ''}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        Via YouPI (UPI) · {p.capturedAt ? new Date(p.capturedAt).toLocaleString() : 'Awaiting confirmation'}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-sm font-bold text-ink">{formatPaiseToInr(p.amountPaise)}</span>
                      <Button variant="secondary" size="sm" onClick={() => downloadReceipt(p)}>
                        <Download className="h-3.5 w-3.5" aria-hidden="true" /> Receipt
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showCheckout && (
        <ServicePaymentModal
          schemeId="application-assistance"
          schemeName="General Scheme Application Assistance"
          onClose={() => setShowCheckout(false)}
          onSuccess={(receipt) => {
            onToast(`YouPI payment confirmed (${receipt.paymentId}).`, 'pass');
            setShowCheckout(false);
            loadHistory();
          }}
        />
      )}
    </div>
  );
}

// ─── G. Help & Support ─────────────────────────────────────────────────────
const FAQS = [
  {
    q: 'Is SchemeGuide an official government website?',
    a: 'No. SchemeGuide is an independent discovery and eligibility-guidance assistant. Official approvals and disbursements happen only on government portals.',
  },
  {
    q: 'How are eligibility decisions calculated?',
    a: 'SchemeGuide evaluates your applicant facts against structured scheme-specific rules and highlights verified, failed, and missing conditions.',
  },
  {
    q: 'Are there any monthly subscription plans?',
    a: 'No. Discovery and eligibility checks are free. Optional fees apply strictly per application assistance request that you approve beforehand.',
  },
  {
    q: 'How do I download a payment receipt?',
    a: 'Open Payments & Billing in Settings or visit the Payments page from the sidebar, then click Receipt beside any recorded transaction.',
  },
];

export function SupportPanel({
  user,
  onToast,
}: {
  user: User;
  onToast: (msg: string, tone?: 'pass' | 'fail') => void;
}) {
  const [faqQuery, setFaqQuery] = useState('');
  const [ticketType, setTicketType] = useState<TicketType>('support');
  const [category, setCategory] = useState('general');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(true);
  const [modalDoc, setModalDoc] = useState<'privacy' | 'terms' | null>(null);

  useEffect(() => {
    let mounted = true;
    fetchSupportTickets(user)
      .then((rows) => { if (mounted) setTickets(rows); })
      .catch(() => {})
      .finally(() => { if (mounted) setLoadingTickets(false); });
    return () => { mounted = false; };
  }, [user]);

  const filteredFaqs = FAQS.filter((f) =>
    `${f.q} ${f.a}`.toLowerCase().includes(faqQuery.trim().toLowerCase()),
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await createSupportTicket(user, { ticketType, category, subject, message });
      setTickets((prev) => [created, ...prev]);
      setSubject('');
      setMessage('');
      onToast('Request submitted successfully.', 'pass');
    } catch (err) {
      onToast((err as Error).message || 'Could not submit request.', 'fail');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-ink">Help &amp; Support</h2>
        <p className="mt-1 text-sm text-muted">Browse FAQs, read policies, or send a support request or bug report.</p>
      </div>

      {/* FAQs */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" aria-hidden="true" />
          <input
            type="text"
            value={faqQuery}
            onChange={(e) => setFaqQuery(e.target.value)}
            placeholder="Search help articles…"
            aria-label="Search help articles"
            className={`${INPUT_CLS} pl-9`}
          />
        </div>
        <div className="divide-y divide-line/20 rounded-[8px] border border-line/40 bg-surface px-4">
          {filteredFaqs.map((item) => (
            <details key={item.q} className="group py-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-ink">
                <span>{item.q}</span>
                <span className="font-mono text-brand transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mt-2 text-xs leading-relaxed text-muted">{item.a}</p>
            </details>
          ))}
        </div>
      </div>

      {/* Submit support / issue ticket */}
      <form onSubmit={handleSubmit} className="space-y-3 rounded-[8px] border border-line/40 bg-surface p-4 sm:p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <LifeBuoy className="h-4 w-4 text-brand" aria-hidden="true" /> Contact Support or Report an Issue
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <select aria-label="Request type" value={ticketType} onChange={(e) => setTicketType(e.target.value as TicketType)} className={INPUT_CLS}>
            <option value="support">Contact support</option>
            <option value="issue">Report an issue / bug</option>
          </select>
          <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className={INPUT_CLS}>
            <option value="general">General guidance</option>
            <option value="eligibility">Eligibility result question</option>
            <option value="documents">Document checklist</option>
            <option value="payment">Payment or receipt</option>
            <option value="account">Account &amp; security</option>
          </select>
        </div>
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Short summary (3–160 characters)"
          aria-label="Subject"
          required
          minLength={3}
          maxLength={160}
          className={INPUT_CLS}
        />
        <textarea
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Describe your question or issue in detail (10–4000 characters)…"
          aria-label="Message"
          required
          minLength={10}
          maxLength={4000}
          className={INPUT_CLS}
        />
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={submitting}>
            {submitting ? 'Submitting…' : 'Submit request'}
          </Button>
        </div>
      </form>

      {/* Submitted tickets */}
      <div>
        <h3 className="text-sm font-semibold text-ink">Your Submitted Requests</h3>
        {loadingTickets ? (
          <Skeleton className="mt-2 h-16 w-full" />
        ) : tickets.length === 0 ? (
          <p className="mt-2 text-xs text-muted">No support requests submitted yet.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {tickets.map((t) => (
              <li key={t.id} className="rounded-[8px] border border-line/30 bg-surface p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{t.subject}</span>
                  <Badge tone={t.status === 'resolved' ? 'pass' : 'neutral'}>{t.status.replace('_', ' ')}</Badge>
                </div>
                <p className="mt-1 text-muted">{t.message}</p>
                <p className="mt-1 font-mono text-[10px] text-faint">
                  {t.ticketType.toUpperCase()} · {t.category} · {new Date(t.createdAt).toLocaleString()}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Policies & official resources */}
      <div className="flex flex-wrap gap-2 border-t border-line/30 pt-4">
        <Button variant="secondary" size="sm" onClick={() => setModalDoc('privacy')}>Privacy Policy</Button>
        <Button variant="secondary" size="sm" onClick={() => setModalDoc('terms')}>Terms &amp; Conditions</Button>
        <a
          href="https://www.myscheme.gov.in/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-[6px] border border-line/60 px-3 py-1.5 text-xs font-semibold text-ink-700 hover:bg-surface-sunken"
        >
          Official myScheme Portal <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      <PolicyModal doc={modalDoc} onClose={() => setModalDoc(null)} />
    </div>
  );
}
