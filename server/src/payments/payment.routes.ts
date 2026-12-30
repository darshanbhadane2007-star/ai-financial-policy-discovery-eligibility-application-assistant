import { Router } from 'express';
import { requireAdmin, requireAuth } from '../middleware/auth';
import {
  handleAdminPaymentsOverview,
  handleApproveQuote,
  handleCreateApplication,
  handleCreateRazorpayOrder,
  handleGetPaymentHistory,
  handleGetPaymentStatus,
  handleGetQuote,
  handleListServices,
  handleReconcilePayments,
  handleRefundPayment,
  handleVerifyRazorpayPayment,
  handleRazorpayWebhookRoute,
} from './payment.controller';

export const paymentRouter = Router();

// Applications & Server-Computed Quotes
paymentRouter.post('/applications', requireAuth, handleCreateApplication);
paymentRouter.get('/applications/:id/quote', requireAuth, handleGetQuote);
paymentRouter.post('/quotes/:id/approve', requireAuth, handleApproveQuote);

// Razorpay Standard Checkout Endpoints (primary)
paymentRouter.get('/payments/services', handleListServices);
paymentRouter.post('/payments/razorpay/create-order', requireAuth, handleCreateRazorpayOrder);
paymentRouter.post('/payments/razorpay/verify', requireAuth, handleVerifyRazorpayPayment);
paymentRouter.post('/payments/reconcile', handleReconcilePayments);
paymentRouter.get('/payments/history', requireAuth, handleGetPaymentHistory);
paymentRouter.get('/payments/admin/overview', requireAuth, requireAdmin, handleAdminPaymentsOverview);
paymentRouter.get('/payments/:paymentId/status', requireAuth, handleGetPaymentStatus);
paymentRouter.post('/payments/:paymentId/refund', requireAuth, requireAdmin, handleRefundPayment);

export { handleRazorpayWebhookRoute };
