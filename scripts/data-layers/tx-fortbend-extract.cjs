// Fort Bend CAD "Orion Certified Export" (Tyler Orion; <date>_PropertyExport.txt is a plain comma-separated file with a header row) -> the TSV tx-pacs-use.cjs reads.
// Columns used: PropertyQuickRefID (R112919 -> our parcel_id 112919; PropertyNumber equals our alt_key), StateCodeLand, StateCodeImp.
// Only R accounts are kept (M = mobile home only, P/N/A etc. are personal property or other and are not land).
// Usage: node scripts/data-layers/tx-fortbend-extract.cjs <..._PropertyExport.txt> codes.tsv
const fs = require('fs');
function split(l) { const r = []; let c = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"') { if (l[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"') q = true; else if (ch === ',') { r.push(c); c = ''; } else c += ch; } r.push(c); return r; }
const lines = fs.readFileSync(process.argv[2], 'latin1').split(/\r?\n/).filter(Boolean);
const h = split(lines[0]); const q = h.indexOf('PropertyQuickRefID'), L = h.indexOf('StateCodeLand'), I = h.indexOf('StateCodeImp');
if (q < 0 || L < 0 || I < 0) throw new Error('unexpected header');
const seen = new Map();
for (const l of lines.slice(1)) {
  const f = split(l); const ref = (f[q] || '').trim(); if (!/^R\d+$/.test(ref)) continue;
  const land = (f[L] || '').trim().toUpperCase(), imp = (f[I] || '').trim().toUpperCase(); if (!land && !imp) continue;
  if (!seen.has(ref)) seen.set(ref, [land, imp]);
}
fs.writeFileSync(process.argv[3] || 'codes.tsv', [...seen].map(([ref, [land, imp]]) => `${ref.slice(1)}\tR\t${land}\t${imp}`).join('\n') + '\n');
console.log('accounts', seen.size);
