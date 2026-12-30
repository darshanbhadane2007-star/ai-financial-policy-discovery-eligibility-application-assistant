import crypto from 'crypto';
import Razorpay from 'razorpay';
import { PaymentError } from './payment.types';

export type RazorpayMode = 'test' | 'live';

let cachedClient: Razorpay | null = null;
let cachedKeyFingerprint = '';

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

export function getRazorpayMode(): RazorpayMode {
  const raw = (process.env.RAZORPAY_MODE || 'test').trim().toLowerCase();
  if (raw === 'live') return 'live';
  return 'test';
}

export function getRazorpayKeyId(): string {
  return (process.env.RAZORPAY_KEY_ID || '').trim();
}

export function getRazorpayKeySecret(): string {
  return (process.env.RAZORPAY_KEY_SECRET || '').trim();
}

export function getRazorpayWebhookSecret(): string {
  return (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
}

export function isSandboxMockAllowed(): boolean {
  return (
    !isProduction() &&
    (process.env.NODE_ENV === 'test' || process.env.ALLOW_PAYMENT_SANDBOX_MOCKS === 'true')
  );
}

export function hasRealRazorpayCredentials(): boolean {
  return Boolean(getRazorpayKeyId() && getRazorpayKeySecret());
}

/**
 * Validates that key prefix matches declared RAZORPAY_MODE so live and test
 * credentials cannot be accidentally mixed.
 */
export function assertRazorpayKeyModeSafety(): void {
  const keyId = getRazorpayKeyId();
  const mode = getRazorpayMode();
  if (!keyId) {
    if (isProduction()) {
      throw new PaymentError('Razorpay API credentials are not configured', 503, 'GATEWAY_UNCONFIGURED');
    }
    return;
  }
  if (mode === 'test' && keyId.startsWith('rzp_live_')) {
    throw new PaymentError(
      'Refusing to run with a live Razorpay key while RAZORPAY_MODE=test',
      500,
      'KEY_MODE_MISMATCH'
    );
  }
  if (mode === 'live' && keyId.startsWith('rzp_test_')) {
    throw new PaymentError(
      'Refusing to run with a test Razorpay key while RAZORPAY_MODE=live',
      500,
      'KEY_MODE_MISMATCH'
    );
  }
}

export function getRazorpayClient(): Razorpay {
  assertRazorpayKeyModeSafety();
  const keyId = getRazorpayKeyId();
  const keySecret = getRazorpayKeySecret();
  if (!keyId || !keySecret) {
    throw new PaymentError('Razorpay API credentials are not configured', 503, 'GATEWAY_UNCONFIGURED');
  }
  const fingerprint = `${keyId}:${crypto.createHash('sha256').update(keySecret).digest('hex').slice(0, 8)}`;
  if (!cachedClient || cachedKeyFingerprint !== fingerprint) {
    cachedClient = new Razorpay({ key_id: keyId, key_secret: keySecret });
    cachedKeyFingerprint = fingerprint;
  }
  return cachedClient;
}

export function timingSafeHexEqual(expectedHex: string, providedHex: string): boolean {
  if (!expectedHex || !providedHex) return false;
  const normalizedExpected = expectedHex.trim().toLowerCase();
  const normalizedProvided = providedHex.trim().toLowerCase();
  const expectedBuf = Buffer.from(normalizedExpected, 'utf8');
  const providedBuf = Buffer.from(normalizedProvided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function computeRazorpayPaymentSignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  secret: string
): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
}

export function verifyRazorpayPaymentSignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  providedSignature: string
): boolean {
  const secret = getRazorpayKeySecret();
  if (!secret || !razorpayOrderId || !razorpayPaymentId || !providedSignature) {
    return false;
  }
  const expected = computeRazorpayPaymentSignature(razorpayOrderId, razorpayPaymentId, secret);
  return timingSafeHexEqual(expected, providedSignature);
}

export function verifyRazorpayWebhookSignature(
  rawBody: Buffer | string,
  providedSignature: string
): boolean {
  const secret = getRazorpayWebhookSecret();
  if (!secret || !providedSignature) return false;
  const bodyBuf = typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody;
  const expected = crypto.createHmac('sha256', secret).update(bodyBuf).digest('hex');
  return timingSafeHexEqual(expected, providedSignature);
}

export function getAppBaseUrl(): string {
  return (process.env.APP_BASE_URL || process.env.FRONTEND_URL || '').trim().replace(/\/+$/, '');
}

export function getPaymentApiBaseUrl(): string {
  return (process.env.PAYMENT_API_BASE_URL || '').trim().replace(/\/+$/, '');
}
