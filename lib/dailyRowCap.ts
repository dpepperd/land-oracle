// Daily cap on how many parcel rows (owner names and mailing addresses) one account can see through search.
// The monthly CSV limit only covers the export button; this closes the gap of reading the same rows off the screen.
// Counted per account per day in user_usage_searches.rows_returned (migration 023). Admins and enterprise are not capped.
// Fail-open on purpose: if the count cannot be read or written (for example the migration has not been run), the search still works and the problem is logged.
import pool from '@/lib/db';
import type { Tier } from '@/lib/entitlements';
import { TRIAL_DAILY_ROW_CAP } from '@/lib/trial';

export const DAILY_ROW_LIMITS: Record<Exclude<Tier, 'enterprise'>, number> = { free: 5000, scout: 5000, pro: 25000, statewide: 100000 };

/** Rows an account may see per day, or null for no cap (admins, enterprise). */
export const dailyRowLimitFor = (tier: Tier, isAdmin: boolean, trialing = false): number | null =>
  isAdmin || tier === 'enterprise' ? null : trialing ? Math.min(TRIAL_DAILY_ROW_CAP, DAILY_ROW_LIMITS[tier]) : DAILY_ROW_LIMITS[tier];

export const dailyLimitMessage = (limit: number) =>
  `You have reached today's limit of ${limit.toLocaleString('en-US')} rows viewed on your plan. Narrow your search, or try again tomorrow.`;
export const dailyTruncatedMessage = (limit: number) =>
  `Showing only the rows left in today's limit of ${limit.toLocaleString('en-US')} on your plan. Narrow your search, or try again tomorrow.`;

/** Rows this account has seen today, or null if it cannot be read. */
export async function rowsUsedToday(clerkId: string): Promise<number | null> {
  try {
    const r = await pool.query(
      `SELECT COALESCE(SUM(s.rows_returned), 0)::int AS n FROM users u LEFT JOIN user_usage_searches s ON s.user_id = u.id AND s.date = CURRENT_DATE WHERE u.clerk_id = $1`,
      [clerkId]);
    return r.rowCount ? Number(r.rows[0].n) : null;
  } catch (e: any) { console.error('[dailyRowCap] could not read rows used today:', e.message); return null; }
}

/** Adds rows to today's count. Never throws. */
export async function addRowsToday(clerkId: string, n: number): Promise<void> {
  if (!(n > 0)) return;
  try {
    await pool.query(
      `INSERT INTO user_usage_searches (user_id, date, count, rows_returned)
       SELECT id, CURRENT_DATE, 0, $2 FROM users WHERE clerk_id = $1
       ON CONFLICT (user_id, date) DO UPDATE SET rows_returned = user_usage_searches.rows_returned + $2`,
      [clerkId, n]);
  } catch (e: any) { console.error('[dailyRowCap] could not count rows:', e.message); }
}

/** Decide what a search may return. asked = the number of rows the request wants. Pure, so it can be tested without a database. */
export function applyRowCap(cap: number | null, used: number | null, asked: number): { blocked: boolean; rowLimit: number; truncated: boolean } {
  if (cap === null || used === null) return { blocked: false, rowLimit: asked, truncated: false };
  const remaining = Math.max(0, cap - used);
  if (remaining <= 0) return { blocked: true, rowLimit: 0, truncated: false };
  return { blocked: false, rowLimit: Math.min(asked, remaining), truncated: remaining < asked };
}
