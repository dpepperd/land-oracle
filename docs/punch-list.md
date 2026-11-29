# Punch list: Florida launch (written 2026-11-26, updated 2026-11-29)

State now: `main` is at 79d23a2. Production health check was ok on all four checks. Live Stripe key is in place and a live purchase has been tested end to end. Several branches are built and pushed but NOT merged (see "Built, not merged" below). Nothing is merged without the owner's explicit instruction.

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

## A. Must finish before Florida opens

| # | Item | Who | Notes |
|---|---|---|---|
| 1 | Stripe receipt emails | You | LIVE mode. Settings, Business, Customer emails: turn on **Successful payments** (and Refunds). Settings, Billing, Subscriptions and emails: turn on the renewal email, the failed-payment email and the finalized invoice/receipt email. The banner says "Your receipt is emailed", so this must be on. Check one past live payment with "Send receipt". |
| 2 | Look at the banner on screen | You | While signed in as the subscribed test account, open `https://landoracle.ai/dashboard?checkout=success` and tell me what you see. |
| 3 | Six open decisions in `docs/florida-review.md` | You and me | Answers so far. **1** hide the fake Contact Info box: agreed, not built yet (do it with the skip-trace branch). **2** export limits sidestepped through search: waiting for your answer (my suggestion: accept for launch, revisit with real customers). **3** duplicate-lead lock: production has 0 leads and 0 duplicates; migration 019 is written, apply to `app_prod` only with your OK. **4** cap polygon size with a tooltip: built. **5** leads and notes only for counties on the plan: built. **6** admins see each other's notes: fine for admins; make sure brokers do not once the broker role exists. Items 4 and 5 are on `fix/fl-review-followups`, unmerged. |
| 4 | Stranger test | You | Checklist is in `docs/demo-kit`. Someone who has never seen the product tries to sign up and search. |
| 5 | Stripe business name | You | Settings, Business, Public details: public business name Fortune Oracle Media LLC. Receipts take it from there. |
| 6 | Test cleanup in Stripe | You | Refund and cancel the test subscription on tatjana.vargas@gmail.com. Archive the test coupons and promo codes (Launch test 99, LAUNCHTEST99, LAUNCHTEST98). Leave FOUNDING40 alone, it is the real founder code. |
| 7 | Test cleanup in `app_prod` | Me, with your OK | Three test accounts (support@fortuneoraclemedia.com, tatjana.vargas@gmail.com, one stray Clerk example user) and their county rows. Touches production data, so I wait for your explicit OK. |
| 8 | Confirm admin list | You | Check whether Tatjana's email should be in `ADMIN_EMAILS`. She was created as a normal user. |
| 9 | Untested live paths | You and me | Cancel, failed payment and plan change have not been tried against the live webhook. Try cancel from the Manage billing page at least once. |
| 20 | Card statement name for the plans | You | In LIVE mode, set each Land Oracle plan **Product's** Statement descriptor to `FTN ORACLE LANDORACLE` (Product catalog, the product, Edit, Statement descriptor). Needs no code, applies to new signups, renewals and plan-change invoices. Without it subscriptions show the account default `FORTUNEORACLEMEDIA.COM`, which could cause disputes. |
| 21 | Support email in Stripe | You | Settings, Business, Public details, Support email currently points to a personal Gmail. Change it to support@landoracle.ai (the address the site uses) after a test message to that inbox arrives and someone reads it. Otherwise use support@fortuneoraclemedia.com if monitored. Same item as 19 below. |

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
| 19 | Support email choice | You | See item 21. |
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

Items 1 and 2 first (a few minutes). Then 3, 5 and 21, which can run in parallel, and 20 (live Product descriptors). Do 6 and 7 together once you are done testing with the test accounts. Item 9 before the first real customer if you can. If these pass, Florida is launchable. The wallet and skip trace work waits on Monday's BatchData call.
