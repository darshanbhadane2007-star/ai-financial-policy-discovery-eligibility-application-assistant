import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../components/layout/AppShell';
import { Badge, Button, Card, Icon, Skeleton, useToast } from '../components/ui';
import {
  PaymentApiError,
  formatPaiseToInr,
  getAdminPaymentsOverview,
  initiateAdminRefund,
  type ExtendedAdminPaymentSummary,
} from '../lib/paymentApi';
import { AdminPricingPanel } from '../components/payment/AdminPricingPanel';
import type { PaymentRecord, PaymentStatus, RefundRecord } from '../lib/types';

export function AdminPaymentsPage() {
  const pushToast = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isForbidden, setIsForbidden] = useState(false);
  const [summary, setSummary] = useState<ExtendedAdminPaymentSummary | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'collections' | 'pricing'>('collections');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [refundTarget, setRefundTarget] = useState<PaymentRecord | null>(null);
  const [refundAmountRupees, setRefundAmountRupees] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [submittingRefund, setSubmittingRefund] = useState(false);

  const load = (from = dateFrom, to = dateTo) => {
    setLoading(true);
    setError(null);
    setIsForbidden(false);
    getAdminPaymentsOverview({ from: from || undefined, to: to || undefined })
      .then((res) => {
        setSummary(res.summary);
        setPayments(res.payments);
        setRefunds(res.refunds);
      })
      .catch((err) => {
        if (err instanceof PaymentApiError && err.status === 403) {
          setIsForbidden(true);
        }
        setError(err instanceof Error ? err.message : 'Unable to load payment administration data.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (!q) return true;
      return [p.id, p.razorpayOrderId, p.razorpayPaymentId || '', p.userId, p.serviceId || '']
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [payments, query, statusFilter]);

  const openRefund = (p: PaymentRecord) => {
    const remainingPaise = Math.max(0, p.amountPaise - (p.refundedAmountPaise || 0));
    setRefundTarget(p);
    setRefundAmountRupees((remainingPaise / 100).toFixed(2));
    setRefundReason('Customer requested refund');
  };

  const handleConfirmRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    const parsedRupees = Number(refundAmountRupees);
    const amountPaise = Math.round(parsedRupees * 100);
    const remainingPaise = refundTarget.amountPaise - (refundTarget.refundedAmountPaise || 0);
    if (!Number.isFinite(parsedRupees) || amountPaise <= 0 || amountPaise > remainingPaise) {
      pushToast({
        msg: `Enter a valid amount up to ${formatPaiseToInr(remainingPaise)}.`,
        tone: 'error',
      });
      return;
    }

    setSubmittingRefund(true);
    try {
      await initiateAdminRefund(refundTarget.id, {
        amountPaise,
        reason: refundReason.trim() || 'Admin initiated refund',
      });
      pushToast({ msg: 'Refund submitted to Razorpay.', tone: 'success' });
      setRefundTarget(null);
      load();
    } catch (err) {
      pushToast({
        msg: err instanceof Error ? err.message : 'Refund failed.',
        tone: 'error',
      });
    } finally {
      setSubmittingRefund(false);
    }
  };

  const statusTone = (status: PaymentStatus): 'pass' | 'fail' | 'review' | 'neutral' => {
    if (status === 'CAPTURED') return 'pass';
    if (status === 'FAILED') return 'fail';
    if (status === 'AUTHORIZED' || status === 'PENDING' || status === 'REFUND_PENDING') return 'review';
    return 'neutral';
  };

  return (
    <div className="fp-fade-in space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Payments Administration"
          subtitle="Monitor Razorpay Standard Checkout transactions, statuses, and issue authorized refunds."
          breadcrumbs={[
            { label: 'Dashboard', to: '/dashboard' },
            { label: 'Admin Payments' },
          ]}
        />
        <Button variant="secondary" size="sm" onClick={() => load()} disabled={loading}>
          Refresh
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-line pb-2" role="tablist" aria-label="Payment administration sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'collections'}
          onClick={() => setActiveTab('collections')}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
            activeTab === 'collections' ? 'bg-brand text-white' : 'text-muted hover:bg-surface-sunken hover:text-ink'
          }`}
        >
          Collections &amp; Refunds
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'pricing'}
          onClick={() => setActiveTab('pricing')}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
            activeTab === 'pricing' ? 'bg-brand text-white' : 'text-muted hover:bg-surface-sunken hover:text-ink'
          }`}
        >
          Pricing &amp; Coupons
        </button>
      </div>

      {activeTab === 'pricing' ? (
        <AdminPricingPanel />
      ) : loading ? (
        <div className="space-y-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-64" />
        </div>
      ) : isForbidden ? (
        <Card className="p-8 text-center">
          <Icon name="shield" size={28} className="mx-auto mb-3 text-fail" />
          <h2 className="text-base font-bold text-ink">Administrator Access Required</h2>
          <p className="mt-1 text-sm text-muted">
            Your account does not have permission to view payment administration or issue refunds.
          </p>
        </Card>
      ) : error ? (
        <Card className="border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-950">
          {error}
        </Card>
      ) : (
        <>
          {summary && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="p-4">
                <p className="text-xs font-medium text-muted">Total Transactions</p>
                <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-ink">{summary.totalTransactions}</p>
                <p className="mt-1 text-[11px] text-muted">
                  Captured: {summary.capturedCount} · Failed: {summary.failedCount} · Pending: {summary.pendingCount}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-medium text-muted">Gross Captured</p>
                <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-brand">
                  {formatPaiseToInr(summary.grossCapturedPaise)}
                </p>
                <p className="mt-1 text-[11px] text-muted">INR service fees</p>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-medium text-muted">Total Refunded</p>
                <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-fail">
                  {formatPaiseToInr(summary.totalRefundedPaise)}
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  Full: {summary.refundedCount} · Partial: {summary.partiallyRefundedCount}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-medium text-muted">Net Collected</p>
                <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-ink">
                  {formatPaiseToInr(summary.netCollectedPaise)}
                </p>
                <p className="mt-1 text-[11px] text-muted">Captured minus refunded</p>
              </Card>
            </div>
          )}

          {summary?.revenueByService && summary.revenueByService.length > 0 && (
            <Card className="p-4">
              <h2 className="mb-3 text-sm font-semibold text-ink">Revenue by Service (Gross vs. Refunded — Pending Excluded)</h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-xs">
                  <thead className="border-b border-line text-[11px] uppercase tracking-wider text-muted">
                    <tr>
                      <th className="py-1.5 pr-3">Service ID</th>
                      <th className="py-1.5 pr-3">Paid Orders</th>
                      <th className="py-1.5 pr-3">Gross Collected</th>
                      <th className="py-1.5 pr-3">Refunded</th>
                      <th className="py-1.5 text-right">Net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {summary.revenueByService.map((row) => (
                      <tr key={row.serviceId}>
                        <td className="py-2 pr-3 font-mono text-ink">{row.serviceId}</td>
                        <td className="py-2 pr-3 tabular-nums">{row.paidOrders}</td>
                        <td className="py-2 pr-3 font-mono tabular-nums">{formatPaiseToInr(row.grossPaise)}</td>
                        <td className="py-2 pr-3 font-mono tabular-nums text-fail">{formatPaiseToInr(row.refundedPaise)}</td>
                        <td className="py-2 text-right font-mono tabular-nums font-semibold text-brand">{formatPaiseToInr(Math.max(0, row.grossPaise - row.refundedPaise))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <Card className="p-4 space-y-4">
            <div className="flex flex-wrap gap-3">
              <input
                type="date"
                aria-label="Filter from date"
                value={dateFrom}
                onChange={(e) => { setDateFrom(e.target.value); load(e.target.value, dateTo); }}
                className="rounded-[6px] border border-line bg-canvas px-3 py-2 text-xs text-ink"
              />
              <input
                type="date"
                aria-label="Filter to date"
                value={dateTo}
                onChange={(e) => { setDateTo(e.target.value); load(dateFrom, e.target.value); }}
                className="rounded-[6px] border border-line bg-canvas px-3 py-2 text-xs text-ink"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search order ID, payment ID, user ID…"
                aria-label="Search transactions"
                className="min-w-[220px] flex-1 rounded-[6px] border border-line bg-canvas px-3 py-2 text-sm text-ink"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
                className="rounded-[6px] border border-line bg-canvas px-3 py-2 text-sm text-ink"
              >
                <option value="ALL">All Statuses</option>
                <option value="CAPTURED">CAPTURED</option>
                <option value="AUTHORIZED">AUTHORIZED</option>
                <option value="CREATED">CREATED</option>
                <option value="PENDING">PENDING</option>
                <option value="FAILED">FAILED</option>
                <option value="REFUND_PENDING">REFUND_PENDING</option>
                <option value="PARTIALLY_REFUNDED">PARTIALLY_REFUNDED</option>
                <option value="REFUNDED">REFUNDED</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="pb-2 pr-3 font-semibold">Order / Payment</th>
                    <th className="pb-2 pr-3 font-semibold">User</th>
                    <th className="pb-2 pr-3 font-semibold">Amount</th>
                    <th className="pb-2 pr-3 font-semibold">Status</th>
                    <th className="pb-2 pr-3 font-semibold">Created</th>
                    <th className="pb-2 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-muted">
                        No transactions match this filter.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((p) => {
                      const canRefund =
                        (p.status === 'CAPTURED' || p.status === 'PARTIALLY_REFUNDED') &&
                        Boolean(p.razorpayPaymentId);
                      return (
                        <tr key={p.id}>
                          <td className="py-3 pr-3 font-mono">
                            <div className="text-ink">{p.razorpayOrderId}</div>
                            <div className="text-[11px] text-muted">{p.razorpayPaymentId || '—'}</div>
                          </td>
                          <td className="py-3 pr-3 font-mono text-muted">{p.userId}</td>
                          <td className="py-3 pr-3 font-mono font-semibold text-ink">
                            {formatPaiseToInr(p.amountPaise)}
                            {p.refundedAmountPaise > 0 && (
                              <div className="text-[11px] font-normal text-fail">
                                -{formatPaiseToInr(p.refundedAmountPaise)} refunded
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-3">
                            <Badge tone={statusTone(p.status)}>{p.status}</Badge>
                          </td>
                          <td className="py-3 pr-3 text-muted">
                            {new Date(p.createdAt).toLocaleString()}
                          </td>
                          <td className="py-3 text-right">
                            {canRefund ? (
                              <Button variant="secondary" size="sm" onClick={() => openRefund(p)}>
                                Refund
                              </Button>
                            ) : (
                              <span className="text-faint">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {refunds.length > 0 && (
            <Card className="p-4">
              <h3 className="mb-3 text-sm font-semibold text-ink">Recent Refunds</h3>
              <ul className="space-y-2 text-xs">
                {refunds.slice(0, 20).map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2 last:border-b-0">
                    <div>
                      <span className="font-mono text-ink">{r.razorpayRefundId || r.id}</span>
                      <span className="ml-2 text-muted">Payment: {r.paymentId}</span>
                      {r.reason && <span className="ml-2 text-muted">· {r.reason}</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-ink">{formatPaiseToInr(r.amountPaise)}</span>
                      <Badge tone={r.status === 'PROCESSED' ? 'pass' : r.status === 'FAILED' ? 'fail' : 'review'}>
                        {r.status}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      {refundTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="refund-modal-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !submittingRefund) setRefundTarget(null);
          }}
        >
          <Card className="w-full max-w-md border border-line bg-surface p-6 shadow-2xl">
            <h3 id="refund-modal-title" className="text-base font-bold text-ink">Issue Razorpay Refund</h3>
            <p className="mt-1 font-mono text-xs text-muted">{refundTarget.razorpayPaymentId}</p>
            <form onSubmit={handleConfirmRefund} className="mt-4 space-y-3">
              <div>
                <label htmlFor="refund-amount" className="mb-1 block text-xs font-semibold text-ink-700">
                  Refund Amount (INR) — max {formatPaiseToInr(refundTarget.amountPaise - (refundTarget.refundedAmountPaise || 0))}
                </label>
                <input
                  id="refund-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={refundAmountRupees}
                  onChange={(e) => setRefundAmountRupees(e.target.value)}
                  className="w-full rounded-[6px] border border-line bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label htmlFor="refund-reason" className="mb-1 block text-xs font-semibold text-ink-700">
                  Reason
                </label>
                <input
                  id="refund-reason"
                  type="text"
                  maxLength={240}
                  required
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  className="w-full rounded-[6px] border border-line bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setRefundTarget(null)}
                  disabled={submittingRefund}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={submittingRefund}>
                  {submittingRefund ? 'Submitting…' : 'Confirm Refund'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
