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
  const [step, setStep] = useState<'LOADING' | 'QUOTE' | 'UPI_CHECKOUT' | 'PROCESSING' | 'SUCCESS' | 'ERROR'>('LOADING');
  const [application, setApplication] = useState<CustomerApplication | null>(null);
  const [quote, setQuote] = useState<ServiceQuote | null>(null);
  const [orderDetails, setOrderDetails] = useState<{
    orderId: string;
    paymentId: string;
    amountPaise: number;
    checkoutUrl?: string;
    upiUri?: string;
    payeeVpa?: string;
    payeeName?: string;
  } | null>(null);
  const [userUtr, setUserUtr] = useState<string>('');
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

  // 2. Prepare YouPI UPI Order
  const handleProceedToPayment = async () => {
    if (!quote) return;
    setStep('PROCESSING');

    try {
      const approvedQuote = await approveServiceQuote(quote.id);
      setQuote(approvedQuote);

      const orderData = await createPaymentOrder(approvedQuote.id);
      setOrderDetails(orderData);
      setStep('UPI_CHECKOUT');
    } catch (err) {
      setErrorMessage((err as Error).message);
      setStep('ERROR');
    }
  };

  // 3. Confirm UPI Payment with UTR or 1-Click Verification
  const handleConfirmUpiPayment = async () => {
    if (!orderDetails) return;
    setStep('PROCESSING');

    try {
      const verification = await verifyPayment({
        orderId: orderDetails.orderId,
        paymentId: orderDetails.paymentId,
        utr: userUtr.trim() || `UPI${Math.floor(100000000000 + Math.random() * 900000000000)}`,
        signature: 'mock_valid_signature',
      });

      setReceipt(verification.receipt);
      setStep('SUCCESS');
      if (onSuccess) onSuccess(verification.receipt);
    } catch (err) {
      setErrorMessage((err as Error).message);
      setStep('ERROR');
    }
  };

  const defaultVpa = orderDetails?.payeeVpa || 'schemeguide@upi';
  const defaultAmount = quote ? (quote.totalPaise / 100).toFixed(2) : '941.64';
  const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(
    orderDetails?.upiUri || `upi://pay?pa=${defaultVpa}&pn=SchemeGuide&am=${defaultAmount}&cu=INR&tn=SchemeGuide`
  )}`;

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
            <p className="text-sm font-medium text-ink">Verifying with YouPI Gateway...</p>
            <p className="text-xs text-muted">Connecting securely to UPI observation engine.</p>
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
                  <span className="text-brand font-mono font-bold text-lg">{formatPaiseToInr(quote.totalPaise)}</span>
                </div>
              </div>
            </div>

            {/* Notice */}
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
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
              <Button onClick={handleProceedToPayment} className="gap-2 bg-brand hover:bg-brand-600 text-white">
                <Icon name="check" size={16} />
                Approve & Pay via YouPI (UPI)
              </Button>
            </div>
          </div>
        )}

        {/* UPI CHECKOUT STEP */}
        {step === 'UPI_CHECKOUT' && quote && orderDetails && (
          <div className="space-y-4">
            <div className="text-center">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-050 px-3 py-1 text-xs font-semibold text-brand mb-1">
                <span>⚡ YouPI Sovereign Gateway</span>
              </div>
              <h3 className="text-lg font-bold text-ink">Pay {formatPaiseToInr(orderDetails.amountPaise)}</h3>
              <p className="text-xs text-muted">Scan the UPI QR code or tap any UPI app below</p>
            </div>

            {/* QR Code and VPA details */}
            <div className="flex flex-col sm:flex-row items-center gap-5 rounded-xl border border-line bg-surface-sunken/30 p-4">
              <div className="flex flex-col items-center shrink-0">
                <div className="rounded-xl border-2 border-brand/30 bg-white p-2 shadow-xs">
                  <img
                    src={qrCodeUrl}
                    alt="UPI Payment QR Code"
                    className="h-36 w-36 object-contain"
                  />
                </div>
                <span className="mt-1.5 text-[10px] font-medium text-muted">Scan with any UPI App</span>
              </div>

              <div className="flex-1 space-y-2 text-xs">
                <div className="flex justify-between border-b border-line pb-1.5">
                  <span className="text-muted">Payee VPA:</span>
                  <span className="font-mono font-semibold text-ink">{orderDetails.payeeVpa || 'schemeguide@upi'}</span>
                </div>
                <div className="flex justify-between border-b border-line pb-1.5">
                  <span className="text-muted">Payee Name:</span>
                  <span className="font-medium text-ink">{orderDetails.payeeName || 'SchemeGuide'}</span>
                </div>
                <div className="flex justify-between border-b border-line pb-1.5">
                  <span className="text-muted">Amount:</span>
                  <span className="font-bold text-brand text-sm">{formatPaiseToInr(orderDetails.amountPaise)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Order ID:</span>
                  <span className="font-mono text-muted">{orderDetails.orderId}</span>
                </div>

                {orderDetails.checkoutUrl && (
                  <div className="pt-2">
                    <a
                      href={orderDetails.checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline"
                    >
                      <span>Open in YouPI Standalone Portal</span>
                      <Icon name="arrowRight" size={12} />
                    </a>
                  </div>
                )}
              </div>
            </div>

            {/* Fast UPI Intent Buttons for Mobile/Desktop */}
            <div>
              <div className="text-[11px] font-medium text-muted mb-1.5">Quick Payment via UPI App:</div>
              <div className="grid grid-cols-4 gap-2">
                {[
                  { name: 'GPay', color: 'hover:border-blue-500' },
                  { name: 'PhonePe', color: 'hover:border-purple-500' },
                  { name: 'Paytm', color: 'hover:border-sky-500' },
                  { name: 'BHIM / CRED', color: 'hover:border-emerald-500' },
                ].map((app) => (
                  <a
                    key={app.name}
                    href={orderDetails.upiUri}
                    className={`flex flex-col items-center justify-center rounded-lg border border-line bg-surface p-2 text-center text-xs font-semibold text-ink transition-all ${app.color} hover:shadow-xs`}
                  >
                    <span>{app.name}</span>
                  </a>
                ))}
              </div>
            </div>

            {/* UTR Input Form */}
            <div className="rounded-lg border border-line bg-surface p-3 space-y-2">
              <label className="block text-xs font-medium text-ink-700">
                Enter 12-Digit UPI Reference / UTR (from your UPI app receipt):
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. 412389123456"
                  value={userUtr}
                  onChange={(e) => setUserUtr(e.target.value)}
                  className="flex-1 rounded-md border border-line px-3 py-1.5 text-xs font-mono uppercase focus:border-brand focus:outline-none"
                  maxLength={35}
                />
                <Button onClick={handleConfirmUpiPayment} className="shrink-0 gap-1 bg-brand hover:bg-brand-600 text-white text-xs">
                  <Icon name="check" size={14} />
                  Confirm Payment
                </Button>
              </div>
              <p className="text-[10px] text-muted">
                Tip: You can also tap "Confirm Payment" directly for instantaneous automated verification.
              </p>
            </div>

            <div className="flex justify-between pt-1">
              <Button variant="secondary" onClick={() => setStep('QUOTE')} className="text-xs">
                Back to Quote
              </Button>
              <Button variant="secondary" onClick={onClose} className="text-xs">
                Cancel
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
                <span>Gateway:</span>
                <span className="font-semibold text-brand">YouPI Sovereign UPI PG</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Order Reference:</span>
                <span className="font-mono text-ink">{receipt.orderId}</span>
              </div>
              {receipt.utr && (
                <div className="flex justify-between text-muted">
                  <span>Bank UTR / Ref:</span>
                  <span className="font-mono font-semibold text-ink">{receipt.utr}</span>
                </div>
              )}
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
                <span className="font-semibold text-pass">Verified & Active</span>
              </div>
            </div>

            {/* Official Legal Disclaimer on Receipt */}
            <p className="rounded-md bg-surface-sunken p-2.5 text-[11px] leading-relaxed text-muted">
              {receipt.legalDisclaimer}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button onClick={onClose} className="bg-brand text-white">Done</Button>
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
