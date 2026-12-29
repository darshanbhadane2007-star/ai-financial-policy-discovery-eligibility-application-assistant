-- ============================================================
-- SchemeGuide PostgreSQL database schema
-- ============================================================
-- Run with: psql postgresql://user:pass@host:port/db < 202401010001_init.sql
-- ============================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Enums
CREATE TYPE decision_enum AS ENUM ('ELIGIBLE', 'NOT_ELIGIBLE', 'NEEDS_REVIEW');
CREATE TYPE rule_result_status_enum AS ENUM ('PASS', 'FAIL', 'REVIEW', 'NOT_APPLICABLE');
CREATE TYPE job_status_enum AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED');
CREATE TYPE doc_readiness_enum AS ENUM ('PRESENT', 'MISSING', 'CONFLICTING', 'LOW_CONFIDENCE', 'NOT_REQUIRED');
CREATE TYPE benefit_status_enum AS ENUM ('AVAILABLE', 'ESTIMATE_UNAVAILABLE', 'REVIEW');
CREATE TYPE review_reason_code_enum AS ENUM (
  'MISSING_FACT',
  'CONFLICTING_FACT',
  'LOW_CONFIDENCE',
  'RULE_AMBIGUITY',
  'SOURCE_STALE',
  'UNSUPPORTED_CASE'
);
CREATE TYPE review_status_enum AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED');

-- Schemes table
CREATE TABLE IF NOT EXISTS schemes (
  scheme_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  ministry TEXT NOT NULL,
  purpose TEXT NOT NULL,
  category TEXT NOT NULL,
  benefit_type TEXT NOT NULL,
  application_url TEXT NOT NULL,
  official_source TEXT NOT NULL,
  last_verified TEXT NOT NULL,
  overview TEXT,
  who_can_apply TEXT[] DEFAULT '{}',
  eligibility_conditions TEXT[] DEFAULT '{}',
  benefit_summary TEXT
);

-- Applicants table
CREATE TABLE IF NOT EXISTS applicants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  age INTEGER,
  state TEXT,
  district TEXT,
  category TEXT
);

-- Assessment cases table
CREATE TABLE IF NOT EXISTS assessment_cases (
  case_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  status decision_enum NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  applicant_id TEXT REFERENCES applicants(id),
  applicant TEXT NOT NULL
);

-- Documents table
CREATE TABLE IF NOT EXISTS documents (
  document_id TEXT PRIMARY KEY,
  case_id TEXT REFERENCES assessment_cases(case_id),
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_label TEXT,
  page_count INTEGER,
  classification TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'UPLOADED'
);

-- Facts table
CREATE TABLE IF NOT EXISTS facts (
  fact_id TEXT PRIMARY KEY,
  case_id TEXT REFERENCES assessment_cases(case_id),
  field TEXT NOT NULL,
  label TEXT NOT NULL,
  value TEXT NOT NULL,
  unit TEXT,
  confidence DOUBLE PRECISION NOT NULL,
  "group" TEXT NOT NULL,
  editable BOOLEAN NOT NULL DEFAULT true
);

-- Scheme evaluations table
CREATE TABLE IF NOT EXISTS scheme_evaluations (
  evaluation_id TEXT PRIMARY KEY,
  scheme_id TEXT REFERENCES schemes(scheme_id) NOT NULL,
  case_id TEXT REFERENCES assessment_cases(case_id),
  decision decision_enum NOT NULL,
  why_text TEXT NOT NULL,
  source_stale BOOLEAN,
  benefit_status benefit_status_enum NOT NULL,
  benefit_formula TEXT NOT NULL,
  missing_inputs TEXT[] DEFAULT '{}'
);

-- Rule results table
CREATE TABLE IF NOT EXISTS rule_results (
  rule_id TEXT PRIMARY KEY,
  evaluation_id TEXT REFERENCES scheme_evaluations(evaluation_id) NOT NULL,
  fact_id TEXT REFERENCES facts(fact_id),
  result rule_result_status_enum NOT NULL,
  applicant_value TEXT NOT NULL,
  evaluation_text TEXT NOT NULL,
  reason TEXT
);

