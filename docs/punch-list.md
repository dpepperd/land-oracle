# Punch list: Florida launch (written 2026-11-26, updated 2026-11-29)

State now: `main` is at 37c3a7d (daily row cap merged). Production health check is ok on all four checks. Live Stripe key is in place and a live purchase has been tested end to end. Several branches are built and pushed but NOT merged (see "Built, not merged" below). Nothing is merged without the owner's explicit instruction.

"You" means something only the owner can do in a dashboard. "Me" means Claude does it.

## Done

| Item | Result |
|---|---|
| Clerk webhook | Live, five events listed, deliveries green. |
| Stripe webhook | Live endpoint set up, deliveries working. |
| Live purchase test | Passed 2026-11-27. Checkout unlocked the account and the first search worked. |
| Checkout unlock fix | Merged. Access turns on at the success page, no webhook wait. |
| County picker | Merged (35d755f). Unpaid signups no longer see it. |
| Confirmation banner | Merged (577a916). Shows plan, renewal date and a Manage billing link after checkout. |
| Statement descriptor check (test mode) | 2026-11-28. Top-ups with suffix LANDORACLE show `FTN ORACLE* LANDORACLE`. A plan Product descriptor set to `FTN ORACLE LANDORACLE` shows exactly that on a subscription charge (no asterisk allowed there; a Product descriptor of just `LANDORACLE` would drop the prefix). Test objects were cleaned up. |
| Stripe receipt and subscription emails | 2026-11-29. Live mode: Successful payments on (receipts), upcoming renewals email on, failed-payment email on. The Stripe-hosted manage-subscription link in emails is left off on purpose, so customers use our own Manage billing page. The free-trial reminder is not needed (checkout has no trial). |
| Stripe business name and support email | 2026-11-29. Business name reads Fortune Oracle Media LLC. Support email is now support@fortuneoraclemedia.com (shared across Land Oracle, Psychic and t-shirts; the site itself still says support@landoracle.ai, so make sure that address reaches the same inbox). |
| Plan statement descriptors (live) | 2026-11-29. All Land Oracle plan Products have Statement descriptor `FTN ORACLE LANDORACLE`. |
| Daily row cap on search (review decision 2) | 2026-11-29. Built, merged (37c3a7d) and migration 023 applied to dev and `app_prod`. Scout 5,000, Pro 25,000, Statewide 100,000 rows a day; admins exempt; fail-open if the count cannot be read. Over the cap: a plain message; near it: the search is cut with an on-screen note. The CSV export keeps its own monthly limit. Tests: `scripts/ai/test-row-cap.ts` (23 checks). |

## A. Must finish before Florida opens

| # | Item | Who | Notes |
|---|---|---|---|
| 2 | Look at the banner on screen | You | Checked as admin on 2026-11-29: an admin has no paid subscription, so it shows the fallback "Payment received. Your plan is still being set up…" (expected). The real banner needs an account with a subscription: check it in the stranger test (item 4). |
| 3 | Six open decisions in `docs/florida-review.md` | You and me | **1** hide the fake Contact Info box: done (merged earlier as 457a216). **2** export limits sidestepped through search: you chose B, built and live (see Done). **3** duplicate-lead lock: applied to `app_prod` on 2026-11-29 (unique index `leads_user_parcel_key_uniq`; 0 leads, 0 duplicates at the time). The migration file 019 is still on the unmerged `fix/fl-review-followups`, so it matches production once that merges. **4** cap polygon size with a tooltip: built on `fix/fl-review-followups`, unmerged. **5** leads and notes only for counties on the plan: built on `fix/fl-review-followups`, unmerged. **6** admins see each other's notes: fine for admins; make sure brokers do not once the broker role exists. |
| 4 | Stranger test | You | Checklist: `docs/stranger-test-checklist.md` (about 45 minutes; it includes a real live-card payment). Someone who has never seen the product tries to sign up and search.  Planned: Tat does it on 2026-11-30. Use a fresh signup, not her existing test account, and do the Stripe and `app_prod` test cleanup (items 6 and 7) only after. |
| 6 | Test cleanup in Stripe | You | Refund and cancel the test subscription on tatjana.vargas@gmail.com. Archive the test coupons and promo codes (Launch test 99, LAUNCHTEST99, LAUNCHTEST98). Leave FOUNDING40 alone, it is the real founder code. |
| 7 | Test cleanup in `app_prod` | Me, with your OK | Three test accounts (support@fortuneoraclemedia.com, tatjana.vargas@gmail.com, one stray Clerk example user) and their county rows. Touches production data, so I wait for your explicit OK. |
| 8 | Confirm admin list | You | Check whether Tatjana's email should be in `ADMIN_EMAILS`. She was created as a normal user. |
| 9 | Untested live paths | You and me | Cancel, failed payment and plan change have not been tried against the live webhook. Try cancel from the Manage billing page at least once. |

