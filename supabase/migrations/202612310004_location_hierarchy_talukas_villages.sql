-- =============================================================================
-- SchemeGuide Location Hierarchy Enhancement (Country -> State -> District -> Taluka -> Village)
-- Migration: 202612310004_location_hierarchy_talukas_villages.sql
-- Non-destructive, idempotent, RLS-secured. Official LGD snapshot (2026-12-08).
-- =============================================================================

-- 1. Add state-specific administrative term & snapshot metadata to existing tables
ALTER TABLE public.states
  ADD COLUMN IF NOT EXISTS subdistrict_term TEXT NOT NULL DEFAULT 'Sub-district',
  ADD COLUMN IF NOT EXISTS source_date DATE;

ALTER TABLE public.districts
  ADD COLUMN IF NOT EXISTS source_date DATE;

-- Set official administrative terminology per State/UT (e.g. Taluka for Maharashtra)
UPDATE public.states SET subdistrict_term = CASE lgd_code
  WHEN 27 THEN 'Taluka'       -- Maharashtra
  WHEN 24 THEN 'Taluka'       -- Gujarat
  WHEN 30 THEN 'Taluka'       -- Goa
  WHEN 29 THEN 'Taluk'        -- Karnataka
  WHEN 32 THEN 'Taluk'        -- Kerala
  WHEN 33 THEN 'Taluk'        -- Tamil Nadu
  WHEN 34 THEN 'Taluk'        -- Puducherry
  WHEN 28 THEN 'Mandal'       -- Andhra Pradesh
  WHEN 36 THEN 'Mandal'       -- Telangana
  WHEN 18 THEN 'Circle'       -- Assam
  WHEN 12 THEN 'Circle'       -- Arunachal Pradesh
  WHEN 17 THEN 'C.D. Block'   -- Meghalaya
  WHEN 13 THEN 'Circle'       -- Nagaland
  WHEN 19 THEN 'C.D. Block'   -- West Bengal
  WHEN 20 THEN 'C.D. Block'   -- Jharkhand
  WHEN 10 THEN 'C.D. Block'   -- Bihar
  WHEN 14 THEN 'Sub-Division' -- Manipur
  WHEN 15 THEN 'R.D. Block'   -- Mizoram
  WHEN 11 THEN 'Sub-Division' -- Sikkim
  WHEN 16 THEN 'Sub-Division' -- Tripura
  WHEN 9  THEN 'Tehsil'       -- Uttar Pradesh
  WHEN 23 THEN 'Tehsil'       -- Madhya Pradesh
  WHEN 8  THEN 'Tehsil'       -- Rajasthan
  WHEN 3  THEN 'Tehsil'       -- Punjab
  WHEN 6  THEN 'Tehsil'       -- Haryana
  WHEN 5  THEN 'Tehsil'       -- Uttarakhand
  WHEN 2  THEN 'Tehsil'       -- Himachal Pradesh
  WHEN 1  THEN 'Tehsil'       -- Jammu and Kashmir
  WHEN 37 THEN 'Tehsil'       -- Ladakh
  WHEN 22 THEN 'Tehsil'       -- Chhattisgarh
  WHEN 21 THEN 'Tehsil'       -- Odisha
  WHEN 7  THEN 'Tehsil'       -- Delhi
  WHEN 35 THEN 'Tehsil'       -- Andaman and Nicobar Islands
  WHEN 38 THEN 'Taluka'       -- Dadra and Nagar Haveli and Daman and Diu
  WHEN 4  THEN 'Tehsil'       -- Chandigarh
  WHEN 31 THEN 'Sub-Division' -- Lakshadweep
  ELSE 'Sub-district'
END,
source_date = '2026-12-08';

-- 2. Official LGD Sub-districts (Talukas / Tehsils / Mandals)
CREATE TABLE IF NOT EXISTS public.subdistricts (
  lgd_code INTEGER PRIMARY KEY,
  district_lgd_code INTEGER NOT NULL REFERENCES public.districts(lgd_code) ON DELETE RESTRICT,
  state_lgd_code INTEGER NOT NULL REFERENCES public.states(lgd_code) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  former_name TEXT,
  local_name TEXT,
  term TEXT NOT NULL DEFAULT 'Sub-district',
  source_url TEXT NOT NULL DEFAULT 'https://lgdirectory.gov.in/',
  source_date DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (district_lgd_code, name)
);

CREATE INDEX IF NOT EXISTS idx_subdistricts_district_name
  ON public.subdistricts (district_lgd_code, name);

CREATE INDEX IF NOT EXISTS idx_subdistricts_state
  ON public.subdistricts (state_lgd_code);

-- 3. Official LGD Villages (supports English + local-language Marathi names)
-- Note: LGD contains rare duplicate names within the same subdistrict; lgd_code is the authoritative PK.
CREATE TABLE IF NOT EXISTS public.villages (
  lgd_code INTEGER PRIMARY KEY,
  subdistrict_lgd_code INTEGER NOT NULL REFERENCES public.subdistricts(lgd_code) ON DELETE RESTRICT,
  district_lgd_code INTEGER NOT NULL REFERENCES public.districts(lgd_code) ON DELETE RESTRICT,
  state_lgd_code INTEGER NOT NULL REFERENCES public.states(lgd_code) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  local_name TEXT,
  category TEXT,
  status TEXT,
  source_url TEXT NOT NULL DEFAULT 'https://lgdirectory.gov.in/',
  source_date DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_villages_subdistrict_name
  ON public.villages (subdistrict_lgd_code, name);

CREATE INDEX IF NOT EXISTS idx_villages_subdistrict_local
  ON public.villages (subdistrict_lgd_code, local_name)
  WHERE local_name IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_villages_district
  ON public.villages (district_lgd_code);

-- 4. Extend public.user_locations with Taluka, optional Village, and Urban Local Body fields
ALTER TABLE public.user_locations
  ADD COLUMN IF NOT EXISTS subdistrict_lgd_code INTEGER REFERENCES public.subdistricts(lgd_code) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS subdistrict_name TEXT,
  ADD COLUMN IF NOT EXISTS village_lgd_code INTEGER REFERENCES public.villages(lgd_code) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS village_name TEXT,
  ADD COLUMN IF NOT EXISTS residence_type TEXT,
  ADD COLUMN IF NOT EXISTS urban_local_body TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_locations_residence_type') THEN
    ALTER TABLE public.user_locations
      ADD CONSTRAINT chk_user_locations_residence_type
      CHECK (residence_type IS NULL OR residence_type IN ('rural', 'urban'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_user_locations_state_district_sub
  ON public.user_locations (state_lgd_code, district_lgd_code, subdistrict_lgd_code);

-- 5. Enable RLS & public read-only catalog policies
ALTER TABLE public.subdistricts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.villages ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'subdistricts' AND policyname = 'subdistricts_public_read'
  ) THEN
    CREATE POLICY subdistricts_public_read ON public.subdistricts FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'villages' AND policyname = 'villages_public_read'
  ) THEN
    CREATE POLICY villages_public_read ON public.villages FOR SELECT USING (true);
  END IF;
END $$;
