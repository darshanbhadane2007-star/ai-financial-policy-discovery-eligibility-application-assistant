-- =============================================================================
-- SchemeGuide Location-Aware Discovery, Profiles, Portals & Document Engine
-- Migration: 202612310003_location_profiles_portals_checklists.sql
-- Non-destructive, idempotent, RLS-secured. Official LGD & MahaDBT 2.0 data.
-- =============================================================================

-- 1. Official LGD States & Union Territories (36 entities)
CREATE TABLE IF NOT EXISTS public.states (
  lgd_code INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('State', 'Union Territory')),
  svg_id TEXT NOT NULL,
  source_url TEXT NOT NULL DEFAULT 'https://lgdirectory.gov.in/',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Official LGD Districts
CREATE TABLE IF NOT EXISTS public.districts (
  lgd_code INTEGER PRIMARY KEY,
  state_lgd_code INTEGER NOT NULL REFERENCES public.states(lgd_code) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  former_name TEXT,
  local_name TEXT,
  source_url TEXT NOT NULL DEFAULT 'https://lgdirectory.gov.in/',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (state_lgd_code, name)
);

CREATE INDEX IF NOT EXISTS idx_districts_state_lgd ON public.districts (state_lgd_code, name);

-- 3. User Locations & Onboarding State (private, owner RLS)
CREATE TABLE IF NOT EXISTS public.user_locations (
  user_id TEXT PRIMARY KEY,
  country TEXT NOT NULL DEFAULT 'India',
  state_lgd_code INTEGER REFERENCES public.states(lgd_code) ON DELETE SET NULL,
  district_lgd_code INTEGER REFERENCES public.districts(lgd_code) ON DELETE SET NULL,
  state_name TEXT,
  district_name TEXT,
  onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Citizen Eligibility Profiles (private, owner RLS, sensitive fields optional)
CREATE TABLE IF NOT EXISTS public.citizen_profiles (
  user_id TEXT PRIMARY KEY,
  date_of_birth DATE,
  age INTEGER CHECK (age IS NULL OR (age >= 0 AND age <= 120)),
  gender TEXT,
  domicile_state_lgd INTEGER REFERENCES public.states(lgd_code) ON DELETE SET NULL,
  annual_income NUMERIC CHECK (annual_income IS NULL OR annual_income >= 0),
  income_category TEXT,
  bpl_status BOOLEAN,
  social_category TEXT,
  caste_cert_available BOOLEAN,
  minority_status BOOLEAN,
  education_level TEXT,
  current_course TEXT,
  course_type TEXT,
  academic_year TEXT DEFAULT '2026-27',
  institution TEXT,
  admission_status TEXT,
  hostel_status TEXT,
  occupation TEXT,
  disability_status BOOLEAN,
  disability_percentage INTEGER CHECK (disability_percentage IS NULL OR (disability_percentage >= 0 AND disability_percentage <= 100)),
  farmer_status BOOLEAN,
  landholding_acres NUMERIC CHECK (landholding_acres IS NULL OR landholding_acres >= 0),
  widow_status BOOLEAN,
  rural_or_urban TEXT CHECK (rural_or_urban IS NULL OR rural_or_urban IN ('rural', 'urban')),
  consent_given BOOLEAN NOT NULL DEFAULT false,
  profile_completed BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Government Portals (separating Portal -> Department -> Individual Scheme)
CREATE TABLE IF NOT EXISTS public.government_portals (
  portal_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  state_lgd_code INTEGER REFERENCES public.states(lgd_code) ON DELETE SET NULL,
  official_url TEXT NOT NULL,
  legacy_url TEXT,
  academic_year TEXT NOT NULL DEFAULT '2026-27',
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'legacy', 'maintenance')),
  last_verified DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS public.government_departments (
  dept_id TEXT PRIMARY KEY,
  portal_id TEXT NOT NULL REFERENCES public.government_portals(portal_id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  official_url TEXT
);

CREATE TABLE IF NOT EXISTS public.scheme_portals (
  scheme_id TEXT NOT NULL REFERENCES public.schemes(scheme_id) ON DELETE CASCADE,
  portal_id TEXT NOT NULL REFERENCES public.government_portals(portal_id) ON DELETE CASCADE,
  dept_id TEXT REFERENCES public.government_departments(dept_id) ON DELETE SET NULL,
  academic_year TEXT NOT NULL DEFAULT '2026-27',
  application_status TEXT NOT NULL DEFAULT 'verify_on_portal',
  PRIMARY KEY (scheme_id, portal_id, academic_year)
);

-- 6. Official Document Sources & Scheme-Specific Verified Documents
CREATE TABLE IF NOT EXISTS public.document_sources (
  source_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  official_url TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('scheme_guideline', 'gr', 'department_site', 'portal', 'user_manual')),
  academic_year TEXT,
  verified_at DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'verified' CHECK (status IN ('verified', 'needs_review'))
);

CREATE TABLE IF NOT EXISTS public.scheme_documents (
  id TEXT PRIMARY KEY,
  scheme_id TEXT NOT NULL REFERENCES public.schemes(scheme_id) ON DELETE CASCADE,
  doc_name TEXT NOT NULL,
  is_mandatory BOOLEAN NOT NULL DEFAULT true,
  condition_note TEXT,
  why_required TEXT NOT NULL,
  who_provides TEXT NOT NULL DEFAULT 'Applicant',
  issuing_authority TEXT NOT NULL,
  how_to_obtain TEXT NOT NULL,
  accepted_format TEXT NOT NULL DEFAULT 'PDF / JPEG (check portal upload limits)',
  max_size_label TEXT NOT NULL DEFAULT 'Verify on official portal',
  validity_note TEXT,
  academic_year TEXT NOT NULL DEFAULT '2026-27',
  source_id TEXT REFERENCES public.document_sources(source_id) ON DELETE SET NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_scheme_documents_scheme_year
  ON public.scheme_documents (scheme_id, academic_year, sort_order);

-- 7. User Document Checklists (private, owner RLS)
CREATE TABLE IF NOT EXISTS public.user_document_checklists (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  scheme_id TEXT NOT NULL REFERENCES public.schemes(scheme_id) ON DELETE CASCADE,
  doc_id TEXT NOT NULL REFERENCES public.scheme_documents(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'need_to_obtain', 'ready', 'uploaded')),
  note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, scheme_id, doc_id)
);

