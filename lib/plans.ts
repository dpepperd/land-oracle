// Single source of truth for plans. Prices here are DISPLAY values for the pricing page; Stripe is billed via lookup_keys
// (scripts/stripe/setup-products.js creates the same amounts). Change both together.
export type PlanId = 'scout' | 'pro' | 'statewide';
export type Interval = 'month' | 'year';

export interface Plan {
  id: PlanId;
  name: string;
  monthly: number;          // USD
  annual: number;           // USD (2 months free)
  counties: number | 'all'; // included counties
  exportsPerMonth: number | 'unlimited';
  ai: boolean;
  addonAllowed: boolean;
}

export const PLANS: Record<PlanId, Plan> = {
  scout:     { id: 'scout',     name: 'Scout',     monthly: 79,  annual: 790,  counties: 5,     exportsPerMonth: 1000,        ai: false, addonAllowed: true },
  pro:       { id: 'pro',       name: 'Pro',       monthly: 199, annual: 1990, counties: 15,    exportsPerMonth: 'unlimited', ai: true,  addonAllowed: true },
  statewide: { id: 'statewide', name: 'Statewide', monthly: 449, annual: 4490, counties: 'all', exportsPerMonth: 'unlimited', ai: true,  addonAllowed: false },
};
export const ADDON = { monthly: 39, annual: 390 };
export const FLORIDA_COUNTY_COUNT = 67;
// Founding offer: 40% off the first 6 paid months, first 40 subscribers. The Stripe coupon is `couponId` (repeating, 6 months,
// max 40 uses); customers type `code`. An earlier "40% off for life, 20 spots" coupon also had the id FOUNDING40 and was deleted in
// Stripe; because a coupon's terms cannot be edited, the site checks the coupon's terms (couponMatchesOffer) before showing the offer.
// The LIVE coupon was created in the Stripe Dashboard with Stripe's own random id (rdmBzspy; ids cannot be edited), while the test-mode
// coupon made by scripts/stripe/setup-products.js has the id FOUNDING40. The customer-facing code is FOUNDING40 in both.
const LIVE_COUPON_ID = 'rdmBzspy';
export const FOUNDING = { code: 'FOUNDING40', couponId: String(process.env.STRIPE_SECRET_KEY || '').startsWith('sk_live') ? LIVE_COUPON_ID : 'FOUNDING40', percentOff: 40, maxRedemptions: 40, months: 6 };

/** True only if a Stripe coupon has exactly the founding terms: 40% off, repeating for 6 months, at most 40 uses. */
export const couponMatchesOffer = (c: { percent_off?: number | null; duration?: string | null; duration_in_months?: number | null; max_redemptions?: number | null; amount_off?: number | null }) =>
  c.percent_off === FOUNDING.percentOff && !c.amount_off && c.duration === 'repeating' && c.duration_in_months === FOUNDING.months && c.max_redemptions === FOUNDING.maxRedemptions;

/** Monthly price during the founding months, e.g. Scout $79 -> 47.40. */
export const foundingMonthly = (plan: PlanId) => Math.round(PLANS[plan].monthly * (100 - FOUNDING.percentOff)) / 100;
const money = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);

/** First-year price of an annual plan with the founding discount, e.g. Scout $790 -> 474. */
export const foundingAnnual = (plan: PlanId) => Math.round(PLANS[plan].annual * (100 - FOUNDING.percentOff)) / 100;

/** The terms in plain words, used on the pricing page, at checkout, in the refund policy and by the chatbot. Works for every plan. */
export const foundingTerms = () =>
  `${FOUNDING.percentOff}% off, then the regular price. ` +
  `Monthly plans: ${FOUNDING.percentOff}% off your first ${FOUNDING.months} months (Scout ${money(foundingMonthly('scout'))}/month, Pro ${money(foundingMonthly('pro'))}/month, Statewide ${money(foundingMonthly('statewide'))}/month), then the regular ${money(PLANS.scout.monthly)}, ${money(PLANS.pro.monthly)} or ${money(PLANS.statewide.monthly)}/month. ` +
  `Annual plans: ${FOUNDING.percentOff}% off your first year (Scout ${money(foundingAnnual('scout'))}, Pro ${money(foundingAnnual('pro'))}, Statewide ${money(foundingAnnual('statewide'))}), then the regular yearly price at renewal. ` +
  `The discount starts with your first payment (after the 7-day free trial, if you take it). ` +
  `Only ${FOUNDING.maxRedemptions} founding spots.`;

/** Stripe price lookup keys, e.g. scout_monthly, addon_county_annual. */
export const lookupKey = (plan: PlanId | 'addon_county', interval: Interval) => `${plan}_${interval === 'month' ? 'monthly' : 'annual'}`;

export const isPlanId = (v: unknown): v is PlanId => v === 'scout' || v === 'pro' || v === 'statewide';

/** Most extra counties that make sense for a plan (Florida has 67 counties in total); 0 for plans without add-ons. */
export function maxAddonCounties(plan: PlanId): number {
  const p = PLANS[plan];
  return p.addonAllowed && typeof p.counties === 'number' ? FLORIDA_COUNTY_COUNT - p.counties : 0;
}

/** Counties a subscriber may select: base + add-ons (statewide: all). */
export function countyAllowance(plan: PlanId, addonQty = 0): number {
  const p = PLANS[plan];
  if (p.counties === 'all') return FLORIDA_COUNTY_COUNT;
  return p.counties + (p.addonAllowed ? Math.max(0, addonQty) : 0);
}

export const annualPerMonth = (annual: number) => Math.round(annual / 12);

/** AI assistant is shown as "Coming soon" until AI_ASSISTANT_ENABLED=true (server-side flag). */
export const aiEnabled = () => process.env.AI_ASSISTANT_ENABLED === 'true';
