// npx tsx scripts/ai/test-cited-keys.ts
import { citedParcelKeys as c } from '../../lib/ai/cited';
let pass = 0, fail = 0;
const check = (n: string, ok: boolean) => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}`); };
check('no links -> empty', c('I found 25 parcels but none match.').length === 0);
check('one link', JSON.stringify(c('Only [33-04-25](parcel:FL-12-33-04-25) qualifies.')) === '["FL-12-33-04-25"]');
check('duplicates collapse, order kept', JSON.stringify(c('[a](parcel:K1) [b](parcel:K2) [a](parcel:K1)')) === '["K1","K2"]');
check('url-encoded key decoded', c('[x](parcel:FL%2012)')[0] === 'FL 12');
check('normal web links ignored', c('[site](https://example.com)').length === 0);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
