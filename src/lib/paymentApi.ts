import type {
  AdminPaymentSummary,
  CustomerApplication,
  PaymentReceipt,
  PaymentRecord,
  RefundRecord,
  ServiceQuote,
} from './types';

export const LEGAL_DISCLAIMER =
  'Service fee paid directly to SchemeGuide for optional application assistance, not a government fee. Government benefits and final approvals are determined solely by the respective government department.';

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
  let body: Record<string, unknown> | null = null;
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const message =
      (body && typeof body.error === 'string' && body.error) ||
      `${fallbackMessage} (HTTP ${res.status})`;
    const code = body && typeof body.code === 'string' ? body.code : undefined;
    throw new PaymentApiError(message, res.status, code);
  }
  return body as unknown as T;
}

let razorpayScriptPromise: Promise<void> | null = null;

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

export interface PaymentSettingsDTO {
  freeMode: boolean;
  paidServicesEnabled: boolean;
  razorpayEnabled: boolean;
  gstRatePct: number;
  currency: 'INR';
  legalDisclaimer: string;
  refundPolicy: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface ServiceCatalogDTO {
  serviceId: string;
  category: string;
  title: string;
  description: string;
  basePricePaise: number;
  discountPaise: number;
  taxable: boolean;
  taxRatePct: number | null;
  isActive: boolean;
  isFeeWaived: boolean;
  activationRule: 'ON_PAYMENT_VERIFIED' | 'FREE_IMMEDIATE' | 'ADMIN_APPROVAL';
  sortOrder?: number;
  subtotalPaise?: number;
  taxPaise?: number;
  totalPaise?: number;
  freeReason?: 'FREE_MODE' | 'FEE_WAIVED' | 'COUPON_100' | null;
  updatedAt?: string;
}

export interface ComputedPricingDTO {
  serviceId: string;
  title: string;
  category: string;
  description: string;
  basePricePaise: number;
  serviceDiscountPaise: number;
  couponCode: string | null;
  couponDiscountPaise: number;
  discountPaise: number;
  subtotalPaise: number;
  taxRatePct: number;
  taxPaise: number;
  totalPaise: number;
  currency: 'INR';
  freeReason: 'FREE_MODE' | 'FEE_WAIVED' | 'COUPON_100' | null;
  entitlementSource: 'RAZORPAY_VERIFIED' | 'FREE_MODE' | 'FEE_WAIVED' | 'COUPON_100';
  items: Array<{ description: string; amountPaise: number; category: string }>;
}

export interface PaymentCouponDTO {
  code: string;
  description: string;
  discountType: 'PERCENT' | 'FLAT_PAISE';
  discountValue: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  maxRedemptions: number | null;
  redemptionsCount: number;
  serviceId: string | null;
  isActive: boolean;
  expiresAt: string | null;
  updatedAt?: string;
}

export interface PricingAuditLogDTO {
  id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  actor_id: string;
  actor_email?: string | null;
  before_state?: unknown;
  after_state?: unknown;
  created_at: string;
}

export interface ServiceEntitlementDTO {
  id: string;
  userId: string;
  schemeId: string;
  serviceId: string;
  applicationId?: string;
  paymentId?: string;
  source: 'RAZORPAY_VERIFIED' | 'FREE_MODE' | 'FEE_WAIVED' | 'COUPON_100';
  status: 'ACTIVE' | 'REVOKED';
  grantedAt: string;
  revokedAt?: string;
}

export interface RevenueByServiceRow {
  serviceId: string;
  paidOrders: number;
  grossPaise: number;
  refundedPaise: number;
}

export interface ExtendedAdminPaymentSummary extends AdminPaymentSummary {
  revenueByService?: RevenueByServiceRow[];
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
  reused?: boolean;
}

export interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: string, handler: (response: unknown) => void) => void;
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

export async function getPaymentServices(): Promise<{
  settings: PaymentSettingsDTO;
  razorpayConfigured: boolean;
  services: ServiceCatalogDTO[];
}> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/payments/services`, {
    headers: getAuthHeaders(),
  });
  return parseJsonOrThrow(res, 'Unable to load service pricing catalog');
}

export async function previewServiceQuote(
  serviceId: string,
  couponCode?: string
): Promise<{ settings: PaymentSettingsDTO; pricing: ComputedPricingDTO }> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/payments/quote/preview`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ serviceId, couponCode: couponCode?.trim() || undefined }),
  });
  return parseJsonOrThrow(res, 'Unable to calculate quote');
}

