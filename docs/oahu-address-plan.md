# Oahu street address plan (City Address Points)

Status: DRAFT for review. Nothing below has been applied. The join test ran on temporary tables only (gone when the connection closed); `parcels_hi` is untouched.

## 1. Why

- Our Oahu `phy_addr1` was loaded from the owner record. On 85% of Oahu parcels that have one (57,450 of 67,814) it is identical to the owner's mailing street. Where it disagrees with the City's address point, 18,885 of 27,970 are the owner's mailing street (e.g. a Kaneohe parcel showing a Honolulu street).
- So "39.4% street-address coverage" overstates what we have, and the absentee-owner filter (`lib/sellerSignals.ts`, `absenteeSqlFor`) is blind on Oahu: it needs a property address to compare, and when the property address is the mailing address the parcel looks owner-occupied. About 104,000 parcels with no address can never show as absentee.
- Source: City and County of Honolulu, Address Points (Cadastral_2020 FeatureServer layer 3), 205,018 points, free, no key. Fields used: tmk, geocodeadd, housenumber, streetname, city, zip. Located by Hermes (`Hawaii_Oahu_Addresses.md`); every number below is my own measurement.

## 2. Measured on the temp copy (read-only)

| Check | Result |
|---|---|
| Points loaded | 205,018 on 161,766 TMKs |
| Join key | `parcel_id` (8 digits) = point `tmk`. No conversion. |
| Oahu parcels with a point | 161,649 of 171,908 (94.0%) |
| Parcels with no address today that get one | 95,590 of 104,094 (91.8%) |
| Parcels with one / two / three or more points | 143,161 / 14,080 / 4,526 TMKs |
| Parcels with an address today and a City point | 66,059 |
| Our address equals City address, after normalizing EAST/E etc. | 38,112 of 66,059 (57.7%) |
| Parcels with no City point | 10,259 |

Point choice when a parcel has more than one: nearest to the parcel center. Not yet checked: whether that is the main building. Step 2 samples it.

## 3. What changes

Additive only. `parcels_hi` is not modified.

1. New table `public.parcels_hi_site` (one row per Oahu parcel that has a point):
   `parcel_key` (pk), `site_addr` (City full address string), `site_city`, `site_zip`, `point_count`, `source` text, `loaded_at`.
   `GRANT SELECT` to `landoracle_prod` (the app role; missed grants broke earlier loads).
2. Migration `db/migrations/027_parcels_hi_site_address.sql` re-creates `parcels_hi_current` with the same column list and order:
   - `phy_addr1` = `COALESCE(s.site_addr, <old value rule below>)`
   - `phy_city` = `COALESCE(s.site_city, p.phy_city)`
   - `phy_zipcd` = `COALESCE(s.site_zip, p.phy_zipcd)`
   - `LEFT JOIN public.parcels_hi_site s ON s.parcel_key = p.parcel_key`
3. No app code change is needed. The search, export and absentee filter all read the view. Maui rows have no row in `parcels_hi_site`, so they are unchanged.

### Decision for you: the 10,259 parcels with no City point

Their current "address" is mostly the owner's mailing street. Options:
- **A (recommended):** keep the old value only when it differs from the owner's mailing street, otherwise show nothing. Shows no wrong property addresses.
- B: keep the old value always. More addresses on screen, but about 85% of them are the owner's mailing address.
- C: blank all old Oahu values. Cleanest, loses the real ones that differ from the mailing street.

I will report the exact counts for each option in step 2 so you can see the effect.

## 4. Steps, each needs your word

