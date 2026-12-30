import { pool, withClient } from '../db';
import type { PaymentReceipt } from '../types';
import {
  getRazorpayClient,
  hasRealRazorpayCredentials,
  isProduction,
  verifyRazorpayPaymentSignature,
} from './razorpay.client';
import {
  cachePayment,
  generateReceipt,
  isProdStrictDb,
  loadApplication,
  loadPaymentByOrderOrId,
  loadQuote,
  writeAuditLog,
} from './razorpay.order.service';
import { PaymentError, TERMINAL_REFUND_STATES } from './payment.types';

export interface VerifyRazorpayPaymentInput {
  orderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  razorpayOrderId?: string;
  userId: string;
}

/**
 * Verifies a Razorpay Standard Checkout callback strictly on the server:
 * 1. Fetches expected order from our database (never trusts browser order_id).
 * 2. Validates user ownership.
 * 3. Validates HMAC-SHA256(dbOrderId + "|" + razorpayPaymentId) with RAZORPAY_KEY_SECRET (timing-safe).
 * 4. Confirms order association, amount, INR currency, and final capture status via Razorpay API.
 * 5. Never treats AUTHORIZED as CAPTURED or overwrites REFUNDED records.
 */
export async function verifyAndFinalizeRazorpayPayment(
  input: VerifyRazorpayPaymentInput
): Promise<PaymentReceipt> {
  const { orderId, razorpayPaymentId, razorpaySignature, razorpayOrderId, userId } = input;

  if (!orderId || !razorpayPaymentId || !razorpaySignature) {
    throw new PaymentError(
      'orderId, razorpay_payment_id, and razorpay_signature are required',
      400,
      'MISSING_VERIFICATION_FIELDS'
    );
  }

  // Always load authoritative order record from DB first
  const payment = await loadPaymentByOrderOrId(orderId, userId);
  if (!payment) {
    throw new PaymentError('Payment order not found or access denied', 404, 'PAYMENT_NOT_FOUND');
  }

  // If browser also sent razorpay_order_id, ensure it matches DB record exactly
  if (razorpayOrderId && razorpayOrderId !== payment.razorpayOrderId) {
    await writeAuditLog({
      paymentId: payment.id,
      actorId: userId,
      actorRole: 'user',
      action: 'ORDER_ASSOCIATION_MISMATCH',
      details: { expected: payment.razorpayOrderId, provided: razorpayOrderId },
    });
    throw new PaymentError('Order ID mismatch', 400, 'ORDER_MISMATCH');
  }

  if (TERMINAL_REFUND_STATES.has(payment.status)) {
    throw new PaymentError(
      `Payment cannot be verified in status: ${payment.status}`,
      409,
      'PAYMENT_ALREADY_REFUNDED'
    );
  }

  // Idempotent return if already captured
  if (payment.status === 'CAPTURED') {
    const quote = await loadQuote(payment.quoteId, userId).catch(() => undefined);
    const app = await loadApplication(payment.applicationId, userId).catch(() => undefined);
    return generateReceipt(payment, quote, app);
  }

  // Constant-time HMAC-SHA256 verification against authoritative DB razorpay_order_id
  const signatureOk = verifyRazorpayPaymentSignature(
    payment.razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature
  );

  if (!signatureOk) {
    const now = new Date().toISOString();
    payment.status = 'FAILED';
    payment.failureReason = 'Invalid Razorpay payment signature';
    payment.updatedAt = now;
    try {
      await pool.query(
        `UPDATE payments SET status = 'FAILED', failure_reason = $1, updated_at = $2
         WHERE id = $3 AND status NOT IN ('CAPTURED', 'REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED')`,
        [payment.failureReason, now, payment.id]
      );
    } catch (err) {
      console.warn('[DB] failed-sig update error:', (err as Error).message);
    }
    await writeAuditLog({
      paymentId: payment.id,
      actorId: userId,
      actorRole: 'user',
      action: 'SIGNATURE_VERIFICATION_FAILED',
      details: { razorpayOrderId: payment.razorpayOrderId, razorpayPaymentId },
    });
    throw new PaymentError('Invalid payment signature', 400, 'INVALID_SIGNATURE');
  }

  // Cross-check payment directly with Razorpay API when credentials are configured
  let providerStatus = 'captured';
  let paymentMethod = payment.paymentMethod;
  let capturedAtIso: string | undefined;

  if (hasRealRazorpayCredentials()) {
    const client = getRazorpayClient();
    const fetched = await client.payments.fetch(razorpayPaymentId);
    const fetchedOrderId = String(fetched.order_id || '');
    const fetchedAmount = Number(fetched.amount);
    const fetchedCurrency = String(fetched.currency || '');
    providerStatus = String(fetched.status || '');
    paymentMethod = fetched.method ? String(fetched.method) : undefined;

    if (fetchedOrderId !== payment.razorpayOrderId) {
      throw new PaymentError('Payment does not belong to this order', 400, 'ORDER_MISMATCH');
    }
    if (!Number.isFinite(fetchedAmount) || fetchedAmount !== payment.amountPaise) {
      throw new PaymentError('Payment amount does not match order total', 400, 'AMOUNT_MISMATCH');
    }
    if (fetchedCurrency !== 'INR') {
      throw new PaymentError('Payment currency must be INR', 400, 'CURRENCY_MISMATCH');
    }

    // Never treat AUTHORIZED as CAPTURED!
    if (providerStatus === 'authorized') {
      const now = new Date().toISOString();
      payment.razorpayPaymentId = razorpayPaymentId;
      payment.razorpaySignatureVerified = true;
      payment.providerStatus = 'authorized';
      payment.paymentMethod = paymentMethod;
      payment.status = 'AUTHORIZED';
      payment.verifiedAt = now;
      payment.updatedAt = now;
      try {
        await pool.query(
          `UPDATE payments
           SET razorpay_payment_id = $1, razorpay_signature_verified = true,
               provider_status = 'authorized', payment_method = $2,
               status = 'AUTHORIZED', verified_at = $3, updated_at = $3
           WHERE id = $4 AND status NOT IN ('CAPTURED', 'REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED')`,
          [razorpayPaymentId, paymentMethod || null, now, payment.id]
        );
      } catch (err) {
        console.warn('[DB] authorized update error:', (err as Error).message);
        if (isProdStrictDb()) {
          throw new PaymentError('Database unavailable', 503, 'DB_UNAVAILABLE');
        }
      }
      await writeAuditLog({
        paymentId: payment.id,
        actorId: userId,
        actorRole: 'user',
        action: 'PAYMENT_AUTHORIZED_PENDING_CAPTURE',
        details: { razorpayPaymentId, providerStatus },
      });
      throw new PaymentError(
        'Payment is authorized and awaiting capture confirmation from Razorpay',
        202,
        'PAYMENT_AUTHORIZED_NOT_CAPTURED'
      );
    }

    if (providerStatus !== 'captured') {
      throw new PaymentError(
        `Payment is not captured yet (provider status: ${providerStatus})`,
        400,
        'PAYMENT_NOT_CAPTURED'
      );
    }

    // Check order status too when available
    if (typeof client.orders?.fetch === 'function') {
      const rzpOrder = await client.orders.fetch(payment.razorpayOrderId);
      if (rzpOrder.status && String(rzpOrder.status) !== 'paid') {
        throw new PaymentError(
          `Razorpay order is not paid yet (status: ${rzpOrder.status})`,
          400,
          'ORDER_NOT_PAID'
        );
      }
    }

    capturedAtIso = new Date().toISOString();
  } else if (isProduction()) {
    throw new PaymentError('Razorpay API credentials are not configured', 503, 'GATEWAY_UNCONFIGURED');
  } else {
    // Non-production local test with RAZORPAY_KEY_SECRET set but mocked order/fetch
    providerStatus = 'captured';
    capturedAtIso = new Date().toISOString();
  }

  const now = new Date().toISOString();
  payment.razorpayPaymentId = razorpayPaymentId;
  payment.razorpaySignatureVerified = true;
  payment.providerStatus = providerStatus;
  payment.paymentMethod = paymentMethod || payment.paymentMethod;
  payment.status = 'CAPTURED';
  payment.verifiedAt = now;
  payment.capturedAt = capturedAtIso || now;
  payment.orderPaidAt = now;
  payment.updatedAt = now;

  try {
    await withClient(async (client) => {
      await client.query('BEGIN');
      try {
        await client.query(
          `UPDATE payments
           SET status = 'CAPTURED',
               razorpay_payment_id = $1,
               razorpay_signature_verified = true,
               provider_status = $2,
               payment_method = $3,
               verified_at = $4,
               captured_at = $5,
               order_paid_at = $4,
               updated_at = $4
           WHERE id = $6
             AND status NOT IN ('REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED')`,
          [
            razorpayPaymentId,
            providerStatus,
            payment.paymentMethod || null,
            now,
            payment.capturedAt,
            payment.id,
          ]
        );
        await client.query(`UPDATE service_quotes SET status = 'PAID' WHERE id = $1`, [
          payment.quoteId,
        ]);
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
    console.warn('[DB] verifyAndFinalizeRazorpayPayment tx error:', (err as Error).message);
    if (isProdStrictDb()) {
      throw new PaymentError('Database unavailable: unable to finalize payment', 503, 'DB_UNAVAILABLE');
    }
  }

  cachePayment(payment);
  const quote = await loadQuote(payment.quoteId, userId).catch(() => undefined);
  if (quote) quote.status = 'PAID';
  const app = await loadApplication(payment.applicationId, userId).catch(() => undefined);
  if (app) {
    app.applicationStatus = 'PAID';
    app.updatedAt = now;
  }

  await writeAuditLog({
    paymentId: payment.id,
    actorId: userId,
    actorRole: 'user',
    action: 'PAYMENT_VERIFIED_AND_CAPTURED',
    details: {
      razorpayOrderId: payment.razorpayOrderId,
      razorpayPaymentId,
      amountPaise: payment.amountPaise,
      paymentMethod: payment.paymentMethod,
    },
  });

  return generateReceipt(payment, quote, app);
}
