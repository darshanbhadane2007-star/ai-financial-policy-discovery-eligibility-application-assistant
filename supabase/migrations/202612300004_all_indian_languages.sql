-- Allow all 22 Eighth Schedule Indian languages + English in user_preferences
ALTER TABLE public.user_preferences
  DROP CONSTRAINT IF EXISTS user_preferences_preferred_language_check;

ALTER TABLE public.user_preferences
  ADD CONSTRAINT user_preferences_preferred_language_check
  CHECK (preferred_language IN (
    'en','hi','bn','te','mr','ta','ur','gu','kn','ml','or','pa','as',
    'mai','sat','ks','ne','kok','sd','doi','mni','brx','sa'
  ));
