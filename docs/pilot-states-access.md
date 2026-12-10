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
`scripts/ai/test-pilot-access.ts` (26: every account type, default and grants mode, search and export, Florida unaffected), plus the existing suites re-run after the merge: test-nc-search (42), test-tx-search (34), test-area-flow (9), test-ai-export, test-search-state, test-ui-smoke, and test-near-place (19, includes the Analyst state refusal).

## Not done (needs an owner decision or real-world check)
- **Pricing and county access for paying customers in these states.** Today a Scout plan is "5 Florida counties". Options: add-on per state, separate state plans, or include in Pro/Statewide. Until decided, only admins and granted accounts can use TX and NC.
- **Is the Texas and North Carolina data in the production database?** Not checked (production is off limits without an explicit OK). Quick check: as an admin on landoracle.ai, switch the picker to Texas and search Bexar County. Results = it is there.
- **Skip tracing and outreach in these states** stay off at launch (no legal check was done; see the memory note tx-nc-no-lawyer).
- Texas: no sale data, no land use in Travis; some counties have no market values. North Carolina: no sale prices, about half the parcels have no land use, 5% have no owner location. All of this is already shown on screen.