0. Re-download the points to a local file (done once already: 205,018 rows) and record the row count.
1. **Build test table** `parcels_hi_site_test` and test view `parcels_hi_current_test` in the live database (new names only, nothing existing touched). "Run step 1" from you.
2. **Check on the test objects:** counts match section 2; 20 random addresses for you to eyeball; 10 multi-point parcels compared on a map or by address; absentee counts on Oahu before and after; Maui unchanged (row-for-row compare of the three address columns); option A/B/C counts; rural address display (see section 5).
3. **You say "apply it."** One transaction: rename test table to `parcels_hi_site`, grant, re-create the view, post-checks (row counts, Maui identical, view column list unchanged), roll back on any mismatch.
4. Run `scripts/ai/test-hi-search.ts` (23 checks now) plus new checks: an Oahu parcel's address is the City's, not the mailing street; Oahu absentee count rises; Maui results unchanged. Run the NC and TX search tests too, since they share `lib/pilotSearch.ts`.
5. Commit the migration and test changes on a new branch ("commit it"), push the branch, check the preview build, merge only on "merge it and push it". Drop the test view `parcels_hi_current_test` and any leftover test tables on your word.

Rollback: re-apply the view definition from migration 026, then `DROP TABLE public.parcels_hi_site`. No data in `parcels_hi` is ever changed, so rollback is complete.

## 4b. Test copy results (built 2026-12-27, option A, in the live database as new objects only)

Objects: `parcels_hi_site_test`, `parcels_hi_current_test` (and a `site_addr_raw` column holding the City's unhyphenated string). Delete both when done.

| Check | Result |
|---|---|
| Parcels with a City address | 161,647 (18,551 had more than one point) |
| Oahu parcels with a property address: before / after | 67,814 / 162,589 |
| Old values kept (differ from owner mailing street) / dropped (equal to it) | 942 / 813 |
| Maui address columns changed | 0 |
| Any other column changed, any row | 0 |
| View column list identical to the live view | yes |
| Oahu absentee parcels, before / after (address built from the City's `full_number`) | 5,907 / 41,984 (without hyphens: 101,189, mostly false) |
| Tiebreak (plain number before lettered) | 18,551 multi-point parcels; 0 chose a lettered point when a plain one existed; 972 lettered picks are parcels where every point is lettered |
| Rural addresses in the City's hyphenated form (`94-0216`) | 81,740; owners with a hyphenated mailing street show the same number on 54,782 of 65,279 parcels (zeros ignored) |
| Differs from the City's unhyphenated `geocodeadd` string | 345 (the City string has typos such as `9518077` for 95-1077; `full_number` is correct); 9 addresses still have a long unhyphenated number to look at |

**Address source (changed 2026-12-28):** the address is the City's own `full_number` plus street name (e.g. `94-0216 KUHANA PL`), not a rebuilt string. Hermes (item 10) found `full_number` is hyphenated and correct on all 205,018 points, tested on 1,430 rural points; the unhyphenated `geocodeadd` has about 1,600 typos. The county's own search page (archived) prints the same hyphenated form; live per-parcel pages could not be checked. `site_addr_raw` keeps the City's `geocodeadd`. Without hyphens the absentee filter reads `45-577` against `450577` as different numbers.

**Point choice, one refinement still to make:** nearest-to-center picks arbitrarily between `142 BOYD LN` and `142A BOYD LN`. Prefer the point with no letter suffix first, then the nearest. Condo masters (3 to 4 lettered points) keep the nearest.

## 5. Known gaps and risks

- **Rural numbering.** Solved by using `full_number`. Numbers show zero-padded as the City writes them (`68-0263`), while owners' mailing streets are usually unpadded (`68-263`). The absentee filter only compares leading digits, so for rural parcels it mostly decides by zip or state, not street number. Follow-up: compare the full hyphenated number.
- **Absentee false positives.** Small risk: a few owner-occupied parcels could now read as absentee if the City's number differs from the owner's by formatting. Step 2 checks 20 samples.
- **License.** Disclaimer only, same class as the Honolulu parcel data already loaded (medium risk). Nothing sent to the City. Question to gis@honolulu.gov is still open and goes only on your word.
- **Freshness.** The layer's update schedule is unconfirmed. We store `source` and `loaded_at` with each row.
- **Condo units.** Points are per structure, not per unit. Unit-level addresses are not covered.
- **Hawaii is admin-only**, so none of this is visible to subscribers today.
