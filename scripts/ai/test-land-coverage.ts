// Land-use coverage labels for Texas / North Carolina counties. Pure logic, no database.
//   npx tsx scripts/ai/test-land-coverage.ts
import { countyCoverage, coverageLevel, coverageTag, weakCounties } from '../../lib/landUseCoverage';
import { TX_COUNTY_NAMES } from '../../lib/txStates';
import { NC_COUNTY_NAMES } from '../../lib/ncStates';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); };

check('level lines: 90 good, 89 limited, 50 limited, 49 minimal', coverageLevel(90) === 'good' && coverageLevel(89) === 'limited' && coverageLevel(50) === 'limited' && coverageLevel(49) === 'minimal');
check('Harris TX is good', coverageTag('TX', 'Harris')?.level === 'good');
check('Lubbock TX is limited', coverageTag('TX', 'Lubbock')?.level === 'limited');
check('Henderson TX has no land use data', coverageTag('TX', 'Henderson')?.short === 'No land use');
check('Mecklenburg NC is good', coverageTag('NC', 'Mecklenburg')?.level === 'good');
check('name matching ignores case and "County"', countyCoverage('TX', 'harris county') === countyCoverage('TX', 'Harris'));
check('Florida has no label', coverageTag('FL', 'Clay') === null);
check('unknown county has no label', coverageTag('TX', 'Nowhere') === null);
check('every Texas county in the picker has a number (Donley is not loaded)', TX_COUNTY_NAMES.filter((n) => countyCoverage('TX', n) === null).every((n) => n === 'Donley'));
check('every North Carolina county has a number', NC_COUNTY_NAMES.every((n) => countyCoverage('NC', n) !== null));
const w = weakCounties('TX', ['Harris', 'Lubbock', 'Henderson']);
check('weakCounties drops good ones and sorts weakest first', w.length === 2 && w[0].name === 'Henderson' && w[1].name === 'Lubbock');
check('long text names the county and the percent', (coverageTag('TX', 'Lubbock')?.long ?? '').includes('Lubbock') && (coverageTag('TX', 'Lubbock')?.long ?? '').includes('78%'));

console.log(`\n${pass} passed, ${fail} failed`);
console.log(fail === 0 ? 'ALL PASS' : 'FAILURES');
process.exit(fail === 0 ? 0 : 1);
