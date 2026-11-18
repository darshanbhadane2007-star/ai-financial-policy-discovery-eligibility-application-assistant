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
  });
});
