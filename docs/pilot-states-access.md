# Texas and North Carolina: who can use them (built 2026-12-10, branch feat/tx-nc-open)

## What is already live and admin-only (merged earlier)
Search, drawn shapes, the state picker, county record links, data limits shown on screen. See `docs/nc-pilot.md` and `docs/texas-pilot.md`.

## What this branch adds
1. **CSV export for Texas and North Carolina** (the old `feat/pilot-export`, merged into current main). Same monthly allowance rules as Florida; columns are only what is true for these states (situs address, no sale price, Texas has no sale date).
2. **An access switch, off by default.** `lib/pilotAccess.ts`:
   - `PILOT_STATES_OPEN_TO` not set (or anything else) = **admins only**, exactly as before.
   - `PILOT_STATES_OPEN_TO=grants` = admins **plus accounts that hold an active admin grant** (the brokerage pilot accounts you grant in the admin page). They see the Florida / North Carolina / Texas picker and can search and export those states.
   - Paying plans (Scout, Pro, Statewide), free accounts, trials and expired grants are never included. How the two states are priced is still an owner decision.
   - Set it in Vercel (Project, Settings, Environment Variables), then redeploy. Remove it to close the states again.
3. **The AI Analyst says it is Florida only.** In Texas and North Carolina it refuses clearly and never answers with Florida data. (The new "near a place" lookup is also Florida only.)
4. The on-screen notes say "early-access pilot" instead of "admin-only pilot".

## Tests
`scripts/ai/test-pilot-access.ts` (originally 26; every account type, default and grants mode, search and export, Florida unaffected), plus the existing suites re-run after the merge: test-nc-search (42), test-tx-search (34), test-area-flow (9), test-ai-export, test-search-state, test-ui-smoke, and test-near-place (19, includes the Analyst state refusal).

## Not done (needs an owner decision or real-world check)
- **Pricing and county access for paying customers in these states.** Today a Scout plan is "5 Florida counties". Options: add-on per state, separate state plans, or include in Pro/Statewide. Until decided, only admins and granted accounts can use TX and NC.
- **Is the Texas and North Carolina data in the production database?** Not checked (production is off limits without an explicit OK). Quick check: as an admin on landoracle.ai, switch the picker to Texas and search Bexar County. Results = it is there.
- **Skip tracing and outreach in these states** stay off at launch (no legal check was done; see the memory note tx-nc-no-lawyer).
- Texas: no sale data, no land use in Travis; some counties have no market values. North Carolina: no sale prices, about half the parcels have no land use, 5% have no owner location. All of this is already shown on screen.

---

# Update: counties across states (branch feat/multi-state-counties)

## The pricing rule (owner decision, same plan prices)
- A county in **any** state (Florida, North Carolina, Texas) counts toward the plan's county allowance: Scout 5, Pro 15. The $39 add-on county works in any state too.
- **Statewide stays Florida-only** (all 67 Florida counties). A Statewide customer cannot pick Texas or NC counties; a Scout customer can. Decide later whether to give Statewide a way in.
- Enterprise and admins search every county in every state.

## How it is stored (no database change)
`user_county_access.county`: Florida stays a plain name ("Clay"); NC and TX are `NC:Wake` / `TX:Harris`. This keeps same-named counties apart (Clay, Washington, Union exist in more than one state). `lib/stateCounties.ts` does all the conversion and validation.

## Who may use NC/TX: PILOT_STATES_OPEN_TO
- not set = admins only (default)
- `grants` = admins + granted brokerage accounts
- `subscribers` = admins + granted accounts + paying Scout/Pro (active or trialing). **This is the switch to open the states to customers.** Free accounts, Statewide and past-due accounts are not included.
Whoever is allowed must **pick their NC/TX counties** (county picker has Florida / North Carolina / Texas tabs). Search and CSV export only cover the counties they picked; anything else returns 403 `county_not_included`; no picks yet returns 403 `county_required`. Admins are not limited.

## Other changes
- The Florida search, export and the AI Analyst only ever see Florida counties (`floridaOnly`).
- The dashboard county list in NC/TX shows only the counties the account picked, with a "Change counties" link that opens the picker.
- On the NC/TX map the AI Analyst panel shows "AI Analyst: Florida only for now" (the Analyst itself still refuses other states).
- The pricing page and the site chatbot say "counties in Florida, Texas or North Carolina" only when `subscribers` is on.

## Before setting PILOT_STATES_OPEN_TO=subscribers
- Edit the Stripe product descriptions (they still say "5 Florida counties").
- Confirm the production data check (done: the production role can read the NC/TX parcel tables).

## Tests
`test-pilot-access.ts` (45), `test-state-counties.ts` (11).
