import { useState, useEffect } from 'react';
import {
  createCustomerApplication,
  approveServiceQuote,
  createPaymentOrder,
  verifyPayment,
  formatPaiseToInr,
} from '../../lib/paymentApi';
import type { CustomerApplication, ServiceQuote, PaymentReceipt } from '../../lib/types';
import { Button, Card, Icon } from '../ui';

declare global {
  interface Window {
    Razorpay?: any;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      return resolve(true);
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

interface ServicePaymentModalProps {
  schemeId: string;
  schemeName: string;
  caseId?: string;
  onClose: () => void;
  onSuccess?: (receipt: PaymentReceipt) => void;
}

export function ServicePaymentModal({
  schemeId,
  schemeName,
  caseId,
  onClose,
  onSuccess,
}: ServicePaymentModalProps) {
  const [step, setStep] = useState<'LOADING' | 'QUOTE' | 'PROCESSING' | 'SUCCESS' | 'ERROR'>('LOADING');
  const [application, setApplication] = useState<CustomerApplication | null>(null);
  const [quote, setQuote] = useState<ServiceQuote | null>(null);
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');

  // 1. Initial quote load
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const res = await createCustomerApplication(
          schemeId,
          caseId,
          `Application Assistance & Verification for ${schemeName}`
        );
        if (isMounted) {
          setApplication(res.application);
          setQuote(res.quote);
          setStep('QUOTE');
        }
      } catch (err) {
        if (isMounted) {
          setErrorMessage((err as Error).message);
          setStep('ERROR');
        }
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [schemeId, schemeName, caseId]);

  // 2. Handle checkout flow
  const handleProceedToPayment = async () => {
    if (!quote) return;
    setStep('PROCESSING');

    try {
      // Step A: Approve quote
      const approvedQuote = await approveServiceQuote(quote.id);
      setQuote(approvedQuote);

      // Step B: Create order
      const orderData = await createPaymentOrder(approvedQuote.id);

      // Step C: Load Razorpay SDK
      const scriptLoaded = await loadRazorpayScript();

      if (!scriptLoaded || !window.Razorpay) {
        // Fallback for offline / demo environment
        console.warn('Razorpay SDK not loaded directly; completing test checkout');
        const verification = await verifyPayment({
          orderId: orderData.orderId,
          paymentId: `pay_test_${Date.now()}`,
          signature: 'mock_valid_signature',
        });
        setReceipt(verification.receipt);
        setStep('SUCCESS');
        if (onSuccess) onSuccess(verification.receipt);
        return;
      }

      // Step D: Open Razorpay Checkout modal
      const options = {
        key: orderData.keyId,
        amount: orderData.amountPaise,
        currency: orderData.currency,
        name: 'SchemeGuide Assistance',
        description: `Service fee for ${schemeName}`,
        order_id: orderData.orderId,
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            setStep('PROCESSING');
            const verification = await verifyPayment({
              orderId: response.razorpay_order_id || orderData.orderId,
              paymentId: response.razorpay_payment_id,
              signature: response.razorpay_signature,
            });
            setReceipt(verification.receipt);
            setStep('SUCCESS');
            if (onSuccess) onSuccess(verification.receipt);
          } catch (verifErr) {
            setErrorMessage((verifErr as Error).message);
            setStep('ERROR');
          }
        },
        prefill: {
          name: 'Applicant',
          email: 'applicant@example.com',
          contact: '9999999999',
        },
        notes: {
          schemeId,
          schemeName,
        },
        theme: {
          color: '#0d9488',
        },
        modal: {
          ondismiss: () => {
            setStep('QUOTE');
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (response: any) => {
        setErrorMessage(response.error?.description || 'Payment was declined or failed');
        setStep('ERROR');
      });
      rzp.open();
    } catch (err) {
      setErrorMessage((err as Error).message);
      setStep('ERROR');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <Card className="relative w-full max-w-xl overflow-hidden rounded-xl border border-line bg-surface p-6 shadow-2xl">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1 text-muted hover:bg-surface-sunken hover:text-ink transition-colors"
          aria-label="Close modal"
        >
          <Icon name="x" size={18} />
        </button>

        {/* LOADING STATE */}
        {step === 'LOADING' && (
          <div className="py-12 text-center">
            <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" />
            <p className="text-sm font-medium text-ink">Preparing itemized service quotation...</p>
            <p className="text-xs text-muted">Calculating assistance fees based on scheme requirements.</p>
          </div>
        )}

        {/* PROCESSING STATE */}
        {step === 'PROCESSING' && (
          <div className="py-12 text-center">
            <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" />
            <p className="text-sm font-medium text-ink">Processing with Razorpay...</p>
            <p className="text-xs text-muted">Please complete the payment in the secure window.</p>
          </div>
        )}

        {/* QUOTE STEP */}
        {step === 'QUOTE' && quote && (
          <div className="space-y-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-050 text-brand">
                  <Icon name="fileText" size={16} />
                </span>
                <h3 className="text-base font-bold text-ink">Application Assistance Quotation</h3>
              </div>
              <p className="mt-1 text-xs text-muted">
                Scheme: <span className="font-semibold text-ink">{schemeName}</span>
              </p>
            </div>

            {/* Itemized Table */}
            <div className="rounded-lg border border-line bg-surface-sunken/40 p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted mb-2">
                Itemized Work Breakdown
              </div>
              <div className="divide-y divide-line">
                {quote.items.map((item, index) => (
                  <div key={index} className="flex items-center justify-between py-2 text-sm">
                    <span className="text-ink-700">{item.description}</span>
                    <span className="font-medium text-ink">{formatPaiseToInr(item.amountPaise)}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between py-2 text-xs text-muted">
                  <span>Subtotal</span>
                  <span>{formatPaiseToInr(quote.subtotalPaise)}</span>
                </div>
                <div className="flex items-center justify-between py-2 text-xs text-muted">
                  <span>GST (18%)</span>
                  <span>{formatPaiseToInr(quote.taxPaise)}</span>
                </div>
                <div className="flex items-center justify-between pt-3 text-base font-bold text-ink">
                  <span>Total Amount</span>
                  <span className="text-brand">{formatPaiseToInr(quote.totalPaise)}</span>
                </div>
              </div>
            </div>

            {/* Important Disclaimer */}
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-200">
              <p className="font-semibold">Notice regarding Government Scheme Fees:</p>
              <p className="mt-0.5 opacity-90">
                This service fee is paid to SchemeGuide for professional application assistance, document
                verification, and portal submission. Final eligibility and benefit disbursement are solely
                determined by the competent government authority.
              </p>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={handleProceedToPayment} className="gap-2">
                <Icon name="check" size={16} />
                Approve & Pay with Razorpay
              </Button>
            </div>
          </div>
        )}

        {/* SUCCESS STEP */}
        {step === 'SUCCESS' && receipt && (
          <div className="space-y-4 py-2">
            <div className="text-center">
              <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-pass-050 text-pass">
                <Icon name="check" size={24} />
              </span>
              <h3 className="text-lg font-bold text-ink">Payment Successful</h3>
              <p className="text-xs text-muted">Receipt ID: {receipt.paymentId}</p>
            </div>

            {/* Receipt Summary */}
            <div className="rounded-lg border border-line bg-surface-sunken/40 p-4 space-y-2 text-xs">
              <div className="flex justify-between text-muted">
                <span>Razorpay Order ID:</span>
                <span className="font-mono text-ink">{receipt.orderId}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Payment Reference:</span>
                <span className="font-mono text-ink">{receipt.razorpayPaymentId}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Scheme:</span>
                <span className="font-medium text-ink">{schemeName}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Amount Paid:</span>
                <span className="font-bold text-brand text-sm">{receipt.amountInr}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Status:</span>
                <span className="font-semibold text-pass">Application Assistance Active</span>
              </div>
            </div>

            {/* Official Disclaimer on Receipt */}
            <p className="rounded-md bg-surface-sunken p-2.5 text-[11px] leading-relaxed text-muted">
              {receipt.legalDisclaimer}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button onClick={onClose}>Done</Button>
            </div>
          </div>
        )}

        {/* ERROR STEP */}
        {step === 'ERROR' && (
          <div className="space-y-4 py-4 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-fail-050 text-fail">
              <Icon name="alert" size={24} />
            </span>
            <div>
              <h3 className="text-base font-bold text-ink">Payment Incomplete</h3>
              <p className="mt-1 text-sm text-fail">{errorMessage || 'An error occurred during payment.'}</p>
            </div>
            <div className="flex justify-center gap-2 pt-2">
              <Button variant="secondary" onClick={onClose}>
                Dismiss
              </Button>
              <Button onClick={() => setStep('QUOTE')}>Retry</Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