CREATE INDEX IF NOT EXISTS idx_user_doc_checklists_user_scheme
  ON public.user_document_checklists (user_id, scheme_id);

-- 8. Row Level Security
ALTER TABLE public.states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.districts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.government_portals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.government_departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheme_portals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheme_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.citizen_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_document_checklists ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  -- Public read-only catalog policies
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'states' AND policyname = 'states_public_read') THEN
    CREATE POLICY states_public_read ON public.states FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'districts' AND policyname = 'districts_public_read') THEN
    CREATE POLICY districts_public_read ON public.districts FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'government_portals' AND policyname = 'portals_public_read') THEN
    CREATE POLICY portals_public_read ON public.government_portals FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'government_departments' AND policyname = 'depts_public_read') THEN
    CREATE POLICY depts_public_read ON public.government_departments FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'scheme_portals' AND policyname = 'scheme_portals_public_read') THEN
    CREATE POLICY scheme_portals_public_read ON public.scheme_portals FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'document_sources' AND policyname = 'doc_sources_public_read') THEN
    CREATE POLICY doc_sources_public_read ON public.document_sources FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'scheme_documents' AND policyname = 'scheme_docs_public_read') THEN
    CREATE POLICY scheme_docs_public_read ON public.scheme_documents FOR SELECT USING (true);
  END IF;

  -- Owner-only CRUD policies (initplan-cached auth.uid())
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'user_locations' AND policyname = 'user_locations_owner_all') THEN
    CREATE POLICY user_locations_owner_all ON public.user_locations
      FOR ALL USING ((SELECT auth.uid())::text = user_id)
      WITH CHECK ((SELECT auth.uid())::text = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'citizen_profiles' AND policyname = 'citizen_profiles_owner_all') THEN
    CREATE POLICY citizen_profiles_owner_all ON public.citizen_profiles
      FOR ALL USING ((SELECT auth.uid())::text = user_id)
      WITH CHECK ((SELECT auth.uid())::text = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'user_document_checklists' AND policyname = 'user_doc_checklists_owner_all') THEN
    CREATE POLICY user_doc_checklists_owner_all ON public.user_document_checklists
      FOR ALL USING ((SELECT auth.uid())::text = user_id)
      WITH CHECK ((SELECT auth.uid())::text = user_id);
  END IF;
