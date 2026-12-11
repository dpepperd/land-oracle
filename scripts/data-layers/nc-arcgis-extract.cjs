// NC counties whose public ArcGIS service has a use class: Lenoir, Yancey, Washington. Pulls the service, joins it to OUR rows in public.parcels_nc (read-only),
// and writes the TSV nc-county-use.cjs reads: parcel_id \t use_code \t use_desc (parcel_id = OURS).
// Usage: node scripts/data-layers/nc-arcgis-extract.cjs <lenoir|yancey|washington> codes.tsv
// Wording rules (so existing category rules in nc-use-classify.cjs apply, and vacant lots are not mislabeled):
//  - Lenoir: county class "RES - IMP", "AGR - VAC", "GOVERNMENT" ... written with the abbreviations spelled out (RES->RESIDENTIAL, AGR->AGRICULTURAL, COMM->COMMERCIAL, IMP->IMPROVED, VAC->VACANT).
//  - Yancey: STATE_CLAS (numeric, no published legend) is stored as use_code; the letter class (R/A/E/C/I) as the word. "R" includes vacant lots, so R is only written where our row has a building value.
//  - Washington: PropertyType (R/C/I) / TypeUse exist for improved parcels only; written as RESIDENTIAL/COMMERCIAL/INDUSTRIAL (+ TypeUse). PropertyClass (numeric, no legend) stored as use_code.
require('dotenv').config({ path: '.env.local', quiet: true });
const fs = require('fs'); const { Pool } = require('pg');
const county = process.argv[2]; const out = process.argv[3];
const CFG = {
  lenoir: { name: 'Lenoir', url: 'https://services3.arcgis.com/nJbIFHiSnaX0z0hS/arcgis/rest/services/LenoirNC_Parcels_Zoning_Addressing/FeatureServer/6', page: 1000, fields: 'NC_PIN,RoutingNum,Descriptio' },
  yancey: { name: 'Yancey', url: 'https://gis.yanceycountync.org/server/rest/services/OperationalLayers2025/MapServer/0', page: 1000, fields: 'PIN,STATE_CLAS,CLASS,CURRENT_BLDG_VALUE' },
  washington: { name: 'Washington', url: 'https://services6.arcgis.com/hBMRLv0wWV0IhJ8I/arcgis/rest/services/Washington_Service/FeatureServer/9', page: 1000, fields: 'parcels_nc,Pin,PropertyClass,TypeUse,PropertyType' },
  onslow: { name: 'Onslow', url: 'https://gismaps.onslowcountync.gov/server/rest/services/WEB_PUBLICATIONS/County_Map_Layers/MapServer/0', page: 2000, fields: 'PARID,PIN,ALTID,PROPERTYTYPE,STRUCTURESTYLE,COM_DESCR' },
  jackson: { name: 'Jackson', url: 'https://gis.jacksonnc.org/jcgis/rest/services/Tax_Admin/Appraisal/MapServer/0', page: 2000, fields: 'PIN,SegType,SegDesc,TotBldgValue,Value' },
  davie: { name: 'Davie', url: 'https://gis.daviecountync.gov/server/rest/services/Parcels/MapServer/7', page: 2000, fields: 'NCPIN,ImprovementType,TR1Category,ParcelBuildingValue' },
  beaufort: { name: 'Beaufort', url: 'https://services.gis.nc.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1', page: 5000, fields: 'altparno,parusedsc2', where: "cntyname='Beaufort' AND parusedsc2 IS NOT NULL AND parusedsc2<>''" },
}[county];
if (!CFG || !out) { console.error('usage: nc-arcgis-extract.cjs <lenoir|yancey|washington|jackson|davie|beaufort> codes.tsv'); process.exit(1); }
const n = (s) => String(s == null ? '' : s).trim();
async function pull() {
  const meta = await (await fetch(CFG.url + '?f=json')).json(); const oid = meta.fields.find((f) => f.type === 'esriFieldTypeOID').name; const P = Math.min(CFG.page, meta.maxRecordCount || CFG.page);
  const rows = [];
  for (let off = 0; ; off += P) {
    const u = `${CFG.url}/query?where=${encodeURIComponent(CFG.where || '1=1')}&outFields=${CFG.fields}&returnGeometry=false&orderByFields=${oid}&resultOffset=${off}&resultRecordCount=${P}&f=json`;
    let j; for (let t = 0; t < 4; t++) { try { j = await (await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0' } })).json(); if (j.features) break; } catch {} await new Promise((s) => setTimeout(s, 3000)); }
    if (!j || !j.features) throw new Error('bad page at ' + off + ': ' + JSON.stringify(j).slice(0, 200));
    rows.push(...j.features.map((f) => f.attributes)); if (j.features.length < P && !j.exceededTransferLimit) break;
  }
  return rows;
}
(async () => {
  const svc = await pull(); console.log('service rows', svc.length);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL.replace(/([?&])sslmode=[^&]*&?/, '$1').replace(/[?&]$/, ''), ssl: { rejectUnauthorized: false }, max: 1 });
  const db = (await pool.query("select parcel_id, alt_key, improvement_value from public.parcels_nc where county = $1", [CFG.name])).rows; await pool.end();
  const res = new Map(); let unmatched = 0, skipped = 0;
  const put = (id, code, desc) => { if (!res.has(id)) res.set(id, [code || '', desc || '']); };
  if (county === 'lenoir') {
    const exp = (s) => n(s).toUpperCase().replace(/\bRES\b/g, 'RESIDENTIAL').replace(/\bAGR\b/g, 'AGRICULTURAL').replace(/\bCOMM\b/g, 'COMMERCIAL').replace(/\bIMP\b/g, 'IMPROVED').replace(/\bVAC\b/g, 'VACANT').replace(/\s+-\s+/g, ' - ');
    const byPin = new Map(), byRoute = new Map(); for (const r of svc) { if (!n(r.Descriptio)) continue; byPin.set(n(r.NC_PIN), r); if (n(r.RoutingNum)) byRoute.set(n(r.RoutingNum), r); }
    for (const d of db) { const r = byPin.get(d.parcel_id) || (/^OID/.test(d.parcel_id) && d.alt_key ? byRoute.get(n(d.alt_key)) : null); if (!r) { unmatched++; continue; } put(d.parcel_id, '', exp(r.Descriptio)); }
  } else if (county === 'onslow') {
    const byAlt = new Map(), byPar = new Map(); for (const r of svc) { if (n(r.ALTID)) byAlt.set(n(r.ALTID), r); if (n(r.PARID)) byPar.set(n(r.PARID), r); }
    for (const d of db) { const r = byAlt.get(d.parcel_id) || byPar.get(n(d.alt_key)) || byPar.get(d.parcel_id); if (!r) { unmatched++; continue; }
      const t = n(r.PROPERTYTYPE).toUpperCase(), st = n(r.STRUCTURESTYLE).toUpperCase(), cd = n(r.COM_DESCR).toUpperCase(); let w = null;
      if (cd) w = 'COMMERCIAL - ' + cd; else if (t === 'R' && st) w = 'RESIDENTIAL - ' + st; else if (t === 'C') w = 'COMMERCIAL'; else if (t === 'I') w = 'INDUSTRIAL'; else if (t === 'V') w = 'VACANT';
      if (!w) { skipped++; continue; } put(d.parcel_id, t, w); }
  } else if (county === 'beaufort') {
    const m = new Map(svc.map((r) => [n(r.altparno), n(r.parusedsc2).toUpperCase()]));
    for (const d of db) { const w = m.get(d.parcel_id); if (!w) { unmatched++; continue; } put(d.parcel_id, '', w); }
  } else if (county === 'davie') {
    const W = { R: 'RESIDENTIAL', C: 'COMMERCIAL', I: 'INDUSTRIAL', E: 'EXEMPT' };
    const m = new Map(svc.filter((r) => n(r.NCPIN)).map((r) => [n(r.NCPIN), r]));
    for (const d of db) { const r = m.get(d.parcel_id) || m.get(n(d.alt_key)); if (!r) { unmatched++; continue; } const c = n(r.TR1Category).toUpperCase(); const w = W[c]; if (!w || (c === 'R' && !(Number(r.ParcelBuildingValue) > 0))) { skipped++; continue; } put(d.parcel_id, n(r.ImprovementType), w); }
  } else if (county === 'jackson') {
    const best = new Map(); for (const r of svc) { const k = n(r.PIN); if (!k) continue; const o = best.get(k); if (!o || Number(r.Value) > Number(o.Value)) best.set(k, r); }
    for (const d of db) { const r = best.get(d.parcel_id) || best.get(n(d.alt_key)); if (!r) { unmatched++; continue; } const t = n(r.SegType), desc = n(r.SegDesc).toUpperCase(); let w = null;
      if (t === '0198') w = 'CEMETERY'; else if (t === '0400') w = 'AGRICULTURAL - FORESTRY';
      else if (/^01/.test(t) && t !== '0199') w = Number(r.TotBldgValue) > 0 ? 'RESIDENTIAL - ' + desc : null;
      else if (/^05/.test(t) && t !== '0599') w = 'COMMERCIAL - ' + desc; else if (/^06/.test(t)) w = 'INDUSTRIAL - ' + desc;
      if (!w) { skipped++; continue; } put(d.parcel_id, t, w); }
  } else if (county === 'yancey') {
    const W = { R: 'RESIDENTIAL', A: 'AGRICULTURAL', E: 'EXEMPT', C: 'COMMERCIAL', I: 'INDUSTRIAL' };
    const byPin = new Map(svc.filter((r) => n(r.PIN)).map((r) => [n(r.PIN), r]));
    for (const d of db) { const r = byPin.get(d.parcel_id); if (!r) { unmatched++; continue; } const c = n(r.CLASS).toUpperCase(); const w = W[c]; if (!w) { skipped++; continue; }
      if (c === 'R' && !(Number(r.CURRENT_BLDG_VALUE) > 0)) { skipped++; continue; } put(d.parcel_id, n(r.STATE_CLAS), w); }
  } else {
    const W = { R: 'RESIDENTIAL', C: 'COMMERCIAL', I: 'INDUSTRIAL' };
    const byPin = new Map(svc.filter((r) => n(r.Pin)).map((r) => [n(r.Pin), r])); const byPid = new Map(svc.filter((r) => n(r.parcels_nc)).map((r) => [n(r.parcels_nc), r]));
    for (const d of db) { const r = byPid.get(d.parcel_id) || byPin.get(n(d.alt_key)); if (!r) { unmatched++; continue; } const tu0 = n(r.TypeUse).toUpperCase(); const w = /^(MOBILE|SGL FAM|2 FAMILY|RES)/.test(tu0) ? 'RESIDENTIAL' : W[n(r.PropertyType).toUpperCase()]; if (!w) { skipped++; continue; }
      const tu = n(r.TypeUse); put(d.parcel_id, n(r.PropertyClass), tu ? `${w} - ${tu.toUpperCase()}` : w); }
  }
  fs.writeFileSync(out, [...res].map(([id, [c, d]]) => `${id}\t${c}\t${d}`).join('\n') + '\n');
  console.log(`our rows ${db.length}; written ${res.size}; not matched to the service ${unmatched}; skipped (no usable class) ${skipped}`);
})().catch((e) => { console.error(e); process.exit(1); });
