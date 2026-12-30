import crypto from 'crypto';
import type {
  CustomerApplication,
  PaymentReceipt,
  PaymentRecord,
  RefundRecord,
  ServiceQuote,
} from '../types';
import { pool } from '../db';
import {
  assertRazorpayKeyModeSafety,
  getRazorpayClient,
  getRazorpayKeyId,
  getRazorpayMode,
  hasRealRazorpayCredentials,
  isProduction,
  isSandboxMockAllowed,
} from './razorpay.client';
import {
  calculatePackageTotals,
  formatPaise,
  LEGAL_DISCLAIMER,
  PaymentError,
  resolveServicePackage,
  type AdminPaymentSummary,
  type CreateRazorpayOrderResult,
} from './payment.types';

// In-memory stores used only for local dev/unit testing when PostgreSQL is unavailable
export const applicationsStore = new Map<string, CustomerApplication>();
export const quotesStore = new Map<string, ServiceQuote>();
export const paymentsStore = new Map<string, PaymentRecord>();
export const refundsStore = new Map<string, RefundRecord>();
export const auditLogsStore: Array<{
  id: string;
  paymentId?: string;
  actorId: string;
  actorRole: string;
  action: string;
  details: Record<string, unknown>;
  createdAt: string;
}> = [];
export const webhookEventsStore = new Set<string>();

export const isProdStrictDb = () => isProduction();

