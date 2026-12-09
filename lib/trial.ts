// 7-day free trial for individual realtors (Scout and Pro, monthly billing only).
// OFF unless FREE_TRIAL_ENABLED=true, so this code can be merged without changing what the live site does.
// A trial is a normal Stripe subscription in status 'trialing' (lib/billing.ts already treats that as entitled), card required up front.
import type Stripe from 'stripe';
import { PLANS, type Interval, type PlanId } from './plans';

export const TRIAL_DAYS = 7;
export const TRIAL_EXPORT_CAP = 100;        // CSV rows a trialing account may export (the whole trial, not per day)
export const TRIAL_DAILY_ROW_CAP = 1000;    // rows a trialing account may see through search per day (paid Scout: 5,000)
export const CONSENT_VERSION = 'trial-v1';

export const trialEnabled = () => process.env.FREE_TRIAL_ENABLED === 'true';

/** Only Scout and Pro, only monthly. Statewide and annual plans are never trialled. */
export const trialAllowedFor = (plan: PlanId, interval: Interval) => (plan === 'scout' || plan === 'pro') && interval === 'month';

export const addDays = (from: Date, days: number) => new Date(from.getTime() + days * 86_400_000);

export const formatChargeDate = (d: Date) => d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/New_York' });

/** The exact words the person agrees to. Stored with the checkout session and shown next to the button. */
export function consentText(plan: PlanId, chargeDate: Date, addonCounties = 0, addonMonthly = 0): string {
  const price = PLANS[plan].monthly + addonCounties * addonMonthly;
  const date = formatChargeDate(chargeDate);
  return `I understand this 7-day free trial needs a card on file, and I agree to subscribe to ${PLANS[plan].name} after the 7 days. On ${date} my card will be charged $${price}/month (before any promo code), and every month after that until I cancel. I can cancel any time in my account before ${date} and pay nothing.`;
}

/** Trial accounts get tighter limits so the trial cannot be used to copy data and cancel. */
export const isTrialing = (subscriptionStatus: string | null | undefined) => subscriptionStatus === 'trialing';

/**
 * One trial per person: not eligible if this Stripe customer, or any Stripe customer with the same email, has ever had a subscription.
 * (A different email address, such as a Gmail plus-address, is not caught; a card-fingerprint check is the next step if that is abused.)
 */
export async function isTrialEligible(stripe: Stripe, email: string | undefined, customerId: string | null): Promise<boolean> {
  const ids = new Set<string>();
  if (customerId) ids.add(customerId);
  if (email) {
    const found = await stripe.customers.list({ email, limit: 10 });
    for (const c of found.data) ids.add(c.id);
  }
  for (const id of ids) {
    const subs = await stripe.subscriptions.list({ customer: id, status: 'all', limit: 1 });
    if (subs.data.length > 0) return false;
  }
  return true;
}
