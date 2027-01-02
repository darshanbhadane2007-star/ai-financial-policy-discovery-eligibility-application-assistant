import { useEffect, useRef, useState } from 'react';
import {
  PaymentApiError,
  approveServiceQuote,
  claimFreeService,
  createCustomerApplication,
  createRazorpayOrder,
  formatPaiseToInr,
  getPaymentServices,
  getPaymentStatus,
  loadRazorpayCheckoutScript,
  previewServiceQuote,
  verifyRazorpayPayment,
  type ComputedPricingDTO,
  type PaymentSettingsDTO,
  type RazorpayOrderResponse,
  type ServiceCatalogDTO,
} from '../../lib/paymentApi';
import type { PaymentReceipt, ServiceQuote } from '../../lib/types';
import { useAuth } from '../../lib/context/AuthContext';
import { Link } from '../../lib/router';
import { Button, Card, Icon } from '../ui';

interface ServicePaymentModalProps {
  schemeId: string;
  schemeName: string;
  caseId?: string;
  serviceId?: string;
  onClose: () => void;
  onSuccess?: (receipt: PaymentReceipt) => void;
}

type ModalStep =
  | 'LOADING'
  | 'QUOTE'
  | 'CHECKOUT_OPEN'
  | 'PROCESSING'
  | 'PENDING'
  | 'SUCCESS'
  | 'FAILED';

