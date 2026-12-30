-- Security hardening & complete account erasure across all SchemeGuide SaaS tables

-- 1. Include all 5 SaaS tables in purge_my_account_data()
CREATE OR REPLACE FUNCTION public.purge_my_account_data()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  DELETE FROM public.user_notifications WHERE user_id = uid;
  DELETE FROM public.user_vault_documents WHERE user_id = uid;
  DELETE FROM public.user_applications WHERE user_id = uid;
  DELETE FROM public.user_assessments WHERE user_id = uid;
  DELETE FROM public.saved_schemes WHERE user_id = uid;
  DELETE FROM public.support_tickets WHERE user_id = uid;
  DELETE FROM public.user_preferences WHERE user_id = uid;
  DELETE FROM public.user_profiles WHERE user_id = uid;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_my_account_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purge_my_account_data() TO authenticated;

-- 2. Trigger function should never be directly callable by anon/authenticated
REVOKE ALL ON FUNCTION public.log_scheme_change() FROM PUBLIC, anon, authenticated;

-- 3. dashboard_catalog_breakdown() only reads public schemes; switch to SECURITY INVOKER
CREATE OR REPLACE FUNCTION public.dashboard_catalog_breakdown()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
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

REVOKE ALL ON FUNCTION public.dashboard_catalog_breakdown() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.dashboard_catalog_breakdown() TO anon, authenticated;

-- 4. Force client-created support tickets to start with status = 'open'
DROP POLICY IF EXISTS support_tickets_insert_own ON public.support_tickets;
CREATE POLICY support_tickets_insert_own ON public.support_tickets
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND status = 'open');

-- 5. Tighten document vault metadata constraints & drop unused UPDATE policy
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vault_mime_allowed') THEN
    ALTER TABLE public.user_vault_documents
      ADD CONSTRAINT chk_vault_mime_allowed
      CHECK (mime_type IN ('application/pdf', 'image/png', 'image/jpeg', 'image/webp'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vault_path_scoped') THEN
    ALTER TABLE public.user_vault_documents
      ADD CONSTRAINT chk_vault_path_scoped
      CHECK (storage_path LIKE user_id::text || '/%' AND storage_path !~ '(^|/)\.\.(/|$)');
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_vault_documents_path ON public.user_vault_documents (storage_path);
DROP POLICY IF EXISTS vault_update_own ON storage.objects;
