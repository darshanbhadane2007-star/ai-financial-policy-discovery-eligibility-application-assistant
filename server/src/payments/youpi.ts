import crypto from 'crypto';

export const YOUPI_API_URL = (
  process.env.YOUPI_API_URL || 'http://localhost:6100'
).replace(/\/+$/, '');

export const YOUPI_CHECKOUT_URL = (
  process.env.YOUPI_CHECKOUT_URL || 'http://localhost:7000'
).replace(/\/+$/, '');

export const YOUPI_MERCHANT_ID =
  process.env.YOUPI_MERCHANT_ID || '00000000-0000-0000-0000-000000000001';

export const YOUPI_MERCHANT_KEY =
  process.env.YOUPI_MERCHANT_KEY ||
  (process.env.NODE_ENV === 'production' ? '' : 'dev-sandbox-youpi-key');

export const YOUPI_WEBHOOK_SECRET =
  process.env.YOUPI_WEBHOOK_SECRET ||
  (process.env.NODE_ENV === 'production' ? '' : 'dev-sandbox-youpi-webhook-secret');

export const YOUPI_PAYEE_VPA = process.env.YOUPI_PAYEE_VPA || 'merchant@upi';
export const YOUPI_PAYEE_NAME = process.env.YOUPI_PAYEE_NAME || 'SchemeGuide';

export interface YoupiSessionResponse {
  paymentId: string;
  orderId: string;
  amountPaise: number;
  amountRupees: string;
  currency: string;
  status: string;
  checkoutUrl: string;
  upiUri: string;
  payeeVpa: string;
  payeeName: string;
}

/**
 * Creates a payment session with the self-hosted YouPI UPI Payment Gateway.
 */
export async function createYoupiPaymentSession(params: {
  orderId: string;
  amountPaise: number;
  customer?: { fullName?: string; email?: string; phoneNumber?: string };
  metadata?: Record<string, any>;
  returnUrl?: string;
}): Promise<YoupiSessionResponse> {
  const amountRupees = (params.amountPaise / 100).toFixed(2);
  const upiUri = `upi://pay?pa=${encodeURIComponent(YOUPI_PAYEE_VPA)}&pn=${encodeURIComponent(YOUPI_PAYEE_NAME)}&am=${amountRupees}&cu=INR&tn=${encodeURIComponent(`SchemeGuide Order ${params.orderId}`)}`;

  if (process.env.NODE_ENV === 'production' && !YOUPI_MERCHANT_KEY) {
    throw new Error('Payment gateway merchant key is not configured');
  }

  try {
    const res = await fetch(`${YOUPI_API_URL}/api/v1/payments`, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: {
        'Content-Type': 'application/json',
        'X-Merchant-Id': YOUPI_MERCHANT_ID,
        'X-Merchant-Key': YOUPI_MERCHANT_KEY,
        'Idempotency-Key': `idem_${params.orderId}`,
      },
      body: JSON.stringify({
        orderId: params.orderId,
        amount: amountRupees,
        currency: 'INR',
        method: 'MANUAL_UPI',
        customer: params.customer,
        metadata: params.metadata,
        returnUrl: params.returnUrl || `${YOUPI_CHECKOUT_URL}/order-success`,
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as any;
      return {
        paymentId: data.paymentId || `youpi_${Date.now()}`,
        orderId: data.orderId || params.orderId,
        amountPaise: Number(data.amountPaise) || params.amountPaise,
        amountRupees: data.amount || amountRupees,
        currency: data.currency || 'INR',
        status: data.status || 'INITIATED',
        checkoutUrl: data.checkoutUrl || `${YOUPI_CHECKOUT_URL}/checkout/${data.paymentId}`,
        upiUri,
        payeeVpa: YOUPI_PAYEE_VPA,
        payeeName: YOUPI_PAYEE_NAME,
      };
    }

    const errText = await res.text().catch(() => '');
    console.warn(`[YouPI Gateway] API returned HTTP ${res.status}: ${errText}`);
    if (process.env.NODE_ENV === 'production') {
      throw new Error(`Payment gateway error (HTTP ${res.status})`);
    }
  } catch (err) {
    console.warn('[YouPI Gateway] Connection failed:', (err as Error).message);
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Payment gateway is temporarily unavailable');
    }
  }

  // Sandbox/local-only fallback — never reached in production
  const fallbackPaymentId = `youpi_test_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
  return {
    paymentId: fallbackPaymentId,
    orderId: params.orderId,
    amountPaise: params.amountPaise,
    amountRupees,
    currency: 'INR',
    status: 'INITIATED',
    checkoutUrl: `${YOUPI_CHECKOUT_URL}/checkout/${fallbackPaymentId}`,
    upiUri,
    payeeVpa: YOUPI_PAYEE_VPA,
    payeeName: YOUPI_PAYEE_NAME,
  };
}

/**
 * Submits a customer UTR transaction reference to YouPI Gateway for verification.
 */
export async function submitYoupiManualUtr(paymentId: string, utr: string): Promise<boolean> {
  try {
    const res = await fetch(`${YOUPI_API_URL}/api/v1/checkout/${paymentId}/manual-utr`, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ utr }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Cryptographically verifies a YouPI webhook HMAC SHA-256 signature.
 */
export function verifyYoupiWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string
): boolean {
  if (!signatureHeader || !YOUPI_WEBHOOK_SECRET) return false;
  const cleanSig = signatureHeader.replace(/^sha256=/i, '').trim();

  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8');
  const expectedHex = crypto
    .createHmac('sha256', YOUPI_WEBHOOK_SECRET)
    .update(bodyBuf)
    .digest('hex');

  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const providedBuf = Buffer.from(cleanSig, 'hex');
    if (expectedBuf.length === providedBuf.length) {
      return crypto.timingSafeEqual(expectedBuf, providedBuf);
    }
  } catch {}

  if (
    process.env.NODE_ENV !== 'production' &&
    process.env.ALLOW_PAYMENT_SANDBOX_MOCKS === 'true' &&
    (cleanSig === 'mock_valid_signature' || cleanSig.startsWith('sig_test_'))
  ) {
    return true;
  }

  return false;
}
