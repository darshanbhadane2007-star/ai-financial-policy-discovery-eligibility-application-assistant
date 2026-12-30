-- Real-time scheme update feed backed by trigger on public.schemes + Supabase Realtime publication

CREATE TABLE IF NOT EXISTS public.scheme_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scheme_id text NOT NULL,
  scheme_name text NOT NULL,
  change_type text NOT NULL CHECK (change_type IN ('added', 'updated')),
  summary text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_scheme_updates_created ON public.scheme_updates (created_at DESC);

ALTER TABLE public.scheme_updates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS scheme_updates_public_read ON public.scheme_updates;
CREATE POLICY scheme_updates_public_read ON public.scheme_updates
  FOR SELECT USING (true);

CREATE OR REPLACE FUNCTION public.log_scheme_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.scheme_updates (scheme_id, scheme_name, change_type, summary)
    VALUES (
      NEW.scheme_id,
      NEW.name,
      'added',
      coalesce(nullif(trim(NEW.category), ''), 'Government Scheme') || ' added to live catalog.'
    );
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.name IS DISTINCT FROM OLD.name
      OR NEW.criteria IS DISTINCT FROM OLD.criteria
      OR NEW.benefit_summary IS DISTINCT FROM OLD.benefit_summary
      OR NEW.application_url IS DISTINCT FROM OLD.application_url
      OR NEW.required_documents_text IS DISTINCT FROM OLD.required_documents_text
      OR NEW.application_steps_text IS DISTINCT FROM OLD.application_steps_text
    THEN
      INSERT INTO public.scheme_updates (scheme_id, scheme_name, change_type, summary)
      VALUES (
        NEW.scheme_id,
        NEW.name,
        'updated',
        'Official scheme details or eligibility rules updated.'
      );
    END IF;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_schemes_log_change ON public.schemes;
CREATE TRIGGER trg_schemes_log_change
  AFTER INSERT OR UPDATE ON public.schemes
  FOR EACH ROW EXECUTE FUNCTION public.log_scheme_change();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'scheme_updates'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.scheme_updates;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'user_notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.user_notifications;
  END IF;
END;
$$;
