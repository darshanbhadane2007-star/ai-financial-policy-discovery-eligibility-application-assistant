// Real + Mock API layer with env-based base URL, cold-start wake-up retry support for Render free tier.

import type {
  AssessmentCase,
  ProcessingJob,
  ReviewCase,
  SchemeEvaluation,
} from './types';
import { demoCase, reviewCases } from './mock/data';

export const API_BASE_URL = (import.meta.env.VITE_AI_URL || '/ai').replace(/\/+$/, '');

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface ApiFetchOptions extends RequestInit {
  onWakingUp?: () => void;
}

/**
 * Fetch wrapper with automatic retry and callback for Render cold-start wake-up (~50s).
 */
export async function apiFetch<T>(endpoint: string, options: ApiFetchOptions = {}, retries = 1): Promise<T> {
  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
  const timeoutMs = 65000;
  const { onWakingUp, ...fetchOptions } = options;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...fetchOptions,
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(fetchOptions.headers || {}),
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
        if (onWakingUp) onWakingUp();
        console.warn(`Server waking up at ${url}... Retrying in 3s`);
        await delay(3000);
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
  scheme_id?: string | null;
  preview: string;
}

export interface SchemeCatalogItem {
  id: string;
  name: string;
  source_file?: string | null;
  official_link?: string | null;
  states?: string[] | null;
}

export interface SchemeCatalogResponse {
  total: number;
  limit: number;
  offset: number;
  items: SchemeCatalogItem[];
}

export interface SchemeStatsResponse {
  total_schemes: number;
  total_guides: number;
  index_size: number;
  with_documents: number;
  with_application_steps: number;
  with_official_link: number;
  states: string[];
}

export interface SchemeSearchResponse {
  query: string;
  matches: SchemeSearchMatch[];
}

export interface UserEligibilityRequest {
  age?: number | null;
  annual_income?: number | null;
  state?: string | null;
  gender?: string | null;
  category?: string | null;
  occupation?: string | null;
}

export interface SchemeEligibilityResult {
  scheme_id: string;
  scheme_name: string;
  status: 'eligible' | 'not_eligible' | 'unknown';
  scheme_level?: 'national' | 'state';
  states?: string[];
  category?: string;
  reasons: string[];
  missing_info: string[];
  source: string;
  ml_probability?: number | null;
}

export interface EligibilityResponse {
  profile: UserEligibilityRequest;
  ml_any_eligible_probability?: number | null;
  results: SchemeEligibilityResult[];
}

export interface SchemeGuideResponse {
  scheme_id: string;
  scheme_name: string;
  source_file: string;
  official_link: string;
  required_documents: string;
  application_steps: string;
}

export async function searchSchemes(profile: string, onWakingUp?: () => void): Promise<SchemeSearchResponse> {
  return apiFetch<SchemeSearchResponse>('/api/v1/search', {
    method: 'POST',
    body: JSON.stringify({ profile }),
    onWakingUp,
  });
}

export async function checkEligibility(profile: UserEligibilityRequest, onWakingUp?: () => void): Promise<EligibilityResponse> {
  return apiFetch<EligibilityResponse>('/api/v1/eligibility', {
    method: 'POST',
    body: JSON.stringify(profile),
    onWakingUp,
  });
}

export async function getSchemeGuide(schemeId: string, onWakingUp?: () => void): Promise<SchemeGuideResponse> {
  return apiFetch<SchemeGuideResponse>(`/api/v1/schemes/${encodeURIComponent(schemeId)}/guide`, {
    onWakingUp,
  });
}

export async function checkBackendHealth(): Promise<{ status: string; model_loaded: boolean; index_size: number }> {
  return apiFetch<{ status: string; model_loaded: boolean; index_size: number }>('/health');
}

export async function listSchemes(params: { q?: string; state?: string; limit?: number; offset?: number } = {}): Promise<SchemeCatalogResponse> {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.state) qs.set('state', params.state);
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.offset) qs.set('offset', String(params.offset));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch<SchemeCatalogResponse>(`/api/v1/schemes${suffix}`);
}

export async function getSchemesStats(): Promise<SchemeStatsResponse> {
  return apiFetch<SchemeStatsResponse>('/api/v1/schemes/stats');
}

// GET /api/v1/cases/{case_id}
export async function getCase(_caseId: string): Promise<AssessmentCase> {
  await delay(320);
  return demoCase;
}

// GET /api/v1/cases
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

// GET /api/v1/jobs/{job_id}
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
