// Texas county land use from the state's StratMap Land Parcels file (TxGIO DataHub, collection 1d33dafb-6e9c-40ac-887d-f4577909ed9b, public domain CC0).
// The state copy carries STAT_LAND_USE (Texas state property class, e.g. A1, F1, "A1,A1") only for counties whose appraisal district sent it.
// Checked 2026-12: Comal 74% filled; Ellis, Parker, Grayson, Midland, Tom Green, Rockwall, Hood, Harrison, Lubbock, Henderson empty.
// Writes the TSV tx-pacs-use.cjs reads: prop_id \t R \t state class \t (blank).
// Usage: node scripts/data-layers/tx-stratmap-extract.cjs <5-digit county FIPS, e.g. 48091> <work-dir> <codes.tsv>
const { execFileSync } = require('child_process');
const fs = require('fs'); const path = require('path');
const [fips, dir, out] = process.argv.slice(2);
if (!/^48\d{3}$/.test(fips || '') || !dir || !out) { console.error('usage: tx-stratmap-extract.cjs <48xxx> <work-dir> <codes.tsv>'); process.exit(1); }
const C = '1d33dafb-6e9c-40ac-887d-f4577909ed9b';
const OGR = process.env.OGR2OGR || 'C:/Program Files/QGIS 3.44.7/bin/ogr2ogr.exe';
fs.mkdirSync(dir, { recursive: true });
const zip = path.join(dir, `lp_${fips}.zip`);
if (!fs.existsSync(zip)) execFileSync('curl', ['-s', '-m', '900', '-L', '-A', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36', '-o', zip, `https://data.geographic.texas.gov/${C}/resources/stratmap26-landparcels_${fips}_lp.zip`]);
execFileSync('unzip', ['-q', '-o', zip, 'shp/*', '-d', dir]);
const shp = fs.readdirSync(path.join(dir, 'shp')).find((f) => f.endsWith('.shp'));
const csv = path.join(dir, `lp_${fips}.csv`);
execFileSync(OGR, ['-f', 'CSV', csv, path.join(dir, 'shp', shp)], { stdio: 'ignore' });
const parse = (l) => { const o = []; let c = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { o.push(c); c = ''; } else c += ch; } o.push(c); return o; };
const lines = fs.readFileSync(csv, 'utf8').split(/\r?\n/); const h = parse(lines[0]);
const pi = h.indexOf('PROP_ID'), si = h.indexOf('STAT_LAND_'); if (pi < 0 || si < 0) throw new Error('columns not found: ' + h.join(','));
const rows = []; let n = 0;
for (const l of lines.slice(1)) { if (!l) continue; n++; const r = parse(l); const id = (r[pi] || '').trim(), s = (r[si] || '').trim(); if (id && s) rows.push(`${id}\tR\t${s}\t`); }
fs.writeFileSync(out, rows.join('\n') + '\n');
console.log(`county file rows ${n}; with a state class ${rows.length}`);
