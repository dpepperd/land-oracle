// Johnson CAD (not PACS layout): reads externalnal.tab (tab separated, header row) and writes the same TSV that tx-pacs-use.cjs reads:
//   id (ACCOUNT, e.g. R000036296 = our parcel_id) \t R \t land_state_cd (LAND PTD) \t imprv_state_cd (BUILDING PTD)
// Usage: unzip -p BATCH_896.all_.zip externalnal.tab | node scripts/data-layers/tx-johnson-extract.cjs codes.tsv
// Accounts can repeat; the first non-empty land and building code seen for an account are kept.
const rl = require('readline').createInterface({ input: process.stdin, crlfDelay: Infinity });
const out = require('fs').createWriteStream(process.argv[2] || 'codes.tsv');
let I = null; const acc = new Map();
rl.on('line', (l) => {
  const f = l.split('\t');
  if (!I) { const ix = (n) => f.indexOf(n); I = { a: ix('ACCOUNT'), b: ix('BUILDING PTD'), l: ix('LAND PTD') }; if (Object.values(I).some((v) => v < 0)) throw new Error('unexpected header: ' + f.slice(0, 5)); return; }
  const id = (f[I.a] || '').trim(); if (!id) return;
  const land = (f[I.l] || '').trim(), imprv = (f[I.b] || '').trim();
  const o = acc.get(id) || { land: '', imprv: '' };
  if (!o.land) o.land = land; if (!o.imprv) o.imprv = imprv; acc.set(id, o);
});
rl.on('close', () => { for (const [id, o] of acc) out.write(`${id}\tR\t${o.land}\t${o.imprv}\n`); out.end(); console.log('accounts', acc.size); });