-- Required documents table
CREATE TABLE IF NOT EXISTS required_documents (
  id TEXT PRIMARY KEY,
  scheme_id TEXT REFERENCES schemes(scheme_id) NOT NULL,
  name TEXT NOT NULL,
  mandatory BOOLEAN NOT NULL DEFAULT true,
  readiness doc_readiness_enum NOT NULL,
  source_rule TEXT NOT NULL,
  reason TEXT NOT NULL
);

-- Review cases table
CREATE TABLE IF NOT EXISTS review_cases (
  review_id TEXT PRIMARY KEY,
  evaluation_id TEXT REFERENCES scheme_evaluations(evaluation_id) NOT NULL,
  scheme_name TEXT NOT NULL,
  reason_code review_reason_code_enum NOT NULL,
  title TEXT NOT NULL,
  explanation TEXT NOT NULL,
  affected_rule TEXT,
  conflicting_evidence JSONB DEFAULT '[]'::jsonb,
  documents_involved TEXT[] DEFAULT '{}',
  status review_status_enum NOT NULL DEFAULT 'OPEN',
  history JSONB DEFAULT '[]'::jsonb
);

-- Indexes for common query patterns
CREATE INDEX IF NOT EXISTS idx_assessment_cases_applicant ON assessment_cases(applicant_id);
CREATE INDEX IF NOT EXISTS idx_facts_case ON facts(case_id);
CREATE INDEX IF NOT EXISTS idx_scheme_evals_scheme ON scheme_evaluations(scheme_id);
CREATE INDEX IF NOT EXISTS idx_scheme_evals_case ON scheme_evaluations(case_id);
CREATE INDEX IF NOT EXISTS idx_rule_results_eval ON rule_results(evaluation_id);
CREATE INDEX IF NOT EXISTS idx_review_cases_eval ON review_cases(evaluation_id);
CREATE INDEX IF NOT EXISTS idx_review_cases_status ON review_cases(status);

-- Grant least-privilege public read access to public scheme catalog only.
-- Applicant PII, facts, documents, and evaluations are restricted via RLS (see 202612290001_integrity_and_rls.sql).
GRANT USAGE ON SCHEMA public TO public;
GRANT SELECT ON TABLE schemes, required_documents TO public;
GRANT INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

-- ============================================================
-- Seed data: Demo case case-2025-0417
-- ============================================================

