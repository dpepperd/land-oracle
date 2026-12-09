import type Stripe from 'stripe';
import { PLANS } from './plans';
import { parseSubscription } from './billing';
import { formatChargeDate } from './trial';

/**
 * "Your free week ends on X" email. Stripe fires customer.subscription.trial_will_end 3 days before a trial ends.
 * We hand the details to an n8n workflow that sends the email (N8N_TRIAL_REMINDER_WEBHOOK_URL). Best effort:
 * a failure is logged and never fails the Stripe webhook.
 */
export interface ReminderPayload { email: string; planName: string; price: string; chargeDate: string }

/** Decide whether a reminder should go out, and build it. Returns a reason string when it should not. */
export function buildReminder(sub: Stripe.Subscription, email: string | null | undefined, now = new Date()): { payload: ReminderPayload } | { skip: string } {
  if (sub.status !== 'trialing') return { skip: `status_${sub.status}` };
  if (sub.cancel_at_period_end || sub.cancel_at) return { skip: 'already_cancelling' };
  if (!sub.trial_end) return { skip: 'no_trial_end' };
  const end = new Date(sub.trial_end * 1000);
  if (end <= now) return { skip: 'trial_already_ended' };
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { skip: 'no_email' };
  const { plan } = parseSubscription(sub);
  if (!plan) return { skip: 'unknown_plan' };
  let cents = 0;
  for (const item of sub.items?.data ?? []) cents += (item.price?.unit_amount ?? 0) * (item.quantity ?? 1);
  const price = cents > 0 ? (cents / 100).toFixed(2).replace(/\.00$/, '') : String(PLANS[plan].monthly);
  return { payload: { email, planName: PLANS[plan].name, price, chargeDate: formatChargeDate(end) } };
}

export async function sendReminder(payload: ReminderPayload): Promise<{ sent: boolean; reason?: string }> {
  const url = process.env.N8N_TRIAL_REMINDER_WEBHOOK_URL;
  if (!url) return { sent: false, reason: 'not_configured' };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
    return res.ok ? { sent: true } : { sent: false, reason: `http_${res.status}` };
  } catch (e: any) {
    return { sent: false, reason: e?.name === 'TimeoutError' ? 'timeout' : 'network' };
  }
}
