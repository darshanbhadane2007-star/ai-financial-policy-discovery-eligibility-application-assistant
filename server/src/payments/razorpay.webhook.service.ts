import crypto from 'crypto';
import { pool, withClient } from '../db';
import { verifyRazorpayWebhookSignature } from './razorpay.client';
import {
  applicationsStore,
  cachePayment,
  isProdStrictDb,
  loadPaymentByOrderOrId,
  quotesStore,
  refundsStore,
  webhookEventsStore,
  writeAuditLog,
} from './razorpay.order.service';
import { PaymentError, TERMINAL_REFUND_STATES } from './payment.types';

export async function processRazorpayWebhook(
  rawBody: Buffer | string,
  signature: string,
  headerEventId?: string
): Promise<{ processed: boolean; eventId: string; eventType: string; reason?: string }> {
  if (!signature) {
    throw new PaymentError('Missing X-Razorpay-Signature header', 400, 'MISSING_WEBHOOK_SIGNATURE');
  }

  // Verify HMAC-SHA256 against the exact raw body BEFORE parsing JSON
  if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
    throw new PaymentError('Invalid Razorpay webhook signature', 400, 'INVALID_WEBHOOK_SIGNATURE');
  }

  const bodyString = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
  let event: Record<string, any>;
  try {
    event = JSON.parse(bodyString);
  } catch {
    throw new PaymentError('Malformed webhook JSON body', 400, 'MALFORMED_WEBHOOK_BODY');
  }

  const eventType = String(event.event || 'unknown');
  const contentHash = crypto.createHash('sha256').update(bodyString).digest('hex');
  const eventId = String(headerEventId || event.id || `rzp_sha256:${contentHash}`);

  if (webhookEventsStore.has(eventId)) {
    return { processed: false, eventId, eventType, reason: 'Duplicate event already processed' };
  }

  const paymentEntity = event.payload?.payment?.entity;
  const orderEntity = event.payload?.order?.entity;
  const refundEntity = event.payload?.refund?.entity;

  const razorpayOrderId: string | undefined =
    paymentEntity?.order_id || orderEntity?.id || undefined;
  const razorpayPaymentId: string | undefined =
    paymentEntity?.id || refundEntity?.payment_id || undefined;

  const payment = razorpayOrderId
    ? await loadPaymentByOrderOrId(razorpayOrderId)
    : razorpayPaymentId
    ? await loadPaymentByOrderOrId(razorpayPaymentId)
    : undefined;

  const now = new Date().toISOString();

  // Validate monetary invariants BEFORE marking event processed so invalid payloads don't poison retries
  let actionToApply:
    | 'capture'
    | 'order_paid'
    | 'authorized'
    | 'failed'
    | 'refund_created'
    | 'refund_processed'
    | 'refund_failed'
    | 'none' = 'none';

  if (payment) {
    if (eventType === 'payment.captured') {
      const amt = Number(paymentEntity?.amount);
      const cur = paymentEntity?.currency;
      if (paymentEntity?.amount === undefined || !Number.isFinite(amt) || amt !== payment.amountPaise) {
        throw new PaymentError('Webhook amount mismatch', 400, 'WEBHOOK_AMOUNT_MISMATCH');
      }
      if (cur !== undefined && cur !== 'INR') {
        throw new PaymentError('Webhook currency mismatch', 400, 'WEBHOOK_CURRENCY_MISMATCH');
      }
      actionToApply = TERMINAL_REFUND_STATES.has(payment.status) ? 'none' : 'capture';
    } else if (eventType === 'order.paid') {
      const amt = Number(orderEntity?.amount_paid ?? orderEntity?.amount ?? paymentEntity?.amount);
      const cur = orderEntity?.currency ?? paymentEntity?.currency;
      if (!Number.isFinite(amt) || amt !== payment.amountPaise) {
        throw new PaymentError('Webhook order.paid amount mismatch', 400, 'WEBHOOK_AMOUNT_MISMATCH');
      }
      if (cur !== undefined && cur !== 'INR') {
        throw new PaymentError('Webhook currency mismatch', 400, 'WEBHOOK_CURRENCY_MISMATCH');
      }
      actionToApply = TERMINAL_REFUND_STATES.has(payment.status) ? 'none' : 'order_paid';
    } else if (eventType === 'payment.authorized') {
      // Never treat AUTHORIZED as CAPTURED or overwrite CAPTURED/REFUNDED
      if (payment.status !== 'CAPTURED' && !TERMINAL_REFUND_STATES.has(payment.status)) {
        actionToApply = 'authorized';
      }
    } else if (eventType === 'payment.failed') {
      // Never downgrade CAPTURED or REFUNDED payments on out-of-order failure events
      if (payment.status !== 'CAPTURED' && !TERMINAL_REFUND_STATES.has(payment.status)) {
        actionToApply = 'failed';
      }
    } else if (eventType === 'refund.created') {
      actionToApply = 'refund_created';
    } else if (eventType === 'refund.processed') {
      actionToApply = 'refund_processed';
    } else if (eventType === 'refund.failed') {
      actionToApply = 'refund_failed';
    }
  }

  let duplicateInDb = false;
  try {
    await withClient(async (client) => {
      await client.query('BEGIN');
      try {
        const ins = await client.query(
          `INSERT INTO payment_webhook_events (
             id, event_id, event_type, payment_order_id, razorpay_payment_id,
             payload, processing_status, received_at, processed_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, 'PROCESSED', $7, $7)
           ON CONFLICT (event_id) DO NOTHING
           RETURNING id`,
          [
            `whe_${crypto.randomUUID()}`,
            eventId,
            eventType,
            razorpayOrderId || null,
            razorpayPaymentId || null,
            JSON.stringify(event),
            now,
          ]
        );
        if (ins.rowCount === 0) {
          duplicateInDb = true;
          await client.query('ROLLBACK');
          return;
        }

        if (payment && (actionToApply === 'capture' || actionToApply === 'order_paid')) {
          await client.query(
            `UPDATE payments
             SET status = 'CAPTURED',
                 provider_status = $1,
                 razorpay_payment_id = COALESCE($2, razorpay_payment_id),
                 payment_method = COALESCE($3, payment_method),
                 verified_at = COALESCE(verified_at, $4),
                 captured_at = COALESCE(captured_at, $4),
                 order_paid_at = CASE WHEN $5 = 'order_paid' THEN $4 ELSE COALESCE(order_paid_at, $4) END,
                 updated_at = $4
             WHERE id = $6
               AND status NOT IN ('REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED')`,
            [
              String(paymentEntity?.status || (actionToApply === 'order_paid' ? 'paid' : 'captured')),
              razorpayPaymentId || null,
              paymentEntity?.method ? String(paymentEntity.method) : null,
              now,
              actionToApply,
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
        } else if (payment && actionToApply === 'authorized') {
          await client.query(
            `UPDATE payments
             SET status = 'AUTHORIZED',
                 provider_status = 'authorized',
                 razorpay_payment_id = COALESCE($1, razorpay_payment_id),
                 payment_method = COALESCE($2, payment_method),
                 updated_at = $3
             WHERE id = $4
               AND status NOT IN ('CAPTURED', 'REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED')`,
            [
              razorpayPaymentId || null,
              paymentEntity?.method ? String(paymentEntity.method) : null,
              now,
              payment.id,
            ]
          );
        } else if (payment && actionToApply === 'failed') {
          const reason = String(
            paymentEntity?.error_description || event.reason || 'Payment failed at Razorpay'
          );
          await client.query(
            `UPDATE payments
             SET status = 'FAILED',
                 provider_status = 'failed',
                 failure_reason = $1,
                 updated_at = $2
             WHERE id = $3
               AND status NOT IN ('CAPTURED', 'REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED')`,
            [reason, now, payment.id]
          );
        } else if (payment && refundEntity && actionToApply === 'refund_created') {
          await client.query(
            `INSERT INTO payment_refunds (
               id, payment_id, razorpay_refund_id, razorpay_payment_id, amount_paise,
               currency, status, initiated_by, provider_status, created_at, updated_at
             ) VALUES ($1, $2, $3, $4, $5, 'INR', 'PENDING', 'webhook', $6, $7, $7)
             ON CONFLICT (razorpay_refund_id) DO UPDATE SET provider_status = EXCLUDED.provider_status, updated_at = EXCLUDED.updated_at`,
            [
              `ref_${crypto.randomUUID()}`,
              payment.id,
              String(refundEntity.id),
              razorpayPaymentId || payment.razorpayPaymentId || null,
              Number(refundEntity.amount || 0),
              String(refundEntity.status || 'pending'),
              now,
            ]
          );
          await client.query(
            `UPDATE payments SET status = 'REFUND_PENDING', refund_status = 'PENDING', updated_at = $1
             WHERE id = $2 AND status NOT IN ('REFUNDED', 'PARTIALLY_REFUNDED')`,
            [now, payment.id]
          );
        } else if (payment && refundEntity && actionToApply === 'refund_processed') {
          const rAmount = Number(refundEntity.amount || 0);
          await client.query(
            `INSERT INTO payment_refunds (
               id, payment_id, razorpay_refund_id, razorpay_payment_id, amount_paise,
               currency, status, initiated_by, provider_status, created_at, updated_at
             ) VALUES ($1, $2, $3, $4, $5, 'INR', 'PROCESSED', 'webhook', 'processed', $6, $6)
             ON CONFLICT (razorpay_refund_id) DO UPDATE SET status = 'PROCESSED', provider_status = 'processed', updated_at = EXCLUDED.updated_at`,
            [
              `ref_${crypto.randomUUID()}`,
              payment.id,
              String(refundEntity.id),
              razorpayPaymentId || payment.razorpayPaymentId || null,
              rAmount,
              now,
            ]
          );
          const sumRes = await client.query(
            `SELECT COALESCE(SUM(amount_paise), 0)::int AS total_refunded
             FROM payment_refunds WHERE payment_id = $1 AND status = 'PROCESSED'`,
            [payment.id]
          );
          const totalRefunded = Number(sumRes.rows[0]?.total_refunded || rAmount);
          const isFull = totalRefunded >= payment.amountPaise;
          await client.query(
            `UPDATE payments
             SET refunded_amount_paise = $1,
                 refund_status = $2,
                 status = $2,
                 updated_at = $3
             WHERE id = $4`,
            [Math.min(totalRefunded, payment.amountPaise), isFull ? 'REFUNDED' : 'PARTIALLY_REFUNDED', now, payment.id]
          );
        } else if (payment && refundEntity && actionToApply === 'refund_failed') {
          await client.query(
            `UPDATE payment_refunds SET status = 'FAILED', provider_status = 'failed', updated_at = $1
             WHERE razorpay_refund_id = $2`,
            [now, String(refundEntity.id)]
          );
          await client.query(
            `UPDATE payments
             SET refund_status = 'FAILED',
                 status = CASE WHEN refunded_amount_paise > 0 THEN 'PARTIALLY_REFUNDED' ELSE 'CAPTURED' END,
                 updated_at = $1
             WHERE id = $2 AND status = 'REFUND_PENDING'`,
            [now, payment.id]
          );
        }

        await client.query('COMMIT');
      } catch (txErr) {
        await client.query('ROLLBACK');
        throw txErr;
      }
    });
  } catch (err) {
    console.warn('[DB] processRazorpayWebhook persistence error:', (err as Error).message);
    if (isProdStrictDb()) {
      throw new PaymentError('Database unavailable: webhook not persisted', 503, 'DB_UNAVAILABLE');
    }
  }

  webhookEventsStore.add(eventId);
  if (duplicateInDb) {
    return { processed: false, eventId, eventType, reason: 'Duplicate event already processed' };
  }

  // Mirror state change into in-memory stores for non-DB unit tests / dev
  if (payment) {
    if (actionToApply === 'capture' || actionToApply === 'order_paid') {
      payment.status = 'CAPTURED';
      payment.providerStatus = String(paymentEntity?.status || (actionToApply === 'order_paid' ? 'paid' : 'captured'));
      if (razorpayPaymentId) payment.razorpayPaymentId = razorpayPaymentId;
      if (paymentEntity?.method) payment.paymentMethod = String(paymentEntity.method);
      payment.verifiedAt = payment.verifiedAt || now;
      payment.capturedAt = payment.capturedAt || now;
      if (actionToApply === 'order_paid') payment.orderPaidAt = now;
      payment.updatedAt = now;
      const quote = quotesStore.get(payment.quoteId);
      if (quote) quote.status = 'PAID';
      const app = applicationsStore.get(payment.applicationId);
      if (app) {
        app.applicationStatus = 'PAID';
        app.updatedAt = now;
      }
    } else if (actionToApply === 'authorized') {
      payment.status = 'AUTHORIZED';
      payment.providerStatus = 'authorized';
      if (razorpayPaymentId) payment.razorpayPaymentId = razorpayPaymentId;
      payment.updatedAt = now;
    } else if (actionToApply === 'failed') {
      payment.status = 'FAILED';
      payment.providerStatus = 'failed';
      payment.failureReason = String(
        paymentEntity?.error_description || event.reason || 'Payment failed at Razorpay'
      );
      payment.updatedAt = now;
    } else if (actionToApply === 'refund_created' && refundEntity) {
      payment.status = 'REFUND_PENDING';
      payment.refundStatus = 'PENDING';
      payment.updatedAt = now;
    } else if (actionToApply === 'refund_processed' && refundEntity) {
      const rId = String(refundEntity.id);
      const rAmount = Number(refundEntity.amount || 0);
      refundsStore.set(rId, {
        id: rId,
        paymentId: payment.id,
        razorpayRefundId: rId,
        razorpayPaymentId: razorpayPaymentId || payment.razorpayPaymentId,
        amountPaise: rAmount,
        currency: 'INR',
        status: 'PROCESSED',
        initiatedBy: 'webhook',
        providerStatus: 'processed',
        createdAt: now,
        updatedAt: now,
      });
      const totalRefunded = Array.from(refundsStore.values())
        .filter((r) => r.paymentId === payment.id && r.status === 'PROCESSED')
        .reduce((sum, r) => sum + r.amountPaise, 0);
      payment.refundedAmountPaise = Math.min(totalRefunded, payment.amountPaise);
      const isFull = payment.refundedAmountPaise >= payment.amountPaise;
      payment.refundStatus = isFull ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
      payment.status = payment.refundStatus;
      payment.updatedAt = now;
    } else if (actionToApply === 'refund_failed' && refundEntity) {
      payment.refundStatus = 'FAILED';
      payment.status = payment.refundedAmountPaise > 0 ? 'PARTIALLY_REFUNDED' : 'CAPTURED';
      payment.updatedAt = now;
    }
    cachePayment(payment);
  }

  await writeAuditLog({
    paymentId: payment?.id,
    actorId: 'razorpay-webhook',
    actorRole: 'webhook',
    action: `WEBHOOK_${eventType.toUpperCase().replace(/\./g, '_')}`,
    details: { eventId, actionToApply, razorpayOrderId, razorpayPaymentId },
  });

  return { processed: true, eventId, eventType };
}
