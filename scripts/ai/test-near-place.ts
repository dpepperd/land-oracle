// "Near a place" for the AI Analyst: geocoding parser (pure), the distance filter against the DB (read-only), and the tool wiring.
//   npx tsx --require ./scripts/ai/clerk-stub.cjs scripts/ai/test-near-place.ts          (add LIVE_GEOCODE=1 to also call Mapbox once)
import path from 'path';
import dotenv from 'dotenv';
import assert from 'node:assert';
dotenv.config({ path: path.join(__dirname, '..', '..', '.env.local'), quiet: true } as any);

const out: string[] = [];
const t = async (name: string, fn: () => any | Promise<any>) => { try { await fn(); out.push('PASS  ' + name); } catch (e: any) { out.push('FAIL  ' + name + '  ' + String(e?.message || e).slice(0, 220)); } };

(async () => {
  const { parseMapboxFeatures } = await import('../../lib/geocode');
  const feat = (name: string, kind: string, rel: number, lon: number, lat: number, county?: string) => ({ place_name: name, text: name.split(',')[0], place_type: [kind], relevance: rel, center: [lon, lat], context: county ? [{ id: 'district.1', text: county }] : [] });

  await t('exact intersection: high confidence, not approximate, county taken from the geocoder', () => {
    const r = parseMapboxFeatures('x', [feat('Blanding Boulevard and College Drive, Orange Park, Florida', 'address', 1, -81.7738, 30.138, 'Clay County')]);
    const c = r.candidates[0];
    assert.ok(c.confidence === 'high' && !c.approximate && c.county === 'Clay' && Math.abs(c.lat - 30.138) < 1e-6 && Math.abs(c.lon + 81.7738) < 1e-6);
    assert.deepStrictEqual(r.notes, []);
  });
  await t('city-level match is flagged approximate with a note', () => {
    const r = parseMapboxFeatures('x', [feat('Middleburg, Florida', 'place', 0.9, -81.86, 30.07)]);
    assert.ok(r.candidates[0].approximate && r.notes.some((n) => /center of a town or area/.test(n)));
  });
  await t('weak match: low/medium confidence note', () => {
    const r = parseMapboxFeatures('x', [feat('Blanding Blvd, Middleburg', 'address', 0.7, -81.88, 29.99)]);
    assert.ok(r.candidates[0].confidence === 'medium' && r.notes.some((n) => /not a strong one/.test(n)));
  });
  await t('two near-equal matches: asks the user which one', () => {
    const r = parseMapboxFeatures('x', [feat('A', 'address', 0.72, -81.88, 29.99), feat('B', 'address', 0.67, -81.82, 30.11)]);
    assert.ok(r.notes.some((n) => /Ask the user which one/.test(n)));
  });
  await t('no match: tells the model to ask for an address or intersection', () => {
    const r = parseMapboxFeatures('zzz', []);
    assert.ok(r.candidates.length === 0 && /Ask the user for a street address/.test(r.notes[0]));
  });
  await t('county feature itself gives the county name', () => {
    const r = parseMapboxFeatures('x', [feat('Clay County, Florida', 'district', 0.9, -81.7, 29.99)]);
    assert.strictEqual(r.candidates[0].county, 'Clay');
  });

  const { toolDefinitions, executeTool } = await import('../../lib/ai/tools');
  await t('tool list includes find_place and search_parcels accepts near', () => {
    const defs = toolDefinitions();
    assert.ok(defs.some((d) => d.name === 'find_place'));
    const sp: any = defs.find((d) => d.name === 'search_parcels');
    assert.ok(sp.input_schema.properties.near && sp.input_schema.properties.sort.enum.includes('distance_asc'));
  });
  await t('find_place rejects too-short input', async () => { const r = await executeTool('find_place', { query: 'a' }, 'nobody'); assert.ok(!r.ok); });

  const { default: pool } = await import('../../lib/db');
  const P = await import('../../lib/parcels');
  const admin = (await pool.query("select clerk_id from users where role='admin' and clerk_id is not null limit 1")).rows[0]?.clerk_id as string;
  const lat = 30.138, lon = -81.7738;   // Blanding Blvd and College Dr (Clay County)

  await t('near search returns parcels, each within the radius, nearest first', async () => {
    const r = await P.searchParcels(admin, { county: 'Clay', propertyTypes: ['vacant_commercial', 'vacant_residential'], near: { lat, lon, radiusMiles: 0.5 }, limit: 50 });
    assert.ok(r.total > 0 && r.rows.length > 0, 'no rows');
    for (const row of r.rows) assert.ok(typeof row.distance_miles === 'number' && row.distance_miles <= 0.5 + 0.01, `distance ${row.distance_miles}`);
    for (let i = 1; i < r.rows.length; i++) assert.ok(r.rows[i].distance_miles! >= r.rows[i - 1].distance_miles!, 'not sorted nearest first');
  });
  await t('a bigger radius never returns fewer parcels', async () => {
    const a = await P.searchParcels(admin, { county: 'Clay', near: { lat, lon, radiusMiles: 0.5 }, limit: 1 });
    const b = await P.searchParcels(admin, { county: 'Clay', near: { lat, lon, radiusMiles: 1 }, limit: 1 });
    assert.ok(b.total >= a.total && a.total > 0, `${a.total} vs ${b.total}`);
  });
  await t('every parcel returned is truly inside the radius (independent check with the lat/lon columns)', async () => {
    const r = await P.searchParcels(admin, { county: 'Clay', near: { lat, lon, radiusMiles: 1 }, limit: 50 });
    const hav = (la: number, lo: number) => { const R = 3958.8, d2r = Math.PI / 180, dLa = (la - lat) * d2r, dLo = (lo - lon) * d2r; const x = Math.sin(dLa / 2) ** 2 + Math.cos(lat * d2r) * Math.cos(la * d2r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
    const withCoords = r.rows.filter((x) => x.lat !== null && x.lon !== null);
    assert.ok(withCoords.length > 0);
    for (const x of withCoords) assert.ok(hav(x.lat!, x.lon!) <= 1.3, `parcel ${x.parcel_id} is ${hav(x.lat!, x.lon!).toFixed(2)} mi by centroid`);   // boundary distance <= 1 so the centroid can sit a little farther
  });
  await t('near combines with other filters (acreage)', async () => {
    const r = await P.searchParcels(admin, { county: 'Clay', near: { lat, lon, radiusMiles: 1 }, acreageMin: 5, limit: 50 });
    for (const x of r.rows) assert.ok((x.acreage ?? 0) >= 5);
  });
  await t('a point in the ocean returns zero rows, not an error', async () => {
    const r = await P.searchParcels(admin, { county: 'Clay', near: { lat: 29.5, lon: -80.5, radiusMiles: 1 } });
    assert.ok(r.total === 0 && r.rows.length === 0);
  });
  await t('counties not requested are not returned (Duval point, Clay only)', async () => {
    const r = await P.searchParcels(admin, { county: 'Clay', near: { lat: 30.33, lon: -81.66, radiusMiles: 1 } });
    assert.ok(r.rows.every((x) => x.county.toLowerCase() === 'clay'));
  });
  await t('distance sort without a point is refused', async () => {
    await assert.rejects(() => P.searchParcels(admin, { county: 'Clay', sort: 'distance_asc' } as any), /needs a "near" point/);
  });
  await t('searches without near are unchanged (no distance field, jv sort)', async () => {
    const r = await P.searchParcels(admin, { county: 'Clay', propertyTypes: ['vacant_commercial'], limit: 5 });
    assert.ok(r.rows.length > 0 && r.rows.every((x) => x.distance_miles === undefined));
    for (let i = 1; i < r.rows.length; i++) assert.ok((r.rows[i].jv ?? 0) <= (r.rows[i - 1].jv ?? 0));
  });
  await t('near search through the tool executor keeps entitlement checks (denied county)', async () => {
    const free = (await pool.query("select clerk_id from users where coalesce(role,'user')<>'admin' and clerk_id is not null and subscription_tier='free' limit 1")).rows[0]?.clerk_id;
    if (!free) return;
    const r = await executeTool('search_parcels', { county: 'Leon', near: { lat: 30.44, lon: -84.28, radiusMiles: 1 } }, free);
    assert.ok(!r.ok && /Access|denied|county/i.test(r.content), r.content.slice(0, 100));
  });

  await t('Analyst tools refuse Texas / North Carolina clearly (no Florida data substituted)', async () => {
    for (const [tool, input] of [['search_parcels', { state: 'TX', county: 'Bexar' }], ['search_parcels', { state: 'NC', county: 'Wake' }], ['find_place', { query: 'Main St, Austin TX', state: 'TX' }]] as const) {
      const r = await executeTool(tool, input, admin);
      assert.ok(!r.ok && JSON.parse(r.content).error === 'STATE_NOT_AVAILABLE' && /Florida only/.test(JSON.parse(r.content).message), `${tool} ${JSON.stringify(input)} -> ${r.content.slice(0, 120)}`);
    }
  });
  await t('Analyst prompt says it covers Florida only and must not answer other states with Florida data', async () => {
    const { systemPrompt } = await import('../../lib/ai/prompt');
    const s = systemPrompt();
    assert.ok(/you only have data for Florida right now/.test(s) && /Never answer another state's question with Florida data/.test(s));
  });

  if (process.env.LIVE_GEOCODE === '1') {
    await t('LIVE Mapbox: the Blanding/College intersection resolves exactly', async () => {
      const r = await executeTool('find_place', { query: 'Blanding Blvd and College Dr, Middleburg FL' }, admin);
      const j = JSON.parse(r.content);
      assert.ok(r.ok && j.candidates[0].confidence !== 'low' && Math.abs(j.candidates[0].lat - 30.138) < 0.02 && Math.abs(j.candidates[0].lon + 81.774) < 0.02, r.content.slice(0, 200));
    });
  }

  console.log(out.join('\n'));
  const fails = out.filter((l) => l.startsWith('FAIL')).length;
  console.log(`\n${out.length - fails} passed, ${fails} failed`);
  await pool.end().catch(() => {});
  process.exit(fails ? 1 : 0);
})();