END $$;

-- 9. Seed all 36 official LGD States & UTs
INSERT INTO public.states (lgd_code, name, entity_type, svg_id) VALUES
  (28, 'Andhra Pradesh', 'State', 'ap'),
  (12, 'Arunachal Pradesh', 'State', 'ar'),
  (18, 'Assam', 'State', 'as'),
  (10, 'Bihar', 'State', 'br'),
  (22, 'Chhattisgarh', 'State', 'ct'),
  (30, 'Goa', 'State', 'ga'),
  (24, 'Gujarat', 'State', 'gj'),
  (6, 'Haryana', 'State', 'hr'),
  (2, 'Himachal Pradesh', 'State', 'hp'),
  (20, 'Jharkhand', 'State', 'jh'),
  (29, 'Karnataka', 'State', 'ka'),
  (32, 'Kerala', 'State', 'kl'),
  (23, 'Madhya Pradesh', 'State', 'mp'),
  (27, 'Maharashtra', 'State', 'mh'),
  (14, 'Manipur', 'State', 'mn'),
  (17, 'Meghalaya', 'State', 'ml'),
  (15, 'Mizoram', 'State', 'mz'),
  (13, 'Nagaland', 'State', 'nl'),
  (21, 'Odisha', 'State', 'or'),
  (3, 'Punjab', 'State', 'pb'),
  (8, 'Rajasthan', 'State', 'rj'),
  (11, 'Sikkim', 'State', 'sk'),
  (33, 'Tamil Nadu', 'State', 'tn'),
  (36, 'Telangana', 'State', 'tg'),
  (16, 'Tripura', 'State', 'tr'),
  (9, 'Uttar Pradesh', 'State', 'up'),
  (5, 'Uttarakhand', 'State', 'ut'),
  (19, 'West Bengal', 'State', 'wb'),
  (35, 'Andaman and Nicobar Islands', 'Union Territory', 'an'),
  (4, 'Chandigarh', 'Union Territory', 'ch'),
  (38, 'Dadra and Nagar Haveli and Daman and Diu', 'Union Territory', 'dn'),
  (7, 'Delhi', 'Union Territory', 'dl'),
  (1, 'Jammu and Kashmir', 'Union Territory', 'jk'),
  (37, 'Ladakh', 'Union Territory', 'la'),
  (31, 'Lakshadweep', 'Union Territory', 'ld'),
  (34, 'Puducherry', 'Union Territory', 'py')
ON CONFLICT (lgd_code) DO UPDATE
  SET name = EXCLUDED.name, entity_type = EXCLUDED.entity_type, svg_id = EXCLUDED.svg_id, updated_at = NOW();

-- 10. Seed all 36 official Maharashtra LGD districts
INSERT INTO public.districts (lgd_code, state_lgd_code, name, former_name, local_name) VALUES
  (466, 27, 'Ahilyanagar', 'Ahmednagar', 'अहिल्यानगर'),
  (467, 27, 'Akola', NULL, 'अकोला'),
  (468, 27, 'Amravati', NULL, 'अमरावती'),
  (470, 27, 'Beed', NULL, 'बीड'),
  (471, 27, 'Bhandara', NULL, 'भंडारा'),
  (472, 27, 'Buldhana', NULL, 'बुलढाणा'),
  (473, 27, 'Chandrapur', NULL, 'चंद्रपूर'),
  (469, 27, 'Chhatrapati Sambhajinagar', 'Aurangabad', 'छत्रपती संभाजीनगर'),
  (488, 27, 'Dharashiv', 'Osmanabad', 'धाराशिव'),
  (474, 27, 'Dhule', NULL, 'धुळे'),
  (475, 27, 'Gadchiroli', NULL, 'गडचिरोली'),
  (476, 27, 'Gondia', NULL, 'गोंदिया'),
  (477, 27, 'Hingoli', NULL, 'हिंगोली'),
  (478, 27, 'Jalgaon', NULL, 'जळगाव'),
  (479, 27, 'Jalna', NULL, 'जालना'),
  (480, 27, 'Kolhapur', NULL, 'कोल्हापूर'),
  (481, 27, 'Latur', NULL, 'लातूर'),
  (482, 27, 'Mumbai City', NULL, 'मुंबई शहर'),
  (483, 27, 'Mumbai Suburban', NULL, 'मुंबई उपनगर'),
  (484, 27, 'Nagpur', NULL, 'नागपूर'),
  (485, 27, 'Nanded', NULL, 'नांदेड'),
  (486, 27, 'Nandurbar', NULL, 'नंदुरबार'),
  (487, 27, 'Nashik', NULL, 'नाशिक'),
  (665, 27, 'Palghar', NULL, 'पालघर'),
  (489, 27, 'Parbhani', NULL, 'परभणी'),
  (490, 27, 'Pune', NULL, 'पुणे'),
  (491, 27, 'Raigad', NULL, 'रायगड'),
  (492, 27, 'Ratnagiri', NULL, 'रत्नागिरी'),
  (493, 27, 'Sangli', NULL, 'सांगली'),
  (494, 27, 'Satara', NULL, 'सातारा'),
  (495, 27, 'Sindhudurg', NULL, 'सिंधुदुर्ग'),
  (496, 27, 'Solapur', NULL, 'सोलापूर'),
  (497, 27, 'Thane', NULL, 'ठाणे'),
  (498, 27, 'Wardha', NULL, 'वर्धा'),
  (499, 27, 'Washim', NULL, 'वाशिम'),
  (500, 27, 'Yavatmal', NULL, 'यवतमाळ')
