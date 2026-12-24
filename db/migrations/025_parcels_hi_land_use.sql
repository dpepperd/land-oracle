-- Hawaii land-use categories. The category table is built by .tx-loader/hi_cat_test.cjs (Maui: county tax class; Oahu: city tax rate code;
-- condo = parcels with condo/CPR unit records; "single_family_est" is an ESTIMATE: residential class + a building + no condo units + not government).
-- Applied in two steps: (1) the test table parcels_hi_cat_test was built and reviewed; (2) this migration renames it and points the search view at it.
-- Rollback: re-apply migration 024's view definition (CREATE OR REPLACE VIEW ... without the join), then DROP TABLE public.parcels_hi_cat;
ALTER TABLE public.parcels_hi_cat_test RENAME TO parcels_hi_cat;
GRANT SELECT ON public.parcels_hi_cat TO landoracle_prod;

CREATE OR REPLACE VIEW public.parcels_hi_current AS
SELECT p.gid,
    'HI'::character(2) AS state,
    p.co_no,
    p.parcel_key,
    p.parcel_key_local,
    NULL::text AS match_key,
    p.county,
    p.parcel_id,
    NULL::text AS parcelno,
    p.alt_key,
    p.own_name,
    p.own_addr1,
    p.own_addr2,
    p.own_city,
    p.own_state,
    p.own_zipcd,
    p.phy_addr1,
    p.phy_addr2,
    p.phy_city,
    p.phy_zipcd,
    p.acreage,
    COALESCE(p.use_desc, CASE c.cat
        WHEN 'single_family_est' THEN 'Single-family (estimated)'
        WHEN 'condo' THEN 'Condo / townhouse'
        WHEN 'vacant' THEN 'Vacant land'
        WHEN 'agricultural' THEN 'Agricultural'
        WHEN 'commercial' THEN 'Commercial'
        WHEN 'industrial' THEN 'Industrial'
        WHEN 'conservation' THEN 'Conservation'
        WHEN 'hotel' THEN 'Hotel / resort'
        WHEN 'multifamily' THEN 'Multifamily / apartment'
        ELSE NULL END) AS dor_uc,
    p.use_code,
    p.use_desc,
    p.owner_type,
    p.jv,
    p.land_value,
    p.improvement_value,
    p.year_built,
    NULL::smallint AS eff_year_built,
    NULL::bigint AS living_area_sqft,
    NULL::boolean AS homestead,
    p.sale1_date,
    NULL::bigint AS sale_prc1,
    NULL::date AS sale2_date,
    NULL::bigint AS sale_prc2,
    NULL::date AS sale3_date,
    NULL::bigint AS sale_prc3,
    NULL::numeric AS distance_to_highway,
    p.latitude,
    p.longitude,
    p.geom,
    true AS has_geom,
    p.likely_vacant,
    p.source_revised,
    p.acreage_source,
    COALESCE(c.cat, CASE WHEN p.likely_vacant THEN 'vacant' ELSE NULL END) AS lu_cat
FROM public.parcels_hi p
LEFT JOIN public.parcels_hi_cat c ON c.parcel_key = p.parcel_key;