-- Insert the four pilot schemes
INSERT INTO schemes (scheme_id, name, ministry, purpose, category, benefit_type, application_url, official_source, last_verified, overview, who_can_apply, eligibility_conditions, benefit_summary) VALUES
('PMEGP', "Prime Minister's Employment Generation Programme", 'Ministry of MSME · KVIC', 'Credit-linked subsidy to help set up new micro-enterprises and generate self-employment.', 'Enterprise / Self-employment', 'Credit-linked capital subsidy', 'https://kviconline.gov.in/pmegpeportal/pmegphome/', 'PMEGP Revised Scheme Guidelines (07-12-2023)', '2025-08-14', 'PMEGP is a credit-linked subsidy programme administered by KVIC. It supports new micro-enterprises in the manufacturing and service sectors by providing a margin-money subsidy on the project cost.', ARRAY['Individuals above 18 years of age', 'Self-help groups, institutions registered under the Societies Registration Act', 'Applicants setting up a new project (not an existing unit)'], ARRAY['Applicant must be at least 18 years of age', 'The project must be a new enterprise, not an existing unit', 'For projects above ₹10 lakh (manufacturing) / ₹5 lakh (service), minimum qualification of Class VIII pass', 'Applicant/family must not have availed subsidy under PMEGP or a similar scheme before'], 'Margin-money subsidy of 15%–35% of the project cost depending on category and area, subject to project-cost ceilings.'),
('MUDRA', 'Pradhan Mantri MUDRA Yojana (Shishu)', 'Ministry of Finance · MUDRA', 'Collateral-free micro-loans up to ₹50,000 for small business activities.', 'Micro-finance', 'Collateral-free loan', 'https://www.mudra.org.in/', 'PMMY Operational Guidelines', '2025-07-02', 'The Shishu category of PMMY provides collateral-free working-capital and term loans up to ₹50,000 to non-farm micro-enterprises for income-generating activities.', ARRAY['Any Indian citizen running or starting a non-farm income-generating activity', 'Small manufacturing, trading and service units'], ARRAY['Applicant must be an Indian resident aged 18 or above', 'Business activity must be non-farm and income-generating', 'Loan requirement within the Shishu ceiling of ₹50,000'], 'Loan up to ₹50,000 with no collateral under the Shishu category.'),
('STANDUP', 'Stand-Up India', 'Department of Financial Services', 'Bank loans between ₹10 lakh and ₹1 crore for SC/ST and women entrepreneurs.', 'Enterprise / Inclusion', 'Composite bank loan', 'https://www.standupmitra.in/', 'Stand-Up India Scheme Guidelines', '2024-11-20', 'Stand-Up India facilitates bank loans between ₹10 lakh and ₹1 crore to at least one Scheduled Caste / Scheduled Tribe borrower and one woman borrower per bank branch for setting up a greenfield enterprise.', ARRAY['SC/ST and/or women entrepreneurs above 18 years', 'Greenfield (first-time) enterprise in manufacturing, services or trading'], ARRAY['Applicant must belong to SC/ST category or be a woman', 'Applicant must be at least 18 years of age', 'Enterprise must be greenfield (first venture in the sector)'], 'Composite loan of ₹10 lakh to ₹1 crore covering 85% of the project cost.'),
('PMSVANIDHI', 'PM SVANidhi (Street Vendors)', 'Ministry of Housing & Urban Affairs', 'Working-capital micro-loans for urban street vendors.', 'Micro-finance', 'Working-capital loan', 'https://pmsvanidhi.mohua.gov.in/', 'PM SVANidhi Scheme Guidelines', '2023-09-01', 'PM SVANidhi provides collateral-free working-capital loans to urban street vendors, with incentives for timely repayment and digital transactions.', ARRAY['Urban street vendors with a Certificate of Vending or equivalent', 'Vendors identified in the urban local body survey'], ARRAY['Applicant must be a street vendor recognised by the urban local body', 'Vending activity in an urban area'], 'Initial working-capital loan of ₹10,000, scaling up on repayment.');

-- Insert the demo applicant
INSERT INTO applicants (id, name, age, state, district, category) VALUES
('app-2025-0417', 'Ananya Rao', 24, 'Karnataka', 'Mysuru', 'General');

-- Insert the demo assessment case
INSERT INTO assessment_cases (case_id, title, status, applicant_id, applicant) VALUES
('case-2025-0417', 'Micro-enterprise assessment', 'NEEDS_REVIEW', 'app-2025-0417', 'Ananya Rao');

-- Insert demo documents
INSERT INTO documents (document_id, case_id, file_name, mime_type, size_label, page_count, classification, status) VALUES
('doc-aadhaar', 'case-2025-0417', 'aadhaar_front.pdf', 'application/pdf', '410 KB', 1, 'Aadhaar card', 'READY'),
('doc-project', 'case-2025-0417', 'project_report.pdf', 'application/pdf', '1.2 MB', 6, 'Project report', 'READY'),
('doc-edu', 'case-2025-0417', 'school_certificate.jpg', 'image/jpeg', '820 KB', 1, 'Education certificate', 'READY');

-- Insert demo facts
INSERT INTO facts (fact_id, case_id, field, label, value, unit, confidence, "group", editable) VALUES
('f-name', 'case-2025-0417', 'applicant.name', 'Name', 'Ananya Rao', NULL, 0.98, 'identity', true),
('f-age', 'case-2025-0417', 'applicant.age', 'Age', '24', 'years', 0.96, 'identity', true),
('f-state', 'case-2025-0417', 'applicant.state', 'State', 'Karnataka', NULL, 0.93, 'identity', true),
('f-district', 'case-2025-0417', 'applicant.district', 'District', 'Mysuru', NULL, 0.9, 'identity', true),
('f-category', 'case-2025-0417', 'applicant.category', 'Category', 'General', NULL, 0.55, 'identity', true),
('f-income', 'case-2025-0417', 'applicant.income', 'Annual income', '₹1,80,000', NULL, 0.72, 'economic', true),
('f-activity', 'case-2025-0417', 'business.activity', 'Business activity', 'Tailoring & garment unit', NULL, 0.88, 'business', true),
('f-project-status', 'case-2025-0417', 'business.status', 'Project status', 'New (greenfield)', NULL, 0.91, 'business', true),
('f-cost', 'case-2025-0417', 'business.projectCost', 'Project cost', '₹12,00,000', NULL, 0.86, 'business', true),
('f-edu', 'case-2025-0417', 'applicant.qualification', 'Qualification', 'Class VIII pass', NULL, 0.83, 'evidence', true),
('f-aadhaar', 'case-2025-0417', 'applicant.aadhaar', 'Aadhaar', 'Present (masked)', NULL, 0.99, 'evidence', false),
('f-prior', 'case-2025-0417', 'applicant.priorBenefit', 'Prior PMEGP benefit', 'None on record', NULL, 0.6, 'evidence', true);

