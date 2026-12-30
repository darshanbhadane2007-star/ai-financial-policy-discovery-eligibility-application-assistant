import { describe, it } from 'vitest';
import assert from 'assert';
import crypto from 'crypto';
import {
  createCustomerApplication,
  approveServiceQuote,
  createRazorpayOrder,
  verifyPaymentSignature,
  processWebhook,
  getUserPaymentHistory,
  formatPaise,
  LEGAL_DISCLAIMER,
} from '../payment.service';
import { RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET } from '../razorpay';

describe('Payment Service Fee and Sandbox Lifecycle', () => {
  it('executes full payment lifecycle including approval, signing, webhook deduplication and history', async () => {
    const userId = 'user_test_456';
    const schemeId = 'scheme-pm-kisan';

    // 1. Create Application and Quoted Item Calculation
    const { application, quote } = await createCustomerApplication({
      userId,
      schemeId,
      serviceRequired: 'Document Verification & Portal Submission Assistance',
    });

    assert.strictEqual(application.userId, userId);
    assert.strictEqual(application.schemeId, schemeId);
    assert.strictEqual(application.applicationStatus, 'QUOTED');
    assert.strictEqual(quote.status, 'ISSUED');

    // Verify all amounts are positive integers
    assert(Number.isInteger(quote.subtotalPaise), 'Subtotal must be integer');
    assert(Number.isInteger(quote.taxPaise), 'Tax must be integer');
    assert(Number.isInteger(quote.totalPaise), 'Total must be integer');
    assert.strictEqual(quote.totalPaise, quote.subtotalPaise + quote.taxPaise);
    assert.strictEqual(quote.currency, 'INR');

    // 2. Reject Order Creation if Quote Not Approved
    await assert.rejects(
      async () => {
        await createRazorpayOrder(quote.id, userId);
      },
      /approve the quote first/,
      'Should reject order creation when quote is only ISSUED'
    );

    // 3. Approve Quote
    const approvedQuote = await approveServiceQuote(quote.id, userId);
    assert.strictEqual(approvedQuote.status, 'APPROVED');

    // 4. Create Order / Payment Session
    const order = await createRazorpayOrder(quote.id, userId);
    assert(order.orderId, 'Order must have an ID');
    assert.strictEqual(order.amount, quote.totalPaise);
    assert.strictEqual(order.currency, 'INR');

    // 5. Verification - Tampered Signature Rejection
    const fakeSig = 'deadbeefdeadbeef';
    await assert.rejects(
      async () => {
        await verifyPaymentSignature({
          orderId: order.orderId,
          paymentId: 'pay_test_123',
          signature: fakeSig,
          userId,
        });
      },
      /Signature mismatch/,
      'Must reject tampered payment signature'
    );

    // 6. Process Webhook Event with raw HMAC
    const webhookPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_test_capture_999',
            order_id: order.orderId,
            amount: quote.totalPaise,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
          },
        },
      },
    });

    const validWebhookSig = crypto
      .createHmac('sha256', RAZORPAY_WEBHOOK_SECRET)
      .update(webhookPayload)
      .digest('hex');

    const webhookRes1 = await processWebhook(webhookPayload, validWebhookSig);
    assert.strictEqual(webhookRes1.processed, true);

    // Re-sending same event must be deduplicated
    const webhookRes2 = await processWebhook(webhookPayload, validWebhookSig);
    assert.strictEqual(webhookRes2.processed, false);
    assert.strictEqual(webhookRes2.reason, 'Duplicate event already processed');

    // 7. Payment History Check
    const history = await getUserPaymentHistory(userId);
    assert(history.payments.length >= 1);
    assert(history.applications.length >= 1);
    assert(history.quotes.length >= 1);

    // 8. Cross-user ownership isolation check
    const otherHistory = await getUserPaymentHistory('user_other_999');
    assert.strictEqual(otherHistory.payments.length, 0);
    assert.strictEqual(otherHistory.applications.length, 0);
    assert.strictEqual(otherHistory.quotes.length, 0);
  });

  it('rejects unsigned bearer tokens and arbitrary strings on protected routes', async () => {
    const request = (await import('supertest')).default;
    const { app } = await import('../../index');

    const resUnsigned = await request(app)
      .get('/api/v1/payments/history')
      .set('Authorization', 'Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiJhZG1pbiJ9.');
    assert.strictEqual(resUnsigned.status, 401);

    const resRandom = await request(app)
      .get('/api/v1/payments/history')
      .set('Authorization', 'Bearer admin-user-id');
    assert.strictEqual(resRandom.status, 401);
  });

  it('rejects webhook capture when amount does not match order total', async () => {
    const userId = 'user_amount_check';
    const { quote } = await createCustomerApplication({
      userId,
      schemeId: 'scheme-pm-kisan',
      serviceRequired: 'Verification',
    });
    await approveServiceQuote(quote.id, userId);
    const order = await createRazorpayOrder(quote.id, userId);

    const tamperedPayload = JSON.stringify({
      id: `evt_tampered_${Date.now()}`,
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_tampered_1',
            order_id: order.orderId,
            amount: 100,
            currency: 'INR',
          },
        },
      },
    });
    const sig = crypto
      .createHmac('sha256', RAZORPAY_WEBHOOK_SECRET)
      .update(tamperedPayload)
      .digest('hex');

    await assert.rejects(
      () => processWebhook(tamperedPayload, sig),
      /amount mismatch/
    );
  });

  it('does not downgrade captured payment on out-of-order failed webhook and emits request id', async () => {
    const userId = 'user_ooo_check';
    const { quote } = await createCustomerApplication({
      userId,
      schemeId: 'scheme-pm-kisan',
      serviceRequired: 'Verification',
    });
    await approveServiceQuote(quote.id, userId);
    const order = await createRazorpayOrder(quote.id, userId);

    const sign = (body: string) =>
      crypto.createHmac('sha256', RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex');

    const capturedPayload = JSON.stringify({
      id: `evt_cap_${crypto.randomUUID()}`,
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: `pay_${crypto.randomUUID()}`,
            order_id: order.orderId,
            amount: quote.totalPaise,
            currency: 'INR',
          },
        },
      },
    });
    await processWebhook(capturedPayload, sign(capturedPayload));

    const failedPayload = JSON.stringify({
      id: `evt_fail_${crypto.randomUUID()}`,
      event: 'payment.failed',
      reason: 'Delayed failure callback',
      payload: { payment: { entity: { order_id: order.orderId } } },
    });
    await processWebhook(failedPayload, sign(failedPayload));

    const history = await getUserPaymentHistory(userId);
    const saved = history.payments.find((p) => p.razorpayOrderId === order.orderId);
    assert(saved, 'Payment must exist in history');
    assert.strictEqual(saved!.status, 'CAPTURED');

    const request = (await import('supertest')).default;
    const { app } = await import('../../index');
    const healthRes = await request(app).get('/health').set('X-Request-Id', 'trace-abc-99');
    assert.strictEqual(healthRes.headers['x-request-id'], 'trace-abc-99');
  });

  it('does not poison idempotency cache when webhook amount validation fails', async () => {
    const userId = 'user_retry_check';
    const { quote } = await createCustomerApplication({
      userId,
      schemeId: 'scheme-pm-kisan',
      serviceRequired: 'Verification',
    });
    await approveServiceQuote(quote.id, userId);
    const order = await createRazorpayOrder(quote.id, userId);
    const sharedEventId = `evt_shared_${crypto.randomUUID()}`;
    const sign = (body: string) =>
      crypto.createHmac('sha256', RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex');

    const badBody = JSON.stringify({
      id: sharedEventId,
      event: 'payment.captured',
      payload: { payment: { entity: { order_id: order.orderId, amount: 1, currency: 'INR' } } },
    });
    await assert.rejects(() => processWebhook(badBody, sign(badBody)), /amount mismatch/);

    const goodBody = JSON.stringify({
      id: sharedEventId,
      event: 'payment.captured',
      payload: {
        payment: { entity: { order_id: order.orderId, amount: quote.totalPaise, currency: 'INR' } },
      },
    });
    const retryRes = await processWebhook(goodBody, sign(goodBody));
    assert.strictEqual(retryRes.processed, true);
  });

  it('protects reconcile endpoint with RECONCILE_SECRET and fails closed on DB error in prod', async () => {
    const request = (await import('supertest')).default;
    const { app } = await import('../../index');

    const prevSecret = process.env.RECONCILE_SECRET;
    delete process.env.RECONCILE_SECRET;
    const unconfigured = await request(app).post('/api/v1/payments/reconcile').send({});
    assert.strictEqual(unconfigured.status, 503);

    process.env.RECONCILE_SECRET = 'test-reconcile-secret-value';
    try {
      const bad = await request(app)
        .post('/api/v1/payments/reconcile')
        .set('X-Reconcile-Secret', 'wrong-secret')
        .send({});
      assert.strictEqual(bad.status, 401);

      const ok = await request(app)
        .post('/api/v1/payments/reconcile')
        .set('X-Reconcile-Secret', 'test-reconcile-secret-value')
        .send({ maxAgeMinutes: 30 });
      assert.strictEqual(ok.status, 200);
      assert.strictEqual(ok.body.status, 'ok');
      assert(typeof ok.body.expiredCount === 'number');
    } finally {
      if (prevSecret === undefined) delete process.env.RECONCILE_SECRET;
      else process.env.RECONCILE_SECRET = prevSecret;
    }

    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await assert.rejects(
        () =>
          createCustomerApplication({
            userId: 'user_strict_db',
            schemeId: 'scheme-pm-kisan',
            serviceRequired: 'Verification',
          }),
        /Database unavailable/
      );
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
