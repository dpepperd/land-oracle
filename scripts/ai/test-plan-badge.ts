// Pure tests for lib/planBadge.ts (the plan pill next to the account icon). Usage:
//   npx tsx scripts/ai/test-plan-badge.ts
import { planBadgeFor } from '../../lib/planBadge';
import { GRANT_STATUS } from '../../lib/grants';
import assert from 'node:assert';

const out: string[] = [];
const t = (name: string, fn: () => void) => { try { fn(); out.push(`PASS  ${name}`); } catch (e: any) { out.push(`FAIL  ${name}  ${e.message}`); } };

const now = new Date('2026-12-10T12:00:00Z');
const base = { tier: 'pro', isAdmin: false, subscriptionStatus: 'active' as string | null };

t('grant status matches lib/grants', () => assert.strictEqual(GRANT_STATUS, 'granted'));
t('admin: Admin, admin tone, even if tier says pro', () => { const b = planBadgeFor({ ...base, isAdmin: true }, now); assert.deepStrictEqual([b.text, b.tone], ['Admin', 'admin']); });
t('paid Pro: "Pro", paid tone', () => { const b = planBadgeFor(base, now); assert.deepStrictEqual([b.text, b.tone], ['Pro', 'paid']); });
t('paid Scout: "Scout"', () => assert.strictEqual(planBadgeFor({ ...base, tier: 'scout' }, now).text, 'Scout'));
t('paid Statewide: "Statewide"', () => assert.strictEqual(planBadgeFor({ ...base, tier: 'statewide' }, now).text, 'Statewide'));
t('grant: shows plan and end date', () => { const b = planBadgeFor({ ...base, subscriptionStatus: 'granted', currentPeriodEnd: '2027-01-05T12:00:00Z' }, now); assert.deepStrictEqual([b.text, b.tone], ['Pro · until Jan 5, 2027', 'grant']); });
t('grant with no end date: plan name only', () => assert.strictEqual(planBadgeFor({ ...base, subscriptionStatus: 'granted' }, now).text, 'Pro'));
t('Stripe trial: days left from the trial end', () => { const b = planBadgeFor({ ...base, subscriptionStatus: 'trialing', currentPeriodEnd: '2026-12-15T12:00:00Z' }, now); assert.deepStrictEqual([b.text, b.tone], ['Pro trial · 5 days left', 'trial']); });
t('Stripe trial: 1 day is singular', () => assert.strictEqual(planBadgeFor({ ...base, subscriptionStatus: 'trialing', currentPeriodEnd: '2026-12-11T00:00:00Z' }, now).text, 'Pro trial · 1 day left'));
t('Stripe trial already past end: 0 days, never negative', () => assert.strictEqual(planBadgeFor({ ...base, subscriptionStatus: 'trialing', currentPeriodEnd: '2026-12-01T00:00:00Z' }, now).text, 'Pro trial · 0 days left'));
t('Stripe trial with no end date: "Pro trial"', () => assert.strictEqual(planBadgeFor({ ...base, subscriptionStatus: 'trialing' }, now).text, 'Pro trial'));
t('free: "Free", free tone, links to pricing', () => { const b = planBadgeFor({ tier: 'free', isAdmin: false, subscriptionStatus: null }, now); assert.deepStrictEqual([b.text, b.tone, b.href], ['Free', 'free', '/pricing']); });
t('old-style free trial: days left', () => assert.strictEqual(planBadgeFor({ tier: 'free', isAdmin: false, subscriptionStatus: null, trialActive: true, daysRemaining: 3 }, now).text, 'Trial · 3 days left'));
t('past due: warning', () => { const b = planBadgeFor({ ...base, subscriptionStatus: 'past_due' }, now); assert.deepStrictEqual([b.text, b.tone], ['Pro · payment issue', 'warn']); });
t('cancelled but still active: shows end date', () => { const b = planBadgeFor({ ...base, cancelAtPeriodEnd: true, currentPeriodEnd: '2027-01-20T12:00:00Z' }, now); assert.deepStrictEqual([b.text, b.tone], ['Pro · ends Jan 20, 2027', 'warn']); });
t('cancelled with no end date: plain plan name', () => assert.strictEqual(planBadgeFor({ ...base, cancelAtPeriodEnd: true }, now).text, 'Pro'));
t('garbage end date does not crash or print Invalid Date', () => assert.ok(!/Invalid/.test(planBadgeFor({ ...base, subscriptionStatus: 'granted', currentPeriodEnd: 'nope' }, now).text)));
t('admin links to /admin, everyone else to /pricing', () => { assert.strictEqual(planBadgeFor({ ...base, isAdmin: true }, now).href, '/admin'); assert.strictEqual(planBadgeFor(base, now).href, '/pricing'); });

console.log(out.join('\n'));
const fails = out.filter((l) => l.startsWith('FAIL')).length;
console.log(`\n${out.length - fails} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
