import type { PoolClient } from 'pg';
import pool from './db';

/**
 * Brokerage grants: an admin gives a list of agents a plan until an end date, no Stripe involved.
 * Stored in existing users columns: subscription_tier = plan, subscription_status = 'granted',
 * current_period_end = end date. No new table.
 */

export const GRANT_STATUS = 'granted';
export type GrantPlan = 'scout' | 'pro';
export const GRANT_PLANS: GrantPlan[] = ['scout', 'pro'];

export type GrantOutcome = 'granted' | 'not_found' | 'skipped_admin' | 'skipped_paying' | 'invalid';
export interface GrantResult { email: string; outcome: GrantOutcome; }

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

/** Pull emails out of pasted text (commas, semicolons, spaces, newlines, "Name <a@b.com>"). Lowercased, de-duplicated. */
export function parseEmails(text: string): { emails: string[]; invalid: string[] } {
  const seen = new Set<string>();
  const invalid: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    const t = raw.replace(/^<|>$/g, '').trim().toLowerCase();
    if (!t) continue;
    if (!EMAIL_RE.test(t)) { if (!invalid.includes(t)) invalid.push(t); continue; }
    seen.add(t);
  }
  return { emails: [...seen], invalid };
}

/** End date must be a real YYYY-MM-DD in the future. Granted through the end of that day (UTC). */
export function parseEndDate(s: string, now = new Date()): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T23:59:59.999Z`);
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return null;
  return d > now ? d : null;
}

export async function applyGrants(emails: string[], plan: GrantPlan, endsAt: Date): Promise<GrantResult[]> {
  if (!GRANT_PLANS.includes(plan)) throw new Error('Invalid plan');
  const results: GrantResult[] = [];
  const client = await pool.connect();
  try {
    for (const raw of emails) {
      const email = raw.trim().toLowerCase();
      const r = await client.query(
        `SELECT id, role, stripe_subscription_id, subscription_status FROM users WHERE lower(email) = $1 ORDER BY id LIMIT 1`, [email]);
      const u = r.rows[0];
      if (!u) { results.push({ email, outcome: 'not_found' }); continue; }
      if (u.role === 'admin') { results.push({ email, outcome: 'skipped_admin' }); continue; }
      if (u.stripe_subscription_id && ['active', 'trialing', 'past_due'].includes(u.subscription_status)) {
        results.push({ email, outcome: 'skipped_paying' }); continue;
      }
      await client.query(
        `UPDATE users SET subscription_tier = $2, subscription_status = $3, current_period_end = $4,
                beta_access = true, needs_county_repick = false, cancel_at_period_end = false
          WHERE id = $1`, [u.id, plan, GRANT_STATUS, endsAt]);
      results.push({ email, outcome: 'granted' });
    }
    return results;
  } finally {
    client.release();
  }
}

/**
 * Drop one account back to free if its grant has ended. Safe to call on every request:
 * it matches only status='granted' with a past end date. Extra county picks are removed
 * and the user is asked to re-pick (free keeps 1).
 */
export async function expireGrantIfDue(client: PoolClient, userId: number): Promise<boolean> {
  const r = await client.query(
    `UPDATE users SET subscription_tier = 'free', subscription_status = 'expired_grant',
            current_period_end = NULL, needs_county_repick = true
      WHERE id = $1 AND subscription_status = $2 AND current_period_end IS NOT NULL AND current_period_end < now()
      RETURNING id`, [userId, GRANT_STATUS]);
  if (r.rowCount === 0) return false;
  await client.query(
    `DELETE FROM user_county_access WHERE user_id = $1 AND id NOT IN (
       SELECT id FROM user_county_access WHERE user_id = $1 ORDER BY created_at NULLS FIRST, id LIMIT 1)`, [userId]);
  return true;
}

/** Sweep every expired grant (admin button). Returns how many accounts dropped to free. */
export async function expireAllDueGrants(): Promise<number> {
  const client = await pool.connect();
  try {
    const due = await client.query(
      `SELECT id FROM users WHERE subscription_status = $1 AND current_period_end IS NOT NULL AND current_period_end < now()`, [GRANT_STATUS]);
    let n = 0;
    for (const row of due.rows) if (await expireGrantIfDue(client, row.id)) n++;
    return n;
  } finally {
    client.release();
  }
}
