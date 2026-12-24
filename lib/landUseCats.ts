// Plain land-use categories for the pilot states (NC, TX). Florida keeps its DOR codes.
// Texas: derived from the statewide property class letter (A, B, C ...). North Carolina: from each county's own wording.
export const LAND_USE_CATS = [
  { key: 'residential', label: 'Residential' },
  { key: 'multifamily', label: 'Multifamily' },
  { key: 'vacant', label: 'Vacant land' },
  { key: 'agricultural', label: 'Agricultural / rural' },
  { key: 'commercial', label: 'Commercial' },
  { key: 'industrial', label: 'Industrial' },
  { key: 'exempt', label: 'Exempt / government' },
  { key: 'other', label: 'Other' },
] as const;
/** Hawaii has its own list (the free Hawaii data is a tax class, not a use code). "single_family_est" is an ESTIMATE: residential class, a building, no condo units, not government. */
export const HI_LAND_USE_CATS = [
  { key: 'single_family_est', label: 'Single-family (estimated)' },
  { key: 'condo', label: 'Condo / townhouse' },
  { key: 'multifamily', label: 'Multifamily / apartment' },
  { key: 'vacant', label: 'Vacant land' },
  { key: 'agricultural', label: 'Agricultural' },
  { key: 'commercial', label: 'Commercial' },
  { key: 'industrial', label: 'Industrial' },
  { key: 'hotel', label: 'Hotel / resort / timeshare' },
  { key: 'conservation', label: 'Conservation' },
  { key: 'other', label: 'Other (government, utility, unknown)' },
] as const;
/** Every category key any state accepts (what the request validation allows). */
export const ALL_LAND_USE_CAT_KEYS = Array.from(new Set([...LAND_USE_CATS.map((c) => c.key), ...HI_LAND_USE_CATS.map((c) => c.key)])) as [string, ...string[]];
export type LandUseCat = (typeof LAND_USE_CATS)[number]['key'];
export const LAND_USE_CAT_KEYS = LAND_USE_CATS.map((c) => c.key) as [LandUseCat, ...LandUseCat[]];
