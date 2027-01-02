import type { PaymentStatus, QuoteItem } from '../types';

export const LEGAL_DISCLAIMER =
  'Service fee paid directly to SchemeGuide for application assistance, not a government fee. Final scheme eligibility and benefit approval are determined solely by the respective government department.';

export interface ServicePackage {
  serviceId: string;
  title: string;
  description: string;
  items: QuoteItem[];
  gstRate: number;
}

// Authoritative server-side service catalogue (prices strictly in integer paise)
export const SERVICE_CATALOGUE: Record<string, ServicePackage> = {
  application_assistance_standard: {
    serviceId: 'application_assistance_standard',
    title: 'Full Application Preparation & Verification',
    description: 'Document verification, eligibility audit, and official portal filing guidance.',
    items: [
      {
        description: 'Document Verification & Eligibility Audit',
        amountPaise: 29900,
        category: 'VERIFICATION',
      },
      {
        description: 'Scheme Portal Form Filing & Submission Assistance',
        amountPaise: 49900,
        category: 'FILING',
      },
    ],
    gstRate: 0.18,
  },
  document_verification_only: {
    serviceId: 'document_verification_only',
    title: 'Document Readiness & Eligibility Audit',
    description: 'Detailed review of uploaded supporting documents against scheme rules.',
    items: [
      {
        description: 'Document Verification & Eligibility Audit',
        amountPaise: 29900,
        category: 'VERIFICATION',
      },
    ],
    gstRate: 0.18,
  },
};

export const DEFAULT_SERVICE_ID = 'application_assistance_standard';

export class PaymentError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = 'PAYMENT_ERROR') {
    super(message);
    this.name = 'PaymentError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface CreateRazorpayOrderResult {
  paymentId: string;
  internalOrderRef: string;
  razorpayOrderId: string;
  orderId: string;
  amount: number;
  amountPaise: number;
  currency: 'INR';
  keyId: string;
  mode: 'test' | 'live';
  merchantName: string;
  description: string;
  quoteId: string;
  applicationId: string;
  serviceId: string;
  quote: import('../types').ServiceQuote;
}

export interface AdminPaymentSummary {
  totalTransactions: number;
  capturedCount: number;
  failedCount: number;
  pendingCount: number;
  refundedCount: number;
  partiallyRefundedCount: number;
  grossCapturedPaise: number;
  totalRefundedPaise: number;
  netCollectedPaise: number;
  currency: 'INR';
}

export const TERMINAL_REFUND_STATES: ReadonlySet<PaymentStatus> = new Set([
  'REFUNDED',
  'PARTIALLY_REFUNDED',
  'REFUND_PENDING',
]);

export function formatPaise(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

export function resolveServicePackage(serviceId?: string): ServicePackage {
  if (serviceId === undefined || serviceId === '') {
    return SERVICE_CATALOGUE[DEFAULT_SERVICE_ID];
  }
  if (Object.prototype.hasOwnProperty.call(SERVICE_CATALOGUE, serviceId)) {
    return SERVICE_CATALOGUE[serviceId];
  }
  throw new PaymentError(`Unknown serviceId: ${serviceId}`, 400, 'INVALID_SERVICE_ID');
}

export function calculatePackageTotals(pkg: ServicePackage): {
  subtotalPaise: number;
  taxPaise: number;
  totalPaise: number;
} {
  const subtotalPaise = pkg.items.reduce((sum, item) => sum + item.amountPaise, 0);
  const taxPaise = Math.round(subtotalPaise * pkg.gstRate);
  return { subtotalPaise, taxPaise, totalPaise: subtotalPaise + taxPaise };
}