export function ServicePaymentModal({
  schemeId,
  schemeName,
  caseId,
  serviceId,
  onClose,
  onSuccess,
}: ServicePaymentModalProps) {
  const { user } = useAuth();
  const [step, setStep] = useState<ModalStep>('LOADING');
  const [quote, setQuote] = useState<ServiceQuote | null>(null);
  const [settings, setSettings] = useState<PaymentSettingsDTO | null>(null);
  const [services, setServices] = useState<ServiceCatalogDTO[]>([]);
  const [selectedServiceId, setSelectedServiceId] = useState<string>(serviceId || 'application_assistance_standard');
  const [pricingPreview, setPricingPreview] = useState<ComputedPricingDTO | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [couponError, setCouponError] = useState<string | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<string | undefined>(undefined);
  const [freeActivatedMsg, setFreeActivatedMsg] = useState<string | null>(null);
  const [orderDetails, setOrderDetails] = useState<RazorpayOrderResponse | null>(null);
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [pendingMessage, setPendingMessage] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  // Close cleanly with Escape when not actively verifying payment
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && step !== 'PROCESSING') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, step]);

  // Load authoritative server-computed catalog, settings, and initial quote
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const catalog = await getPaymentServices();
        const activeId =
          catalog.services.find((s) => s.serviceId === selectedServiceId)?.serviceId ||
          catalog.services[0]?.serviceId ||
          selectedServiceId;
        if (mounted) {
          setSettings(catalog.settings);
          setServices(catalog.services);
          setSelectedServiceId(activeId);
        }
        const [preview, res] = await Promise.all([
          previewServiceQuote(activeId),
          createCustomerApplication(
            schemeId,
            caseId,
            `Application Assistance & Verification for ${schemeName}`,
            activeId
          ),
        ]);
        if (mounted) {
          setPricingPreview(preview.pricing);
          setQuote(res.quote);
          setStep('QUOTE');
        }
      } catch (err) {
        if (mounted) {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'Payment backend is currently unavailable. Please try again later.'
          );
          setStep('FAILED');
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [schemeId, schemeName, caseId]);

  const refreshQuote = async (nextServiceId: string, nextCoupon?: string) => {
    setCouponError(null);
    setSubmitting(true);
    try {
      const preview = await previewServiceQuote(nextServiceId, nextCoupon);
      const res = await createCustomerApplication(
        schemeId,
        caseId,
        `Application Assistance & Verification for ${schemeName}`,
        nextServiceId,
        preview.pricing.couponCode || undefined
      );
      setSelectedServiceId(nextServiceId);
      setPricingPreview(preview.pricing);
      setQuote(res.quote);
      setAppliedCoupon(preview.pricing.couponCode || undefined);
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : 'Unable to apply coupon or update service.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleActivateFree = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setErrorMessage('');
    try {
      const res = await claimFreeService({
        schemeId,
        serviceId: selectedServiceId,
        couponCode: appliedCoupon,
      });
      setFreeActivatedMsg(
        res.reason === 'FREE_MODE'
          ? 'SchemeGuide is currently in FREE MODE — your assistance request has been activated at ₹0.00.'
          : res.reason === 'COUPON_100'
          ? 'Your 100% discount coupon unlocked this assistance service at ₹0.00.'
          : 'Fee waived — your assistance service has been activated at ₹0.00.'
      );
      setStep('SUCCESS');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not activate service.');
      setStep('FAILED');
    } finally {
      setSubmitting(false);
      submittingRef.current = false;
    }
  };

  const handleCheckStatus = async (paymentId?: string) => {
    const targetId = paymentId || orderDetails?.paymentId || orderDetails?.razorpayOrderId;
    if (!targetId) return;
    setStep('PROCESSING');
    try {
      const statusRes = await getPaymentStatus(targetId);
      if (statusRes.receipt && statusRes.payment.status === 'CAPTURED') {
        setReceipt(statusRes.receipt);
        setStep('SUCCESS');
        onSuccess?.(statusRes.receipt);
      } else if (
        statusRes.payment.status === 'AUTHORIZED' ||
        statusRes.payment.status === 'PENDING' ||
        statusRes.payment.status === 'CREATED'
      ) {
        setPendingMessage(
          `Current status: ${statusRes.payment.status}. Your payment is awaiting final confirmation from Razorpay.`
        );
        setStep('PENDING');
      } else {
        setErrorMessage(
          statusRes.payment.failureReason ||
            `Payment status is ${statusRes.payment.status}. You may retry securely.`
        );
        setStep('FAILED');
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to check payment status right now.'
      );
      setStep('PENDING');
      setPendingMessage(
        'Could not reach the payment server to confirm status. Do not pay twice — check status again shortly.'
      );
    }
  };

  const handleLaunchRazorpay = async () => {
    if (!quote || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setErrorMessage('');
    setStep('PROCESSING');

    try {
      // Approve quote if not already approved
      let activeQuote = quote;
      if (quote.status === 'ISSUED') {
        activeQuote = await approveServiceQuote(quote.id);
        setQuote(activeQuote);
      }

      // Create fresh Razorpay Order on server (amount is strictly server-computed)
      const order = await createRazorpayOrder({
        quoteId: activeQuote.id,
        schemeId,
        caseId,
        serviceId,
      });
      setOrderDetails(order);

      if (!order.keyId) {
        throw new Error(
          'Razorpay public key is not configured on the backend server. Payments cannot open yet.'
        );
      }

      await loadRazorpayCheckoutScript();
      const RazorpayCtor = window.Razorpay;
      if (!RazorpayCtor) {
        throw new Error('Razorpay Standard Checkout SDK failed to initialize.');
      }

      setStep('CHECKOUT_OPEN');

      const rzp = new RazorpayCtor({
        key: order.keyId,
        amount: order.amountPaise,
        currency: 'INR',
        name: 'SchemeGuide',
        description: order.description || `Service Fee for ${schemeName}`,
        image: `${window.location.origin}/logo.svg`,
        order_id: order.razorpayOrderId,
        prefill: {
          name: (user?.user_metadata?.full_name as string) || undefined,
          email: user?.email || undefined,
          contact: user?.phone || undefined,
        },
        notes: {
          internal_order_ref: order.internalOrderRef,
          scheme_id: schemeId,
        },
        theme: { color: '#059669' },
        retry: { enabled: true, max_count: 3 },
        timeout: 600,
        modal: {
          escape: true,
          confirm_close: true,
          backdropclose: false,
          ondismiss: () => {
            submittingRef.current = false;
            setSubmitting(false);
            setErrorMessage('Checkout was closed before payment completed. No charge was confirmed.');
            setStep('FAILED');
          },
        },
        handler: async (response) => {
          setStep('PROCESSING');
          try {
            const verification = await verifyRazorpayPayment({
              orderId: order.razorpayOrderId,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            setReceipt(verification.receipt);
            setStep('SUCCESS');
            onSuccess?.(verification.receipt);
          } catch (err) {
            if (err instanceof PaymentApiError && err.status === 202) {
              setPendingMessage(err.message);
              setStep('PENDING');
            } else {
              setErrorMessage(
                err instanceof Error
                  ? err.message
                  : 'Payment could not be verified. Please check status before retrying.'
              );
              setStep('FAILED');
            }
          } finally {
            submittingRef.current = false;
            setSubmitting(false);
          }
        },
      });

      rzp.on('payment.failed', (evt: any) => {
        submittingRef.current = false;
        setSubmitting(false);
        const desc =
          evt?.error?.description || 'Payment failed in Razorpay Checkout. Please try again.';
        setErrorMessage(desc);
        setStep('FAILED');
      });

      // Surface payment.error emitted by shipped Razorpay checkout.js
      rzp.on('payment.error', (evt: any) => {
        submittingRef.current = false;
        setSubmitting(false);
        const desc =
          evt?.error?.description || evt?.description || 'Razorpay encountered a checkout error. Please retry.';
        setErrorMessage(desc);
        setStep('FAILED');
      });

      rzp.open();
    } catch (err) {
      submittingRef.current = false;
      setSubmitting(false);
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to initialize Razorpay Checkout.'
      );
      setStep('FAILED');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
    >
      <Card className="relative w-full max-w-xl overflow-hidden rounded-xl border border-line bg-surface p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          disabled={step === 'PROCESSING'}
          className="absolute right-4 top-4 rounded-lg p-1 text-muted transition-colors hover:bg-surface-sunken hover:text-ink disabled:opacity-50"
          aria-label="Close payment dialog"
        >
          <Icon name="x" size={18} />
        </button>

        {step === 'LOADING' && (
          <div className="py-12 text-center">
            <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" />
            <p id="payment-modal-title" className="text-sm font-medium text-ink">
              Preparing itemized service quotation…
            </p>
            <p className="text-xs text-muted">
              Fetching authoritative pricing from the SchemeGuide server.
            </p>
          </div>
        )}

        {step === 'PROCESSING' && (
          <div className="py-12 text-center">
            <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" />
            <p id="payment-modal-title" className="text-sm font-medium text-ink">
              Verifying payment securely…
            </p>
            <p className="text-xs text-muted">
              Validating cryptographic signature with Razorpay on the server. Please do not close this window.
            </p>
          </div>
        )}

        {step === 'CHECKOUT_OPEN' && orderDetails && (
          <div className="space-y-4 py-8 text-center">
            <div className="mx-auto mb-2 h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" />
            <h3 id="payment-modal-title" className="text-base font-bold text-ink">
              Razorpay Checkout Open
            </h3>
            <p className="text-xs text-muted">
              Complete your payment of <strong>{formatPaiseToInr(orderDetails.amountPaise)}</strong> in the secure Razorpay window.
            </p>
            <p className="font-mono text-[11px] text-faint">Order: {orderDetails.razorpayOrderId}</p>
            {orderDetails.mode === 'test' && (
              <p className="inline-flex rounded-full bg-amber-100 px-3 py-0.5 text-[11px] font-semibold text-amber-900">
                TEST MODE — No real money charged
              </p>
            )}
          </div>
        )}

        {step === 'QUOTE' && quote && (
          <div className="space-y-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-050 text-brand">
                  <Icon name="doc" size={16} />
                </span>
                <h3 id="payment-modal-title" className="text-base font-bold text-ink">
                  SchemeGuide Service Fee Summary
                </h3>
              </div>
              <p className="mt-1 text-xs text-muted">
                Assistance for: <span className="font-semibold text-ink">{schemeName}</span>
              </p>
            </div>

            {services.length > 1 && (
              <div>
                <label htmlFor="service-select" className="mb-1 block text-xs font-semibold text-ink-700">
                  Select Optional Assistance Service
                </label>
                <select
                  id="service-select"
                  value={selectedServiceId}
                  disabled={submitting}
                  onChange={(e) => refreshQuote(e.target.value, appliedCoupon)}
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink"
                >
                  {services.map((s) => (
                    <option key={s.serviceId} value={s.serviceId}>
                      {s.title} — {formatPaiseToInr(s.totalPaise ?? s.basePricePaise)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {!settings?.freeMode && (
              <div>
                <label htmlFor="coupon-input" className="mb-1 block text-xs font-semibold text-ink-700">
                  Coupon / Fee Waiver Code (optional)
                </label>
                <div className="flex gap-2">
                  <input
                    id="coupon-input"
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Enter code"
                    className="flex-1 rounded-lg border border-line bg-canvas px-3 py-1.5 font-mono text-xs text-ink"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={submitting || !couponInput.trim()}
                    onClick={() => refreshQuote(selectedServiceId, couponInput.trim())}
                  >
                    Apply
                  </Button>
                </div>
                {couponError && (
                  <p role="alert" className="mt-1 text-[11px] text-fail">{couponError}</p>
                )}
              </div>
            )}

            <div className="rounded-lg border border-line bg-surface-sunken/40 p-4">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
                Itemized Breakdown (INR)
              </div>
              <div className="divide-y divide-line">
                {quote.items.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between py-2 text-sm">
                    <span className="text-ink-700">{item.description}</span>
                    <span className="font-medium text-ink">{formatPaiseToInr(item.amountPaise)}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between py-2 text-xs text-muted">
                  <span>Subtotal</span>
                  <span>{formatPaiseToInr(quote.subtotalPaise)}</span>
                </div>
                <div className="flex items-center justify-between py-2 text-xs text-muted">
                  <span>GST ({pricingPreview?.taxRatePct ?? settings?.gstRatePct ?? 18}%)</span>
                  <span>{formatPaiseToInr(quote.taxPaise)}</span>
                </div>
                <div className="flex items-center justify-between pt-3 text-base font-bold text-ink">
                  <span>Total Payable (INR)</span>
                  <span className="font-mono text-lg font-bold text-brand">
                    {formatPaiseToInr(quote.totalPaise)}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50/80 p-3 text-xs leading-relaxed text-amber-950">
              <p className="font-semibold">Independent Service Fee &amp; Refund Policy</p>
              <p className="mt-0.5">
                {settings?.legalDisclaimer || 'This is an optional SchemeGuide service fee paid directly to SchemeGuide — not a government fee. Final scheme approval is determined solely by the respective government department.'}
              </p>
              {settings?.refundPolicy && (
                <p className="mt-1 text-[11px] text-amber-900">{settings.refundPolicy}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-muted">
                {quote.totalPaise === 0
                  ? 'No payment required — instant activation'
                  : 'Secured by Razorpay Standard Checkout (UPI, Cards, NetBanking)'}
              </span>
              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={onClose}>
                  Cancel
                </Button>
                {quote.totalPaise === 0 ? (
                  <Button
                    onClick={handleActivateFree}
                    disabled={submitting}
                    className="gap-2 bg-brand text-white hover:bg-brand-600"
                  >
                    <Icon name="check" size={16} />
                    {submitting ? 'Activating…' : 'Activate Free Service'}
                  </Button>
                ) : (
                  <Button
                    onClick={handleLaunchRazorpay}
                    disabled={submitting || settings?.razorpayEnabled === false}
                    className="gap-2 bg-brand text-white hover:bg-brand-600"
                  >
                    <Icon name="check" size={16} />
                    {submitting ? 'Starting Checkout…' : `Pay ${formatPaiseToInr(quote.totalPaise)}`}
                  </Button>
                )}
              </div>
            </div>
            {freeActivatedMsg && (
              <p role="status" className="text-xs font-medium text-brand">{freeActivatedMsg}</p>
            )}
          </div>
        )}

        {step === 'PENDING' && (
          <div className="space-y-4 py-4 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <Icon name="clock" size={24} />
            </span>
            <div>
              <h3 id="payment-modal-title" className="text-base font-bold text-ink">
                Payment Pending Confirmation
              </h3>
              <p className="mt-1 text-sm text-muted">
                {pendingMessage || 'Your payment is being confirmed with Razorpay. We will update your receipt automatically.'}
              </p>
              {orderDetails && (
                <p className="mt-2 font-mono text-xs text-muted">
                  Order: {orderDetails.razorpayOrderId}
                </p>
              )}
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <Button variant="secondary" onClick={onClose}>
                Close
              </Button>
              <Button onClick={() => handleCheckStatus()}>Check Status</Button>
            </div>
            <p className="text-[11px] text-muted">
              Need help?{' '}
              <Link to="/settings?tab=support" className="font-semibold text-brand underline" onClick={onClose}>
                Contact SchemeGuide Support
              </Link>
            </p>
          </div>
        )}

        {step === 'SUCCESS' && !receipt && freeActivatedMsg && (
          <div className="space-y-4 py-4 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-pass-050 text-pass">
              <Icon name="check" size={24} />
            </span>
            <div>
              <h3 id="payment-modal-title" className="text-lg font-bold text-ink">
                Service Activated — ₹0.00
              </h3>
              <p className="mt-1 text-sm text-muted">{freeActivatedMsg}</p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <Link to="/payment/history" onClick={onClose}>
                <Button variant="secondary">View History</Button>
              </Link>
              <Button onClick={onClose} className="bg-brand text-white">
                Done
              </Button>
            </div>
          </div>
        )}

        {step === 'SUCCESS' && receipt && (
          <div className="space-y-4 py-2">
            <div className="text-center">
              <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-pass-050 text-pass">
                <Icon name="check" size={24} />
              </span>
              <h3 id="payment-modal-title" className="text-lg font-bold text-ink">
                Payment Verified &amp; Captured
              </h3>
              <p className="text-xs text-muted">
                Receipt: {receipt.receiptNumber || receipt.paymentId}
                {receipt.mode === 'test' ? ' · TEST MODE' : ''}
              </p>
            </div>

            <div className="space-y-2 rounded-lg border border-line bg-surface-sunken/40 p-4 text-xs">
              <div className="flex justify-between text-muted">
                <span>Payment Gateway:</span>
                <span className="font-semibold text-ink">Razorpay Standard Checkout</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Razorpay Order ID:</span>
                <span className="font-mono text-ink">{receipt.razorpayOrderId}</span>
              </div>
              {receipt.razorpayPaymentId && (
                <div className="flex justify-between text-muted">
                  <span>Razorpay Payment ID:</span>
                  <span className="font-mono text-ink">{receipt.razorpayPaymentId}</span>
                </div>
              )}
              {receipt.paymentMethod && (
                <div className="flex justify-between text-muted">
                  <span>Method:</span>
                  <span className="uppercase text-ink">{receipt.paymentMethod}</span>
                </div>
              )}
              <div className="flex justify-between text-muted">
                <span>Scheme:</span>
                <span className="font-medium text-ink">{schemeName}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Amount Paid:</span>
                <span className="font-mono text-sm font-bold text-brand">{receipt.amountInr}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Status:</span>
                <span className="font-semibold text-pass">{receipt.paymentStatus}</span>
              </div>
            </div>

            <p className="rounded-md bg-surface-sunken p-2.5 text-[11px] leading-relaxed text-muted">
              {receipt.legalDisclaimer}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Link to="/payment/history" onClick={onClose}>
                <Button variant="secondary">View History</Button>
              </Link>
              <Button onClick={onClose} className="bg-brand text-white">
                Done
              </Button>
            </div>
          </div>
        )}

        {step === 'FAILED' && (
          <div className="space-y-4 py-4 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-fail-050 text-fail">
              <Icon name="alert" size={24} />
            </span>
            <div>
              <h3 id="payment-modal-title" className="text-base font-bold text-ink">
                Payment Not Completed
              </h3>
              <p className="mt-1 text-sm text-fail">
                {errorMessage || 'An error occurred during payment processing.'}
              </p>
              {orderDetails && (
                <p className="mt-2 font-mono text-[11px] text-muted">
                  Order ref: {orderDetails.razorpayOrderId}
                </p>
              )}
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <Button variant="secondary" onClick={onClose}>
                Dismiss
              </Button>
              {orderDetails && (
                <Button variant="secondary" onClick={() => handleCheckStatus()}>
                  Check Status
                </Button>
              )}
              {quote && (
                <Button onClick={() => setStep('QUOTE')}>Retry Payment</Button>
              )}
            </div>
            <p className="text-[11px] text-muted">
              If money was deducted, click <strong>Check Status</strong> or{' '}
              <Link to="/settings?tab=support" className="font-semibold text-brand underline" onClick={onClose}>
                contact support
              </Link>
              .
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}
