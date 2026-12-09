import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import pool from '@/lib/db';

export const dynamic = 'force-dynamic';

const MAX_METERS = 800; // beyond this we say nothing rather than name a road that is not really nearby

// GET ?lat=..&lon=.. -> { name, meters } | { name: null }
// Nearest FDOT named road to a point. Signed-in users only. Uses the gist index (KNN) with a ~1 km box.
export async function GET(request: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const u = new URL(request.url);
  const lat = Number(u.searchParams.get('lat')), lon = Number(u.searchParams.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 24 || lat > 31.5 || lon < -88 || lon > -79.5) {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
  try {
    const res = await pool.query(
      `WITH pt AS (SELECT ST_SetSRID(ST_MakePoint($2, $1), 4326) AS g)
       SELECT r.name, ST_Distance(r.geom::geography, pt.g::geography) AS meters
         FROM road_names r, pt
        WHERE r.geom && ST_Expand(pt.g, 0.01)
        ORDER BY r.geom <-> pt.g
        LIMIT 1`, [lat, lon]);
    const row = res.rows[0];
    if (!row || Number(row.meters) > MAX_METERS) return NextResponse.json({ name: null });
    return NextResponse.json({ name: String(row.name), meters: Math.round(Number(row.meters)) });
  } catch (e) {
    console.error('[nearest-road] failed', e);
    return NextResponse.json({ name: null });
  }
}
