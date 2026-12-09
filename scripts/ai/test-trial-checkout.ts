// Free trial through the REAL checkout handler against Stripe TEST mode and the dev DB, with a throwaway account.
//   phase "start":  npx tsx --require ./scripts/ai/clerk-stub-user.cjs scripts/ai/test-trial-checkout.ts start   (prints a Stripe test checkout URL)
//   phase "finish": npx tsx --require ./scripts/ai/clerk-stub-user.cjs scripts/ai/test-trial-checkout.ts finish  (checks the subscription, cleans everything up)
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
dotenv.config({ path: path.join(__dirname, '..', '..', '.env.local'), quiet: true } as any);

const STATE = path.join(process.env.TEMP || '.', 'trial-checkout-state.json');
const results: string[] = [];
const check = (name: string, ok: boolean, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);
const call = async (route: any, body: any) => {
  const res = await route.POST(new Request('http://localhost:3456/api/checkout', { method: 'POST', body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() };
};

(async () => {
  if (!String(process.env.STRIPE_SECRET_KEY).startsWith('sk_test')) { console.log('refusing: not a Stripe test key'); process.exit(1); }
  const { default: pool } = await import('../../lib/db');
  const { stripe } = await import('../../lib/stripe');
  const phase = process.argv[2];

  if (phase === 'start') {
    const tag = Date.now().toString(36);
    const email = `trialtest+${tag}@example.com`;
    const clerkId = `trialtest_${tag}`;
    const uid = (await pool.query("insert into users (clerk_id, email, subscription_tier, subscription_status, role) values ($1,$2,'free',null,'user') returning id", [clerkId, email])).rows[0].id;
    process.env.TEST_CLERK_ID = clerkId; process.env.TEST_EMAIL = email;
    const route = await import('../../app/api/checkout/route');

    process.env.FREE_TRIAL_ENABLED = 'false';
    let r = await call(route, { plan: 'scout', interval: 'month', trial: true, trialConsent: true });
    check('flag off: trial request is refused', r.status === 400 && r.json.code === 'trial_unavailable', JSON.stringify(r.json));

    process.env.FREE_TRIAL_ENABLED = 'true';
    r = await call(route, { plan: 'statewide', interval: 'month', trial: true, trialConsent: true });
    check('Statewide trial is refused', r.status === 400 && r.json.code === 'trial_unavailable', JSON.stringify(r.json));
    r = await call(route, { plan: 'scout', interval: 'year', trial: true, trialConsent: true });
    check('annual trial is refused', r.status === 400 && r.json.code === 'trial_unavailable', JSON.stringify(r.json));
    r = await call(route, { plan: 'scout', interval: 'month', trial: true, trialConsent: false });
    check('no consent tick: refused', r.status === 400 && r.json.code === 'consent_required', JSON.stringify(r.json));

    r = await call(route, { plan: 'scout', interval: 'month', trial: true, trialConsent: true });
    check('eligible account gets a checkout URL', r.status === 200 && String(r.json.url).includes('checkout.stripe.com'), JSON.stringify(r.json).slice(0, 120));
    const sid = String(r.json.url).split('/pay/')[1]?.split('#')[0] || '';
    const session = await stripe.checkout.sessions.retrieve(sid);
    check('card is always collected', (session as any).payment_method_collection === 'always', String((session as any).payment_method_collection));
    check('consent wording is shown next to the button', /subscribing to Scout today.*first 7 days are free/.test((session as any).custom_text?.submit?.message || ''), '');
    check('consent wording, version and time are stored on the session', session.metadata?.trial === '1' && session.metadata?.trialConsentVersion === 'trial-v1' && !!session.metadata?.trialConsentAt && /charged \$79\/month/.test(session.metadata?.trialConsentText || ''), JSON.stringify(session.metadata).slice(0, 200));

    // a plain (non-trial) checkout is unchanged
    r = await call(route, { plan: 'scout', interval: 'month' });
    check('normal checkout still works without a trial', r.status === 200 && String(r.json.url).includes('checkout.stripe.com'), '');
    const plain = await stripe.checkout.sessions.retrieve(String(r.json.url).split('/pay/')[1].split('#')[0]);
    check('normal checkout has no trial metadata', !plain.metadata?.trial, JSON.stringify(plain.metadata));

    fs.writeFileSync(STATE, JSON.stringify({ uid, clerkId, email, sid, url: session.url }));
    console.log(results.join('\n'));
    console.log('\nOPEN THIS STRIPE TEST URL AND PAY WITH 4242 4242 4242 4242:\n' + session.url);
  } else {
    const st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
    const session = await stripe.checkout.sessions.retrieve(st.sid, { expand: ['subscription'] });
    const sub: any = session.subscription;
    check('checkout completed', session.status === 'complete', String(session.status));
    check('subscription is in trial', sub?.status === 'trialing', String(sub?.status));
    const days = sub?.trial_end ? Math.round((sub.trial_end - sub.trial_start) / 86400) : -1;
    check('trial lasts 7 days', days === 7, String(days));
    check('no money was taken today', session.amount_total === 0, String(session.amount_total));
    check('if no card, the trial would cancel (not charge)', sub?.trial_settings?.end_behavior?.missing_payment_method === 'cancel', JSON.stringify(sub?.trial_settings));
    // a second trial for the same customer or email is refused
    const route = await import('../../app/api/checkout/route');
    process.env.TEST_CLERK_ID = st.clerkId; process.env.TEST_EMAIL = st.email; process.env.FREE_TRIAL_ENABLED = 'true';
    const r = await call(route, { plan: 'scout', interval: 'month', trial: true, trialConsent: true });
    check('second trial attempt is refused (already_subscribed or trial_used)', r.status === 409, JSON.stringify(r.json));
    // cleanup: cancel in Stripe, delete the customer, delete the throwaway user
    if (sub?.id) await stripe.subscriptions.cancel(sub.id);
    const cust = typeof session.customer === 'string' ? session.customer : (session.customer as any)?.id;
    if (cust) await stripe.customers.del(cust);
    await pool.query('delete from users where id = $1', [st.uid]);
    console.log(results.join('\n'));
    console.log('cleaned up test subscription, customer and account');
  }
  const f = results.filter((x) => x.startsWith('FAIL')).length;
  console.log(`\n${results.length - f} passed, ${f} failed`);
  await pool.end();
  process.exit(f ? 1 : 0);
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
