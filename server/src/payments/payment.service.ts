import crypto from 'crypto';
import { razorpayClient, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET } from './razorpay';
import {
  createYoupiPaymentSession,
  submitYoupiManualUtr,
  verifyYoupiWebhookSignature,
  YOUPI_MERCHANT_KEY,
  YOUPI_PAYEE_VPA,
  YOUPI_PAYEE_NAME,
} from './youpi';
import type {
  CustomerApplication,
  ServiceQuote,
  PaymentRecord,
  PaymentReceipt,
  QuoteItem,
} from '../types';
import { pool, withClient } from '../db';

// ---------------------------------------------------------------------------
// In-memory fallback stores for local dev/testing
// ---------------------------------------------------------------------------
const applicationsStore = new Map<string, CustomerApplication>();
const quotesStore = new Map<string, ServiceQuote>();
const paymentsStore = new Map<string, PaymentRecord>();
const webhookEventsStore = new Set<string>();

const isProdStrictDb = () => process.env.NODE_ENV === 'production';

export const LEGAL_DISCLAIMER =
  'Service fee paid to SchemeGuide for application assistance. Government scheme approval is determined solely by the respective government department.';

export function formatPaise(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

// ---------------------------------------------------------------------------
// 1. Applications & Quotation Generation
// ---------------------------------------------------------------------------

export async function createCustomerApplication(params: {
  userId: string;
  schemeId: string;
  caseId?: string;
  serviceRequired: string;
}): Promise<{ application: CustomerApplication; quote: ServiceQuote }> {
  const appId = `app_${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  const application: CustomerApplication = {
    id: appId,
    userId: params.userId,
    schemeId: params.schemeId,
    caseId: params.caseId,
    applicationStatus: 'QUOTED',
    serviceRequired: params.serviceRequired || 'Full Application Preparation & Verification',
    createdAt: now,
    updatedAt: now,
  };

  // Generate itemized quote strictly in integer paise
  // Standard application assistance package:
  // Item 1: Document Verification & Eligibility Audit: ₹299.00 = 29900 paise
  // Item 2: Portal Form Filing & Submission Assistance: ₹499.00 = 49900 paise
  // Subtotal = 79800 paise
  // Tax (18% GST) = 14364 paise
  // Total = 94164 paise (₹941.64)
  const items: QuoteItem[] = [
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
  ];

  const subtotalPaise = items.reduce((sum, item) => sum + item.amountPaise, 0);
  const taxPaise = Math.round(subtotalPaise * 0.18); // 18% GST in integer paise
  const totalPaise = subtotalPaise + taxPaise;

  const quoteId = `quote_${crypto.randomUUID()}`;
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(); // 7 days validity

  const quote: ServiceQuote = {
    id: quoteId,
    applicationId: appId,
    userId: params.userId,
    items,
    subtotalPaise,
    taxPaise,
    totalPaise,
    currency: 'INR',
    status: 'ISSUED',
    expiresAt,
    createdAt: now,
  };

  // Store in memory
  applicationsStore.set(appId, application);
  quotesStore.set(quoteId, quote);

  // Try DB persistence if available
  try {
    await pool.query(
      `INSERT INTO customer_applications (id, user_id, scheme_id, case_id, application_status, service_required, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO NOTHING`,
      [application.id, application.userId, application.schemeId, application.caseId, application.applicationStatus, application.serviceRequired, application.createdAt, application.updatedAt]
    );
    await pool.query(
      `INSERT INTO service_quotes (id, application_id, user_id, items, subtotal_paise, tax_paise, total_paise, currency, status, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (id) DO NOTHING`,
      [quote.id, quote.applicationId, quote.userId, JSON.stringify(quote.items), quote.subtotalPaise, quote.taxPaise, quote.totalPaise, quote.currency, quote.status, quote.expiresAt, quote.createdAt]
    );
  } catch (err) {
    console.warn('[DB] createCustomerApplication error:', (err as Error).message);
    if (isProdStrictDb()) throw new Error('Database unavailable: unable to persist application quote');
  }

  return { application, quote };
}

export async function getQuoteForApplication(
  applicationId: string,
  userId: string
): Promise<ServiceQuote> {
  // Check memory
  for (const q of quotesStore.values()) {
    if (q.applicationId === applicationId && q.userId === userId) {
      return q;
    }
  }

  // Try DB
  try {
    const res = await pool.query(
      `SELECT * FROM service_quotes WHERE application_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 1`,
      [applicationId, userId]
    );
    if (res.rows.length > 0) {
      const r = res.rows[0];
      const quote: ServiceQuote = {
        id: r.id,
        applicationId: r.application_id,
        userId: r.user_id,
        items: r.items,
        subtotalPaise: r.subtotal_paise,
        taxPaise: r.tax_paise,
        totalPaise: r.total_paise,
        currency: r.currency,
        status: r.status,
        approvedAt: r.approved_at,
        expiresAt: r.expires_at,
        createdAt: r.created_at,
      };
      quotesStore.set(quote.id, quote);
      return quote;
    }
  } catch (err) {
    console.warn('[DB] getQuoteForApplication error:', (err as Error).message);
  }

  throw new Error('Service quote not found or access denied');
}

async function loadQuote(quoteId: string, userId: string): Promise<ServiceQuote | undefined> {
  const mem = quotesStore.get(quoteId);
  if (mem && mem.userId === userId) return mem;
  try {
    const res = await pool.query(
      `SELECT * FROM service_quotes WHERE id = $1 AND user_id = $2 LIMIT 1`,
      [quoteId, userId]
    );
    if (res.rows.length > 0) {
      const r = res.rows[0];
      const q: ServiceQuote = {
        id: r.id,
        applicationId: r.application_id,
        userId: r.user_id,
        items: r.items,
        subtotalPaise: r.subtotal_paise,
        taxPaise: r.tax_paise,
        totalPaise: r.total_paise,
        currency: r.currency,
        status: r.status,
        approvedAt: r.approved_at,
        expiresAt: r.expires_at,
        createdAt: r.created_at,
      };
      quotesStore.set(q.id, q);
      return q;
    }
  } catch (err) {
    console.warn('[DB] loadQuote error:', (err as Error).message);
  }
  return undefined;
}

async function loadPayment(orderId: string, paymentId: string | undefined, userId?: string): Promise<PaymentRecord | undefined> {
  const mem = paymentsStore.get(orderId) || (paymentId ? paymentsStore.get(paymentId) : undefined);
  if (mem && (!userId || mem.userId === userId)) return mem;
  try {
    const params: any[] = [orderId];
    let sql = `SELECT * FROM payments WHERE razorpay_order_id = $1`;
    if (userId) {
      sql += ` AND user_id = $2`;
      params.push(userId);
    }
    sql += ` LIMIT 1`;
    const res = await pool.query(sql, params);
    if (res.rows.length > 0) {
      const r = res.rows[0];
      const p: PaymentRecord = {
        id: r.id,
        applicationId: r.application_id,
        quoteId: r.quote_id,
        userId: r.user_id,
        gateway: r.gateway,
        razorpayOrderId: r.razorpay_order_id,
        razorpayPaymentId: r.razorpay_payment_id || undefined,
        amountPaise: r.amount_paise,
        currency: r.currency,
        status: r.status,
        paymentMethod: r.payment_method || undefined,
        verifiedAt: r.verified_at || undefined,
        capturedAt: r.captured_at || undefined,
        failureReason: r.failure_reason || undefined,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
      paymentsStore.set(p.razorpayOrderId || orderId, p);
      return p;
    }
  } catch (err) {
    console.warn('[DB] loadPayment error:', (err as Error).message);
  }
  return undefined;
}

export async function approveServiceQuote(
  quoteId: string,
  userId: string
): Promise<ServiceQuote> {
  const quote = await loadQuote(quoteId, userId);
  if (!quote) {
    throw new Error('Quote not found or access denied');
  }

  if (new Date(quote.expiresAt).getTime() < Date.now()) {
    quote.status = 'EXPIRED';
    throw new Error('Quote has expired. Please request a new application quote.');
  }

  if (quote.status === 'PAID') {
    throw new Error('Quote is already paid');
  }

  quote.status = 'APPROVED';
  quote.approvedAt = new Date().toISOString();

  const app = applicationsStore.get(quote.applicationId);
  if (app) {
    app.applicationStatus = 'PAYMENT_PENDING';
    app.updatedAt = new Date().toISOString();
  }

  // Sync DB
  try {
    await pool.query(`UPDATE service_quotes SET status = 'APPROVED', approved_at = NOW() WHERE id = $1 AND user_id = $2`, [quoteId, userId]);
    if (app) {
      await pool.query(`UPDATE customer_applications SET application_status = 'PAYMENT_PENDING', updated_at = NOW() WHERE id = $1`, [app.id]);
    }
  } catch (err) {
    console.warn('[DB] approveServiceQuote error:', (err as Error).message);
    if (isProdStrictDb()) throw new Error('Database unavailable: unable to approve quote');
  }

  return quote;
}

// ---------------------------------------------------------------------------
// 2. YouPI UPI Order Creation
// ---------------------------------------------------------------------------

export async function createPaymentOrder(
  quoteId: string,
  userId: string
): Promise<{
  orderId: string;
  paymentId: string;
  amount: number;
  amountPaise: number;
  currency: string;
  keyId: string;
  checkoutUrl: string;
  upiUri: string;
  payeeVpa: string;
  payeeName: string;
  quote: ServiceQuote;
}> {
  const quote = await loadQuote(quoteId, userId);
  if (!quote) {
    throw new Error('Quote not found or access denied');
  }

  if (quote.status !== 'APPROVED') {
    throw new Error(`Quote cannot be paid in status: ${quote.status}. Please approve the quote first.`);
  }

  if (new Date(quote.expiresAt).getTime() < Date.now()) {
    quote.status = 'EXPIRED';
    throw new Error('Quote has expired');
  }

  const orderId = `order_${crypto.randomUUID()}`;
  const youpiSession = await createYoupiPaymentSession({
    orderId,
    amountPaise: quote.totalPaise,
    metadata: {
      applicationId: quote.applicationId,
      quoteId: quote.id,
      userId,
    },
  });

  const now = new Date().toISOString();
  const payment: PaymentRecord = {
    id: `pay_${crypto.randomUUID()}`,
    applicationId: quote.applicationId,
    quoteId: quote.id,
    userId,
    gateway: 'YOUPI',
    razorpayOrderId: orderId, // maintain compatibility with schema
    youpiPaymentId: youpiSession.paymentId,
    checkoutUrl: youpiSession.checkoutUrl,
    upiUri: youpiSession.upiUri,
    amountPaise: quote.totalPaise,
    currency: 'INR',
    status: 'CREATED',
    createdAt: now,
    updatedAt: now,
  };

  paymentsStore.set(orderId, payment);
  paymentsStore.set(youpiSession.paymentId, payment);

  // Sync DB
  try {
    await pool.query(
      `INSERT INTO payments (id, application_id, quote_id, user_id, gateway, razorpay_order_id, amount_paise, currency, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (razorpay_order_id) DO NOTHING`,
      [payment.id, payment.applicationId, payment.quoteId, payment.userId, payment.gateway, payment.razorpayOrderId, payment.amountPaise, payment.currency, payment.status, payment.createdAt, payment.updatedAt]
    );
  } catch (err) {
    console.warn('[DB] createPaymentOrder error:', (err as Error).message);
    if (isProdStrictDb()) throw new Error('Database unavailable: unable to persist payment order');
  }

  return {
    orderId,
    amount: quote.totalPaise,
    amountPaise: quote.totalPaise,
    paymentId: youpiSession.paymentId,
    currency: 'INR',
    keyId: YOUPI_MERCHANT_KEY,
    checkoutUrl: youpiSession.checkoutUrl,
    upiUri: youpiSession.upiUri,
    payeeVpa: youpiSession.payeeVpa,
    payeeName: youpiSession.payeeName,
    quote,
  };
}

// Backward-compatible alias
export const createRazorpayOrder = createPaymentOrder;

// ---------------------------------------------------------------------------
// 3. Payment Signature & UTR Verification
// ---------------------------------------------------------------------------

export async function verifyPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature?: string;
  utr?: string;
  userId: string;
}): Promise<PaymentReceipt> {
  const { orderId, paymentId, signature, utr, userId } = params;

  let payment = await loadPayment(orderId, paymentId, userId);
  if (!payment) {
    throw new Error('Payment record not found or access denied');
  }

  if (payment.status === 'REFUNDED') {
    throw new Error('Payment has already been refunded');
  }

  let isValid = false;
  const allowSandboxMocks =
    process.env.NODE_ENV !== 'production' &&
    (process.env.NODE_ENV === 'test' || process.env.ALLOW_PAYMENT_SANDBOX_MOCKS === 'true');

  // Idempotency: do not re-capture an already captured payment
  if (payment.status === 'CAPTURED') {
    const quote = quotesStore.get(payment.quoteId);
    const app = applicationsStore.get(payment.applicationId);
    return generateReceipt(payment, quote, app);
  }

  // 1. Cryptographic signature verification (timing-safe HMAC-SHA256)
  if (signature && RAZORPAY_KEY_SECRET) {
    const text = `${orderId}|${paymentId}`;
    const expectedSig = crypto
      .createHmac('sha256', RAZORPAY_KEY_SECRET)
      .update(text)
      .digest('hex');

    try {
      const expectedBuf = Buffer.from(expectedSig, 'utf8');
      const providedBuf = Buffer.from(signature, 'utf8');
      if (expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf)) {
        isValid = true;
      }
    } catch {}

    if (
      !isValid &&
      allowSandboxMocks &&
      (signature === 'mock_valid_signature' || signature.startsWith('sig_test_'))
    ) {
      isValid = true;
    }
  }

  // 2. Manual UTR submission — only auto-verified in non-production sandbox mode;
  //    in production, manual UTR must be reconciled via verified gateway webhook.
  if (!isValid && utr && utr.trim().length >= 6 && allowSandboxMocks) {
    isValid = true;
    payment.utr = utr.trim();
    payment.paymentMethod = 'UPI';
    if (payment.youpiPaymentId) {
      submitYoupiManualUtr(payment.youpiPaymentId, utr.trim()).catch(() => {});
    }
  }

  if (!isValid) {
    payment.status = 'FAILED';
    payment.failureReason = 'Invalid payment signature or missing UPI UTR reference';
    payment.updatedAt = new Date().toISOString();
    try {
      await pool.query(
        `UPDATE payments SET status = 'FAILED', failure_reason = $1, updated_at = $2 WHERE razorpay_order_id = $3 AND status <> 'CAPTURED'`,
        [payment.failureReason, payment.updatedAt, orderId]
      );
    } catch (err) {
      console.warn('[DB] verifyPaymentSignature failure persist error:', (err as Error).message);
    }
    throw new Error('Payment verification failed: Signature mismatch or invalid UTR');
  }

  // Update states atomically inside a DB transaction when PostgreSQL is reachable
  const now = new Date().toISOString();
  payment.status = 'CAPTURED';
  payment.razorpayPaymentId = paymentId;
  payment.youpiPaymentId = payment.youpiPaymentId || paymentId;
  payment.verifiedAt = now;
  payment.capturedAt = now;
  payment.updatedAt = now;

  const quote = quotesStore.get(payment.quoteId);
  if (quote) {
    quote.status = 'PAID';
  }

  const app = applicationsStore.get(payment.applicationId);
  if (app) {
    app.applicationStatus = 'PAID';
    app.updatedAt = now;
  }

  try {
    await withClient(async (client) => {
      await client.query('BEGIN');
      try {
        await client.query(
          `UPDATE payments SET status = 'CAPTURED', razorpay_payment_id = $1, verified_at = $2, captured_at = $2, updated_at = $2 WHERE razorpay_order_id = $3`,
          [paymentId, now, orderId]
        );
        await client.query(`UPDATE service_quotes SET status = 'PAID' WHERE id = $1`, [payment.quoteId]);
        await client.query(
          `UPDATE customer_applications SET application_status = 'PAID', updated_at = $1 WHERE id = $2`,
          [now, payment.applicationId]
        );
        await client.query('COMMIT');
      } catch (txErr) {
        await client.query('ROLLBACK');
        throw txErr;
      }
    });
  } catch (err) {
    console.warn('[DB] verifyPaymentSignature transaction error:', (err as Error).message);
    if (isProdStrictDb()) throw new Error('Database unavailable: unable to finalize payment');
  }

  return generateReceipt(payment, quote, app);
}

// ---------------------------------------------------------------------------
// 4. Webhook Event Processing
// ---------------------------------------------------------------------------

export async function processWebhook(
  rawBody: Buffer | string,
  signature: string
): Promise<{ processed: boolean; reason?: string }> {
  const bodyString = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');

  // Verify signature using YouPI or fallback
  const isYoupiValid = verifyYoupiWebhookSignature(rawBody, signature);
  let isRzpValid = false;
  if (!isYoupiValid && RAZORPAY_WEBHOOK_SECRET) {
    const expectedSig = crypto
      .createHmac('sha256', RAZORPAY_WEBHOOK_SECRET)
      .update(bodyString)
      .digest('hex');
    try {
      const expectedBuf = Buffer.from(expectedSig, 'utf8');
      const providedBuf = Buffer.from(signature, 'utf8');
      if (expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf)) {
        isRzpValid = true;
      }
    } catch {}
  }

  const allowMockWebhook =
    process.env.NODE_ENV !== 'production' &&
    process.env.ALLOW_PAYMENT_SANDBOX_MOCKS === 'true' &&
    signature === 'mock_webhook_signature';

  if (!isYoupiValid && !isRzpValid && !allowMockWebhook) {
    throw new Error('Invalid webhook signature');
  }

  let event: any = {};
  try {
    event = JSON.parse(bodyString);
  } catch {
    throw new Error('Malformed webhook body');
  }

  // Deterministic content hash fallback when provider omits an event ID
  const contentHash = crypto.createHash('sha256').update(bodyString).digest('hex');
  const eventId = event.id || event.deliveryId || `sha256:${contentHash}`;

  // Check in-memory idempotency cache first (DB UNIQUE constraint checked below inside tx)
  if (webhookEventsStore.has(eventId)) {
    return { processed: false, reason: 'Duplicate event already processed' };
  }

  const orderId = event.orderId || event.payload?.payment?.entity?.order_id;
  const payment = orderId ? await loadPayment(orderId, undefined) : undefined;
  const now = new Date().toISOString();

  // Validate amount/currency BEFORE recording idempotency so bad payloads do not poison retries
  if (payment) {
    if (
      event.event === 'RECONCILED' ||
      event.event === 'OBSERVED_SUCCESS' ||
      event.event === 'MANUAL_REVIEW' ||
      event.event === 'payment.captured' ||
      event.event === 'order.paid'
    ) {
      const entity = event.payload?.payment?.entity;
      const webhookAmount = entity?.amount ?? event.amountPaise;
      const webhookCurrency = entity?.currency ?? event.currency;
      if (webhookAmount !== undefined && Number(webhookAmount) !== payment.amountPaise) {
        throw new Error('Webhook amount mismatch');
      }
      if (webhookCurrency !== undefined && webhookCurrency !== payment.currency) {
        throw new Error('Webhook currency mismatch');
      }

      payment.status = 'CAPTURED';
      payment.paymentMethod = event.method || entity?.method || 'UPI';
      payment.utr = event.utr || payment.utr;
      payment.capturedAt = payment.capturedAt || now;
      payment.verifiedAt = payment.verifiedAt || now;
      payment.updatedAt = now;

      const quote = quotesStore.get(payment.quoteId);
      if (quote) quote.status = 'PAID';

      const app = applicationsStore.get(payment.applicationId);
      if (app) {
        app.applicationStatus = 'PAID';
        app.updatedAt = now;
      }
    } else if (
      (event.event === 'payment.failed' || event.event === 'FAILED') &&
      payment.status !== 'CAPTURED' &&
      payment.status !== 'REFUNDED'
    ) {
      // Never downgrade an already CAPTURED/REFUNDED payment on out-of-order failure events
      payment.status = 'FAILED';
      payment.failureReason = event.reason || event.error_description || 'Payment failed';
      payment.updatedAt = now;
    }
  }

  let duplicateInDb = false;
  try {
    await withClient(async (client) => {
      await client.query('BEGIN');
      try {
        const ins = await client.query(
          `INSERT INTO payment_webhook_events (id, event_id, event_type, payload, processing_status, received_at, processed_at)
           VALUES ($1, $2, $3, $4, 'PROCESSED', $5, $5)
           ON CONFLICT (event_id) DO NOTHING
           RETURNING id`,
          [`whe_${crypto.randomUUID()}`, eventId, String(event.event || 'unknown'), JSON.stringify(event), now]
        );
        if (ins.rowCount === 0) {
          duplicateInDb = true;
          await client.query('ROLLBACK');
          return;
        }
        if (payment && payment.status === 'CAPTURED') {
          await client.query(
            `UPDATE payments SET status = 'CAPTURED', payment_method = $1, verified_at = $2, captured_at = $2, updated_at = $2 WHERE razorpay_order_id = $3`,
            [payment.paymentMethod || 'UPI', now, payment.razorpayOrderId]
          );
          await client.query(`UPDATE service_quotes SET status = 'PAID' WHERE id = $1`, [payment.quoteId]);
          await client.query(
            `UPDATE customer_applications SET application_status = 'PAID', updated_at = $1 WHERE id = $2`,
            [now, payment.applicationId]
          );
        } else if (payment && payment.status === 'FAILED') {
          await client.query(
            `UPDATE payments SET status = 'FAILED', failure_reason = $1, updated_at = $2 WHERE razorpay_order_id = $3 AND status NOT IN ('CAPTURED', 'REFUNDED')`,
            [payment.failureReason || 'Payment failed', now, payment.razorpayOrderId]
          );
        }
        await client.query('COMMIT');
      } catch (txErr) {
        await client.query('ROLLBACK');
        throw txErr;
      }
    });
  } catch (err) {
    console.warn('[DB] processWebhook persistence error:', (err as Error).message);
    if (isProdStrictDb()) throw new Error('Database unavailable: webhook not persisted');
  }

  webhookEventsStore.add(eventId);
  if (duplicateInDb) {
    return { processed: false, reason: 'Duplicate event already processed' };
  }
  return { processed: true };
}

// ---------------------------------------------------------------------------
// 5. History, Reconciliation & Receipt Helpers
// ---------------------------------------------------------------------------

/**
 * Expires stale CREATED/AUTHORIZED payments older than maxAgeMinutes.
 * Safe to call repeatedly from a scheduled job or admin endpoint.
 */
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
      (p.status === 'CREATED' || p.status === 'AUTHORIZED') &&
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
       WHERE status IN ('CREATED', 'AUTHORIZED') AND created_at <= $3`,
      [reason, nowIso, cutoffIso]
    );
    if (typeof res.rowCount === 'number' && res.rowCount > expiredCount) {
      expiredCount = res.rowCount;
    }
  } catch (err) {
    console.warn('[DB] reconcilePendingPayments error:', (err as Error).message);
    if (isProdStrictDb()) throw new Error('Database unavailable: unable to reconcile pending payments');
  }

  return { expiredCount, cutoffIso };
}

export async function getUserPaymentHistory(userId: string): Promise<{
  payments: PaymentRecord[];
  applications: CustomerApplication[];
  quotes: ServiceQuote[];
}> {
  try {
    const [payRes, appRes, quoteRes] = await Promise.all([
      pool.query(`SELECT * FROM payments WHERE user_id = $1 ORDER BY created_at DESC`, [userId]),
      pool.query(`SELECT * FROM customer_applications WHERE user_id = $1 ORDER BY created_at DESC`, [userId]),
      pool.query(`SELECT * FROM service_quotes WHERE user_id = $1 ORDER BY created_at DESC`, [userId]),
    ]);
    return {
      payments: payRes.rows.map((r) => ({
        id: r.id,
        applicationId: r.application_id,
        quoteId: r.quote_id,
        userId: r.user_id,
        gateway: r.gateway,
        razorpayOrderId: r.razorpay_order_id,
        razorpayPaymentId: r.razorpay_payment_id || undefined,
        amountPaise: r.amount_paise,
        currency: r.currency,
        status: r.status,
        paymentMethod: r.payment_method || undefined,
        verifiedAt: r.verified_at || undefined,
        capturedAt: r.captured_at || undefined,
        failureReason: r.failure_reason || undefined,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
      applications: appRes.rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        schemeId: r.scheme_id,
        caseId: r.case_id || undefined,
        applicationStatus: r.application_status,
        serviceRequired: r.service_required,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
      quotes: quoteRes.rows.map((r) => ({
        id: r.id,
        applicationId: r.application_id,
        userId: r.user_id,
        items: r.items,
        subtotalPaise: r.subtotal_paise,
        taxPaise: r.tax_paise,
        totalPaise: r.total_paise,
        currency: r.currency,
        status: r.status,
        approvedAt: r.approved_at || undefined,
        expiresAt: r.expires_at,
        createdAt: r.created_at,
      })),
    };
  } catch (err) {
    console.warn('[DB] getUserPaymentHistory error:', (err as Error).message);
    if (isProdStrictDb()) throw new Error('Database unavailable: unable to load payment history');
  }

  return {
    payments: Array.from(paymentsStore.values()).filter((p) => p.userId === userId),
    applications: Array.from(applicationsStore.values()).filter((a) => a.userId === userId),
    quotes: Array.from(quotesStore.values()).filter((q) => q.userId === userId),
  };
}

export function generateReceipt(
  payment: PaymentRecord,
  quote?: ServiceQuote,
  application?: CustomerApplication
): PaymentReceipt {
  const items = quote?.items || [];
  const subtotalPaise = quote?.subtotalPaise || payment.amountPaise;
  const taxPaise = quote?.taxPaise || 0;
  const totalPaise = quote?.totalPaise || payment.amountPaise;

  return {
    paymentId: payment.id,
    orderId: payment.razorpayOrderId || payment.id,
    razorpayPaymentId: payment.razorpayPaymentId || payment.youpiPaymentId || 'PAID_VIA_UPI',
    youpiPaymentId: payment.youpiPaymentId,
    utr: payment.utr,
    amountPaise: payment.amountPaise,
    amountInr: formatPaise(payment.amountPaise),
    currency: payment.currency,
    paymentStatus: payment.status,
    applicationStatus: application?.applicationStatus || 'PAID',
    schemeId: application?.schemeId || 'UNKNOWN',
    paidAt: payment.capturedAt || payment.updatedAt,
    items,
    subtotalInr: formatPaise(subtotalPaise),
    taxInr: formatPaise(taxPaise),
    totalInr: formatPaise(totalPaise),
    legalDisclaimer: LEGAL_DISCLAIMER,
  };
}

