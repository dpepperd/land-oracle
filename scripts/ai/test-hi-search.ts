// Runs the REAL POST search handler against the database with a stubbed sign-in: the admin-only Hawaii path (Maui + Oahu), the admin gate,
// and a Florida regression. Read-only apart from the normal search counter.
//   npx tsx --require ./scripts/ai/clerk-stub-auth.cjs scripts/ai/test-hi-search.ts
import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.join(__dirname, '..', '..', '.env.local'), quiet: true } as any);

const results: string[] = [];
const check = (name: string, ok: boolean, detail: string) => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);

(async () => {
  const { default: pool } = await import('../../lib/db');
  const admin = (await pool.query("select clerk_id from users where role='admin' and clerk_id is not null limit 1")).rows[0];
  const user = (await pool.query("select clerk_id from users where coalesce(role,'user')<>'admin' and clerk_id is not null limit 1")).rows[0];
  const search = await import('../../app/api/parcels/search/route');
  const as = (id: string | null) => { if (id) process.env.TEST_CLERK_ID = id; else delete process.env.TEST_CLERK_ID; };
  const S = async (body: any) => {
    const res = await search.POST(new Request('http://localhost/api/parcels/search', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
    const text = await res.text(); let json: any = null; try { json = JSON.parse(text); } catch { /* */ }
    return { status: res.status, json };
  };
  const keys = (r: any): string[] => (r.json?.list || []).map((x: any) => x.parcel_key);

  as(admin.clerk_id);
  let r = await S({ state: 'HI', counties: ['Maui'], acreageMin: 1, acreageMax: 5, limit: 300 });
  let k = keys(r);
  check('Maui (admin): rows, all HI Maui', r.status === 200 && k.length > 0 && r.json.list.every((x: any) => x.state === 'HI' && x.county === 'Maui' && x.parcel_key.startsWith('HI-')), `status ${r.status}, ${k.length} rows`);
  check('Maui acreage filter respected', r.json.list.every((x: any) => Number(x.acreage) >= 1 && Number(x.acreage) <= 5), `first ${r.json.list[0]?.acreage}`);
  check('keys unique', new Set(k).size === k.length, `${k.length}`);
  check('every result is drawable', r.json.geojson.features.length === r.json.list.length && r.json.geojson.features.every((f: any) => f.geometry?.type === 'Polygon' || f.geometry?.type === 'MultiPolygon'), `${r.json.geojson.features.length}/${r.json.list.length}`);
  check('credit line returned', typeof r.json.credit === 'string' && r.json.credit.includes('Maui'), String(r.json.credit).slice(0, 60));
  check('screen fields present', ['id', 'parcel_key', 'owner_name', 'owner_address', 'owner_state', 'acreage', 'market_value', 'out_of_state', 'latitude', 'longitude', 'is_absentee', 'likely_vacant'].every((f) => f in r.json.list[0]), Object.keys(r.json.list[0]).length + ' fields');
  check('Maui coordinates are in Maui County', r.json.list.every((x: any) => x.longitude < -155.9 && x.longitude > -157.4 && x.latitude > 20.5 && x.latitude < 21.3), 'lon/lat box');

  r = await S({ state: 'HI', counties: ['Oahu'], vacantOnly: true, limit: 200 });
  k = keys(r);
  check('"Oahu" resolves to Honolulu; vacant only', r.status === 200 && k.length > 0 && r.json.list.every((x: any) => x.county === 'Honolulu' && x.likely_vacant === true && x.parcel_key.startsWith('HI-')), `status ${r.status}, ${k.length} rows`);
  check('Oahu coordinates are on Oahu', r.json.list.every((x: any) => x.longitude < -157.6 && x.longitude > -158.4 && x.latitude > 21.2 && x.latitude < 21.8), 'lon/lat box');

  r = await S({ state: 'HI', counties: ['Honolulu'], ownerType: 'out_of_state', absentee: true, limit: 200 });
  check('Honolulu absentee + out of state', r.status === 200 && r.json.list.length > 0 && r.json.list.every((x: any) => x.owner_state && x.owner_state !== 'HI'), `${r.json.list.length} rows`);

  r = await S({ state: 'HI', counties: ['Maui'], parcelId: '232015077' });
  check('Maui parcel id search finds it', r.status === 200 && r.json.list.length === 1 && r.json.list[0].parcel_key === 'HI-232015077', `${r.json.list?.length} rows`);
  r = await S({ state: 'HI', counties: ['Maui'], useCats: ['condo'], limit: 200 });
  check('Maui condo category: rows, all labeled condo', r.status === 200 && r.json.list.length > 0 && r.json.list.every((x: any) => x.land_use_cat === 'condo'), `${r.json.list?.length} rows`);
  r = await S({ state: 'HI', counties: ['Honolulu'], useCats: ['single_family_est'], acreageMax: 0.5, limit: 200 });
  check('Oahu single-family (estimated) category', r.status === 200 && r.json.list.length > 0 && r.json.list.every((x: any) => x.land_use_cat === 'single_family_est' && Number(x.improvement_value) > 0), `${r.json.list?.length} rows`);
  r = await S({ state: 'HI', counties: ['Honolulu', 'Maui'], useCats: ['hotel', 'conservation'], limit: 300 });
  check('two categories at once, both counties', r.status === 200 && r.json.list.length > 0 && r.json.list.every((x: any) => ['hotel', 'conservation'].includes(x.land_use_cat)) && new Set(r.json.list.map((x: any) => x.county)).size === 2, `${r.json.list?.length} rows`);
  r = await S({ state: 'HI', counties: ['Maui'], useCats: ['not_a_category'], limit: 5 });
  check('unknown category is rejected, not ignored', r.status >= 400, `status ${r.status}`);
  // Condo master records (association parcels) are skipped by owner-based filters, but still found by a plain search
  { const { Pool } = await import('pg'); const pool = new Pool({ connectionString: (process.env.DATABASE_URL || '').replace(/[?&]sslmode=[^&]*/, ''), ssl: { rejectUnauthorized: false } });
    const m = await pool.query("select parcel_key from parcels_hi_current where is_condo_master and own_state is not null and own_state <> 'HI' and co_no = 9 limit 1");
    await pool.end();
    const key = m.rows[0]?.parcel_key;
    r = await S({ state: 'HI', counties: ['Maui'], ownerType: 'out_of_state', limit: 5000 });
    check('out-of-state owner search skips condo masters', r.status === 200 && !!key && !r.json.list.some((x: any) => x.parcel_key === key), `${r.json.list?.length} rows`);
    r = await S({ state: 'HI', counties: ['Maui'], parcelId: String(key).replace('HI-', ''), limit: 5 });
    check('plain parcel-ID search still finds a condo master', r.status === 200 && r.json.list.some((x: any) => x.parcel_key === key), `${r.json.list?.length} rows`); }
  { const t0 = Date.now(); r = await S({ state: 'HI', counties: ['Honolulu'], useCats: ['single_family_est'], ownerType: 'out_of_state', limit: 1000 }); check('Oahu category + out-of-state is fast (under 5 s)', r.status === 200 && Date.now() - t0 < 5000, `${Date.now() - t0} ms, ${r.json.list?.length} rows`); }
  // Oahu property address now comes from the City's address points, not the owner's mailing street
  r = await S({ state: 'HI', counties: ['Honolulu'], parcelId: '94158078' });
  check('Oahu rural address is the City hyphenated form', r.status === 200 && r.json.list.length === 1 && r.json.list[0].property_address === '94-0216 KUHANA PL', `${r.json.list?.[0]?.property_address}`);
  r = await S({ state: 'HI', counties: ['Honolulu'], parcelId: '45087014' });
  check('Oahu property address is not the owner mailing street', r.status === 200 && r.json.list.length === 1 && !/KEEAUMOKU/i.test(r.json.list[0].property_address || '') && /^45-/.test(r.json.list[0].property_address || ''), `${r.json.list?.[0]?.property_address}`);
  { const { Pool } = await import('pg'); const pool2 = new Pool({ connectionString: (process.env.DATABASE_URL || '').replace(/[?&]sslmode=[^&]*/, ''), ssl: { rejectUnauthorized: false } });
    const m2 = await pool2.query("select parcel_key, phy_addr1 from parcels_hi where co_no = 9 and phy_addr1 is not null limit 1");
    const k2 = m2.rows[0];
    const oa = await pool2.query("select count(*) filter (where phy_addr1 is not null)::int has, count(*)::int n from parcels_hi_current where co_no = 3");
    await pool2.end();
    r = await S({ state: 'HI', counties: ['Maui'], parcelId: String(k2.parcel_key).replace('HI-', '') });
    check('Maui address is unchanged by the Oahu address table', r.status === 200 && r.json.list.length === 1 && r.json.list[0].property_address === k2.phy_addr1, `${r.json.list?.[0]?.property_address}`);
    check('Oahu now has a property address on about 94% of parcels', oa.rows[0].has / oa.rows[0].n > 0.93, `${oa.rows[0].has}/${oa.rows[0].n}`); }
  r = await S({ state: 'HI', counties: ['Honolulu'], address: 'GULICK' });
  check('Honolulu address search finds Gulick Ave', r.status === 200 && r.json.list.some((x: any) => /GULICK/i.test(x.property_address || '')), `${r.json.list?.length} rows`);
  r = await S({ state: 'HI', counties: ['Kauai'], limit: 10 });
  check('Kauai (not loaded) returns nothing', r.status === 200 && r.json.list.length === 0, `${r.json.list?.length}`);
  r = await S({ state: 'HI', vacantOnly: true, limit: 10 });
  check('HI with filters but no county or area is asked to pick one', r.status === 400, `status ${r.status}`);

  as(user?.clerk_id ?? null);
  r = await S({ state: 'HI', counties: ['Maui'], limit: 10 });
  check('non-admin is refused Hawaii (pilot not open)', r.status === 403, `status ${r.status}`);

  as(admin.clerk_id);
  r = await S({ counties: ['Clay'], landUse: ['000'], limit: 5 });
  check('Florida search unchanged (no state field)', r.status === 200 && r.json.list.length > 0 && r.json.list.every((x: any) => x.parcel_key.startsWith('FL-')), `status ${r.status}, ${r.json.list?.length} rows`);

  console.log(results.join('\n'));
  const f = results.filter((l) => l.startsWith('FAIL')).length;
  console.log(`\n${results.length - f} passed, ${f} failed`);
  await pool.end();
  process.exit(f ? 1 : 0);
})().catch((e) => { console.error('crashed:', e.message); process.exit(1); });
