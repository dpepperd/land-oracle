// Brokerage grants: parsing rules, then the real functions against the dev DB with throwaway accounts (deleted at the end).
//   npx tsx scripts/ai/test-grants.ts
import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.join(__dirname, '..', '..', '.env.local'), quiet: true } as any);

const results: string[] = [];
const check = (name: string, ok: boolean, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);

(async () => {
  const { default: pool } = await import('../../lib/db');
  const G = await import('../../lib/grants');
  const { getEntitlements } = await import('../../lib/entitlements');

  // ---- pure rules
  const p = G.parseEmails('A@x.com, b@x.com;\n  c@x.com  a@x.com\nJane <jane@x.com> notanemail');
  check('parses commas, newlines, <angle> forms; lowercases; de-dupes', p.emails.join('|') === 'a@x.com|b@x.com|c@x.com|jane@x.com', p.emails.join('|'));
  check('bad entries are reported, not granted', p.invalid.join('|') === 'jane|notanemail', p.invalid.join('|'));
  check('past date refused', G.parseEndDate('2020-01-01') === null);
  check('fake date refused', G.parseEndDate('2099-02-31') === null);
  check('junk date refused', G.parseEndDate('tomorrow') === null);
  check('future date ok, end of that day', G.parseEndDate('2099-01-01')?.toISOString() === '2099-01-01T23:59:59.999Z');

  // ---- real DB, throwaway accounts
  const tag = `grant${Date.now()}`;
  const mk = async (suffix: string, extra: { role?: string; tier?: string; status?: string; sub?: string | null } = {}) => {
    const email = `${tag}-${suffix}@example.test`;
    const r = await pool.query(
      `INSERT INTO users (clerk_id, email, subscription_tier, subscription_status, role, stripe_subscription_id)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [`grant_test_${tag}_${suffix}`, email, extra.tier ?? 'demo', extra.status ?? 'active', extra.role ?? 'user', extra.sub ?? null]);
    return { id: r.rows[0].id as number, email, clerk: `grant_test_${tag}_${suffix}` };
  };
  const ids: number[] = [];
  try {
    const agent = await mk('agent'); ids.push(agent.id);
    const admin = await mk('admin', { role: 'admin' }); ids.push(admin.id);
    const payer = await mk('payer', { tier: 'scout', status: 'active', sub: 'sub_fake' }); ids.push(payer.id);
    const lapsed = await mk('lapsed'); ids.push(lapsed.id);
    for (const c of ['Alachua', 'Duval', 'Lee']) await pool.query('INSERT INTO user_county_access (user_id, county) VALUES ($1,$2)', [lapsed.id, c]);

    const end = G.parseEndDate('2099-01-01')!;
    const res = await G.applyGrants([agent.email.toUpperCase(), admin.email, payer.email, `${tag}-ghost@example.test`], 'pro', end);
    const by = Object.fromEntries(res.map((r) => [r.email.replace(`${tag}-`, '').replace('@example.test', ''), r.outcome]));
    check('signed-up agent is granted', by['agent'] === 'granted', JSON.stringify(by));
    check('admin is left alone', by['admin'] === 'skipped_admin');
    check('paying subscriber is left alone', by['payer'] === 'skipped_paying');
    check('unknown email is listed as not found', by['ghost'] === 'not_found');

    const e = await getEntitlements(agent.clerk);
    check('granted agent now has Pro with 15 counties and unlimited exports', e.tier === 'pro' && e.allowance === 15 && e.exports.limit === 'unlimited', `${e.tier} ${e.allowance} ${e.exports.limit}`);
    const pe = await getEntitlements(payer.clerk);
    check('payer unchanged', pe.tier === 'scout');

    // rerun later: same agent again is fine, extends the date
    const again = await G.applyGrants([agent.email], 'scout', end);
    const e2 = await getEntitlements(agent.clerk);
    check('rerun can change plan', again[0].outcome === 'granted' && e2.tier === 'scout', e2.tier);

    // expiry: grant already ended
    await pool.query(`UPDATE users SET subscription_tier='pro', subscription_status='granted', current_period_end = now() - interval '1 day' WHERE id=$1`, [lapsed.id]);
    const le = await getEntitlements(lapsed.clerk);
    check('ended grant drops to free on next use', le.tier === 'free', le.tier);
    check('extra counties trimmed to 1 and re-pick flagged', le.counties !== 'all' && le.counties.length === 1 && le.needsCountyRepick, JSON.stringify(le.counties));

    // sweep
    const s = await mk('sweep'); ids.push(s.id);
    await pool.query(`UPDATE users SET subscription_tier='scout', subscription_status='granted', current_period_end = now() - interval '1 hour' WHERE id=$1`, [s.id]);
    const n = await G.expireAllDueGrants();
    const after = (await pool.query('SELECT subscription_tier FROM users WHERE id=$1', [s.id])).rows[0].subscription_tier;
    check('sweep moves ended grants to free', n >= 1 && after === 'free', `n=${n} tier=${after}`);

    // a live grant is not touched by the sweep
    const live = (await pool.query('SELECT subscription_tier FROM users WHERE id=$1', [agent.id])).rows[0].subscription_tier;
    check('unexpired grant survives the sweep', live === 'scout', live);
  } finally {
    if (ids.length) {
      await pool.query('DELETE FROM user_county_access WHERE user_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM users WHERE id = ANY($1)', [ids]);
    }
    await pool.end();
  }

  console.log(results.join('\n'));
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(failed ? `\n${failed} FAILED` : `\nall ${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
