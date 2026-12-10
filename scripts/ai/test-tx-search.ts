// Runs the REAL POST handlers against the dev DB with a stubbed sign-in: admin-only Texas search, gate, export refusal. Read-only.
//   npx tsx --require ./scripts/ai/clerk-stub-auth.cjs scripts/ai/test-tx-search.ts
import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.join(__dirname, '..', '..', '.env.local'), quiet: true } as any);
import { txCountyLink } from '../../lib/txCountyLinks';
import { txCountyCode, txCountyName, TX_COUNTIES } from '../../lib/txStates';

const results: string[] = [];
const check = (name: string, ok: boolean, detail: string) => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);

(async () => {
  const { default: pool } = await import('../../lib/db');
  const admin = (await pool.query("select clerk_id from users where role='admin' and clerk_id is not null limit 1")).rows[0];
  const user = (await pool.query("select clerk_id from users where coalesce(role,'user')<>'admin' and clerk_id is not null limit 1")).rows[0];
  const search = await import('../../app/api/parcels/search/route');
  const exportRoute = await import('../../app/api/parcels/export/route');
  const as = (id: string | null) => { if (id) process.env.TEST_CLERK_ID = id; else delete process.env.TEST_CLERK_ID; };
  const post = async (route: any, url: string, body: any) => {
    const res = await route.POST(new Request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
    const text = await res.text(); let json: any = null; try { json = JSON.parse(text); } catch { /* csv */ }
    return { status: res.status, json, text };
  };
  const S = (b: any) => post(search, 'http://localhost/api/parcels/search', b);
  const keysOf = (r: any) => (r.json?.list || []).map((x: any) => x.parcel_key as string);

  check('county list has 253 TX counties', TX_COUNTIES.length === 253, String(TX_COUNTIES.length));
  check('txCountyCode Harris=201, Travis=453, Bexar=29, "harris county"=201', txCountyCode('Harris') === 201 && txCountyCode('Travis') === 453 && txCountyCode('Bexar') === 29 && txCountyCode('harris county') === 201 && txCountyName(201) === 'Harris', 'ok');

  as(admin.clerk_id);
  for (const [name, code] of [['Harris', 201], ['Travis', 453], ['Bexar', 29], ['Robertson', 395]] as const) {
    const r = await S({ state: 'TX', counties: [name], acreageMin: 0.01, limit: 300 });
    const k = keysOf(r);
    const pre = 'TX-' + String(code).padStart(3, '0') + '-';
    check(`TX ${name} (admin): rows, all TX ${name}`, r.status === 200 && k.length > 0 && k.every((x: string) => x.startsWith(pre)) && r.json.list.every((x: any) => x.county === name && x.state === 'TX'), `status ${r.status}, ${k.length} rows, first ${k[0]}`);
    check(`TX ${name} keys unique`, new Set(k).size === k.length, `${k.length}`);
    if (name === 'Harris') {
      check('TX result has screen fields', ['id', 'parcel_key', 'owner_name', 'acreage', 'land_use', 'market_value', 'out_of_state', 'latitude', 'longitude', 'is_lead'].every((f) => f in r.json.list[0]), Object.keys(r.json.list[0]).length + ' fields');
      check('TX response carries a credit', typeof r.json.credit === 'string' && r.json.credit.length > 0, String(r.json.credit).slice(0, 50));
    }
  }
  let r = await S({ state: 'TX', counties: ['Bexar'], likelyVacant: true, limit: 200 });
  check('TX vacant filter works', r.status === 200 && r.json.list.length > 0, `status ${r.status}, ${r.json?.list?.length} rows`);
  r = await S({ state: 'TX', vacantOnly: true, limit: 1000 });
  check('TX vacant with no county and no area is refused (not random Andrews rows)', r.status === 400 && r.json?.error === 'scope_required', `status ${r.status} ${r.json?.error}`);
  r = await S({ state: 'TX', acreageMin: 3, acreageMax: 9, limit: 1000 });
  check('TX acreage alone with no county and no area is refused', r.status === 400 && r.json?.error === 'scope_required', `status ${r.status}`);
  r = await S({ state: 'TX', limit: 1000 });
  check('TX no filters at all still returns empty (not an error)', r.status === 200 && r.json?.count === 0, `status ${r.status}`);
  { const ring = [[-98.35, 30.65], [-98.25, 30.65], [-98.25, 30.72], [-98.35, 30.72], [-98.35, 30.65]];
    r = await S({ state: 'TX', vacantOnly: true, spatialShape: { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] } }, minLat: 30.65, maxLat: 30.72, minLon: -98.35, maxLon: -98.25, limit: 1000 });
    check('TX vacant inside a drawn Burnet box returns only Burnet', r.status === 200 && r.json.list.length > 0 && r.json.list.every((x: any) => x.county === 'Burnet'), `status ${r.status}, ${r.json?.list?.length} rows`); }
  r = await S({ state: 'TX', counties: ['Harris'], noSaleYears: 5, limit: 50 });
  check('TX ignores no-sale filter (no sale dates)', r.status === 200 && r.json.list.length > 0, `status ${r.status}`);
  r = await S({ state: 'TX', counties: ['Harris'], limit: 5 });
  const id = r.json.list[0]?.parcel_id;
  if (id) { const r2 = await S({ state: 'TX', counties: ['Harris'], parcelId: id, limit: 5 }); check('TX id search finds the parcel', r2.status === 200 && r2.json.list.length >= 1, `id ${id}, ${r2.json?.list?.length} rows, status ${r2.status}`); }
  r = await S({ state: 'TX', counties: ['Bexar'], useCats: ['commercial'], limit: 200 });
  check('TX land-use category: commercial in Bexar', r.status === 200 && r.json.list.length > 0 && r.json.list.every((x: any) => x.land_use_cat === 'commercial'), `${r.json?.list?.length} rows, status ${r.status}`);
  r = await S({ state: 'TX', counties: ['Bexar'], useCats: ['agricultural', 'multifamily'], limit: 300 });
  check('TX land-use category: two categories at once', r.status === 200 && r.json.list.length > 0 && r.json.list.every((x: any) => ['agricultural', 'multifamily'].includes(x.land_use_cat)), `${r.json?.list?.length} rows`);
  r = await S({ state: 'TX', counties: ['Bexar'], useCats: ['bogus'], limit: 5 });
  check('TX land-use category: unknown value rejected 400', r.status === 400, `status ${r.status}`);
  r = await S({ state: 'TX', counties: ['Taylor'], limit: 20 });
  const linked = (r.json?.list || []).filter((x: any) => txCountyLink(x.co_no, x)?.url?.startsWith('https://esearch.taylor-cad.org/Property/View/'));
  check('TX search results carry what the BIS link needs (Taylor)', r.status === 200 && r.json.list.length > 0 && linked.length === r.json.list.length, `${linked.length}/${r.json?.list?.length} rows link`);
  r = await S({ state: 'TX', counties: ['Tarrant'], limit: 200 });
  const tl = (r.json?.list || []).filter((x: any) => /^https:\/\/www\.tad\.org\/property\?account=\d{8}$/.test(txCountyLink(x.co_no, x)?.url || ''));
  check('TX Tarrant results link to TAD (most rows have an account)', r.status === 200 && r.json.list.length > 0 && tl.length >= r.json.list.length * 0.9, `${tl.length}/${r.json?.list?.length} rows link`);
  r = await S({ state: 'TX', counties: ['Harris'], limit: 100 });
  const hl = (r.json?.list || []).filter((x: any) => txCountyLink(x.co_no, x)?.kind === 'search');
  check('TX Harris results get the account search link', r.status === 200 && hl.length > 0, `${hl.length}/${r.json?.list?.length} rows link`);
  r = await S({ state: 'TX', counties: ['Montgomery'], limit: 100 });
  const ml = (r.json?.list || []).filter((x: any) => /^https:\/\/montgomery\.prodigycad\.com\/property-detail\/\d+$/.test(txCountyLink(x.co_no, x)?.url || ''));
  check('TX Montgomery results link with the decimal tail stripped', r.status === 200 && r.json.list.length > 0 && ml.length === r.json.list.length, `${ml.length}/${r.json?.list?.length} rows link`);
  for (const [cty, re] of [['Lubbock', /^https:\/\/lubbockcad\.org\/Property-Detail\/PropertyQuickRefID\/R\d+$/], ['Hays', /^https:\/\/esearch\.hayscad\.com\/Property-Detail\/PropertyQuickRefID\/R\d+$/], ['Johnson', /^https:\/\/johnsoncad\.com\/property-search\/\?parcel=\d+\.\d+\.\d+$/]] as const) {
    r = await S({ state: 'TX', counties: [cty], limit: 100 });
    const n = (r.json?.list || []).filter((x: any) => re.test(txCountyLink(x.co_no, x)?.url || ''));
    check(`TX ${cty} results all build a county link (real search rows)`, r.status === 200 && r.json.list.length > 0 && n.length === r.json.list.length, `${n.length}/${r.json?.list?.length} rows link`);
  }
  // Florida unaffected
  r = await S({ counties: ['Clay'], landUse: ['001'], limit: 50 });
  check('FL (no state) still Florida only', r.status === 200 && keysOf(r).length > 0 && keysOf(r).every((x: string) => x.startsWith('FL-')), `${keysOf(r).length} rows`);
  r = await post(exportRoute, 'http://localhost/api/parcels/export', { state: 'TX', counties: ['Harris'], vacantOnly: true, acreageMin: 5 });
  check('export with state TX (admin): CSV of Texas rows only', r.status === 200 && r.text.includes(',Harris,TX-') && !r.text.includes('FL-'), `status ${r.status}, ${r.text.length} bytes`);
  r = await post(exportRoute, 'http://localhost/api/parcels/export', { counties: ['Clay'], landUse: ['001'] });
  check('export with no state is still Florida only', r.status === 200 && r.text.includes('FL-') && !r.text.includes('TX-') && !r.text.includes('NC-'), `status ${r.status}, ${r.text.length} bytes`);

  as(user.clerk_id);
  r = await S({ state: 'TX', counties: ['Harris'], acreageMin: 1 });
  check('TX non-admin: 403 state_not_available', r.status === 403 && r.json?.error === 'state_not_available', `status ${r.status}`);
  as(null);
  r = await S({ state: 'TX', counties: ['Harris'], acreageMin: 1 });
  check('TX signed out: 401', r.status === 401, `status ${r.status}`);

  console.log(results.join('\n'));
  await pool.end();
  process.exit(results.some((x) => x.startsWith('FAIL')) ? 1 : 0);
})().catch((e) => { console.error('CRASHED', e); process.exit(2); });
