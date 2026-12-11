// Montgomery CAD parcels geodatabase (CountyData.gdb, layer Parcel, field stateCd) -> the TSV tx-pacs-use.cjs reads.
// Step 1 (needs GDAL, e.g. from QGIS): ogr2ogr -f CSV pid_state.csv CountyData.gdb -sql "select pid, stateCd from Parcel" -nlt NONE
// Step 2: node scripts/data-layers/tx-montgomery-extract.cjs pid_state.csv codes.tsv
// Our parcel_id is the pid with eight decimals ("298700.00000000"), so the id is built that way.
// stateCd can hold several classes glued together ("C1XV" = vacant + exempt overlay): split into 2-character codes and drop the XV overlay when a real class is present.
const fs = require('fs');
const lines = fs.readFileSync(process.argv[2], 'utf8').split(/\r?\n/).slice(1);
const seen = new Map();
for (const l of lines) {
  if (!l) continue; const [pid, raw] = l.split(','); const s = (raw || '').trim().toUpperCase(); if (!pid || !s) continue;
  let codes = s.match(/.{1,2}/g) || [];
  if (codes.length > 1) codes = codes.filter((c) => c !== 'XV');
  if (!seen.has(pid)) seen.set(pid, codes.join(' '));
}
fs.writeFileSync(process.argv[3] || 'codes.tsv', [...seen].map(([pid, c]) => `${pid}.00000000\tR\t${c}\t`).join('\n') + '\n');
console.log('accounts', seen.size);
