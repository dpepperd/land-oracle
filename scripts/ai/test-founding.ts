// Pure tests for the founding offer (40% off the first 6 paid months, first 40 subscribers): prices, wording, limits. Usage:
//   npx tsx scripts/ai/test-founding.ts
import { FOUNDING, PLANS, couponMatchesOffer, foundingAnnual, foundingMonthly, foundingTerms } from '../../lib/plans';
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
t('annual founding prices are $474, $1194, $2694', () => assert.deepStrictEqual([foundingAnnual('scout'), foundingAnnual('pro'), foundingAnnual('statewide')], [474, 1194, 2694]));
t('Statewide founding price is $269.40', () => assert.strictEqual(foundingMonthly('statewide'), 269.4));
t('terms state monthly AND annual prices, the regular prices and the 40 spots', () => { const s = foundingTerms(); for (const x of ['$47.40', '$119.40', '$269.40', '$474', '$1194', '$2694', '$79', '$199', '$449', '6 months', 'first year', 'Only 40 founding spots']) assert.ok(s.includes(x), `missing ${x}: ${s}`); });
t('terms say the discount starts with the first payment, after the free trial', () => assert.ok(foundingTerms().includes('starts with your first payment (after the 7-day free trial')));
t('terms say plainly that it goes to the regular price afterwards', () => { const s = foundingTerms(); assert.ok(s.includes('then the regular price') && s.includes('then the regular') && s.includes('at renewal'), s); });
t('terms never say "for life" or "forever"', () => assert.ok(!/for life|forever|as long as/i.test(foundingTerms())));
t('chatbot facts use the new terms and no longer say "for life"', () => { assert.ok(FACTS.includes(foundingTerms())); assert.ok(!/40% off for life/.test(FACTS)); assert.ok(/NOT "for life"/.test(FACTS)); });
t('chatbot is told the discount is temporary and works on every plan', () => { assert.ok(/Always say the discount is temporary and then the regular price applies/.test(FACTS)); assert.ok(/works on every plan, including Statewide/.test(FACTS)); assert.ok(!/does not apply to annual plans or Statewide/.test(FACTS)); });
t('chatbot system prompt carries the founding terms', () => assert.ok(SYSTEM_PROMPT.includes('$47.40')));
t('chatbot fallback answers with the new terms', () => { const a = fallbackAnswer('is there a discount code?'); assert.ok(a.includes('FOUNDING40') && a.includes('$119.40') && !/for life/i.test(a)); });
t('checkout text (trial consent + founding note) stays under Stripe\'s 1200-character limit', () => {
  const consent = consentText('pro', addDays(new Date('2026-12-10'), 7), 3, 39);
  const note = `If you use code ${FOUNDING.code}: ${foundingTerms()}`;
  const msg = [consent, note].join('\n\n');
  assert.ok(msg.length <= 1200, `length ${msg.length}`);
});
t('hasFoundingDiscount: older Stripe shape (discount.coupon object)', () => assert.ok(hasFoundingDiscount({ discounts: [{ coupon: { id: FOUNDING.couponId } }] })));
t('hasFoundingDiscount: newer shape (discount.source.coupon)', () => assert.ok(hasFoundingDiscount({ discounts: [{ source: { type: 'coupon', coupon: FOUNDING.couponId } }] })));
t('hasFoundingDiscount: legacy single "discount" field', () => assert.ok(hasFoundingDiscount({ discount: { coupon: { id: FOUNDING.couponId } } })));
t('hasFoundingDiscount: other coupons, bare ids, empty and null are not founding', () => { assert.ok(!hasFoundingDiscount({ discounts: [{ coupon: { id: 'SOMETHING-ELSE' } }] })); assert.ok(!hasFoundingDiscount({ discounts: ['di_123'] })); assert.ok(!hasFoundingDiscount({ discounts: [] })); assert.ok(!hasFoundingDiscount(null)); assert.ok(!hasFoundingDiscount({})); });
t('hasFoundingDiscount: a similarly named coupon is not founding', () => assert.ok(!hasFoundingDiscount({ discounts: [{ coupon: { id: 'FOUNDING40-6MO' } }] }) && !hasFoundingDiscount({ discounts: [{ coupon: { id: 'founding' } }] })));
t('regular prices are unchanged', () => assert.deepStrictEqual([PLANS.scout.monthly, PLANS.pro.monthly, PLANS.statewide.monthly], [79, 199, 449]));

console.log(out.join('\n'));
const fails = out.filter((l) => l.startsWith('FAIL')).length;
console.log(`\n${out.length - fails} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
