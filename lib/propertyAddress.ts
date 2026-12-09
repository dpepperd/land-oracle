/**
 * Property (situs) address for display and export.
 *
 * The county tax roll often holds only a street name for vacant land (no house number). Show everything the roll has:
 * "STREET, CITY, FL ZIP". Never fall back to the OWNER's mailing address: that would label a PO box as the property's address.
 * `address_no_number` is true when there is a street but it does not start with a house number.
 */
export const propertyAddressSql = (a = 'p') => `
  NULLIF(btrim(concat_ws(', ',
    NULLIF(btrim(${a}.phy_addr1), ''),
    NULLIF(btrim(${a}.phy_city), ''),
    CASE WHEN NULLIF(btrim(${a}.phy_addr1), '') IS NOT NULL OR NULLIF(btrim(${a}.phy_city), '') IS NOT NULL
         THEN btrim(concat_ws(' ', 'FL', NULLIF(btrim(${a}.phy_zipcd), ''))) END
  )), '')`;

export const addressNoNumberSql = (a = 'p') =>
  `(NULLIF(btrim(${a}.phy_addr1), '') IS NOT NULL AND ${a}.phy_addr1 !~ '^[[:space:]]*[0-9]')`;

/** What the map popup should say under "Property Address". */
export function describeAddress(address: string | null | undefined, noNumber: boolean | null | undefined): { text: string; note: string | null } {
  const a = (address ?? '').trim();
  if (!a) return { text: 'No address on the tax roll', note: null };
  return { text: a, note: noNumber ? 'No house number on the tax roll' : null };
}

/** Coordinates + Google Maps link for a parcel. Returns null when the point is missing or invalid. */
export function mapLinkFor(lat: unknown, lon: unknown): { label: string; url: string } | null {
  if (lat === null || lat === undefined || lat === '' || lon === null || lon === undefined || lon === '') return null;
  const la = Number(lat), lo = Number(lon);
  if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return null;
  const a = la.toFixed(6), o = lo.toFixed(6);
  return { label: `${a}, ${o}`, url: `https://www.google.com/maps/search/?api=1&query=${a},${o}` };
}
