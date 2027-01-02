import 'dotenv/config';

import crypto from 'crypto';
import express from 'express';
import cors from 'cors';
import { pool, closePool } from './db';

import { getCase, listCases, getEvaluation, listReviews, makeJob, tickJob, currency } from './api';
import { requireAuth } from './middleware/auth';
import { paymentRouter, handleRazorpayWebhookRoute } from './payments/payment.routes';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  const incoming = String(req.headers['x-request-id'] || '').trim();
  const safeReqId = /^[a-zA-Z0-9._-]{1,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  res.set('X-Request-Id', safeReqId);
  res.set('Cache-Control', 'no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  next();
});

const requireAuthInProd: express.RequestHandler = (req, res, next) =>
  process.env.NODE_ENV === 'production' ? void requireAuth(req, res, next) : next();

// Lightweight sliding-window rate limiter (per IP + route bucket)
const rateBuckets = new Map<string, number[]>();
function rateLimit(bucket: string, maxReq: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const key = `${bucket}:${req.ip || 'unknown'}`;
    const hits = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (hits.length >= maxReq) {
      res.status(429).json({ error: 'Too many requests' });
      return;
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    if (rateBuckets.size > 10_000) {
      for (const [k, v] of rateBuckets) {
        if (v.length === 0 || now - v[v.length - 1] >= windowMs) rateBuckets.delete(k);
      }
      if (rateBuckets.size > 10_000) {
        const oldest = rateBuckets.keys().next().value;
        if (oldest) rateBuckets.delete(oldest);
      }
    }
    next();
  };
}

const allowedOrigins = (process.env.ALLOWED_ORIGINS || process.env.FRONTEND_URL || '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);
app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : process.env.NODE_ENV === 'production' ? false : '*',
  })
);

// Razorpay webhook MUST receive the unmodified raw Buffer body for X-Razorpay-Signature HMAC-SHA256
const webhookLimiter = rateLimit('webhook', 120, 60_000);
const rawWebhookBody = express.raw({ type: 'application/json', limit: '1mb' });
app.post('/payments/razorpay/webhook', webhookLimiter, rawWebhookBody, handleRazorpayWebhookRoute);
app.post('/api/v1/payments/razorpay/webhook', webhookLimiter, rawWebhookBody, handleRazorpayWebhookRoute);

app.use(express.json({ limit: '256kb' }));
const paymentsLimiter = rateLimit('payments', 60, 60_000);
app.use('/payments', paymentsLimiter);
app.use('/api/v1/payments', paymentsLimiter);
app.use('/applications', paymentsLimiter);
app.use('/api/v1/applications', paymentsLimiter);
app.use('/quotes', paymentsLimiter);
app.use('/api/v1/quotes', paymentsLimiter);
app.use('/api/v1', paymentRouter);
app.use('/', paymentRouter);

// ---------------------------------------------------------------------------
// Health check
// ---------------------------------------------------------------------------
app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT NOW()');
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'degraded', error: 'Database unreachable' });
  }
});

// ---------------------------------------------------------------------------
// API: Cases
// ---------------------------------------------------------------------------

// GET /api/v1/cases/:case_id
app.get('/api/v1/cases/:caseId', requireAuthInProd, async (req, res) => {
  try {
    const result = await getCase(req.params.caseId);
    res.json(result);
  } catch {
    res.status(404).json({ error: 'Case not found' });
  }
});

// GET /api/v1/cases
app.get('/api/v1/cases', requireAuthInProd, async (_req, res) => {
  try {
    const result = await listCases();
    res.json(result);
  } catch {
    res.status(500).json({ error: 'Failed to list cases' });
  }
});

// ---------------------------------------------------------------------------
// API: Evaluations
// ---------------------------------------------------------------------------

// GET /api/v1/evaluations/:schemeId
app.get('/api/v1/evaluations/:schemeId', requireAuthInProd, async (req, res) => {
  try {
    const result = await getEvaluation(req.params.schemeId);
    if (!result) return res.status(404).json({ error: 'Evaluation not found' });
    res.json(result);
  } catch {
    res.status(500).json({ error: 'Failed to get evaluation' });
  }
});

// ---------------------------------------------------------------------------
// API: Reviews
// ---------------------------------------------------------------------------

// GET /api/v1/reviews
app.get('/api/v1/reviews', requireAuthInProd, async (_req, res) => {
  try {
    const result = await listReviews();
    res.json(result);
  } catch {
    res.status(500).json({ error: 'Failed to list reviews' });
  }
});

// ---------------------------------------------------------------------------
// API: Jobs (processing state machine)
// ---------------------------------------------------------------------------

// POST /api/v1/jobs — makeJob
app.post('/api/v1/jobs', requireAuthInProd, rateLimit('jobs', 30, 60_000), async (req, res) => {
  try {
    const { caseId } = req.body || {};
    const result = makeJob(caseId || 'case-2025-0417');
    res.json(result);
  } catch {
    res.status(500).json({ error: 'Failed to create job' });
  }
});

// POST /api/v1/jobs/:jobId/tick — tickJob
app.post('/api/v1/jobs/:jobId/tick', requireAuthInProd, rateLimit('jobs', 60, 60_000), async (req, res) => {
  try {
    const { job } = req.body || {};
    if (!job || !Array.isArray(job.steps) || job.steps.length === 0) {
      return res.status(400).json({ error: 'Valid job payload with steps array required' });
    }
    const result = tickJob(job);
    res.json(result);
  } catch {
    res.status(500).json({ error: 'Failed to tick job' });
  }
});

// ---------------------------------------------------------------------------
// API: Currency helper
// ---------------------------------------------------------------------------

// GET /api/v1/currency/:amount
app.get('/api/v1/currency/:amount', (req, res) => {
  try {
    const amount = Number(req.params.amount);
    if (!Number.isFinite(amount)) return res.status(400).json({ error: 'Invalid amount' });
    res.json(currency(amount));
  } catch {
    res.status(500).json({ error: 'Failed to format currency' });
  }
});

// Global error handler — reject any untrusted input type at the boundary.
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// ---------------------------------------------------------------------------
// Start server
// ---------------------------------------------------------------------------
const PORT = Number(process.env.PORT) || 8080;

let server: ReturnType<typeof app.listen>;
const start = async () => {
  try {
    // Check connection pool
    await pool.query('SELECT NOW()');
    console.log('✅ PostgreSQL database connected successfully');
  } catch (err: any) {
    console.warn('⚠️ PostgreSQL database not available, running in degraded DB mode:', err?.message || err);
  }

  server = app.listen(PORT, () => {
    console.log(`🚀 SchemeGuide backend listening on http://0.0.0.0:${PORT}`);
    console.log(`📊 Health: http://0.0.0.0:${PORT}/health`);
    console.log(`🔌 API base: http://0.0.0.0:${PORT}/api/v1/`);
  });
};

export { app };

if (process.env.NODE_ENV !== 'test') {
  start();
}

// Graceful shutdown on SIGTERM — drain HTTP requests before closing DB pool.
process.on('SIGTERM', async () => {
  console.log('🛑 SIGTERM received. Shutting down...');
  await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
  await closePool();
  process.exit(0);
});