// Hays CAD "Property Data Export" (quoted CSV, record types in separate files) -> the TSV tx-pacs-use.cjs reads.
//   land file (RecordType 3): QuickRefID, StateCode per land segment (A, C ...)  ; improvement-segment file (RecordType 4): QuickRefID, StateCode per improvement (A1, M1 ...)
// Our parcel_id is the number part of QuickRefID (R100002 -> 100002); only R accounts (real property) are used, M (mobile home only) and others are skipped.
// Usage: node scripts/data-layers/tx-hays-extract.cjs <land.txt> <improvement.txt> codes.tsv
// All distinct codes of a property are kept ("A C"); the matcher calls it vacant only when every code is class C.
const fs = require('fs');
function split(l) { const r = []; let c = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"') { if (l[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"') q = true; else if (ch === ',') { r.push(c); c = ''; } else c += ch; } r.push(c); return r; }
const codes = new Map();
for (const file of [process.argv[2], process.argv[3]]) {
  const lines = fs.readFileSync(file, 'latin1').split(/\r?\n/).filter(Boolean);
  const h = split(lines[0]); const q = h.indexOf('QuickRefID'), s = h.indexOf('StateCode');
  if (q < 0 || s < 0) throw new Error('unexpected header in ' + file);
  for (const l of lines.slice(1)) {
    const f = split(l); const ref = (f[q] || '').trim(); if (!/^R\d+$/.test(ref)) continue;
    const c = (f[s] || '').trim().toUpperCase(); if (!c) continue;
    const id = ref.slice(1); const set = codes.get(id) || new Set(); set.add(c); codes.set(id, set);
  }
}
fs.writeFileSync(process.argv[4] || 'codes.tsv', [...codes].map(([id, set]) => `${id}\tR\t${[...set].join(' ')}\t`).join('\n') + '\n');
console.log('accounts', codes.size);