## B. Security cleanup, right after the above

| # | Item | Who | Notes |
|---|---|---|---|
| 10 | Rotate the `doadmin` database password in DigitalOcean | You | The old one sat in plaintext in local files. |
| 11 | Rotate the `landoracle_prod` password and update Vercel Production | Me, with you | That URL appeared in an earlier chat log. Needs a redeploy, so do it when no test is running. Check health afterwards. |
| 12 | Check for duplicate leads in production | Me | Done 2026-11-28 with the owner's OK: 0 leads, 0 duplicates. Re-check just before applying migration 019. |
| 13 | Vercel "readable secret" flags | You | The Development and Preview copies of `CLERK_SECRET_KEY` and `DATABASE_URL` are readable. Re-save them as sensitive in Vercel. |

## C. Soon, not blocking

| # | Item | Who | Notes |
|---|---|---|---|
| 14 | Assistant speed check | Me | Run `scripts/ai/assistant-latency.ts` against the real model. Costs a few cents, needs the owner's OK. |
| 15 | Missing Texas links (Bell, Smith, Parker) | Me | From the overnight report. |
| 16 | Delete the orphan preview deployment `land-oracle-llheqff5a` | You | Vercel dashboard. It could not be cancelled from here. |
| 17 | BatchData call, Monday 2026-11-30, 11:00 | You | Fill in the vendor table in `docs/vendor-call-checklist.md` during the call, then send notes so `docs/skip-trace-vendors.md` can be updated, including the corrected BatchData price (skip trace is a fixed subscription from about $2,000 a month; the earlier $1,000 a month figure was the property-data plan). Dealbreakers: monthly minimum, no resale permission, no storage permission. |
| 18 | Tracerfy reply | You | Forward anything they send. Resale and caching need written permission. |
| 22 | Stripe webhook events for wallet refunds and disputes | You | Add `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed` to the existing webhook endpoint (Developers, Webhooks, the endpoint, Add events). Test mode first, then live. Not needed until the wallet goes live, but do it before then. |
| 23 | County counts table refresh | Me | `public.county_parcel_counts` (67 counties, about 10.94 million parcels) was last refreshed 2026-11-25. A re-run was started 2026-11-28 and is slow on a cold cache; an earlier run dropped its connection and left the table intact. Check the result. |

## D. Built, not merged (your call on each; none is live)

| Branch | What it holds |
|---|---|
| `fix/fl-review-followups` | Drawing-area cap with a UI tooltip, lead and note access check by plan, migration 019 (duplicate-lead lock, not applied). |
| `feat/building-footprints-pilot` | NC vacancy estimate from building footprints (34 counties without land use codes), TX Dallas/Kleberg acreage from parcel shapes, Tarrant owner state. Pilot states are admin-only. |
| Wallet stack (merge in this order): `feature/credit-wallet-postcards`, `feat/wallet-reserve`, `feat/skiptrace-wallet`, `feat/wallet-disputes`, `feat/stripe-descriptor-suffix` | Prepaid wallet with holds, postcards on it, skip trace on it (DNC off/optional/required), admin wallets page, refunds and disputes (freeze, clawback, incidents), top-up card statement suffix. Merging any one brings in the earlier ones (about 46 files). All gated off by flags and test-mode only. Live use needs migrations 017, 018, 020, 021, 022 applied to `app_prod` with grants, the three webhook events (item 22), a vendor, and a lawyer check of the 30-day Do Not Call rule. The suffix goes live with the wallet stack (decided 2026-11-29). |
| `docs/state-data-survey` | State data survey. `docs/post-launch-plan.md` says Florida is about 40 GB; measured, the Florida parcel table is 8.1 GiB (plus 6.2 GiB of DOR data), so that line needs correcting. |

Demo data: five fake wallet accounts (`seed-demo-*@example.invalid`) exist on the dev database for the admin wallets page. Remove with `npx tsx scripts/ai/seed-wallet-demo.ts remove`.

## E. Not built yet

- A `/wallet` link in the main navigation and a low-balance notice.
- Refund and dispute handling for subscription payments (the wallet's are done).
- Broker role (brokers monitor the agents in their brokerage).
- Row counter for the export-limit question (review item 2), only if you choose to cap rows.
- Per-account refund-abuse counter, once real subscribers exist.
- Vendor adapter for skip trace, after the BatchData and Tracerfy answers. Texas vacancy estimate (Harris and Bexar first, Travis needs its appraisal district export). Kentucky and other new states wait on vendor answers.

## Suggested order

Receipts, business name, support email and plan descriptors are done. Next: decision 3 (yes or not yet), then the stranger test (item 4, which also checks the real banner), then 6 and 7 together (test cleanup in Stripe and `app_prod`). Item 9 (cancel on the live webhook) before the first real customer if you can. After that, security cleanup (section B). If these pass, Florida is launchable. The wallet and skip trace work waits on Monday's BatchData call.
