import crypto from 'crypto';
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/index';
import { resolveServicePackage } from '../src/payments/payment.types';
import { requireAuth } from '../src/middleware/auth';
import type { Request, Response } from 'express';

describe('Security & Edge-Case Hardening', () => {
  it('resolveServicePackage defaults when omitted and throws 400 on unknown serviceId', () => {
    expect(resolveServicePackage(undefined).serviceId).toBe('application_assistance_standard');
    expect(resolveServicePackage('').serviceId).toBe('application_assistance_standard');
    expect(resolveServicePackage('document_verification_only').serviceId).toBe('document_verification_only');
    expect(() => resolveServicePackage('unknown_pkg_xyz')).toThrow(/Unknown serviceId/);
  });

  it('GET /api/v1/currency rejects Infinity, -Infinity, and NaN with 400', async () => {
    for (const bad of ['Infinity', '-Infinity', 'NaN', 'abc']) {
      const res = await request(app).get(`/api/v1/currency/${bad}`);
      expect(res.status).toBe(400);
    }
  });

  it('POST /api/v1/jobs/:jobId/tick rejects missing or invalid steps with 400', async () => {
    const r1 = await request(app).post('/api/v1/jobs/job-1/tick').send({ job: {} });
    expect(r1.status).toBe(400);
    const r2 = await request(app).post('/api/v1/jobs/job-1/tick').send({ job: { steps: [] } });
    expect(r2.status).toBe(400);
  });

  it('sanitizes unsafe characters in X-Request-Id header', async () => {
    const bad = 'bad id with spaces;drop';
    const res = await request(app).get('/health').set('X-Request-Id', bad);
    expect(res.headers['x-request-id']).toBeDefined();
    expect(res.headers['x-request-id']).not.toBe(bad);
    expect(res.headers['x-request-id']).toMatch(/^[a-zA-Z0-9._-]{1,64}$/);

    const good = 'req_abc-123.45';
    const res2 = await request(app).get('/health').set('X-Request-Id', good);
    expect(res2.headers['x-request-id']).toBe(good);
  });

  it('requireAuth rejects invalid HS256 token when SUPABASE_JWT_SECRET is set', async () => {
    const prevSecret = process.env.SUPABASE_JWT_SECRET;
    process.env.SUPABASE_JWT_SECRET = 'test-hs256-secret-value';
    try {
      const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
      const payload = Buffer.from(JSON.stringify({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 60 })).toString('base64url');
      const forged = `${header}.${payload}.${crypto.randomBytes(8).toString('base64url')}`;

      let statusCode = 0;
      let nextCalled = false;
      const req = { headers: { authorization: `Bearer ${forged}` } } as Request;
      const res = {
        status(code: number) { statusCode = code; return this; },
        json() { return this; },
      } as unknown as Response;

      await requireAuth(req, res, () => { nextCalled = true; });
      expect(nextCalled).toBe(false);
      expect(statusCode).toBe(401);
    } finally {
      if (prevSecret === undefined) delete process.env.SUPABASE_JWT_SECRET;
      else process.env.SUPABASE_JWT_SECRET = prevSecret;
    }
  });
});