-- Insert demo scheme evaluations
INSERT INTO scheme_evaluations (evaluation_id, scheme_id, case_id, decision, why_text, benefit_status, benefit_formula, missing_inputs) VALUES
('ev-pmegp', 'PMEGP', 'case-2025-0417', 'ELIGIBLE', 'Eligibility determined from the verified PMEGP rule set using the applicant evidence shown below. All decisive conditions passed and required documents are present.', 'AVAILABLE', 'margin_money = project_cost × subsidy_rate (subject to ceiling)', ARRAY[]::text[]),
('ev-mudra', 'MUDRA', 'case-2025-0417', 'ELIGIBLE', 'Eligibility determined from the verified PMMY (Shishu) rule set using the evidence shown below. All decisive conditions passed.', 'AVAILABLE', 'loan_amount = min(requested, shishu_ceiling)', ARRAY[]::text[]),
('ev-standup', 'STANDUP', 'case-2025-0417', 'NEEDS_REVIEW', 'A decisive condition could not be verified from the available evidence. The category requirement depends on a caste certificate that is missing, so this case is routed for review rather than forced to a yes/no result.', 'REVIEW', 'composite_loan = up to 85% of project_cost within ₹10L–₹1Cr', ARRAY['Confirmed SC/ST or women-entrepreneur category']),
('ev-svanidhi', 'PMSVANIDHI', 'case-2025-0417', 'NOT_ELIGIBLE', 'A decisive condition failed on sufficient evidence. The applicant is not a recognised urban street vendor, which is required for PM SVANidhi.', 'ESTIMATE_UNAVAILABLE', 'working_capital = tiered on repayment (₹10,000 initial)', ARRAY[]::text[]);

-- Insert demo rule results
INSERT INTO rule_results (rule_id, evaluation_id, result, applicant_value, evaluation_text) VALUES
-- PMEGP rules
('PMEGP_R_AGE_001', 'ev-pmegp', 'PASS', '24 years', '24 ≥ 18 → PASS'),
('PMEGP_R_ID_002', 'ev-pmegp', 'PASS', 'Aadhaar present', 'aadhaar EXISTS → PASS'),
('PMEGP_R_NEW_003', 'ev-pmegp', 'PASS', 'New project', 'project_status == NEW → PASS'),
('PMEGP_R_COST_004', 'ev-pmegp', 'PASS', '₹12,00,000', '12,00,000 ≤ 50,00,000 → PASS'),
('PMEGP_R_EDU_005', 'ev-pmegp', 'PASS', 'Class VIII pass', 'project_cost > 10,00,000 AND qualification ≥ VIII → PASS'),
('PMEGP_R_PRIOR_006', 'ev-pmegp', 'PASS', 'No prior subsidy on record', 'prior_pmegp_benefit == false → PASS'),

-- MUDRA rules
('MUDRA_R_AGE_001', 'ev-mudra', 'PASS', '24 years', '24 ≥ 18 → PASS'),
('MUDRA_R_ACT_002', 'ev-mudra', 'PASS', 'Non-farm micro-enterprise', 'activity == NON_FARM_INCOME → PASS'),

