// Smith CAD "2026 Certified Data - Residential (Real) Property" (CSV, Extract1): ACCOUNT NUM (R231412 = our parcel_id) + USE CODE (state code with 3 characters: A00, C00, F10, XV) -> the TSV tx-pacs-use.cjs reads.
// Usage: node scripts/data-layers/tx-smith-extract.cjs Extract1.csv codes.tsv
// Only the first two characters of USE CODE are kept (A00 -> A0, F10 -> F1), the form tx-pacs-use.cjs expects; the class is the first letter.
const fs = require('fs');
function split(l) { const r = []; let c = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"') { if (l[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"') q = true; else if (ch === ',') { r.push(c); c = ''; } else c += ch; } r.push(c); return r; }
const lines = fs.readFileSync(process.argv[2], 'latin1').split(/\r?\n/).filter(Boolean);
const h = split(lines[0]); const a = h.indexOf('ACCOUNT NUM'), u = h.indexOf('USE CODE');
if (a < 0 || u < 0) throw new Error('unexpected header');
const seen = new Map();
for (const l of lines.slice(1)) { const f = split(l); const id = (f[a] || '').trim(); const c = (f[u] || '').trim().toUpperCase().slice(0, 2); if (id && c && !seen.has(id)) seen.set(id, c); }
fs.writeFileSync(process.argv[3] || 'codes.tsv', [...seen].map(([id, c]) => `${id}\tR\t${c}\t`).join('\n') + '\n');
console.log('accounts', seen.size);
