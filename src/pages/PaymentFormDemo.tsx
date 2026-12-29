import * as React from "react";
import { ModernPaymentForm } from "@/components/ui/modern-payment-form";

export function PaymentFormDemo() {
  const [lastPayment, setLastPayment] = React.useState<string | null>(null);

  return (
    <div className="flex min-h-[85vh] flex-col items-center justify-center p-6 md:p-12">
      <div className="w-full max-w-xl space-y-6">
        <div className="text-center">
          <span className="text-xs font-bold uppercase tracking-wider text-brand">Shadcn UI Showcase</span>
          <h1 className="mt-1 font-display text-2xl font-bold text-ink">Modern Payment Form</h1>
          <p className="mt-1 text-sm text-muted">
            Production-grade UPI, Card and Net Banking payment component for SchemeGuide application assistance.
          </p>
        </div>

        <ModernPaymentForm
          amountPaise={99900}
          schemeName="Pradhan Mantri Mudra Yojana (PMMY) - Tarun Loan"
          applicationId="APP-MUDRA-2025"
          onSuccess={(id) => setLastPayment(id)}
        />

        {lastPayment && (
          <div className="rounded-lg bg-pass-050 p-4 text-center text-xs text-pass border border-pass/30">
            Payment captured with reference: <strong className="font-mono">{lastPayment}</strong>
          </div>
        )}
      </div>
    </div>
  );
}

export default PaymentFormDemo;

