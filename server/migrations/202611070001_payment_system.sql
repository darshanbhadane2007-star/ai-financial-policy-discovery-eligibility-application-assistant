-- ============================================================
-- SchemeGuide Payment Gateway Migration (Razorpay Service Fee Integration)
-- ============================================================
-- Migration: 202611070001_payment_system.sql
-- Purpose: Support itemized service fee quotes and Razorpay payment tracking
-- ============================================================

-- 1. Customer Applications
CREATE TABLE IF NOT EXISTS customer_applications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  scheme_id TEXT NOT NULL REFERENCES schemes(scheme_id) ON DELETE CASCADE,
  case_id TEXT REFERENCES assessment_cases(case_id) ON DELETE SET NULL,
  application_status TEXT NOT NULL DEFAULT 'DRAFT',
  service_required TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customer_apps_user ON customer_applications(user_id);
CREATE INDEX IF NOT EXISTS idx_customer_apps_scheme ON customer_applications(scheme_id);
CREATE INDEX IF NOT EXISTS idx_customer_apps_status ON customer_applications(application_status);

-- 2. Service Quotes (Amounts strictly stored in integer paise)
CREATE TABLE IF NOT EXISTS service_quotes (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES customer_applications(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  items JSONB NOT NULL,
  subtotal_paise INTEGER NOT NULL,
  tax_paise INTEGER NOT NULL DEFAULT 0,
  total_paise INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'ISSUED',
  approved_at TIMESTAMP,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_quotes_app ON service_quotes(application_id);
CREATE INDEX IF NOT EXISTS idx_service_quotes_user ON service_quotes(user_id);
CREATE INDEX IF NOT EXISTS idx_service_quotes_status ON service_quotes(status);

-- 3. Payments
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES customer_applications(id) ON DELETE CASCADE,
  quote_id TEXT NOT NULL REFERENCES service_quotes(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  gateway TEXT NOT NULL DEFAULT 'RAZORPAY',
  razorpay_order_id TEXT NOT NULL UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  amount_paise INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'CREATED',
  payment_method TEXT,
  verified_at TIMESTAMP,
  captured_at TIMESTAMP,
  failure_reason TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(razorpay_order_id);
CREATE INDEX IF NOT EXISTS idx_payments_quote ON payments(quote_id);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);

-- 4. Payment Webhook Events (Idempotency)
CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  processing_status TEXT NOT NULL DEFAULT 'PENDING',
  received_at TIMESTAMP NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_webhook_event_id ON payment_webhook_events(event_id);
CREATE INDEX IF NOT EXISTS idx_webhook_status ON payment_webhook_events(processing_status);

