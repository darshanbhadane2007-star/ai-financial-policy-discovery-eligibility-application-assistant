import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import assert from 'assert';
import crypto from 'crypto';
import request from 'supertest';
import {
  approveServiceQuote,
  createCustomerApplication,
  createRazorpayOrder,
  getPaymentStatus,
  getUserPaymentHistory,
} from '../razorpay.order.service';
import { verifyAndFinalizeRazorpayPayment } from '../razorpay.verification.service';
import { processRazorpayWebhook } from '../razorpay.webhook.service';
import { initiateRazorpayRefund } from '../razorpay.refund.service';
import {
  assertRazorpayKeyModeSafety,
  computeRazorpayPaymentSignature,
} from '../razorpay.client';
import { app } from '../../index';

const TEST_KEY_SECRET = 'rzp_test_unit_secret_only_for_tests';
const TEST_WEBHOOK_SECRET = 'rzp_test_webhook_secret_only_for_tests';

function signWebhook(body: string, secret = TEST_WEBHOOK_SECRET): string {
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

describe('Razorpay Standard Checkout Payment Suite', () => {
  const savedEnv: Record<string, string | undefined> = {};

  beforeAll(() => {
    for (const k of [
      'RAZORPAY_KEY_ID',
      'RAZORPAY_KEY_SECRET',
      'RAZORPAY_WEBHOOK_SECRET',
      'RAZORPAY_MODE',
      'ALLOW_PAYMENT_SANDBOX_MOCKS',
      'ADMIN_USER_IDS',
    ]) {
      savedEnv[k] = process.env[k];
    }
    delete process.env.RAZORPAY_KEY_ID;
    process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
    process.env.RAZORPAY_MODE = 'test';
    process.env.ALLOW_PAYMENT_SANDBOX_MOCKS = 'true';
    process.env.ADMIN_USER_IDS = 'demo_admin_001';
  });

  afterAll(() => {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('executes full quote -> approve -> order -> verify -> receipt lifecycle with server pricing', async () => {
    const userId = 'user_rzp_happy';
    const { application, quote } = await createCustomerApplication({
      userId,
      schemeId: 'scheme-pm-kisan',
      serviceId: 'application_assistance_standard',
    });

    assert.strictEqual(application.applicationStatus, 'QUOTED');
    assert.strictEqual(quote.currency, 'INR');
    assert(Number.isInteger(quote.subtotalPaise) && quote.subtotalPaise === 79800);
    assert.strictEqual(quote.totalPaise, quote.subtotalPaise + quote.taxPaise);

    // Reject order before approval
    await assert.rejects(
      () => createRazorpayOrder({ userId, quoteId: quote.id }),
      /approve the quote first/
    );

    const approved = await approveServiceQuote(quote.id, userId);
    assert.strictEqual(approved.status, 'APPROVED');

    // Fresh orders per attempt
    const order1 = await createRazorpayOrder({ userId, quoteId: quote.id });
    const order2 = await createRazorpayOrder({ userId, quoteId: quote.id });
    assert.notStrictEqual(order1.razorpayOrderId, order2.razorpayOrderId);
    assert.strictEqual(order1.amountPaise, quote.totalPaise);
    assert.strictEqual(order1.currency, 'INR');
    assert.strictEqual(order1.mode, 'test');

    // Valid constant-time signature verification
    const paymentId = `pay_test_${crypto.randomUUID().slice(0, 8)}`;
    const validSig = computeRazorpayPaymentSignature(
      order1.razorpayOrderId,
      paymentId,
      TEST_KEY_SECRET
    );

    const receipt = await verifyAndFinalizeRazorpayPayment({
      orderId: order1.razorpayOrderId,
      razorpayOrderId: order1.razorpayOrderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: validSig,
      userId,
    });

    assert.strictEqual(receipt.paymentStatus, 'CAPTURED');
    assert.strictEqual(receipt.razorpayOrderId, order1.razorpayOrderId);
    assert.strictEqual(receipt.razorpayPaymentId, paymentId);
    assert.strictEqual(receipt.amountPaise, quote.totalPaise);
    assert(receipt.legalDisclaimer.includes('not a government fee'));

    // Cross-user isolation
    await assert.rejects(
      () => getPaymentStatus(order1.paymentId, 'other_user_999', false),
      /not found or access denied/
    );
    const otherHistory = await getUserPaymentHistory('other_user_999');
    assert.strictEqual(otherHistory.payments.length, 0);
  });

  it('rejects tampered signatures and mismatched order associations', async () => {
    const userId = 'user_rzp_tamper';
    const order = await createRazorpayOrder({
      userId,
      schemeId: 'scheme-pm-kisan',
    });
    const paymentId = 'pay_tamper_123';
    const validSigForWrongOrder = computeRazorpayPaymentSignature(
      'order_wrong_999',
      paymentId,
      TEST_KEY_SECRET
    );

    await assert.rejects(
      () =>
        verifyAndFinalizeRazorpayPayment({
          orderId: order.razorpayOrderId,
          razorpayOrderId: 'order_wrong_999',
          razorpayPaymentId: paymentId,
          razorpaySignature: validSigForWrongOrder,
          userId,
        }),
      /Order ID mismatch/
    );

    await assert.rejects(
      () =>
        verifyAndFinalizeRazorpayPayment({
          orderId: order.razorpayOrderId,
          razorpayPaymentId: paymentId,
          razorpaySignature: '00'.repeat(32),
          userId,
        }),
      /Invalid payment signature/
    );
  });

  it('handles webhook signatures, deduplication, amount/currency validation, and out-of-order safety', async () => {
    const userId = 'user_rzp_webhook';
    const order = await createRazorpayOrder({
      userId,
      schemeId: 'scheme-pmay',
    });

    // Reject missing or bad signature
    await assert.rejects(
      () => processRazorpayWebhook('{}', ''),
      /Missing X-Razorpay-Signature/
    );
    await assert.rejects(
      () => processRazorpayWebhook('{}', 'bad_sig'),
      /Invalid Razorpay webhook signature/
    );

    // Reject wrong amount WITHOUT poisoning event ID for retry
    const sharedEventId = `evt_shared_${crypto.randomUUID()}`;
    const badAmountBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_1',
            order_id: order.razorpayOrderId,
            amount: 100,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    });
    await assert.rejects(
      () => processRazorpayWebhook(badAmountBody, signWebhook(badAmountBody), sharedEventId),
      /amount mismatch/
    );

    // Reject non-INR currency
    const usdBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_1',
            order_id: order.razorpayOrderId,
            amount: order.amountPaise,
            currency: 'USD',
            status: 'captured',
          },
        },
      },
    });
    await assert.rejects(
      () => processRazorpayWebhook(usdBody, signWebhook(usdBody), `evt_usd_${crypto.randomUUID()}`),
      /currency mismatch/
    );

    // Authorized does NOT mark CAPTURED
    const authBody = JSON.stringify({
      event: 'payment.authorized',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_1',
            order_id: order.razorpayOrderId,
            amount: order.amountPaise,
            currency: 'INR',
            status: 'authorized',
          },
        },
      },
    });
    await processRazorpayWebhook(authBody, signWebhook(authBody), `evt_auth_${crypto.randomUUID()}`);
    const afterAuth = await getPaymentStatus(order.paymentId, userId, false);
    assert.strictEqual(afterAuth.payment.status, 'AUTHORIZED');
    assert.strictEqual(afterAuth.receipt, undefined);

    // Retry valid capture with the SAME sharedEventId succeeds
    const goodBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_1',
            order_id: order.razorpayOrderId,
            amount: order.amountPaise,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
          },
        },
      },
    });
    const capRes1 = await processRazorpayWebhook(goodBody, signWebhook(goodBody), sharedEventId);
    assert.strictEqual(capRes1.processed, true);

    // Duplicate delivery ignored
    const capRes2 = await processRazorpayWebhook(goodBody, signWebhook(goodBody), sharedEventId);
    assert.strictEqual(capRes2.processed, false);

    // Out-of-order failure must NOT downgrade CAPTURED
    const failBody = JSON.stringify({
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_1',
            order_id: order.razorpayOrderId,
            error_description: 'Delayed bank timeout',
          },
        },
      },
    });
    await processRazorpayWebhook(failBody, signWebhook(failBody), `evt_fail_${crypto.randomUUID()}`);
    const afterFail = await getPaymentStatus(order.paymentId, userId, false);
    assert.strictEqual(afterFail.payment.status, 'CAPTURED');
  });

  it('supports partial & full admin refunds and blocks delayed CAPTURED from overwriting REFUNDED', async () => {
    const userId = 'user_rzp_refund';
    const order = await createRazorpayOrder({ userId, schemeId: 'scheme-mudra' });
    const paymentId = `pay_ref_${crypto.randomUUID().slice(0, 8)}`;
    const sig = computeRazorpayPaymentSignature(order.razorpayOrderId, paymentId, TEST_KEY_SECRET);
    await verifyAndFinalizeRazorpayPayment({
      orderId: order.razorpayOrderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: sig,
      userId,
    });

    // Reject refund over balance
    await assert.rejects(
      () =>
        initiateRazorpayRefund({
          paymentId: order.paymentId,
          amountPaise: order.amountPaise + 100,
          adminUserId: 'admin_user_001',
        }),
      /exceeds remaining refundable/
    );

    // Partial refund
    const part1 = await initiateRazorpayRefund({
      paymentId: order.paymentId,
      amountPaise: 20000,
      reason: 'Partial adjustment',
      adminUserId: 'admin_user_001',
    });
    assert.strictEqual(part1.payment.status, 'PARTIALLY_REFUNDED');
    assert.strictEqual(part1.payment.refundedAmountPaise, 20000);

    // Full remaining refund
    const part2 = await initiateRazorpayRefund({
      paymentId: order.paymentId,
      amountPaise: order.amountPaise - 20000,
      reason: 'Full cancellation',
      adminUserId: 'admin_user_001',
    });
    assert.strictEqual(part2.payment.status, 'REFUNDED');
    assert.strictEqual(part2.payment.refundedAmountPaise, order.amountPaise);

    // Second refund attempt rejected
    await assert.rejects(
      () =>
        initiateRazorpayRefund({
          paymentId: order.paymentId,
          adminUserId: 'admin_user_001',
        }),
      /already fully refunded/
    );

    // Delayed payment.captured webhook MUST NOT overwrite REFUNDED
    const delayedCap = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: paymentId,
            order_id: order.razorpayOrderId,
            amount: order.amountPaise,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    });
    await processRazorpayWebhook(delayedCap, signWebhook(delayedCap), `evt_delay_${crypto.randomUUID()}`);
    const afterDelay = await getPaymentStatus(order.paymentId, userId, false);
    assert.strictEqual(afterDelay.payment.status, 'REFUNDED');
  });

  it('enforces auth, admin RBAC, raw webhook route, and key/mode safety', async () => {
    // Unauthenticated rejected
    const unauth = await request(app).post('/payments/razorpay/create-order').send({ schemeId: 'x' });
    expect(unauth.status).toBe(401);

    // Ordinary demo user forbidden on admin endpoints
    const forbiddenOverview = await request(app)
      .get('/payments/admin/overview')
      .set('Authorization', 'Bearer demo_user_plain');
    expect(forbiddenOverview.status).toBe(403);

    const forbiddenRefund = await request(app)
      .post('/payments/pay_fake/refund')
      .set('Authorization', 'Bearer demo_user_plain')
      .send({});
    expect(forbiddenRefund.status).toBe(403);

    // Configured admin allowed on overview endpoint
    const adminOverview = await request(app)
      .get('/payments/admin/overview')
      .set('Authorization', 'Bearer demo_admin_001');
    expect(adminOverview.status).toBe(200);
    expect(adminOverview.body).toHaveProperty('summary');

    // Raw webhook endpoint rejects unsigned payload
    const whBad = await request(app)
      .post('/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ event: 'payment.captured' }));
    expect(whBad.status).toBe(400);

    // Public services catalogue works
    const svcRes = await request(app).get('/payments/services');
    expect(svcRes.status).toBe(200);
    expect(Array.isArray(svcRes.body.services)).toBe(true);
    expect(svcRes.body.services[0].currency).toBe('INR');

    // Client-supplied amount is ignored on create-order
    const createRes = await request(app)
      .post('/payments/razorpay/create-order')
      .set('Authorization', 'Bearer demo_user_amt_test')
      .send({ schemeId: 'scheme-pm-kisan', amount: 1, amountPaise: 1 });
    expect(createRes.status).toBe(201);
    expect(createRes.body.amountPaise).toBe(94164);

    // Key/mode mismatch guard
    process.env.RAZORPAY_MODE = 'test';
    process.env.RAZORPAY_KEY_ID = 'rzp_live_should_be_rejected';
    assert.throws(() => assertRazorpayKeyModeSafety(), /live Razorpay key/);
    delete process.env.RAZORPAY_KEY_ID;
  });

  it('protects reconcile endpoint and fails closed on DB errors in production', async () => {
    const prevSecret = process.env.RECONCILE_SECRET;
    delete process.env.RECONCILE_SECRET;
    const unconfigured = await request(app).post('/api/v1/payments/reconcile').send({});
    expect(unconfigured.status).toBe(503);

    process.env.RECONCILE_SECRET = 'test-reconcile-secret-value';
    try {
      const bad = await request(app)
        .post('/api/v1/payments/reconcile')
        .set('X-Reconcile-Secret', 'wrong-secret')
        .send({});
      expect(bad.status).toBe(401);

      const ok = await request(app)
        .post('/api/v1/payments/reconcile')
        .set('X-Reconcile-Secret', 'test-reconcile-secret-value')
        .send({ maxAgeMinutes: 30 });
      expect(ok.status).toBe(200);
      expect(ok.body.status).toBe('ok');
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
          }),
        /Database unavailable/
      );
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