ON CONFLICT (lgd_code) DO UPDATE
  SET name = EXCLUDED.name, former_name = EXCLUDED.former_name, local_name = EXCLUDED.local_name, updated_at = NOW();

-- 11. Seed MahaDBT 2.0 Portal & Departments (AY 2026-27)
INSERT INTO public.government_portals (portal_id, name, state_lgd_code, official_url, legacy_url, academic_year, description, status, last_verified) VALUES
  (
    'mahadbt-2',
    'MahaDBT 2.0 (Aaple Sarkar DBT)',
    27,
    'https://mahadbt2.maharashtra.gov.in/',
    'https://mahadbt.maharashtra.gov.in/',
    '2026-27',
    'Official Government of Maharashtra portal for all fresh and renewal scholarship applications for Academic Year 2026-27 across multiple departments. Legacy MahaDBT 1.0 handles prior-year backlog (2023-24 to 2025-26) only.',
    'active',
    '2026-12-31'
  )
ON CONFLICT (portal_id) DO UPDATE
  SET official_url = EXCLUDED.official_url,
      legacy_url = EXCLUDED.legacy_url,
      academic_year = EXCLUDED.academic_year,
      description = EXCLUDED.description,
      last_verified = EXCLUDED.last_verified;

INSERT INTO public.government_departments (dept_id, portal_id, name, short_name, official_url) VALUES
  ('mh-vjnt', 'mahadbt-2', 'OBC, SEBC, VJNT & SBC Welfare Department', 'VJNT / OBC / SBC', 'https://mahadbt2.maharashtra.gov.in/'),
  ('mh-sjsa', 'mahadbt-2', 'Social Justice and Special Assistance Department', 'SJSA', 'https://sjsa.maharashtra.gov.in/'),
  ('mh-dte', 'mahadbt-2', 'Directorate of Technical Education', 'DTE', 'https://mahadbt2.maharashtra.gov.in/'),
  ('mh-dhe', 'mahadbt-2', 'Directorate of Higher Education', 'DHE', 'https://mahadbt2.maharashtra.gov.in/'),
  ('mh-tdd', 'mahadbt-2', 'Tribal Development Department', 'TDD', 'https://mahadbt2.maharashtra.gov.in/'),
  ('mh-dmer', 'mahadbt-2', 'Directorate of Medical Education and Research', 'DMER', 'https://mahadbt2.maharashtra.gov.in/'),
  ('mh-minority', 'mahadbt-2', 'Minority Development Department', 'Minority', 'https://mahadbt2.maharashtra.gov.in/'),
  ('mh-sesd', 'mahadbt-2', 'School Education and Sports Department', 'SESD', 'https://mahadbt2.maharashtra.gov.in/')
ON CONFLICT (dept_id) DO UPDATE SET name = EXCLUDED.name, official_url = EXCLUDED.official_url;

