// Dallas CAD (comma-delimited "Certified Data Files"): reads ACCOUNT_APPRL_YEAR.CSV and writes the TSV tx-pacs-use.cjs reads:
//   ACCOUNT_NUM (17 digits = our parcel_id) \t R \t state class \t (empty)
// Usage: unzip -p DCAD2026_CURRENT.ZIP ACCOUNT_APPRL_YEAR.CSV | node scripts/data-layers/tx-dallas-extract.cjs codes.tsv
// SPTD_CODE is 3 characters (A11, B12, F10 ...); the state class is its first two (A1, B1, F1), the form tx-pacs-use.cjs expects.
// BPP (business personal property) accounts are skipped: they are not land.
const rl = require('readline').createInterface({ input: process.stdin, crlfDelay: Infinity });
const out = require('fs').createWriteStream(process.argv[2] || 'codes.tsv');
function split(l) { const r = []; let cur = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { r.push(cur); cur = ''; } else cur += ch; } r.push(cur); return r; }
let I = null, n = 0, skipped = 0;
rl.on('line', (l) => {
  if (!l) return; const f = split(l);
  if (!I) { const ix = (k) => f.indexOf(k); I = { a: ix('ACCOUNT_NUM'), d: ix('DIVISION_CD'), s: ix('SPTD_CODE') }; if (Object.values(I).some((v) => v < 0)) throw new Error('unexpected header'); return; }
  if ((f[I.d] || '').trim() === 'BPP') { skipped++; return; }
  const code = (f[I.s] || '').trim().toUpperCase().slice(0, 2); if (!code) return;
  n++; out.write(`${f[I.a].trim()}\tR\t${code}\t\n`);
});
rl.on('close', () => { out.end(); console.log('accounts', n, 'BPP skipped', skipped); });
