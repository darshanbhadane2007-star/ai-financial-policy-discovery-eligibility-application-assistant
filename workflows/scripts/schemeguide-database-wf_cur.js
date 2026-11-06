export const meta = {
  name: 'schemeguide-database',
  description: 'Design and emit a production-grade Postgres schema for the SchemeGuide prototype',
  phases: [
    { title: 'Understand', detail: 'Extract entity model, access patterns, API contract, domain rules, and DB security needs from code' },
    { title: 'Design', detail: 'Compare normalized, hybrid JSONB, audit-first event, document-adaptation approaches' },
    { title: 'Judge', detail: 'Score designs against fidelity, query perf, security, extensibility' },
    { title: 'Synthesize & Verify', detail: 'Adversarial verify against contracts and security requirements before committing' },
    { title: 'Emit', detail: 'Produce SQL migration, Drizzle schema, and design doc' }
  ]
}

// ============================================================================
// SCHEMAS (proper JSON Schema objects, not strings in prompts)
// ============================================================================

const U_SCHEMA = {
  type: 'object',
  properties: {
    entitySpecs: { type: 'array', items: { type: 'object' } },
    enumSpecs: { type: 'array', items: { type: 'object' } },
    mockObservations: { type: 'array', items: { type: 'string' } },
    apiEndpoints: { type: 'array', items: { type: 'string' } }
  },
  required: ['entitySpecs', 'enumSpecs', 'mockObservations']
}

const D_SCHEMA = {
  type: 'object',
  properties: {
    approach: { type: 'string' },
    summary: { type: 'string' },
    tables: { type: 'array', items: { type: 'object' } },
    typeCoverage: { type: 'array', items: { type: 'string' } },
    pros: { type: 'array', items: { type: 'string' } },
    cons: { type: 'array', items: { type: 'string' } },
    risk: { type: 'string' }
  },
  required: ['approach', 'summary', 'tables', 'typeCoverage', 'pros', 'cons', 'risk']
}

const J_SCHEMA = {
  type: 'object',
  properties: {
    design: { type: 'string' },
    scores: {
      type: 'object',
      properties: {
        fidelity: { type: 'number' },
        queryPerf: { type: 'number' },
        auditability: { type: 'number' },
        security: { type: 'number' },
        extensibility: { type: 'number' },
        operability: { type: 'number' }
      },
      required: ['fidelity','queryPerf','auditability','security','extensibility','operability']
    },
    rationale: { type: 'array', items: { type: 'string' } },
    refutations: { type: 'array', items: { type: 'string' } },
    recommendation: { type: 'string' }
  },
  required: ['design', 'scores', 'rationale', 'refutations', 'recommendation']
}

const V_SCHEMA = {
  type: 'object',
  properties: {
    lens: { type: 'string' },
    passes: { type: 'array', items: { type: 'string' } },
    refuted: { type: 'array', items: { type: 'string' } },
    uncoveredFields: { type: 'array', items: { type: 'string' } },
    uncoveredQueries: { type: 'array', items: { type: 'string' } },
    securityGaps: { type: 'array', items: { type: 'string' } },
    requiredChanges: { type: 'array', items: { type: 'string' } },
    verdict: { type: 'string' }
  },
  required: ['lens','passes','refuted','uncoveredFields','uncoveredQueries','securityGaps','requiredChanges','verdict']
}

const R_SCHEMA = {
  type: 'object',
  properties: {
    tables: { type: 'array', items: { type: 'object' } },
    enums: { type: 'array', items: { type: 'object' } },
    rlsTables: { type: 'array', items: { type: 'string' } },
    auditTables: { type: 'array', items: { type: 'string' } },
    seedEntities: { type: 'array', items: { type: 'string' } },
    changeLog: { type: 'array', items: { type: 'object' } },
    emitApproved: { type: 'boolean' }
  },
  required: ['tables','enums','rlsTables','auditTables','seedEntities','changeLog','emitApproved']
}

const E_SQL_SCHEMA = { type: 'object', properties: { sql: { type: 'string' } }, required: ['sql'] }
const E_DRIZZLE_SCHEMA = { type: 'object', properties: { schema: { type: 'string' } }, required: ['schema'] }
const E_DESIGN_SCHEMA = { type: 'object', properties: { doc: { type: 'string' } }, required: ['doc'] }

// ============================================================================
// PHASE 1 — Understand (6 parallel agents)
// ============================================================================
log('Phase 1: understanding entity model, access patterns, PRD contract, DB security, domain rules')

