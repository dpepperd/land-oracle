// Daily cap on rows shown through search: the pure rules, plus the REAL search handler against the dev DB with throwaway accounts (deleted at the end).
//   npx tsx --require ./scripts/ai/clerk-stub-auth.cjs scripts/ai/test-row-cap.ts
import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.join(__dirname, '..', '..', '.env.local'), quiet: true } as any);

const results: string[] = [];
const check = (name: string, ok: boolean, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);

(async () => {
  const { default: pool } = await import('../../lib/db');
  const R = await import('../../lib/dailyRowCap');

  // ---- pure rules
  check('limits are 5,000 (Scout), 25,000 (Pro), 100,000 (Statewide)', R.DAILY_ROW_LIMITS.scout === 5000 && R.DAILY_ROW_LIMITS.pro === 25000 && R.DAILY_ROW_LIMITS.statewide === 100000, JSON.stringify(R.DAILY_ROW_LIMITS));
  check('free accounts use the Scout limit', R.dailyRowLimitFor('free', false) === 5000, '');
  check('admins and enterprise have no cap', R.dailyRowLimitFor('scout', true) === null && R.dailyRowLimitFor('enterprise', false) === null && R.dailyRowLimitFor('free', true) === null, '');
  const a = R.applyRowCap(5000, 0, 500);
  check('plenty left: no change, not truncated', !a.blocked && a.rowLimit === 500 && !a.truncated, JSON.stringify(a));
  const b = R.applyRowCap(5000, 4990, 500);
  check('10 rows left: the search is cut to 10 and flagged', !b.blocked && b.rowLimit === 10 && b.truncated, JSON.stringify(b));
  const c = R.applyRowCap(5000, 5000, 500);
  check('nothing left: blocked', c.blocked && c.rowLimit === 0, JSON.stringify(c));
  check('over the limit by any amount: blocked', R.applyRowCap(5000, 7000, 10).blocked, '');
  check('exactly the rows left is not flagged as cut', (() => { const x = R.applyRowCap(5000, 4500, 500); return !x.blocked && x.rowLimit === 500 && !x.truncated; })(), '');
  check('no cap: unchanged', (() => { const x = R.applyRowCap(null, null, 5000); return !x.blocked && x.rowLimit === 5000 && !x.truncated; })(), '');
  check('count unreadable (null): fail-open, search allowed', (() => { const x = R.applyRowCap(5000, null, 500); return !x.blocked && x.rowLimit === 500; })(), '');
  check('messages say the limit and tomorrow', R.dailyLimitMessage(5000).includes('5,000') && R.dailyLimitMessage(5000).includes('tomorrow'), R.dailyLimitMessage(5000));

  // ---- real handler
  const tag = Date.now().toString(36);
  const mk = async (name: string, tier: string, role: string) => {
    const id = (await pool.query("insert into users (clerk_id, email, subscription_tier, subscription_status, role) values ($1,$2,$3,'active',$4) returning id", [`rowcap_${name}_${tag}`, `rowcap-${name}-${tag}@example.invalid`, tier, role])).rows[0].id as number;
    if (tier === 'scout' || tier === 'pro') await pool.query("insert into user_county_access (user_id, county) values ($1,'Duval')", [id]);
    return { id, clerk: `rowcap_${name}_${tag}` };
  };
  const scout = await mk('scout', 'scout', 'user');
  const pro = await mk('pro', 'pro', 'user');
  const admin = await mk('admin', 'scout', 'admin');
  const search = await import('../../app/api/parcels/search/route');
  const as = (id: string) => { process.env.TEST_CLERK_ID = id; };
  const S = async (body: any) => { const res = await search.POST(new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })); return { status: res.status, json: await res.json() as any }; };
  const used = async (id: number) => Number((await pool.query('select coalesce(sum(rows_returned),0) n from user_usage_searches where user_id=$1 and date=current_date', [id])).rows[0].n);
  const setUsed = async (id: number, n: number) => { await pool.query('delete from user_usage_searches where user_id=$1', [id]); await pool.query('insert into user_usage_searches (user_id, date, count, rows_returned) values ($1, current_date, 0, $2)', [id, n]); };
  const body = { counties: ['Duval'], acreageMin: 1, limit: 100 };

  try {
    as(scout.clerk);
    let r = await S(body);
    check('Scout: a normal search returns rows', r.status === 200 && r.json.list.length === 100 && !r.json.rowCap, `${r.status} ${r.json?.list?.length}`);
    await new Promise((x) => setTimeout(x, 300));
    check('the rows returned are added to today’s count', (await used(scout.id)) === 100, String(await used(scout.id)));

    await setUsed(scout.id, 4950);
    r = await S(body);
    check('Scout with 50 rows left: gets exactly 50 and a note', r.status === 200 && r.json.list.length === 50 && r.json.rowCap?.truncated === true && /5,000/.test(r.json.rowCap.message), `${r.status} ${r.json?.list?.length} ${JSON.stringify(r.json?.rowCap)}`);
    check('count lands exactly on the limit, never above', (await used(scout.id)) === 5000, String(await used(scout.id)));

    r = await S(body);
    check('Scout at the limit: refused with 429, a plain message and no rows', r.status === 429 && r.json.error === 'daily_row_limit' && /5,000/.test(r.json.message) && !r.json.list, `${r.status} ${r.json?.message}`);
    check('a refused search adds nothing to the count', (await used(scout.id)) === 5000, String(await used(scout.id)));

    await pool.query("update user_usage_searches set date = current_date - 1 where user_id=$1", [scout.id]);
    r = await S(body);
    check('yesterday’s rows do not count: a new day starts at zero', r.status === 200 && r.json.list.length === 100, `${r.status} ${r.json?.list?.length}`);

    as(pro.clerk); await setUsed(pro.id, 5000);
    r = await S(body);
    check('Pro at 5,000 is still fine (its limit is 25,000)', r.status === 200 && r.json.list.length === 100, `${r.status}`);
    await setUsed(pro.id, 25000);
    r = await S(body);
    check('Pro at 25,000 is refused', r.status === 429 && /25,000/.test(r.json.message), `${r.status} ${r.json?.message}`);

    as(admin.clerk); await setUsed(admin.id, 999999);
    r = await S({ counties: ['Duval'], acreageMin: 1, limit: 100 });
    check('admin is never capped', r.status === 200 && r.json.list.length === 100 && !r.json.rowCap, `${r.status}`);

    // fail-open: the count cannot be read -> search still works
    as(scout.clerk); await setUsed(scout.id, 5000);
    const origQuery = pool.query.bind(pool);
    (pool as any).query = (...args: any[]) => (typeof args[0] === 'string' && args[0].includes('rows_returned')) ? Promise.reject(new Error('simulated: column missing')) : (origQuery as any)(...args);
    r = await S(body);
    (pool as any).query = origQuery;
    check('count unreadable (e.g. migration not run): the search still works', r.status === 200 && r.json.list.length === 100, `${r.status}`);
    check('text search with no matches costs nothing', await (async () => { await setUsed(scout.id, 10); const q = await S({ counties: ['Duval'], parcelId: 'ZZZZZZZZ', limit: 100 }); await new Promise((x) => setTimeout(x, 200)); return q.status === 200 && (await used(scout.id)) === 10; })(), '');
  } finally {
    delete process.env.TEST_CLERK_ID;
    await pool.query('delete from users where email like $1', [`rowcap-%-${tag}@example.invalid`]);
  }
  console.log(results.join('\n'));
  const f = results.filter((x) => x.startsWith('FAIL')).length;
  console.log(`\n${results.length - f} passed, ${f} failed`);
  await pool.end();
  process.exit(f ? 1 : 0);
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
