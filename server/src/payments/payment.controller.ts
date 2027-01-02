import crypto from 'crypto';
import type { Request, Response } from 'express';
import { isAdminUser } from '../middleware/auth';
import {
  approveServiceQuote,
  createCustomerApplication,
  createRazorpayOrder,
  getAdminPaymentsOverview,
  getPaymentStatus,
  getQuoteForApplication,
  getUserPaymentHistory,
  reconcilePendingPayments,
} from './razorpay.order.service';
import { verifyAndFinalizeRazorpayPayment } from './razorpay.verification.service';
import { processRazorpayWebhook } from './razorpay.webhook.service';
import { initiateRazorpayRefund } from './razorpay.refund.service';
import { PaymentError, SERVICE_CATALOGUE } from './payment.types';

function sendError(res: Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof PaymentError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  console.error(fallbackMessage, err);
  res.status(500).json({ error: fallbackMessage });
}

export async function handleListServices(_req: Request, res: Response): Promise<void> {
  const services = Object.values(SERVICE_CATALOGUE).map((pkg) => {
    const subtotalPaise = pkg.items.reduce((sum, i) => sum + i.amountPaise, 0);
    const taxPaise = Math.round(subtotalPaise * pkg.gstRate);
    return {
      serviceId: pkg.serviceId,
      title: pkg.title,
      description: pkg.description,
      items: pkg.items,
      subtotalPaise,
      taxPaise,
      totalPaise: subtotalPaise + taxPaise,
      currency: 'INR',
    };
  });
  res.json({ services });
}

export async function handleCreateApplication(req: Request, res: Response): Promise<void> {
  try {
    const { schemeId, caseId, serviceId, serviceRequired } = req.body || {};
    if (!schemeId || typeof schemeId !== 'string' || schemeId.trim().length > 120) {
      res.status(400).json({ error: 'Valid schemeId string is required' });
      return;
    }

    const result = await createCustomerApplication({
      userId: req.user!.id,
      schemeId: schemeId.trim(),
      caseId: typeof caseId === 'string' ? caseId.trim() : undefined,
      serviceId: typeof serviceId === 'string' ? serviceId.trim() : undefined,
      serviceRequired:
        typeof serviceRequired === 'string' ? serviceRequired.trim().slice(0, 200) : undefined,
    });
    res.status(201).json(result);
  } catch (err) {
    sendError(res, err, 'Failed to create application');
  }
}

export async function handleGetQuote(req: Request, res: Response): Promise<void> {
  try {
    const quote = await getQuoteForApplication(req.params.id, req.user!.id);
    res.json(quote);
  } catch (err) {
    sendError(res, err, 'Service quote not found or access denied');
  }
}

export async function handleApproveQuote(req: Request, res: Response): Promise<void> {
  try {
    const quote = await approveServiceQuote(req.params.id, req.user!.id);
    res.json(quote);
  } catch (err) {
    sendError(res, err, 'Unable to approve quote');
  }
}

export async function handleCreateRazorpayOrder(req: Request, res: Response): Promise<void> {
  try {
    const { quoteId, schemeId, caseId, serviceId } = req.body || {};
    // Explicitly ignore any client-supplied amount/currency/price fields
    const order = await createRazorpayOrder({
      userId: req.user!.id,
      quoteId: typeof quoteId === 'string' && quoteId.trim() ? quoteId.trim() : undefined,
      schemeId: typeof schemeId === 'string' && schemeId.trim() ? schemeId.trim() : undefined,
      caseId: typeof caseId === 'string' && caseId.trim() ? caseId.trim() : undefined,
      serviceId: typeof serviceId === 'string' && serviceId.trim() ? serviceId.trim() : undefined,
    });
    res.status(201).json(order);
  } catch (err) {
    sendError(res, err, 'Unable to create Razorpay order');
  }
}

