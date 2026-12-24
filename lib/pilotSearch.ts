// Pilot-state search and CSV export (admin-only), shared by North Carolina and Texas. A separate code path on purpose: Florida's search and export routes
// only dispatch here when the request says state = 'NC', 'TX' or 'HI', so Florida queries are unchanged. Reads the state's view (same column names as Florida's view).
// The search and the export build their filter from the SAME function (buildPilotFilter), so a list on screen and its CSV can never disagree.
import { NextResponse } from 'next/server';
import type { z } from 'zod';
import pool from '@/lib/db';
import { getEntitlements, trackExport } from '@/lib/entitlements';
import { canUsePilotStates } from '@/lib/pilotAccess';
import { selectedNamesFor } from '@/lib/stateCounties';
import { absenteeSqlFor, addSellerSignalConditions } from '@/lib/sellerSignals';
import type { searchSchema } from '@/lib/validation';
import { addressPattern, likePattern } from '@/lib/searchText';
import { toCSV } from '@/lib/csv';

type SearchBody = z.infer<typeof searchSchema>;
/** The filter fields both the search and the export accept (the export has no `limit`). */
type FilterBody = Omit<SearchBody, 'limit'> & { limit?: number };

/** What differs between pilot states. */
export interface PilotConfig {
  state: 'NC' | 'TX' | 'HI';
  /** Full state name, for messages. */
  label: string;
  /** The state's search view. A fixed string from our own config, never user input. */
  view: string;
  countyCode: (name: string) => number | null;
  credit: string;
  /** Does the roll carry a sale date? Texas does not, so the no-sale filter is ignored there. */
  hasSaleDate: boolean;
  /** Does the view carry a lu_cat (land-use category) column? */
  hasUseCat?: boolean;
  /** The view has is_condo_master (Hawaii). Owner-based filters then skip condo master records, whose owner is the association. */
  hasCondoMaster?: boolean;
}

const EMPTY = { geojson: { type: 'FeatureCollection', features: [] }, list: [], count: 0 };

/**
 * Pilot gate. Who may use NC/TX/HI is set by PILOT_STATES_OPEN_TO (see lib/pilotAccess.ts). Admins may search every county; everyone else only the counties
 * they picked for this state (a county in any state counts toward the plan's allowance). Returns the refusal, or the body narrowed to the allowed counties.
 */
async function scope<B extends { counties?: string[] }>(cfg: PilotConfig, body: B, userId: string): Promise<{ response: NextResponse } | { body: B }> {
  let ent;
  try { ent = await getEntitlements(userId); } catch { ent = null; }
  if (!ent || !canUsePilotStates(ent)) return { response: NextResponse.json({ error: 'state_not_available', message: `${cfg.label} is not available yet.` }, { status: 403 }) };
  if (ent.isAdmin || ent.counties === 'all') return { body };
  const mine = selectedNamesFor(ent.counties, cfg.state);
  if (mine.length === 0) return { response: NextResponse.json({ error: 'county_required', needsCounties: true, message: `Pick your ${cfg.label} counties first. Counties in any state count toward your plan's county allowance.` }, { status: 403 }) };
  const mineCodes = new Set(mine.map((n) => cfg.countyCode(n)).filter((n): n is number => n !== null));
  if (body.counties && body.counties.length > 0) {
    const ok = body.counties.filter((c) => { const code = cfg.countyCode(c); return code !== null && mineCodes.has(code); });
    if (ok.length === 0) return { response: NextResponse.json({ error: 'county_not_included', message: `That county is not one of your ${cfg.label} counties. Change your counties to search it.` }, { status: 403 }) };
    return { body: { ...body, counties: ok } };
  }
  return { body: { ...body, counties: mine } };
}

type Filter = { kind: 'ok'; conditions: string[]; values: any[]; valIdx: number } | { kind: 'empty' } | { kind: 'error'; response: NextResponse };