const uAgents = await Promise.all([
  agent('Parse src/lib/types.ts into ONE structured spec. Return entitySpecs[], enumSpecs[] for every type + union enum (Decision, RuleResultStatus, JobStatus, DocReadiness, BenefitStatus, ReviewStatus, ReviewReasonCode). Include implied User/Auth entity for RLS. Each entity: entity (snake_case), description, fields[ name, sqlType (TEXT/INTEGER/REAL/BOOLEAN/TIMESTAMP/BIGINT), nullable, indexed, sensitive, fk, constraints ], relationships[rel,to,cardinality,fkOn,onDelete], uiReadFields[], writePatterns[], invariants[]. All types.ts fields must be covered.', { label: 'types-analyst', schema: U_SCHEMA, model: 'sonnet', effort: 'high' }),
  agent('Parse src/lib/mock/data.ts. Return mockObservations[] (one sentence per key finding): four scheme IDs (PMEGP,MUDRA,STANDUP,PMSVANIDHI), case ID format "case-YYYY-NNNNNN" with exact constant "case-2025-0417", confidence range [0.55,0.99], benefit amount formats (₹X,XXX,XXX), ISO timestamps, editable flags, missingInput flags, Aadhaar mask "XXXX XXXX 4821 (masked)", education cert names, income references, reviewCases rev-001/rev-002 shapes, all ID prefixes (job-,doc-,src-). Also apiEndpoints[] from api.ts (getCase,listCases,getEvaluation,listReviews,makeJob,tickJob).', { label: 'mock-analyst', schema: U_SCHEMA, model: 'sonnet', effort: 'medium' }),
  agent('Trace reads/writes across src/App.tsx, src/pages/*.tsx, src/components/layout/AppShell.tsx, src/lib/context/CaseContext.tsx, src/lib/router.tsx. Return: readPaths[] (where each entity is loaded), writePaths[] (where mutated), filtersUsed[] (decision filter, readiness filter, search), sortKeys[], caseConstant "case-2025-0417", externalLinks[] (scheme.applicationUrl with target="_blank" rel="noreferrer").', { label: 'access-analyst', schema: U_SCHEMA, model: 'sonnet', effort: 'high' }),
  agent('Read plans/act-as-a-senior-purring-sunrise.md. Extract: §13 API contract endpoints with method/params/response, §14 data model fields per type, §19 types list, §21 pilot scheme rules (PMEGP: operatorExpr, requiredValue, effectiveFrom, lastVerified), §25 demo path decision transitions (ELIGIBLE->NEEDS_REVIEW->ELIGIBLE/NOT_ELIGIBLE, never fabricate benefit when missingInput), implementation order. Return apiEndpoints[], dataModelEntities[], pilotSchemes[], demoPathTransitions[], implOrder[].', { label: 'prd-analyst', schema: U_SCHEMA, model: 'sonnet', effort: 'high' }),
  agent('Read brain/security/*.md + types.ts. Derive DB security requirements: sensitiveFieldRequirements[] (category,income,age,district,state,aadhaar_reference,email,name,project_cost -> sensitive=true), rlsTableCandidates[] (assessment_cases,processing_jobs,review_cases need owner/user FK), auditTables[] (decision_events append-only, review_actions actor tracking), encryptionRequirement[] (Aadhaar reference -> pgcrypto pgp_sym_encrypt or masked-only), secretExclusionRequirement[] (no secret columns).', { label: 'security-analyst', schema: U_SCHEMA, model: 'sonnet', effort: 'medium' }),
  agent('Indian government scheme domain expert. Return: sourcedFields[] (real from official docs), assumedFields[] (defaults), benefitFormulas[] per scheme, dedupRequirements[] (prior_pmegp_benefit uniqueness), vintageRuleModeling[] (effectiveFrom/lastVerified versioning), decisionSafetyRules[] (never merge N/A rules into confident pass), documentClassification[] (Aadhaar/Domicile/Income/Education/BusinessPlan/BankStmt -> fact mapping).', { label: 'domain-expert', schema: U_SCHEMA, model: 'sonnet', effort: 'medium' })
]).then(r => r.filter(Boolean))

log(`Phase 1 complete: ${uAgents.length} analysts returned`)

// ============================================================================
// PHASE 2 — Design (4 parallel approaches)
// ============================================================================
log('Phase 2: designing four independent schema approaches')

