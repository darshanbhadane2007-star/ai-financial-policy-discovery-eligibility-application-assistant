import type {
  CustomerApplication,
  ServiceQuote,
  PaymentRecord,
  PaymentReceipt,
} from './types';

export const PAYMENT_API_BASE_URL = (
  import.meta.env.VITE_PAYMENT_API_URL || '/payments-disabled'
).replace(/\/+$/, '');

export function formatPaiseToInr(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

// Get user authentication token (from localStorage or default demo token)
function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('schemeguide_token') || 'demo-token';
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function createCustomerApplication(
  schemeId: string,
  caseId?: string,
  serviceRequired?: string
): Promise<{ application: CustomerApplication; quote: ServiceQuote }> {
  throw new Error("Applications and payments are disabled for this course project.");
}

export async function getQuoteForApplication(applicationId: string): Promise<ServiceQuote> {
  throw new Error("Applications and payments are disabled for this course project.");
}

export async function approveServiceQuote(quoteId: string): Promise<ServiceQuote> {
  throw new Error("Applications and payments are disabled for this course project.");
}

export async function createPaymentOrder(quoteId: string): Promise<{
  orderId: string;
  paymentId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  checkoutUrl?: string;
  upiUri?: string;
  payeeVpa?: string;
  payeeName?: string;
  quote: ServiceQuote;
}> {
  throw new Error("Applications and payments are disabled for this course project.");
}

export async function verifyPayment(payload: {
  orderId: string;
  paymentId: string;
  signature?: string;
  utr?: string;
}): Promise<{ success: boolean; receipt: PaymentReceipt }> {
  throw new Error("Applications and payments are disabled for this course project.");
}

export async function getUserPaymentHistory(): Promise<{
  payments: PaymentRecord[];
  applications: CustomerApplication[];
  quotes: ServiceQuote[];
}> {
  try {
    const res = await fetch(`${PAYMENT_API_BASE_URL}/api/v1/payments/history`, {
      headers: getAuthHeaders(),
    });

    if (res.ok) {
      return await res.json();
    }
  } catch {}

  return {
    payments: [],
    applications: [],
    quotes: [],
  };
}

export const getPaymentHistory = getUserPaymentHistory;
