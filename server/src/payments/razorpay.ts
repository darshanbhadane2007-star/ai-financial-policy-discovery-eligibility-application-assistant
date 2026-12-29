import Razorpay from 'razorpay';

const isProd = process.env.NODE_ENV === 'production';

export const RAZORPAY_KEY_ID =
  process.env.RAZORPAY_KEY_ID || (isProd ? '' : 'rzp_test_SCHEME_GUIDE_DEV');
export const RAZORPAY_KEY_SECRET =
  process.env.RAZORPAY_KEY_SECRET || (isProd ? '' : 'secret_SCHEME_GUIDE_DEV');
export const RAZORPAY_WEBHOOK_SECRET =
  process.env.RAZORPAY_WEBHOOK_SECRET || (isProd ? '' : 'webhook_SCHEME_GUIDE_DEV');

export const razorpayClient =
  RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET
    ? new Razorpay({ key_id: RAZORPAY_KEY_ID, key_secret: RAZORPAY_KEY_SECRET })
    : null;

