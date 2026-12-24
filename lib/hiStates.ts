// Hawaii (pilot): county list and helpers. Admin-only for now, same as North Carolina and Texas; NOT part of the shared state registry
// (lib/parcels/states), so Florida code paths cannot be affected. County codes are the Hawaii FIPS codes (001 Hawaii, 003 Honolulu, 007 Kauai, 009 Maui).
// Only Honolulu (Oahu) and Maui (Maui, Molokai, Lanai) are loaded into public.parcels_hi. Hawaii County and Kauai County are not loaded yet, so they are not listed.

export const HI_CREDIT = 'Parcel data: City and County of Honolulu and County of Maui GIS (Real Property Assessment). Not a survey. Verify with the county before you transact.';

/** [Hawaii FIPS county code, display name] */
export const HI_COUNTIES: readonly (readonly [number, string])[] = [[3, 'Honolulu'], [9, 'Maui']];

const canon = (s: string) => s.toLowerCase().replace(/\s+county$/, '').replace(/[^a-z]/g, '');
const BY_NAME = new Map(HI_COUNTIES.map(([code, name]) => [canon(name), code]));

/** Hawaii county code for a display name (case/spacing tolerant; "Oahu" is accepted for Honolulu), or null. */
export function hiCountyCode(name: string): number | null {
  const c = canon(name);
  return BY_NAME.get(c === 'oahu' ? 'honolulu' : c) ?? null;
}
export function hiCountyName(code: number): string | null {
  const hit = HI_COUNTIES.find(([c]) => c === code);
  return hit ? hit[1] : null;
}
export const HI_COUNTY_NAMES: string[] = HI_COUNTIES.map(([, n]) => n);
