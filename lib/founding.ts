// Founding-offer availability, read from the Stripe coupon and cached for 10 minutes. Hidden on any error, when the coupon does
// not exist yet (so the code can ship before the Stripe setup), or when all spots are taken.
import { stripe } from './stripe';
import { FOUNDING, couponMatchesOffer } from './plans';

export interface FoundingStatus {
  available: boolean; remaining: number | null; used: number | null; max: number | null;
  /** The coupon exists but does not have the founding terms, so it is never shown. */
  mismatch?: boolean;
}
const TTL_OK = 10 * 60_000, TTL_FAIL = 60_000;
const NONE: FoundingStatus = { available: false, remaining: null, used: null, max: null };
let cache: { at: number; ttl: number; v: FoundingStatus } | null = null;

export async function getFoundingStatus(opts: { fresh?: boolean } = {}): Promise<FoundingStatus> {
  if (!opts.fresh && cache && Date.now() - cache.at < cache.ttl) return cache.v;
  let v: FoundingStatus = NONE, ttl = TTL_FAIL;
  if (process.env.STRIPE_SECRET_KEY) {
    try {
      const c = await stripe.coupons.retrieve(FOUNDING.couponId);
      if (!couponMatchesOffer(c)) {
        // Wrong terms (for example the old "forever, 20 spots" coupon): never show the offer, and say so in the logs and admin page.
        console.error('[founding] coupon', FOUNDING.couponId, 'does not have the founding terms (40% off, repeating 6 months, max 40); offer hidden');
        v = { ...NONE, mismatch: true };
        cache = { at: Date.now(), ttl: TTL_OK, v };
        return v;
      }
      const max = c.max_redemptions ?? null;
      const used = c.times_redeemed ?? 0;
      const remaining = max === null ? null : Math.max(0, max - used);
      v = { available: c.valid && (remaining === null || remaining > 0), remaining, used, max };
      ttl = TTL_OK;
    } catch (e: any) {
      if (e?.code === 'resource_missing') ttl = TTL_OK;   // coupon not created yet: hide the banner
      else console.error('[founding] stripe lookup failed:', e?.message);
    }
  }
  cache = { at: Date.now(), ttl, v };
  return v;
}

/** True if the subscription carries the founding coupon. Handles the older (discount.coupon) and newer (discount.source.coupon) Stripe shapes. */
export function hasFoundingDiscount(sub: { discounts?: unknown[]; discount?: unknown } | null | undefined, couponId: string = FOUNDING.couponId): boolean {
  const list: any[] = [...(Array.isArray(sub?.discounts) ? sub!.discounts! : []), ...(sub?.discount ? [sub.discount] : [])];
  return list.some((d) => {
    if (!d || typeof d === 'string') return false;
    const c = d.coupon ?? d.source?.coupon;
    return (typeof c === 'string' ? c : c?.id) === couponId;
  });
}
