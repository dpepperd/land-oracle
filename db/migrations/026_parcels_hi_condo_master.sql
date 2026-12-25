-- Hawaii condo master flag. A "master" is the building/association parcel that has condo or CPR units attached (unit_count > 0) or whose
-- owner name says CONDO MASTER. Its owner is the association, with odd data, so owner-based searches (out-of-state owner, absentee) skip it.
-- Tested first on a temp copy: 6,170 flagged (Honolulu 4,697, Maui 1,473). Category values are unchanged.
-- Rollback: re-apply 025's view definition, then ALTER TABLE public.parcels_hi_cat DROP COLUMN is_condo_master;
ALTER TABLE public.parcels_hi_cat ADD COLUMN IF NOT EXISTS is_condo_master boolean NOT NULL DEFAULT false;
UPDATE public.parcels_hi_cat c SET is_condo_master = true
FROM public.parcels_hi p
WHERE p.parcel_key = c.parcel_key
  AND (COALESCE(c.unit_count, 0) > 0 OR p.own_name ~* 'CONDO(MINIUM)? MASTER');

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
    COALESCE(c.cat, CASE WHEN p.likely_vacant THEN 'vacant' ELSE NULL END) AS lu_cat,
    COALESCE(c.is_condo_master, false) AS is_condo_master
FROM public.parcels_hi p
LEFT JOIN public.parcels_hi_cat c ON c.parcel_key = p.parcel_key;
