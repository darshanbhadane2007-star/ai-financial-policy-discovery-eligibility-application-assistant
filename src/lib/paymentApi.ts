import type {
  AdminPaymentSummary,
  CustomerApplication,
  PaymentReceipt,
  PaymentRecord,
  RefundRecord,
  ServiceQuote,
} from './types';

export const LEGAL_DISCLAIMER =
  'Service fee paid directly to SchemeGuide for application assistance, not a government fee. Government benefits and final approvals are determined solely by the respective government department.';

export const PAYMENT_API_BASE_URL = (
  import.meta.env.VITE_PAYMENT_API_URL ||
  import.meta.env.VITE_API_URL ||
  '/core'
).replace(/\/+$/, '');

export const RAZORPAY_CHECKOUT_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

export function formatPaiseToInr(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

export class PaymentApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'PaymentApiError';
    this.status = status;
    this.code = code;
  }
}

function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('schemeguide_token') || '';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function parseJsonOrThrow<T>(res: Response, fallbackMessage: string): Promise<T> {
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const message =
      (body && typeof body.error === 'string' && body.error) ||
      `${fallbackMessage} (HTTP ${res.status})`;
    throw new PaymentApiError(message, res.status, body?.code);
  }
  return body as T;
}

let razorpayScriptPromise: Promise<void> | null = null;

/**
 * Loads the official Razorpay Standard Checkout script once.
 */
export function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout requires a browser environment'));
  }
  if ((window as unknown as { Razorpay?: unknown }).Razorpay) {
    return Promise.resolve();
  }
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_CHECKOUT_SCRIPT_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => {
        razorpayScriptPromise = null;
        reject(new Error('Could not load Razorpay Checkout. Check your connection or ad blocker.'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_CHECKOUT_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      razorpayScriptPromise = null;
      reject(new Error('Could not load Razorpay Checkout. Check your connection or ad blocker.'));
    };
    document.body.appendChild(script);
  });

  return razorpayScriptPromise;
}

export interface RazorpayOrderResponse {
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
  quote: ServiceQuote;
}

export interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: string, handler: (response: any) => void) => void;
}

export interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: 'INR';
  name: string;
  description: string;
  image?: string;
  order_id: string;
  prefill?: { name?: string; email?: string; contact?: string };
  notes?: Record<string, string>;
  theme?: { color?: string };
  retry?: { enabled?: boolean; max_count?: number };
  timeout?: number;
  modal?: { ondismiss?: () => void; escape?: boolean; confirm_close?: boolean; backdropclose?: boolean };
  handler: (response: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => RazorpayCheckoutInstance;
  }
}

export async function createCustomerApplication(
  schemeId: string,
  caseId?: string,
  serviceRequired?: string,
  serviceId?: string
): Promise<{ application: CustomerApplication; quote: ServiceQuote }> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/api/v1/applications`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ schemeId, caseId, serviceRequired, serviceId }),
  });
  return parseJsonOrThrow(res, 'Unable to prepare service quotation');
}

export async function getQuoteForApplication(applicationId: string): Promise<ServiceQuote> {
  const res = await fetch(
    `${PAYMENT_API_BASE_URL}/api/v1/applications/${encodeURIComponent(applicationId)}/quote`,
    { headers: getAuthHeaders() }
  );
  return parseJsonOrThrow(res, 'Unable to load service quotation');
}

export async function approveServiceQuote(quoteId: string): Promise<ServiceQuote> {
  const res = await fetch(
    `${PAYMENT_API_BASE_URL}/api/v1/quotes/${encodeURIComponent(quoteId)}/approve`,
    {
      method: 'POST',
      headers: getAuthHeaders(),
    }
  );
  return parseJsonOrThrow(res, 'Unable to approve service quotation');
}

export async function createRazorpayOrder(params: {
  quoteId?: string;
  schemeId?: string;
  caseId?: string;
  serviceId?: string;
}): Promise<RazorpayOrderResponse> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/payments/razorpay/create-order`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow(res, 'Unable to create Razorpay order');
}

export async function verifyRazorpayPayment(payload: {
  orderId: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}): Promise<{ success: boolean; receipt: PaymentReceipt }> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/payments/razorpay/verify`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Payment signature verification failed');
}

export async function getPaymentStatus(paymentId: string): Promise<{
  payment: PaymentRecord;
  receipt?: PaymentReceipt;
  refunds: RefundRecord[];
}> {
  const res = await fetch(
    `${PAYMENT_API_BASE_URL}/payments/${encodeURIComponent(paymentId)}/status`,
    { headers: getAuthHeaders() }
  );
  return parseJsonOrThrow(res, 'Unable to load payment status');
}

export async function getUserPaymentHistory(): Promise<{
  payments: PaymentRecord[];
  applications: CustomerApplication[];
  quotes: ServiceQuote[];
  refunds: RefundRecord[];
}> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/payments/history`, {
    headers: getAuthHeaders(),
  });
  return parseJsonOrThrow(res, 'Unable to load payment history');
}

export const getPaymentHistory = getUserPaymentHistory;

export async function getAdminPaymentsOverview(): Promise<{
  summary: AdminPaymentSummary;
  payments: PaymentRecord[];
  refunds: RefundRecord[];
}> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/payments/admin/overview`, {
    headers: getAuthHeaders(),
  });
  return parseJsonOrThrow(res, 'Unable to load admin payment overview');
}

export async function initiateAdminRefund(
  paymentId: string,
  payload: { amountPaise?: number; reason?: string; idempotencyKey?: string }
): Promise<{ payment: PaymentRecord; refund: RefundRecord }> {
  const res = await fetch(
    `${PAYMENT_API_BASE_URL}/payments/${encodeURIComponent(paymentId)}/refund`,
    {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    }
  );
  return parseJsonOrThrow(res, 'Unable to initiate refund');
}
