import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth, currentUser } from '@clerk/nextjs/server';
import { stripe } from '@/lib/stripe';
import pool from '@/lib/db';
import { ADDON, FOUNDING, PLANS, foundingTerms, lookupKey, maxAddonCounties } from '@/lib/plans';
import { getFoundingStatus } from '@/lib/founding';
import { CONSENT_VERSION, TRIAL_DAYS, addDays, consentText, isTrialEligible, trialAllowedFor, trialEnabled } from '@/lib/trial';

export const runtime = 'nodejs';

const bodySchema = z.object({
  plan: z.enum(['scout', 'pro', 'statewide']),
  interval: z.enum(['month', 'year']),
  addonCounties: z.number().int().min(0).max(66).default(0),
  trial: z.boolean().default(false),          // ask for the 7-day free trial (only honoured when FREE_TRIAL_ENABLED=true)
  trialConsent: z.boolean().default(false),   // the person ticked the box agreeing the trial becomes a paid subscription
});

export async function POST(req: Request) {
  const { userId } = await auth();
  const user = await currentUser();
  if (!userId || !user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body;
  try { body = bodySchema.parse(await req.json()); } catch { return NextResponse.json({ error: 'Invalid request' }, { status: 400 }); }
  const { plan, interval } = body;
  const addon = PLANS[plan].addonAllowed ? Math.min(body.addonCounties, maxAddonCounties(plan)) : 0;     // add-ons: scout and pro only, never more than Florida has

  // Resolve prices by lookup_key (never hardcoded price ids).
  const keys = [lookupKey(plan, interval), ...(addon > 0 ? [lookupKey('addon_county', interval)] : [])];
  const prices = await stripe.prices.list({ lookup_keys: keys, active: true, limit: 10 });
  const byKey = new Map(prices.data.map((p) => [p.lookup_key, p]));
  if (keys.some((k) => !byKey.has(k))) {
    console.error('[checkout] missing Stripe prices for lookup_keys', keys.filter((k) => !byKey.has(k)));
    return NextResponse.json({ error: 'Billing is not configured yet.' }, { status: 503 });
  }

  const db = await pool.connect();
  try {
    const row = (await db.query('SELECT id, stripe_customer_id, stripe_subscription_id, subscription_status FROM users WHERE clerk_id = $1', [userId])).rows[0];
    if (!row) return NextResponse.json({ error: 'Account is still being set up. Please retry in a moment.' }, { status: 409 });
    if (row.stripe_subscription_id && ['active', 'trialing', 'past_due'].includes(row.subscription_status)) {
      // Plan changes go through /api/billing/change-plan (or the portal); never create a second subscription.
      return NextResponse.json({ error: 'You already have a subscription. Use Manage Billing to change plans.', code: 'already_subscribed' }, { status: 409 });
    }

    const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
    const email = user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress || user.emailAddresses[0]?.emailAddress;
    // Free trial: server decides. Flag on, Scout or Pro monthly, consent ticked, and never trialled before (by customer or email).
    let trial = false;
    let consent = '';
    const consentAt = new Date();
    if (body.trial) {
      if (!trialEnabled() || !trialAllowedFor(plan, interval)) return NextResponse.json({ error: 'The free trial is not available for this plan.', code: 'trial_unavailable' }, { status: 400 });
      if (!body.trialConsent) return NextResponse.json({ error: 'Please tick the box to agree to the trial terms.', code: 'consent_required' }, { status: 400 });
      if (!(await isTrialEligible(stripe, email, row.stripe_customer_id))) return NextResponse.json({ error: 'You have already used a free trial. Choose a plan to subscribe.', code: 'trial_used' }, { status: 409 });
      trial = true;
      consent = consentText(plan, addDays(consentAt, TRIAL_DAYS), addon, ADDON.monthly);
    }
    // Text next to the pay button: the trial agreement (if any), then the founding-offer terms while spots remain.
    const founding = await getFoundingStatus();
    const foundingNote = founding.available ? `If you use code ${FOUNDING.code}: ${foundingTerms()}` : '';
    const submitMessage = [trial ? consent : '', foundingNote].filter(Boolean).join('\n\n');
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [
        { price: byKey.get(keys[0])!.id, quantity: 1 },
        ...(addon > 0 ? [{ price: byKey.get(keys[1])!.id, quantity: addon }] : []),
      ],
      allow_promotion_codes: true,
      ...(row.stripe_customer_id ? { customer: row.stripe_customer_id } : { customer_email: email }),
      client_reference_id: userId,
      success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pricing`,
      metadata: { userId, plan, interval, addonCounties: String(addon), ...(trial ? { trial: '1', trialConsentVersion: CONSENT_VERSION, trialConsentAt: consentAt.toISOString(), trialConsentText: consent } : {}) },
      subscription_data: {
        metadata: { userId, plan, interval, addonCounties: String(addon), ...(trial ? { trial: '1' } : {}) },
        ...(trial ? { trial_period_days: TRIAL_DAYS, trial_settings: { end_behavior: { missing_payment_method: 'cancel' as const } } } : {}),
      },
      ...(trial ? { payment_method_collection: 'always' as const } : {}),
      // Stripe shows the legal entity (Fortune Oracle Media), so say plainly that it is the company behind Land Oracle.
      custom_text: {
        after_submit: { message: 'Land Oracle is a product of Fortune Oracle Media LLC. Fortune Oracle Media LLC is the seller you see on this page, and it may appear on your card statement.' },
        ...(submitMessage ? { submit: { message: submitMessage } } : {}),
      },
    });
    return NextResponse.json({ url: session.url });
  } catch (error: any) {
    console.error('[checkout] error', error?.message);
    return NextResponse.json({ error: 'Could not start checkout.' }, { status: 500 });
  } finally {
    db.release();
  }
}
