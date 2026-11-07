import { useState, useEffect } from 'react';
import { PageHeader } from '../components/layout/AppShell';
import { Card, Button, Icon, Skeleton, Badge } from '../components/ui';
import { getPaymentHistory, formatPaiseToInr } from '../lib/paymentApi';
import type { PaymentRecord, CustomerApplication, ServiceQuote } from '../lib/types';
import { LEGAL_DISCLAIMER } from '../lib/paymentApi';

export function PaymentHistoryPage() {
  const [loading, setLoading] = useState(true);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [applications, setApplications] = useState<CustomerApplication[]>([]);
  const [quotes, setQuotes] = useState<ServiceQuote[]>([]);
  const [selectedPayment, setSelectedPayment] = useState<PaymentRecord | null>(null);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const history = await getPaymentHistory();
        if (isMounted) {
          setPayments(history.payments);
          setApplications(history.applications);
          setQuotes(history.quotes);
          setLoading(false);
        }
      } catch (err) {
        console.warn('Could not load payment history:', err);
        if (isMounted) setLoading(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <div className="fp-fade-in space-y-6">
      <PageHeader
        title="Payment & Application History"
        subtitle="Track your SchemeGuide service assistance applications, itemized fee receipts, and payment transactions."
        breadcrumbs={[
          { label: 'Dashboard', to: '/dashboard' },
          { label: 'Payments' },
        ]}
      />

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
          <p className="text-base font-semibold text-ink">No application payments yet</p>
          <p className="mt-1 text-sm text-muted">
            When you request application assistance for eligible government schemes, your itemized quotations
            and receipts will appear here.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {payments.map((payment) => {
            const app = applications.find((a) => a.id === payment.applicationId);
            const quote = quotes.find((q) => q.id === payment.quoteId);

            return (
              <Card key={payment.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-ink">
                        Application Service Fee: {app?.schemeId || 'Scheme Assistance'}
                      </h3>
                      <Badge
                        tone={
                          payment.status === 'CAPTURED'
                            ? 'pass'
                            : payment.status === 'FAILED'
                            ? 'fail'
                            : 'neutral'
                        }
                      >
                        {payment.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      Order: <span className="font-mono">{payment.razorpayOrderId}</span> • Paid at:{' '}
                      {payment.capturedAt ? new Date(payment.capturedAt).toLocaleDateString() : 'Pending'}
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="text-base font-bold text-ink">
                        {formatPaiseToInr(payment.amountPaise)}
                      </div>
                      <div className="text-xs text-muted">Via Razorpay</div>
                    </div>

                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setSelectedPayment(payment)}
                    >
                      View Receipt
                    </Button>
                  </div>
                </div>

                {quote && (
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

      {/* RECEIPT MODAL */}
      {selectedPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <Card className="relative w-full max-w-lg rounded-xl border border-line bg-surface p-6 shadow-2xl">
            <button
              onClick={() => setSelectedPayment(null)}
              className="absolute right-4 top-4 rounded-lg p-1 text-muted hover:bg-surface-sunken hover:text-ink"
              aria-label="Close"
            >
              <Icon name="x" size={18} />
            </button>

            <div className="mb-4 text-center">
              <h3 className="text-lg font-bold text-ink">SchemeGuide Service Receipt</h3>
              <p className="text-xs text-muted">Official Payment Confirmation</p>
            </div>

            <div className="space-y-3 rounded-lg border border-line bg-surface-sunken/40 p-4 text-xs">
              <div className="flex justify-between">
                <span className="text-muted">Payment ID:</span>
                <span className="font-mono font-medium text-ink">{selectedPayment.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Razorpay Order ID:</span>
                <span className="font-mono font-medium text-ink">{selectedPayment.razorpayOrderId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Razorpay Payment ID:</span>
                <span className="font-mono font-medium text-ink">
                  {selectedPayment.razorpayPaymentId || 'N/A'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Total Paid:</span>
                <span className="font-bold text-brand">{formatPaiseToInr(selectedPayment.amountPaise)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Status:</span>
                <span className="font-semibold text-pass">{selectedPayment.status}</span>
              </div>
            </div>

            <div className="mt-4 rounded-md bg-surface-sunken p-3 text-[11px] leading-relaxed text-muted">
              Service fee paid to SchemeGuide for application assistance. Government scheme approval is
              determined solely by the respective government department.
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => window.print()}>
                Print Receipt
              </Button>
              <Button onClick={() => setSelectedPayment(null)}>Done</Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