export async function handleVerifyRazorpayPayment(req: Request, res: Response): Promise<void> {
  try {
    const body = req.body || {};
    const orderId = String(body.orderId || body.razorpay_order_id || '').trim();
    const razorpayOrderId = body.razorpay_order_id ? String(body.razorpay_order_id).trim() : undefined;
    const razorpayPaymentId = String(body.razorpay_payment_id || body.paymentId || '').trim();
    const razorpaySignature = String(body.razorpay_signature || body.signature || '').trim();

    if (!orderId || !razorpayPaymentId || !razorpaySignature) {
      res.status(400).json({
        success: false,
        error: 'orderId, razorpay_payment_id, and razorpay_signature are required',
      });
      return;
    }

    const receipt = await verifyAndFinalizeRazorpayPayment({
      orderId,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      userId: req.user!.id,
    });

    res.json({ success: true, receipt });
  } catch (err) {
    if (err instanceof PaymentError) {
      res.status(err.statusCode).json({
        success: false,
        error: err.message,
        code: err.code,
      });
      return;
    }
    console.warn('Razorpay payment verification failed:', (err as Error).message);
    res.status(400).json({ success: false, error: 'Payment verification failed' });
  }
}

export async function handleGetPaymentStatus(req: Request, res: Response): Promise<void> {
  try {
    const data = await getPaymentStatus(req.params.paymentId, req.user!.id, isAdminUser(req.user));
    res.json(data);
  } catch (err) {
    sendError(res, err, 'Unable to fetch payment status');
  }
}

export async function handleGetPaymentHistory(req: Request, res: Response): Promise<void> {
  try {
    const history = await getUserPaymentHistory(req.user!.id);
    res.json(history);
  } catch (err) {
    sendError(res, err, 'Failed to load payment history');
  }
}

export async function handleAdminPaymentsOverview(_req: Request, res: Response): Promise<void> {
  try {
    const overview = await getAdminPaymentsOverview();
    res.json(overview);
  } catch (err) {
    sendError(res, err, 'Failed to load admin payments overview');
  }
}

export async function handleRefundPayment(req: Request, res: Response): Promise<void> {
  try {
    const { amountPaise, reason, idempotencyKey } = req.body || {};
    const parsedAmount =
      amountPaise !== undefined && amountPaise !== null && amountPaise !== ''
        ? Number(amountPaise)
        : undefined;

    const result = await initiateRazorpayRefund({
      paymentId: req.params.paymentId,
      amountPaise: parsedAmount,
      reason: typeof reason === 'string' ? reason : undefined,
      idempotencyKey:
        typeof idempotencyKey === 'string' && idempotencyKey.trim().length <= 128
          ? idempotencyKey.trim()
          : undefined,
      adminUserId: req.user!.id,
    });
    res.status(201).json(result);
  } catch (err) {
    sendError(res, err, 'Unable to initiate refund');
  }
}

export async function handleReconcilePayments(req: Request, res: Response): Promise<void> {
  const configuredSecret = process.env.RECONCILE_SECRET || '';
  if (!configuredSecret) {
    res.status(503).json({ error: 'Reconciliation endpoint is not configured' });
    return;
  }
  const provided = String(req.headers['x-reconcile-secret'] || '');
  const expectedBuf = Buffer.from(configuredSecret, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  try {
    const rawMins = Number(req.body?.maxAgeMinutes ?? 30);
    const result = await reconcilePendingPayments(Number.isFinite(rawMins) ? rawMins : 30);
    res.json({ status: 'ok', ...result });
  } catch (err) {
    sendError(res, err, 'Reconciliation failed');
  }
}

export async function handleRazorpayWebhookRoute(req: Request, res: Response): Promise<void> {
  const signature = String(req.headers['x-razorpay-signature'] || '');
  const eventId = req.headers['x-razorpay-event-id']
    ? String(req.headers['x-razorpay-event-id'])
    : undefined;
  if (!signature) {
    res.status(400).json({ error: 'Missing X-Razorpay-Signature header' });
    return;
  }

  try {
    const result = await processRazorpayWebhook(req.body, signature, eventId);
    res.json({ status: 'ok', ...result });
  } catch (err) {
    sendError(res, err, 'Webhook verification or processing failed');
  }
}
