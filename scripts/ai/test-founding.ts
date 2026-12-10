// Pure tests for the founding offer (40% off the first 6 paid months, first 40 subscribers): prices, wording, limits. Usage:
//   npx tsx scripts/ai/test-founding.ts
import { FOUNDING, FOUNDING_PLAN_LOCK_MESSAGE, PLANS, couponMatchesOffer, foundingEligible, foundingMonthly, foundingTerms } from '../../lib/plans';
import { hasFoundingDiscount } from '../../lib/founding';
import { consentText, addDays } from '../../lib/trial';
import { FACTS, SYSTEM_PROMPT, fallbackAnswer } from '../../lib/chat-knowledge';
import assert from 'node:assert';

const out: string[] = [];
const t = (name: string, fn: () => void) => { try { fn(); out.push(`PASS  ${name}`); } catch (e: any) { out.push(`FAIL  ${name}  ${e.message}`); } };

t('offer is 40% for 6 months, 40 spots, code FOUNDING40', () => assert.deepStrictEqual([FOUNDING.percentOff, FOUNDING.months, FOUNDING.maxRedemptions, FOUNDING.code], [40, 6, 40, 'FOUNDING40']));
t('coupon id is FOUNDING40 (same as the customer code)', () => assert.strictEqual(FOUNDING.couponId, 'FOUNDING40'));
const good = { percent_off: 40, duration: 'repeating', duration_in_months: 6, max_redemptions: 40, amount_off: null };
t('coupon with the exact founding terms is accepted', () => assert.ok(couponMatchesOffer(good)));
t('the OLD coupon (40% forever, 20 spots) is rejected', () => assert.ok(!couponMatchesOffer({ percent_off: 40, duration: 'forever', duration_in_months: null, max_redemptions: 20, amount_off: null })));
t('wrong months, percent, cap, or a fixed-amount coupon are rejected', () => {
  assert.ok(!couponMatchesOffer({ ...good, duration_in_months: 12 }));
  assert.ok(!couponMatchesOffer({ ...good, duration_in_months: 3 }));
  assert.ok(!couponMatchesOffer({ ...good, percent_off: 50 }));
  assert.ok(!couponMatchesOffer({ ...good, max_redemptions: 20 }));
  assert.ok(!couponMatchesOffer({ ...good, max_redemptions: null }));
  assert.ok(!couponMatchesOffer({ ...good, duration: 'once' }));
  assert.ok(!couponMatchesOffer({ ...good, percent_off: null, amount_off: 4000 }));
});
t('Scout founding price is $47.40', () => assert.strictEqual(foundingMonthly('scout'), 47.4));
t('Pro founding price is $119.40', () => assert.strictEqual(foundingMonthly('pro'), 119.4));
t('Statewide founding price is $269.40', () => assert.strictEqual(foundingMonthly('statewide'), 269.4));
t('terms state both prices, the regular prices and the 40 spots', () => { const s = foundingTerms(); for (const x of ['$47.40', '$79/month', '$119.40', '$199/month', '6 months', 'Only 40 founding spots', 'monthly Scout or Pro']) assert.ok(s.includes(x), `missing ${x}: ${s}`); });
t('terms say the 6 months start with the first payment, after the free trial', () => assert.ok(/start with your first payment \(after the 7-day free trial/.test(foundingTerms())));
t('terms say plainly that it goes to the regular price after 6 months', () => { const s = foundingTerms(); assert.ok(s.includes('for 6 months, then goes to the regular $79/month') && s.includes('for 6 months, then goes to the regular $199/month'), s); });
t('terms never say "for life" or "forever"', () => assert.ok(!/for life|forever|as long as/i.test(foundingTerms())));
t('chatbot facts use the new terms and no longer say "for life"', () => { assert.ok(FACTS.includes(foundingTerms())); assert.ok(!/40% off for life/.test(FACTS)); assert.ok(/NOT "for life"/.test(FACTS)); });
t('chatbot is told to always state 6 months then regular price, and that annual and Statewide are excluded', () => { assert.ok(/Always say that the discount is for 6 months and then the regular price applies/.test(FACTS)); assert.ok(/does not apply to annual plans or Statewide/.test(FACTS)); });
t('chatbot system prompt carries the founding terms', () => assert.ok(SYSTEM_PROMPT.includes('$47.40')));
t('chatbot fallback answers with the new terms', () => { const a = fallbackAnswer('is there a discount code?'); assert.ok(a.includes('FOUNDING40') && a.includes('$119.40') && !/for life/i.test(a)); });
t('checkout text (trial consent + founding note) stays under Stripe\'s 1200-character limit', () => {
  const consent = consentText('pro', addDays(new Date('2026-12-10'), 7), 3, 39);
  const note = `If you use code ${FOUNDING.code}: ${foundingTerms()}`;
  const msg = [consent, note].join('\n\n');
  assert.ok(msg.length <= 1200, `length ${msg.length}`);
});
t('eligible: monthly Scout and Pro only', () => { assert.ok(foundingEligible('scout', 'month') && foundingEligible('pro', 'month')); });
t('not eligible: annual Scout/Pro and Statewide in any interval', () => { for (const [p, i] of [['scout', 'year'], ['pro', 'year'], ['statewide', 'month'], ['statewide', 'year']] as const) assert.ok(!foundingEligible(p, i), p + i); });
t('hasFoundingDiscount: older Stripe shape (discount.coupon object)', () => assert.ok(hasFoundingDiscount({ discounts: [{ coupon: { id: FOUNDING.couponId } }] })));
t('hasFoundingDiscount: newer shape (discount.source.coupon)', () => assert.ok(hasFoundingDiscount({ discounts: [{ source: { type: 'coupon', coupon: FOUNDING.couponId } }] })));
t('hasFoundingDiscount: legacy single "discount" field', () => assert.ok(hasFoundingDiscount({ discount: { coupon: { id: FOUNDING.couponId } } })));
t('hasFoundingDiscount: other coupons, bare ids, empty and null are not founding', () => { assert.ok(!hasFoundingDiscount({ discounts: [{ coupon: { id: 'SOMETHING-ELSE' } }] })); assert.ok(!hasFoundingDiscount({ discounts: ['di_123'] })); assert.ok(!hasFoundingDiscount({ discounts: [] })); assert.ok(!hasFoundingDiscount(null)); assert.ok(!hasFoundingDiscount({})); });
t('hasFoundingDiscount: a similarly named coupon is not founding', () => assert.ok(!hasFoundingDiscount({ discounts: [{ coupon: { id: 'FOUNDING40-6MO' } }] }) && !hasFoundingDiscount({ discounts: [{ coupon: { id: 'founding' } }] })));
t('plan-lock message explains the rule and how to get help', () => assert.ok(/monthly Scout and Pro/.test(FOUNDING_PLAN_LOCK_MESSAGE) && /support@landoracle.ai/.test(FOUNDING_PLAN_LOCK_MESSAGE)));
t('regular prices are unchanged', () => assert.deepStrictEqual([PLANS.scout.monthly, PLANS.pro.monthly, PLANS.statewide.monthly], [79, 199, 449]));

console.log(out.join('\n'));
const fails = out.filter((l) => l.startsWith('FAIL')).length;
console.log(`\n${out.length - fails} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
