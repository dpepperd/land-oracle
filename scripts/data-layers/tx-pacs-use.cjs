// Fill a Texas county's land use (state property class) from the county appraisal district's certified export in the PACS "Appraisal Export" layout (Travis, Galveston, ... use it).
// Source: https://traviscad.org/publicinformation  ("Certified Appraisal Export", file PROP.TXT; fixed width, layout in the Export Layout zip).
// Step 1 (extract): the codes are pulled from PROP.TXT into a small TSV (prop_id, type, land_state_cd, imprv_state_cd) - see docs/texas-pilot.md.
// Step 2 (this script): match them to public.parcels_tx (one county) by property ID and set use_code, use_desc, likely_vacant the same way
// load-tx-parcels.cjs does for the other counties.
//
//   node scripts/data-layers/tx-pacs-use.cjs <codes.tsv> --county=Travis           TEST: runs on a temporary copy only; nothing in parcels_tx changes
//   node scripts/data-layers/tx-pacs-use.cjs <codes.tsv> --county=Travis --apply   WRITES parcels_tx (only rows of that county that have no use_code yet), after saving a backup CSV
//
// Re-runnable: rows that already have a use_code are never touched.
require('dotenv').config({ path: '.env.local', quiet: true });
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const url = process.env.DATABASE_URL.replace(/([?&])sslmode=[^&]*&?/, '$1').replace(/[?&]$/, '');
const pool = new Pool({ connectionString: url, ssl: { rejectUnauthorized: false } });

// Same class names and rules as load-tx-parcels.cjs
const CLASS = { A: 'Single-family residential', B: 'Multifamily residential', C: 'Vacant lot / land tract', D: 'Rural land (farm / ranch)', E: 'Rural improvements', F: 'Commercial / industrial', G: 'Oil, gas and minerals', H: 'Tangible personal property', J: 'Utilities', L: 'Commercial personal property', M: 'Mobile home', N: 'Intangible personal property', O: 'Residential inventory', S: 'Special inventory', X: 'Exempt' };
function landUse(raw) {
  const toks = [...new Set(String(raw || '').toUpperCase().split(/[,;/ ]+/).map((t) => t.trim()).filter((t) => /^[A-Z][0-9A-Z]?$/.test(t)))];
  if (!toks.length) return null;
  const desc = `${CLASS[toks[0][0]] || 'Other'} (${toks.join(', ')})`;
  return { code: toks.join(','), desc, vacant: toks.every((t) => t[0] === 'C') };
}

(async () => {
  const file = process.argv[2];
  const apply = process.argv.includes('--apply');
  const COUNTY = (process.argv.find((a) => a.startsWith('--county=')) || '').slice(9);
  if (!COUNTY) { console.error('give --county=<County name as in parcels_tx>'); process.exit(1); }
  if (!file || !fs.existsSync(file)) { console.error('usage: node tx-pacs-use.cjs <codes.tsv> [--apply]'); process.exit(1); }

  // Read the extracted codes: prop_id \t type \t land_state_cd \t imprv_state_cd
  const ids = [], codes = [], descs = [], vac = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    const [id, type, land, imprv] = line.split('\t');
    if (type && type !== 'R') continue; // real property only (personal property accounts are not land)
    const lu = landUse(`${land || ''} ${imprv || ''}`);
    if (!lu) continue;
    ids.push(id); codes.push(lu.code); descs.push(lu.desc); vac.push(lu.vacant);
  }
  console.log(`codes read: ${ids.length} real-property accounts with a class code`);

  const c = await pool.connect();
  try {
    await c.query('CREATE TEMP TABLE t_codes (prop_id text PRIMARY KEY, code text, descr text, vacant boolean)');
    for (let i = 0; i < ids.length; i += 20000) {
      await c.query('INSERT INTO t_codes SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::boolean[]) ON CONFLICT DO NOTHING',
        [ids.slice(i, i + 20000), codes.slice(i, i + 20000), descs.slice(i, i + 20000), vac.slice(i, i + 20000)]);
    }
    const key = "regexp_replace(p.parcel_id, '-D[0-9]+$', '')";

    // Work table: the real table in --apply mode, otherwise a temporary copy of just the county's rows.
    let target = 'public.parcels_tx';
    if (!apply) {
      await c.query(`CREATE TEMP TABLE test_parcels AS SELECT gid, parcel_id, county, use_code, use_desc, likely_vacant FROM public.parcels_tx WHERE county = '${COUNTY}'`);
      target = 'test_parcels';
    }
    const before = (await c.query(`SELECT count(*)::int n, count(use_code)::int has, count(*) FILTER (WHERE likely_vacant)::int vac FROM ${target} WHERE county = '${COUNTY}'`)).rows[0];
    console.log(`before: ${before.n} ${COUNTY} rows, ${before.has} with a use code, ${before.vac} marked likely vacant`);

    if (apply) {
      const backup = path.join(__dirname, `tx-pacs-use-backup-${Date.now()}.csv`);
      const rows = (await c.query(`SELECT gid, use_code, use_desc, likely_vacant FROM public.parcels_tx p WHERE county = '${COUNTY}' AND use_code IS NULL AND EXISTS (SELECT 1 FROM t_codes t WHERE t.prop_id = ${key})`)).rows;
      fs.writeFileSync(backup, 'gid,use_code,use_desc,likely_vacant\n' + rows.map((r) => `${r.gid},${r.use_code ?? ''},${r.use_desc ?? ''},${r.likely_vacant ?? ''}`).join('\n'));
      console.log(`backup of ${rows.length} rows saved: ${backup}`);
      await c.query('BEGIN');
    }

    const upd = await c.query(`UPDATE ${target} p SET use_code = t.code, use_desc = t.descr, likely_vacant = t.vacant
      FROM t_codes t WHERE p.county = '${COUNTY}' AND p.use_code IS NULL AND t.prop_id = ${key}`);
    console.log(`${apply ? 'UPDATED' : 'would update (test copy)'}: ${upd.rowCount} rows`);

    const after = (await c.query(`SELECT count(*)::int n, count(use_code)::int has, count(*) FILTER (WHERE likely_vacant)::int vac FROM ${target} WHERE county = '${COUNTY}'`)).rows[0];
    console.log(`after: ${after.has} of ${after.n} have a use code (${(100 * after.has / after.n).toFixed(1)}%), ${after.vac} likely vacant`);
    const dist = (await c.query(`SELECT left(use_code,1) cls, count(*)::int n FROM ${target} WHERE county = '${COUNTY}' AND use_code IS NOT NULL GROUP BY 1 ORDER BY 2 DESC`)).rows;
    console.log('by class: ' + dist.map((d) => `${d.cls}=${d.n}`).join(' '));

    if (apply) { await c.query('COMMIT'); console.log('committed'); }
    else {
      const real = (await c.query(`SELECT count(use_code)::int has FROM public.parcels_tx WHERE county = '${COUNTY}'`)).rows[0];
      console.log(`check: real table still has ${real.has} ${COUNTY} rows with a use code (unchanged by this test)`);
    }
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    console.error('FAILED', e.message); process.exitCode = 1;
  } finally { c.release(); await pool.end(); }
})();
