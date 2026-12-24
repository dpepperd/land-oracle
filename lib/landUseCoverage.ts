// How complete each Texas / North Carolina county's land-use data is, for honest labels in the county picker and the filters.
// The numbers come from lib/landUseCoverage.generated.ts (re-generate with scripts/ai/gen-land-coverage.cjs after loading a county).
// Florida is not listed: its land use comes from the state tax roll for every county. Pure, safe for browser and server.
import { LAND_USE_COVERAGE_AS_OF, NC_COVERAGE, TX_COVERAGE } from '@/lib/landUseCoverage.generated';
import { ncCountyCode } from '@/lib/ncStates';
import { txCountyCode } from '@/lib/txStates';

export type CoverageLevel = 'good' | 'limited' | 'minimal';
export const GOOD_AT = 90;      // this share or more: full land-use filtering, no warning
export const LIMITED_AT = 50;   // between this and GOOD_AT: works, but a share of parcels has no class
export { LAND_USE_COVERAGE_AS_OF };

/** Percent of the county's parcels that carry a land class, or null for Florida / an unknown county. */
export function countyCoverage(state: 'FL' | 'NC' | 'TX' | 'HI', name: string): number | null {
  if (state === 'TX') { const code = txCountyCode(name); return code === null ? null : (TX_COVERAGE[code] ?? null); }
  if (state === 'NC') { const code = ncCountyCode(name); return code === null ? null : (NC_COVERAGE[code] ?? null); }
  return null;
}

export const coverageLevel = (pct: number): CoverageLevel => (pct >= GOOD_AT ? 'good' : pct >= LIMITED_AT ? 'limited' : 'minimal');

export interface CoverageTag { pct: number; level: CoverageLevel; short: string; long: string }

/** The label for one county, or null when there is nothing to say (Florida, unknown county). */
export function coverageTag(state: 'FL' | 'NC' | 'TX' | 'HI', name: string): CoverageTag | null {
  const pct = countyCoverage(state, name);
  if (pct === null) return null;
  const level = coverageLevel(pct);
  const short = level === 'good' ? `${pct}%` : level === 'limited' ? `Limited ${pct}%` : pct === 0 ? 'No land use' : `Very limited ${pct}%`;
  const long = level === 'good'
    ? `${pct}% of parcels in ${name} have a land-use class.`
    : level === 'limited'
      ? `Only ${pct}% of parcels in ${name} have a land-use class. Land-use filters leave the rest out.`
      : pct === 0
        ? `${name} has no land-use data yet. Search by owner, address, acreage and value instead.`
        : `Only ${pct}% of parcels in ${name} have a land-use class. Land-use filters will miss most parcels there.`;
  return { pct, level, short, long };
}

/** The selected counties whose land use is below the "good" line, weakest first. */
export function weakCounties(state: 'FL' | 'NC' | 'TX' | 'HI', names: string[]): { name: string; tag: CoverageTag }[] {
  return names
    .map((name) => ({ name, tag: coverageTag(state, name) }))
    .filter((x): x is { name: string; tag: CoverageTag } => !!x.tag && x.tag.level !== 'good')
    .sort((a, b) => a.tag.pct - b.tag.pct);
}
