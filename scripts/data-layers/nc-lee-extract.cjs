// Lee County (NC): PARTIAL land use from the county's public ArcGIS service (Appraisal/APPRAISAL, layer 0 Parcels). It has no use field,
// only dwel_DESCR (dwelling style: CONVENTIONAL, RANCH, MOBILE HOME, CONDO / TOWNHOUSE, DUPLEX / TRIPLEX ...), filled for parcels that have a dwelling (about 62%).
// A parcel with a dwelling is written as "RESIDENTIAL - <style>" (duplex/triplex: "MULTI-FAMILY - ..."); parcels without a dwelling get nothing (unknown: vacant, commercial or other).
// PARID (12 digits) = our parcel_id. Writes the TSV nc-county-use.cjs reads: parcel_id \t use_code \t use_desc. The wording is ours, not the county's.
// Usage: node scripts/data-layers/nc-lee-extract.cjs codes.tsv
const fs = require('fs');
const L = 'https://lee-arcgis.leecountync.gov/arcgis/rest/services/Appraisal/APPRAISAL/MapServer/0/query';
(async () => {
  const rows = new Map(); const PAGE = 1000; let n = 0;
  for (let off = 0; ; off += PAGE) {
    const u = `${L}?where=1%3D1&outFields=PARID,dwel_DESCR&returnGeometry=false&orderByFields=OBJECTID&resultOffset=${off}&resultRecordCount=${PAGE}&f=json`;
    let j; for (let t = 0; t < 4; t++) { try { j = await (await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0' } })).json(); if (j.features) break; } catch {} await new Promise((s) => setTimeout(s, 3000)); }
    if (!j || !j.features) throw new Error('bad page at ' + off + ': ' + JSON.stringify(j).slice(0, 200));
    for (const f of j.features) {
      n++; const id = String(f.attributes.PARID || '').trim(); const d = String(f.attributes.dwel_DESCR || '').trim().toUpperCase(); if (!id || !d || rows.has(id)) continue;
      rows.set(id, /DUPLEX|TRIPLEX/.test(d) ? 'MULTI-FAMILY - ' + d : 'RESIDENTIAL - ' + d);
    }
    if (j.features.length < PAGE && !j.exceededTransferLimit) break;
  }
  fs.writeFileSync(process.argv[2] || 'codes.tsv', [...rows].map(([id, w]) => `${id}\t\t${w}`).join('\n') + '\n');
  console.log('parcels read', n, 'with a dwelling', rows.size);
})().catch((e) => { console.error(e); process.exit(1); });
