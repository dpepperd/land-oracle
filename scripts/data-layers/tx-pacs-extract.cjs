// Step 1 for tx-pacs-use.cjs: pull property ID + state class codes out of a PACS-layout appraisal export (APPRAISAL_INFO.TXT / PROP.TXT, fixed width).
// Streams the file, so a multi-GB export needs no disk space:
//   unzip -p roll.zip PROP.TXT | node scripts/data-layers/tx-pacs-extract.cjs codes.tsv
// Positions (from the PACS Export Layout, same in 8.0.33 and 8.0.34): prop_id 1-12, prop_type_cd 13-17, imprv_state_cd 2732-2741, land_state_cd 2742-2751.
// Check the first lines before trusting a new county: the codes must look like A1, C1, F1 ... and the record length must be the same across lines.
const rl = require('readline').createInterface({ input: process.stdin, crlfDelay: Infinity });
const out = require('fs').createWriteStream(process.argv[2] || 'codes.tsv');
const seen = new Set(); let n = 0;
rl.on('line', (l) => {
  if (l.length < 2760) return;
  const id = String(parseInt(l.slice(0, 12), 10));
  if (seen.has(id)) return; seen.add(id);
  n++; out.write(`${id}\t${l.slice(12, 17).trim()}\t${l.slice(2741, 2751).trim()}\t${l.slice(2731, 2741).trim()}\n`);
});
rl.on('close', () => { out.end(); console.log('accounts', n); });
