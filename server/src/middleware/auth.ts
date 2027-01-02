import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';

export interface AuthUser {
  id: string;
  email?: string;
  role?: string;
  appRole?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const isProd = () => process.env.NODE_ENV === 'production';
const allowDemoAuth = () =>
  !isProd() && (process.env.NODE_ENV === 'test' || process.env.ALLOW_DEMO_AUTH === 'true');

function getJwtAlg(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    return typeof header?.alg === 'string' ? header.alg : null;
  } catch {
    return null;
  }
}

/**
 * Verifies an HS256 JWT using SUPABASE_JWT_SECRET with timing-safe comparison.
 * Returns the verified payload or null if invalid / expired / wrong signature.
 */
function verifyHs256Jwt(token: string, secret: string): Record<string, any> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  let header: Record<string, any>;
  let payload: Record<string, any>;
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!header || typeof header !== 'object' || !payload || typeof payload !== 'object') return null;
  if (header.alg !== 'HS256') return null;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return null;
  }
  if (expectedSig.length !== providedSig.length || !crypto.timingSafeEqual(expectedSig, providedSig)) {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  if (isProd() && typeof payload.exp !== 'number') return null;
  if (typeof payload.exp === 'number' && payload.exp < now) return null;
  if (typeof payload.nbf === 'number' && payload.nbf > now) return null;
  const expectedIss = process.env.SUPABASE_JWT_ISSUER;
  if (expectedIss && payload.iss !== expectedIss) return null;
  const expectedAud = process.env.SUPABASE_JWT_AUDIENCE;
  if (expectedAud) {
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!aud.includes(expectedAud)) return null;
  }
  if (!payload.sub || typeof payload.sub !== 'string') return null;
  return payload;
}

/**
 * Verifies a Supabase access token against Supabase Auth (/auth/v1/user).
 */
async function verifyWithSupabaseAuth(token: string): Promise<AuthUser | null> {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const supabaseKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
  if (!supabaseUrl || !supabaseKey || supabaseUrl.includes('demo-schemeguide')) {
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: supabaseKey,
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      id?: string;
      email?: string;
      role?: string;
      app_metadata?: { role?: string };
    };
    if (!data.id) return null;
    return {
      id: data.id,
      email: data.email,
      role: data.role || 'authenticated',
      appRole: typeof data.app_metadata?.role === 'string' ? data.app_metadata.role : undefined,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Verifies Bearer tokens cryptographically via SUPABASE_JWT_SECRET (HS256)
 * or Supabase Auth API. Demo tokens are strictly forbidden in production.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing or invalid Authorization header' });
    return;
  }

  const token = authHeader.substring(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  // Explicitly gated demo auth — never enabled in production
  if (allowDemoAuth() && (token === 'demo-token' || token.startsWith('demo_'))) {
    req.user = {
      id: token.startsWith('demo_') ? token : 'demo-user-001',
      email: 'applicant@example.com',
      role: 'authenticated',
    };
    return next();
  }

  // 1. Cryptographic HS256 JWT verification when secret is configured
  const jwtSecret = process.env.SUPABASE_JWT_SECRET;
  const alg = getJwtAlg(token);
  if (jwtSecret && (!alg || alg === 'HS256')) {
    const payload = verifyHs256Jwt(token, jwtSecret);
    if (payload) {
      const appMeta =
        payload.app_metadata && typeof payload.app_metadata === 'object'
          ? (payload.app_metadata as Record<string, unknown>)
          : undefined;
      req.user = {
        id: payload.sub,
        email: typeof payload.email === 'string' ? payload.email : undefined,
        role: typeof payload.role === 'string' ? payload.role : 'authenticated',
        appRole: typeof appMeta?.role === 'string' ? appMeta.role : undefined,
      };
      return next();
    }
    res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
    return;
  }

  // 2. Remote verification via Supabase Auth API when configured
  const remoteUser = await verifyWithSupabaseAuth(token);
  if (remoteUser) {
    req.user = remoteUser;
    return next();
  }

  res.status(401).json({ error: 'Unauthorized: Unable to verify bearer token' });
}

export function isAdminUser(user?: AuthUser): boolean {
  if (!user) return false;
  if (user.appRole === 'admin' || user.role === 'service_role') return true;
  const allowlist = (process.env.ADMIN_USER_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  return allowlist.includes(user.id);
}

/**
 * Restricts administrative endpoints (refunds, payment dashboard overview).
 * Never trusts user-editable user_metadata; only JWT app_metadata.role,
 * service_role, or server-configured ADMIN_USER_IDS.
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized: Authentication required' });
    return;
  }
  if (!isAdminUser(req.user)) {
    res.status(403).json({ error: 'Forbidden: Administrator access required' });
    return;
  }
  next();
}