/** Turns the request's filters into SQL conditions on the state's view (alias p). One place, used by the search and the export. */
function buildPilotFilter(cfg: PilotConfig, body: FilterBody): Filter {
  const { counties, acreageMin, acreageMax, marketValueMin, marketValueMax, minLat, maxLat, minLon, maxLon, spatialShape, ownerType,
    absentee, noSaleYears, vacantOnly, parcelId, address, useCats } = body as FilterBody & { vacantOnly?: boolean; useCats?: string[] };

  const values: any[] = [];
  const conditions: string[] = ['1=1'];
  let valIdx = 1;
  let hasSpatial = false; // set when a drawn area or map box narrows the search
  const text = parcelId && parcelId.trim() ? { kind: 'id' as const, value: parcelId.trim() } : address && address.trim() ? { kind: 'address' as const, value: address.trim() } : null;

  // Counties (the state's FIPS codes). Unknown names are ignored; if the user picked counties but none are valid, there is nothing to search.
  let coNos: number[] = [];
  if (counties && counties.length > 0) {
    coNos = counties.map((c) => cfg.countyCode(c)).filter((n): n is number => n !== null);
    if (coNos.length === 0) return { kind: 'empty' };
  }

  if (text) {
    if (coNos.length === 0) return { kind: 'error', response: NextResponse.json({ error: 'county_required', message: 'Pick a county first to search by parcel ID or address.' }, { status: 400 }) };
    conditions.push(text.kind === 'id'
      ? `(p.parcel_id ILIKE $${valIdx} OR p.alt_key ILIKE $${valIdx})`
      : `(p.phy_addr1 ILIKE $${valIdx} OR p.own_addr1 ILIKE $${valIdx})`);
    values.push(text.kind === 'address' ? addressPattern(text.value) : likePattern(text.value)); // wildcards typed by the user are taken literally (the 3-character minimum is checked in the route)
    valIdx++;
  } else {
    if (vacantOnly) conditions.push('p.likely_vacant');
    if (cfg.hasUseCat && useCats?.length) { conditions.push(`p.lu_cat = ANY($${valIdx}::text[])`); values.push(useCats); valIdx++; }
    if (acreageMin !== undefined) { conditions.push(`p.acreage >= $${valIdx}`); values.push(acreageMin); valIdx++; }
    if (acreageMax !== undefined) { conditions.push(`p.acreage <= $${valIdx}`); values.push(acreageMax); valIdx++; }
    if (marketValueMin !== undefined) { conditions.push(`p.jv >= $${valIdx}`); values.push(marketValueMin); valIdx++; }
    if (marketValueMax !== undefined) { conditions.push(`p.jv <= $${valIdx}`); values.push(marketValueMax); valIdx++; }

    // Drawn area (polygon, or circle) or bounding box
    hasSpatial = false;
    if (spatialShape && typeof spatialShape === 'object' && Object.keys(spatialShape).length > 0) {
      const geom = (spatialShape as any).geometry || spatialShape;
      if (geom && geom.type === 'Polygon' && geom.coordinates && geom.coordinates[0]?.length >= 4) {
        hasSpatial = true;
        conditions.push(`ST_Within(ST_PointOnSurface(p.geom), ST_ForcePolygonCCW(ST_SetSRID(ST_GeomFromGeoJSON($${valIdx}), 4326)))`);
        values.push(JSON.stringify(geom));
        valIdx++;
        const lons = geom.coordinates[0].map((c: any) => c[0]);
        const lats = geom.coordinates[0].map((c: any) => c[1]);
        conditions.push(`p.geom && ST_MakeEnvelope($${valIdx}, $${valIdx + 1}, $${valIdx + 2}, $${valIdx + 3}, 4326)`);
        values.push(Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats));
        valIdx += 4;
      } else if ((spatialShape as any).properties?.subType === 'Circle' && (spatialShape as any).properties?.radius) {
        hasSpatial = true;
        const center = (spatialShape as any).geometry?.coordinates;
        if (!Array.isArray(center) || center.length < 2 || !Number.isFinite(Number(center[0])) || !Number.isFinite(Number(center[1])) || !Number.isFinite(Number((spatialShape as any).properties.radius))) {
          return { kind: 'error', response: NextResponse.json({ error: 'invalid_area', message: 'The drawn area is not valid. Please draw it again.' }, { status: 400 }) };
        }
        conditions.push(`ST_DWithin(ST_PointOnSurface(p.geom)::geography, ST_SetSRID(ST_MakePoint($${valIdx}, $${valIdx + 1}), 4326)::geography, $${valIdx + 2})`);
        values.push(center[0], center[1], (spatialShape as any).properties.radius * 1609.34);
        valIdx += 3;
      }
    }
    if (!hasSpatial && minLat && maxLat && minLon && maxLon) {
      hasSpatial = true;
      conditions.push(`p.geom && ST_MakeEnvelope($${valIdx}, $${valIdx + 1}, $${valIdx + 2}, $${valIdx + 3}, 4326)`);
      values.push(minLon, minLat, maxLon, maxLat);
      valIdx += 4;
    }

    if (cfg.hasCondoMaster && (ownerType === 'in_state' || ownerType === 'out_of_state' || absentee)) conditions.push('NOT p.is_condo_master');
    if (ownerType === 'in_state') conditions.push(`(p.own_state = '${cfg.state}' OR p.own_state IS NULL)`);
    else if (ownerType === 'out_of_state') conditions.push(`(p.own_state != '${cfg.state}' AND p.own_state IS NOT NULL)`);

    if (absentee) conditions.push(absenteeSqlFor(cfg.state));
    // No homestead data in NC, so "not a homestead" is not offered. "No sale in N years" works on the sale date (present on about 38% of parcels).
    valIdx = addSellerSignalConditions({ noSaleYears: cfg.hasSaleDate ? noSaleYears : undefined }, conditions, values, valIdx);
  }

  if (coNos.length > 0) {
    conditions.push(`p.co_no = ANY($${valIdx})`);
    values.push(coNos);
    valIdx++;
  } else if (conditions.length <= 1) {
    return { kind: 'empty' }; // no county, no area, no filter: nothing sensible to return (same rule as Florida)
  } else if (!hasSpatial) {
    // Filters but no county and no area (e.g. only "vacant"): the table would hand back its first rows in no useful order (all Andrews). Ask instead.
    return { kind: 'error', response: NextResponse.json({ error: 'scope_required', message: `Pick a county or draw a search area on the map first. ${cfg.label} is too big to search with filters alone.` }, { status: 400 }) };
  }
  return { kind: 'ok', conditions, values, valIdx };
}

