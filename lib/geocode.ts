// Place lookup for the AI Analyst: turns "Blanding Blvd and College Dr, Middleburg" into coordinates (Mapbox forward geocoding).
// Results are used for one search and not stored. The Analyst must never guess coordinates; it calls this instead.
import { InputError } from '@/lib/parcels/access';

export interface PlaceCandidate {
  name: string;
  lat: number;
  lon: number;
  /** address (exact point or intersection), street, place (city/town), district (county), region, poi, etc. */
  kind: string;
  /** How well the text matched, from Mapbox (0 to 1). */
  relevance: number;
  confidence: 'high' | 'medium' | 'low';
  /** Florida county named by the geocoder (without the word County), when known. Use it as the search's county. */
  county: string | null;
  /** True when the point is a city/county/area center rather than an exact location. */
  approximate: boolean;
}
export interface PlaceResult { query: string; candidates: PlaceCandidate[]; notes: string[] }

// Search is limited to the state's bounding box so "College Dr" cannot match another state.
const STATE_BBOX: Record<string, string> = { FL: '-87.7,24.3,-79.8,31.1' };
const APPROX_KINDS = new Set(['place', 'district', 'region', 'country', 'postcode', 'locality', 'neighborhood']);

export function parseMapboxFeatures(query: string, features: any[]): PlaceResult {
  const candidates: PlaceCandidate[] = (features || []).filter((f) => Array.isArray(f?.center) && f.center.length === 2).map((f) => {
    const kind = String(f.place_type?.[0] ?? 'unknown');
    const rel = Number(f.relevance ?? 0);
    const district = (f.context || []).find((c: any) => String(c.id || '').startsWith('district.'));
    const county = district?.text ? String(district.text).replace(/\s+County$/i, '') : (kind === 'district' ? String(f.text || '').replace(/\s+County$/i, '') : null);
    return {
      name: String(f.place_name || f.text || ''), lat: Number(f.center[1]), lon: Number(f.center[0]), kind,
      relevance: Math.round(rel * 100) / 100, confidence: rel >= 0.85 ? 'high' : rel >= 0.6 ? 'medium' : 'low',
      county, approximate: APPROX_KINDS.has(kind),
    } as PlaceCandidate;
  });
  const notes: string[] = [];
  if (candidates.length === 0) notes.push('No match. Ask the user for a street address, an intersection with the town, or a landmark.');
  else {
    const best = candidates[0];
    if (best.confidence !== 'high') notes.push('The best match is not a strong one. Tell the user which place you used, or ask them to confirm before relying on the results.');
    if (best.approximate) notes.push('The best match is the center of a town or area, not an exact spot. Say so, and keep the radius generous or ask for an address or intersection.');
    if (candidates.filter((c) => c.confidence !== 'low').length > 1 && candidates[0].relevance - (candidates[1]?.relevance ?? 0) < 0.15) notes.push('More than one place matches about equally. Ask the user which one they mean.');
  }
  return { query, candidates: candidates.slice(0, 4), notes };
}

export async function findPlace(query: string, state = 'FL'): Promise<PlaceResult> {
  const token = process.env.MAPBOX_GEOCODING_TOKEN || process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) throw new InputError('Place lookup is not available right now.');
  const bbox = STATE_BBOX[state.toUpperCase()];
  if (!bbox) throw new InputError(`Place lookup is not available for ${state} yet.`);
  const url = new URL(`https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json`);
  url.searchParams.set('access_token', token);
  url.searchParams.set('country', 'us');
  url.searchParams.set('bbox', bbox);
  url.searchParams.set('limit', '4');
  let res: Response;
  try { res = await fetch(url, { signal: AbortSignal.timeout(6000) }); } catch { throw new Error('geocoder unreachable'); }
  if (!res.ok) throw new Error(`geocoder HTTP ${res.status}`);
  const json: any = await res.json();
  return parseMapboxFeatures(query, json.features || []);
}
