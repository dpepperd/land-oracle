// Follow-ups to the Florida review, on the REAL route handlers with a stubbed sign-in, on the DEV database. Throwaway rows are removed afterwards.
//   npx tsx --require ./scripts/ai/clerk-stub-auth.cjs scripts/ai/test-fl-followups.ts
//  - drawn area point limit (search, export, pilot search) and that normal shapes still work
//  - leads and notes only for real parcels in a county the plan covers (admins: any real parcel)
import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.join(__dirname, '..', '..', '.env.local'), quiet: true } as any);
import { MAX_AREA_POINTS, MAX_DRAW_POINTS, AREA_TOO_COMPLEX, shapePointCount, areaWithinLimits } from '../../lib/areaLimits';

const results: string[] = [];
const check = (name: string, ok: boolean, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);

const ring = (n: number) => { // a closed ring of n points around a point in Clay County, FL
  const pts: number[][] = [];
  for (let i = 0; i < n - 1; i++) { const a = (2 * Math.PI * i) / (n - 1); pts.push([-81.8 + 0.02 * Math.cos(a), 30.0 + 0.02 * Math.sin(a)]); }
  pts.push(pts[0]);
  return pts;
};
const feature = (n: number) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring(n)] } });
const box = (n: number) => { const c = ring(n); const xs = c.map((p) => p[0]), ys = c.map((p) => p[1]); return { minLat: Math.min(...ys), maxLat: Math.max(...ys), minLon: Math.min(...xs), maxLon: Math.max(...xs) }; };

