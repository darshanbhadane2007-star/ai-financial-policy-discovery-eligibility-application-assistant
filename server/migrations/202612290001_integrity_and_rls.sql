-- ============================================================
-- SchemeGuide Integrity Constraints, Missing Indexes & RLS
-- ============================================================
-- Migration: 202612290001_integrity_and_rls.sql
-- Safe, idempotent, and data-preserving (no DROP TABLE / TRUNCATE).
-- ============================================================

-- 1. Missing foreign-key & chronological query indexes
CREATE INDEX IF NOT EXISTS idx_documents_case ON documents(case_id);
CREATE INDEX IF NOT EXISTS idx_required_docs_scheme ON required_documents(scheme_id);
CREATE INDEX IF NOT EXISTS idx_customer_apps_user_created ON customer_applications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_service_quotes_user_created ON service_quotes(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_user_created ON payments(user_id, created_at DESC);

-- 2. Data-integrity CHECK constraints (NOT VALID first so legacy rows never block migration;
--    validate once existing data is audited)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_facts_confidence_range') THEN
    ALTER TABLE facts
      ADD CONSTRAINT chk_facts_confidence_range CHECK (confidence >= 0 AND confidence <= 1) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_quotes_amounts_valid') THEN
    ALTER TABLE service_quotes
      ADD CONSTRAINT chk_quotes_amounts_valid
      CHECK (subtotal_paise >= 0 AND tax_paise >= 0 AND total_paise = subtotal_paise + tax_paise) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_quotes_status_valid') THEN
    ALTER TABLE service_quotes
      ADD CONSTRAINT chk_quotes_status_valid
      CHECK (status IN ('ISSUED', 'APPROVED', 'PAID', 'EXPIRED', 'CANCELLED')) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_amount_positive') THEN
    ALTER TABLE payments
      ADD CONSTRAINT chk_payments_amount_positive CHECK (amount_paise > 0) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_status_valid') THEN
    ALTER TABLE payments
      ADD CONSTRAINT chk_payments_status_valid
      CHECK (status IN ('CREATED', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED')) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_webhook_status_valid') THEN
    ALTER TABLE payment_webhook_events
      ADD CONSTRAINT chk_webhook_status_valid
      CHECK (processing_status IN ('PENDING', 'PROCESSED', 'FAILED', 'IGNORED')) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_customer_apps_status_valid') THEN
    ALTER TABLE customer_applications
      ADD CONSTRAINT chk_customer_apps_status_valid
      CHECK (application_status IN ('DRAFT', 'QUOTED', 'PAYMENT_PENDING', 'PAID', 'SUBMITTED', 'CANCELLED')) NOT VALID;
  END IF;
END $$;

-- 3. Row Level Security (Supabase / multi-tenant isolation)
-- Public catalog stays readable; applicant PII & payments require owner or service_role.
ALTER TABLE schemes ENABLE ROW LEVEL SECURITY;
ALTER TABLE required_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE applicants ENABLE ROW LEVEL SECURITY;
ALTER TABLE assessment_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE facts ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheme_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE rule_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE review_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_webhook_events ENABLE ROW LEVEL SECURITY;

-- Public read policies for non-sensitive government scheme catalog
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'schemes' AND policyname = 'schemes_public_read') THEN
    CREATE POLICY schemes_public_read ON schemes FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'required_documents' AND policyname = 'required_documents_public_read') THEN
    CREATE POLICY required_documents_public_read ON required_documents FOR SELECT USING (true);
  END IF;

  -- Owner-scoped policies for Supabase Auth users (service_role bypasses RLS automatically)
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'customer_applications' AND policyname = 'customer_apps_owner_select') THEN
    CREATE POLICY customer_apps_owner_select ON customer_applications
      FOR SELECT USING (auth.uid()::text = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'service_quotes' AND policyname = 'service_quotes_owner_select') THEN
    CREATE POLICY service_quotes_owner_select ON service_quotes
      FOR SELECT USING (auth.uid()::text = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'payments' AND policyname = 'payments_owner_select') THEN
    CREATE POLICY payments_owner_select ON payments
      FOR SELECT USING (auth.uid()::text = user_id);
  END IF;
END $$;

-- Note: applicants, assessment_cases, documents, facts, scheme_evaluations, rule_results,
-- review_cases, and payment_webhook_events have no permissive public/anon policy, so they
-- default-deny non-service_role access until user_id ownership is linked on assessment_cases.
