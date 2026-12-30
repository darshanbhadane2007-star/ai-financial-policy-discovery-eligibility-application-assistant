-- SchemeGuide Enterprise SaaS Platform Tables & Private Document Vault
-- Strict per-user RLS (auth.uid() = user_id). Reuses existing schemes/profiles/preferences/tickets.

CREATE TABLE IF NOT EXISTS public.saved_schemes (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scheme_id text NOT NULL,
  scheme_name text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, scheme_id)
);

CREATE TABLE IF NOT EXISTS public.user_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_evaluated int NOT NULL DEFAULT 0 CHECK (total_evaluated >= 0),
  eligible_count int NOT NULL DEFAULT 0 CHECK (eligible_count >= 0),
  review_count int NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  not_eligible_count int NOT NULL DEFAULT 0 CHECK (not_eligible_count >= 0),
  top_matches jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_user_assessments_user_created ON public.user_assessments (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.user_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scheme_id text NOT NULL,
  scheme_name text NOT NULL,
  reference_no text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Ready to Apply', 'Submitted', 'Under Review', 'Approved', 'Rejected')),
  important_date date,
  notes text NOT NULL DEFAULT '',
  status_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_user_applications_user_updated ON public.user_applications (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.user_vault_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'Identity',
  file_name text NOT NULL,
  storage_path text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  consent_reuse boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_user_vault_documents_user ON public.user_vault_documents (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.user_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'system' CHECK (kind IN ('assessment', 'saved_scheme', 'application', 'missing_info', 'deadline', 'rule_change', 'system')),
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  scheme_id text,
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_user_notifications_user_created ON public.user_notifications (user_id, created_at DESC);

-- Enable RLS on all new tables
ALTER TABLE public.saved_schemes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_vault_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;

-- Policies (drop + create for idempotency)
DROP POLICY IF EXISTS saved_schemes_owner ON public.saved_schemes;
CREATE POLICY saved_schemes_owner ON public.saved_schemes
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS user_assessments_owner ON public.user_assessments;
CREATE POLICY user_assessments_owner ON public.user_assessments
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS user_applications_owner ON public.user_applications;
CREATE POLICY user_applications_owner ON public.user_applications
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS user_vault_documents_owner ON public.user_vault_documents;
CREATE POLICY user_vault_documents_owner ON public.user_vault_documents
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS user_notifications_owner ON public.user_notifications;
CREATE POLICY user_notifications_owner ON public.user_notifications
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Updated-at triggers (reusing existing public.set_row_updated_at if present)
DROP TRIGGER IF EXISTS trg_user_applications_updated_at ON public.user_applications;
CREATE TRIGGER trg_user_applications_updated_at
  BEFORE UPDATE ON public.user_applications
  FOR EACH ROW EXECUTE FUNCTION public.set_row_updated_at();

DROP TRIGGER IF EXISTS trg_user_vault_documents_updated_at ON public.user_vault_documents;
CREATE TRIGGER trg_user_vault_documents_updated_at
  BEFORE UPDATE ON public.user_vault_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_row_updated_at();

-- Private storage bucket for Document Vault (10 MB max, strict MIME list)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'document-vault',
  'document-vault',
  false,
  10485760,
  ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- Folder-scoped RLS on storage.objects: user can only access `<auth.uid()>/*`
DROP POLICY IF EXISTS vault_read_own ON storage.objects;
CREATE POLICY vault_read_own ON storage.objects
  FOR SELECT USING (bucket_id = 'document-vault' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS vault_insert_own ON storage.objects;
CREATE POLICY vault_insert_own ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'document-vault' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS vault_update_own ON storage.objects;
CREATE POLICY vault_update_own ON storage.objects
  FOR UPDATE USING (bucket_id = 'document-vault' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS vault_delete_own ON storage.objects;
CREATE POLICY vault_delete_own ON storage.objects
  FOR DELETE USING (bucket_id = 'document-vault' AND (storage.foldername(name))[1] = auth.uid()::text);

-- Real aggregate breakdown across all 4,699+ schemes (no hardcoded dashboard stats)
CREATE OR REPLACE FUNCTION public.dashboard_catalog_breakdown()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH base AS (
    SELECT
      lower(coalesce(name,'') || ' ' || coalesce(purpose,'') || ' ' || coalesce(overview,'') || ' ' || coalesce(category,'')) AS hay,
      (CASE
        WHEN criteria->'states' IS NULL THEN 0
        WHEN jsonb_typeof(criteria->'states') = 'array' THEN jsonb_array_length(criteria->'states')
        WHEN jsonb_typeof(criteria->'states') = 'string' AND length(trim(criteria->>'states')) > 0 THEN 1
        ELSE 0
      END) = 0 AS is_national,
      coalesce(nullif(trim(application_url), ''), '') <> '' AS has_link
    FROM public.schemes
  )
  SELECT jsonb_build_object(
    'total_schemes', count(*),
    'national_count', count(*) FILTER (WHERE is_national),
    'state_count', count(*) FILTER (WHERE NOT is_national),
    'with_official_link', count(*) FILTER (WHERE has_link),
    'sectors', jsonb_build_array(
      jsonb_build_object('label', 'Education & Learning', 'count', count(*) FILTER (WHERE hay ~ '(scholar|student|education|fellowship|tuition|school|college|hostel|stipend)')),
      jsonb_build_object('label', 'Agriculture & Rural', 'count', count(*) FILTER (WHERE hay ~ '(farm|agri|kisan|crop|irrigat|soil|seed|dairy|fish|poultry|rural)')),
      jsonb_build_object('label', 'Business & Entrepreneurship', 'count', count(*) FILTER (WHERE hay ~ '(business|msme|startup|entrepreneur|enterprise|udyog|artisan|mudra|subsidy|khadi)')),
      jsonb_build_object('label', 'Skills & Employment', 'count', count(*) FILTER (WHERE hay ~ '(skill|train|employ|apprentice|livelihood|worker|labour|shram|rojgar)')),
      jsonb_build_object('label', 'Women & Child', 'count', count(*) FILTER (WHERE hay ~ '(women|woman|mahila|girl|child|matern|widow|beti|balika|anganwadi)')),
      jsonb_build_object('label', 'Healthcare', 'count', count(*) FILTER (WHERE hay ~ '(health|medic|hospital|arogya|disease|treatment|wellness|ayush)')),
      jsonb_build_object('label', 'Banking & Financial Services', 'count', count(*) FILTER (WHERE hay ~ '(loan|credit|bank|insur|pension|finance|interest|deposit)')),
      jsonb_build_object('label', 'Housing & Social Welfare', 'count', count(*) FILTER (WHERE hay ~ '(hous|awas|shelter|pension|disab|divyang|senior|elder|welfare|bpl)'))
    )
  )
  FROM base;
$$;

GRANT EXECUTE ON FUNCTION public.dashboard_catalog_breakdown() TO anon, authenticated;
