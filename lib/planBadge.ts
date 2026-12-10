// What the little plan pill next to the account icon says. Pure: no database, no clock unless passed in.
import { PLANS } from './plans';

const GRANT_STATUS = 'granted'; // same value as lib/grants.ts; not imported so this file stays free of database code

export type BadgeTone = 'admin' | 'paid' | 'trial' | 'grant' | 'warn' | 'free';

export interface PlanBadgeInput {
  tier: string;
  isAdmin: boolean;
  /** Old-style trial (free tier with a trial end date). */
  trialActive?: boolean;
  daysRemaining?: number;
  subscriptionStatus: string | null;
  cancelAtPeriodEnd?: boolean;
  /** Stripe period end, trial end, or grant end date. */
  currentPeriodEnd?: string | Date | null;
}

export interface PlanBadge { text: string; tone: BadgeTone; href: string; title: string }

const planName = (tier: string) => (tier in PLANS ? PLANS[tier as keyof typeof PLANS].name : tier === 'enterprise' ? 'Enterprise' : 'Free');

const shortDate = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });

const validDate = (v: string | Date | null | undefined): Date | null => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

export function planBadgeFor(i: PlanBadgeInput, now: Date = new Date()): PlanBadge {
  if (i.isAdmin) return { text: 'Admin', tone: 'admin', href: '/admin', title: 'Admin account: no plan limits apply' };

  const name = planName(i.tier);
  const end = validDate(i.currentPeriodEnd);

  if (i.subscriptionStatus === GRANT_STATUS) {
    return { text: end ? `${name} · until ${shortDate(end)}` : name, tone: 'grant', href: '/pricing', title: 'Access provided free by your brokerage' };
  }
  if (i.subscriptionStatus === 'trialing') {
    const days = end ? Math.max(0, Math.ceil((end.getTime() - now.getTime()) / 86_400_000)) : null;
    return { text: days === null ? `${name} trial` : `${name} trial · ${days} ${days === 1 ? 'day' : 'days'} left`, tone: 'trial', href: '/pricing', title: 'Free trial' };
  }
  if (i.tier === 'free') {
    if (i.trialActive && typeof i.daysRemaining === 'number') {
      return { text: `Trial · ${i.daysRemaining} ${i.daysRemaining === 1 ? 'day' : 'days'} left`, tone: 'trial', href: '/pricing', title: 'Free trial' };
    }
    return { text: 'Free', tone: 'free', href: '/pricing', title: 'Free plan: see plans to upgrade' };
  }
  if (i.subscriptionStatus === 'past_due' || i.subscriptionStatus === 'unpaid') {
    return { text: `${name} · payment issue`, tone: 'warn', href: '/pricing', title: 'Your last payment did not go through' };
  }
  if (i.cancelAtPeriodEnd && end) {
    return { text: `${name} · ends ${shortDate(end)}`, tone: 'warn', href: '/pricing', title: 'Cancelled: access continues until this date' };
  }
  return { text: name, tone: 'paid', href: '/pricing', title: `${name} plan` };
}
