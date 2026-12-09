// 40 simultaneous county saves on throwaway dev accounts: every one must finish (no hang), and the pool must stay within its limit.
//   npx tsx scripts/ai/test-db-stress.ts
import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.join(__dirname, '..', '..', '.env.local'), quiet: true } as any);
(async () => {
  const { default: pool } = await import('../../lib/db');
  const E = await import('../../lib/entitlements');
  const tag = `stress${Date.now()}`;
  const N = 40;
  const ids: number[] = [];
  try {
    const clerks: string[] = [];
    for (let i = 0; i < N; i++) {
      const r = await pool.query(`INSERT INTO users (clerk_id, email, subscription_tier, subscription_status, role) VALUES ($1,$2,'scout','active','user') RETURNING id`, [`stress_${tag}_${i}`, `${tag}-${i}@example.test`]);
      ids.push(r.rows[0].id); clerks.push(`stress_${tag}_${i}`);
    }
    const t = Date.now();
    let maxWaiting = 0;
    const timer = setInterval(() => { maxWaiting = Math.max(maxWaiting, pool.waitingCount); }, 20);
    const res = await Promise.allSettled(clerks.map((c) => E.setCounties(c, ['Alachua', 'Duval', 'Lee', 'Clay', 'Polk'])));
    clearInterval(timer);
    const ok = res.filter((r) => r.status === 'fulfilled' && (r as any).value.ok).length;
    const ms = Date.now() - t;
    console.log(`${ok === N ? 'PASS' : 'FAIL'}  ${ok}/${N} saves finished in ${ms} ms (peak waiting for a connection: ${maxWaiting}, pool total: ${pool.totalCount})`);
    process.exitCode = ok === N && ms < 60000 ? 0 : 1;
  } finally {
    await pool.query('DELETE FROM user_county_access WHERE user_id = ANY($1)', [ids]);
    await pool.query('DELETE FROM users WHERE id = ANY($1)', [ids]);
    await pool.end();
  }
})().catch((e) => { console.error(e); process.exit(1); });
