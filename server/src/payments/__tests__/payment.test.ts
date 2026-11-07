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

async function runTests() {
  console.log('--- Starting Razorpay Service Fee Tests ---');

  const userId = 'user_test_456';
  const schemeId = 'scheme-pm-kisan';

  // 1. Create Application and Quoted Item Calculation
  console.log('Test 1: Create application and verify integer paise calculation...');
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
  console.log(`✓ Quote created: subtotal=${formatPaise(quote.subtotalPaise)}, tax=${formatPaise(quote.taxPaise)}, total=${formatPaise(quote.totalPaise)}`);

  // 2. Reject Order Creation if Quote Not Approved
  console.log('Test 2: Verify order creation rejected if quote not approved...');
  await assert.rejects(
    async () => {
      await createRazorpayOrder(quote.id, userId);
    },
    /approve the quote first/,
    'Should reject order creation when quote is only ISSUED'
  );
  console.log('✓ Rejected order creation before quote approval');

  // 3. Approve Quote
  console.log('Test 3: Approve quote...');
  const approvedQuote = await approveServiceQuote(quote.id, userId);
  assert.strictEqual(approvedQuote.status, 'APPROVED');
  assert(approvedQuote.approvedAt, 'Approved date should be recorded');
  console.log('✓ Quote approved successfully');

  // 4. Create Razorpay Order
  console.log('Test 4: Create Razorpay order...');
  const orderResult = await createRazorpayOrder(quote.id, userId);
  assert(orderResult.orderId.length > 0, 'OrderId must not be empty');
  assert.strictEqual(orderResult.amountPaise, quote.totalPaise);
  assert.strictEqual(orderResult.currency, 'INR');
  console.log(`✓ Razorpay order created: orderId=${orderResult.orderId}, amount=${orderResult.amountPaise} paise`);

  // 5. Signature Verification Security Check (Tampered vs Valid)
  console.log('Test 5: Cryptographic signature verification check...');
  const fakePaymentId = 'pay_test_987654321';

  // 5a. Tampered signature must fail
  await assert.rejects(
    async () => {
      await verifyPaymentSignature({
        orderId: orderResult.orderId,
        paymentId: fakePaymentId,
        signature: 'tampered_invalid_hex_signature_abcdef123456',
        userId,
      });
    },
    /Signature mismatch/,
    'Tampered signature must be rejected'
  );
  console.log('✓ Tampered signature rejected as expected');

  // 5b. Valid HMAC SHA-256 signature must succeed
  const validSignature = crypto
    .createHmac('sha256', RAZORPAY_KEY_SECRET)
    .update(`${orderResult.orderId}|${fakePaymentId}`)
    .digest('hex');

  const receipt = await verifyPaymentSignature({
    orderId: orderResult.orderId,
    paymentId: fakePaymentId,
    signature: validSignature,
    userId,
  });

  assert.strictEqual(receipt.orderId, orderResult.orderId);
  assert.strictEqual(receipt.paymentStatus, 'CAPTURED');
  assert.strictEqual(receipt.applicationStatus, 'PAID');
  assert.strictEqual(receipt.legalDisclaimer, LEGAL_DISCLAIMER);
  console.log(`✓ Valid signature verified. Receipt generated: receiptId=${receipt.paymentId}, total=${receipt.totalInr}`);

  // 6. Webhook processing and deduplication check
  console.log('Test 6: Webhook signature and idempotency check...');
  const webhookEventId = `evt_test_${Date.now()}`;
  const webhookPayload = JSON.stringify({
    id: webhookEventId,
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_webhook_test_123',
          order_id: orderResult.orderId,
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
  console.log('✓ Webhook processed and deduplicated successfully');

  // 7. Payment History Check
  console.log('Test 7: Fetch payment history...');
  const history = await getUserPaymentHistory(userId);
  assert(history.payments.length >= 1);
  assert(history.applications.length >= 1);
  assert(history.quotes.length >= 1);
  console.log(`✓ History returned ${history.payments.length} payment(s)`);

  console.log('--- ALL PAYMENT INTEGRATION TESTS PASSED ---');
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});