const dAgents = await Promise.all([
  agent('Approach A: Purely Normalized Relational. Every types.ts entity -> table, every field -> column, enums -> Postgres ENUM types, explicit FKs with ON DELETE, indexes on every UI query column, NO JSONB, NO views. Seed data for case-2025-0417.', { label: 'normalized-designer', schema: D_SCHEMA, model: 'sonnet', effort: 'high' }),
  agent('Approach B: Hybrid Relational + JSONB. Core tables (users,assessment_cases,documents,facts,schemes,evaluations,rule_results,reviews,jobs) normalized with FKs. Volatile payloads as JSONB: evaluation.ruleResults, processing_job.steps, review_history. Append-only decision_events audit table. All FK columns typed. JSONB indexes for GIN on evidence paths.', { label: 'hybrid-designer', schema: D_SCHEMA, model: 'sonnet', effort: 'high' }),
  agent('Approach C: Audit-First Event-Sourced. decision_events append-only with JSONB payload per fact_extracted, rule_evaluated, decision_reached, review_routed, review_resolved. Materialized projections for current state (cases, evaluations, reviews). Triggers rebuild projections. Scheme rules versioned by effectiveFrom. Return full table list.', { label: 'event-designer', schema: D_SCHEMA, model: 'sonnet', effort: 'medium' }),
  agent('Approach D: Document-Store Argument then Adaptation. First list failure modes of pure document store (no FK integrity rules->evaluations, no transactional fact extraction, no JOIN drill-down, expensive dashboard stats). Then adapt: Postgres with JSONB ONLY for rule operatorExpr/requiredValue, review_history array, processing_job steps. Keep relational for FK integrity. Return adapted schema.', { label: 'doc-adapt-designer', schema: D_SCHEMA, model: 'sonnet', effort: 'medium' })
]).then(r => r.filter(Boolean))

log(`Phase 2 complete: ${dAgents.length} designs returned`)

// ============================================================================
// PHASE 3 — Judge panel (4 judges)
// ============================================================================
log('Phase 3: judging designs')

const jAgents = await Promise.all([
  agent(`Judge Approach A (Normalized) on 6 dimensions 0-10. Inputs: designs ${JSON.stringify(dAgents.map(x=>x.approach))}, understand ${JSON.stringify(uAgents.map(x=>x.entitySpecs?.length||0))}. Dimensions: fidelity (types.ts exact), queryPerf (UI access patterns: case detail join, dashboard counts, scheme drill-down, review list, fact edit, job poll), auditability (append-only decision trail, review actor tracking), security (PII flags, case-scoped RLS, secret exclusion), extensibility (add scheme no migration, benefit formula change, Drizzle migrations), operability (migration simplicity, seed mock data, api.ts wiring). For each dimension: score + specific reason + which design it beats. List refutations where candidate loses data/breaks pattern. Return verdict recommending ONE winner.`, { label: 'judge-normalized', schema: J_SCHEMA, model: 'sonnet', effort: 'high' }),
  agent(`Judge Approach B (Hybrid JSONB) same 6 dimensions. Same criteria.`, { label: 'judge-hybrid', schema: J_SCHEMA, model: 'sonnet', effort: 'high' }),
  agent(`Judge Approach C (Event-Sourced) same 6 dimensions. Same criteria.`, { label: 'judge-event', schema: J_SCHEMA, model: 'sonnet', effort: 'medium' }),
  agent(`Judge Approach D (Document-Adapted) same 6 dimensions. Same criteria.`, { label: 'judge-doc', schema: J_SCHEMA, model: 'sonnet', effort: 'medium' })
]).then(r => r.filter(Boolean))

log(`Phase 3 complete: ${jAgents.length} judges returned`)

// ============================================================================
// PHASE 4 — Synthesis + Adversarial Verify (pipeline)
// ============================================================================
log('Phase 4: synthesis and adversarial verification')

// First: synthesize winner
const synth = await agent(`Synthesize the winning design. Judge scores: ${JSON.stringify(jAgents.map(j=>({design:j.design,scores:j.scores,rec:j.recommendation})))}. Designs: ${JSON.stringify(dAgents.map(d=>({approach:d.approach,tables:d.tables.map(t=>t.name),pros:d.pros,cons:d.cons})))}.

Pick ONE winner with explicit justification vs each judge criterion. Produce FINAL_SPEC with:
- tables[]: {name, columns[{name,type,nullable,default,constraints,fk,index,sensitive}], pk, indexes, notes}
- enums[]: {name, values}
- rlsTables[] (case-scoped)
- auditTables[] (append-only)
- fieldMapping[]: {typesField, table, column, jsonbPath}
- seedEntities[] (demo case-2025-0417 entities)
- changeLog[]: {area, change, reason}
Mark sensitivity flags, FKs, indexing rationale for each UI access pattern, seed coverage.

Return RESOLVED_SPEC matching R_SCHEMA.`, { label: 'synthesizer', schema: R_SCHEMA, model: 'opus', effort: 'high' })

