// Real + Mock API layer with env-based base URL, wake-up retry support for Render free tier.

import type {
  AssessmentCase,
  ProcessingJob,
  ReviewCase,
  SchemeEvaluation,
} from './types';
import { demoCase, reviewCases } from './mock/data';

export const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/+$/, '');

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Fetch wrapper with 1 automatic retry and extended timeout to handle Render cold-start wake-up (~50s).
 */
export async function apiFetch<T>(endpoint: string, options: RequestInit = {}, retries = 1): Promise<T> {
  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
  const timeoutMs = 65000;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`API error ${response.status}: ${response.statusText}`);
      }
      return (await response.json()) as T;
    } catch (err) {
      clearTimeout(timeoutId);
      if (attempt < retries) {
        console.warn(`Request to ${url} failed (attempt ${attempt + 1}/${retries + 1}). Retrying in 2s for server wake-up...`, err);
        await delay(2000);
      } else {
        throw err;
      }
    }
  }
  throw new Error(`Failed to fetch ${url} after ${retries + 1} attempts`);
}

export interface SchemeSearchMatch {
  rank: number;
  score: number;
  source: string;
  preview: string;
}

export interface SchemeSearchResponse {
  query: string;
  matches: SchemeSearchMatch[];
}

export async function searchSchemes(profile: string, topK = 5): Promise<SchemeSearchResponse> {
  return apiFetch<SchemeSearchResponse>('/api/v1/search', {
    method: 'POST',
    body: JSON.stringify({ profile, top_k: topK }),
  });
}

export async function checkBackendHealth(): Promise<{ status: string; model_loaded: boolean; index_size: number }> {
  return apiFetch<{ status: string; model_loaded: boolean; index_size: number }>('/health');
}

// GET /api/v1/cases/{case_id}
export async function getCase(_caseId: string): Promise<AssessmentCase> {
  await delay(320);
  return demoCase;
}

// GET /api/v1/cases  (dashboard + history)
export async function listCases(): Promise<AssessmentCase[]> {
  await delay(220);
  return [demoCase];
}

// GET /api/v1/evaluations/{evaluation_id}
export async function getEvaluation(schemeId: string): Promise<SchemeEvaluation | undefined> {
  await delay(260);
  return demoCase.evaluations.find((e) => e.schemeId === schemeId);
}

// GET /api/v1/reviews
export async function listReviews(): Promise<ReviewCase[]> {
  await delay(200);
  return reviewCases;
}

// GET /api/v1/jobs/{job_id} — simulated processing state machine.
const JOB_STEPS: ProcessingJob['steps'] = [
  { key: 'upload', label: 'Files received', state: 'pending' },
  { key: 'text', label: 'Text extraction (PyPDF)', state: 'pending' },
  { key: 'ocr', label: 'OCR on scanned pages (EasyOCR)', state: 'pending' },
  { key: 'classify', label: 'Document classification', state: 'pending' },
  { key: 'facts', label: 'Structured fact extraction', state: 'pending' },
];

export function makeJob(caseId: string): ProcessingJob {
  return {
    jobId: 'job-' + Math.random().toString(36).slice(2, 8),
    caseId,
    status: 'QUEUED',
    progress: 0,
    steps: JOB_STEPS.map((s) => ({ ...s })),
  };
}

// Advance a job by one tick. Pure function so callers control timing.
export function tickJob(job: ProcessingJob): ProcessingJob {
  const next: ProcessingJob = {
    ...job,
    steps: job.steps.map((s) => ({ ...s })),
  };
  const activeIdx = next.steps.findIndex((s) => s.state !== 'done');
  if (activeIdx === -1) {
    next.status = 'COMPLETED';
    next.progress = 100;
    return next;
  }
  next.status = 'PROCESSING';
  next.steps[activeIdx].state = 'done';
  const remaining = next.steps.filter((s) => s.state !== 'done').length;
  next.progress = Math.round(((next.steps.length - remaining) / next.steps.length) * 100);
  if (remaining > 0) next.steps[next.steps.findIndex((s) => s.state !== 'done')].state = 'active';
  else next.status = 'COMPLETED';
  return next;
}

export const currency = (n: number) => '₹' + n.toLocaleString('en-IN');
