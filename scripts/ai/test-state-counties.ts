// Pure checks for the multi-state county keys (no database). npx tsx scripts/ai/test-state-counties.ts
import { countyKey, parseCountyKey, normalizeCountyKey, selectedNamesFor, floridaOnly, countyLabel, isPilotCountyKey } from '../../lib/stateCounties';
const r: string[] = [];
const check = (n: string, ok: boolean) => r.push(`${ok ? 'PASS' : 'FAIL'}  ${n}`);
check('Florida stays a plain name', countyKey('FL', 'Clay') === 'Clay');
check('NC/TX get a prefix', countyKey('NC', 'Clay') === 'NC:Clay' && countyKey('TX', 'Clay') === 'TX:Clay');
check('Clay in three states never collides', new Set(['Clay', 'NC:Clay', 'TX:Clay']).size === 3);
check('parse round-trips', JSON.stringify(parseCountyKey('TX:Harris')) === '{"state":"TX","name":"Harris"}' && parseCountyKey('Clay').state === 'FL');
check('normalize: real counties', normalizeCountyKey('NC:wake') === 'NC:Wake' && normalizeCountyKey('TX:Harris') === 'TX:Harris' && normalizeCountyKey('clay') === 'Clay');
check('normalize: St. = Saint (Florida)', normalizeCountyKey('St. Johns') === normalizeCountyKey('Saint Johns') && normalizeCountyKey('St. Johns') !== null);
check('normalize: rejects unknowns', normalizeCountyKey('NC:Nowhere') === null && normalizeCountyKey('TX:Wake') === null && normalizeCountyKey('Wake') === null && normalizeCountyKey('') === null);
const stored = ['Clay', 'NC:Wake', 'TX:Harris', 'TX:Bexar'];
check('selectedNamesFor', selectedNamesFor(stored, 'TX').join() === 'Harris,Bexar' && selectedNamesFor(stored, 'NC').join() === 'Wake' && selectedNamesFor(stored, 'FL').join() === 'Clay');
check('floridaOnly drops NC/TX keys', floridaOnly(stored).join() === 'Clay');
check('isPilotCountyKey', isPilotCountyKey('NC:Wake') && !isPilotCountyKey('Clay'));
check('countyLabel', countyLabel('Clay') === 'Clay' && countyLabel('NC:Wake') === 'Wake, NC');
check('HI prefix, round trip, normalize', countyKey('HI', 'Maui') === 'HI:Maui' && JSON.stringify(parseCountyKey('HI:Maui')) === '{"state":"HI","name":"Maui"}' && normalizeCountyKey('HI:maui') === 'HI:Maui' && normalizeCountyKey('HI:Oahu') === 'HI:Honolulu' && normalizeCountyKey('HI:Kauai') === null && normalizeCountyKey('HI:Wake') === null);
check('HI keys are pilot keys and not Florida', isPilotCountyKey('HI:Maui') && floridaOnly(['Clay', 'HI:Maui']).join() === 'Clay' && countyLabel('HI:Maui') === 'Maui, HI');
console.log(r.join('\n')); const f = r.filter((l) => l.startsWith('FAIL')).length; console.log(`\n${r.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0);