-- STANDUP rules
('STANDUP_R_AGE_001', 'ev-standup', 'PASS', '24 years', '24 ≥ 18 → PASS'),
('STANDUP_R_CAT_002', 'ev-standup', 'REVIEW', 'Not established', 'category IN [SC, ST, WOMAN] → cannot verify (no certificate)'),
('STANDUP_R_GREEN_003', 'ev-standup', 'PASS', 'Greenfield project', 'greenfield == true → PASS'),

-- PMSVANIDHI rules
('SVANIDHI_R_VENDOR_001', 'ev-svanidhi', 'FAIL', 'Enterprise owner (not a street vendor)', 'is_street_vendor == true → FAIL (activity is a fixed enterprise)');

-- Insert demo required documents
INSERT INTO required_documents (id, scheme_id, name, mandatory, readiness, source_rule, reason) VALUES
-- PMEGP docs
('d-aadhaar', 'PMEGP', 'Aadhaar card', true, 'PRESENT', 'Identity requirement', 'Establishes identity and age'),
('d-project', 'PMEGP', 'Project report', true, 'PRESENT', 'Project-cost condition', 'Establishes project cost and activity type'),
('d-caste', 'PMEGP', 'Category / caste certificate', false, 'NOT_REQUIRED', 'Subsidy-rate condition', 'Only needed to claim a higher subsidy rate'),
('d-edu', 'PMEGP', 'Education certificate (Class VIII)', false, 'PRESENT', 'Qualification condition', 'Required when project cost exceeds the threshold'),

-- MUDRA docs
('m-aadhaar', 'MUDRA', 'Aadhaar card', true, 'PRESENT', 'KYC requirement', 'KYC requirement'),
('m-quote', 'MUDRA', 'Business activity proof / quotation', true, 'PRESENT', 'Activity requirement', 'Confirms a non-farm income activity'),

-- STANDUP docs
('s-aadhaar', 'STANDUP', 'Aadhaar card', true, 'PRESENT', 'Identity requirement', 'KYC and age'),
('s-caste', 'STANDUP', 'Category / caste certificate', true, 'MISSING', 'Category requirement', 'Confirms SC/ST eligibility for this scheme'),
('s-project', 'STANDUP', 'Project report', true, 'PRESENT', 'Project condition', 'Establishes greenfield project cost'),

-- PMSVANIDHI docs
('v-aadhaar', 'PMSVANIDHI', 'Aadhaar card', true, 'PRESENT', 'KYC', 'KYC'),
('v-cov', 'PMSVANIDHI', 'Certificate of Vending', true, 'MISSING', 'Vendor requirement', 'Confirms recognised street-vending status');

-- Insert demo review cases
INSERT INTO review_cases (review_id, evaluation_id, scheme_name, reason_code, title, explanation, affected_rule, documents_involved, status, history) VALUES
('rev-001', 'ev-standup', 'Stand-Up India', 'MISSING_FACT', 'Category cannot be verified', 'Manual review required. Stand-Up India requires the applicant to belong to SC/ST or be a woman entrepreneur. No caste/category certificate was found, so the system does not infer the category and does not produce a yes/no result.', 'Category requirement (category IN [SC, ST, WOMAN])', ARRAY['Category / caste certificate (missing)'], 'OPEN', '[{"at": "2025-09-24T16:05:00Z", "actor": "System", "action": "Routed to review — MISSING_FACT"}]'::jsonb),
('rev-002', 'ev-pmegp', "Prime Minister's Employment Generation Programme", 'LOW_CONFIDENCE', 'Category field extracted with low confidence', 'Manual review recommended. The applicant category was extracted at 55% confidence and is not backed by a document. It does not affect the current PMEGP decision, but confirming it would allow a higher subsidy rate to be considered.', 'Subsidy-rate condition (informational)', ARRAY['Aadhaar card', 'Category / caste certificate (not provided)'], 'IN_PROGRESS', '[{"at": "2025-09-24T16:06:00Z", "actor": "System", "action": "Flagged — LOW_CONFIDENCE (0.55)"}, {"at": "2025-09-24T17:20:00Z", "actor": "Reviewer", "action": "Requested category certificate from applicant"}]'::jsonb);

-- Create default user role guidance
COMMENT ON SCHEMA public IS 'SchemeGuide database — see README for setup instructions';

SELECT 'Schema migration and seed data applied successfully.';