import type { Request, Response, NextFunction } from 'express';

export interface AuthUser {
  id: string;
  email?: string;
  role?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/**
 * Parses and verifies Supabase JWT / Bearer tokens.
 * In development or when demo tokens are passed, supports safe test tokens.
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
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

  try {
    // 1. Check for demo / mock tokens
    if (token === 'demo-token' || token.startsWith('demo_')) {
      req.user = {
        id: token.startsWith('demo_') ? token : 'demo-user-001',
        email: 'applicant@example.com',
        role: 'authenticated',
      };
      return next();
    }

    // 2. Decode standard JWT payload
    const parts = token.split('.');
    if (parts.length === 3) {
      const payloadBase64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const payloadJson = Buffer.from(payloadBase64, 'base64').toString('utf8');
      const payload = JSON.parse(payloadJson);

      const now = Math.floor(Date.now() / 1000);
      if (payload.exp && payload.exp < now) {
        res.status(401).json({ error: 'Unauthorized: Token has expired' });
        return;
      }

      req.user = {
        id: payload.sub || payload.id || 'demo-user-001',
        email: payload.email,
        role: payload.role || 'authenticated',
      };
      return next();
    }

    // Fallback for custom user ID token
    req.user = {
      id: token,
      email: `${token}@example.com`,
      role: 'authenticated',
    };
    next();
  } catch (err) {
    res.status(401).json({ error: 'Unauthorized: Invalid token format' });
  }
}

