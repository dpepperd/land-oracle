# Founding offer: 40% off the first 6 paid months, first 40 subscribers

Branch `feat/founding-6-months`. Built 2026-12-10. Replaces the earlier "40% off for life, 20 spots" FOUNDING40.

## The offer (decided by the owner 2026-12-10)
- Code `FOUNDING40`. **Monthly Scout and Pro only** (not annual, not Statewide). 40% off the first 6 paid months, then it goes to the regular price automatically. Only 40 founding spots.
- Scout $47.40/month for 6 months, then $79/month. Pro $119.40/month for 6 months, then $199/month.
- Works with the 7-day free trial. Checked in Stripe TEST mode with a test clock (a real subscription moved forward in time): $0 on day 0, then exactly six invoices at $47.40 (Scout), then $79 from the seventh. The 6 months are counted from signup but billing starts at the end of the trial, so the discount always covers the first 6 paid invoices.
- Ends if the person cancels; resubscribing is at the regular price.
- The "6 months, then regular price" wording appears: on the pricing page banner, next to the pay button at checkout, in the refund policy (section 4), and in the chatbot (which is told to always say it).

## How "monthly Scout and Pro only" is enforced
- **Checkout** (`app/api/checkout/route.ts`): the promotion-code box is shown only for monthly Scout and Pro (`foundingEligible()` in `lib/plans.ts`). Annual and Statewide checkouts have no code box and no founding text. Side effect: no other promotion code can be typed on annual or Statewide checkouts either (the only live code should be FOUNDING40 once the test codes are archived).
- **Change plan** (`app/api/billing/change-plan/route.ts`): a subscription that carries the founding coupon cannot be switched to annual or Statewide (409 `founding_plan_locked`, with a message telling them to email support). Switching between monthly Scout and Pro is allowed and keeps the discount. Ordinary subscriptions are unaffected.
- **Not enforced in code: Stripe's own customer portal.** `app/api/billing/portal` uses your Stripe account's default portal settings. If "Customers can switch plans" is on there, a founding member could move to annual from inside Stripe and keep the discount on that first yearly payment. See owner step 5.

## What changed in the code
- `lib/plans.ts`: `FOUNDING` (40%, 6 months, 40 spots, coupon id `FOUNDING40-6MO`), `foundingMonthly()`, `foundingEligible()`, `foundingTerms()` (one text used everywhere), `FOUNDING_PLAN_LOCK_MESSAGE`.
- `lib/founding.ts`: reads the NEW coupon (banner hidden if it does not exist yet, so deploying before the Stripe step is safe) and `hasFoundingDiscount()`.
- Pricing page banner, checkout text, refund policy section 4, chatbot facts and answers.
- Admin page: "Founding spots: N used of 40 (M left)" at the top, read live from Stripe. Brokerage grants are NOT counted (they are not coupons; track those by hand).
- `scripts/stripe/setup-products.js`: creates the new coupon and the `FOUNDING40` promotion code; stops with a warning if the old code is still active.
- Admin grant pop-up: the "Give N email(s)" count split on the letter "s" instead of whitespace (so `test3@...` counted as 2). Display only; grants were always correct.

## Tests
- `npx tsx scripts/ai/test-founding.ts` (23 checks: prices, wording incl. "then goes to the regular price", eligibility, discount detection in both Stripe shapes, regular prices unchanged, checkout text under Stripe's 1,200-character limit).
- `npx tsx --require ./scripts/ai/clerk-stub-user.cjs scripts/ai/test-founding-checkout.ts` (14 checks, real handlers, Stripe TEST mode, cleans up after itself): code box only on monthly Scout/Pro; terms next to the button; trial agreement + founding terms together; founding member refused for annual and Statewide; allowed Scout -> Pro monthly with the discount kept; ordinary member can still go annual.
- Also still passing: `test-trial.ts` (19), `test-support-contact.ts` (15); real trial checkout in test mode (10).
- Stripe test mode: the setup script run three times (old code active -> warning; old code deactivated -> new code created; third run changes nothing).

## Owner steps to turn it on (live Stripe; nothing here has been run against live)
1. Stripe Dashboard (live), Product catalog, Coupons, `FOUNDING40`: write down "times redeemed". If it is above 0, tell Claude before going on (those people keep "40% off for life", which now contradicts the refund-policy wording).
2. On that same coupon, deactivate the promotion code `FOUNDING40`. (Do not delete the coupon.)
3. In a terminal with the LIVE key: `node scripts/stripe/setup-products.js --live`. It should print `+ coupon FOUNDING40-6MO` and `+ promotion code FOUNDING40`. Everything else prints `=` (already there).
4. Merge the branch (deploys in a few minutes). Between step 2 and the deploy the code gives the new terms while the site still shows the old wording: keep that gap short.
5. Stripe Dashboard, Settings, Billing, Customer portal: make sure customers cannot switch plans themselves (or only between monthly Scout and Pro). Cancel and update-card are fine.
6. Check: the pricing page shows the new banner with "40 left"; the admin page shows "0 used of 40"; open a live monthly Scout checkout up to the card page and read the text next to the button, then a yearly one (no code box); close both.
7. Live stranger test with a real card and the code, then cancel: confirm $0 today and that the Stripe subscription shows the 40% discount ending 6 months out.

## Still open
- Founding-offer emails: not built (the app has no email sending yet).
- 40 spots "shared with the brokerage deals": grants are not counted by the admin number (decision: track by hand).
