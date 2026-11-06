import { pgTable, text, serial, integer, boolean, timestamp, pgEnum, doublePrecision, jsonb } from 'drizzle-orm/pg-core';

// Enums
export const decisionEnum = pgEnum('decision', ['ELIGIBLE', 'NOT_ELIGIBLE', 'NEEDS_REVIEW']);
export const ruleResultStatusEnum = pgEnum(
  'rule_result_status',
  ['PASS', 'FAIL', 'REVIEW', 'NOT_APPLICABLE']
);
export const jobStatusEnum = pgEnum('job_status', ['QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED']);
export const docReadinessEnum = pgEnum(
  'doc_readiness',
  ['PRESENT', 'MISSING', 'CONFLICTING', 'LOW_CONFIDENCE', 'NOT_REQUIRED']
);
export const benefitStatusEnum = pgEnum(
  'benefit_status',
  ['AVAILABLE', 'ESTIMATE_UNAVAILABLE', 'REVIEW']
);
export const reviewReasonCodeEnum = pgEnum(
  'review_reason_code',
  [
    'MISSING_FACT',
    'CONFLICTING_FACT',
    'LOW_CONFIDENCE',
    'RULE_AMBIGUITY',
    'SOURCE_STALE',
    'UNSUPPORTED_CASE'
  ]
);
export const reviewStatusEnum = pgEnum('review_status', ['OPEN', 'IN_PROGRESS', 'RESOLVED']);

// Schemes
export const schemes = pgTable('schemes', {
  schemeId: text('scheme_id').primaryKey(),
  name: text('name').notNull(),
  ministry: text('ministry').notNull(),
  purpose: text('purpose').notNull(),
  category: text('category').notNull(),
  benefitType: text('benefit_type').notNull(),
  applicationUrl: text('application_url').notNull(),
  officialSource: text('official_source').notNull(),
  lastVerified: text('last_verified').notNull(),
  overview: text('overview'),
  whoCanApply: text('who_can_app').array(),
  eligibilityConditions: text('eligibility_conditions').array(),
  benefitSummary: text('benefit_summary'),
});

// Applicants
export const applicants = pgTable('applicants', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  age: integer('age'),
  state: text('state'),
  district: text('district'),
  category: text('category'),
});

// Assessment cases
export const assessmentCases = pgTable('assessment_cases', {
  caseId: text('case_id').primaryKey(),
  title: text('title').notNull(),
  status: decisionEnum('status').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
  applicantId: text('applicant_id').references(() => applicants.id),
  applicant: text('applicant').notNull(), // denormalized for read performance
});

// Documents
export const documents = pgTable('documents', {
  documentId: text('document_id').primaryKey(),
  caseId: text('case_id').references(() => assessmentCases.caseId),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeLabel: text('size_label'),
  pageCount: integer('page_count'),
  classification: text('classification').notNull(),
  status: text('status').notNull().default('UPLOADED'),
});

// Facts
export const facts = pgTable('facts', {
  factId: text('fact_id').primaryKey(),
  caseId: text('case_id').references(() => assessmentCases.caseId),
  field: text('field').notNull(),
  label: text('label').notNull(),
  value: text('value').notNull(),
  unit: text('unit'),
  confidence: doublePrecision('confidence').notNull(),
  group: text('group').notNull(),
  editable: boolean('editable').notNull().default(true),
});

// Scheme evaluations
export const schemeEvaluations = pgTable('scheme_evaluations', {
  evaluationId: text('evaluation_id').primaryKey(),
  schemeId: text('scheme_id').references(() => schemes.schemeId).notNull(),
  caseId: text('case_id').references(() => assessmentCases.caseId),
  decision: decisionEnum('decision').notNull(),
  whyText: text('why_text').notNull(),
  sourceStale: boolean('source_stale'),
  benefitStatus: benefitStatusEnum('benefit_status').notNull(),
  benefitFormula: text('benefit_formula').notNull(),
  missingInputs: text('missing_inputs').array(),
});

// Rule results
export const ruleResults = pgTable('rule_results', {
  ruleId: text('rule_id').primaryKey(),
  evaluationId: text('evaluation_id').references(() => schemeEvaluations.evaluationId).notNull(),
  factId: text('fact_id').references(() => facts.factId),
  result: ruleResultStatusEnum('result').notNull(),
  applicantValue: text('applicant_value').notNull(),
  evaluationText: text('evaluation_text').notNull(),
  reason: text('reason'),
});

// Required documents
export const requiredDocuments = pgTable('required_documents', {
  id: text('id').primaryKey(),
  schemeId: text('scheme_id').references(() => schemes.schemeId).notNull(),
  name: text('name').notNull(),
  mandatory: boolean('mandatory').notNull().default(true),
  readiness: docReadinessEnum('readiness').notNull(),
  sourceRule: text('source_rule').notNull(),
  reason: text('reason').notNull(),
});

// Review cases
export const reviewCases = pgTable('review_cases', {
  reviewId: text('review_id').primaryKey(),
  evaluationId: text('evaluation_id').references(() => schemeEvaluations.evaluationId).notNull(),
  schemeName: text('scheme_name').notNull(),
  reasonCode: reviewReasonCodeEnum('reason_code').notNull(),
  title: text('title').notNull(),
  explanation: text('explanation').notNull(),
  affectedRule: text('affected_rule'),
  conflictingEvidence: jsonb('conflicting_evidence'),
  documentsInvolved: text('documents_involved').array(),
  status: reviewStatusEnum('status').notNull().default('OPEN'),
  history: jsonb('history').notNull().default([$json`[]`]),
});

// Currency helper (inline function, not a column)