export async function searchPilot(cfg: PilotConfig, rawBody: SearchBody, userId: string): Promise<NextResponse> {
  const sc = await scope(cfg, rawBody, userId);
  if ('response' in sc) return sc.response;
  const body = sc.body;
  const { limit = 500 } = body;

  const f = buildPilotFilter(cfg, body);
  if (f.kind === 'empty') return NextResponse.json(EMPTY);
  if (f.kind === 'error') return f.response;
  const { conditions, values } = f;
  const { valIdx } = f;

  const sql = `
    WITH user_context AS (SELECT id, role FROM users WHERE clerk_id = $${valIdx})
    SELECT
      p.parcel_key as id, p.parcel_key, p.state, p.co_no, p.county, p.parcel_id, p.parcelno, p.alt_key,
      p.own_name as owner_name, p.own_addr1 as owner_address, p.own_city as owner_city, p.own_state as owner_state, p.own_zipcd as owner_zip,
      p.acreage, p.acreage_source, p.dor_uc as land_use, p.use_desc, ${cfg.hasUseCat ? 'p.lu_cat' : 'NULL::text'} as land_use_cat, p.likely_vacant, COALESCE(p.phy_addr1, p.own_addr1) as property_address,
      p.jv as market_value, p.land_value, p.improvement_value,
      p.sale_prc1, p.sale1_date, p.sale_prc2, p.sale2_date, p.sale_prc3, p.sale3_date, p.living_area_sqft, p.year_built,
      (p.own_state != '${cfg.state}' AND p.own_state IS NOT NULL) as out_of_state,
      (p.has_geom IS TRUE) as has_outline,
      p.latitude as latitude, p.longitude as longitude, p.latitude as flood_lat, p.longitude as flood_lon,
      ST_AsGeoJSON(ST_Simplify(p.geom, 0.00001)) as geojson,
      ${absenteeSqlFor(cfg.state)} as is_absentee,
      EXISTS (SELECT 1 FROM leads l WHERE l.parcel_key = p.parcel_key AND l.user_id = (SELECT id FROM user_context)) as is_lead,
      EXISTS (SELECT 1 FROM user_parcel_notes n JOIN user_context u ON 1=1 WHERE n.parcel_key = p.parcel_key AND (n.user_id = u.id OR (u.role = 'admin' AND n.user_id IN (SELECT id FROM users WHERE role = 'admin')))) as has_note,
      (SELECT content FROM user_parcel_notes n JOIN user_context u ON 1=1 WHERE n.parcel_key = p.parcel_key AND (n.user_id = u.id OR (u.role = 'admin' AND n.user_id IN (SELECT id FROM users WHERE role = 'admin'))) ORDER BY n.created_at DESC LIMIT 1) as note_content
    FROM ${cfg.view} p
    WHERE ${conditions.join(' AND ')}
    LIMIT $${valIdx + 1}
  `;
  values.push(userId, limit);

  const client = await pool.connect();
  try {
    const res = await client.query(sql, values);
    if (res.rows.length === 0) return NextResponse.json(EMPTY);
    const features = res.rows.filter((row: any) => row.geojson || (row.latitude && row.longitude)).map((row: any) => {
      let geometry: any = null;
      try { geometry = row.geojson && row.geojson !== 'null' ? JSON.parse(row.geojson) : null; } catch { geometry = null; }
      if (!geometry && row.latitude && row.longitude) geometry = { type: 'Point', coordinates: [row.longitude, row.latitude] };
      return { type: 'Feature', geometry, properties: { ...row, notes: row.note_content } };
    });
    return NextResponse.json({ geojson: { type: 'FeatureCollection', features }, list: res.rows, count: res.rows.length, state: cfg.state, credit: cfg.credit });
  } finally {
    client.release();
  }
}

