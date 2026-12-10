// Founding offer through the REAL checkout and change-plan handlers against Stripe TEST mode and the dev DB (throwaway account).
//   npx tsx --require ./scripts/ai/clerk-stub-user.cjs scripts/ai/test-founding-checkout.ts
// Needs the test coupon FOUNDING40 with the founding terms (node scripts/stripe/setup-products.js, test mode).
import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.join(__dirname, '..', '..', '.env.local'), quiet: true } as any);

const results: string[] = [];
const check = (name: string, ok: boolean, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + detail}`);

(async () => {
  if (!String(process.env.STRIPE_SECRET_KEY).startsWith('sk_test')) { console.log('refusing: not a Stripe test key'); process.exit(1); }
  const { default: pool } = await import('../../lib/db');
  const { stripe } = await import('../../lib/stripe');
  const { FOUNDING } = await import('../../lib/plans');
  const tag = Date.now().toString(36);
  const made: { customers: string[]; subs: string[]; userIds: number[] } = { customers: [], subs: [], userIds: [] };
  const sid = (url: string) => String(url).split('/pay/')[1]?.split('#')[0] || '';

  try {
    await stripe.coupons.retrieve(FOUNDING.couponId); // throws if the test coupon is missing
    const email = `foundtest+${tag}@example.com`, clerkId = `foundtest_${tag}`;
    made.userIds.push((await pool.query("insert into users (clerk_id, email, subscription_tier, subscription_status, role) values ($1,$2,'free',null,'user') returning id", [clerkId, email])).rows[0].id);
    process.env.TEST_CLERK_ID = clerkId; process.env.TEST_EMAIL = email; process.env.FREE_TRIAL_ENABLED = 'true';
    const checkout = await import('../../app/api/checkout/route');
    const post = async (route: any, url: string, body: any) => { const r = await route.POST(new Request(url, { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, json: await r.json() }; };
    const session = async (body: any) => { const r = await post(checkout, 'http://localhost:3456/api/checkout', body); return { r, s: r.status === 200 ? await stripe.checkout.sessions.retrieve(sid(r.json.url)) : null }; };
    const note = (s: any) => String(s?.custom_text?.submit?.message || '');

    let x = await session({ plan: 'scout', interval: 'month' });
    check('monthly Scout: promotion-code box shown', x.s?.allow_promotion_codes === true, String(x.s?.allow_promotion_codes));
    check('monthly Scout: founding terms shown next to the button', /FOUNDING40/.test(note(x.s)) && /\$47\.40\/month for 6 months, then goes to the regular \$79\/month/.test(note(x.s)), note(x.s).slice(0, 80));
    x = await session({ plan: 'pro', interval: 'month' });
    check('monthly Pro: code box shown, Pro prices in the terms', x.s?.allow_promotion_codes === true && /\$119\.40\/month for 6 months, then goes to the regular \$199\/month/.test(note(x.s)));
    x = await session({ plan: 'scout', interval: 'year' });
    check('annual Scout: NO promotion-code box', x.s?.allow_promotion_codes === false, String(x.s?.allow_promotion_codes));
    check('annual Scout: no founding terms', !/FOUNDING40/.test(note(x.s)), note(x.s).slice(0, 80));
    x = await session({ plan: 'statewide', interval: 'month' });
    check('monthly Statewide: NO promotion-code box and no founding terms', x.s?.allow_promotion_codes === false && !/FOUNDING40/.test(note(x.s)));
    x = await session({ plan: 'pro', interval: 'year' });
    check('annual Pro: NO promotion-code box', x.s?.allow_promotion_codes === false);
    x = await session({ plan: 'scout', interval: 'month', trial: true, trialConsent: true });
    check('trial checkout: code box, trial agreement AND founding terms together', x.s?.allow_promotion_codes === true && /first 7 days are free/.test(note(x.s)) && /FOUNDING40/.test(note(x.s)) && note(x.s).length <= 1200, `len ${note(x.s).length}`);

    // change-plan: founding member vs ordinary member
    const change = await import('../../app/api/billing/change-plan/route');
    const price = (await stripe.prices.list({ lookup_keys: ['scout_monthly'], active: true, limit: 1 })).data[0];
    const makeSub = async (label: string, withCoupon: boolean) => {
      const cust = await stripe.customers.create({ email: `foundtest+${label}${tag}@example.com` }); made.customers.push(cust.id);
      const pm = await stripe.paymentMethods.attach('pm_card_visa', { customer: cust.id });
      await stripe.customers.update(cust.id, { invoice_settings: { default_payment_method: pm.id } });
      const sub = await stripe.subscriptions.create({ customer: cust.id, items: [{ price: price.id }], ...(withCoupon ? { discounts: [{ coupon: FOUNDING.couponId }] } : {}) }); made.subs.push(sub.id);
      const cid = `foundtest_${label}_${tag}`;
      made.userIds.push((await pool.query("insert into users (clerk_id, email, subscription_tier, subscription_status, role, stripe_customer_id, stripe_subscription_id) values ($1,$2,'scout','active','user',$3,$4) returning id", [cid, `foundtest+${label}${tag}@example.com`, cust.id, sub.id])).rows[0].id);
      return cid;
    };
    const url = 'http://localhost:3456/api/billing/change-plan';

    process.env.TEST_CLERK_ID = await makeSub('f1', true);
    let c = await post(change, url, { plan: 'scout', interval: 'year' });
    check('founding member -> annual Scout: refused (409 founding_plan_locked)', c.status === 409 && c.json.code === 'founding_plan_locked', JSON.stringify(c.json).slice(0, 120));
    c = await post(change, url, { plan: 'statewide', interval: 'month' });
    check('founding member -> Statewide: refused', c.status === 409 && c.json.code === 'founding_plan_locked', JSON.stringify(c.json).slice(0, 120));
    check('the refusal explains why and how to get help', /monthly Scout and Pro/.test(c.json.error || '') && /support@landoracle\.ai/.test(c.json.error || ''));
    c = await post(change, url, { plan: 'pro', interval: 'month' });
    check('founding member -> monthly Pro: allowed', c.status === 200 && c.json.success === true, JSON.stringify(c.json).slice(0, 120));
    const kept = await stripe.subscriptions.retrieve(made.subs[0], { expand: ['discounts'] });
    const { hasFoundingDiscount } = await import('../../lib/founding');
    check('...and the founding discount is still on that subscription', hasFoundingDiscount(kept as any), '');

    process.env.TEST_CLERK_ID = await makeSub('n1', false);
    c = await post(change, url, { plan: 'scout', interval: 'year' });
    check('ordinary member (no coupon) -> annual: still allowed', c.status === 200 && c.json.success === true, JSON.stringify(c.json).slice(0, 120));
  } catch (e: any) {
    results.push('FAIL  test crashed: ' + (e?.message || e));
  } finally {
    for (const s of made.subs) await stripe.subscriptions.cancel(s).catch(() => {});
    for (const c of made.customers) await stripe.customers.del(c).catch(() => {});
    for (const id of made.userIds) await pool.query('delete from users where id = $1', [id]).catch(() => {});
    console.log(results.join('\n'));
    const fails = results.filter((l) => l.startsWith('FAIL')).length;
    console.log(`\n${results.length - fails} passed, ${fails} failed (test subscriptions, customers and accounts cleaned up)`);
    await pool.end().catch(() => {});
    process.exit(fails ? 1 : 0);
  }
})();
