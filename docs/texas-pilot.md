# Texas pilot (admin-only, in progress)

Builds on `docs/texas-survey.md` (on branch `feat/data-layers`). Source: TxGIO StratMap 2025 Land Parcels, CC0, compiled from county appraisal districts. Credit line for the app: "Texas Geographic Information Office (TxGIO) StratMap, from county appraisal districts".

## What the county files contain (checked 2026-11-12, every row, not a sample)

The survey's open question was whether the downloadable files are richer than the web service it sampled. They are, and it differs by county.

| County | Rows | Prop ID | Owner | Land use (state class) | Land value | Improvement value | Market value | Year built | Site house number |
|---|---|---|---|---|---|---|---|---|---|
| Travis | 834,936 | 48.5% (see below) | 99% | 0% | 0% | 0% | 99% | 0% | 0% |
| Harris east | 536,512 | 100% | 100% | 100% | 95% | 2% | 95% | 84% | 90% |
| Harris west | 987,129 | 100% | 100% | 100% | 97% | 3% | 97% | 89% | 93% |
| Bexar | 709,541 | 100% | 98% | 88% (+ local code 98%) | 98% | 88% | 98% | 87% | 92% |

- **Land use exists for Harris and Bexar** (the web service showed none). Travis supplies none, so "vacant land" works only in counties that send a class code. The app must say "not available in this county" for the others.
- Texas state class codes: A single-family, B multifamily, C vacant lot / land tract, D rural land, E rural improvements, F commercial / industrial, and so on. We treat an account as likely vacant only when every class on it is C.
- **Travis has about 430,000 rows with Prop ID 0.** These are business personal property accounts ("F&F AND VEH ...") that reuse a parcel's shape. They are not land, so the loader skips them. About 24,000 real Travis parcels share a Prop ID with another row (split shapes) and are numbered `-D2`, as in NC.
- Travis site addresses carry the street name but no house number; the loader shows the street name only.
- Harris is two files (east and west) in one download; Prop IDs are 13 digits.
- All files are WGS84, so no reprojection is needed.

## Loader

- `scripts/data-layers/tx-profile.cjs`: field fill rates for one `.dbf` (read-only).
- `scripts/data-layers/load-tx-parcels.cjs <table> <county3> <shp[,shp]>`: loads one county (re-runnable) into `public.<table>`, shaped like `parcels_nc` (state 'TX', key `TX-<county3>-<propid>`).
- `scripts/data-layers/tx-load-all.cjs <table> <workdir> <keys.txt> [skip]`: downloads and loads every county one at a time, resumable, deletes each county's files after loading. Throttles itself when the live site's search slows down.

## Status

See the "Load results" section below (filled in as loads finish).


## County links (BIS eSearch)

`lib/txCountyLinks.ts` links a parcel to its appraisal district's record. First family: BIS Consultants "eSearch" sites,
`https://<host>/Property/View/<Prop_ID>` (our `parcel_id` is the Prop_ID, so nothing needs copying).

How the list was built (2026-11): for every Texas county, tried the usual `esearch.<county>cad.org/.com/.net` (and hyphen) hosts, kept
those whose page says "Powered by BIS Consultants" (105), then fetched `/Property/View/<id>` for 3 real parcels per county and
required HTTP 200 and the owner's name on the page. 90 counties passed and are linked. 15 did not and are NOT linked:
Borden, Bosque, Brazos, Callahan, Concho, Hartley, Johnson, Knox, McMullen, Mills, Oldham, Orange, Robertson, Terrell, Willacy
(Orange and Terrell show a different owner for the same id; Bosque, Callahan, Knox show no owner block; Johnson and Robertson had
no numeric ids to test; the rest matched only some samples).

Not covered yet: BIS counties on non-standard hosts (e.g. Fort Bend `esearch.fbcad.org`, Bell, Dallas), Cloudflare-blocked sites,
Bexar (True Automation), TrueProdigy and other vendors. Harris, Travis and the other big districts have their own sites.

### Second batch (2026-11)

Dallas CAD (113): `https://www.dallascad.org/AcctDetailRes.aspx?ID=<17-digit account>`; 10 random parcels all showed the owner
(the residential page also shows commercial accounts). BIS hosts on non-standard addresses, each 9-10 of 10 random parcels matched
the owner: Comal `esearch.comalad.org`, Brazos `esearch.brazoscad.org`, Guadalupe `esearch.guadalupead.org`, Jefferson `esearch.jcad.org`;
and a re-check with 10 random parcels (any owner word) passed Borden, McMullen, Willacy. Mills, Hartley, Concho, Oldham, Orange,
Terrell still fail and stay unlinked.

