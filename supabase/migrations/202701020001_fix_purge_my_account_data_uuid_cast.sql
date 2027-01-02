-- Fix runtime error `operator does not exist: uuid = text` in public.purge_my_account_data().
-- user_document_checklists, citizen_profiles, and user_locations store user_id as TEXT;
-- the remaining 8 user tables store user_id as UUID.

CREATE OR REPLACE FUNCTION public.purge_my_account_data()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  uid_uuid uuid := auth.uid();
  uid_text text;
BEGIN
  IF uid_uuid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  uid_text := uid_uuid::text;

  DELETE FROM public.user_document_checklists WHERE user_id = uid_text;
  DELETE FROM public.citizen_profiles WHERE user_id = uid_text;
  DELETE FROM public.user_locations WHERE user_id = uid_text;

  DELETE FROM public.user_notifications WHERE user_id = uid_uuid;
  DELETE FROM public.user_vault_documents WHERE user_id = uid_uuid;
  DELETE FROM public.user_applications WHERE user_id = uid_uuid;
  DELETE FROM public.user_assessments WHERE user_id = uid_uuid;
  DELETE FROM public.saved_schemes WHERE user_id = uid_uuid;
  DELETE FROM public.support_tickets WHERE user_id = uid_uuid;
  DELETE FROM public.user_preferences WHERE user_id = uid_uuid;
  DELETE FROM public.user_profiles WHERE user_id = uid_uuid;
END;
$$;
