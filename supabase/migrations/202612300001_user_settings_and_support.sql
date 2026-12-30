-- SchemeGuide Settings & Account Management Schema
-- Strict Row Level Security: users can access/modify only their own rows.

CREATE TABLE IF NOT EXISTS public.user_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text DEFAULT '',
  avatar_url text DEFAULT '',
  date_of_birth date,
  gender text DEFAULT '',
  occupation text DEFAULT '',
  address_line text DEFAULT '',
  district text DEFAULT '',
  state text DEFAULT '',
  pincode text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_profiles_pincode_chk CHECK (pincode = '' OR pincode ~ '^[1-9][0-9]{5}$'),
  CONSTRAINT user_profiles_phone_chk CHECK (phone = '' OR phone ~ '^\+?[0-9][0-9\s\-]{7,15}$')
);

CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  notify_application_status boolean NOT NULL DEFAULT true,
  notify_new_schemes boolean NOT NULL DEFAULT true,
  notify_eligibility_results boolean NOT NULL DEFAULT true,
  notify_doc_verification boolean NOT NULL DEFAULT true,
  notify_payment_confirmation boolean NOT NULL DEFAULT true,
  notify_announcements boolean NOT NULL DEFAULT false,
  channel_email boolean NOT NULL DEFAULT true,
  channel_in_app boolean NOT NULL DEFAULT true,
  preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'hi', 'mr', 'ta')),
  preferred_state text NOT NULL DEFAULT 'All India',
  preferred_categories text[] NOT NULL DEFAULT ARRAY[]::text[],
  dashboard_compact boolean NOT NULL DEFAULT false,
  reduce_motion boolean NOT NULL DEFAULT false,
  high_contrast boolean NOT NULL DEFAULT false,
  font_scale text NOT NULL DEFAULT 'md' CHECK (font_scale IN ('sm', 'md', 'lg')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ticket_type text NOT NULL CHECK (ticket_type IN ('support', 'issue')),
  category text NOT NULL DEFAULT 'general',
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 3 AND 160),
  message text NOT NULL CHECK (char_length(message) BETWEEN 10 AND 4000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user_created
  ON public.support_tickets (user_id, created_at DESC);

-- Shared updated_at trigger
CREATE OR REPLACE FUNCTION public.set_row_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_user_profiles_updated_at ON public.user_profiles;
CREATE TRIGGER trg_user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_row_updated_at();

DROP TRIGGER IF EXISTS trg_user_preferences_updated_at ON public.user_preferences;
CREATE TRIGGER trg_user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_row_updated_at();

-- Enable strict Row Level Security
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

-- Policies: user_profiles
DROP POLICY IF EXISTS user_profiles_select_own ON public.user_profiles;
DROP POLICY IF EXISTS user_profiles_insert_own ON public.user_profiles;
DROP POLICY IF EXISTS user_profiles_update_own ON public.user_profiles;
DROP POLICY IF EXISTS user_profiles_delete_own ON public.user_profiles;

CREATE POLICY user_profiles_select_own ON public.user_profiles
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY user_profiles_insert_own ON public.user_profiles
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY user_profiles_update_own ON public.user_profiles
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY user_profiles_delete_own ON public.user_profiles
  FOR DELETE USING (auth.uid() = user_id);

-- Policies: user_preferences
DROP POLICY IF EXISTS user_preferences_select_own ON public.user_preferences;
DROP POLICY IF EXISTS user_preferences_insert_own ON public.user_preferences;
DROP POLICY IF EXISTS user_preferences_update_own ON public.user_preferences;
DROP POLICY IF EXISTS user_preferences_delete_own ON public.user_preferences;

CREATE POLICY user_preferences_select_own ON public.user_preferences
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY user_preferences_insert_own ON public.user_preferences
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY user_preferences_update_own ON public.user_preferences
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY user_preferences_delete_own ON public.user_preferences
  FOR DELETE USING (auth.uid() = user_id);

-- Policies: support_tickets (users can read and submit only their own tickets)
DROP POLICY IF EXISTS support_tickets_select_own ON public.support_tickets;
DROP POLICY IF EXISTS support_tickets_insert_own ON public.support_tickets;

CREATE POLICY support_tickets_select_own ON public.support_tickets
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY support_tickets_insert_own ON public.support_tickets
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Authenticated self-service data purge (preserves legally required financial/payment records)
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
    RAISE EXCEPTION 'Authentication required';
  END IF;
  DELETE FROM public.support_tickets WHERE user_id = uid;
  DELETE FROM public.user_preferences WHERE user_id = uid;
  DELETE FROM public.user_profiles WHERE user_id = uid;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_my_account_data() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_my_account_data() TO authenticated;