Still open (big counties, formats not yet confirmed): Harris (public.hcad.org returns a server error to automated requests), Tarrant,
Bexar, Travis, El Paso, Collin, Denton, Hidalgo, Montgomery, Williamson, Fort Bend (BIS host `esearch.fbcad.org` loads, but the page
shows no owner without scripts, so it cannot be verified the same way). Need one real parcel-detail URL from each site.

### Third batch (2026-11-13), links found by the owner and checked in a browser

- Travis (453): `https://travis.prodigycad.com/property-detail/<Prop_ID>` (TrueProdigy). 2 real parcels: owner and street matched.
- Bexar (29): `https://hgo.harrisgovern.com/bexar/property/<roll year>-<Prop_ID>` (Harris Govern portal; the bare id gives "Not Found").
  3 real parcels: owner matched. The roll year is `TX_ROLL_YEAR` in `lib/txCountyLinks.ts`; update it when a new roll opens.
- Not linkable yet: Harris (the map viewer has no known deep link; HCAD's own details page errors for scripts) and Tarrant
  (TAD's pages need an account number we do not have; our ids are the tax-parcel numbers like 47830-6-6).

### Harris and Tarrant (2026-11-13)

- Harris (201): search link. Opens the HCAD parcel viewer and copies the 13-digit account; the user pastes it into "Find address or place".
  Checked: the viewer suggests the parcel with the right street for a real account. Not a direct link (the viewer has no per-parcel address).
- Tarrant (439): `https://www.tad.org/property?account=<8-digit PID>`. Our ids are tax-parcel numbers, so `scripts/data-layers/tx-tarrant-pid.cjs`
  downloads the PID from TAD's public ArcGIS layer (`tad.newedgeservices.com/.../InteractiveMap/TADMap/MapServer/0`) into
  `public.tx_tarrant_pid` and fills `parcels_tx.alt_key` for county 439 (746,706 of 757,156 rows). Checked: ONECAT LLC's page opened with its PID.

- El Paso (141): `https://epcad.org/Search?Keywords=<Prop_ID>` (address supplied by the owner; Year left out so the site uses its default).
  EPCAD's acceptable-use policy forbids scripts/crawlers, so nothing was fetched from epcad.org: only the owner's hand check of id 390172 exists.
  Do not add automated verification for this county.

- Collin (85): `https://esearch.collincad.org/Property/View/<Prop_ID>` (BIS). Found in the config of the county's own parcel viewer
  (`maps.collincountytx.gov/.../Appraisal_District/MapServer/1`, whose popups link every parcel that way). 8 random Collin parcels
  looked up by PROP_ID on that layer: 7 matched our street address, 1 differed only in wording. The BIS site blocks scripts (403), so
  its pages were not fetched.

- Fort Bend (157): `https://esearch.fbcad.org/Property/View/R<Prop_ID>` (BIS; the bare number gives "not found", the R prefix works). Found via the county's
  parcel layer (`gisportal.fortbendcountytx.gov/.../InteractiveMap/Parcels_Public/MapServer/1`, `CAD_Reference_Number` = `R` + our id).
  12 of 12 random Fort Bend parcels matched owner on that layer; the CAD pages for R12489 and R12490 were opened in a browser and showed the right owners.

- Denton (121): `https://denton.prodigycad.com/property-detail/<Prop_ID>` (TrueProdigy, same as Travis; `TX_PRODIGY` in `lib/txCountyLinks.ts`).
  Found in the county's own parcel layer (`gis.dentoncounty.gov/.../CAD_GC/MapServer/0`, `property_url` field). 12 random parcels looked up by
  `prop_id` on that layer: 10 matched owner, 2 differed only because the owner changed (same id). The portal pages for 28507 and 47124 were opened in a
  browser and showed the right owners.

- Hidalgo (215): `https://hidalgo.prodigycad.com/property-detail/<Prop_ID>` (TrueProdigy; address pattern from the owner's `/maps` link).
  Browser check: ids 709382 (ROCHA) and 241128 (SMITH JOHN C) both showed the right owner and id. All 327,261 Hidalgo ids are plain numbers.

- Cameron (61): `https://cameron.prodigycad.com/property-detail/<Prop_ID>` (TrueProdigy). Browser check: 151941 and 201170 showed the right owner and street.
- Montgomery (339): `https://montgomery.prodigycad.com/property-detail/<Prop_ID>` (TrueProdigy; the owner's map link only pointed to mcad-tx.org, so the portal
  was found by trying the TrueProdigy pattern). Our Montgomery ids look like `106321.00000000`; the link code strips the `.00000000`.
  Browser check: 106321 (ROCHA, 19177 BEDFORD) and 233579 (FUENTEZ, HALL DR) both matched.

- Williamson (491): `https://search.wcad.org/Property-Detail/PropertyQuickRefID/<R-id>` (WCAD's own site). Our ids are already the quick-ref ids (282,857 of 282,858
  match `R` + 5-7 digits; the one exception is "PRIVATE ROAD" and gets no link). Browser check: R506607 (SMITH, KRISTIN N) and R020444 (TOP HAT INVESTMENTS) matched.

### Links, step 12: McLennan, Ellis, Webb (TrueProdigy on the county's own domain)

These three run the same "Public Portal" (TrueProdigy) software as Travis and the others, but on the county's own site, so the link is `https://<county host>/property-detail/<Prop_ID>`
(`TX_PRODIGY_OWN` in lib/txCountyLinks.ts). Opened in a browser: McLennan 2 of 3 parcels showed the right owner (the third page never filled in, so it is unconfirmed),
Ellis 2 of 2, Webb 2 of 2. Not linked yet: Bell (its search site's robots.txt disallows all automated access, so we do not test it; waiting on a hand-copied property URL),
Smith, Lubbock, Johnson, Hays (links not yet worked out).

### Links, step 13: Lubbock, Hays, Johnson (overnight, 2026-11-25)

| County | Link | Key | Evidence |
|---|---|---|---|
| Lubbock (303) | `https://lubbockcad.org/Property-Detail/PropertyQuickRefID/<id>` | our `parcel_id` (`R129956`) | Same Tyler "Public Access" page as Williamson. 10 random parcels: page loaded, address and owner matched on all 10. (An earlier hand check showed a different owner on one parcel: it had just been sold.) |
| Hays (209) | `https://esearch.hayscad.com/Property-Detail/PropertyQuickRefID/R<id>` | `R` + our numeric `parcel_id` | Same Tyler page. The site refuses plain scripts (403), so it was checked in a real browser: 7 parcels, 6 owners matched, the 7th had a new owner (recently sold). |
| Johnson (251) | `https://johnsoncad.com/property-search/?parcel=<account>` | our `alt_key`, the county account number (`126.2800.06870`), NOT the `R000036296` id | 10 random parcels: page loaded and owner matched on all 10 (3 rural "CR 301"-type addresses were skipped by the address test only). All 100,664 Johnson parcels have a well-formed `alt_key`. |

About 352,000 more parcels now link (Lubbock 135,112, Hays 117,005, Johnson 100,664).

**Not linked, and why**
- **Bell and Smith:** both run their public search on `*.gsacorp.io`, whose robots.txt says `Disallow: /` for everything. We do not run scripts against it. (One request to Smith's search followed a redirect there and returned an error with no data; nothing further was sent.) To link them, someone needs to open one property by hand on the county's site and paste the address-bar URL, then we build the link from that without testing it.
- **Parker:** `esearch.parkercad.org` accepts the connection and closes it for scripts and for the browser, and `www.parkercad.org` answers 403. The map the owner sent (`gis.bisclient.com/parkercad`) is only a map. Needs a hand-copied property URL.

### Travis land use (2026-12-10)

Travis's StratMap file has no land use, so Travis CAD's own free certified export (traviscad.org/publicinformation, `PROP.TXT`, fixed width; layout in the Export Layout zip) was used: `land_state_cd` (bytes 2742-2751) and `imprv_state_cd` (2732-2741) per `prop_id`. `scripts/data-layers/tx-travis-use.cjs <codes.tsv> [--apply]` matches by property ID (the `-D2` suffix is ignored) and sets `use_code`, `use_desc`, `likely_vacant` with the same rules as the other counties; it only fills rows with no code yet. Applied: 387,545 of 405,235 Travis rows (95.6%) now have a class; 30,509 are likely vacant. Unmatched rows (4.4%) stay empty. A backup CSV of the old values is kept next to the script (not committed).
Galveston applied (2026-12-10): 177,132 of 188,687 rows (93.9%) now have a class; likely vacant 34,543 (was 43,363 value guess). Backup CSV kept next to the script (not committed).

Johnson applied (2026-12-10): Johnson CAD uses a different layout, so `tx-johnson-extract.cjs` reads `externalnal.tab` (LAND PTD / BUILDING PTD) and writes the same TSV for `tx-pacs-use.cjs`. 98,337 of 100,664 rows (97.7%) now have a class; likely vacant 11,995 (was 24,601 value guess). Backup CSV kept next to the script (not committed).

Dallas applied (2026-12-10): from Dallas CAD's free "2026 Certified Data Files with Supplemental Changes" (DCAD2026_CURRENT.ZIP, downloaded by hand from dallascad.org/DataProducts.aspx). `tx-dallas-extract.cjs` reads `ACCOUNT_APPRL_YEAR.CSV` (`SPTD_CODE`, first two characters; BPP accounts skipped; `ACCOUNT_NUM` = our `parcel_id`) and writes the TSV for `tx-pacs-use.cjs`. 691,534 of 694,160 rows (99.6%) now have a class; likely vacant 56,542 (was 64,144 value guess). Dallas mobile-home class M3 is not a class we keep, so those rows stay empty. Backup CSV kept next to the script (not committed).

Williamson applied (2026-12-10): no download needed. `tx-williamson-extract.cjs` pulls two public datasets from data.wcad.org (Socrata: Property - Preliminary `553d-hn26` for propertyid -> quickrefid, TSGLand - Preliminary `7zhv-cmeg` for `fstatecode` per land segment) and joins them; a property with several land segments is vacant only if every segment is class C. Preliminary 2027 roll. 281,862 of 282,858 rows (99.6%) now have a class; likely vacant 18,807 (none before). Backup CSV kept next to the script (not committed).

Montgomery applied (2026-12-10): from the county's parcel geodatabase (`montgomery_parcels_updated.zip`, CountyData.gdb, layer Parcel, field `stateCd`; read with GDAL from QGIS). `tx-montgomery-extract.cjs` builds our id (`pid` + `.00000000`) and drops the `XV` exempt overlay from glued codes like `C1XV`. 320,108 of 320,915 rows (99.7%) now have a class; likely vacant 48,730 (was 68,141 value guess).

El Paso applied (2026-12-10): EPCAD's 2026 certified export (epcad.org/OpenGovernment, `2026_Certified_Export_Files.zip`, `APPRAISAL_INFO.TXT`, 4.4 GB) is the same layout as Travis/Galveston, so `tx-pacs-extract.cjs` and `tx-pacs-use.cjs` worked unchanged. 384,092 of 402,174 rows (95.5%) now have a class; likely vacant 106,599 (none before).

Smith applied (2026-12-10): Smith CAD's "2026 Certified Data - Residential (Real) Property" CSV (Extract1; `USE CODE` is a 3-character state code, first two kept; `ACCOUNT NUM` = our `parcel_id`). `tx-smith-extract.cjs`. 136,722 of 140,245 rows (97.5%) now have a class; likely vacant 20,149 (none before).

Hays applied (2026-12-10): Hays CAD "Property Data Export" (separate quoted-CSV files per record type; land file and improvement-segment file carry `StateCode`). `tx-hays-extract.cjs` uses the number part of `QuickRefID` (R100002 -> 100002 = our `parcel_id`); a property is vacant only if every land and improvement code is class C. 116,574 of 117,005 rows (99.6%) now have a class; likely vacant 8,456 (was 27,057 value guess).

Fort Bend applied (2026-12-10): Fort Bend CAD "Orion 2026 Certified Export" (`..._PropertyExport.txt`, comma separated; `StateCodeLand`, `StateCodeImp`). `tx-fortbend-extract.cjs` uses `PropertyQuickRefID` (R112919 -> 112919 = our `parcel_id`; `PropertyNumber` = our `alt_key`); only R accounts. 373,892 of 375,100 rows (99.7%) now have a class (X = exempt, 37,668 rows); likely vacant 22,272 (was 72,544 value guess).

Still empty (0% land use): Lubbock, Comal, Henderson. No public bulk file found; the districts must be asked by email for the certified appraisal roll export with state class codes and the file layout (Comal email sent 2026-12-10). Dallas CAD's free files (DCAD2026_CURRENT.ZIP) need a manual browser download.

Generalized (2026-12-10): `tx-pacs-extract.cjs` (step 1, streams the export) and `tx-pacs-use.cjs <codes.tsv> --county=<name> [--apply]` (step 2) work for any county whose appraisal district publishes the PACS "Appraisal Export" layout (Travis, Galveston tested; Galveston's 2026 certified zip: galvestoncad.org/preliminary-and-certified-roll-export-data/). Galveston test on a copy: 93.9% of 188,687 rows would get a class; likely-vacant goes from 43,363 (value guess) to 34,543 (class C only), i.e. the class code replaces the guess. Johnson CAD publishes a different layout (`external*.tab`), handled by `tx-johnson-extract.cjs`. Smith, Hays, Comal, Lubbock, Henderson, Fort Bend, Montgomery: no public bulk file confirmed; Williamson has a Socrata portal (data.wcad.org) that needs a browser to browse.
