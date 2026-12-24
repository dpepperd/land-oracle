// County selections across states. A plan's county allowance counts counties in ANY state (Scout 5, Pro 15, add-ons $39 each).
// Storage needs NO database change: Florida counties stay exactly as they always were (plain name, e.g. "Clay"); North Carolina and Texas
// counties are stored with a state prefix ("NC:Clay", "TX:Clay"), so counties that share a name (Clay, Washington, Union, ...) never collide.
// Safe for browser and server (pure).
import { FLORIDA_COUNTIES, canonCounty } from '@/lib/counties';
import { NC_COUNTY_NAMES, ncCountyCode, ncCountyName } from '@/lib/ncStates';
import { TX_COUNTY_NAMES, txCountyCode, txCountyName } from '@/lib/txStates';
import { HI_COUNTY_NAMES, hiCountyCode, hiCountyName } from '@/lib/hiStates';

export type CountyState = 'FL' | 'NC' | 'TX' | 'HI';
export const COUNTY_STATES: readonly CountyState[] = ['FL', 'NC', 'TX', 'HI'];
export const STATE_LABEL: Record<CountyState, string> = { FL: 'Florida', NC: 'North Carolina', TX: 'Texas', HI: 'Hawaii' };

/** Counties of a state (display names). */
export const countyNamesFor = (state: CountyState): string[] => (state === 'NC' ? NC_COUNTY_NAMES : state === 'TX' ? TX_COUNTY_NAMES : state === 'HI' ? HI_COUNTY_NAMES : [...FLORIDA_COUNTIES]);

/** The value stored for a county selection. Florida stays a plain name. */
export const countyKey = (state: CountyState, name: string): string => (state === 'FL' ? name : `${state}:${name}`);

/** Split a stored value into its state and county name. A value without a recognised prefix is Florida. */
export function parseCountyKey(key: string): { state: CountyState; name: string } {
  const m = /^(NC|TX|HI):(.+)$/.exec(String(key));
  return m ? { state: m[1] as CountyState, name: m[2] } : { state: 'FL', name: String(key) };
}

/** True for a North Carolina or Texas selection. */
export const isPilotCountyKey = (key: string): boolean => parseCountyKey(key).state !== 'FL';

/** Canonical stored value for a user-supplied key, or null if it is not a real county of that state. */
export function normalizeCountyKey(key: string): string | null {
  const { state, name } = parseCountyKey(key);
  if (state === 'NC') { const code = ncCountyCode(name); const n = code === null ? null : ncCountyName(code); return n ? countyKey('NC', n) : null; }
  if (state === 'TX') { const code = txCountyCode(name); const n = code === null ? null : txCountyName(code); return n ? countyKey('TX', n) : null; }
  if (state === 'HI') { const code = hiCountyCode(name); const n = code === null ? null : hiCountyName(code); return n ? countyKey('HI', n) : null; }
  const fl = FLORIDA_COUNTIES.find((c) => canonCounty(c) === canonCounty(name));
  return fl ?? null;
}

/** The county names a user has selected in one state, from the stored list. */
export const selectedNamesFor = (stored: string[], state: CountyState): string[] => stored.map(parseCountyKey).filter((k) => k.state === state).map((k) => k.name);

/** Only the Florida selections (what the Florida search and the AI Analyst may use). */
export const floridaOnly = (stored: string[]): string[] => stored.filter((k) => !isPilotCountyKey(k));

/** Same as floridaOnly, but passes 'all' (statewide, enterprise, admin) through. */
export const floridaOnlyOrAll = (stored: string[] | 'all'): string[] | 'all' => (stored === 'all' ? 'all' : floridaOnly(stored));

/** Short label for a stored selection: "Clay" for Florida, "Clay, NC" / "Harris, TX" for the other states. */
export function countyLabel(key: string): string {
  const { state, name } = parseCountyKey(key);
  return state === 'FL' ? name : `${name}, ${state}`;
}
