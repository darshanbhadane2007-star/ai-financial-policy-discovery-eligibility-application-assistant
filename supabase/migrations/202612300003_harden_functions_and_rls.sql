-- Harden public functions against mutable search_path and revoke anon execute on SECURITY DEFINER account purge
ALTER FUNCTION public.search_schemes_fts(text, text, integer) SET search_path = public;
ALTER FUNCTION public.schemes_stats() SET search_path = public;
ALTER FUNCTION public.set_row_updated_at() SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.purge_my_account_data() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.purge_my_account_data() FROM anon;
GRANT EXECUTE ON FUNCTION public.purge_my_account_data() TO authenticated;
