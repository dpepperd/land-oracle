// Seeds (or removes) a handful of clearly fake wallet accounts on the DEV database so the admin page at /admin/wallets has something to show:
// a healthy wallet, an OPEN dispute (paused), a LOST dispute (paused), a refund we could not fully take back, and a service that needs a person.
// Uses the real code paths (lib/wallet/disputes.ts) with fake Stripe objects: no network, no real money. Dev schema only; never touches app_prod.
//   npx tsx scripts/ai/seed-wallet-demo.ts           (re-creates the demo accounts)
//   npx tsx scripts/ai/seed-wallet-demo.ts remove    (deletes them; wallets, ledger, disputes and incidents go with them)
import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.join(__dirname, '..', '..', '.env.local'), quiet: true } as any);

const PREFIX = 'seed-demo-';
const EMAIL = (n: string) => `${PREFIX}${n}@example.invalid`;

(async () => {
  const { default: pool } = await import('../../lib/db');
  const L = await import('../../lib/wallet/ledger');
  const D = await import('../../lib/wallet/disputes');
  const AD = await import('../../lib/wallet/admin');

  const removed = await pool.query('delete from users where email like $1 returning id', [`${PREFIX}%@example.invalid`]);
  console.log(`removed ${removed.rowCount} existing demo account(s)`);
  if (process.argv[2] === 'remove') { await pool.end(); return; }

  const tag = Date.now().toString(36);
  let k = 0;
  const mk = async (n: string) => (await pool.query("insert into users (clerk_id, email, subscription_tier, subscription_status, role) values ($1,$2,'scout','active','user') returning id", [`seed_demo_${n}_${tag}`, EMAIL(n)])).rows[0].id as number;
  const key = (s: string) => `seed:${tag}:${s}:${++k}`;
  const topup = (c: any, id: number, cents: number, n: string) => L.credit(c, { userId: id, cents, kind: 'topup', ref: `cs_seed_${n}`, idempotencyKey: key('topup'), description: 'Wallet top-up' });
  const spend = (c: any, id: number, cents: number, item: string, desc: string) => L.debit(c, { userId: id, cents, kind: 'charge', item, ref: 'owner demo0001', idempotencyKey: key('spend'), description: desc });
  const rec = (c: any, id: number, cents: number, n: string) => D.recordTopup(c, { userId: id, paymentIntent: `pi_seed_${n}_${tag}`, sessionId: `cs_seed_${n}_${tag}`, amountCents: cents, livemode: false });
  const dispute = (n: string, cents: number, status: string) => ({ id: `dp_seed_${n}_${tag}`, object: 'dispute', charge: `ch_seed_${n}_${tag}`, payment_intent: `pi_seed_${n}_${tag}`, amount: cents, reason: 'fraudulent', status, evidence_details: { due_by: Math.floor(Date.now() / 1000) + 9 * 86400 } }) as any;

  // 1. healthy: $50 top-up, three lookups and one postcard
  const healthy = await mk('healthy');
  await L.inTx(pool, async (c) => {
    await topup(c, healthy, 5000, 'healthy'); await rec(c, healthy, 5000, 'healthy');
    for (let i = 0; i < 3; i++) await spend(c, healthy, 15, 'skip_trace', 'Owner contact lookup');
    await spend(c, healthy, 5, 'skip_trace_dnc', 'Do Not Call check');
    await spend(c, healthy, 115, 'postcard_4x6', '4x6 postcard to Tampa, FL');
  });

  // 2. OPEN dispute, part already spent: takes what is left, shortfall incident, paused
  const open = await mk('dispute-open');
  await L.inTx(pool, async (c) => {
    await topup(c, open, 5000, 'open'); await rec(c, open, 5000, 'open');
    await spend(c, open, 15, 'skip_trace', 'Owner contact lookup'); await spend(c, open, 15, 'skip_trace', 'Owner contact lookup');
    await D.applyDisputeCreated(c, dispute('open', 5000, 'needs_response'));
  });

  // 3. LOST dispute: money stays taken back, wallet stays paused, lost incident
  const lost = await mk('dispute-lost');
  await L.inTx(pool, async (c) => {
    await topup(c, lost, 2000, 'lost'); await rec(c, lost, 2000, 'lost');
    await D.applyDisputeCreated(c, dispute('lost', 2000, 'needs_response'));
    await D.applyDisputeClosed(c, dispute('lost', 2000, 'lost'));
  });

  // 4. a refund we could not fully take back ($3.00 had been spent), not paused
  const refunded = await mk('refund-shortfall');
  await L.inTx(pool, async (c) => {
    await topup(c, refunded, 2000, 'refund'); await rec(c, refunded, 2000, 'refund');
    for (let i = 0; i < 20; i++) await spend(c, refunded, 15, 'skip_trace', 'Owner contact lookup');
    await D.applyChargeRefund(c, { id: `ch_seed_refund_${tag}`, object: 'charge', payment_intent: `pi_seed_refund_${tag}`, amount: 2000, amount_refunded: 2000 } as any);
  });

  // 5. a lookup was delivered but its charge did not complete: the money stays set aside for a person
  const stuck = await mk('stuck-hold');
  await L.inTx(pool, async (c) => {
    await topup(c, stuck, 1000, 'stuck'); await rec(c, stuck, 1000, 'stuck');
    const h = await L.reserve(c, { userId: stuck, cents: 15, item: 'skip_trace', ref: 'owner demo0005', idempotencyKey: key('hold'), ttlSeconds: null });
    if (h.ok) await L.keepHold(c, h.holdId, 'lookup delivered, settle failed: needs attention');
  });

  const ov = await AD.walletOverview(pool);
  const mine = (e: string | null) => !!e && e.startsWith(PREFIX);
  console.log('\nseeded. On /admin/wallets you should now see:');
  console.log('  refunds and disputes that need you:', ov.incidents.filter((i) => mine(i.email)).map((i) => `${i.kind} $${(i.cents / 100).toFixed(2)} (${i.email})`).join('; '));
  console.log('  paused wallets:', ov.frozen.filter((f) => mine(f.email)).map((f) => f.email).join(', '));
  console.log('  needs a person to look:', ov.needsAttention.filter((h) => mine(h.email)).map((h) => `${h.item} $${(h.cents / 100).toFixed(2)} (${h.email})`).join('; '));
  console.log('\nsearch "seed-demo" on the page to find all five accounts. Remove them with:  npx tsx scripts/ai/seed-wallet-demo.ts remove');
  await pool.end();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
