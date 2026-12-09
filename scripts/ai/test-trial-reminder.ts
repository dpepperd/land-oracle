// Trial reminder: when it sends and when it does not, then one real send through n8n to the support inbox.
//   N8N_TRIAL_REMINDER_WEBHOOK_URL=... npx tsx scripts/ai/test-trial-reminder.ts [--send]
import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.join(__dirname, '..', '..', '.env.local'), quiet: true } as any);

const results: string[] = [];
const check = (name: string, ok: boolean, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);

(async () => {
  const { buildReminder, sendReminder } = await import('../../lib/trialReminder');
  const now = new Date('2026-12-10T12:00:00Z');
  const endTs = Math.floor(new Date('2026-12-13T14:00:00Z').getTime() / 1000);
  const mk = (over: any = {}): any => ({
    status: 'trialing', cancel_at_period_end: false, cancel_at: null, trial_end: endTs,
    items: { data: [{ quantity: 1, price: { lookup_key: 'pro_monthly', unit_amount: 19900 } }] }, ...over,
  });

  const ok = buildReminder(mk(), 'agent@example.test', now) as any;
  check('trialing Pro: reminder built', !!ok.payload, JSON.stringify(ok));
  check('plan, price and date are right', ok.payload?.planName === 'Pro' && ok.payload?.price === '199' && ok.payload?.chargeDate === 'December 13, 2026', JSON.stringify(ok.payload));
  const withAddon = buildReminder(mk({ items: { data: [
    { quantity: 1, price: { lookup_key: 'scout_monthly', unit_amount: 7900 } },
    { quantity: 2, price: { lookup_key: 'addon_county_monthly', unit_amount: 3900 } }] } }), 'a@example.test', now) as any;
  check('add-on counties are included in the price', withAddon.payload?.price === '157' && withAddon.payload?.planName === 'Scout', JSON.stringify(withAddon.payload));
  check('already cancelling: no reminder', (buildReminder(mk({ cancel_at_period_end: true }), 'a@example.test', now) as any).skip === 'already_cancelling');
  check('scheduled cancel: no reminder', (buildReminder(mk({ cancel_at: endTs }), 'a@example.test', now) as any).skip === 'already_cancelling');
  check('not trialing (already paying): no reminder', (buildReminder(mk({ status: 'active' }), 'a@example.test', now) as any).skip === 'status_active');
  check('trial already over: no reminder', (buildReminder(mk({ trial_end: Math.floor(now.getTime() / 1000) - 60 }), 'a@example.test', now) as any).skip === 'trial_already_ended');
  check('no email: no reminder', (buildReminder(mk(), null, now) as any).skip === 'no_email');
  check('bad email: no reminder', (buildReminder(mk(), 'not-an-email', now) as any).skip === 'no_email');
  check('unknown price: no reminder', (buildReminder(mk({ items: { data: [{ quantity: 1, price: { lookup_key: 'old_thing', unit_amount: 100 } }] } }), 'a@example.test', now) as any).skip === 'unknown_plan');

  const saved = process.env.N8N_TRIAL_REMINDER_WEBHOOK_URL;
  delete process.env.N8N_TRIAL_REMINDER_WEBHOOK_URL;
  check('no webhook configured: reports not sent, does not throw', (await sendReminder(ok.payload)).reason === 'not_configured');
  process.env.N8N_TRIAL_REMINDER_WEBHOOK_URL = 'http://127.0.0.1:9/none';
  check('unreachable webhook: reports failure, does not throw', (await sendReminder(ok.payload)).sent === false);

  if (process.argv.includes('--send') && saved) {
    process.env.N8N_TRIAL_REMINDER_WEBHOOK_URL = saved;
    const r = await sendReminder({ ...ok.payload, email: 'support@landoracle.ai' });
    check('real send through n8n to support@landoracle.ai', r.sent, JSON.stringify(r));
  }

  console.log(results.join('\n'));
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(failed ? `\n${failed} FAILED` : `\nall ${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