/** Largest export in one request (same ceiling as Florida's). */
const EXPORT_MAX_ROWS = 5000;

/**
 * CSV export for a pilot state: same admin gate, same filter as the search, same monthly export allowance as Florida.
 * Columns are the ones that are true for these states: the property address is the SITUS address only (never the owner's mailing address passed off as the
 * property), there is no sale price, and Texas has no sale date at all.
 */
export async function exportPilot(cfg: PilotConfig, rawBody: FilterBody, userId: string): Promise<NextResponse> {
  const sc = await scope(cfg, rawBody, userId);
  if ('response' in sc) return sc.response;
  const body = sc.body;

  const f = buildPilotFilter(cfg, body);
  if (f.kind === 'error') return f.response;
  const emptyCsv = () => new NextResponse('', { headers: { 'Content-Type': 'text/csv', 'Content-Disposition': `attachment; filename="${cfg.state.toLowerCase()}_parcels_export_${Date.now()}.csv"` } });
  if (f.kind === 'empty') return emptyCsv();

  // Same allowance rules as Florida's export: free accounts cannot export; paid accounts stop at their monthly cap.
  const ent = await getEntitlements(userId);
  if (ent.exports.limit === 0) {
    return NextResponse.json({ error: 'export_not_included', upgrade: true, upgradeTo: 'scout', message: 'CSV export is included with paid plans. See Pricing to upgrade.' }, { status: 402 });
  }
  let remaining: number | 'unlimited' = 'unlimited';
  if (ent.exports.limit !== 'unlimited') {
    if (ent.exports.used >= ent.exports.limit) {
      return NextResponse.json({ error: 'export_cap_reached', upgrade: true, upgradeTo: ent.tier === 'scout' ? 'pro' : 'statewide',
        message: `You've used all ${ent.exports.limit.toLocaleString()} exported rows for this month on your ${ent.tier} plan. Upgrade to Pro for unlimited exports.`, cap: ent.exports.limit, used: ent.exports.used }, { status: 402 });
    }
    remaining = (ent.exports.limit as number) - ent.exports.used;
  }

  const { conditions, values } = f;
  const { valIdx } = f;
  const sql = `
    SELECT
      p.state, p.county, p.parcel_key, p.parcel_id, p.alt_key,
      p.own_name as owner_name, p.own_addr1 as owner_address, p.own_city as owner_city, p.own_state as owner_state, p.own_zipcd as owner_zip,
      p.phy_addr1 as property_address, p.phy_city as property_city, p.phy_zipcd as property_zip,
      p.acreage, CASE WHEN p.acreage_source = 'shape' THEN 'from map shape' END as acreage_note,
      p.dor_uc as land_use, p.use_desc as land_use_description, p.likely_vacant,
      p.jv as market_value${cfg.hasSaleDate ? ", to_char(p.sale1_date, 'YYYY-MM') as last_sale_date" : ''},
      p.latitude, p.longitude,
      $${valIdx}::text as data_source
    FROM ${cfg.view} p
    WHERE ${conditions.join(' AND ')}
    LIMIT $${valIdx + 1}
  `;
  values.push(cfg.credit, remaining === 'unlimited' ? EXPORT_MAX_ROWS : Math.min(remaining, EXPORT_MAX_ROWS));

  const client = await pool.connect();
  try {
    const res = await client.query(sql, values);
    if (res.rows.length > 0) {
      const tr = await trackExport(userId, res.rows.length);
      if (!tr.allowed) return NextResponse.json({ error: 'export_cap_reached', upgrade: true, upgradeTo: 'pro', message: 'Monthly export limit reached. Upgrade to Pro for unlimited exports.' }, { status: 402 });
    }
    return new NextResponse(toCSV(res.rows), { headers: { 'Content-Type': 'text/csv', 'Content-Disposition': `attachment; filename="${cfg.state.toLowerCase()}_parcels_export_${Date.now()}.csv"` } });
  } finally {
    client.release();
  }
}
