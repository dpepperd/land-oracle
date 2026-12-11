// Williamson CAD (data.wcad.org, Socrata open-data portal, no download needed): joins two public datasets and writes the TSV tx-pacs-use.cjs reads.
//   Property - Preliminary (553d-hn26): propertyid -> quickrefid (R123456 = our parcel_id), propertytypekey (RP = real property)
//   TSGLand - Preliminary (7zhv-cmeg): land segments per propertyid with fstatecode (A1, C1 ...)
// A property with several land segments gets all its distinct codes (e.g. "A1 C1"); the matcher only calls it vacant when every code is a C class.
// Usage: node scripts/data-layers/tx-williamson-extract.cjs codes.tsv
const fs = require('fs');
const BASE = 'https://data.wcad.org/resource/';
async function pull(id, select, where) {
  const rows = []; const PAGE = 50000;
  for (let off = 0; ; off += PAGE) {
    const u = `${BASE}${id}.json?$select=${encodeURIComponent(select)}${where ? '&$where=' + encodeURIComponent(where) : ''}&$order=:id&$limit=${PAGE}&$offset=${off}`;
    let r; for (let t = 0; t < 4; t++) { r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0' } }); if (r.ok) break; await new Promise((s) => setTimeout(s, 3000 * (t + 1))); }
    if (!r.ok) throw new Error(`${id} offset ${off}: HTTP ${r.status}`);
    const page = await r.json(); rows.push(...page); if (page.length < PAGE) break;
  }
  return rows;
}
(async () => {
  const props = await pull('553d-hn26', 'propertyid,quickrefid,propertytypekey', "propertytypekey='RP'");
  const q = new Map(props.map((p) => [p.propertyid, p.quickrefid]));
  console.log('real-property accounts', q.size);
  const land = await pull('7zhv-cmeg', 'propertyid,fstatecode');
  const codes = new Map();
  for (const l of land) { const c = (l.fstatecode || '').trim().toUpperCase(); if (!c) continue; const s = codes.get(l.propertyid) || new Set(); s.add(c); codes.set(l.propertyid, s); }
  const out = fs.createWriteStream(process.argv[2] || 'codes.tsv'); let n = 0;
  for (const [pid, set] of codes) { const id = q.get(pid); if (!id) continue; n++; out.write(`${id}\tR\t${[...set].join(' ')}\t\n`); }
  out.end(); console.log('land segments', land.length, 'accounts with a class', n);
})().catch((e) => { console.error(e); process.exit(1); });
