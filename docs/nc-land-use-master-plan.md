# North Carolina land use: master plan

Written 2026-12-11 for Dirk. Plain-language, read in order. Numbers are from the shared table `parcels_nc` (5,891,080 parcels).

## 1. Where we are today

- About 82% of NC parcels have a land-use label (use code or description). About 79.7% have a search category (what the filter uses).
- This week we filled: Carteret, Lee, Lenoir, Yancey, Beaufort, Davie, Jackson. Earlier: most of the large counties already worked.
- Partly filled (some parcels still blank): Lee 62.6%, Lenoir 98.3%, Yancey 71.6%, Jackson 57.8%, Beaufort 48.6%, Davie 74.6%, Washington 42.5%, Transylvania 54.5%.
- Blank parcels are not wrong. The vacant-land guess (`likely_vacant`) still covers them, so the main product (vacant land search) works.

## 2. What is left (every county with no label)

**Group A: the big six. Send the assessor email first (about 442,000 parcels)**
Cabarrus 107k, Onslow 95k, Rowan 83k, Robeson 80k, Orange 59k, Caswell 17k.
Public data exists for some of these but only broad (residential / commercial / industrial) or has no legend. A real export with the use-code table fixes all of them.

**Group B: no public use field anywhere (about 267,000 parcels)**
Caldwell 53k, Macon 45k, Ashe 39k, Granville 35k, Richmond 33k, Hoke 31k, McDowell 33k.
I checked the county GIS sites and the state layer (NC OneMap): none has a use value. Same email request, second tier.

**Group C: small counties, nothing public (about 230,000 parcels total)**
Alexander, Avery, Scotland, Anson, Polk, Martin, Pamlico, Clay, Perquimans, Alleghany, Chowan, Graham, Jones, Hyde, Tyrrell, Northampton (partly filled), Transylvania (server blocks scripts).
Low priority. Handle only if a customer asks.

## 3. The steps, in order

1. **You send the assessor email** (tomorrow). Ask for the CAMA export: parcel number, use code, use description, plus the code legend. Group A first. Group B can go in the same email or a second one.
2. **Replies arrive** (days to weeks). Put files in D:\Downloads and tell me the file names.
3. **I build a small extractor per county, test on a temp copy, report numbers.** Nothing touches the shared table until you say "apply it".
4. **After applying, I refresh the categories**, then you say "commit it" for the scripts.
5. **Repeat** as replies come in.

## 4. What the end result could be

- If all six in Group A reply with usable files: about 89% of parcels labeled.
- Add Group B: about 94%.
- Group C is the long tail. It is not worth chasing until customers ask.
- These are my estimates, not measured. They depend on the assessors answering.

## 5. Is 85-90% enough for a paid app?

Yes. Customers search one county at a time, so what matters is that their county works and that gaps are honest. The ones that would hurt are big counties at 0% (Cabarrus, Onslow, Rowan, Robeson), which is why Group A comes first.

## 6. Ask-when-needed plan (Tier 1, not built yet)

- When a customer opens the land-use filter in a county with no data, show: "Land-use filtering isn't available for this county yet" and a "Notify me" button.
- The click writes one row (county, user, date). We see counts per county.
- When a county reaches a number we choose (for example 5 requests), it jumps to the top of my list, I chase its source, and the app emails the people who asked.
- It is free to run and makes no paid calls.
- It does not pull anything automatically. Every county needs its own extractor, and most gap counties publish nothing to pull. Each fill is a session between you and me, and you approve the write.
- Small build: one note, one button, one table. I would first check how the search handles an empty county.

## 7. BatchData (paid fallback, off for now)

- Could fill a single parcel's use on demand, but each call costs money and needs your yes.
- Your reseller terms expect a $1,000-a-month minimum for bulk use.
- It cannot fill a whole county, so the filter still would not work there.
- Keep it off until real subscribers ask for something only it can give.

## 8. Rules we are following

- Test on a temp copy first. Write to the shared tables only after you say "apply it".
- Commit only after "commit it". Merge only after "merge it".
- No BatchData calls without a yes. Skip tracing stays off in TX/NC.
- Florida stays the priority; NC/TX work does not change Florida.

## 9. Texas (for completeness)

Filled: Travis, Galveston, Johnson, Dallas, Williamson, Montgomery, El Paso, Smith, Fort Bend, Hays. Still empty: Lubbock, Comal, Henderson (you emailed the districts; waiting for replies).

## 10. Open decisions for you

- When to send the assessor email, and whether to include Group B in it.
- Whether to build the Tier 1 "Notify me" message.
- What request count should put a county at the top of the list.