export function mapPaymentRow(r: Record<string, any>): PaymentRecord {
  return {
    id: r.id,
    applicationId: r.application_id,
    quoteId: r.quote_id,
    userId: r.user_id,
    serviceId: r.service_id || undefined,
    internalOrderRef: r.internal_order_ref || undefined,
    gateway: r.gateway || 'RAZORPAY',
    razorpayOrderId: r.razorpay_order_id,
    razorpayPaymentId: r.razorpay_payment_id || undefined,
    amountPaise: Number(r.amount_paise),
    currency: r.currency || 'INR',
    providerStatus: r.provider_status || undefined,
    status: r.status,
    refundStatus: r.refund_status || 'NONE',
    refundedAmountPaise: Number(r.refunded_amount_paise || 0),
    razorpaySignatureVerified: Boolean(r.razorpay_signature_verified),
    mode: r.mode === 'live' ? 'live' : 'test',
    receiptNumber: r.receipt_number || undefined,
    paymentMethod: r.payment_method || undefined,
    verifiedAt: r.verified_at ? new Date(r.verified_at).toISOString() : undefined,
    capturedAt: r.captured_at ? new Date(r.captured_at).toISOString() : undefined,
    orderPaidAt: r.order_paid_at ? new Date(r.order_paid_at).toISOString() : undefined,
    failureReason: r.failure_reason || undefined,
    metadata: r.metadata && typeof r.metadata === 'object' ? r.metadata : undefined,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

export function mapQuoteRow(r: Record<string, any>): ServiceQuote {
  return {
    id: r.id,
    applicationId: r.application_id,
    userId: r.user_id,
    items: Array.isArray(r.items) ? r.items : [],
    subtotalPaise: Number(r.subtotal_paise),
    taxPaise: Number(r.tax_paise),
    totalPaise: Number(r.total_paise),
    currency: r.currency || 'INR',
    status: r.status,
    approvedAt: r.approved_at ? new Date(r.approved_at).toISOString() : undefined,
    expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : new Date().toISOString(),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  };
}

export function mapApplicationRow(r: Record<string, any>): CustomerApplication {
  return {
    id: r.id,
    userId: r.user_id,
    schemeId: r.scheme_id,
    caseId: r.case_id || undefined,
    applicationStatus: r.application_status,
    serviceRequired: r.service_required,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

export function mapRefundRow(r: Record<string, any>): RefundRecord {
  return {
    id: r.id,
    paymentId: r.payment_id,
    razorpayRefundId: r.razorpay_refund_id || undefined,
    razorpayPaymentId: r.razorpay_payment_id || undefined,
    amountPaise: Number(r.amount_paise),
    currency: r.currency || 'INR',
    status: r.status,
    reason: r.reason || undefined,
    idempotencyKey: r.idempotency_key || undefined,
    initiatedBy: r.initiated_by,
    providerStatus: r.provider_status || undefined,
    errorMessage: r.error_message || undefined,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

export async function writeAuditLog(entry: {
  paymentId?: string;
  actorId: string;
  actorRole: string;
  action: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  const record = {
    id: `aud_${crypto.randomUUID()}`,
    paymentId: entry.paymentId,
    actorId: entry.actorId,
    actorRole: entry.actorRole,
    action: entry.action,
    details: entry.details || {},
    createdAt: new Date().toISOString(),
  };
  auditLogsStore.push(record);
  try {
    await pool.query(
      `INSERT INTO payment_audit_logs (id, payment_id, actor_id, actor_role, action, details, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        record.id,
        record.paymentId || null,
        record.actorId,
        record.actorRole,
        record.action,
        JSON.stringify(record.details),
        record.createdAt,
      ]
    );
  } catch (err) {
    console.warn('[DB] writeAuditLog skipped:', (err as Error).message);
  }
}

export function cachePayment(payment: PaymentRecord): void {
  paymentsStore.set(payment.id, payment);
  paymentsStore.set(payment.razorpayOrderId, payment);
  if (payment.razorpayPaymentId) paymentsStore.set(payment.razorpayPaymentId, payment);
}

export async function loadQuote(quoteId: string, userId: string): Promise<ServiceQuote | undefined> {
  try {
    const res = await pool.query(
      `SELECT * FROM service_quotes WHERE id = $1 AND user_id = $2 LIMIT 1`,
      [quoteId, userId]
    );
    if (res.rows.length > 0) {
      const q = mapQuoteRow(res.rows[0]);
      quotesStore.set(q.id, q);
      return q;
    }
  } catch (err) {
    console.warn('[DB] loadQuote error:', (err as Error).message);
    if (isProdStrictDb()) throw new PaymentError('Database unavailable', 503, 'DB_UNAVAILABLE');
  }
  const mem = quotesStore.get(quoteId);
  return mem && mem.userId === userId ? mem : undefined;
}

export async function loadApplication(
  applicationId: string,
  userId?: string
): Promise<CustomerApplication | undefined> {
  try {
    const params: any[] = [applicationId];
    let sql = `SELECT * FROM customer_applications WHERE id = $1`;
    if (userId) {
      sql += ` AND user_id = $2`;
      params.push(userId);
    }
    sql += ` LIMIT 1`;
    const res = await pool.query(sql, params);
    if (res.rows.length > 0) {
      const app = mapApplicationRow(res.rows[0]);
      applicationsStore.set(app.id, app);
      return app;
    }
  } catch (err) {
    console.warn('[DB] loadApplication error:', (err as Error).message);
    if (isProdStrictDb()) throw new PaymentError('Database unavailable', 503, 'DB_UNAVAILABLE');
  }
  const mem = applicationsStore.get(applicationId);
  return mem && (!userId || mem.userId === userId) ? mem : undefined;
}

export async function loadPaymentByOrderOrId(
  identifier: string,
  userId?: string
): Promise<PaymentRecord | undefined> {
  try {
    const params: any[] = [identifier];
    let sql = `SELECT * FROM payments WHERE (id = $1 OR razorpay_order_id = $1 OR razorpay_payment_id = $1)`;
    if (userId) {
      sql += ` AND user_id = $2`;
      params.push(userId);
    }
    sql += ` LIMIT 1`;
    const res = await pool.query(sql, params);
    if (res.rows.length > 0) {
      const p = mapPaymentRow(res.rows[0]);
      cachePayment(p);
      return p;
    }
  } catch (err) {
    console.warn('[DB] loadPaymentByOrderOrId error:', (err as Error).message);
    if (isProdStrictDb()) throw new PaymentError('Database unavailable', 503, 'DB_UNAVAILABLE');
  }
  const mem = paymentsStore.get(identifier);
  return mem && (!userId || mem.userId === userId) ? mem : undefined;
}

export async function createCustomerApplication(params: {
  userId: string;
  schemeId: string;
  caseId?: string;
  serviceId?: string;
  serviceRequired?: string;
}): Promise<{ application: CustomerApplication; quote: ServiceQuote }> {
  const pkg = resolveServicePackage(params.serviceId);
  const { subtotalPaise, taxPaise, totalPaise } = calculatePackageTotals(pkg);

  const appId = `app_${crypto.randomUUID()}`;
  const quoteId = `quote_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const application: CustomerApplication = {
    id: appId,
    userId: params.userId,
    schemeId: params.schemeId,
    caseId: params.caseId,
    applicationStatus: 'QUOTED',
    serviceRequired: params.serviceRequired || pkg.title,
    createdAt: now,
    updatedAt: now,
  };

  const quote: ServiceQuote = {
    id: quoteId,
    applicationId: appId,
    userId: params.userId,
    items: pkg.items.map((i) => ({ ...i })),
    subtotalPaise,
    taxPaise,
    totalPaise,
    currency: 'INR',
    status: 'ISSUED',
    expiresAt,
    createdAt: now,
  };

  // Persist to DB before caching in memory in production
  try {
    await pool.query(
      `INSERT INTO customer_applications (id, user_id, scheme_id, case_id, application_status, service_required, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO NOTHING`,
      [
        application.id,
        application.userId,
        application.schemeId,
        application.caseId || null,
        application.applicationStatus,
        application.serviceRequired,
        application.createdAt,
        application.updatedAt,
      ]
    );
    await pool.query(
      `INSERT INTO service_quotes (id, application_id, user_id, items, subtotal_paise, tax_paise, total_paise, currency, status, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (id) DO NOTHING`,
      [
        quote.id,
        quote.applicationId,
        quote.userId,
        JSON.stringify(quote.items),
        quote.subtotalPaise,
        quote.taxPaise,
        quote.totalPaise,
        quote.currency,
        quote.status,
        quote.expiresAt,
        quote.createdAt,
      ]
    );
  } catch (err) {
    console.warn('[DB] createCustomerApplication error:', (err as Error).message);
    if (isProdStrictDb()) {
      throw new PaymentError('Database unavailable: unable to persist application quote', 503, 'DB_UNAVAILABLE');
    }
  }

  applicationsStore.set(appId, application);
  quotesStore.set(quoteId, quote);
  return { application, quote };
}

export async function getQuoteForApplication(
  applicationId: string,
  userId: string
): Promise<ServiceQuote> {
  try {
    const res = await pool.query(
      `SELECT * FROM service_quotes WHERE application_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 1`,
      [applicationId, userId]
    );
    if (res.rows.length > 0) {
      const q = mapQuoteRow(res.rows[0]);
      quotesStore.set(q.id, q);
      return q;
    }
  } catch (err) {
    console.warn('[DB] getQuoteForApplication error:', (err as Error).message);
    if (isProdStrictDb()) throw new PaymentError('Database unavailable', 503, 'DB_UNAVAILABLE');
  }
  for (const q of quotesStore.values()) {
    if (q.applicationId === applicationId && q.userId === userId) return q;
  }
  throw new PaymentError('Service quote not found or access denied', 404, 'QUOTE_NOT_FOUND');
}

export async function approveServiceQuote(
  quoteId: string,
  userId: string
): Promise<ServiceQuote> {
  const quote = await loadQuote(quoteId, userId);
  if (!quote) {
    throw new PaymentError('Quote not found or access denied', 404, 'QUOTE_NOT_FOUND');
  }
  if (new Date(quote.expiresAt).getTime() < Date.now()) {
    quote.status = 'EXPIRED';
    throw new PaymentError('Quote has expired. Please request a new quote.', 400, 'QUOTE_EXPIRED');
  }
  if (quote.status === 'PAID') {
    throw new PaymentError('Quote is already paid', 409, 'QUOTE_ALREADY_PAID');
  }
  if (quote.status === 'CANCELLED' || quote.status === 'EXPIRED') {
    throw new PaymentError(`Quote cannot be approved in status: ${quote.status}`, 400, 'INVALID_QUOTE_STATUS');
  }
  if (quote.status === 'APPROVED') {
    return quote;
  }

  const now = new Date().toISOString();
  try {
    await pool.query(
      `UPDATE service_quotes SET status = 'APPROVED', approved_at = $1 WHERE id = $2 AND user_id = $3 AND status = 'ISSUED'`,
      [now, quoteId, userId]
    );
    await pool.query(
      `UPDATE customer_applications SET application_status = 'PAYMENT_PENDING', updated_at = $1 WHERE id = $2 AND user_id = $3`,
      [now, quote.applicationId, userId]
    );
  } catch (err) {
    console.warn('[DB] approveServiceQuote error:', (err as Error).message);
    if (isProdStrictDb()) {
      throw new PaymentError('Database unavailable: unable to approve quote', 503, 'DB_UNAVAILABLE');
    }
  }

  quote.status = 'APPROVED';
  quote.approvedAt = now;
  const app = applicationsStore.get(quote.applicationId);
  if (app) {
    app.applicationStatus = 'PAYMENT_PENDING';
    app.updatedAt = now;
  }
  return quote;
}

/**
 * Creates a fresh Razorpay Order strictly on the server using trusted pricing.
 * Never accepts an amount or currency from the client.
 */
export async function createRazorpayOrder(params: {
  userId: string;
  quoteId?: string;
  schemeId?: string;
  caseId?: string;
  serviceId?: string;
}): Promise<CreateRazorpayOrderResult> {
  assertRazorpayKeyModeSafety();
  const mode = getRazorpayMode();

  let quote: ServiceQuote | undefined;
  let application: CustomerApplication | undefined;
  const resolvedService = resolveServicePackage(params.serviceId);

  if (params.quoteId) {
    quote = await loadQuote(params.quoteId, params.userId);
    if (!quote) {
      throw new PaymentError('Quote not found or access denied', 404, 'QUOTE_NOT_FOUND');
    }
    if (quote.status !== 'APPROVED') {
      throw new PaymentError(
        `Quote cannot be paid in status: ${quote.status}. Please approve the quote first.`,
        400,
        'QUOTE_NOT_APPROVED'
      );
    }
    if (new Date(quote.expiresAt).getTime() < Date.now()) {
      quote.status = 'EXPIRED';
      throw new PaymentError('Quote has expired', 400, 'QUOTE_EXPIRED');
    }
    application = await loadApplication(quote.applicationId, params.userId);
  } else {
    // Allow direct service checkout from frontend by creating & approving server quote atomically
    if (!params.schemeId || typeof params.schemeId !== 'string' || params.schemeId.trim().length > 120) {
      throw new PaymentError('Valid quoteId or schemeId is required', 400, 'MISSING_QUOTE_OR_SCHEME');
    }
    const created = await createCustomerApplication({
      userId: params.userId,
      schemeId: params.schemeId.trim(),
      caseId: params.caseId,
      serviceId: resolvedService.serviceId,
      serviceRequired: resolvedService.title,
    });
    application = created.application;
    quote = await approveServiceQuote(created.quote.id, params.userId);
  }

  if (!Number.isInteger(quote.totalPaise) || quote.totalPaise < 100) {
    throw new PaymentError('Order amount must be at least 100 paise (₹1.00)', 400, 'INVALID_AMOUNT');
  }
  if (quote.currency !== 'INR') {
    throw new PaymentError('Only INR currency is supported', 400, 'INVALID_CURRENCY');
  }

  const internalOrderRef = `sg_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  const receiptNumber = `SG-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  let razorpayOrderId: string;
  let providerStatus = 'created';

  if (hasRealRazorpayCredentials()) {
    const client = getRazorpayClient();
    const rzpOrder = await client.orders.create({
      amount: quote.totalPaise,
      currency: 'INR',
      receipt: internalOrderRef.slice(0, 40),
      notes: {
        internal_order_ref: internalOrderRef,
        quote_id: quote.id,
        application_id: quote.applicationId,
        service_id: resolvedService.serviceId,
        user_id: params.userId,
        mode,
      },
    });
    razorpayOrderId = rzpOrder.id;
    providerStatus = String(rzpOrder.status || 'created');
  } else if (isSandboxMockAllowed()) {
    razorpayOrderId = `order_test_${crypto.randomBytes(8).toString('hex')}`;
  } else {
    throw new PaymentError('Razorpay API credentials are not configured', 503, 'GATEWAY_UNCONFIGURED');
  }

  const now = new Date().toISOString();
  const payment: PaymentRecord = {
    id: `pay_${crypto.randomUUID()}`,
    applicationId: quote.applicationId,
    quoteId: quote.id,
    userId: params.userId,
    serviceId: resolvedService.serviceId,
    internalOrderRef,
    gateway: 'RAZORPAY',
    razorpayOrderId,
    amountPaise: quote.totalPaise,
    currency: 'INR',
    providerStatus,
    status: 'CREATED',
    refundStatus: 'NONE',
    refundedAmountPaise: 0,
    razorpaySignatureVerified: false,
    mode,
    receiptNumber,
    metadata: {
      schemeId: application?.schemeId || params.schemeId || '',
      serviceTitle: resolvedService.title,
    },
    createdAt: now,
    updatedAt: now,
  };

  // Persist internal order BEFORE returning checkout details
  try {
    await pool.query(
      `INSERT INTO payments (
        id, application_id, quote_id, user_id, service_id, internal_order_ref,
        gateway, razorpay_order_id, amount_paise, currency, provider_status,
        status, refund_status, refunded_amount_paise, razorpay_signature_verified,
        mode, receipt_number, metadata, created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        'RAZORPAY', $7, $8, 'INR', $9,
        'CREATED', 'NONE', 0, false,
        $10, $11, $12, $13, $13
      )`,
      [
        payment.id,
        payment.applicationId,
        payment.quoteId,
        payment.userId,
        payment.serviceId,
        payment.internalOrderRef,
        payment.razorpayOrderId,
        payment.amountPaise,
        payment.providerStatus,
        payment.mode,
        payment.receiptNumber,
        JSON.stringify(payment.metadata || {}),
        now,
      ]
    );
  } catch (err) {
    console.warn('[DB] createRazorpayOrder error:', (err as Error).message);
    if (isProdStrictDb()) {
      throw new PaymentError('Database unavailable: unable to persist payment order', 503, 'DB_UNAVAILABLE');
    }
  }

  cachePayment(payment);
  await writeAuditLog({
    paymentId: payment.id,
    actorId: params.userId,
    actorRole: 'user',
    action: 'ORDER_CREATED',
    details: {
      razorpayOrderId,
      internalOrderRef,
      amountPaise: payment.amountPaise,
      currency: payment.currency,
      mode,
    },
  });

  return {
    paymentId: payment.id,
    internalOrderRef,
    razorpayOrderId,
    orderId: razorpayOrderId,
    amount: quote.totalPaise,
    amountPaise: quote.totalPaise,
    currency: 'INR',
    keyId: getRazorpayKeyId(),
    mode,
    merchantName: 'SchemeGuide',
    description: `${resolvedService.title} (Service Fee)`,
    quoteId: quote.id,
    applicationId: quote.applicationId,
    serviceId: resolvedService.serviceId,
    quote,
  };
}

export async function getPaymentStatus(
  identifier: string,
  userId: string,
  isAdmin: boolean
): Promise<{ payment: PaymentRecord; receipt?: PaymentReceipt; refunds: RefundRecord[] }> {
  const payment = await loadPaymentByOrderOrId(identifier, isAdmin ? undefined : userId);
  if (!payment) {
    throw new PaymentError('Payment not found or access denied', 404, 'PAYMENT_NOT_FOUND');
  }

  let refunds: RefundRecord[] = [];
  try {
    const res = await pool.query(
      `SELECT * FROM payment_refunds WHERE payment_id = $1 ORDER BY created_at DESC`,
      [payment.id]
    );
    refunds = res.rows.map(mapRefundRow);
  } catch {
    refunds = Array.from(refundsStore.values()).filter((r) => r.paymentId === payment.id);
  }

  let receipt: PaymentReceipt | undefined;
  if (
    payment.status === 'CAPTURED' ||
    payment.status === 'REFUND_PENDING' ||
    payment.status === 'PARTIALLY_REFUNDED' ||
    payment.status === 'REFUNDED'
  ) {
    const quote = await loadQuote(payment.quoteId, payment.userId).catch(() => undefined);
    const app = await loadApplication(payment.applicationId, payment.userId).catch(() => undefined);
    receipt = generateReceipt(payment, quote, app);
  }

  return { payment, receipt, refunds };
}

export async function getUserPaymentHistory(userId: string): Promise<{
  payments: PaymentRecord[];
  applications: CustomerApplication[];
  quotes: ServiceQuote[];
  refunds: RefundRecord[];
}> {
  try {
    const [payRes, appRes, quoteRes, refRes] = await Promise.all([
      pool.query(`SELECT * FROM payments WHERE user_id = $1 ORDER BY created_at DESC`, [userId]),
      pool.query(`SELECT * FROM customer_applications WHERE user_id = $1 ORDER BY created_at DESC`, [userId]),
      pool.query(`SELECT * FROM service_quotes WHERE user_id = $1 ORDER BY created_at DESC`, [userId]),
      pool.query(
        `SELECT r.* FROM payment_refunds r
         INNER JOIN payments p ON p.id = r.payment_id
         WHERE p.user_id = $1
         ORDER BY r.created_at DESC`,
        [userId]
      ),
    ]);
    return {
      payments: payRes.rows.map(mapPaymentRow),
      applications: appRes.rows.map(mapApplicationRow),
      quotes: quoteRes.rows.map(mapQuoteRow),
      refunds: refRes.rows.map(mapRefundRow),
    };
  } catch (err) {
    console.warn('[DB] getUserPaymentHistory error:', (err as Error).message);
    if (isProdStrictDb()) {
      throw new PaymentError('Database unavailable: unable to load payment history', 503, 'DB_UNAVAILABLE');
    }
  }

  const seen = new Set<string>();
  const payments: PaymentRecord[] = [];
  for (const p of paymentsStore.values()) {
    if (p.userId === userId && !seen.has(p.id)) {
      seen.add(p.id);
      payments.push(p);
    }
  }
  const paymentIds = new Set(payments.map((p) => p.id));
  return {
    payments: payments.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    applications: Array.from(applicationsStore.values()).filter((a) => a.userId === userId),
    quotes: Array.from(quotesStore.values()).filter((q) => q.userId === userId),
    refunds: Array.from(refundsStore.values()).filter((r) => paymentIds.has(r.paymentId)),
  };
}

export async function getAdminPaymentsOverview(): Promise<{
  summary: AdminPaymentSummary;
  payments: PaymentRecord[];
  refunds: RefundRecord[];
}> {
  let payments: PaymentRecord[] = [];
  let refunds: RefundRecord[] = [];

  try {
    const [payRes, refRes] = await Promise.all([
      pool.query(`SELECT * FROM payments ORDER BY created_at DESC LIMIT 200`),
      pool.query(`SELECT * FROM payment_refunds ORDER BY created_at DESC LIMIT 200`),
    ]);
    payments = payRes.rows.map(mapPaymentRow);
    refunds = refRes.rows.map(mapRefundRow);
  } catch (err) {
    console.warn('[DB] getAdminPaymentsOverview error:', (err as Error).message);
    if (isProdStrictDb()) {
      throw new PaymentError('Database unavailable: unable to load admin overview', 503, 'DB_UNAVAILABLE');
    }
    const seen = new Set<string>();
    for (const p of paymentsStore.values()) {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        payments.push(p);
      }
    }
    payments.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    refunds = Array.from(refundsStore.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  let capturedCount = 0;
  let failedCount = 0;
  let pendingCount = 0;
  let refundedCount = 0;
  let partiallyRefundedCount = 0;
  let grossCapturedPaise = 0;
  let totalRefundedPaise = 0;

  for (const p of payments) {
    if (p.status === 'CAPTURED') {
      capturedCount += 1;
      grossCapturedPaise += p.amountPaise;
    } else if (p.status === 'FAILED') {
      failedCount += 1;
    } else if (p.status === 'CREATED' || p.status === 'PENDING' || p.status === 'AUTHORIZED') {
      pendingCount += 1;
    } else if (p.status === 'REFUNDED') {
      refundedCount += 1;
      grossCapturedPaise += p.amountPaise;
    } else if (p.status === 'PARTIALLY_REFUNDED' || p.status === 'REFUND_PENDING') {
      partiallyRefundedCount += 1;
      grossCapturedPaise += p.amountPaise;
    }
    totalRefundedPaise += p.refundedAmountPaise || 0;
  }

  return {
    summary: {
      totalTransactions: payments.length,
      capturedCount,
      failedCount,
      pendingCount,
      refundedCount,
      partiallyRefundedCount,
      grossCapturedPaise,
      totalRefundedPaise,
      netCollectedPaise: Math.max(0, grossCapturedPaise - totalRefundedPaise),
      currency: 'INR',
    },
    payments,
    refunds,
  };
}

export async function reconcilePendingPayments(
  maxAgeMinutes = 30
): Promise<{ expiredCount: number; cutoffIso: string }> {
  const safeMinutes = Math.max(5, Math.min(24 * 60, Math.floor(maxAgeMinutes)));
  const cutoffMs = Date.now() - safeMinutes * 60 * 1000;
  const cutoffIso = new Date(cutoffMs).toISOString();
  const nowIso = new Date().toISOString();
  const reason = `Checkout expired after ${safeMinutes} minutes without confirmation`;

  let expiredCount = 0;
  const seen = new Set<string>();
  for (const p of paymentsStore.values()) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    if (
      (p.status === 'CREATED' || p.status === 'PENDING') &&
      new Date(p.createdAt).getTime() <= cutoffMs
    ) {
      p.status = 'FAILED';
      p.failureReason = reason;
      p.updatedAt = nowIso;
      expiredCount += 1;
    }
  }

  try {
    const res = await pool.query(
      `UPDATE payments
       SET status = 'FAILED', failure_reason = $1, updated_at = $2
       WHERE status IN ('CREATED', 'PENDING') AND created_at <= $3`,
      [reason, nowIso, cutoffIso]
    );
    if (typeof res.rowCount === 'number' && res.rowCount > expiredCount) {
      expiredCount = res.rowCount;
    }
  } catch (err) {
    console.warn('[DB] reconcilePendingPayments error:', (err as Error).message);
    if (isProdStrictDb()) {
      throw new PaymentError('Database unavailable: unable to reconcile pending payments', 503, 'DB_UNAVAILABLE');
    }
  }

  return { expiredCount, cutoffIso };
}

export function generateReceipt(
  payment: PaymentRecord,
  quote?: ServiceQuote,
  application?: CustomerApplication
): PaymentReceipt {
  const items = quote?.items || [];
  const subtotalPaise = quote?.subtotalPaise ?? payment.amountPaise;
  const taxPaise = quote?.taxPaise ?? 0;
  const totalPaise = quote?.totalPaise ?? payment.amountPaise;

  return {
    paymentId: payment.id,
    receiptNumber: payment.receiptNumber,
    orderId: payment.razorpayOrderId,
    razorpayOrderId: payment.razorpayOrderId,
    razorpayPaymentId: payment.razorpayPaymentId,
    amountPaise: payment.amountPaise,
    amountInr: formatPaise(payment.amountPaise),
    currency: payment.currency,
    paymentStatus: payment.status,
    providerStatus: payment.providerStatus,
    refundStatus: payment.refundStatus,
    refundedAmountPaise: payment.refundedAmountPaise,
    mode: payment.mode,
    applicationStatus: application?.applicationStatus || 'PAID',
    schemeId: application?.schemeId || String(payment.metadata?.schemeId || 'UNKNOWN'),
    paymentMethod: payment.paymentMethod,
    paidAt: payment.capturedAt || payment.verifiedAt || payment.updatedAt,
    items,
    subtotalInr: formatPaise(subtotalPaise),
    taxInr: formatPaise(taxPaise),
    totalInr: formatPaise(totalPaise),
    legalDisclaimer: LEGAL_DISCLAIMER,
  };
}
