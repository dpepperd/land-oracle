import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import pool from '@/lib/db';
import { getEntitlements } from '@/lib/entitlements';
import { planBadgeFor } from '@/lib/planBadge';

// Read-only: what the plan pill in the header shows for the signed-in user.
export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  try {
    const e = await getEntitlements(userId);
    const r = await pool.query('SELECT current_period_end FROM users WHERE clerk_id = $1', [userId]);
    const badge = planBadgeFor({
      tier: e.tier, isAdmin: e.isAdmin, trialActive: e.trialActive, daysRemaining: e.daysRemaining,
      subscriptionStatus: e.subscriptionStatus, cancelAtPeriodEnd: e.cancelAtPeriodEnd,
      currentPeriodEnd: r.rows[0]?.current_period_end ?? null,
    });
    return NextResponse.json(badge);
  } catch (err) {
    console.error('plan badge lookup failed', err);
    return NextResponse.json({ error: 'unavailable' }, { status: 500 });
  }
}
