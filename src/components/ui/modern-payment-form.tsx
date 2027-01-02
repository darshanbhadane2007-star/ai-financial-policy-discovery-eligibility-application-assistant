"use client";

import * as React from "react";
import { CreditCard, QrCode, ShieldCheck, Lock, CheckCircle2, AlertCircle, ArrowRight } from "lucide-react";
import { cx } from "./index";

export interface ModernPaymentFormProps {
  amountPaise?: number;
  schemeName?: string;
  applicationId?: string;
  onSuccess?: (paymentId: string) => void;
  onError?: (error: string) => void;
  className?: string;
}

export function ModernPaymentForm({
  amountPaise = 99900,
  schemeName = "PM Employment Generation Programme (PMEGP)",
  applicationId = "APP-2025-0814",
  onSuccess,
  onError,
  className,
}: ModernPaymentFormProps) {
  const [method, setMethod] = React.useState<"upi" | "card" | "netbanking">("upi");
  const [upiId, setUpiId] = React.useState("");
  const [cardNumber, setCardNumber] = React.useState("");
  const [expiry, setExpiry] = React.useState("");
  const [cvv, setCvv] = React.useState("");
  const [cardName, setCardName] = React.useState("");
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [paymentDone, setPaymentDone] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const amountInr = (amountPaise / 100).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  });

  const handleCardNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, "").slice(0, 16);
    const formatted = raw.match(/.{1,4}/g)?.join(" ") || raw;
    setCardNumber(formatted);
  };

  const handleExpiryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let raw = e.target.value.replace(/\D/g, "").slice(0, 4);
    if (raw.length >= 2) {
      raw = raw.slice(0, 2) + "/" + raw.slice(2);
    }
    setExpiry(raw);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (method === "upi") {
      if (!upiId || !upiId.includes("@")) {
        setErrorMsg("Please enter a valid UPI ID (e.g. yourname@okhdfcbank)");
        return;
      }
    } else if (method === "card") {
      const cleanCard = cardNumber.replace(/\s/g, "");
      if (cleanCard.length < 15) {
        setErrorMsg("Please enter a valid 16-digit card number");
        return;
      }
      if (!expiry || expiry.length < 5) {
        setErrorMsg("Please enter valid expiration MM/YY");
        return;
      }
      if (!cvv || cvv.length < 3) {
        setErrorMsg("Please enter valid 3-digit CVV/CVC");
        return;
      }
    }

    setIsProcessing(true);
    // Simulate gateway handoff
    setTimeout(() => {
      setIsProcessing(false);
      setPaymentDone(true);
      const fakePaymentId = `pay_${Date.now()}`;
      onSuccess?.(fakePaymentId);
    }, 1200);
  };

  if (paymentDone) {
    return (
      <div className={cx("rounded-2xl border border-line bg-surface p-8 text-center shadow-[var(--shadow-card)]", className)}>
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-pass-050 text-pass">
          <CheckCircle2 size={32} />
        </div>
        <h3 className="font-display text-xl font-bold text-ink">Payment Successful</h3>
        <p className="mt-2 text-sm text-muted">
          Your application fee of <strong className="text-ink">₹{amountInr}</strong> has been secured and verified.
        </p>
        <div className="mt-4 rounded-xl border border-line bg-surface-sunken p-4 text-left text-xs space-y-1.5">
          <div className="flex justify-between text-muted">
            <span>Reference ID:</span>
            <span className="font-mono text-ink font-medium">{applicationId}</span>
          </div>
          <div className="flex justify-between text-muted">
            <span>Scheme:</span>
            <span className="font-medium text-ink truncate max-w-[200px]">{schemeName}</span>
          </div>
          <div className="flex justify-between text-muted">
            <span>Method:</span>
            <span className="font-medium uppercase text-ink">{method}</span>
          </div>
        </div>
        <button
          onClick={() => setPaymentDone(false)}
          className="mt-6 w-full rounded-lg bg-brand py-2.5 text-sm font-semibold text-white hover:bg-brand-600 transition-colors"
        >
          Done
        </button>
      </div>
    );
  }

  return (
    <div className={cx("overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-lift)]", className)}>
      {/* Header */}
      <div className="border-b border-line bg-surface-sunken/60 p-6">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-brand">Secure Checkout</span>
            <h3 className="mt-1 font-display text-lg font-bold text-ink">Scheme Assistance Fee</h3>
          </div>
          <div className="text-right">
            <div className="font-display text-2xl font-black text-ink">₹{amountInr}</div>
            <div className="text-[11px] text-muted">Includes applicable GST</div>
          </div>
        </div>
        <p className="mt-2 text-xs text-muted truncate">For: {schemeName}</p>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-line p-2 gap-2 bg-surface">
        <button
          type="button"
          onClick={() => setMethod("upi")}
          className={cx(
            "flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold transition-all",
            method === "upi" ? "bg-brand text-white shadow-xs" : "text-muted hover:bg-surface-sunken"
          )}
        >
          <QrCode size={16} />
          UPI / QR
        </button>
        <button
          type="button"
          onClick={() => setMethod("card")}
          className={cx(
            "flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold transition-all",
            method === "card" ? "bg-brand text-white shadow-xs" : "text-muted hover:bg-surface-sunken"
          )}
        >
          <CreditCard size={16} />
          Card
        </button>
        <button
          type="button"
          onClick={() => setMethod("netbanking")}
          className={cx(
            "flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold transition-all",
            method === "netbanking" ? "bg-brand text-white shadow-xs" : "text-muted hover:bg-surface-sunken"
          )}
        >
          <ShieldCheck size={16} />
          Net Banking
        </button>
      </div>

      {/* Form Body */}
      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        {errorMsg && (
          <div role="alert" className="flex items-center gap-2 rounded-lg bg-fail-050 p-3 text-xs text-fail border border-fail/20">
            <AlertCircle size={15} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {method === "upi" && (
          <div className="space-y-4">
            <div>
              <label htmlFor="mpf-upi-id" className="block text-xs font-semibold text-ink mb-1.5">Enter Virtual Payment Address (UPI ID)</label>
              <div className="relative">
                <input
                  id="mpf-upi-id"
                  type="text"
                  placeholder="mobilenumber@upi or name@okaxis"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="w-full rounded-lg border border-line bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-faint focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
                />
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted">
              <span>Popular handles:</span>
              <button
                type="button"
                onClick={() => setUpiId((prev) => (prev ? prev.split("@")[0] + "@okhdfcbank" : "user@okhdfcbank"))}
                className="rounded border border-line px-2 py-0.5 hover:bg-surface-sunken"
              >
                @okhdfcbank
              </button>
              <button
                type="button"
                onClick={() => setUpiId((prev) => (prev ? prev.split("@")[0] + "@paytm" : "user@paytm"))}
                className="rounded border border-line px-2 py-0.5 hover:bg-surface-sunken"
              >
                @paytm
              </button>
            </div>
          </div>
        )}

        {method === "card" && (
          <div className="space-y-3">
            <div>
              <label htmlFor="mpf-card-number" className="block text-xs font-semibold text-ink mb-1">Card Number</label>
              <input
                id="mpf-card-number"
                type="text"
                placeholder="4000 1234 5678 9010"
                value={cardNumber}
                onChange={handleCardNumberChange}
                maxLength={19}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink font-mono placeholder:font-sans placeholder:text-faint focus:border-brand focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="mpf-expiry" className="block text-xs font-semibold text-ink mb-1">Expiry Date</label>
                <input
                  id="mpf-expiry"
                  type="text"
                  placeholder="MM/YY"
                  value={expiry}
                  onChange={handleExpiryChange}
                  maxLength={5}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink font-mono placeholder:font-sans placeholder:text-faint focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="mpf-cvv" className="block text-xs font-semibold text-ink mb-1">CVV / CVC</label>
                <input
                  id="mpf-cvv"
                  type="password"
                  placeholder="•••"
                  value={cvv}
                  onChange={(e) => setCvv(e.target.value.slice(0, 4))}
                  maxLength={4}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink font-mono placeholder:font-sans placeholder:text-faint focus:border-brand focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Cardholder Name</label>
              <input
                type="text"
                placeholder="Name as on card"
                value={cardName}
                onChange={(e) => setCardName(e.target.value)}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-brand focus:outline-none"
              />
            </div>
          </div>
        )}

        {method === "netbanking" && (
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-ink">Select Your Bank</label>
            <div className="grid grid-cols-2 gap-2 text-xs font-medium">
              {["State Bank of India", "HDFC Bank", "ICICI Bank", "Axis Bank", "Punjab National Bank", "Bank of Baroda"].map((bank) => (
                <button
                  type="button"
                  key={bank}
                  onClick={() => setErrorMsg(null)}
                  className="flex items-center justify-between rounded-lg border border-line p-2.5 text-left text-ink hover:border-brand hover:bg-surface-sunken"
                >
                  <span>{bank}</span>
                  <ArrowRight size={13} className="text-muted" />
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={isProcessing}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-brand py-3 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-60 transition-colors"
        >
          {isProcessing ? (
            <span className="flex items-center gap-2">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              Processing Securely…
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <Lock size={15} />
              Pay ₹{amountInr} Securely
            </span>
          )}
        </button>

        <div className="flex items-center justify-center gap-2 pt-2 text-[11px] text-muted">
          <ShieldCheck size={14} className="text-accent" />
          <span>256-bit Encrypted · PCI-DSS Compliant · Instant Refund Guarantee</span>
        </div>
      </form>
    </div>
  );
}

export default ModernPaymentForm;

