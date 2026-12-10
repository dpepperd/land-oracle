// Who can use the Texas / North Carolina pilots: admins always; accounts with an active admin grant only when PILOT_STATES_OPEN_TO=grants;
// paying plans, free accounts and expired grants never. Real handlers, stubbed sign-in, dev database (throwaway users, cleaned up).
//   npx tsx --require ./scripts/ai/clerk-stub-auth.cjs scripts/ai/test-pilot-access.ts
import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.join(__dirname, '..', '..', '.env.local'), quiet: true } as any);

const results: string[] = [];
const check = (name: string, ok: boolean, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + detail}`);

(async () => {
  const { canUsePilotStates, pilotAccessMode } = await import('../../lib/pilotAccess');
  check('mode defaults to admins', pilotAccessMode(undefined) === 'admins' && pilotAccessMode('') === 'admins' && pilotAccessMode('nonsense') === 'admins');
  check('mode "grants" (any case, spaces) turns grants on', pilotAccessMode('grants') === 'grants' && pilotAccessMode(' GRANTS ') === 'grants');
  check('admin: always allowed', canUsePilotStates({ isAdmin: true, subscriptionStatus: null }, 'admins') && canUsePilotStates({ isAdmin: true, subscriptionStatus: null }, 'grants'));
  check('granted account: only in grants mode', !canUsePilotStates({ isAdmin: false, subscriptionStatus: 'granted' }, 'admins') && canUsePilotStates({ isAdmin: false, subscriptionStatus: 'granted' }, 'grants'));
  check('mode "subscribers" parses', pilotAccessMode('subscribers') === 'subscribers');
  for (const [t, st, want] of [['pro','active',true],['scout','trialing',true],['scout','past_due',false],['free',null,false],['statewide','active',false]] as const) check(`subscribers mode: ${t}/${st ?? 'none'} => ${want}`, canUsePilotStates({ isAdmin: false, subscriptionStatus: st as any, tier: t }, 'subscribers') === want);
  check('subscribers mode: granted account still allowed', canUsePilotStates({ isAdmin: false, subscriptionStatus: 'granted', tier: 'pro' }, 'subscribers'));
  for (const st of ['active', 'trialing', 'past_due', null]) check(`${st ?? 'no status'} account: never allowed, even in grants mode`, !canUsePilotStates({ isAdmin: false, subscriptionStatus: st as any }, 'grants'));

  const { default: pool } = await import('../../lib/db');
  const tag = Date.now().toString(36);
  const ids: number[] = [];
  const mk = async (label: string, tier: string, status: string | null, end: string | null) => {
    const cid = `pilotacc_${label}_${tag}`;
    ids.push((await pool.query(
      "insert into users (clerk_id, email, subscription_tier, subscription_status, current_period_end, role) values ($1,$2,$3,$4,$5,'user') returning id",
      [cid, `pilotacc+${label}${tag}@example.com`, tier, status, end])).rows[0].id);
    return cid;
  };
  try {
    const grant = await mk('grant', 'pro', 'granted', new Date(Date.now() + 14 * 86400000).toISOString());
    const expired = await mk('expired', 'pro', 'granted', new Date(Date.now() - 86400000).toISOString());
    const paid = await mk('paid', 'pro', 'active', new Date(Date.now() + 20 * 86400000).toISOString());
    const free = await mk('free', 'free', null, null);
    const admin = (await pool.query("select clerk_id from users where role='admin' and clerk_id is not null limit 1")).rows[0].clerk_id as string;

    const search = await import('../../app/api/parcels/search/route');
    const exportRoute = await import('../../app/api/parcels/export/route');
    const counties = await import('../../app/api/user/counties/route');
    const as = (id: string) => { process.env.TEST_CLERK_ID = id; };
    const post = async (route: any, body: any) => { const r = await route.POST(new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })); const t = await r.text(); let j: any = null; try { j = JSON.parse(t); } catch { /* csv */ } return { status: r.status, json: j }; };
    const TX = { state: 'TX', counties: ['Bexar'], acreageMin: 20, limit: 5 };
    const NC = { state: 'NC', counties: ['Wake'], acreageMin: 20, limit: 5 };
    const flag = async (id: string) => { as(id); const r = await counties.GET(new Request('http://localhost/api/user/counties') as any); return (await r.json()).pilotStates; };

    delete process.env.PILOT_STATES_OPEN_TO;   // default: admins only
    as(admin); let r = await post(search, TX);
    check('default: admin can search Texas', r.status === 200 && r.json.list.length > 0, `status ${r.status}`);
    for (const [label, id] of [['granted', grant], ['paid', paid], ['free', free]] as const) {
      as(id); r = await post(search, TX);
      check(`default: ${label} account is refused for Texas (403 state_not_available)`, r.status === 403 && r.json?.error === 'state_not_available', `status ${r.status}`);
      as(id); r = await post(search, NC);
      check(`default: ${label} account is refused for North Carolina`, r.status === 403, `status ${r.status}`);
    }
    check('default: picker flag is false for a granted account', (await flag(grant)) === false);
    check('default: picker flag is true for an admin', (await flag(admin)) === true);

    process.env.PILOT_STATES_OPEN_TO = 'grants';
    as(grant); r = await post(search, TX);
    check('grants mode: granted account with no NC/TX counties picked is told to pick (403 county_required)', r.status === 403 && r.json?.error === 'county_required', `status ${r.status} ${JSON.stringify(r.json)?.slice(0, 80)}`);
    const { setCounties } = await import('../../lib/entitlements');
    const bad = await setCounties(grant, ['TX:Nowhere']);
    check('setCounties rejects an unknown county', !bad.ok);
    const saved = await setCounties(grant, ['TX:Bexar', 'NC:Wake', 'Clay']);
    check('setCounties saves a mix of states (Florida plain, others prefixed)', saved.ok, JSON.stringify(saved));
    const rows = (await pool.query('select county from user_county_access where user_id = $1 order by county', [ids[0]])).rows.map((x: any) => x.county);
    check('stored keys are Clay, NC:Wake, TX:Bexar', rows.join(',') === 'Clay,NC:Wake,TX:Bexar', rows.join(','));
    as(grant); r = await post(search, { ...TX, counties: ['Harris'] });
    check('grants mode: a Texas county they did not pick is refused (403 county_not_included)', r.status === 403 && r.json?.error === 'county_not_included', `status ${r.status}`);
    as(grant); r = await post(search, TX);
    check('grants mode: granted account can search Texas', r.status === 200 && r.json.list.length > 0, `status ${r.status}`);
    as(grant); r = await post(search, NC);
    check('grants mode: granted account can search North Carolina', r.status === 200 && r.json.list.length > 0, `status ${r.status}`);
    for (const [label, id] of [['expired grant', expired], ['paying (Stripe) account', paid], ['free account', free]] as const) {
      as(id); r = await post(search, TX);
      check(`grants mode: ${label} is still refused`, r.status === 403, `status ${r.status}`);
    }
    check('grants mode: picker flag is true for the granted account, false for paid and free', (await flag(grant)) === true && (await flag(paid)) === false && (await flag(free)) === false);

    // Export keeps the plan's allowance rules: a granted Pro account exports (unlimited), a refused account gets the same 403.
    as(grant); r = await post(exportRoute, { ...TX, limit: 5 });
    check('grants mode: granted Pro account can export Texas (CSV, not an error)', r.status === 200 && r.json === null, `status ${r.status} ${JSON.stringify(r.json)?.slice(0, 80)}`);
    as(free); r = await post(exportRoute, TX);
    check('grants mode: free account export is refused', r.status === 403, `status ${r.status}`);

    // Subscribers mode: paying Scout/Pro accounts may pick counties in any state; free accounts never.
    process.env.PILOT_STATES_OPEN_TO = 'subscribers';
    as(paid); r = await post(search, TX);
    check('subscribers mode: paying account with no counties picked is told to pick', r.status === 403 && r.json?.error === 'county_required', `status ${r.status}`);
    const sp = await setCounties(paid, ['TX:Bexar']);
    as(paid); r = await post(search, TX);
    check('subscribers mode: paying account searches its picked Texas county', sp.ok && r.status === 200 && r.json.list.length > 0, `status ${r.status}`);
    as(paid); r = await post(search, NC);
    check('subscribers mode: ...but not an NC county it did not pick', r.status === 403, `status ${r.status}`);
    as(free); r = await post(search, TX);
    check('subscribers mode: free account still refused', r.status === 403 && r.json?.error === 'state_not_available', `status ${r.status}`);
    const sf = await setCounties(free, ['TX:Bexar']);
    check('subscribers mode: free account cannot save an NC/TX county', !sf.ok);
    process.env.PILOT_STATES_OPEN_TO = 'grants';
    const so = await setCounties(paid, ['TX:Bexar']);
    check('grants mode: a paying account cannot save an NC/TX county', !so.ok);
    // Florida search ignores NC/TX keys
    process.env.PILOT_STATES_OPEN_TO = 'subscribers';
    as(grant); r = await post(search, { counties: ['Wake'], acreageMin: 20, limit: 5 });
    check('Florida search never treats NC:Wake as a Florida county', r.status === 200 && (r.json?.list?.length ?? 0) === 0, `status ${r.status} n=${r.json?.list?.length}`);

    // Florida is untouched by all of this: a granted account still searches Florida the normal way.
    as(grant); r = await post(search, { counties: ['Clay'], acreageMin: 20, limit: 5 });
    check('Florida search for the granted account is unaffected', r.status === 200, `status ${r.status}`);
  } catch (e: any) {
    results.push('FAIL  test crashed: ' + (e?.message || e));
  } finally {
    delete process.env.PILOT_STATES_OPEN_TO;
    for (const id of ids) {
      await pool.query('delete from user_county_access where user_id = $1', [id]).catch(() => {});
      await pool.query('delete from export_usage where user_id = $1', [id]).catch(() => {});
      await pool.query('delete from users where id = $1', [id]).catch(() => {});
    }
    console.log(results.join('\n'));
    const fails = results.filter((l) => l.startsWith('FAIL')).length;
    console.log(`\n${results.length - fails} passed, ${fails} failed (throwaway test users removed)`);
    await pool.end().catch(() => {});
    process.exit(fails ? 1 : 0);
  }
})();
