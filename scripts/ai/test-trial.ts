// 7-day free trial rules: pure logic only (no Stripe, no database).
//   npx tsx scripts/ai/test-trial.ts
import * as T from '../../lib/trial';
import { dailyRowLimitFor } from '../../lib/dailyRowCap';

const results: string[] = [];
const check = (name: string, ok: boolean, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);

// A tiny fake of the parts of Stripe that isTrialEligible uses.
const fakeStripe = (customersByEmail: Record<string, string[]>, subsByCustomer: Record<string, number>) => ({
  customers: { list: async ({ email }: any) => ({ data: (customersByEmail[email] || []).map((id) => ({ id })) }) },
  subscriptions: { list: async ({ customer }: any) => ({ data: Array.from({ length: subsByCustomer[customer] || 0 }, () => ({})) }) },
}) as any;

(async () => {
  // plans and intervals
  check('trial allowed for Scout and Pro monthly', T.trialAllowedFor('scout', 'month') && T.trialAllowedFor('pro', 'month'), '');
  check('trial refused for Statewide and for annual', !T.trialAllowedFor('statewide', 'month') && !T.trialAllowedFor('scout', 'year') && !T.trialAllowedFor('pro', 'year'), '');
  check('trial is 7 days', T.TRIAL_DAYS === 7, '');

  // flag is off unless exactly "true"
  delete process.env.FREE_TRIAL_ENABLED;
  check('flag off by default', T.trialEnabled() === false, '');
  process.env.FREE_TRIAL_ENABLED = 'yes';
  check('flag off for any value except true', T.trialEnabled() === false, '');
  process.env.FREE_TRIAL_ENABLED = 'true';
  check('flag on only when true', T.trialEnabled() === true, '');
  delete process.env.FREE_TRIAL_ENABLED;

  // consent wording shows the real price, date and cancel rule
  const d = new Date('2026-12-15T15:00:00Z');
  const scout = T.consentText('scout', d, 0, 39);
  check('consent mentions the plan, date, price and cancelling', scout.includes('subscribing to Scout today') && scout.includes('first 7 days are free') && scout.includes('December 15, 2026') && scout.includes('$79/month') && /cancel/i.test(scout), scout);
  const pro2 = T.consentText('pro', d, 2, 39);
  check('consent price includes add-on counties (Pro $199 + 2 x $39 = $277)', pro2.includes('$277/month'), pro2);
  check('consent text fits in Stripe metadata (500 chars)', pro2.length <= 500, String(pro2.length));
  check('addDays adds whole days', T.addDays(new Date('2026-12-08T12:00:00Z'), 7).toISOString().startsWith('2026-12-15'), '');

  // trial limits
  check('only status trialing counts as a trial', T.isTrialing('trialing') && !T.isTrialing('active') && !T.isTrialing(null) && !T.isTrialing(undefined), '');
  check('trial export cap is 100 rows', T.TRIAL_EXPORT_CAP === 100, '');
  check('trial daily row cap is 1,000 (below Scout 5,000)', dailyRowLimitFor('scout', false, true) === 1000 && dailyRowLimitFor('pro', false, true) === 1000, '');
  check('paid accounts keep their normal daily cap', dailyRowLimitFor('scout', false, false) === 5000 && dailyRowLimitFor('pro', false) === 25000, '');
  check('admins and enterprise stay uncapped during a trial', dailyRowLimitFor('scout', true, true) === null && dailyRowLimitFor('enterprise', false, true) === null, '');

  // one trial per person
  check('new customer with no history is eligible', (await T.isTrialEligible(fakeStripe({}, {}), 'new@example.com', null)) === true, '');
  check('existing customer who ever had a subscription is not eligible', (await T.isTrialEligible(fakeStripe({}, { cus_1: 1 }), 'a@example.com', 'cus_1')) === false, '');
  check('same email under another Stripe customer is not eligible', (await T.isTrialEligible(fakeStripe({ 'a@example.com': ['cus_9'] }, { cus_9: 1 }), 'a@example.com', null)) === false, '');
  check('customer with no subscriptions yet is still eligible', (await T.isTrialEligible(fakeStripe({ 'a@example.com': ['cus_2'] }, {}), 'a@example.com', 'cus_2')) === true, '');

  console.log(results.join('\n'));
  const f = results.filter((x) => x.startsWith('FAIL')).length;
  console.log(`\n${results.length - f} passed, ${f} failed`);
  process.exit(f ? 1 : 0);
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
