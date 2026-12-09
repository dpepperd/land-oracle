import { Pool } from 'pg';

// Use the DATABASE_URL from environment variables.
//
// Limits exist so a busy or stuck moment FAILS FAST with an error instead of hanging a page forever:
//  - max: connections one server instance may hold. Many instances can run at once on Vercel and the database server has a
//    small connection limit, so keep this low (override with DB_POOL_MAX).
//  - connectionTimeoutMillis: give up waiting for a free/new connection after 10 s (the default is to wait forever).
//  - idleTimeoutMillis: hand idle connections back quickly so they do not pile up across instances.
//  - lock_timeout: a query waiting on a locked row gives up after 10 s.
//  - idle_in_transaction_session_timeout: a transaction left open by a crashed request is closed by the database after 30 s.
//  - statement_timeout: no single query may run longer than 2 minutes (the function limit is longer).
const num = (v: string | undefined, d: number) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };

const pool = new Pool({
  connectionString: process.env.DATABASE_URL ? process.env.DATABASE_URL.replace('?sslmode=require', '').replace('&sslmode=require', '') : undefined,
  ssl: { rejectUnauthorized: false },
  max: num(process.env.DB_POOL_MAX, 10),
  connectionTimeoutMillis: 10_000,
  idleTimeoutMillis: 10_000,
  keepAlive: true,
  lock_timeout: 10_000,
  idle_in_transaction_session_timeout: 30_000,
  statement_timeout: 120_000,
});

// An error on an idle connection (database restart, network blip) must not crash the process: log it; the pool drops the connection.
pool.on('error', (err) => console.error('[db] idle client error:', err.message));

export default pool;
