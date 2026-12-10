// Idempotently creates Land Oracle products, prices (lookup_key per price), coupon FOUNDING40 and its promotion code.
//   node scripts/stripe/setup-products.js            -> TEST mode only (refuses sk_live keys)
//   node scripts/stripe/setup-products.js --live     -> allows a live key (run this yourself)
// Reads STRIPE_SECRET_KEY from the environment (or .env.local). Safe to re-run: existing objects are reused;
// if a price amount changed, a new price is created and the lookup_key is transferred to it (old price stays, inactive for lookup).
const fs = require('fs'), path = require('path');
const envFile = path.join(__dirname, '..', '..', '.env.local');
if (fs.existsSync(envFile)) for (const l of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, ''); }
const Stripe = require('stripe');

const KEY = process.env.STRIPE_SECRET_KEY;
if (!KEY) { console.error('STRIPE_SECRET_KEY is not set.'); process.exit(1); }
const live = KEY.startsWith('sk_live') || KEY.startsWith('rk_live');
if (live && !process.argv.includes('--live')) { console.error('Refusing to run against a LIVE key without --live.'); process.exit(1); }
const stripe = new Stripe(KEY);

// Keep in sync with lib/plans.ts
const PRODUCTS = [
  { plan: 'scout',        name: 'Land Oracle Scout',     desc: '5 Florida counties, 1,000 exports/month', monthly: 7900,  annual: 79000 },
  { plan: 'pro',          name: 'Land Oracle Pro',       desc: '15 Florida counties, unlimited exports, AI assistant', monthly: 19900, annual: 199000 },
  { plan: 'statewide',    name: 'Land Oracle Statewide', desc: 'All 67 Florida counties, unlimited exports, AI assistant', monthly: 44900, annual: 449000 },
  { plan: 'addon_county', name: 'Additional County',     desc: 'Extra county for Scout or Pro (quantity-based add-on)', monthly: 3900,  annual: 39000 },
];
// Founding offer: 40% off the first 6 paid months, first 40 subscribers (keep in sync with FOUNDING in lib/plans.ts).
// The earlier "forever, 20 spots" coupon also had the id FOUNDING40. A coupon's terms cannot be edited, so that one must be deleted
// in the Dashboard first; this script then refuses to carry on if the coupon it finds has the wrong terms.
const COUPON = { id: 'FOUNDING40', percent_off: 40, duration: 'repeating', duration_in_months: 6, max_redemptions: 40, name: 'Founding Member 40% off first 6 months' };

async function ensureProduct(p) {
  for await (const prod of stripe.products.list({ active: true, limit: 100 })) if (prod.metadata && prod.metadata.lo_plan === p.plan) return prod;
  const prod = await stripe.products.create({ name: p.name, description: p.desc, metadata: { lo_plan: p.plan } });
  console.log('  + product', p.plan, prod.id); return prod;
}
async function ensurePrice(product, key, interval, amount) {
  const found = await stripe.prices.list({ lookup_keys: [key], active: true, limit: 1 });
  const ex = found.data[0];
  if (ex && ex.unit_amount === amount && ex.recurring && ex.recurring.interval === interval && ex.product === product.id) { console.log('  = price', key, ex.id); return ex; }
  const price = await stripe.prices.create({
    product: product.id, currency: 'usd', unit_amount: amount, recurring: { interval }, lookup_key: key,
    transfer_lookup_key: !!ex, metadata: { lo_key: key },
  });
  console.log(ex ? '  ~ price (amount/interval changed, lookup_key transferred)' : '  + price', key, price.id, `$${amount / 100}/${interval}`); return price;
}

(async () => {
  console.log(`Stripe ${live ? 'LIVE' : 'TEST'} mode`);
  for (const p of PRODUCTS) {
    console.log(p.plan);
    const product = await ensureProduct(p);
    await ensurePrice(product, `${p.plan}_monthly`, 'month', p.monthly);
    await ensurePrice(product, `${p.plan}_annual`, 'year', p.annual);
  }
  let coupon;
  try { coupon = await stripe.coupons.retrieve(COUPON.id); console.log('= coupon', coupon.id, `${coupon.percent_off}% ${coupon.duration} max ${coupon.max_redemptions} used ${coupon.times_redeemed}`); }
  catch (e) { if (e.code !== 'resource_missing') throw e; coupon = await stripe.coupons.create(COUPON); console.log('+ coupon', coupon.id); }
  const termsOk = coupon.percent_off === COUPON.percent_off && !coupon.amount_off && coupon.duration === COUPON.duration && coupon.duration_in_months === COUPON.duration_in_months && coupon.max_redemptions === COUPON.max_redemptions;
  if (!termsOk) {
    console.log('!! Coupon', coupon.id, 'does NOT have the founding terms (needs 40% off, repeating 6 months, max 40 redemptions); it has', `${coupon.percent_off}% ${coupon.duration} ${coupon.duration_in_months || ''} max ${coupon.max_redemptions}.`);
    console.log('!! A coupon\'s terms cannot be edited. Delete it in the Dashboard (only if nobody has used it), then run this script again.');
    process.exit(2);
  }
  const codes = await stripe.promotionCodes.list({ code: 'FOUNDING40', active: true, limit: 1 });
  const active = codes.data[0];
  const activeCouponId = active && (typeof active.promotion?.coupon === 'string' ? active.promotion.coupon : (active.promotion?.coupon?.id || active.coupon?.id));
  if (active && activeCouponId === COUPON.id) console.log('= promotion code FOUNDING40', active.id, 'active, on', COUPON.id);
  else if (active) {
    console.log('!! The active promotion code FOUNDING40 points to a different coupon:', activeCouponId, '(expected', COUPON.id + ').');
    console.log('!! Deactivate that promotion code in the Stripe Dashboard, then run this script again.');
    process.exitCode = 2;
  } else { const pc = await stripe.promotionCodes.create({ promotion: { type: 'coupon', coupon: COUPON.id }, code: 'FOUNDING40' }); console.log('+ promotion code', pc.code, pc.id, 'on', COUPON.id); }
  console.log('done');
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
