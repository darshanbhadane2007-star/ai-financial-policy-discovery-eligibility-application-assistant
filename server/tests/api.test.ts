import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/index';

describe('Express Core & Payments API', () => {
  it('GET /health returns status code 200 or 503 with status string', async () => {
    const res = await request(app).get('/health');
    expect([200, 503]).toContain(res.status);
    expect(res.body).toHaveProperty('status');
  });

  it('GET /api/v1/cases returns list of assessment cases', async () => {
    const res = await request(app).get('/api/v1/cases');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body[0]).toHaveProperty('caseId');
  });

  it('GET /api/v1/cases/:caseId returns specific case details', async () => {
    const res = await request(app).get('/api/v1/cases/case-2025-0417');
    expect(res.status).toBe(200);
    expect(res.body.caseId).toBe('case-2025-0417');
    expect(res.body).toHaveProperty('documents');
    expect(res.body).toHaveProperty('facts');
  });

  it('POST /api/v1/jobs and tick flow progresses state machine', async () => {
    const jobRes = await request(app).post('/api/v1/jobs').send({ caseId: 'case-2025-0417' });
    expect(jobRes.status).toBe(200);
    expect(jobRes.body).toHaveProperty('jobId');
    expect(jobRes.body.status).toBe('QUEUED');

    const tickRes = await request(app).post(`/api/v1/jobs/${jobRes.body.jobId}/tick`).send({ job: jobRes.body });
    expect(tickRes.status).toBe(200);
    expect(['PROCESSING', 'COMPLETED']).toContain(tickRes.body.status);
  });

  it('GET /api/v1/currency/:amount formats currency into INR string', async () => {
    const res = await request(app).get('/api/v1/currency/150000');
    expect(res.status).toBe(200);
    expect(typeof res.body).toBe('string');
    expect(res.body).toContain('₹');
  });

  it('requires auth on core routes when NODE_ENV=production and sets CSP header', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const res = await request(app).get('/api/v1/cases');
      expect(res.status).toBe(401);
      expect(res.headers['content-security-policy']).toContain("default-src 'none'");

      const revRes = await request(app).get('/api/v1/reviews');
      expect(revRes.status).toBe(401);

      const jobRes = await request(app).post('/api/v1/jobs').send({ caseId: 'case-2025-0417' });
      expect(jobRes.status).toBe(401);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
