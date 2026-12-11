// Fills use_code / use_desc for one NC county in public.parcels_nc from a TSV: parcel_id \t use_code \t use_desc.
// Default = test on a TEMP copy (the real table is untouched). --apply writes a backup CSV, then updates in one transaction, only rows with BOTH use_code and use_desc empty.
// likely_vacant is not touched. After applying, run nc-use-categories.cjs to refresh the wording -> category lookup (separate step, shared view).
// Usage: node scripts/data-layers/nc-county-use.cjs <codes.tsv> --county=<Name as in parcels_nc> [--apply]
require('dotenv').config({ path: '.env.local', quiet: true });
const fs = require('fs'); const { Pool } = require('pg');
const file = process.argv[2]; const COUNTY = (process.argv.find((a) => a.startsWith('--county=')) || '').slice(9); const APPLY = process.argv.includes('--apply');
if (!file || !COUNTY) { console.error('usage: nc-county-use.cjs <codes.tsv> --county=<Name> [--apply]'); process.exit(1); }
const pool = new Pool({ connectionString: process.env.DATABASE_URL.replace(/([?&])sslmode=[^&]*&?/, '$1').replace(/[?&]$/, ''), ssl: { rejectUnauthorized: false }, max: 1, statement_timeout: 900000 });
(async () => {
  const ids = [], codes = [], descs = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) { if (!line) continue; const [id, c, d] = line.split('\t'); ids.push(id); codes.push(c || null); descs.push(d || null); }
  console.log(`rows read: ${ids.length}`);
  const c = await pool.connect();
  try {
    await c.query('CREATE TEMP TABLE t_use (pid text PRIMARY KEY, code text, descr text)');
    for (let i = 0; i < ids.length; i += 20000) await c.query('INSERT INTO t_use SELECT * FROM unnest($1::text[], $2::text[], $3::text[]) ON CONFLICT DO NOTHING', [ids.slice(i, i + 20000), codes.slice(i, i + 20000), descs.slice(i, i + 20000)]);
    let target = 'public.parcels_nc';
    if (!APPLY) { await c.query(`CREATE TEMP TABLE test_nc AS SELECT gid, parcel_id, county, use_code, use_desc FROM public.parcels_nc WHERE county = $1`, [COUNTY]); target = 'test_nc'; }
    const st = async () => (await c.query(`SELECT count(*)::int n, count(*) FILTER (WHERE use_code IS NOT NULL OR use_desc IS NOT NULL)::int has FROM ${target} WHERE county = $1`, [COUNTY])).rows[0];
    const before = await st(); console.log(`before: ${before.n} ${COUNTY} rows, ${before.has} with a use code or description`);
    if (APPLY) {
      const rows = (await c.query(`SELECT p.gid, p.use_code, p.use_desc FROM public.parcels_nc p JOIN t_use t ON t.pid = p.parcel_id WHERE p.county = $1 AND p.use_code IS NULL AND p.use_desc IS NULL`, [COUNTY])).rows;
      const backup = `${__dirname}/nc-county-use-backup-${Date.now()}.csv`;
      fs.writeFileSync(backup, 'gid,use_code,use_desc\n' + rows.map((r) => `${r.gid},${r.use_code ?? ''},${r.use_desc ?? ''}`).join('\n'));
      console.log(`backup of ${rows.length} rows saved: ${backup}`);
      await c.query('BEGIN');
      const r = await c.query(`UPDATE public.parcels_nc p SET use_code = t.code, use_desc = t.descr FROM t_use t WHERE p.county = $1 AND p.use_code IS NULL AND p.use_desc IS NULL AND t.pid = p.parcel_id`, [COUNTY]);
      console.log('UPDATED:', r.rowCount, 'rows'); await c.query('COMMIT');
    } else {
      const r = await c.query(`UPDATE test_nc p SET use_code = t.code, use_desc = t.descr FROM t_use t WHERE p.use_code IS NULL AND p.use_desc IS NULL AND t.pid = p.parcel_id`);
      console.log('would update (test copy):', r.rowCount, 'rows');
    }
    const after = await st(); console.log(`after: ${after.has} of ${after.n} have a use (${(100 * after.has / after.n).toFixed(1)}%)`);
    const d = (await c.query(`SELECT coalesce(use_desc,use_code) w, count(*)::int n FROM ${target} WHERE county = $1 GROUP BY 1 ORDER BY 2 DESC LIMIT 12`, [COUNTY])).rows;
    console.log('top wordings:', d.map((x) => `${x.w}=${x.n}`).join('  '));
    if (!APPLY) console.log(`check: real table still has ${(await c.query(`SELECT count(*) FILTER (WHERE use_code IS NOT NULL OR use_desc IS NOT NULL)::int h FROM public.parcels_nc WHERE county=$1`, [COUNTY])).rows[0].h} ${COUNTY} rows with a use (unchanged by this test)`);
  } catch (e) { try { await c.query('ROLLBACK'); } catch {} throw e; } finally { c.release(); await pool.end(); }
})().catch((e) => { console.error(e); process.exit(1); });
