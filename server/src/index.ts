import 'dotenv/config';

import express from 'express';
import cors from 'cors';
import { pool, closePool } from './db';

import { getCase, listCases, getEvaluation, listReviews, makeJob, tickJob, currency } from './api';
import { paymentRouter, handleWebhookRoute } from './payments/payment.routes';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const allowedOrigins = (process.env.ALLOWED_ORIGINS || process.env.FRONTEND_URL || '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);
app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : process.env.NODE_ENV === 'production' ? false : '*',
  })
);

// Webhook route MUST receive raw body for HMAC cryptographic verification
app.post('/api/v1/payments/webhook', express.raw({ type: 'application/json' }), handleWebhookRoute);

app.use(express.json());
app.use('/api/v1', paymentRouter);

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
app.get('/api/v1/cases/:caseId', async (req, res) => {
  try {
    const result = await getCase(req.params.caseId);
    res.json(result);
  } catch {
    res.status(404).json({ error: 'Case not found' });
  }
});

// GET /api/v1/cases
app.get('/api/v1/cases', async (_req, res) => {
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
app.get('/api/v1/evaluations/:schemeId', async (req, res) => {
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
app.get('/api/v1/reviews', async (_req, res) => {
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
app.post('/api/v1/jobs', async (req, res) => {
  try {
    const { caseId } = req.body || {};
    const result = makeJob(caseId || 'case-2025-0417');
    res.json(result);
  } catch {
    res.status(500).json({ error: 'Failed to create job' });
  }
});

// POST /api/v1/jobs/:jobId/tick — tickJob
app.post('/api/v1/jobs/:jobId/tick', async (req, res) => {
  try {
    const { job } = req.body || {};
    if (!job) return res.status(400).json({ error: 'Job payload required' });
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
    if (isNaN(amount)) return res.status(400).json({ error: 'Invalid amount' });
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

// Graceful shutdown on SIGTERM — closes both HTTP and DB pools.
process.on('SIGTERM', async () => {
  console.log('🛑 SIGTERM received. Shutting down...');
  await closePool();
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  process.exit(0);
});