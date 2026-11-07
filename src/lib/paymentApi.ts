import type {
  CustomerApplication,
  ServiceQuote,
  PaymentRecord,
  PaymentReceipt,
} from './types';

export const PAYMENT_API_BASE_URL = (
  import.meta.env.VITE_PAYMENT_API_URL || 'http://localhost:8080'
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
  const res = await fetch(`${PAYMENT_API_BASE_URL}/api/v1/applications`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ schemeId, caseId, serviceRequired }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to create application (${res.status})`);
  }

  return res.json();
}

export async function getQuoteForApplication(applicationId: string): Promise<ServiceQuote> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/api/v1/applications/${applicationId}/quote`, {
    headers: getAuthHeaders(),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to get quote (${res.status})`);
  }

  return res.json();
}

export async function approveServiceQuote(quoteId: string): Promise<ServiceQuote> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/api/v1/quotes/${quoteId}/approve`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to approve quote (${res.status})`);
  }

  return res.json();
}

export async function createPaymentOrder(quoteId: string): Promise<{
  orderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  quote: ServiceQuote;
}> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/api/v1/payments/create-order`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ quoteId }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to create order (${res.status})`);
  }

  return res.json();
}

export async function verifyPayment(payload: {
  orderId: string;
  paymentId: string;
  signature: string;
}): Promise<{ success: boolean; receipt: PaymentReceipt }> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/api/v1/payments/verify`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Payment verification failed (${res.status})`);
  }

  return res.json();
}

export async function getPaymentHistory(): Promise<{
  payments: PaymentRecord[];
  applications: CustomerApplication[];
  quotes: ServiceQuote[];
}> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/api/v1/payments/history`, {
    headers: getAuthHeaders(),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to load payment history (${res.status})`);
  }

  return res.json();
}

