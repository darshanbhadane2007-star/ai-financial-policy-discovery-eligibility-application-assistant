import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/auth';
import {
  createCustomerApplication,
  getQuoteForApplication,
  approveServiceQuote,
  createRazorpayOrder,
  verifyPaymentSignature,
  processWebhook,
  reconcilePendingPayments,
  getUserPaymentHistory,
} from './payment.service';

export const paymentRouter = Router();

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------

// POST /api/v1/applications
paymentRouter.post('/applications', requireAuth, async (req: Request, res: Response) => {
  try {
    const { schemeId, caseId, serviceRequired } = req.body || {};
    if (!schemeId || typeof schemeId !== 'string' || schemeId.trim().length > 120) {
      res.status(400).json({ error: 'Valid schemeId string is required' });
      return;
    }

    const userId = req.user!.id;
    const result = await createCustomerApplication({
      userId,
      schemeId: schemeId.trim(),
      caseId: typeof caseId === 'string' ? caseId.trim() : undefined,
      serviceRequired: typeof serviceRequired === 'string' ? serviceRequired.trim().slice(0, 200) : '',
    });

    res.status(201).json(result);
  } catch (err) {
    console.error('Failed to create application:', err);
    res.status(500).json({ error: 'Failed to create application' });
  }
});

// GET /api/v1/applications/:id/quote
paymentRouter.get('/applications/:id/quote', requireAuth, async (req: Request, res: Response) => {
  try {
    const applicationId = req.params.id;
    const userId = req.user!.id;
    const quote = await getQuoteForApplication(applicationId, userId);
    res.json(quote);
  } catch (err) {
    console.warn('Quote lookup failed:', (err as Error).message);
    res.status(404).json({ error: 'Service quote not found or access denied' });
  }
});

// POST /api/v1/quotes/:id/approve
paymentRouter.post('/quotes/:id/approve', requireAuth, async (req: Request, res: Response) => {
  try {
    const quoteId = req.params.id;
    const userId = req.user!.id;
    const quote = await approveServiceQuote(quoteId, userId);
    res.json(quote);
  } catch (err) {
    console.warn('Quote approval failed:', (err as Error).message);
    res.status(400).json({ error: 'Unable to approve quote' });
  }
});

// ---------------------------------------------------------------------------
// Payment Orders & Verification
// ---------------------------------------------------------------------------

// POST /api/v1/payments/create-order
paymentRouter.post('/payments/create-order', requireAuth, async (req: Request, res: Response) => {
  try {
    const { quoteId } = req.body || {};
    if (!quoteId || typeof quoteId !== 'string') {
      res.status(400).json({ error: 'Valid quoteId is required' });
      return;
    }

    const userId = req.user!.id;
    const orderData = await createRazorpayOrder(quoteId, userId);
    res.status(201).json(orderData);
  } catch (err) {
    console.warn('Payment order creation failed:', (err as Error).message);
    res.status(400).json({ error: 'Unable to create payment order' });
  }
});

// POST /api/v1/payments/verify
paymentRouter.post('/payments/verify', requireAuth, async (req: Request, res: Response) => {
  try {
    const { orderId, paymentId, signature } = req.body || {};
    if (
      typeof orderId !== 'string' || !orderId.trim() ||
      typeof paymentId !== 'string' || !paymentId.trim() ||
      typeof signature !== 'string' || !signature.trim()
    ) {
      res.status(400).json({ error: 'orderId, paymentId, and signature strings are required' });
      return;
    }

    const userId = req.user!.id;
    const receipt = await verifyPaymentSignature({
      orderId: orderId.trim(),
      paymentId: paymentId.trim(),
      signature: signature.trim(),
      userId,
    });

    res.json({ success: true, receipt });
  } catch (err) {
    console.warn('Payment verification failed:', (err as Error).message);
    res.status(400).json({ success: false, error: 'Payment verification failed' });
  }
});

// POST /api/v1/payments/reconcile (cron/admin only via timing-safe RECONCILE_SECRET)
paymentRouter.post('/payments/reconcile', async (req: Request, res: Response) => {
  const configuredSecret = process.env.RECONCILE_SECRET || '';
  if (!configuredSecret) {
    res.status(503).json({ error: 'Reconciliation endpoint is not configured' });
    return;
  }
  const provided = String(req.headers['x-reconcile-secret'] || '');
  const expectedBuf = Buffer.from(configuredSecret, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  try {
    const rawMins = Number(req.body?.maxAgeMinutes ?? 30);
    const result = await reconcilePendingPayments(Number.isFinite(rawMins) ? rawMins : 30);
    res.json({ status: 'ok', ...result });
  } catch (err) {
    console.error('Reconciliation failed:', (err as Error).message);
    res.status(500).json({ error: 'Reconciliation failed' });
  }
});

// GET /api/v1/payments/history
paymentRouter.get('/payments/history', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const history = await getUserPaymentHistory(userId);
    res.json(history);
  } catch (err) {
    console.error('Failed to load payment history:', err);
    res.status(500).json({ error: 'Failed to load payment history' });
  }
});

// ---------------------------------------------------------------------------
// Webhook Handler
// ---------------------------------------------------------------------------

export async function handleWebhookRoute(req: Request, res: Response): Promise<void> {
  const signature =
    (req.headers['x-razorpay-signature'] as string) ||
    (req.headers['x-youpi-signature'] as string) ||
    '';
  if (!signature) {
    res.status(400).json({ error: 'Missing webhook signature header' });
    return;
  }

  try {
    const rawBody = req.body;
    const result = await processWebhook(rawBody, signature);
    res.json({ status: 'ok', ...result });
  } catch (err) {
    console.warn('Webhook rejected:', (err as Error).message);
    res.status(400).json({ error: 'Webhook verification or processing failed' });
  }
}

