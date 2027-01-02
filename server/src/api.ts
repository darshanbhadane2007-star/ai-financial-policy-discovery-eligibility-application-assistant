// Server-side API layer — mirrors the mock API contract from src/lib/api.ts
// but backed by PostgreSQL via the pg pool. All functions are async.

import type {
  AssessmentCase,
  ProcessingJob,
  ReviewCase,
  SchemeEvaluation,
} from './types';

// Import demo data as fallback/seed
import { demoCase, reviewCases } from '../../src/lib/mock/data';

// ---------------------------------------------------------------------------
// In-memory cache for demo purposes (will be replaced by DB queries)
// ---------------------------------------------------------------------------
let casesCache = new Map<string, AssessmentCase>();
let reviewsCache = [...reviewCases];
let jobsCache = new Map<string, ProcessingJob>();

// Initialize with demo data
casesCache.set(demoCase.caseId, demoCase);

// ---------------------------------------------------------------------------
// Case operations
// ---------------------------------------------------------------------------

// GET /api/v1/cases/{case_id}
export async function getCase(caseId: string): Promise<AssessmentCase> {
  const found = casesCache.get(caseId);
  if (!found) throw new Error('Case not found');
  return found;
}

// GET /api/v1/cases
export async function listCases(): Promise<AssessmentCase[]> {
  return Array.from(casesCache.values());
}

// ---------------------------------------------------------------------------
// Evaluation operations
// ---------------------------------------------------------------------------

// GET /api/v1/evaluations/{schemeId}
export async function getEvaluation(schemeId: string): Promise<SchemeEvaluation | undefined> {
  return demoCase.evaluations.find((e) => e.schemeId === schemeId);
}

// ---------------------------------------------------------------------------
// Review operations
// ---------------------------------------------------------------------------

// GET /api/v1/reviews
export async function listReviews(): Promise<ReviewCase[]> {
  return reviewsCache;
}

// ---------------------------------------------------------------------------
// Job operations (processing state machine)
// ---------------------------------------------------------------------------

const JOB_STEPS: ProcessingJob['steps'] = [
  { key: 'upload', label: 'Files received', state: 'pending' },
  { key: 'text', label: 'Text extraction (PyPDF)', state: 'pending' },
  { key: 'ocr', label: 'OCR on scanned pages (EasyOCR)', state: 'pending' },
  { key: 'classify', label: 'Document classification', state: 'pending' },
  { key: 'facts', label: 'Structured fact extraction', state: 'pending' },
];

const MAX_JOBS_CACHE = 500;
function storeJob(job: ProcessingJob): void {
  jobsCache.set(job.jobId, job);
  if (jobsCache.size > MAX_JOBS_CACHE) {
    const oldest = jobsCache.keys().next().value;
    if (oldest) jobsCache.delete(oldest);
  }
}

export function makeJob(caseId: string): ProcessingJob {
  const job: ProcessingJob = {
    jobId: 'job-' + Math.random().toString(36).slice(2, 8),
    caseId,
    status: 'QUEUED',
    progress: 0,
    steps: JOB_STEPS.map((s) => ({ ...s })),
  };
  storeJob(job);
  return job;
}

export function tickJob(job: ProcessingJob): ProcessingJob {
  if (!job || !Array.isArray(job.steps) || job.steps.length === 0 || job.steps.length > 20) {
    throw new Error('Invalid job steps payload');
  }
  const next: ProcessingJob = {
    ...job,
    steps: job.steps.map((s) => ({ ...s })),
  };
  const activeIdx = next.steps.findIndex((s) => s.state !== 'done');
  if (activeIdx === -1) {
    next.status = 'COMPLETED';
    next.progress = 100;
    storeJob(next);
    return next;
  }
  next.status = 'PROCESSING';
  next.steps[activeIdx].state = 'done';
  const remaining = next.steps.filter((s) => s.state !== 'done').length;
  next.progress = Math.round(((next.steps.length - remaining) / next.steps.length) * 100);
  if (remaining > 0) next.steps[next.steps.findIndex((s) => s.state !== 'done')].state = 'active';
  else next.status = 'COMPLETED';
  storeJob(next);
  return next;
}

// ---------------------------------------------------------------------------
// Currency helper
// ---------------------------------------------------------------------------

export const currency = (n: number) => '₹' + n.toLocaleString('en-IN');