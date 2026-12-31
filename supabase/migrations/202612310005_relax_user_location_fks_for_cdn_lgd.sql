-- Allow user_locations to store any official All-India LGD sub-district (7,112)
-- and village (677,843) code served from public/lgd/ without failing when Postgres
-- only holds a subset of subdistricts/villages. State (36) and district (790) FKs remain enforced.

ALTER TABLE public.user_locations
  DROP CONSTRAINT IF EXISTS user_locations_subdistrict_lgd_code_fkey,
  DROP CONSTRAINT IF EXISTS user_locations_village_lgd_code_fkey;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_user_locations_subdistrict_positive'
      AND conrelid = 'public.user_locations'::regclass
  ) THEN
    ALTER TABLE public.user_locations
      ADD CONSTRAINT chk_user_locations_subdistrict_positive
      CHECK (subdistrict_lgd_code IS NULL OR subdistrict_lgd_code > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_user_locations_village_positive'
      AND conrelid = 'public.user_locations'::regclass
  ) THEN
    ALTER TABLE public.user_locations
      ADD CONSTRAINT chk_user_locations_village_positive
      CHECK (village_lgd_code IS NULL OR village_lgd_code > 0);
  END IF;
END $$;
