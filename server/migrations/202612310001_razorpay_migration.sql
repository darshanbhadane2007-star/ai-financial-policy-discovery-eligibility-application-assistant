-- Mirror of supabase/migrations/202612310001_razorpay_payments_and_refunds.sql
-- Safe, non-destructive, idempotent Razorpay migration for standalone PostgreSQL.

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS service_id TEXT,
  ADD COLUMN IF NOT EXISTS internal_order_ref TEXT,
  ADD COLUMN IF NOT EXISTS provider_status TEXT,
  ADD COLUMN IF NOT EXISTS refund_status TEXT NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS refunded_amount_paise INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS razorpay_signature_verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'test',
  ADD COLUMN IF NOT EXISTS receipt_number TEXT,
  ADD COLUMN IF NOT EXISTS order_paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE payments
  ALTER COLUMN gateway SET DEFAULT 'RAZORPAY';

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_internal_order_ref
  ON payments (internal_order_ref)
  WHERE internal_order_ref IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_razorpay_payment_id
  ON payments (razorpay_payment_id)
  WHERE razorpay_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_mode_status
  ON payments (mode, status, created_at DESC);

ALTER TABLE payments DROP CONSTRAINT IF EXISTS chk_payments_status_valid;
ALTER TABLE payments
  ADD CONSTRAINT chk_payments_status_valid
  CHECK (status IN (
    'CREATED',
    'PENDING',
    'AUTHORIZED',
    'CAPTURED',
    'FAILED',
    'REFUND_PENDING',
    'REFUNDED',
    'PARTIALLY_REFUNDED'
  )) NOT VALID;

ALTER TABLE payment_webhook_events
  ADD COLUMN IF NOT EXISTS payment_order_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS error_message TEXT;

CREATE INDEX IF NOT EXISTS idx_webhook_payment_order_id
  ON payment_webhook_events (payment_order_id)
  WHERE payment_order_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS payment_refunds (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  razorpay_refund_id TEXT UNIQUE,
  razorpay_payment_id TEXT,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSED', 'FAILED')),
  reason TEXT,
  idempotency_key TEXT UNIQUE,
  initiated_by TEXT NOT NULL,
  provider_status TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_refunds_payment_id
  ON payment_refunds (payment_id, created_at DESC);

CREATE TABLE IF NOT EXISTS payment_audit_logs (
  id TEXT PRIMARY KEY,
  payment_id TEXT REFERENCES payments(id) ON DELETE SET NULL,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL DEFAULT 'system',
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_audit_logs_payment_id
  ON payment_audit_logs (payment_id, created_at DESC);
