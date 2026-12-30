-- =============================================================================
-- SchemeGuide Razorpay Migration (Non-destructive, Idempotent)
-- Migration: 202612310001_razorpay_payments_and_refunds.sql
-- Purpose: Extend existing payment tables for Razorpay Standard Checkout,
--          refund tracking, audit logging, and strict webhook idempotency.
--          Preserves all existing payment history (zero DROP TABLE / TRUNCATE).
-- =============================================================================

-- 1. Extend public.payments with Razorpay & lifecycle columns
ALTER TABLE public.payments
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

-- Default gateway stays RAZORPAY
ALTER TABLE public.payments
  ALTER COLUMN gateway SET DEFAULT 'RAZORPAY';

-- Unique internal order ref when populated
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_internal_order_ref
  ON public.payments (internal_order_ref)
  WHERE internal_order_ref IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_razorpay_payment_id
  ON public.payments (razorpay_payment_id)
  WHERE razorpay_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_mode_status
  ON public.payments (mode, status, created_at DESC);

-- Update status constraint to cover full Razorpay internal lifecycle
ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS chk_payments_status_valid;

ALTER TABLE public.payments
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

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_currency_inr') THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT chk_payments_currency_inr CHECK (currency = 'INR') NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_refund_amount_valid') THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT chk_payments_refund_amount_valid
      CHECK (refunded_amount_paise >= 0 AND refunded_amount_paise <= amount_paise) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_mode_valid') THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT chk_payments_mode_valid CHECK (mode IN ('test', 'live')) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_refund_status_valid') THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT chk_payments_refund_status_valid
      CHECK (refund_status IN ('NONE', 'PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED', 'FAILED')) NOT VALID;
  END IF;
END $$;

-- Align customer_applications status constraint with TypeScript ApplicationStatus
ALTER TABLE public.customer_applications
  DROP CONSTRAINT IF EXISTS chk_customer_apps_status_valid;

ALTER TABLE public.customer_applications
  ADD CONSTRAINT chk_customer_apps_status_valid
  CHECK (application_status IN (
    'DRAFT',
    'SUBMITTED',
    'QUOTED',
    'PAYMENT_PENDING',
    'PAID',
    'PROCESSING',
    'GOVERNMENT_SUBMITTED',
    'APPROVED',
    'REJECTED',
    'CANCELLED'
  )) NOT VALID;

-- 2. Extend public.payment_webhook_events for traceability
ALTER TABLE public.payment_webhook_events
  ADD COLUMN IF NOT EXISTS payment_order_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS error_message TEXT;

CREATE INDEX IF NOT EXISTS idx_webhook_payment_order_id
  ON public.payment_webhook_events (payment_order_id)
  WHERE payment_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_webhook_received_at
  ON public.payment_webhook_events (received_at DESC);

-- 3. Refunds table
CREATE TABLE IF NOT EXISTS public.payment_refunds (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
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
  ON public.payment_refunds (payment_id, created_at DESC);

ALTER TABLE public.payment_refunds ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'payment_refunds' AND policyname = 'payment_refunds_owner_select'
  ) THEN
    CREATE POLICY payment_refunds_owner_select ON public.payment_refunds
      FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.payments p
          WHERE p.id = payment_refunds.payment_id
            AND p.user_id = (SELECT auth.uid())::text
        )
      );
  END IF;
END $$;

-- 4. Payment audit log table (service_role only — default-deny for anon/authenticated)
CREATE TABLE IF NOT EXISTS public.payment_audit_logs (
  id TEXT PRIMARY KEY,
  payment_id TEXT REFERENCES public.payments(id) ON DELETE SET NULL,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL DEFAULT 'system',
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_audit_logs_payment_id
  ON public.payment_audit_logs (payment_id, created_at DESC);

ALTER TABLE public.payment_audit_logs ENABLE ROW LEVEL SECURITY;

-- 5. Tighten owner-select RLS on payment tables with (SELECT auth.uid())::text initplan caching
DO $$
BEGIN
  DROP POLICY IF EXISTS customer_apps_owner_select ON public.customer_applications;
  CREATE POLICY customer_apps_owner_select ON public.customer_applications
    FOR SELECT USING ((SELECT auth.uid())::text = user_id);

  DROP POLICY IF EXISTS service_quotes_owner_select ON public.service_quotes;
  CREATE POLICY service_quotes_owner_select ON public.service_quotes
    FOR SELECT USING ((SELECT auth.uid())::text = user_id);

  DROP POLICY IF EXISTS payments_owner_select ON public.payments;
  CREATE POLICY payments_owner_select ON public.payments
    FOR SELECT USING ((SELECT auth.uid())::text = user_id);
END $$;
