import { pgTable, text, integer, boolean, timestamp, pgEnum, doublePrecision, jsonb } from 'drizzle-orm/pg-core';

// Enums (names match SQL migration 202401010001_init.sql)
export const decisionEnum = pgEnum('decision_enum', ['ELIGIBLE', 'NOT_ELIGIBLE', 'NEEDS_REVIEW']);
export const ruleResultStatusEnum = pgEnum(
  'rule_result_status_enum',
  ['PASS', 'FAIL', 'REVIEW', 'NOT_APPLICABLE']
);
export const jobStatusEnum = pgEnum('job_status_enum', ['QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED']);
export const docReadinessEnum = pgEnum(
  'doc_readiness_enum',
  ['PRESENT', 'MISSING', 'CONFLICTING', 'LOW_CONFIDENCE', 'NOT_REQUIRED']
);
export const benefitStatusEnum = pgEnum(
  'benefit_status_enum',
  ['AVAILABLE', 'ESTIMATE_UNAVAILABLE', 'REVIEW']
);
export const reviewReasonCodeEnum = pgEnum(
  'review_reason_code_enum',
  [
    'MISSING_FACT',
    'CONFLICTING_FACT',
    'LOW_CONFIDENCE',
    'RULE_AMBIGUITY',
    'SOURCE_STALE',
    'UNSUPPORTED_CASE'
  ]
);
export const reviewStatusEnum = pgEnum('review_status_enum', ['OPEN', 'IN_PROGRESS', 'RESOLVED']);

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
  whoCanApply: text('who_can_apply').array(),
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
  history: jsonb('history').notNull().default([]),
});

// ---------------------------------------------------------------------------
// Customer Applications (Service fee assistance for government schemes)
// ---------------------------------------------------------------------------
export const customerApplications = pgTable('customer_applications', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  schemeId: text('scheme_id').references(() => schemes.schemeId).notNull(),
  caseId: text('case_id').references(() => assessmentCases.caseId),
  applicationStatus: text('application_status').notNull().default('DRAFT'),
  serviceRequired: text('service_required').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Service Quotes (Itemized quotations in integer paise)
// ---------------------------------------------------------------------------
export const serviceQuotes = pgTable('service_quotes', {
  id: text('id').primaryKey(),
  applicationId: text('application_id').references(() => customerApplications.id).notNull(),
  userId: text('user_id').notNull(),
  items: jsonb('items').notNull(), // [{ description: string, amountPaise: number, category: string }]
  subtotalPaise: integer('subtotal_paise').notNull(),
  taxPaise: integer('tax_paise').notNull().default(0),
  totalPaise: integer('total_paise').notNull(),
  currency: text('currency').notNull().default('INR'),
  status: text('status').notNull().default('ISSUED'), // 'ISSUED' | 'APPROVED' | 'PAID' | 'EXPIRED' | 'CANCELLED'
  approvedAt: timestamp('approved_at'),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Payments (Razorpay Standard Checkout transactions)
// ---------------------------------------------------------------------------
export const payments = pgTable('payments', {
  id: text('id').primaryKey(),
  applicationId: text('application_id').references(() => customerApplications.id).notNull(),
  quoteId: text('quote_id').references(() => serviceQuotes.id).notNull(),
  userId: text('user_id').notNull(),
  serviceId: text('service_id'),
  internalOrderRef: text('internal_order_ref').unique(),
  gateway: text('gateway').notNull().default('RAZORPAY'),
  razorpayOrderId: text('razorpay_order_id').notNull().unique(),
  razorpayPaymentId: text('razorpay_payment_id').unique(),
  amountPaise: integer('amount_paise').notNull(),
  currency: text('currency').notNull().default('INR'),
  providerStatus: text('provider_status'),
  status: text('status').notNull().default('CREATED'),
  refundStatus: text('refund_status').notNull().default('NONE'),
  refundedAmountPaise: integer('refunded_amount_paise').notNull().default(0),
  razorpaySignatureVerified: boolean('razorpay_signature_verified').notNull().default(false),
  mode: text('mode').notNull().default('test'),
  receiptNumber: text('receipt_number'),
  paymentMethod: text('payment_method'),
  verifiedAt: timestamp('verified_at'),
  capturedAt: timestamp('captured_at'),
  orderPaidAt: timestamp('order_paid_at'),
  failureReason: text('failure_reason'),
  metadata: jsonb('metadata').notNull().default({}),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Payment Webhook Events (Idempotent Razorpay webhook tracking)
// ---------------------------------------------------------------------------
export const paymentWebhookEvents = pgTable('payment_webhook_events', {
  id: text('id').primaryKey(),
  eventId: text('event_id').notNull().unique(),
  eventType: text('event_type').notNull(),
  paymentOrderId: text('payment_order_id'),
  razorpayPaymentId: text('razorpay_payment_id'),
  payload: jsonb('payload').notNull(),
  processingStatus: text('processing_status').notNull().default('PENDING'),
  errorMessage: text('error_message'),
  receivedAt: timestamp('received_at').notNull().defaultNow(),
  processedAt: timestamp('processed_at'),
});

// ---------------------------------------------------------------------------
// Payment Refunds (Admin-initiated Razorpay refunds)
// ---------------------------------------------------------------------------
export const paymentRefunds = pgTable('payment_refunds', {
  id: text('id').primaryKey(),
  paymentId: text('payment_id').references(() => payments.id).notNull(),
  razorpayRefundId: text('razorpay_refund_id').unique(),
  razorpayPaymentId: text('razorpay_payment_id'),
  amountPaise: integer('amount_paise').notNull(),
  currency: text('currency').notNull().default('INR'),
  status: text('status').notNull().default('PENDING'),
  reason: text('reason'),
  idempotencyKey: text('idempotency_key').unique(),
  initiatedBy: text('initiated_by').notNull(),
  providerStatus: text('provider_status'),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Payment Audit Logs (Append-only payment & refund audit trail)
// ---------------------------------------------------------------------------
export const paymentAuditLogs = pgTable('payment_audit_logs', {
  id: text('id').primaryKey(),
  paymentId: text('payment_id').references(() => payments.id),
  actorId: text('actor_id').notNull(),
  actorRole: text('actor_role').notNull().default('system'),
  action: text('action').notNull(),
  details: jsonb('details').notNull().default({}),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});