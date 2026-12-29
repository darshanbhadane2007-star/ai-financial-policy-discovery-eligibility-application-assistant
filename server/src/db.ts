// Database connection pool — used by all server-side queries.
// Render provides DATABASE_URL as a connection string with SSL enabled.
// In development, falls back to a local PostgreSQL instance.

import { Pool } from 'pg';

const connectionString =
  process.env.DATABASE_URL ||
  (process.env.NODE_ENV === 'production'
    ? ''
    : 'postgresql://postgres:postgres@localhost:5432/schemeguide');
if (process.env.NODE_ENV === 'production' && !connectionString) {
  throw new Error('DATABASE_URL must be configured in production');
}

export const pool = new Pool({
  connectionString,
  ssl:
    process.env.NODE_ENV === 'production'
      ? { rejectUnauthorized: true }
      : undefined,
  max: 10, // max connections in pool
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

// Helper: run a query with a pooled client
export async function query(text: string, params?: any[]) {
  const client = await pool.connect();
  try {
    return await client.query(text, params);
  } finally {
    client.release();
  }
}

// Helper: get a dedicated client for transactions
export async function withClient<T>(fn: (client: any) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

// Graceful shutdown
export async function closePool() {
  await pool.end();
}