// Can this account save a lead or a note on this parcel? Only for a parcel that exists and sits in a county the plan covers.
// Keeps stray keys (invented, or from counties the plan does not include) out of the leads and notes tables. Admins can use any
// real parcel in any state (the NC, TX and HI pilots are admin-only), so they skip the county check.
import pool from '@/lib/db';
import { getEntitlements } from '@/lib/entitlements';
import { filterAllowedCounties } from '@/lib/counties';

export type ParcelAccess = { ok: true } | { ok: false; status: 400 | 403 | 404; message: string };

const NOT_FOUND: ParcelAccess = { ok: false, status: 404, message: 'That parcel was not found.' };
const NOT_ON_PLAN: ParcelAccess = { ok: false, status: 403, message: 'That parcel is in a county your plan does not include.' };

export async function checkParcelAccess(clerkId: string, parcelKey: string): Promise<ParcelAccess> {
  if (!/^(FL|NC|TX|HI)-[A-Za-z0-9._-]{2,70}$/.test(parcelKey)) return NOT_FOUND;
  let ent;
  try { ent = await getEntitlements(clerkId); } catch { return { ok: false, status: 404, message: 'Account is still being set up. Please retry in a moment.' }; }

  if (parcelKey.startsWith('FL-')) {
    const row = (await pool.query('SELECT county FROM parcels_current_all WHERE parcel_key = $1 LIMIT 1', [parcelKey])).rows[0];
    if (!row) return NOT_FOUND;
    if (ent.isAdmin || ent.counties === 'all') return { ok: true };
    return filterAllowedCounties([row.county], ent.counties).length > 0 ? { ok: true } : NOT_ON_PLAN;
  }

  // North Carolina and Texas are admin-only pilots.
  if (!ent.isAdmin) return NOT_ON_PLAN;
  const view = parcelKey.startsWith('NC-') ? 'parcels_nc_current' : parcelKey.startsWith('HI-') ? 'parcels_hi_current' : 'parcels_tx_current'; // fixed names, never user input
  const row = (await pool.query(`SELECT 1 FROM ${view} WHERE parcel_key = $1 LIMIT 1`, [parcelKey])).rows[0];
  return row ? { ok: true } : NOT_FOUND;
}