-- Link REAL existing Maharashtra scheme rows in public.schemes to MahaDBT 2.0
INSERT INTO public.scheme_portals (scheme_id, portal_id, dept_id, academic_year, application_status)
SELECT s.scheme_id, 'mahadbt-2',
  CASE s.scheme_id
    WHEN 'pmsvs-maharashtra' THEN 'mh-vjnt'
    WHEN 'tfefvs' THEN 'mh-vjnt'
    WHEN 'tfefvssshs' THEN 'mh-vjnt'
    WHEN 'pmavssspc' THEN 'mh-vjnt'
    WHEN 'sps' THEN 'mh-vjnt'
    WHEN 'spsvsgs' THEN 'mh-vjnt'
    WHEN 'msvss' THEN 'mh-vjnt'
    WHEN 'drpdhma' THEN 'mh-dte'
    WHEN 'rcsmms' THEN 'mh-sjsa'
    WHEN 'spmsd' THEN 'mh-sjsa'
    WHEN 'spremsd' THEN 'mh-sjsa'
    WHEN 'mabcstss' THEN 'mh-sjsa'
    ELSE 'mh-sjsa'
  END,
  '2026-27',
  'apply_on_mahadbt2'
FROM public.schemes s
WHERE s.scheme_id IN (
  'pmsvs-maharashtra','tfefvs','tfefvssshs','pmavssspc','sps','spsvsgs','msvss',
  'drpdhma','rcsmms','spmsd','spremsd','mabcstss'
)
ON CONFLICT (scheme_id, portal_id, academic_year) DO NOTHING;

-- 12. Seed Verified Official Document Sources
INSERT INTO public.document_sources (source_id, title, official_url, source_type, academic_year, verified_at, status) VALUES
  ('src-mahadbt2', 'MahaDBT 2.0 Official Portal (AY 2026-27)', 'https://mahadbt2.maharashtra.gov.in/', 'portal', '2026-27', '2026-12-31', 'verified'),
  ('src-mahadbt-drpdhma', 'MahaDBT — Dr. Panjabrao Deshmukh Hostel Maintenance Allowance PDF', 'https://mahadbt.maharashtra.gov.in/PDF/34.pdf', 'scheme_guideline', '2026-27', '2026-12-31', 'verified'),
  ('src-sjsa-vjnt', 'SJSA Maharashtra — VJNT Education & Scholarship Schemes', 'https://sjsa.maharashtra.gov.in/en/scheme-category/education-training', 'department_site', '2026-27', '2026-12-31', 'verified'),
  ('src-mahadbt-rcsmms', 'MahaDBT — Rajarshri Chhatrapati Shahu Maharaj Merit Scholarship PDF', 'https://mahadbt.maharashtra.gov.in/PDF/4.pdf', 'scheme_guideline', '2026-27', '2026-12-31', 'verified')
ON CONFLICT (source_id) DO UPDATE SET verified_at = EXCLUDED.verified_at, status = EXCLUDED.status;

