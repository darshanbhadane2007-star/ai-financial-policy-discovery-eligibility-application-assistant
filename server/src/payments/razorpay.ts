import Razorpay from 'razorpay';

export const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_SCHEME_GUIDE_DEV';
export const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || 'secret_SCHEME_GUIDE_DEV';
export const RAZORPAY_WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || 'webhook_SCHEME_GUIDE_DEV';

export const razorpayClient = new Razorpay({
  key_id: RAZORPAY_KEY_ID,
  key_secret: RAZORPAY_KEY_SECRET,
});