// Then: three adversarial verifiers in parallel
const [vF, vS, vP] = await Promise.all([
  agent('VERIFY fidelity vs types.ts + mock data. Check: every types.ts field in fieldMapping, every enum value in enums, every mock value shape insertable, cross-entity refs (fact.ruleId, evidence.documentId, schemeId PMEGP/MUDRA/STANDUP/PMSVANIDHI) resolvable. Return V_SCHEMA with uncoveredFields/uncoveredEnums/dataLoss.', { label: 'verify-fidelity', schema: V_SCHEMA, model: 'sonnet', effort: 'medium' }),
  agent('VERIFY security/PII/RLS. Check: sensitive fields flagged, assessment_cases/processing_jobs/review_cases have owner FK, decision_events append-only, review_actions actor tracking, NO secret columns, NO raw SQL in columns, JSONB rule payload stored as DATA not executable. Return V_SCHEMA with securityGaps.', { label: 'verify-security', schema: V_SCHEMA, model: 'sonnet', effort: 'medium' }),
  agent('VERIFY query perf + indexes. Access patterns: case detail (facts+docs+evaluations+ruleResults), dashboard counts by decision, scheme results filter+sort by decision/readiness, scheme detail rule-by-rule+evidence drawer, review list by status, fact edit by factId, job poll by jobId. Check index coverage on FKs, decision enum, doc_readiness enum, status, created_at, updated_at. Return V_SCHEMA with uncoveredQueries/requiredChanges.', { label: 'verify-perf', schema: V_SCHEMA, model: 'sonnet', effort: 'medium' })
])

// Resolver: incorporate verifier requiredChanges into final spec
const resolved = await agent(`Incorporate verifier changes into FINAL_SPEC. Verifiers: ${JSON.stringify([vF,vS,vP].map(v=>({lens:v.lens,verdict:v.verdict,uncoveredFields:v.uncoveredFields,uncoveredQueries:v.uncoveredQueries,securityGaps:v.securityGaps,requiredChanges:v.requiredChanges})))}

If ANY verifier REFUTED or requiredChanges non-empty, ADD tables/columns/indexes/RLS/audit rows to fix. Return UPDATED RESOLVED_SPEC matching R_SCHEMA with emitApproved true only if all PASS.`, { label: 'resolver', schema: R_SCHEMA, model: 'opus', effort: 'high' })

log(`Phase 4 complete: resolution=${resolved.emitApproved ? 'APPROVED' : 'NEEDS_CHANGES'}`)

// ============================================================================
// PHASE 5 — Emit (3 parallel artifacts)
// ============================================================================
log('Phase 5: emitting artifacts')

const emitResults = await Promise.all([
  agent(`Emit production Postgres migration SQL from RESOLVED_SPEC: ${JSON.stringify(resolved)}.
Use SCHEMA SCHEMEGUIDE; CREATE EXTENSION IF NOT EXISTS pgcrypto; Enums: CREATE TYPE for Decision, RuleResultStatus, JobStatus, DocReadiness, BenefitStatus, ReviewStatus, ReviewReasonCode. Tables in order, CREATE TABLE with PK, FKs, indexes, ON DELETE. RLS-ready columns marked with comments. Audit tables with NOT NULL timestamps. Seed demo case-2025-0417 with first applicant, 4 schemes, evaluations, rule results, benefit calc, review cases. Sensitive columns annotated. Role comment: CREATE ROLE app_user LOGIN. Return {sql: "..."} matching E_SQL_SCHEMA.`, { label: 'emit-sql', schema: E_SQL_SCHEMA, model: 'sonnet', effort: 'high' }),
  agent(`Emit Drizzle ORM schema for RESOLVED_SPEC: ${JSON.stringify(resolved)}.
drizzle-orm/pg-core. One export per table matching column names exactly. Types: text, integer, real, boolean, timestamp, jsonb, bigint. Relations: relations() with foreign keys. Indexes. Comments on sensitive columns. Return {schema: "..."} matching E_DRIZZLE_SCHEMA.`, { label: 'emit-drizzle', schema: E_DRIZZLE_SCHEMA, model: 'opus', effort: 'medium' }),
  agent(`Write design doc (markdown) for RESOLVED_SPEC: ${JSON.stringify(resolved)}.
Sections: (1) Approach selection — quote judge score comparison showing winner vs runners-up. (2) Table inventory + 5-stage data flow (fact->document->rule->evaluation->decision) per table. (3) Security model — RLS candidates, sensitive column encryption (pgcrypto for aadhaar_reference, masked for display), audit append semantics, secret exclusion. (4) Migration + seeding + how src/lib/api.ts swaps mock for real Postgres. (5) Limitations & roadmap (auth, backup, role management). Return {doc: "..."} matching E_DESIGN_SCHEMA.`, { label: 'emit-design', schema: E_DESIGN_SCHEMA, model: 'sonnet', effort: 'high' })
])

log(`Phase 5 complete: ${emitResults.filter(Boolean).length} artifacts emitted`)

return {
  understand: uAgents,
  designs: dAgents,
  judges: jAgents,
  synthesis: synth,
  verifiers: { fidelity: vF, security: vS, perf: vP },
  resolution: resolved,
  emitters: emitResults.filter(Boolean)
}