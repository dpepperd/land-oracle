// Carteret County (NC) land use from the county's public ArcGIS parcel service (Layers/Parceldata, layer 0): PIN15 (= our parcel_id), Use_code, Use_desc.
// Writes the TSV nc-county-use.cjs reads: parcel_id \t use_code \t use_desc. Read-only requests, no login.
// Usage: node scripts/data-layers/nc-carteret-extract.cjs codes.tsv
const fs = require('fs');
const L = 'https://arcgisweb.carteretcountync.gov/arcgis/rest/services/Layers/Parceldata/MapServer/0/query';
(async () => {
  const rows = new Map(); const PAGE = 5000;
  for (let off = 0; ; off += PAGE) {
    const u = `${L}?where=1%3D1&outFields=PIN15,Use_code,Use_desc&returnGeometry=false&orderByFields=OBJECTID&resultOffset=${off}&resultRecordCount=${PAGE}&f=json`;
    let j; for (let t = 0; t < 4; t++) { try { j = await (await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0' } })).json(); if (j.features) break; } catch {} await new Promise((s) => setTimeout(s, 3000)); }
    if (!j || !j.features) throw new Error('bad page at offset ' + off + ': ' + JSON.stringify(j).slice(0, 200));
    for (const f of j.features) { const a = f.attributes; const id = (a.PIN15 || '').trim(); const code = (a.Use_code || '').trim(), desc = (a.Use_desc || '').trim(); if (id && (code || desc) && !rows.has(id)) rows.set(id, [code, desc]); }
    if (j.features.length < PAGE && !j.exceededTransferLimit) break;
  }
  fs.writeFileSync(process.argv[2] || 'codes.tsv', [...rows].map(([id, [c, d]]) => `${id}\t${c}\t${d}`).join('\n') + '\n');
  console.log('parcels with a use', rows.size);
})().catch((e) => { console.error(e); process.exit(1); });
