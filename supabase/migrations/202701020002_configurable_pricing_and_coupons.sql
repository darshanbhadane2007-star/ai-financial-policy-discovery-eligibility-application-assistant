-- =============================================================================
-- SchemeGuide Configurable Service Pricing, Coupons, Entitlements & Audit Log
-- Migration: 202701020002_configurable_pricing_and_coupons.sql
-- Non-destructive, idempotent extension of existing payment tables.
-- All monetary amounts are stored as integer paise (INR * 100).
-- =============================================================================

-- 1. Singleton platform payment & free-mode configuration
CREATE TABLE IF NOT EXISTS public.payment_settings (
  id TEXT PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  free_mode BOOLEAN NOT NULL DEFAULT false,
  paid_services_enabled BOOLEAN NOT NULL DEFAULT true,
  razorpay_enabled BOOLEAN NOT NULL DEFAULT true,
  gst_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 18.00 CHECK (gst_rate_pct >= 0 AND gst_rate_pct <= 28),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  legal_disclaimer TEXT NOT NULL DEFAULT 'Service fee paid directly to SchemeGuide for optional application assistance, not a government fee. Government scheme eligibility and approvals are determined solely by the respective government department.',
  refund_policy TEXT NOT NULL DEFAULT 'Full refund available if cancelled before specialist review begins. Once document verification or filing assistance starts, refunds are evaluated pro-rata within 5-7 business days.',
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.payment_settings (id) VALUES ('default')
ON CONFLICT (id) DO NOTHING;

-- 2. Database-driven service catalog (integer paise — never hardcoded in UI)
CREATE TABLE IF NOT EXISTS public.service_catalog (
  service_id TEXT PRIMARY KEY CHECK (service_id ~ '^[a-z0-9][a-z0-9_-]{2,63}$'),
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  base_price_paise INTEGER NOT NULL CHECK (base_price_paise >= 0),
  discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  taxable BOOLEAN NOT NULL DEFAULT true,
  tax_rate_pct NUMERIC(5,2) CHECK (tax_rate_pct IS NULL OR (tax_rate_pct >= 0 AND tax_rate_pct <= 28)),
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_fee_waived BOOLEAN NOT NULL DEFAULT false,
  activation_rule TEXT NOT NULL DEFAULT 'ON_PAYMENT_VERIFIED'
    CHECK (activation_rule IN ('ON_PAYMENT_VERIFIED', 'FREE_IMMEDIATE', 'ADMIN_APPROVAL')),
  sort_order INTEGER NOT NULL DEFAULT 100,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_service_discount_le_base CHECK (discount_paise <= base_price_paise)
);

INSERT INTO public.service_catalog (
  service_id, category, title, description, base_price_paise, discount_paise, taxable, is_active, is_fee_waived, activation_rule, sort_order
) VALUES
  (
    'application_assistance_standard',
    'Application Assistance',
    'Full Application Preparation & Verification',
    'Document verification, deterministic eligibility audit, and official portal filing guidance.',
    79800, 0, true, true, false, 'ON_PAYMENT_VERIFIED', 10
  ),
  (
    'document_verification_only',
    'Document Review',
    'Document Readiness & Eligibility Audit',
    'Detailed review of supporting documents against official scheme eligibility rules.',
    29900, 0, true, true, false, 'ON_PAYMENT_VERIFIED', 20
  ),
  (
    'eligibility_report_personalized',
    'Eligibility Report',
    'Personalized Eligibility Report',
    'Structured downloadable report covering matched schemes, gaps, and verification citations.',
    14900, 0, true, true, false, 'ON_PAYMENT_VERIFIED', 30
  ),
  (
    'document_checklist_assistance',
    'Document Checklist',
    'Document Checklist Assistance',
    'Guided checklist verification with issuing-authority instructions and format checks.',
    9900, 0, true, true, false, 'ON_PAYMENT_VERIFIED', 40
  ),
  (
    'priority_application_support',
    'Priority Assistance',
    'Priority Application Assistance',
    'Fast-track human review queue for document readiness and portal submission walkthrough.',
    99900, 0, true, true, false, 'ON_PAYMENT_VERIFIED', 50
  )
ON CONFLICT (service_id) DO NOTHING;

-- 3. Promotional coupons (default-deny RLS — validated server-side only)
CREATE TABLE IF NOT EXISTS public.payment_coupons (
  code TEXT PRIMARY KEY CHECK (code ~ '^[A-Z0-9_-]{3,32}$'),
  description TEXT NOT NULL DEFAULT '',
  discount_type TEXT NOT NULL CHECK (discount_type IN ('PERCENT', 'FLAT_PAISE')),
  discount_value INTEGER NOT NULL CHECK (discount_value > 0),
  max_discount_paise INTEGER CHECK (max_discount_paise IS NULL OR max_discount_paise > 0),
  min_order_paise INTEGER NOT NULL DEFAULT 0 CHECK (min_order_paise >= 0),
  max_redemptions INTEGER CHECK (max_redemptions IS NULL OR max_redemptions > 0),
  redemptions_count INTEGER NOT NULL DEFAULT 0 CHECK (redemptions_count >= 0),
  service_id TEXT REFERENCES public.service_catalog(service_id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  expires_at TIMESTAMPTZ,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_coupon_percent_range CHECK (discount_type <> 'PERCENT' OR discount_value <= 100)
);

CREATE INDEX IF NOT EXISTS idx_payment_coupons_active_service
  ON public.payment_coupons (is_active, service_id);

-- 4. Immutable administrative pricing audit log
CREATE TABLE IF NOT EXISTS public.pricing_audit_logs (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('settings', 'service', 'coupon')),
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_email TEXT,
  before_state JSONB,
  after_state JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pricing_audit_logs_created
  ON public.pricing_audit_logs (created_at DESC);

-- 5. Verified service entitlements (unlocked ONLY by verified payment, free mode, or waiver)
CREATE TABLE IF NOT EXISTS public.service_entitlements (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  scheme_id TEXT NOT NULL,
  service_id TEXT NOT NULL REFERENCES public.service_catalog(service_id) ON DELETE RESTRICT,
  application_id TEXT REFERENCES public.customer_applications(id) ON DELETE SET NULL,
  payment_id TEXT REFERENCES public.payments(id) ON DELETE SET NULL,
  source TEXT NOT NULL CHECK (source IN ('RAZORPAY_VERIFIED', 'FREE_MODE', 'FEE_WAIVED', 'COUPON_100')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED')),
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_service_entitlements_payment_unique
  ON public.service_entitlements (payment_id)
  WHERE payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_service_entitlements_user_scheme
  ON public.service_entitlements (user_id, scheme_id, status);

-- 6. Extend existing service_quotes and payments with immutable pricing snapshots
ALTER TABLE public.service_quotes
  ADD COLUMN IF NOT EXISTS service_id TEXT,
  ADD COLUMN IF NOT EXISTS coupon_code TEXT,
  ADD COLUMN IF NOT EXISTS base_amount_paise INTEGER,
  ADD COLUMN IF NOT EXISTS discount_paise INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pricing_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS coupon_code TEXT,
  ADD COLUMN IF NOT EXISTS pricing_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 7. Row Level Security (strict isolation)
ALTER TABLE public.payment_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_entitlements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payment_settings_public_read ON public.payment_settings;
CREATE POLICY payment_settings_public_read ON public.payment_settings
  FOR SELECT USING (true);

DROP POLICY IF EXISTS service_catalog_public_read ON public.service_catalog;
CREATE POLICY service_catalog_public_read ON public.service_catalog
  FOR SELECT USING (is_active = true);

-- payment_coupons & pricing_audit_logs: intentionally default-deny (service_role / admin API only)

DROP POLICY IF EXISTS service_entitlements_owner_select ON public.service_entitlements;
CREATE POLICY service_entitlements_owner_select ON public.service_entitlements
  FOR SELECT USING ((SELECT auth.uid())::text = user_id);
