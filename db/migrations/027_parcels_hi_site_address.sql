-- Oahu property addresses from the City and County of Honolulu Address Points layer (Cadastral_2020 FeatureServer layer 3, 205,018 points).
-- Why: the Oahu street address we loaded came from the owner record, and on 85% of parcels that have one it is the owner's MAILING street. That also
-- blinded the absentee filter on Oahu (no property address, or one equal to the mailing address, never reads as absentee).
-- What: new table parcels_hi_site (one row per Oahu parcel with a City point: the City's own hyphenated full_number + street name, city, zip;
-- point chosen plain-number-first, then nearest the parcel center). The view parcels_hi_current takes its three address columns from it.
-- Rule for Oahu parcels with NO City point (option A): keep the old value only if it differs from the owner's mailing street, otherwise NULL.
-- Maui and every other column are unchanged. parcels_hi itself is not modified.
-- Tested first on a temp copy (parcels_hi_site_test + parcels_hi_current_test): 161,649 City addresses; Oahu with an address 67,814 -> 162,591;
-- Oahu absentee 5,907 -> 41,984; Maui and all other columns identical.
-- Data load: the table was built by a script from the downloaded points (the points are not in this file), so this migration renames the
-- tested table into place. Idempotent: skips the rename if parcels_hi_site already exists.
-- Rollback: re-apply the view definition from 026, then DROP TABLE public.parcels_hi_site;
DROP VIEW IF EXISTS public.parcels_hi_current_test;
DO $$
BEGIN
  IF to_regclass('public.parcels_hi_site') IS NULL AND to_regclass('public.parcels_hi_site_test') IS NOT NULL THEN
    ALTER TABLE public.parcels_hi_site_test RENAME TO parcels_hi_site;
    ALTER INDEX IF EXISTS public.parcels_hi_site_test_pkey RENAME TO parcels_hi_site_pkey;
  END IF;
END $$;
GRANT SELECT ON public.parcels_hi_site TO landoracle_prod;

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
    (CASE WHEN s.parcel_key IS NOT NULL THEN s.site_addr
        WHEN p.co_no = 3 AND regexp_replace(upper(coalesce(p.phy_addr1,'')),'[^A-Z0-9]','','g') = regexp_replace(upper(coalesce(p.own_addr1,'')),'[^A-Z0-9]','','g') THEN NULL
        ELSE p.phy_addr1 END) AS phy_addr1,
    p.phy_addr2,
    COALESCE(s.site_city, p.phy_city) AS phy_city,
    COALESCE(s.site_zip, p.phy_zipcd) AS phy_zipcd,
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
LEFT JOIN public.parcels_hi_cat c ON c.parcel_key = p.parcel_key
LEFT JOIN public.parcels_hi_site s ON s.parcel_key = p.parcel_key;