export async function claimFreeService(params: {
  schemeId: string;
  serviceId: string;
  couponCode?: string;
}): Promise<{
  success: boolean;
  freeAccess: boolean;
  reason: string | null;
  entitlement: ServiceEntitlementDTO;
  applicationId: string;
}> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/payments/free-claim`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(params),
  });
  return parseJsonOrThrow(res, 'Unable to activate free service');
}

export async function getUserEntitlements(): Promise<{ entitlements: ServiceEntitlementDTO[] }> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/payments/entitlements`, {
    headers: getAuthHeaders(),
  });
  return parseJsonOrThrow(res, 'Unable to load unlocked services');
}

export async function createCustomerApplication(
  schemeId: string,
  caseId?: string,
  serviceRequired?: string,
  serviceId?: string,
  couponCode?: string
): Promise<{
  application: CustomerApplication;
  quote: ServiceQuote;
  settings?: PaymentSettingsDTO;
  freeAccess?: boolean;
  freeReason?: string | null;
}> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/api/v1/applications`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ schemeId, caseId, serviceRequired, serviceId, couponCode }),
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
  couponCode?: string;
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
}): Promise<{ success: boolean; entitlement?: ServiceEntitlementDTO; receipt: PaymentReceipt }> {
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
  entitlements?: ServiceEntitlementDTO[];
}> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/payments/history`, {
    headers: getAuthHeaders(),
  });
  return parseJsonOrThrow(res, 'Unable to load payment history');
}

export const getPaymentHistory = getUserPaymentHistory;

export async function getAdminPaymentsOverview(filters?: {
  from?: string;
  to?: string;
}): Promise<{
  summary: ExtendedAdminPaymentSummary;
  payments: PaymentRecord[];
  refunds: RefundRecord[];
}> {
  const qs = new URLSearchParams();
  if (filters?.from) qs.set('from', filters.from);
  if (filters?.to) qs.set('to', filters.to);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  const res = await fetch(`${PAYMENT_API_BASE_URL}/payments/admin/overview${query}`, {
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

export async function getAdminPricingConfig(): Promise<{
  settings: PaymentSettingsDTO;
  services: ServiceCatalogDTO[];
  coupons: PaymentCouponDTO[];
  auditLogs: PricingAuditLogDTO[];
}> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/payments/admin/pricing`, {
    headers: getAuthHeaders(),
  });
  return parseJsonOrThrow(res, 'Unable to load pricing configuration');
}

export async function updateAdminPaymentSettings(
  patch: Partial<PaymentSettingsDTO>
): Promise<{ settings: PaymentSettingsDTO }> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/payments/admin/settings`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify(patch),
  });
  return parseJsonOrThrow(res, 'Unable to update payment settings');
}

export async function createAdminService(
  payload: Omit<ServiceCatalogDTO, 'updatedAt'>
): Promise<{ service: ServiceCatalogDTO }> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/payments/admin/services`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Unable to create service');
}

export async function updateAdminService(
  serviceId: string,
  patch: Partial<ServiceCatalogDTO>
): Promise<{ service: ServiceCatalogDTO }> {
  const res = await fetch(
    `${PAYMENT_API_BASE_URL}/payments/admin/services/${encodeURIComponent(serviceId)}`,
    {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(patch),
    }
  );
  return parseJsonOrThrow(res, 'Unable to update service');
}

export async function createAdminCoupon(payload: {
  code: string;
  description?: string;
  discountType: 'PERCENT' | 'FLAT_PAISE';
  discountValue: number;
  maxDiscountPaise?: number | null;
  minOrderPaise?: number;
  maxRedemptions?: number | null;
  serviceId?: string | null;
  isActive?: boolean;
  expiresAt?: string | null;
}): Promise<{ coupon: PaymentCouponDTO }> {
  const res = await fetch(`${PAYMENT_API_BASE_URL}/payments/admin/coupons`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Unable to create coupon');
}

export async function updateAdminCoupon(
  code: string,
  patch: { isActive?: boolean; description?: string; expiresAt?: string | null }
): Promise<{ coupon: PaymentCouponDTO }> {
  const res = await fetch(
    `${PAYMENT_API_BASE_URL}/payments/admin/coupons/${encodeURIComponent(code)}`,
    {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(patch),
    }
  );
  return parseJsonOrThrow(res, 'Unable to update coupon');
}
