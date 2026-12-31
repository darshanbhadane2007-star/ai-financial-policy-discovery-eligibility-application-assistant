import { useEffect, useState } from 'react';
import { PageHeader } from '../components/layout/AppShell';
import { Badge, Button, Card, Icon, Skeleton } from '../components/ui';
import {
  formatPaiseToInr,
  getPaymentHistory,
  LEGAL_DISCLAIMER,
} from '../lib/paymentApi';
import { ServicePaymentModal } from '../components/payment/ServicePaymentModal';
import { Link } from '../lib/router';
import type {
  CustomerApplication,
  PaymentRecord,
  PaymentStatus,
  RefundRecord,
  ServiceQuote,
} from '../lib/types';

function badgeToneForStatus(status: PaymentStatus): 'pass' | 'fail' | 'review' | 'neutral' {
  if (status === 'CAPTURED') return 'pass';
  if (status === 'FAILED') return 'fail';
  if (status === 'AUTHORIZED' || status === 'PENDING' || status === 'REFUND_PENDING') return 'review';
  return 'neutral';
}

export function PaymentHistoryPage() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [applications, setApplications] = useState<CustomerApplication[]>([]);
  const [quotes, setQuotes] = useState<ServiceQuote[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [selectedPayment, setSelectedPayment] = useState<PaymentRecord | null>(null);
  const [retryTarget, setRetryTarget] = useState<{ schemeId: string; schemeName: string } | null>(null);

  const fetchHistory = () => {
    setLoading(true);
    setLoadError(null);
    return getPaymentHistory()
      .then((history) => {
        setPayments(history.payments);
        setApplications(history.applications);
        setQuotes(history.quotes);
        setRefunds(history.refunds || []);
      })
      .catch((err) => {
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to reach the payment server. Please try again later.'
        );
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  const downloadReceipt = (p: PaymentRecord) => {
    const app = applications.find((a) => a.id === p.applicationId);
    const quote = quotes.find((q) => q.id === p.quoteId);
    const lines = [
      'SchemeGuide — Service Fee Payment Receipt',
      '==========================================',
      `Receipt Number:      ${p.receiptNumber || p.id}`,
      `Internal Payment ID: ${p.id}`,
      `Razorpay Order ID:   ${p.razorpayOrderId}`,
      `Razorpay Payment ID: ${p.razorpayPaymentId || 'Pending'}`,
      `Payment Method:      ${p.paymentMethod || 'N/A'}`,
      `Mode:                ${(p.mode || 'test').toUpperCase()}`,
      `Scheme ID:           ${app?.schemeId || 'N/A'}`,
      `Status:              ${p.status}`,
      `Refund Status:       ${p.refundStatus} (${formatPaiseToInr(p.refundedAmountPaise || 0)})`,
      `Amount:              ${formatPaiseToInr(p.amountPaise)} ${p.currency}`,
      `Captured At:         ${p.capturedAt ? new Date(p.capturedAt).toLocaleString() : 'Pending'}`,
      '',
      ...(quote?.items.map((it) => `- ${it.description}: ${formatPaiseToInr(it.amountPaise)}`) || []),
      '',
      LEGAL_DISCLAIMER,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `schemeguide-receipt-${p.receiptNumber || p.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fp-fade-in space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Payment & Application History"
          subtitle="Track your SchemeGuide service fee payments processed via Razorpay Standard Checkout, refunds, and receipts."
          breadcrumbs={[
            { label: 'Dashboard', to: '/dashboard' },
            { label: 'Payments' },
          ]}
        />
        <Link to="/settings?tab=support">
          <Button variant="secondary" size="sm">
            Help &amp; Support
          </Button>
        </Link>
      </div>

      {loadError && (
        <Card className="border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-950">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{loadError}</span>
            <Button variant="secondary" size="sm" onClick={fetchHistory}>
              Retry
            </Button>
          </div>
        </Card>
      )}

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-20" />
          <Skeleton className="h-40" />
        </div>
      ) : payments.length === 0 ? (
        <Card className="p-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-surface-sunken">
            <Icon name="fileText" size={22} className="text-muted" />
          </div>
          <p className="text-base font-semibold text-ink">No service payments yet</p>
          <p className="mt-1 text-sm text-muted">
            When you purchase optional SchemeGuide application assistance via Razorpay, your orders,
            verification status, refunds, and receipts will appear here.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {payments.map((payment) => {
            const app = applications.find((a) => a.id === payment.applicationId);
            const quote = quotes.find((q) => q.id === payment.quoteId);
            const paymentRefunds = refunds.filter((r) => r.paymentId === payment.id);

            return (
              <Card key={payment.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-ink">
                        Application Assistance: {app?.schemeId || payment.serviceId || 'SchemeGuide Service'}
                      </h3>
                      <Badge tone={badgeToneForStatus(payment.status)}>{payment.status}</Badge>
                      {payment.mode === 'test' && (
                        <Badge tone="review">TEST</Badge>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-xs text-muted">
                      Order: {payment.razorpayOrderId}
                      {payment.razorpayPaymentId ? ` · Payment: ${payment.razorpayPaymentId}` : ''}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {payment.capturedAt
                        ? `Captured: ${new Date(payment.capturedAt).toLocaleString()}`
                        : `Created: ${new Date(payment.createdAt).toLocaleString()}`}
                      {payment.paymentMethod ? ` · Method: ${payment.paymentMethod.toUpperCase()}` : ''}
                    </p>
                    {payment.failureReason && (
                      <p className="mt-1 text-xs text-fail">{payment.failureReason}</p>
                    )}
                    {paymentRefunds.length > 0 && (
                      <p className="mt-1 text-xs text-muted">
                        Refunded: {formatPaiseToInr(payment.refundedAmountPaise || 0)} ({payment.refundStatus})
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="text-right">
                      <div className="font-mono tabular-nums text-base font-bold text-ink">
                        {formatPaiseToInr(payment.amountPaise)}
                      </div>
                      <div className="text-xs text-muted">Via Razorpay</div>
                    </div>

                    {(payment.status === 'FAILED' || payment.status === 'CREATED') && app && (
                      <Button
                        size="sm"
                        onClick={() =>
                          setRetryTarget({
                            schemeId: app.schemeId,
                            schemeName: app.serviceRequired || app.schemeId,
                          })
                        }
                      >
                        Retry
                      </Button>
                    )}

                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setSelectedPayment(payment)}
                    >
                      View Receipt
                    </Button>
                  </div>
                </div>

                {quote && quote.items.length > 0 && (
                  <div className="mt-4 border-t border-line pt-3">
                    <div className="text-xs font-medium text-muted">Itemized Services:</div>
                    <ul className="mt-1 space-y-1 text-xs text-ink-700">
                      {quote.items.map((item, idx) => (
                        <li key={idx} className="flex justify-between">
                          <span>{item.description}</span>
                          <span>{formatPaiseToInr(item.amountPaise)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {selectedPayment && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <Card className="relative w-full max-w-lg rounded-xl border border-line bg-surface p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setSelectedPayment(null)}
              className="absolute right-4 top-4 rounded-lg p-1 text-muted hover:bg-surface-sunken hover:text-ink"
              aria-label="Close receipt"
            >
              <Icon name="x" size={18} />
            </button>

            <div className="mb-4 text-center">
              <h3 className="text-lg font-bold text-ink">SchemeGuide Service Receipt</h3>
              <p className="text-xs text-muted">
                Razorpay Standard Checkout · {(selectedPayment.mode || 'test').toUpperCase()} MODE
              </p>
            </div>

            <div className="space-y-2.5 rounded-lg border border-line bg-surface-sunken/40 p-4 text-xs">
              <div className="flex justify-between">
                <span className="text-muted">Receipt No:</span>
                <span className="font-mono font-medium text-ink">
                  {selectedPayment.receiptNumber || selectedPayment.id}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Razorpay Order ID:</span>
                <span className="font-mono font-medium text-ink">{selectedPayment.razorpayOrderId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Razorpay Payment ID:</span>
                <span className="font-mono font-medium text-ink">
                  {selectedPayment.razorpayPaymentId || 'Pending'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Amount:</span>
                <span className="font-mono font-bold text-brand">
                  {formatPaiseToInr(selectedPayment.amountPaise)} {selectedPayment.currency}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Status:</span>
                <span className="font-semibold text-ink">{selectedPayment.status}</span>
              </div>
              {selectedPayment.refundedAmountPaise > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted">Refunded:</span>
                  <span className="font-mono font-semibold text-fail">
                    {formatPaiseToInr(selectedPayment.refundedAmountPaise)}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-4 rounded-md bg-surface-sunken p-3 text-[11px] leading-relaxed text-muted">
              {LEGAL_DISCLAIMER}
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => downloadReceipt(selectedPayment)}>
                Download
              </Button>
              <Button variant="secondary" onClick={() => window.print()}>
                Print
              </Button>
              <Button onClick={() => setSelectedPayment(null)}>Done</Button>
            </div>
          </Card>
        </div>
      )}

      {retryTarget && (
        <ServicePaymentModal
          schemeId={retryTarget.schemeId}
          schemeName={retryTarget.schemeName}
          onClose={() => setRetryTarget(null)}
          onSuccess={() => {
            setRetryTarget(null);
            fetchHistory();
          }}
        />
      )}
    </div>
  );
}
