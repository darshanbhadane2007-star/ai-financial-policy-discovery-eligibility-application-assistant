import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/auth';
import {
  createCustomerApplication,
  getQuoteForApplication,
  approveServiceQuote,
  createRazorpayOrder,
  verifyPaymentSignature,
  processWebhook,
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
    res.status(404).json({ error: (err as Error).message });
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
    res.status(400).json({ error: (err as Error).message });
  }
});

// ---------------------------------------------------------------------------
// Payment Orders & Verification
// ---------------------------------------------------------------------------

// POST /api/v1/payments/create-order
paymentRouter.post('/payments/create-order', requireAuth, async (req: Request, res: Response) => {
  try {
    const { quoteId } = req.body || {};
    if (!quoteId) {
      res.status(400).json({ error: 'quoteId is required' });
      return;
    }

    const userId = req.user!.id;
    const orderData = await createRazorpayOrder(quoteId, userId);
    res.status(201).json(orderData);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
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
    res.status(400).json({ success: false, error: (err as Error).message });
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
    res.status(400).json({ error: (err as Error).message });
  }
}