(async () => {
  const { default: pool } = await import('../../lib/db');
  const search = await import('../../app/api/parcels/search/route');
  const exportRoute = await import('../../app/api/parcels/export/route');
  const leadsRoute = await import('../../app/api/leads/create/route');
  const notesRoute = await import('../../app/api/notes/save/route');
  const as = (id: string | null) => { if (id) process.env.TEST_CLERK_ID = id; else delete process.env.TEST_CLERK_ID; };
  const call = async (fn: (r: Request) => Promise<Response>, body: any) => {
    const res = await fn(new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
    const text = await res.text(); let json: any = null; try { json = JSON.parse(text); } catch { /* csv */ }
    return { status: res.status, json, text };
  };

  const admin = (await pool.query("select id, clerk_id from users where role='admin' and clerk_id is not null limit 1")).rows[0];
  const tag = 'test_flfollow_' + Date.now();
  const user = (await pool.query("insert into users (clerk_id, email, subscription_tier, subscription_status, role, county_allowance) values ($1,$2,'scout','active','user',1) returning id, clerk_id", [tag, tag + '@example.invalid'])).rows[0];
  await pool.query("insert into user_county_access (user_id, county) values ($1, 'Clay')", [user.id]);
  const clayKey: string = (await pool.query("select parcel_key from parcels_current_all where county='Clay' limit 1")).rows[0].parcel_key;
  const duvalKey: string = (await pool.query("select parcel_key from parcels_current_all where county='Duval' limit 1")).rows[0].parcel_key;
  const ncKey: string = (await pool.query("select parcel_key from parcels_nc_current limit 1")).rows[0].parcel_key;
  // Admin leads that already existed on these parcels are left alone; only the ones this test creates are removed.
  const preAdmin: number[] = (await pool.query('select id from leads where user_id = $1 and parcel_key = ANY($2)', [admin.id, [duvalKey, ncKey]])).rows.map((x: any) => x.id);
  const cleanup = async () => {
    await pool.query('delete from leads where user_id = $1', [user.id]);
    await pool.query('delete from leads where user_id = $1 and parcel_key = ANY($2) and id <> ALL($3::int[])', [admin.id, [duvalKey, ncKey], preAdmin]);
    await pool.query("delete from user_parcel_notes where content like 'test_flfollow_%'");
    await pool.query('delete from user_county_access where user_id = $1', [user.id]);
    await pool.query('delete from users where id = $1', [user.id]);
  };

  try {
    // ---- helper
    check('point counter: 100-point ring counts 100; circle and nothing count 0', shapePointCount(feature(100)) === 100 && shapePointCount({ type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] } }) === 0 && shapePointCount(null) === 0, '');
    check('limits are sane: the map stops well below the server limit', MAX_DRAW_POINTS < MAX_AREA_POINTS && areaWithinLimits(feature(MAX_DRAW_POINTS)) && !areaWithinLimits(feature(MAX_AREA_POINTS + 5)), `${MAX_DRAW_POINTS} / ${MAX_AREA_POINTS}`);

    // ---- drawn area limit
    as(user.clerk_id);
    let r = await call(search.POST, { counties: ['Clay'], spatialShape: feature(MAX_AREA_POINTS + 500), ...box(50), limit: 10 });
    check('search: area with too many points -> 400 with the plain message', r.status === 400 && r.json?.message === AREA_TOO_COMPLEX, `${r.status}`);
    r = await call(exportRoute.POST, { counties: ['Clay'], spatialShape: feature(MAX_AREA_POINTS + 500), ...box(50) });
    check('export: area with too many points -> 400 with the plain message', r.status === 400 && r.json?.message === AREA_TOO_COMPLEX, `${r.status}`);
    r = await call(search.POST, { counties: ['Clay'], spatialShape: feature(MAX_DRAW_POINTS), ...box(MAX_DRAW_POINTS), limit: 20 });
    check('search: a shape at the map limit still works', r.status === 200, `${r.status}`);
    r = await call(search.POST, { counties: ['Clay'], spatialShape: feature(12), ...box(12), limit: 20 });
    check('search: a normal 12-point shape still works', r.status === 200, `${r.status}`);
    as(admin.clerk_id);
    r = await call(search.POST, { state: 'NC', counties: ['Dare'], spatialShape: feature(MAX_AREA_POINTS + 500), ...box(50), limit: 10 });
    check('NC pilot search: area with too many points -> 400 too', r.status === 400 && r.json?.message === AREA_TOO_COMPLEX, `${r.status}`);

    // ---- leads and notes
    as(user.clerk_id);
    r = await call(leadsRoute.POST, { parcel_key: clayKey });
    check('lead on a parcel in the plan\'s county: saved', r.status === 200 && r.json?.success === true, `${r.status}`);
    r = await call(leadsRoute.POST, { parcel_key: duvalKey });
    check('lead on a parcel in a county the plan does not include: 403, nothing saved', r.status === 403 && (await pool.query('select 1 from leads where user_id=$1 and parcel_key=$2', [user.id, duvalKey])).rowCount === 0, `${r.status}`);
    r = await call(leadsRoute.POST, { parcel_key: 'FL-not-a-real-parcel-0000' });
    check('lead on an invented parcel key: 404, nothing saved', r.status === 404 && (await pool.query('select 1 from leads where user_id=$1 and parcel_key=$2', [user.id, 'FL-not-a-real-parcel-0000'])).rowCount === 0, `${r.status}`);
    r = await call(leadsRoute.POST, { parcel_key: ncKey });
    check('lead on an NC parcel by a non-admin: 403', r.status === 403, `${r.status}`);
    r = await call(notesRoute.POST, { parcelKey: clayKey, note: 'test_flfollow_ok' });
    check('note on a covered parcel: saved', r.status === 200, `${r.status}`);
    r = await call(notesRoute.POST, { parcelKey: duvalKey, note: 'test_flfollow_nope' });
    check('note on a parcel outside the plan: 403, nothing saved', r.status === 403 && (await pool.query("select 1 from user_parcel_notes where user_id=$1 and content='test_flfollow_nope'", [user.id])).rowCount === 0, `${r.status}`);
    r = await call(notesRoute.POST, { parcelKey: 'FL-not-a-real-parcel-0000', note: 'test_flfollow_fake' });
    check('note on an invented key: 404', r.status === 404, `${r.status}`);

    as(admin.clerk_id);
    r = await call(leadsRoute.POST, { parcel_key: duvalKey });
    check('admin lead on any real Florida parcel: saved', r.status === 200, `${r.status}`);
    r = await call(leadsRoute.POST, { parcel_key: ncKey });
    check('admin lead on a real NC parcel: saved (pilots are admin-only)', r.status === 200, `${r.status}`);
    r = await call(leadsRoute.POST, { parcel_key: 'NC-999-nothing-here' });
    check('admin lead on an invented NC key: 404', r.status === 404, `${r.status}`);
  } finally {
    await cleanup().catch((e) => console.log('cleanup problem:', e.message));
  }
  console.log(results.join('\n'));
  await pool.end();
  process.exit(results.some((x) => x.startsWith('FAIL')) ? 1 : 0);
})().catch((e) => { console.error('TEST CRASHED', e); process.exit(1); });
