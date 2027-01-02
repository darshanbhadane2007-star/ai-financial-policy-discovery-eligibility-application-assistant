import crypto from 'crypto';
import { pool } from '../db';
import type { PaymentRecord, RefundRecord } from '../types';
import {
  getRazorpayClient,
  hasRealRazorpayCredentials,
  isProduction,
  isSandboxMockAllowed,
} from './razorpay.client';
import {
  cachePayment,
  isProdStrictDb,
  loadPaymentByOrderOrId,
  refundsStore,
  writeAuditLog,
} from './razorpay.order.service';
import { PaymentError } from './payment.types';

export interface InitiateRefundInput {
  paymentId: string;
  amountPaise?: number;
  reason?: string;
  adminUserId: string;
  idempotencyKey?: string;
}

/**
 * Initiates a full or partial refund through Razorpay's official Refunds API.
 * Strictly admin-only (enforced by requireAdmin middleware on route).
 */
export async function initiateRazorpayRefund(
  input: InitiateRefundInput
): Promise<{ payment: PaymentRecord; refund: RefundRecord }> {
  const { paymentId, adminUserId } = input;
  const reason = (input.reason || 'Requested by administrator').trim().slice(0, 240);

  const payment = await loadPaymentByOrderOrId(paymentId);
  if (!payment) {
    throw new PaymentError('Payment not found', 404, 'PAYMENT_NOT_FOUND');
  }

  if (payment.status === 'REFUNDED') {
    throw new PaymentError('Payment is already fully refunded', 409, 'ALREADY_REFUNDED');
  }
  if (payment.status === 'REFUND_PENDING') {
    throw new PaymentError('A refund is already in progress for this payment', 409, 'REFUND_IN_PROGRESS');
  }
  if (payment.status !== 'CAPTURED' && payment.status !== 'PARTIALLY_REFUNDED') {
    throw new PaymentError(
      `Only captured payments can be refunded (current status: ${payment.status})`,
      400,
      'PAYMENT_NOT_REFUNDABLE'
    );
  }
  if (!payment.razorpayPaymentId) {
    throw new PaymentError('Missing Razorpay payment ID for refund', 400, 'MISSING_PROVIDER_PAYMENT_ID');
  }

  const remainingPaise = payment.amountPaise - (payment.refundedAmountPaise || 0);
  const rawAmount = input.amountPaise !== undefined ? Number(input.amountPaise) : remainingPaise;
  if (!Number.isFinite(rawAmount) || !Number.isInteger(rawAmount) || rawAmount <= 0) {
    throw new PaymentError('Refund amount must be a positive integer in paise', 400, 'INVALID_REFUND_AMOUNT');
  }
  const amountPaise = rawAmount;
  if (amountPaise > remainingPaise) {
    throw new PaymentError(
      `Refund amount (${amountPaise} paise) exceeds remaining refundable amount (${remainingPaise} paise)`,
      400,
      'REFUND_EXCEEDS_BALANCE'
    );
  }

  const idempotencyKey =
    (input.idempotencyKey || '').trim() || `rfnd_${payment.id}_${payment.refundedAmountPaise}_${amountPaise}`;

  // Guard duplicate refund idempotency keys
  const existingMem = Array.from(refundsStore.values()).find(
    (r) => r.idempotencyKey === idempotencyKey && r.status !== 'FAILED'
  );
  if (existingMem) {
    return { payment, refund: existingMem };
  }
  try {
    const dupRes = await pool.query(
      `SELECT * FROM payment_refunds WHERE idempotency_key = $1 AND status <> 'FAILED' LIMIT 1`,
      [idempotencyKey]
    );
    if (dupRes.rows.length > 0) {
      const r = dupRes.rows[0];
      return {
        payment,
        refund: {
          id: r.id,
          paymentId: r.payment_id,
          razorpayRefundId: r.razorpay_refund_id || undefined,
          razorpayPaymentId: r.razorpay_payment_id || undefined,
          amountPaise: Number(r.amount_paise),
          currency: r.currency,
          status: r.status,
          reason: r.reason || undefined,
          idempotencyKey: r.idempotency_key || undefined,
          initiatedBy: r.initiated_by,
          providerStatus: r.provider_status || undefined,
          createdAt: new Date(r.created_at).toISOString(),
          updatedAt: new Date(r.updated_at).toISOString(),
        },
      };
    }
  } catch (err) {
    console.warn('[DB] refund idempotency check error:', (err as Error).message);
    if (isProdStrictDb()) throw new PaymentError('Database unavailable', 503, 'DB_UNAVAILABLE');
  }

  let razorpayRefundId: string;
  let providerStatus: string;
  let refundStatus: 'PENDING' | 'PROCESSED' = 'PENDING';

  if (hasRealRazorpayCredentials()) {
    const client = getRazorpayClient();
    const rzpRefund = await client.payments.refund(payment.razorpayPaymentId, {
      amount: amountPaise,
      speed: 'normal',
      notes: {
        payment_id: payment.id,
        initiated_by: adminUserId,
        reason,
      },
    });
    razorpayRefundId = String(rzpRefund.id);
    providerStatus = String(rzpRefund.status || 'pending');
    refundStatus = providerStatus === 'processed' ? 'PROCESSED' : 'PENDING';
  } else if (isSandboxMockAllowed()) {
    razorpayRefundId = `rfnd_test_${crypto.randomBytes(6).toString('hex')}`;
    providerStatus = 'processed';
    refundStatus = 'PROCESSED';
  } else if (isProduction()) {
    throw new PaymentError('Razorpay API credentials are not configured', 503, 'GATEWAY_UNCONFIGURED');
  } else {
    throw new PaymentError('Razorpay credentials required to process refund', 503, 'GATEWAY_UNCONFIGURED');
  }

  const now = new Date().toISOString();
  const refund: RefundRecord = {
    id: `ref_${crypto.randomUUID()}`,
    paymentId: payment.id,
    razorpayRefundId,
    razorpayPaymentId: payment.razorpayPaymentId,
    amountPaise,
    currency: 'INR',
    status: refundStatus,
    reason,
    idempotencyKey,
    initiatedBy: adminUserId,
    providerStatus,
    createdAt: now,
    updatedAt: now,
  };

  const nextRefundedTotal =
    refundStatus === 'PROCESSED'
      ? Math.min(payment.amountPaise, (payment.refundedAmountPaise || 0) + amountPaise)
      : payment.refundedAmountPaise || 0;

  const nextPaymentStatus =
    refundStatus === 'PENDING'
      ? 'REFUND_PENDING'
      : nextRefundedTotal >= payment.amountPaise
      ? 'REFUNDED'
      : 'PARTIALLY_REFUNDED';

  const nextRefundStatus =
    refundStatus === 'PENDING'
      ? 'PENDING'
      : nextRefundedTotal >= payment.amountPaise
      ? 'REFUNDED'
      : 'PARTIALLY_REFUNDED';

  try {
    await pool.query(
      `INSERT INTO payment_refunds (
         id, payment_id, razorpay_refund_id, razorpay_payment_id, amount_paise,
         currency, status, reason, idempotency_key, initiated_by, provider_status, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, 'INR', $6, $7, $8, $9, $10, $11, $11)`,
      [
        refund.id,
        refund.paymentId,
        refund.razorpayRefundId,
        refund.razorpayPaymentId,
        refund.amountPaise,
        refund.status,
        refund.reason,
        refund.idempotencyKey,
        refund.initiatedBy,
        refund.providerStatus,
        now,
      ]
    );
    await pool.query(
      `UPDATE payments
       SET refunded_amount_paise = $1, refund_status = $2, status = $3, updated_at = $4
       WHERE id = $5`,
      [nextRefundedTotal, nextRefundStatus, nextPaymentStatus, now, payment.id]
    );
  } catch (err) {
    console.warn('[DB] initiateRazorpayRefund persist error:', (err as Error).message);
    if (isProdStrictDb()) {
      throw new PaymentError('Database unavailable: refund record not saved', 503, 'DB_UNAVAILABLE');
    }
  }

  refundsStore.set(refund.id, refund);
  payment.refundedAmountPaise = nextRefundedTotal;
  payment.refundStatus = nextRefundStatus;
  payment.status = nextPaymentStatus;
  payment.updatedAt = now;
  cachePayment(payment);

  await writeAuditLog({
    paymentId: payment.id,
    actorId: adminUserId,
    actorRole: 'admin',
    action: 'REFUND_INITIATED',
    details: {
      razorpayRefundId,
      amountPaise,
      status: refundStatus,
      reason,
      idempotencyKey,
    },
  });

  return { payment, refund };
}