-- 13. Seed Scheme-Specific Verified Document Requirements (only if parent scheme exists)
INSERT INTO public.scheme_documents (
  id, scheme_id, doc_name, is_mandatory, condition_note, why_required, who_provides,
  issuing_authority, how_to_obtain, accepted_format, max_size_label, validity_note,
  academic_year, source_id, sort_order
)
SELECT v.*
FROM (VALUES
  -- Post-Matric Scholarship to VJNT Students (pmsvs-maharashtra)
  ('doc-pmsvs-caste', 'pmsvs-maharashtra', 'Caste Certificate (Maharashtra)', true, NULL, 'Confirms VJNT category eligibility and Maharashtra domicile.', 'Applicant', 'Sub-Divisional Officer / Competent Authority (Maharashtra)', 'Apply via Aaple Sarkar portal or Setu Kendra with school leaving certificate and residence proof.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'Valid permanent certificate', '2026-27', 'src-sjsa-vjnt', 1),
  ('doc-pmsvs-income', 'pmsvs-maharashtra', 'Annual Family Income Certificate', true, NULL, 'Verifies household income is within the scheme ceiling.', 'Parent / Guardian', 'Tahsildar / Competent Revenue Authority', 'Apply via Aaple Sarkar portal with salary slip, Form 16, or Talathi income report.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'Valid for AY 2026-27', '2026-27', 'src-sjsa-vjnt', 2),
  ('doc-pmsvs-validity', 'pmsvs-maharashtra', 'Caste Validity Certificate', false, 'Mandatory for professional degree and professional post-graduate courses only', 'Authenticates caste certificate for professional-course fee reimbursement.', 'Applicant', 'Caste Certificate Scrutiny Committee', 'Submit application through BARTI / Scrutiny Committee portal with college forwarding letter.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'Permanent once issued', '2026-27', 'src-sjsa-vjnt', 3),
  ('doc-pmsvs-marksheets', 'pmsvs-maharashtra', 'SSC / HSC & Last Examination Marksheet', true, NULL, 'Proves academic progression and passing status for fresh/renewal awards.', 'Applicant', 'State Board / University / College', 'Download verified copy or obtain attested copy from your institution.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'Most recent exam cycle', '2026-27', 'src-sjsa-vjnt', 4),
  ('doc-pmsvs-tc', 'pmsvs-maharashtra', 'School / College Leaving Certificate (TC)', true, NULL, 'Confirms previous institution, category record, and enrollment continuity.', 'Applicant', 'Previous School / College', 'Request from the institution last attended.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', NULL, '2026-27', 'src-sjsa-vjnt', 5),
  ('doc-pmsvs-ration', 'pmsvs-maharashtra', 'Ration Card', true, NULL, 'Verifies number of children/beneficiaries in the household.', 'Parent / Guardian', 'Food, Civil Supplies & Consumer Protection Dept.', 'Obtain from local Tehsil supply office or DigiLocker.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'Active household card', '2026-27', 'src-sjsa-vjnt', 6),
  ('doc-pmsvs-decl', 'pmsvs-maharashtra', 'Parents / Guardians Family Declaration', true, NULL, 'Confirms the family benefit limit condition.', 'Parent / Guardian', 'Self-declaration signed by parent/guardian', 'Use the prescribed format on MahaDBT 2.0 portal.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'AY 2026-27', '2026-27', 'src-sjsa-vjnt', 7),
  ('doc-pmsvs-gap', 'pmsvs-maharashtra', 'Education Gap Certificate (Affidavit)', false, 'Required only if there is a break/gap between academic years', 'Explains discontinuity in formal education.', 'Applicant', 'Notary / Executive Magistrate', 'Prepare on stamp paper with notary attestation.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'Covers exact gap period', '2026-27', 'src-sjsa-vjnt', 8),
  ('doc-pmsvs-hostel', 'pmsvs-maharashtra', 'Hostel Certificate / Warden Letter', false, 'Required only if claiming hosteller maintenance allowance', 'Verifies hostel residency during AY 2026-27.', 'Applicant', 'College / Government Hostel Warden', 'Obtain signed certificate on hostel letterhead with fee receipt.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'AY 2026-27', '2026-27', 'src-sjsa-vjnt', 9),

  -- Dr. Panjabrao Deshmukh Hostel Maintenance Allowance (drpdhma)
  ('doc-drpd-domicile', 'drpdhma', 'Maharashtra Domicile Certificate', true, NULL, 'Confirms applicant is a permanent resident/domicile of Maharashtra.', 'Applicant', 'Tahsildar / Sub-Divisional Officer', 'Apply via Aaple Sarkar portal or Setu Kendra.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'Permanent', '2026-27', 'src-mahadbt-drpdhma', 1),
  ('doc-drpd-income', 'drpdhma', 'Annual Family Income Certificate', true, NULL, 'Verifies income falls under the eligible maintenance-allowance slab.', 'Parent / Guardian', 'Tahsildar / Competent Revenue Authority', 'Apply via Aaple Sarkar with income verification documents.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'Valid for AY 2026-27', '2026-27', 'src-mahadbt-drpdhma', 2),
  ('doc-drpd-marksheets', 'drpdhma', 'SSC, HSC & Previous Year Marksheets', true, NULL, 'Verifies academic eligibility and admission progression.', 'Applicant', 'Board / University / College', 'Keep scanned originals ready from your institution or DigiLocker.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'Latest passed year', '2026-27', 'src-mahadbt-drpdhma', 3),
  ('doc-drpd-cap', 'drpdhma', 'CAP Allotment Letter / Admission Confirmation', true, NULL, 'Confirms eligible admission into the approved professional course.', 'Applicant', 'State CET Cell / Admitting College', 'Download from CET Cell CAP portal or college admission desk.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'AY 2026-27', '2026-27', 'src-mahadbt-drpdhma', 4),
  ('doc-drpd-hostel', 'drpdhma', 'Hostel Admission Receipt or Notarized Rent Agreement', true, NULL, 'Proves accommodation away from home in recognized hostel or private PG/hostel.', 'Applicant', 'Hostel Authority / Landlord (notarized)', 'Collect official hostel receipt or execute notarized PG/rent agreement.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'AY 2026-27', '2026-27', 'src-mahadbt-drpdhma', 5),
  ('doc-drpd-occ', 'drpdhma', 'Marginal Farmer / Registered Labour Certificate', false, 'Required if applying under Alpabhudharak Shetkari or Registered Labour priority slab', 'Confirms higher-rate hostel allowance eligibility.', 'Parent / Guardian', 'Tahsildar / Labour Welfare Board', 'Obtain Tehsildar Alpabhudharak letter or Labour Board registration card.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'Current validity', '2026-27', 'src-mahadbt-drpdhma', 6),
  ('doc-drpd-affidavit', 'drpdhma', 'Undertaking (Max 2 Beneficiaries in Family)', true, NULL, 'Declares not more than two children in the family receive this benefit.', 'Parent / Guardian', 'Self-declaration / Affidavit', 'Fill prescribed undertaking form available on MahaDBT 2.0.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'AY 2026-27', '2026-27', 'src-mahadbt-drpdhma', 7),
  ('doc-drpd-pan', 'drpdhma', 'Father''s PAN Card & Student Bank Proof (Aadhaar-Seeded)', true, NULL, 'Supports DBT verification and bank-account transfer mapping.', 'Parent / Applicant', 'Income Tax Dept. / Bank', 'Ensure student bank account is Aadhaar-seeded for NPCI DBT.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'Active account', '2026-27', 'src-mahadbt-drpdhma', 8),
  ('doc-drpd-attendance', 'drpdhma', 'College Attendance Certificate', false, 'Required where college verifies minimum 50% attendance for disbursement', 'Confirms active enrollment during disbursement term.', 'Applicant', 'Current College / Institute', 'Obtain signed attendance confirmation from HOD / Principal.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'Current term', '2026-27', 'src-mahadbt-drpdhma', 9),

  -- Tuition Fees and Examination Fees to VJNT Students (tfefvs)
  ('doc-tfef-caste', 'tfefvs', 'Caste Certificate (Maharashtra)', true, NULL, 'Confirms VJNT category eligibility in Maharashtra.', 'Applicant', 'Sub-Divisional Officer / Competent Authority', 'Apply via Aaple Sarkar portal.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'Permanent', '2026-27', 'src-sjsa-vjnt', 1),
  ('doc-tfef-income', 'tfefvs', 'Annual Family Income Certificate', true, NULL, 'Verifies household income limit for tuition/exam fee reimbursement.', 'Parent / Guardian', 'Tahsildar / Revenue Authority', 'Apply via Aaple Sarkar portal.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'AY 2026-27', '2026-27', 'src-sjsa-vjnt', 2),
  ('doc-tfef-validity', 'tfefvs', 'Caste Validity Certificate', false, 'Required for professional degree / PG courses only', 'Authenticates VJNT status for professional tuition reimbursement.', 'Applicant', 'Scrutiny Committee', 'Apply via BARTI / Scrutiny Committee.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'Permanent', '2026-27', 'src-sjsa-vjnt', 3),
  ('doc-tfef-marksheet', 'tfefvs', 'Previous Examination Marksheet & Fee Receipt', true, NULL, 'Documents qualifying marks and fee amount claimed.', 'Applicant', 'College / University', 'Obtain stamped copy from college accounts office.', 'PDF / JPEG', 'Verify on MahaDBT 2.0', 'AY 2026-27', '2026-27', 'src-sjsa-vjnt', 4)
) AS v(id, scheme_id, doc_name, is_mandatory, condition_note, why_required, who_provides, issuing_authority, how_to_obtain, accepted_format, max_size_label, validity_note, academic_year, source_id, sort_order)
WHERE EXISTS (SELECT 1 FROM public.schemes s WHERE s.scheme_id = v.scheme_id)
ON CONFLICT (id) DO NOTHING;

-- 14. Extend purge_my_account_data() to include new user-owned tables
CREATE OR REPLACE FUNCTION public.purge_my_account_data()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid text := auth.uid()::text;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  DELETE FROM public.user_document_checklists WHERE user_id = uid;
  DELETE FROM public.citizen_profiles WHERE user_id = uid;
  DELETE FROM public.user_locations WHERE user_id = uid;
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
