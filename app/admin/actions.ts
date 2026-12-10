'use server';

import { requireAdmin } from '@/lib/auth-guard';
import pool from '@/lib/db';
import { revalidatePath } from 'next/cache';
import { getFoundingStatus } from '@/lib/founding';
import { parseEmails, parseEndDate, applyGrants, expireAllDueGrants, GRANT_PLANS, type GrantPlan, type GrantResult } from '@/lib/grants';

export async function getAdminUsers() {
    await requireAdmin();
    
    const client = await pool.connect();
    try {
        const res = await client.query(`
            SELECT 
                u.id, 
                u.email, 
                u.created_at, 
                u.subscription_tier, 
                u.role, 
                u.beta_access,
                u.trial_ends_at,
                (SELECT COUNT(*) FROM user_usage_searches s WHERE s.user_id = u.id AND s.date = CURRENT_DATE) as searches_today,
                (SELECT COUNT(*) FROM user_county_access c WHERE c.user_id = u.id) as counties_count
            FROM users u
            ORDER BY u.created_at DESC
            LIMIT 100
        `);
        return res.rows;
    } finally {
        client.release();
    }
}

export async function toggleBetaAccess(userId: number, status: boolean) {
    await requireAdmin();

    const client = await pool.connect();
    try {
        await client.query(`
            UPDATE users SET beta_access = $2 WHERE id = $1
        `, [userId, status]);
        revalidatePath('/admin');
        return { success: true };
    } catch (e) {
        console.error('Error toggling beta', e);
        return { success: false, error: 'Database error' };
    } finally {
        client.release();
    }
}

const ALLOWED_TIERS = ['demo', 'scout', 'pro', 'local', 'regional', 'statewide', 'enterprise'] as const;
export type AdminTier = typeof ALLOWED_TIERS[number];

export async function setUserTier(userId: number, tier: AdminTier) {
    await requireAdmin();

    if (!ALLOWED_TIERS.includes(tier)) {
        return { success: false, error: 'Invalid tier' };
    }

    const client = await pool.connect();
    try {
        await client.query(`
            UPDATE users
            SET subscription_tier = $2,
                subscription_status = 'active',
                beta_access = true
            WHERE id = $1
        `, [userId, tier]);
        revalidatePath('/admin');
        return { success: true };
    } catch (e) {
        console.error('Error setting tier', e);
        return { success: false, error: 'Database error' };
    } finally {
        client.release();
    }
}

export interface GrantReport { ok: boolean; error?: string; results?: GrantResult[]; invalid?: string[]; endsOn?: string; plan?: GrantPlan; brokerage?: string }

/** Give a pasted list of agents a plan until an end date. Writes to the database only when called. */
export async function grantBrokerageAccess(input: { emails: string; plan: string; endDate: string; brokerage: string }): Promise<GrantReport> {
    await requireAdmin();
    const plan = input.plan as GrantPlan;
    if (!GRANT_PLANS.includes(plan)) return { ok: false, error: 'Pick Scout or Pro.' };
    const endsAt = parseEndDate(input.endDate);
    if (!endsAt) return { ok: false, error: 'End date must be a future date.' };
    const { emails, invalid } = parseEmails(input.emails);
    if (emails.length === 0) return { ok: false, error: 'No valid emails found.', invalid };
    if (emails.length > 500) return { ok: false, error: 'Max 500 emails at a time.' };
    try {
        const results = await applyGrants(emails, plan, endsAt);
        console.log('[admin grant]', JSON.stringify({ brokerage: input.brokerage.slice(0, 80), plan, endsOn: input.endDate, granted: results.filter(r => r.outcome === 'granted').length, total: results.length }));
        revalidatePath('/admin');
        return { ok: true, results, invalid, endsOn: input.endDate, plan, brokerage: input.brokerage };
    } catch (e) {
        console.error('Error granting access', e);
        return { ok: false, error: 'Database error' };
    }
}

/** Founding spots used / left, read live from the Stripe coupon (admin panel). */
export async function getFoundingSpots(): Promise<{ ok: boolean; used?: number; max?: number; remaining?: number; missing?: boolean; mismatch?: boolean }> {
    await requireAdmin();
    const s = await getFoundingStatus({ fresh: true });
    if (s.mismatch) return { ok: true, mismatch: true };
    if (s.used === null || s.max === null) return { ok: true, missing: true };
    return { ok: true, used: s.used, max: s.max, remaining: s.remaining ?? 0 };
}

export async function expireGrantsNow(): Promise<{ ok: boolean; expired?: number }> {
    await requireAdmin();
    try {
        const expired = await expireAllDueGrants();
        revalidatePath('/admin');
        return { ok: true, expired };
    } catch (e) {
        console.error('Error expiring grants', e);
        return { ok: false };
    }
}
